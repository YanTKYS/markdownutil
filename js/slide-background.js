// slide-background.js
// スライドの背景画像（PNG/JPEG）を、Markdown自体のMarp標準ディレクティブとして読み書きする。
// Markdownを唯一の原本とし、背景画像はdata URIとしてMarkdownへ埋め込む。
//   - 全スライド: front matterの `backgroundImage` / `backgroundSize`（1回だけ書く）
//   - 指定したスライドのみ: そのスライドのスポットディレクティブ
//     `<!-- _backgroundImage: ... -->` / `<!-- _backgroundSize: ... -->`
// 背景以外のfront matter・本文・スピーカーノート・他のディレクティブは変更しない。
// DOMに依存しない純粋な関数だけで構成する（UIはslide-background-ui.js）。

import MarkdownIt from '../vendor/markdown-it/markdown-it.esm.min.mjs';
import {
  FRONT_MATTER_UNCLEAR_MESSAGE,
  canWriteFrontMatter,
  readFrontMatter,
  startsWithRuledBody,
} from './markdown-engine.js';

export const IMAGE_SIZES = ['cover', 'contain'];
export const DEFAULT_IMAGE_SIZE = 'cover';
// Base64でMarkdownが数MBになると、編集欄・プレビューの再描画が重くなるため上限を設ける。
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

const IMAGE_KEY = 'backgroundImage';
const SIZE_KEY = 'backgroundSize';
const MANAGED_KEYS = [IMAGE_KEY, SIZE_KEY];

const DATA_URI_PATTERN = /data:image\/(?:png|jpeg);base64,/i;
const DIRECTIVE_LINE_PATTERN = /^\s*_?[A-Za-z][\w-]*\s*:/;

/* ================================================================
   画像ファイル
   ================================================================ */

/**
 * 先頭のバイト列からPNG/JPEGを判定し、data URIを返す（拡張子・MIMEタイプは信用しない）。
 * @param {Uint8Array} bytes
 * @returns {{ uri: string, type: 'image/png'|'image/jpeg' } | null}
 */
export function toImageDataUri(bytes) {
  let type = null;
  if (bytes.length > 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    type = 'image/png';
  } else if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    type = 'image/jpeg';
  }
  if (!type) return null;

  let binary = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
  }
  return { uri: `data:${type};base64,${btoa(binary)}`, type };
}

/* ================================================================
   Markdownの構造解析（front matter・スライド区切り・コメント）
   ================================================================ */

function lineStartOffsets(text) {
  const starts = [0];
  const pattern = /\r?\n/g;
  let match;
  while ((match = pattern.exec(text)) !== null) starts.push(match.index + match[0].length);
  return starts;
}

/** 設定としてのfront matter。水平線で始まる本文や、設定か本文か決められないブロックはnull。 */
function frontMatterOf(markdown) {
  const frontMatter = readFrontMatter(markdown);
  return frontMatter && frontMatter.kind !== 'unclear' ? frontMatter : null;
}

/**
 * Markdownをfront matter・スライド・コメントに分けて解析する。
 * スライドの区切りは、Marpと同じく最上位の水平線（`---` `***` 等）で、コードブロック内の
 * `---`・リストや引用の中の水平線・HTMLコメント内の`---`は区切りとして扱わない
 * （markdown-itの構文木で判定する）。
 */
export function analyze(markdown) {
  const frontMatter = frontMatterOf(markdown);
  const base = frontMatter ? frontMatter.end : 0;
  const rest = markdown.slice(base);
  const starts = lineStartOffsets(rest).map((offset) => offset + base);
  const lineStart = (line) => (line < starts.length ? starts[line] : markdown.length);

  // html: true は Marp本体と同じ設定（コメントを区切りや本文と取り違えないため）。ここでは構文木だけを使う。
  const tokens = new MarkdownIt({ html: true, linkify: false }).parse(rest, {});

  const slides = [];
  let current = { start: base, end: markdown.length, comments: [], hasBgImage: false };
  for (const token of tokens) {
    if (token.level === 0 && token.type === 'hr' && token.map) {
      current.end = lineStart(token.map[0]);
      slides.push(current);
      current = { start: lineStart(token.map[1]), end: markdown.length, comments: [], hasBgImage: false };
      continue;
    }
    if (token.type === 'html_block' && token.map) {
      const start = lineStart(token.map[0]);
      const end = lineStart(token.map[1]);
      const text = markdown.slice(start, end);
      if (/^<!--[\s\S]*-->\s*$/.test(text)) current.comments.push({ start, end, text });
    }
    if (token.type === 'inline' && token.children) {
      for (const child of token.children) {
        if (child.type === 'image' && /(?:^|\s)bg(?:$|\s|:)/i.test(child.content || '')) current.hasBgImage = true;
      }
    }
  }
  slides.push(current);

  return { frontMatter, slides };
}

