// markdown-engine.js
// markdown-itの初期化オプションと、Markdown本文をレンダリングへ渡す前の共通前処理
// （Marp向けfront matterとHTMLコメントの除去）を一箇所へ集約する。
// プレビュー（preview.js）とWord出力（word-export.js）の両方から呼び出し、
// パーサーの設定（html/linkify/breaks）と「本文として扱う範囲」を完全に一致させる。
// front matterの判定（readFrontMatter）はスライドのテーマ・背景画像の読み書き
// （slide-preview.js / slide-background.js）でも共用し、水平線で始まる本文を設定と
// 取り違えて書き換えることや、判定が複数箇所で食い違うことを防ぐ。

import MarkdownIt from '../vendor/markdown-it/markdown-it.esm.min.mjs';

/**
 * html: false により、Markdown内に書かれた生HTML（<script>等）はそのままテキストとして
 * エスケープ表示され、実行されない。安全側の既定設定をそのまま利用し、独自のサニタイズ処理は
 * 追加しない。markdown-itの既定のリンク検証（javascript: 等の危険なスキームを拒否）もそのまま使う。
 */
export function createMarkdownIt() {
  return new MarkdownIt({
    html: false,
    linkify: true,
    breaks: false,
  });
}

// Marpがfront matterの始まりとみなす、文書の先頭の`---`（`----`のように長くてもよい）。
// `---`の後ろの空白は打ち間違いで入りやすく、Marp側も許容するため認める。
const LEADING_RULE = /^(-{3,})[ \t]*\r?\n/;

/**
 * 文書の先頭が`---`のとき、Marpがfront matterとみなす範囲を返す（中身が設定か本文かは見ない）。
 * Marpは、開始行以上の長さの`---`（字下げは3文字まで）か`...`の、最初に現れた行で閉じる。
 * `---`だけで始まり字下げのない`---`で閉じる通常の形式だけをisStandardとし、設定の表示・書き込みの
 * 対象にする。閉じ行が無いときは、最初の段落だけを中身とする（isClosedが偽）。
 */
function findLeadingBlock(markdown) {
  const opening = markdown.match(LEADING_RULE);
  if (!opening) return null;
  const bodyStart = opening[0].length;
  const closing = new RegExp(`^( {0,3})(-{${opening[1].length},}|\\.\\.\\.)[ \\t]*$`, 'gm');
  closing.lastIndex = bodyStart;
  const match = closing.exec(markdown);
  if (!match) {
    const [paragraph] = markdown.slice(bodyStart).split(/\r?\n[ \t]*\r?\n/, 1);
    return { body: paragraph, bodyStart, bodyEnd: bodyStart + paragraph.length, end: markdown.length, isClosed: false, isStandard: false };
  }
  if (match.index === bodyStart) return null; // `---`が2行続くだけで、中身が無い
  const body = markdown.slice(bodyStart, match.index).replace(/\r?\n$/, '');
  const lineEnd = markdown.indexOf('\n', match.index);
  return {
    body,
    bodyStart,
    bodyEnd: bodyStart + body.length,
    end: lineEnd < 0 ? markdown.length : lineEnd + 1,
    isClosed: true,
    isStandard: opening[1] === '---' && match[1] === '' && match[2] === '---',
  };
}

// Marp / Marpitが解釈する設定のキーと、資料情報としてMarp系ツールで使われるキー。
const MARP_KEYS = 'marp|theme|style|headingDivider|paginate|header|footer|class|color|size|math|lang|transition'
  + '|background(?:Color|Image|Position|Repeat|Size)';
