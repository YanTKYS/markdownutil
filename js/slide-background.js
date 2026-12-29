// slide-background.js
// 全スライド共通の背景画像（PNG/JPEG）を、Markdown自体のMarp標準ディレクティブとして読み書きする。
// Markdownを唯一の原本とし、背景画像はdata URIとしてfront matterの`backgroundImage` / `backgroundSize`へ
// 1回だけ埋め込む。スライドごとの背景指定（`_backgroundImage`・`![bg]`等）はMarkdownを直接編集する方式とし、
// ここでは有無を調べるだけで書き換えない。背景以外のfront matter・本文・ノートも変更しない。
// DOMに依存しない純粋な関数だけで構成する（UIはslide-background-ui.js）。

import MarkdownIt from '../vendor/markdown-it/markdown-it.esm.min.mjs';
import { FRONT_MATTER_UNCLEAR_MESSAGE, canWriteFrontMatter, readFrontMatter } from './markdown-engine.js';

export const IMAGE_SIZES = ['cover', 'contain'];
export const DEFAULT_IMAGE_SIZE = 'cover';
// Base64でMarkdownが数MBになると、編集欄・プレビューの再描画が重くなるため上限を設ける。
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

const IMAGE_KEY = 'backgroundImage';
const SIZE_KEY = 'backgroundSize';
const MANAGED_KEYS = [IMAGE_KEY, SIZE_KEY];

const DATA_URI_PATTERN = /data:image\/(?:png|jpeg);base64,/i;
// コメント内の、スライドごとの背景指定（`_`なしは以降のスライドにも効く）。
const SLIDE_DIRECTIVE_PATTERN = /^[ \t]*(?:<!--)?[ \t]*_?background(?:Image|Size)[ \t]*:/m;
const BG_IMAGE_PATTERN = /(?:^|\s)bg(?:$|\s|:)/i;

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
   読み取り
   ================================================================ */

/** 設定としてのfront matter。水平線で始まる本文や、設定か本文か決められないブロックはnull。 */
function frontMatterOf(markdown) {
  const frontMatter = readFrontMatter(markdown);
  return frontMatter && frontMatter.kind !== 'unclear' ? frontMatter : null;
}

function unquote(raw) {
  const value = raw.trim();
  if (value.length >= 2 && (value[0] === "'" || value[0] === '"') && value[value.length - 1] === value[0]) {
    return value.slice(1, -1);
  }
  return value;
}

function readValue(body, key) {
  const match = body.match(new RegExp(`^${key}[ \\t]*:[ \\t]*(.*)$`, 'm'));
  return match ? unquote(match[1]) : null;
}

/**
 * 共通背景の設定を読み取る。
 * @param {string} markdown
 * @returns {{ hasImage: boolean, isHandwritten: boolean, size: string|null }}
 */
export function readBackground(markdown) {
  const frontMatter = frontMatterOf(markdown);
  const image = frontMatter && readValue(frontMatter.body, IMAGE_KEY);
  const size = frontMatter && readValue(frontMatter.body, SIZE_KEY);
  const hasImage = Boolean(image) && image !== 'none';
  return {
    hasImage,
    // 利用者が手で書いた外部・相対パスの指定は、置き換える前に確認する。
    isHandwritten: hasImage && !DATA_URI_PATTERN.test(image),
    size: IMAGE_SIZES.includes(size) ? size : null,
  };
}

/**
 * 共通背景より優先される、スライドごとの背景指定（ディレクティブ・`![bg]`）が本文にあるか。
 * コードブロック内の記法例を数えないよう、markdown-itの構文木で判定する。
 */
export function hasSlideBackgrounds(markdown) {
  const frontMatter = frontMatterOf(markdown);
  // html: true は Marp本体と同じ設定（コメントを本文と取り違えないため）。ここでは構文木だけを使う。
  const tokens = new MarkdownIt({ html: true }).parse(frontMatter ? markdown.slice(frontMatter.end) : markdown, {});
  return tokens.flatMap((token) => token.children || [token]).some(({ type, content }) => (
    type === 'image'
      ? BG_IMAGE_PATTERN.test(content)
      : (type === 'html_block' || type === 'html_inline') && content.trimStart().startsWith('<!--') && SLIDE_DIRECTIVE_PATTERN.test(content)
  ));
}

/**
 * 共通背景を設定する前の確認事項。
 * - blocked: 書き込めない理由
 * - confirm: 置き換えてよいか利用者に確認する内容（手書きの背景指定の置き換え）
 */
export function checkBackground(markdown) {
  if (!canWriteFrontMatter(markdown)) return { blocked: FRONT_MATTER_UNCLEAR_MESSAGE, confirm: null };
  return {
    blocked: null,
    confirm: readBackground(markdown).isHandwritten
      ? 'front matterに、手書きの背景画像の指定（外部・相対パス等）があります。選んだ画像で置き換えますか？'
      : null,
  };
}

/* ================================================================
   書き込み
   ================================================================ */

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
  const kept = frontMatter.body === '' ? [] : withoutFrontMatterKeys(frontMatter.body, keys);
  const body = [...kept, ...newLines].join('\n');
  return markdown.slice(0, frontMatter.bodyStart) + body + markdown.slice(frontMatter.bodyEnd);
}

/**
 * 共通背景を設定したMarkdownを返す。背景以外は変更しない。
 * @param {string} markdown
 * @param {string} dataUri PNG/JPEGのdata URI
 * @param {'cover'|'contain'} size
 */
export function setBackground(markdown, dataUri, size = DEFAULT_IMAGE_SIZE) {
  const safeSize = IMAGE_SIZES.includes(size) ? size : DEFAULT_IMAGE_SIZE;
  return writeFrontMatterLines(markdown, MANAGED_KEYS, [
    `${IMAGE_KEY}: 'url("${dataUri}")'`,
    `${SIZE_KEY}: ${safeSize}`,
  ]);
}

/** 共通背景の配置（cover/contain）だけを変更する。画像が設定されていなければ何もしない。 */
export function setBackgroundSize(markdown, size) {
  if (!IMAGE_SIZES.includes(size) || !readBackground(markdown).hasImage) return markdown;
  return writeFrontMatterLines(markdown, [SIZE_KEY], [`${SIZE_KEY}: ${size}`]);
}

/** 共通背景を解除したMarkdownを返す。スライドごとの背景指定は変更しない。 */
export function clearBackground(markdown) {
  return writeFrontMatterLines(markdown, MANAGED_KEYS, []);
}