/** スライドの枚数（Marpの描画と一致するかは呼び出し側で確認する）。 */
export function countSlides(markdown) {
  return analyze(markdown).slides.length;
}

/** `headingDivider`（見出しでの自動分割）が有効だと、`---`以外でもスライドが分かれる。 */
export function usesHeadingDivider(markdown) {
  const frontMatter = frontMatterOf(markdown);
  if (!frontMatter) return false;
  return /^headingDivider[ \t]*:[ \t]*(?!0\s*$|false\s*$|\[\s*\]\s*$|\s*$)\S/m.test(frontMatter.body);
}

/** スライドの番号を指定した設定ができるか（番号がMarpの描画と一致すると言えるか）。 */
export function canTargetSlides(markdown) {
  return !usesHeadingDivider(markdown) && !startsWithRuledBody(markdown);
}

/* ================================================================
   値の読み取り
   ================================================================ */

function unquote(raw) {
  const value = raw.trim();
  if (value.length >= 2 && (value[0] === "'" || value[0] === '"') && value[value.length - 1] === value[0]) {
    return value.slice(1, -1);
  }
  return value;
}

function readValue(text, key) {
  const match = text.match(new RegExp(`^[ \\t]*${key}[ \\t]*:[ \\t]*(.*)$`, 'm'));
  return match ? unquote(match[1]) : null;
}

function describe(imageRaw, sizeRaw) {
  const image = imageRaw && imageRaw !== 'none' ? imageRaw : null;
  return {
    hasImage: Boolean(image),
    // 利用者が手で書いた外部・相対パスの指定は、置き換える前に確認する。
    isHandwritten: Boolean(image) && !DATA_URI_PATTERN.test(image),
    size: sizeRaw && IMAGE_SIZES.includes(sizeRaw.trim()) ? sizeRaw.trim() : null,
  };
}

/** `<!-- ... -->`の中身（コメントの記号を除いた本文）。 */
function commentInner(text) {
  return text.replace(/^[\s\S]*?<!--/, '').replace(/-->\s*$/, '');
}

function slideDirectiveText(slide) {
  // スポットディレクティブ（_で始まる）だけを集める。_を付けないローカルディレクティブは
  // 以降のスライドにも効くため、このスライド固有の設定としては扱わない。
  return slide.comments.map((comment) => commentInner(comment.text)).join('\n');
}

/**
 * 指定した範囲の背景設定を読み取る。
 * @param {string} markdown
 * @param {'all'|number} scope 'all'（全スライド）またはスライド番号（0始まり）
 * @returns {{ hasImage: boolean, isHandwritten: boolean, size: string|null }}
 */
export function readBackground(markdown, scope) {
  const { frontMatter, slides } = analyze(markdown);
  if (scope === 'all') {
    if (!frontMatter) return describe(null, null);
    return describe(readValue(frontMatter.body, IMAGE_KEY), readValue(frontMatter.body, SIZE_KEY));
  }
  const slide = slides[scope];
  if (!slide) return describe(null, null);
  const text = slideDirectiveText(slide);
  return describe(readValue(text, `_${IMAGE_KEY}`), readValue(text, `_${SIZE_KEY}`));
}

/**
 * 背景を設定する前の確認事項。
 * - blocked: 設定しても意図した結果にならないため、設定しない理由
 * - confirm: 置き換えてよいか利用者に確認する内容（手書きの背景指定の置き換え）
 * - notes: 設定後に伝える補足（個別の背景指定が優先されるスライドの番号）
 * - continuesFrom: `_`なしの背景指定（以降のスライドにも効く）が最初に現れるスライド番号。無ければnull
 */