const METADATA_KEYS = 'title|description|author|keywords|url|image';
const KNOWN_KEY_LINE = new RegExp(`^_?(?:${MARP_KEYS}|${METADATA_KEYS})[ \\t]*:`);
// 行の途中の`{`や引用符付きのキーも含め、Marpの設定らしい記述があるか。
const MARP_KEY_ANYWHERE = new RegExp(`(?:^|[{,])[ \\t]*["']?_?(?:${MARP_KEYS})["']?[ \\t]*:`, 'm');
// 他のツールのfront matterにもある、英数字だけのキー（`date:`・`tags:`等）。
const IDENTIFIER_KEY_LINE = /^[A-Za-z_][\w.-]*[ \t]*:(?:[ \t]|$)/;
const KEY_LINE = /^[^\s:#"'[\]{}-][^:]*:(?:[ \t]|$)/;
const CLOSERS = { '[': ']', '{': '}', '"': '"', "'": "'" };

/**
 * ブロックの行が「最上位の`キー:`と、その値の続き」だけでできているか。
 * YAMLの全構文は解析せず、値の続きとして次を認める: 字下げした行（`style: |`のCSS、
 * 入れ子、配列）、値が空のキーに続く`- `の配列、閉じていない括弧・引用符の続き。
 */
function isMappingBlock(lines) {
  let hasKey = false;
  let allowsSequence = false;
  let closer = null; // 値の括弧・引用符が閉じるのを待っている文字
  let isContinued = false;

  for (const line of lines) {
    if (KEY_LINE.test(line) || KNOWN_KEY_LINE.test(line)) {
      if (closer && isContinued) return false; // 閉じないまま次のキーへ進んだ
      const value = line.slice(line.indexOf(':') + 1).trim();
      hasKey = true;
      allowsSequence = value === '';
      closer = CLOSERS[value[0]] || null;
      if (closer && value.indexOf(closer, 1) > 0) closer = null;
      isContinued = false;
    } else if (closer) {
      isContinued = true;
      if (line.includes(closer)) closer = null;
    } else if (!line.startsWith('#') && !(hasKey && (/^[ \t]/.test(line) || (allowsSequence && /^-[ \t]/.test(line))))) {
      return false;
    }
  }
  return hasKey && !(closer && isContinued);
}

/** 囲まれたブロックの中身を分類する。戻り値はreadFrontMatter()のkind（本文ならnull）。 */
function classifyBlock(body) {
  const lines = body.split(/\r?\n/).filter((line) => line.trim() !== '');
  if (lines.length === 0) return 'empty';

  if (isMappingBlock(lines)) {
    if (lines.some((line) => KNOWN_KEY_LINE.test(line))) return 'settings';
    // `#`の行はYAMLのコメントだが、Marpのキーが1つも無ければ見出しと考える方が自然。
    // `担当: 総務課`のような日本語のキーだけのブロックも、設定ではなく本文とみなす。
    const isForeign = lines.every((line) => !line.startsWith('#') && (!KEY_LINE.test(line) || IDENTIFIER_KEY_LINE.test(line)));
    return isForeign ? 'foreign' : null;
  }
  if (!MARP_KEY_ANYWHERE.test(body)) return null;
  return lines.every((line) => /^[^:]+:/.test(line)) ? 'foreign' : 'unclear';
}

/**
 * 先頭の`---`〜`---`のブロックを、中身から設定か本文かを判定して返す。
 * ブロックが無い場合と、水平線で始まる本文だった場合はnull。
 * kind:
 * - settings: Marpの設定。書き込んでよい
 * - empty: 中身が空。書き込んでよい（失われる本文が無い）
 * - foreign: 設定の形だが、Marpの既知のキーを普通の書き方では含まない（`date:`だけ、
 *   引用符付きのキー等）。本文としては表示しないが、書き込みはしない
 * - unclear: Marpのキーらしい行と本文らしい行が混ざってどちらとも決められない、または
 *   設定が通常の`---`以外（`...`・`----`等）で閉じている・閉じていない。
 *   本文として表示し、書き込みはしない
 * @returns {{ kind: string, body: string, bodyStart: number, bodyEnd: number, end: number } | null}
 */
export function readFrontMatter(markdown) {
  const block = findLeadingBlock(markdown);
  if (!block) return null;
  const kind = classifyBlock(block.body);
  if (block.isStandard) return kind && { kind, ...block };
  // 通常と違う閉じ方では、設定の形をしていれば書き込まない。閉じ行が無いときの`TEL: ...`等は、
  // 水平線の後の普通の段落と考える方が自然なので、Marpのキーがある場合だけを対象にする。
  const isSettingsLike = block.isClosed ? kind && kind !== 'empty' : kind === 'settings' || kind === 'unclear';
  return isSettingsLike ? { ...block, kind: 'unclear' } : null;
}

/**
 * スライドの設定を先頭へ書き込んでよいか（front matterが無ければ新設できるので真）。
 * 設定か本文か決められないブロックには書き込まず、利用者に確認してもらう。
 */
export function canWriteFrontMatter(markdown) {
  const frontMatter = readFrontMatter(markdown);
  return !frontMatter || frontMatter.kind === 'settings' || frontMatter.kind === 'empty';
}

/**
 * 水平線で始まり、設定とは認識しなかった文書か。Marpは先頭の`---`からを必ず設定とみなすため、
 * スライドの数え方が食い違う。
 */
export function startsWithRuledBody(markdown) {
  const frontMatter = readFrontMatter(markdown);
  return LEADING_RULE.test(markdown) && (!frontMatter || frontMatter.kind === 'unclear');
}

export const FRONT_MATTER_UNCLEAR_MESSAGE = '先頭の --- で囲まれた部分が、スライドの設定か本文かを判別できないため、Markdownを変更しませんでした。'
  + '設定の場合は、その中に marp: true の行を加え、最後を --- だけの行で閉じてください。本文の場合は、先頭の --- の前に空行を入れてください。';

const COMMENT_OPEN = '<!--';
const COMMENT_CLOSE = '-->';
// コードの位置を調べるためだけの解析器。結果は表示に使わないため、自動リンク等は行わない。
const probe = new MarkdownIt({ html: false });

/**
 * コード（フェンス・字下げ・インライン）の中にある`<!--`の位置を返す。
 * markdown-itのトークンは文中の位置を持たないため、`<!--`を番号付きの目印（文書には
 * 使われない非文字）へ置き換えて解析し、コードのトークンに現れた番号から元の位置を求める。
 */
function findCommentOpensInCode(text) {
  const offsets = [];
  const marked = text
    .replace(/<!--/g, (match, offset) => `\uFDD0${offsets.push(offset) - 1}\uFDD1`)
    // 埋め込み画像のBase64は判定に関係なく、数MBあると解析が遅くなるため短くする。
    .replace(/[A-Za-z0-9+/]{1000,}/g, 'A');
  const inCode = new Set();
  const visit = (tokens) => tokens.forEach((token) => {
    if (token.type === 'fence' || token.type === 'code_block' || token.type === 'code_inline') {
      for (const [, index] of `${token.info}\n${token.content}`.matchAll(/\uFDD0(\d+)\uFDD1/g)) inCode.add(offsets[index]);
    }
    if (token.children) visit(token.children);
  });
  visit(probe.parse(marked, {}));
  return inCode;
}

/** 行の先頭から`position`までに空白以外の文字があるか。 */
function isMidLine(text, position) {
  return text.slice(text.lastIndexOf('\n', position) + 1, position).trim() !== '';
}

/** `<!--`に対応する`-->`の直後の位置。コメントとして閉じていなければ-1。 */
function commentEnd(text, start) {
  const close = text.indexOf(COMMENT_CLOSE, start + COMMENT_OPEN.length);
  if (close < 0) return -1;
  // 文の途中に閉じ忘れの`<!--`があると、後ろの段落にある別のコメントやコード例の`-->`までが
  // 1つのコメントに見え、間の本文が消える。空行より後ろに別の`<!--`があれば閉じ忘れとみなす
  // （文中のコメントは本来空行をまたげず、Marpも文字として扱う）。
  if (isMidLine(text, start) && /\n[ \t]*\r?\n[\s\S]*<!--/.test(text.slice(start, close))) return -1;
  return close + COMMENT_CLOSE.length;
}

/** コメントを除いたことで、後ろのコードの範囲が変わり得るか（変わり得るなら解析し直す）。 */
function mayShiftCode(text, start, end) {
  const comment = text.slice(start, end);
  const lineEnd = text.indexOf('\n', end);
  const rest = lineEnd < 0 ? text.slice(end) : text.slice(end, lineEnd);
  const head = text.slice(text.lastIndexOf('\n', start) + 1, start);
  if (/`{3}|~{3}/.test(comment) || /[`~]/.test(head + rest)) return true;
  // 文中のコメントが段落をまたぐ場合と、行頭のコメントの直後に`1. `等が続く場合は、
  // 取り除くと段落・リストの区切りが変わる。
  if (head.trim() !== '' ? /\n[ \t]*\r?\n/.test(comment) : rest.trim() !== '') return true;
  // コメント内の`は、同じ段落の後ろの文字とだけ組になる。直後が空行なら影響しない。
  return comment.includes('`') && !/^[ \t]*(?:\r?\n[ \t]*(?:\r?\n|$)|$)/.test(text.slice(end));
}

