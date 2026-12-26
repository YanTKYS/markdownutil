// word-export.js
// 現在のMarkdownをMicrosoft Word形式（.docx）としてブラウザ内で生成する。
// markdown-it（markdown-engine.js経由）でMarkdownをトークン化し、HTMLを経由せず
// トークンを直接Word要素（vendor/docx）へ変換する。サーバへ本文を送信する処理は
// 一切含まない。
//
// 対応: 見出し(H1-H6)、段落、太字、斜体、インラインコード、箇条書き、番号付きリスト
// （最大3階層のネスト・途中の番号からの開始）、表（`---:`の桁揃えを含む）、
// コードブロック、水平線、引用（インデント表現）。
// 非対応: 画像の埋め込み（代わりに代替テキストをプレースホルダとして出力する）、
// リンクのハイパーリンク化（リンク文字はプレーンテキストとして出力する）。
// Marp向けのfront matter（marp/theme/paginate等のYAML風ブロック）とHTMLコメント
// （スピーカーノート等）はWord本文から除外する（除去自体はmarkdown-engine.jsが担い、
// 文書プレビューと同じ本文になるようにしている）。

import { createMarkdownIt, stripFrontMatterAndComments } from './markdown-engine.js';
import { logError } from './errors.js';
import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  HeadingLevel,
  Table,
  TableRow,
  TableCell,
  WidthType,
  BorderStyle,
  AlignmentType,
  LevelFormat,
  ShadingType,
} from '../vendor/docx/docx.esm.min.mjs';

const md = createMarkdownIt();

const BODY_FONT = 'Yu Gothic';
const MONO_FONT = 'Consolas';
const BODY_SIZE = 21; // 半ポイント単位。10.5pt
const ORDERED_LIST_REFERENCE = 'markdownutil-ordered-list';
const MAX_LIST_LEVEL = 2; // 0始まりで3階層まで（親・子・孫）
const HR_BORDER_COLOR = '999999';
const CODE_SHADING_FILL = 'F2F2F2';
const CODE_BORDER_COLOR = 'CCCCCC';
const TABLE_HEADER_SHADING_FILL = 'E7E7E7';
const QUOTE_BORDER_COLOR = 'BFBFBF';
const QUOTE_INDENT_TWIPS = 360;
// リスト1階層あたりの字下げ幅（twips）。番号付きリストのレベル定義と、
// リスト項目の2段落目以降の字下げの両方で使い、両者の位置をそろえる。
const LIST_INDENT_TWIPS = 720;
// 表の既定幅（twips）。A4縦（11906）から左右の余白（1440×2）を引いた本文幅。
// 列ごとの幅を明示しないと、Word側が極端に狭い列幅で表を描画することがある。
const TABLE_WIDTH_TWIPS = 9026;

const HEADING_LEVELS = {
  1: HeadingLevel.HEADING_1,
  2: HeadingLevel.HEADING_2,
  3: HeadingLevel.HEADING_3,
  4: HeadingLevel.HEADING_4,
  5: HeadingLevel.HEADING_5,
  6: HeadingLevel.HEADING_6,
};

/**
 * Word出力の失敗を表すエラー。messageはそのまま利用者へ表示する前提の日本語とし、
 * 原因となった例外はcauseへ保持して失わないようにする。
 */
export class WordExportError extends Error {
  constructor(message, { cause } = {}) {
    super(message);
    this.name = 'WordExportError';
    this.cause = cause;
  }
}

/** 指定した階層（0始まり）のリストの字下げ幅。 */
function listIndentLeft(level) {
  return LIST_INDENT_TWIPS * (level + 1);
}

/**
 * 番号付きリスト1つ分（最大3階層）のレベル定義。リストごとに新しいオブジェクトを作る。
 * `3.`のように途中の番号から書き始めたリストは、そのリストが現れた階層だけを
 * その番号から数え始める（入れ子の下位階層は通常どおり1から）。
 * @param {number} startLevel このリストが現れた階層（0始まり）
 * @param {number} start 最初の項目の番号
 */
function buildOrderedListLevels(startLevel, start) {
  const levels = [];
  for (let level = 0; level <= MAX_LIST_LEVEL; level += 1) {
    levels.push({
      level,
      format: LevelFormat.DECIMAL,
      text: `%${level + 1}.`,
      start: level === startLevel ? start : 1,
      alignment: AlignmentType.START,
      style: { paragraph: { indent: { left: listIndentLeft(level), hanging: 360 } } },
    });
  }
  return levels;
}