export function checkBackground(markdown, scope) {
  const { slides } = analyze(markdown);
  const result = { blocked: null, confirm: null, notes: [], continuesFrom: null };

  if (scope === 'all' && !canWriteFrontMatter(markdown)) {
    result.blocked = FRONT_MATTER_UNCLEAR_MESSAGE;
    return result;
  }
  if (scope !== 'all') {
    if (startsWithRuledBody(markdown)) {
      result.blocked = '先頭が水平線（---）で始まる本文のため、スライドの番号を特定できません。「全スライド」を選んでください。';
      return result;
    }
    if (usesHeadingDivider(markdown)) {
      result.blocked = 'headingDividerで見出しごとにスライドが分かれているため、スライドを指定した背景は設定できません。「全スライド」を選んでください。';
      return result;
    }
    const slide = slides[scope];
    if (!slide) {
      result.blocked = '指定したスライドが見つかりません。';
      return result;
    }
    if (slide.hasBgImage) {
      result.blocked = `スライド${scope + 1}には ![bg] の背景画像の指定があり、そちらが優先されるため、ここで設定した背景は表示されません。`
        + '先に Markdown から ![bg] の行を削除してください。';
      return result;
    }
  }

  const current = readBackground(markdown, scope);
  if (current.isHandwritten) {
    const where = scope === 'all' ? 'front matter' : `スライド${scope + 1}`;
    result.confirm = `${where}に、手書きの背景画像の指定（外部・相対パス等）があります。選んだ画像で置き換えますか？`;
  }

  if (scope === 'all') {
    slides.forEach((slide, index) => {
      const text = slideDirectiveText(slide);
      // `_`付き（そのスライドだけ）と![bg]は、そのスライドの番号を示す。
      if (slide.hasBgImage || /^[ \t]*_backgroundImage[ \t]*:/m.test(text)) result.notes.push(index + 1);
      // `_`なしのローカルディレクティブは、指定したスライドから後ろのスライドすべてに効く。
      if (result.continuesFrom === null && /^[ \t]*backgroundImage[ \t]*:/m.test(text)) result.continuesFrom = index + 1;
    });
  }
  return result;
}

/* ================================================================
   書き込み
   ================================================================ */

function applyEdits(text, edits) {
  let out = text;
  for (const edit of [...edits].sort((a, b) => b.start - a.start)) {
    out = out.slice(0, edit.start) + edit.text + out.slice(edit.end);
  }
  return out;
}

/** front matterの本文から、背景のキー（と続く行）を取り除いた行を返す。 */
function withoutFrontMatterKeys(body, keys) {
  const kept = [];
  let skipping = false;
  for (const line of body.split(/\r?\n/)) {
    const isKey = keys.some((key) => new RegExp(`^${key}[ \\t]*:`).test(line));
    if (isKey) {
      skipping = true;
      continue;
    }
    // 取り除いたキーの続き（インデントされた行）も取り除く。
    if (skipping && /^[ \t]+\S/.test(line)) continue;
    skipping = false;
    kept.push(line);
  }
  return kept;
}

function writeFrontMatterLines(markdown, keys, newLines) {
  if (!canWriteFrontMatter(markdown)) return markdown;
  const frontMatter = frontMatterOf(markdown);
  if (!frontMatter) {
    if (newLines.length === 0) return markdown;
    return `---\nmarp: true\n${newLines.join('\n')}\n---\n\n${markdown}`;
  }
  const kept = withoutFrontMatterKeys(frontMatter.body, keys).filter((line, index, all) => !(line === '' && index === all.length - 1));
  const body = [...kept, ...newLines].join('\n');
  return markdown.slice(0, frontMatter.bodyStart) + body + markdown.slice(frontMatter.bodyEnd);
}

/** スライド内のコメントから、指定したスポットディレクティブの行だけを取り除く編集を作る。 */
function removeSpotKeyEdits(markdown, slide, keys) {
  const spotKeys = keys.map((key) => `_${key}`);
  const edits = [];
  for (const comment of slide.comments) {
    const inner = commentInner(comment.text);
    const lines = inner.split(/\r?\n/);
    const meaningful = lines.filter((line) => line.trim() !== '');
    if (meaningful.length === 0 || !meaningful.every((line) => DIRECTIVE_LINE_PATTERN.test(line))) continue; // スピーカーノート等
    const isTarget = (line) => spotKeys.some((key) => new RegExp(`^\\s*${key}\\s*:`).test(line));
    if (!meaningful.some(isTarget)) continue;

    const keep = lines.map((line) => !isTarget(line));
    if (lines.every((line, i) => !keep[i] || line.trim() === '')) {
      edits.push({ start: comment.start, end: comment.end, text: '' }); // コメントごと削除（他のディレクティブが無い）
      continue;
    }
    // 他のディレクティブが残るときは、<!-- と --> を保ったまま、対象のキーの行だけを取り除く。
    // 開始・終了の記号が対象の行と同じ行にある場合（`<!-- _backgroundImage: x` / `y: z -->`）でも、
    // 記号は中身（inner）の外にあるため失われず、残った行を有効なコメントの形に組み直す。
    const eol = (comment.text.match(/\r?\n/) || ['\n'])[0];
    const firstKept = keep.indexOf(true);
    const lastKept = keep.lastIndexOf(true);
    const remaining = lines.filter((line, i) => keep[i]);
    const head = firstKept === 0 ? '' : eol; // 先頭の行を消した場合、残りは次の行から始める
    const tail = lastKept === lines.length - 1 ? '' : eol; // 末尾の行を消した場合、--> は新しい行へ置く
    const trailing = comment.text.match(/\s*$/)[0];
    edits.push({ start: comment.start, end: comment.end, text: `<!--${head}${remaining.join(eol)}${tail}-->${trailing}` });
  }
  return tidyRemovals(markdown, slide, edits);
}