/**
 * コードの中を除いて、HTMLコメントを取り除く。
 * 前から順に「コードの中か」を判定する。コメントの中身がコードの記号を含むと後ろの判定が
 * 変わるため、その場合だけ、取り除いた後の文章を解析し直してから続ける。
 */
function stripComments(markdown) {
  let done = '';
  let rest = markdown;

  while (rest.includes(COMMENT_OPEN)) {
    const text = done + rest;
    const inCode = findCommentOpensInCode(text);
    let cursor = done.length;
    let isRemoved = false;
    let isStale = false;

    for (let start = text.indexOf(COMMENT_OPEN, cursor); start >= 0 && !isStale; start = text.indexOf(COMMENT_OPEN, cursor)) {
      // 直前のコメントが消えると、字下げした行は段落の続きではなくコードになることがある。
      const lineHead = text.slice(text.lastIndexOf('\n', start) + 1, start);
      if (isRemoved && / {4}|\t/.test(lineHead)) break;

      const end = inCode.has(start) ? -1 : commentEnd(text, start);
      if (end < 0) {
        done += text.slice(cursor, start + COMMENT_OPEN.length);
        cursor = start + COMMENT_OPEN.length;
      } else {
        done += text.slice(cursor, start);
        cursor = end;
        isRemoved = true;
        isStale = mayShiftCode(text, start, end);
      }
    }
    rest = text.slice(cursor);
  }
  return done + rest;
}

/**
 * Marp向けのfront matterと、HTMLコメント（スピーカーノート・通常のMarkdownコメント）を
 * 取り除く。どちらもMarpが自分で解釈する「本文ではない情報」であり、markdown-itは
 * `html: false`のため本文の文字としてそのまま表示してしまう（front matterは直後の`---`と
 * 合わさって見出しにすらなる）。コードブロック・インラインコードの中に書かれたコメントは
 * コード例（本文）なので残す。プレビューとWord出力で同じ本文を見せるため、
 * 両方の入口でこの関数を通す。エディタのMarkdown（editor.value）自体は変更しない。
 */
export function stripFrontMatterAndComments(markdown) {
  const frontMatter = readFrontMatter(markdown);
  const isHidden = frontMatter && (frontMatter.kind === 'settings' || frontMatter.kind === 'foreign');
  return stripComments(isHidden ? markdown.slice(frontMatter.end) : markdown);
}