// markdown-itは表の`| ---: |`（桁揃え）を`text-align`のstyleとしてセルへ持たせる。
// プレビュー（HTML）と同じ見え方になるよう、Word側の段落配置へ移し替える。
const CELL_ALIGNMENTS = {
  left: AlignmentType.LEFT,
  center: AlignmentType.CENTER,
  right: AlignmentType.RIGHT,
};

function cellAlignment(style) {
  const matched = /text-align:\s*(left|center|right)/.exec(style || '');
  return matched ? CELL_ALIGNMENTS[matched[1]] : null;
}

/**
 * XML 1.0で使えない文字のうち、docxが取り除かない U+FFFE / U+FFFF を取り除く。
 * 文字対応の壊れたPDF等から紛れ込むことがあり、残すとWordで開けないファイルになる。
 * 他の制御文字（U+0000〜U+001F）はdocx側で取り除かれるため、ここでは扱わない。
 */
function toXmlText(text) {
  return text.replace(/[\uFFFE\uFFFF]/g, '');
}

function makeRun(text, state) {
  const options = { text: toXmlText(text) };
  if (state.bold) options.bold = true;
  if (state.italic) options.italics = true;
  if (state.code) options.font = MONO_FONT;
  return new TextRun(options);
}

/**
 * インライントークン列（段落・見出し・表セル等の中身）をTextRunの配列へ変換する。
 * strong/em/code_inlineの入れ子状態を単純なカウンタで追跡し、同一段落内で
 * 太字・斜体・等幅フォントが混在するケースに対応する。リンクの文字列はそのまま
 * プレーンテキストとして出力し（ハイパーリンク化は行わない）、画像は対象外のため
 * 代替テキストのプレースホルダに置き換える。
 */
function buildRunsFromInlineTokens(children, baseState = {}) {
  const runs = [];
  const state = { bold: 0, italic: 0, ...baseState };

  (children || []).forEach((token) => {
    switch (token.type) {
      case 'text':
        if (token.content) runs.push(makeRun(token.content, state));
        break;
      case 'strong_open':
        state.bold += 1;
        break;
      case 'strong_close':
        state.bold -= 1;
        break;
      case 'em_open':
        state.italic += 1;
        break;
      case 'em_close':
        state.italic -= 1;
        break;
      case 'code_inline':
        runs.push(makeRun(token.content, { ...state, code: true }));
        break;
      case 'softbreak':
        // Markdown上の通常改行は文書プレビューでは空白として折り畳まれる。
        // Wordだけ強制改行にすると同じ本文の見え方が変わるため、空白でつなぐ。
        runs.push(makeRun(' ', state));
        break;
      case 'hardbreak':
        runs.push(new TextRun({ text: '', break: 1 }));
        break;
      case 'image': {
        const alt = token.content || '画像';
        runs.push(makeRun(`[画像: ${alt}（Word出力は非対応）]`, { ...state, italic: (state.italic || 0) + 1 }));
        break;
      }
      default:
        // link_open/link_close等、上記以外のトークンは書式を付けずテキスト部分のみ出力する。
        if (token.content) runs.push(makeRun(token.content, state));
        break;
    }
  });

  return runs.length ? runs : [new TextRun('')];
}

function buildHeadingParagraph(tokens, index) {
  const openToken = tokens[index];
  const inlineToken = tokens[index + 1];
  const level = Number(openToken.tag.slice(1)) || 6;
  return new Paragraph({
    heading: HEADING_LEVELS[level] || HeadingLevel.HEADING_6,
    children: buildRunsFromInlineTokens(inlineToken.children),
  });
}

function buildParagraph(tokens, index, listStack, quoteDepth) {
  const inlineToken = tokens[index + 1];
  const options = {
    children: buildRunsFromInlineTokens(inlineToken.children),
  };

  if (listStack.length > 0) {
    const top = listStack[listStack.length - 1];
    if (top.needsMarker) {
      // リスト項目の1段落目。ここにだけ中黒/番号を付ける。
      if (top.type === 'bullet') {
        options.bullet = { level: top.level };
      } else {
        options.numbering = { reference: top.reference, level: top.level };
      }
      top.needsMarker = false;
    } else {
      // 1つのリスト項目に複数の段落がある場合（項目に続く補足説明など）、
      // 2段落目以降にも中黒や番号を付けると別の項目に見えてしまう。記号は付けず、
      // 項目の本文と同じ位置まで字下げして続きだと分かるようにする。
      options.indent = { left: listIndentLeft(top.level) };
    }
  } else if (quoteDepth > 0) {
    options.indent = { left: QUOTE_INDENT_TWIPS * quoteDepth };
    options.border = {
      left: { style: BorderStyle.SINGLE, size: 6, color: QUOTE_BORDER_COLOR, space: 8 },
    };
  }

  return new Paragraph(options);
}