/**
 * コメントごと削除する編集が隣り合う場合は1つにまとめ、前後が空行のときは空行が2つ並ばないよう、
 * 後ろの空行を1行ぶん一緒に削除する（設定→解除で元の文書に戻るようにするため）。
 */
function tidyRemovals(markdown, slide, edits) {
  const sorted = [...edits].sort((a, b) => a.start - b.start);
  const merged = [];
  for (const edit of sorted) {
    const last = merged[merged.length - 1];
    if (edit.text === '' && last && last.text === '' && last.end === edit.start) last.end = edit.end;
    else merged.push({ ...edit });
  }
  for (const edit of merged) {
    if (edit.text !== '') continue;
    const before = markdown.slice(slide.start, edit.start);
    const precededByBlank = before === '' || /(?:^|\n)[ \t]*\r?\n$/.test(before);
    const blankAfter = markdown.slice(edit.end, slide.end).match(/^[ \t]*\r?\n/);
    if (precededByBlank && blankAfter) edit.end += blankAfter[0].length;
  }
  return merged;
}

function spotBlock(dataUri, size) {
  return `<!-- _${IMAGE_KEY}: url("${dataUri}") -->\n<!-- _${SIZE_KEY}: ${size} -->\n\n`;
}

function insertEditFor(markdown, slide, text) {
  const body = markdown.slice(slide.start, slide.end);
  const firstContent = body.search(/\S/);
  let position = slide.start;
  if (firstContent >= 0) {
    // 最初の内容がある行の先頭へ入れる。
    const lineBreak = body.lastIndexOf('\n', firstContent);
    position = slide.start + (lineBreak >= 0 ? lineBreak + 1 : 0);
  }
  const prefix = position > 0 && markdown[position - 1] !== '\n' ? '\n' : '';
  return { start: position, end: position, text: prefix + text };
}

/**
 * 背景画像を設定したMarkdownを返す。背景以外は変更しない。
 * @param {string} markdown
 * @param {'all'|number} scope
 * @param {string} dataUri PNG/JPEGのdata URI
 * @param {'cover'|'contain'} size
 */
export function setBackground(markdown, scope, dataUri, size = DEFAULT_IMAGE_SIZE) {
  const safeSize = IMAGE_SIZES.includes(size) ? size : DEFAULT_IMAGE_SIZE;
  if (scope === 'all') {
    return writeFrontMatterLines(markdown, MANAGED_KEYS, [
      `${IMAGE_KEY}: '${`url("${dataUri}")`}'`,
      `${SIZE_KEY}: ${safeSize}`,
    ]);
  }
  const { slides } = analyze(markdown);
  const slide = slides[scope];
  if (!slide) return markdown;
  const edits = removeSpotKeyEdits(markdown, slide, MANAGED_KEYS);
  edits.push(insertEditFor(markdown, slide, spotBlock(dataUri, safeSize)));
  return applyEdits(markdown, edits);
}

/** 背景の配置（cover/contain）だけを変更する。画像が設定されていない範囲では何もしない。 */
export function setBackgroundSize(markdown, scope, size) {
  if (!IMAGE_SIZES.includes(size) || !readBackground(markdown, scope).hasImage) return markdown;
  if (scope === 'all') {
    const frontMatter = frontMatterOf(markdown);
    const kept = withoutFrontMatterKeys(frontMatter.body, [SIZE_KEY]);
    const body = [...kept, `${SIZE_KEY}: ${size}`].join('\n');
    return markdown.slice(0, frontMatter.bodyStart) + body + markdown.slice(frontMatter.bodyEnd);
  }
  const { slides } = analyze(markdown);
  const slide = slides[scope];
  const edits = removeSpotKeyEdits(markdown, slide, [SIZE_KEY]);
  edits.push(insertEditFor(markdown, slide, `<!-- _${SIZE_KEY}: ${size} -->\n\n`));
  return applyEdits(markdown, edits);
}

/**
 * 背景を解除したMarkdownを返す。
 * - 'all': front matterの共通背景だけを解除する（個別のスライドの設定は変更しない）。
 * - スライド番号: そのスライドの個別設定だけを解除する（共通背景があれば共通背景に戻る）。
 */
export function clearBackground(markdown, scope) {
  if (scope === 'all') {
    if (!frontMatterOf(markdown)) return markdown;
    return writeFrontMatterLines(markdown, MANAGED_KEYS, []);
  }
  const { slides } = analyze(markdown);
  const slide = slides[scope];
  if (!slide) return markdown;
  return applyEdits(markdown, removeSpotKeyEdits(markdown, slide, MANAGED_KEYS));
}