function buildHorizontalRuleParagraph() {
  return new Paragraph({
    border: {
      bottom: { style: BorderStyle.SINGLE, size: 6, color: HR_BORDER_COLOR, space: 1 },
    },
  });
}

function buildCodeBlockParagraph(content) {
  const lines = content.replace(/\n$/, '').split('\n');
  const runs = lines.map((line, idx) => new TextRun({
    text: toXmlText(line),
    font: MONO_FONT,
    break: idx > 0 ? 1 : 0,
  }));
  return new Paragraph({
    children: runs,
    shading: { type: ShadingType.CLEAR, fill: CODE_SHADING_FILL },
    border: {
      top: { style: BorderStyle.SINGLE, size: 4, color: CODE_BORDER_COLOR },
      bottom: { style: BorderStyle.SINGLE, size: 4, color: CODE_BORDER_COLOR },
      left: { style: BorderStyle.SINGLE, size: 4, color: CODE_BORDER_COLOR },
      right: { style: BorderStyle.SINGLE, size: 4, color: CODE_BORDER_COLOR },
    },
  });
}

/** table_openからtable_closeまでを読み、docxのTableを組み立てる。次に処理すべきトークン位置も返す。 */
function buildTable(tokens, startIndex) {
  let i = startIndex + 1;
  const rows = [];
  let columnCount = 0;

  while (tokens[i].type !== 'table_close') {
    if (tokens[i].type === 'tr_open') {
      const result = buildTableRow(tokens, i);
      rows.push(result.row);
      columnCount = Math.max(columnCount, result.cellCount);
      i = result.nextIndex;
    } else {
      i += 1;
    }
  }
  i += 1; // table_closeを読み飛ばす

  // 列幅を明示しないと、Wordが本文幅いっぱいではなく極端に狭い幅で表を描画することがある。
  // 本文幅を列数で等分し、どの列にも同じ幅を割り当てる。
  const columnWidth = Math.floor(TABLE_WIDTH_TWIPS / Math.max(columnCount, 1));
  const table = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    columnWidths: Array(Math.max(columnCount, 1)).fill(columnWidth),
    rows,
  });
  return { table, nextIndex: i };
}

function buildTableRow(tokens, startIndex) {
  let i = startIndex + 1;
  const cells = [];

  while (tokens[i].type !== 'tr_close') {
    const isHeaderCell = tokens[i].type === 'th_open';
    if (isHeaderCell || tokens[i].type === 'td_open') {
      const inlineToken = tokens[i + 1];
      const runs = buildRunsFromInlineTokens(inlineToken.children, isHeaderCell ? { bold: 1 } : {});
      const paragraphOptions = { children: runs };
      const alignment = cellAlignment(tokens[i].attrGet('style'));
      if (alignment) paragraphOptions.alignment = alignment;
      const cellOptions = { children: [new Paragraph(paragraphOptions)] };
      if (isHeaderCell) {
        cellOptions.shading = { type: ShadingType.CLEAR, fill: TABLE_HEADER_SHADING_FILL };
      }
      cells.push(new TableCell(cellOptions));
      i += 3; // th_open/td_open, inline, th_close/td_close
    } else {
      i += 1;
    }
  }
  i += 1; // tr_closeを読み飛ばす

  return { row: new TableRow({ children: cells }), nextIndex: i, cellCount: cells.length };
}

/**
 * markdown-itのブロックトークン列を、docxのセクション直下へ並べられる要素
 * （Paragraph / Table）の配列へ変換する。HTMLへ一度変換してからWord化するのではなく、
 * md.parse()のトークンを直接読み進める。
 */
function tokensToDocxChildren(tokens) {
  const children = [];
  const listStack = [];
  // 番号付きリストごとの { level, start }。numbering参照名の連番（1始まり）と対応する。
  const orderedLists = [];
  let quoteDepth = 0;
  let i = 0;

  while (i < tokens.length) {
    const token = tokens[i];
    switch (token.type) {
      case 'heading_open':
        children.push(buildHeadingParagraph(tokens, i));
        i += 3;
        break;
      case 'paragraph_open':
        children.push(buildParagraph(tokens, i, listStack, quoteDepth));
        i += 3;
        break;
      case 'list_item_open':
        // 次に現れる段落がこの項目の1段落目。そこにだけ中黒/番号を付ける。
        if (listStack.length > 0) listStack[listStack.length - 1].needsMarker = true;
        i += 1;
        break;
      case 'bullet_list_open':
        listStack.push({ type: 'bullet', level: Math.min(listStack.length, MAX_LIST_LEVEL) });
        i += 1;
        break;
      case 'ordered_list_open': {
        // 番号付きリストは、直近の祖先が同じ番号付きリストの入れ子でない限り新しい
        // numbering参照を割り当てる。同一参照を使い回すと、離れた場所にある別々の
        // 番号付きリストが1つの連番として続いてしまう（例: 1つ目が1〜3、2つ目が
        // 4から始まる）ため、文書内に複数ある場合はそれぞれ数え直させる。
        const parentOrdered = [...listStack].reverse().find((entry) => entry.type === 'ordered');
        const level = Math.min(listStack.length, MAX_LIST_LEVEL);
        let reference;
        if (parentOrdered) {
          reference = parentOrdered.reference;
        } else {
          // `3.`のように途中の番号から書き始めたリストは、その番号から数え始める
          // （プレビューの`<ol start="3">`と同じ見え方にそろえる）。
          orderedLists.push({ level, start: Number(token.attrGet('start')) || 1 });
          reference = `${ORDERED_LIST_REFERENCE}-${orderedLists.length}`;
        }
        listStack.push({ type: 'ordered', level, reference });
        i += 1;
        break;
      }
      case 'bullet_list_close':
      case 'ordered_list_close':
        listStack.pop();
        i += 1;
        break;
      case 'blockquote_open':
        quoteDepth += 1;
        i += 1;
        break;
      case 'blockquote_close':
        quoteDepth -= 1;
        i += 1;
        break;
      case 'hr':
        children.push(buildHorizontalRuleParagraph());
        i += 1;
        break;
      case 'fence':
      case 'code_block':
        children.push(buildCodeBlockParagraph(token.content));
        i += 1;
        break;
      case 'table_open': {
        const result = buildTable(tokens, i);
        children.push(result.table);
        i = result.nextIndex;
        break;
      }
      default:
        // list_item_open/close、thead/tbody等、上記以外の構造トークンは
        // 対応する段落/表側の処理で内容を読み終えているため読み飛ばす。
        i += 1;
        break;
    }
  }

  return { children, orderedLists };
}

/**
 * MarkdownからDOCXのBlobを生成する。空・空白のみのMarkdownはエラーとする
 * （呼び出し側が「Word出力するMarkdownがありません」等を表示する前提）。
 * @param {string} markdown
 * @returns {Promise<Blob>}
 */
export async function buildDocxBlob(markdown) {
  if (!markdown || !markdown.trim()) {
    throw new WordExportError('Word出力するMarkdownがありません。');
  }

  let children;
  let orderedLists;
  try {
    const cleaned = stripFrontMatterAndComments(markdown);
    const tokens = md.parse(cleaned, {});
    ({ children, orderedLists } = tokensToDocxChildren(tokens));
  } catch (cause) {
    logError('buildDocxBlob: Markdownの解析・Word要素への変換に失敗', cause);
    throw new WordExportError('Markdownを解析できませんでした。', { cause });
  }

  if (children.length === 0) {
    throw new WordExportError('Word出力するMarkdownがありません。');
  }

  try {
    const documentOptions = {
      styles: {
        default: {
          document: {
            run: { font: BODY_FONT, size: BODY_SIZE },
          },
        },
      },
      sections: [{ children }],
    };
    if (orderedLists.length > 0) {
      documentOptions.numbering = {
        config: orderedLists.map((list, index) => ({
          reference: `${ORDERED_LIST_REFERENCE}-${index + 1}`,
          levels: buildOrderedListLevels(list.level, list.start),
        })),
      };
    }

    const doc = new Document(documentOptions);
    return await Packer.toBlob(doc);
  } catch (cause) {
    logError('buildDocxBlob: DOCXの生成に失敗', cause);
    throw new WordExportError('Wordファイルを作成できませんでした。', { cause });
  }
}
