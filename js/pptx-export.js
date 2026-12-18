// pptx-export.js
// レンダリング済みのMarpスライドを、PowerPointで編集できる.pptxへ変換する（試験実装）。
// 変換は同梱のdom-to-pptx（vendor/dom-to-pptx/）に任せ、ここでは
// 「出力専用の一時iframeへ、元の寸法のスライドを並べて配置する」
// 「スピーカーノートを <template data-pptx-notes> として渡す」
// 「dom-to-pptxで正しく変換できないと検証で分かった装飾を、出力専用の文書でだけ外す」
// 「計測に使うフォントとPPTXに書くフォントをそろえる」
// 「フォントの自動埋め込み（外部フォント取得）を無効にする」
// だけを担当する。プレビュー・発表者ビューのiframeには一切触れない。
//
// dom-to-pptxは約3.7MBのUMDバンドルのため、PPTX出力が実行されたときに
// 一時iframe内で読み込む（ページ全体のグローバルを汚さず、計測するDOMとライブラリの
// windowを同じiframeにそろえるため）。

import { escapeHtml } from './inline-html.js';

const BUNDLE_URL = new URL('../vendor/dom-to-pptx/dom-to-pptx.bundle.js', import.meta.url).href;

// CSSピクセルとインチの換算（PowerPointのスライド寸法はインチで指定する）。
const PX_PER_INCH = 96;

// dom-to-pptxは、計算後のfont-familyの「先頭の名前」をそのままPPTXのフォント名にする。
// 先頭がPowerPointに無い名前（-apple-system等）や、この端末に無いフォントのままだと、
// ブラウザが実際に計測に使ったフォントとPPTXのフォントが食い違い、文字幅の差で折り返す。
// そこで要素ごとに、CSSの指定順で「この端末で使え、日本語を含む要素なら日本語の字形を持つ」
// 最初のフォントを選び、その1つだけを指定し直して計測とPPTXのフォントをそろえる。
// 指定の中に使えるものが無い場合だけ、Word出力と同じ游ゴシック等の既定候補から選ぶ。
const GENERIC_OR_SYSTEM_FAMILIES = new Set([
  'serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'math', 'emoji', 'fangsong',
  'system-ui', 'ui-serif', 'ui-sans-serif', 'ui-monospace', 'ui-rounded',
  '-apple-system', 'blinkmacsystemfont',
  'apple color emoji', 'segoe ui emoji', 'segoe ui symbol', 'noto color emoji',
]);
export const FALLBACK_SANS_FAMILIES = [
  'Yu Gothic', 'Meiryo', 'MS PGothic', 'Hiragino Sans', 'Hiragino Kaku Gothic ProN',
  'Noto Sans JP', 'Noto Sans CJK JP', 'IPAPGothic', 'IPAGothic',
];
export const FALLBACK_MONO_FAMILIES = [
  'Consolas', 'BIZ UDGothic', 'MS Gothic', 'Noto Sans Mono CJK JP', 'IPAGothic',
];
const JAPANESE_PATTERN = /[\u3000-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uff00-\uffef]/;

/** CSSのfont-familyの値を、引用符を外した名前の配列にする。 */
export function parseFontFamilies(value) {
  return String(value || '')
    .split(',')
    .map((name) => name.trim().replace(/^(["'])(.*)\1$/, '$2').trim())
    .filter(Boolean);
}

/**
 * 要素に使うフォントを1つ選ぶ。
 * @param {string[]} families 計算後のfont-family（指定順）
 * @param {{ japanese: boolean, monospace: boolean }} need
 * @param {{ installed(name: string): boolean, hasJapanese(name: string): boolean }} probe
 * @returns {string|null} 選んだフォント名。候補が1つも使えなければnull（変更しない）
 */
export function chooseExportFont(families, need, probe) {
  const usable = (name) => !GENERIC_OR_SYSTEM_FAMILIES.has(name.toLowerCase())
    && probe.installed(name)
    && (!need.japanese || probe.hasJapanese(name));
  const fromCss = families.find(usable);
  if (fromCss) return fromCss;
  const fallbacks = need.monospace ? FALLBACK_MONO_FAMILIES : FALLBACK_SANS_FAMILIES;
  return fallbacks.find(usable) || null;
}

// フォントの有無・字形の有無を調べるための「空フォント」（740バイト。tools/make-probe-font.py で生成）。
// 基本ラテン・ラテン拡張・CJK記号・かな・漢字・全角形の全文字を、幅0の空の字形1つへ割り当てている。
// 「"調べるフォント", MdutilProbeBlank」で文字列を計測すると、調べるフォントがその文字の字形を持つ場合だけ
// 幅が0より大きくなる（持たない文字は空フォントが受け止め、ブラウザの代替フォントへ進まない）。
// 文字幅の違いで判定しないため、全角幅が一定の日本語フォント（等幅の日本語フォント等）も正しく判定できる。
const PROBE_FONT_FAMILY = 'MdutilProbeBlank';
const PROBE_FONT_BASE64 = 'AAEAAAAKAIAAAwAgT1MvMkUAQlMAAAEoAAAAYGNtYXAAIch0AAABkAAAAKBnbHlmAAAAAAAAAjgAAAABaGVhZF8WQOAAAACsAAAANmhoZWEDIf86AAAA5AAAACRobXR4AAAAAAAAAYgAAAAGbG9jYQAAAAAAAAIwAAAABm1heHAAAwACAAABCAAAACBuYW1l1KsZvAAAAjwAAAB7cG9zdG1nc80AAAK4AAAALAABAAAAAQAA0rjp8V8PPPUAAwPoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAwACAAAAAAAAAAEAAAMg/zgAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAEAAAACAAAAAAAAAAAAAgAAAAAAAAAAAAAAAAAAAAAAAwAAAZAABQAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAPz8/PwAAACD/7wMgAAAAAAMgAMgAAAAAAAAAAAAAAAAAAAAgAAAAAAAAAAAAAAAAAAMAAAADAAAAHAADAAEAAAAcAAMACgAAADwABAAgAAAABAAEAAEAAAAg//8AAAAg////4QABAAAAAAANAAAAAABkAAAAAAAAAAcAAAAgAAAAfgAAAAEAAACgAAACTwAAAAEAADAAAAAw/wAAAAEAADQAAABNvwAAAAEAAE4AAACf/wAAAAEAAPkAAAD6/wAAAAEAAP8AAAD/7wAAAAEAAAAAAAAAAAAAAAAAAAAEADYAAQAAAAAAAQAQAAAAAQAAAAAAAgAHABAAAwABBAkAAQAgABcAAwABBAkAAgAOADdNZHV0aWxQcm9iZUJsYW5rUmVndWxhcgBNAGQAdQB0AGkAbABQAHIAbwBiAGUAQgBsAGEAbgBrAFIAZQBnAHUAbABhAHIAAAIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgAAAQIFYmxhbms=';

/**
 * iframe内のcanvasで、フォントの有無・日本語の字形の有無を調べる。
 * 空フォントを読み込めない場合は文字幅の差で推定するが、差が無いだけでは「日本語の字形が無い」と
 * 断定しない（等幅の日本語フォントを誤って除外しないため）。
 */
export async function createFontProbe(win) {
  const doc = win.document;
  const ctx = doc.createElement('canvas').getContext('2d');
  const LATIN = 'mmmmmmmmmmlliiWWW0123456789';
  const JAPANESE = '永あア漢字試験手続';
  const width = (family, text) => {
    ctx.font = `72px ${family}`;
    return ctx.measureText(text).width;
  };
  const cache = new Map();
  const memo = (key, fn) => {
    if (!cache.has(key)) cache.set(key, fn());
    return cache.get(key);
  };

  let blankReady = false;
  try {
    const face = new win.FontFace(PROBE_FONT_FAMILY, `url(data:font/ttf;base64,${PROBE_FONT_BASE64})`);
    await face.load();
    doc.fonts.add(face);
    blankReady = width(PROBE_FONT_FAMILY, LATIN + JAPANESE) === 0;
  } catch {
    blankReady = false;
  }

  if (blankReady) {
    const covers = (name, text) => width(`"${name}", ${PROBE_FONT_FAMILY}`, text) > 0;
    return {
      mode: 'glyph',
      installed: (name) => memo(`i:${name}`, () => covers(name, LATIN) || covers(name, JAPANESE)),
      hasJapanese: (name) => memo(`j:${name}`, () => covers(name, JAPANESE)),
    };
  }

  // 予備: 指定したフォントが無ければ後ろの総称フォントで描画され、幅が一致する。
  const differs = (name, text) => ['monospace', 'serif', 'sans-serif']
    .some((generic) => Math.abs(width(`"${name}", ${generic}`, text) - width(generic, text)) > 0.01);
  return {
    mode: 'width',
    installed: (name) => memo(`i:${name}`, () => differs(name, LATIN) || differs(name, JAPANESE)),
    // 幅が同じでも字形を持つ場合がある（総称フォントの代替先そのもの・等幅の日本語フォント）ため、
    // この方式では除外しない。
    hasJapanese: () => true,
  };
}

/**
 * 変換対象の全要素へ、選んだフォントを1つだけ指定し直す（出力専用の文書だけを変更する）。
 */
export async function resolveExportFonts(win, roots) {
  if (!ctxAvailable(win)) return;
  const probe = await createFontProbe(win);
  for (const root of roots) {
    for (const el of [root, ...root.querySelectorAll('*')]) {
      if (el.namespaceURI !== 'http://www.w3.org/1999/xhtml') continue; // 数式のSVG等は対象外
      const style = win.getComputedStyle(el);
      const families = parseFontFamilies(style.fontFamily);
      const monospace = families.some((f) => f.toLowerCase() === 'monospace') || !!el.closest('pre, code, kbd, samp');
      const chosen = chooseExportFont(families, { japanese: JAPANESE_PATTERN.test(el.textContent || ''), monospace }, probe);
      if (chosen) el.style.setProperty('font-family', `"${chosen.replace(/"/g, '')}"`, 'important');
    }
  }
}

function ctxAvailable(win) {
  try {
    return !!win.document.createElement('canvas').getContext('2d');
  } catch {
    return false;
  }
}

// dom-to-pptxで正しく変換できないことを検証で確認した装飾を、出力専用の文書でだけ外す。
// - テーマの背景グラデーション（gaia等）: Chromiumが計算した色をcolor(srgb …)表記のSVGとして
//   出力するため、PowerPoint/LibreOfficeではスライド全体が黒いグラデーションで覆われる。
//   スライドの背景色は残る。インラインのstyle属性（_backgroundImageディレクティブ）は上書きしない。
// - content: url(...) の疑似要素（uncoverの引用符等）: 画像ではなくURL文字列がテキストとして出力される。
const EXPORT_SANITIZE_CSS = [
  'div.marpit > svg > foreignObject > section { background-image: none; }',
  // 角丸のある文中コードを独立図形にせず、段落内の書式付きテキストにする。
  'section code:not(pre code) { border-radius: 0 !important; }',
  '[data-pptx-hide-before]::before { content: none !important; }',
  '[data-pptx-hide-after]::after { content: none !important; }',
].join('\n');

export class PptxExportError extends Error {
  constructor(message, { cause } = {}) {
    super(message);
    this.name = 'PptxExportError';
    this.cause = cause;
  }
}

/** Marpが出力したSVGのviewBoxから、スライドの寸法（CSSピクセル）を求める。 */
export function slideSizeOf(html) {
  const viewBox = String(html || '').match(/viewBox="0 0 (\d+(?:\.\d+)?) (\d+(?:\.\d+)?)"/);
  return viewBox
    ? { width: Number(viewBox[1]), height: Number(viewBox[2]) }
    : { width: 1280, height: 720 };
}

/**
 * 出力専用iframeへ読み込ませる文書を組み立てる。
 * スライドは縮小せず元の寸法のまま縦に並べ、dom-to-pptxが計測する座標が
 * スライド上の座標と一致するようにする。
 * @param {{ html: string, css: string }} payload getRenderedPayload()の結果
 * @returns {string}
 */
export function buildExportDocument(payload) {
  const size = slideSizeOf(payload.html);
  const layoutCss = [
    'html, body { margin: 0; padding: 0; background: #ffffff; }',
    'div.marpit { display: block; }',
    `div.marpit > svg[data-marpit-svg] { display: block; width: ${size.width}px; height: ${size.height}px; }`,
  ].join('\n');

  return [
    '<!DOCTYPE html>',
    '<html lang="ja">',
    '<head>',
    '<meta charset="utf-8">',
    // Marpのテーマ等が持つ</style>相当の文字列で抜け出されないよう、CSSはそのまま埋め込まず
    // <style>のテキストとして扱える形（</styleを無害化）にする。
    `<style>${neutralizeStyleEnd(payload.css)}</style>`,
    `<style>${layoutCss}\n${EXPORT_SANITIZE_CSS}</style>`,
    '</head>',
    '<body>',
    withoutScripts(payload.html),
    `<script src="${escapeHtml(BUNDLE_URL)}"><\/script>`,
    '</body>',
    '</html>',
  ].join('\n');
}

// Marpのレンダリング結果には自動縮小（コードブロック・fit見出し）用のスクリプトが含まれる。
// 実行するとそれらの要素がシャドウDOMへ移され、dom-to-pptxから中身が見えなくなる
// （コードブロックが空の図形になる）ため、出力専用の文書では実行しない。
function withoutScripts(html) {
  return String(html || '').replace(/<script\b[\s\S]*?<\/script>/gi, '');
}

function neutralizeStyleEnd(css) {
  return String(css || '').replace(/<\/style/gi, '<\\/style');
}

/**
 * iframe内のスライド（SVG 1枚 = スライド1枚）から、変換の起点にする要素を順番どおりに取り出す。
 *
 * 通常のスライドはforeignObject直下のsectionをそのまま使う。
 * 高度な背景（![bg]）を使うスライドは、Marpが「背景」「本文」「ページ番号等」のsectionを
 * 別々のforeignObjectへ描画する（分割背景では本文のforeignObjectがスライドの一部の幅しかない）。
 * 本文のsectionだけを渡すと背景が失われ、本文がスライド全体の幅へ引き伸ばされるため、
 * 先頭（スライド全面）のforeignObjectへ他のsectionを元の位置のまま絶対配置で移し、
 * そのforeignObjectをスライドの起点にする。CSSの`foreignObject > section`の対応は保たれる。
 */
export function selectSlideRoots(doc) {
  const svgs = Array.from(doc.querySelectorAll('div.marpit > svg[data-marpit-svg]'));
  return svgs
    .map((svg) => {
      const objects = Array.from(svg.querySelectorAll(':scope > foreignObject'));
      if (objects.length <= 1) {
        return svg.querySelector(':scope > foreignObject > section');
      }
      const [base, ...others] = objects;
      const svgRect = svg.getBoundingClientRect();
      for (const object of others) {
        for (const section of Array.from(object.querySelectorAll(':scope > section'))) {
          const rect = section.getBoundingClientRect();
          section.style.position = 'absolute';
          section.style.left = `${rect.left - svgRect.left}px`;
          section.style.top = `${rect.top - svgRect.top}px`;
          section.style.width = `${rect.width}px`;
          section.style.height = `${rect.height}px`;
          base.appendChild(section);
        }
      }
      return base;
    })
    .filter(Boolean);
}

// dom-to-pptx 2.1.2 は、単一の ul の各 li からネイティブ段落を作る。
// 左の追加幅 20px ごとに lvl が 1 上がる。
const LIST_INLINE_TAGS = 'em, strong, s, del, a, code, span, b, i, sub, sup';

function collectListRows(win, list, depth, rows) {
  if (depth > 8 || !list.matches('ul')) return false;
  for (const item of list.children) {
    if (!item.matches('li:not([value])')) return false;
    const nested = item.querySelector(':scope > :is(ol, ul)');
    // 子リストの後に本文が続く項目や、画像・複数段落を含む項目は元の処理に任せる。
    let hasText = false;
    let pastNestedList = false;
    for (const node of item.childNodes) {
      if (node === nested) {
        pastNestedList = true;
        continue;
      }
      if (node.nodeType === 8) continue;
      if (node.nodeType === 3 && !node.textContent.trim()) continue;
      if (pastNestedList) return false;
      if (node.nodeType === 1 &&
        (!node.matches(LIST_INLINE_TAGS) || node.querySelector(`:not(${LIST_INLINE_TAGS})`))) return false;
      hasText ||= !!node.textContent.trim();
    }
    if (!hasText) return false;
    // 自動番号の継続を表現できないため、CSSで番号化した項目も含め、リスト全体を対象外にする。
    const marker = win.getComputedStyle(item).listStyleType;
    if (!['disc', 'circle', 'square'].includes(marker)) return false;
    rows.push({ item, depth, marker, nested });
    if (nested && !collectListRows(win, nested, depth + 1, rows)) return false;
  }
  return true;
}

function prepareNestedLists(win, section) {
  const roots = Array.from(section.querySelectorAll('ul'))
    .filter(list => !list.parentElement.closest('ul, ol') && list.querySelector('li > :is(ol, ul)'));
  for (const root of roots) {
    const rows = [];
    if (!collectListRows(win, root, 0, rows)) continue;

    for (const { item, depth, marker, nested } of rows) {
      if (nested) nested.remove();
      item.style.listStyleType = marker;
      item.style.marginLeft = `${depth * 20}px`;
      root.appendChild(item);
    }
  }
}

/**
 * 画像（url()・グラデーション）を内容に持つ::before/::afterに目印を付け、出力専用の文書で非表示にする。
 * dom-to-pptxはこれらの疑似要素の内容をテキストとして書き出してしまうため。
 */
export function hideImagePseudoElements(win, sections) {
  const pattern = /url\(|gradient\(|image-set\(/i;
  for (const section of sections) {
    for (const el of [section, ...section.querySelectorAll('*')]) {
      for (const pseudo of ['before', 'after']) {
        const content = win.getComputedStyle(el, `::${pseudo}`).content;
        if (content && pattern.test(content)) el.setAttribute(`data-pptx-hide-${pseudo}`, '');
      }
    }
  }
}

/**
 * スピーカーノートをsectionへ添える。dom-to-pptxは[data-pptx-notes]を持つ子要素の
 * テキストをノートとして読む（属性値ではない）。<template>の中身は描画されないため、
 * スライドの見た目や変換対象の要素には影響しない。
 */
export function attachNote(section, note) {
  const text = String(note || '');
  if (!text.trim()) return;
  const template = section.ownerDocument.createElement('template');
  template.setAttribute('data-pptx-notes', '');
  template.content.textContent = text;
  section.appendChild(template);
}

/* ================================================================
   共通背景のスライドマスター化（#53）
   ================================================================ */

// PowerPointのレイアウト名。PptxGenJSは画像パーツの名前にも使うため、英数字と記号だけにする。
export const COMMON_BACKGROUND_LAYOUT = 'MarkdownUtil-Common-Background';

/**
 * 各スライドの背景（計算後のスタイル）から、2枚以上で完全に同じ背景を「共通背景」として選ぶ。
 * マスター（レイアウト）の背景は画像1枚だけで表すため、背景が画像1つ・配置がcover/contain・
 * 位置が中央（Marpの既定）で、containの場合は繰り返さないものに限る。
 * @param {Array<{ image: string, size: string, position: string, repeat: string, color: string }|null>} backgrounds
 * @returns {{ key: string, background: object, indexes: number[] } | null}
 */
export function pickCommonBackground(backgrounds) {
  const groups = new Map();
  backgrounds.forEach((bg, index) => {
    if (!bg) return;
    const single = /^url\((["']?)[^"')]+\1\)$/.test(bg.image);
    const centered = bg.position === '50% 50%';
    const fits = bg.size === 'cover' || (bg.size === 'contain' && bg.repeat === 'no-repeat');
    if (!single || !centered || !fits) return;
    const key = JSON.stringify([bg.image, bg.size, bg.position, bg.repeat, bg.color]);
    const group = groups.get(key) || { key, background: bg, indexes: [] };
    group.indexes.push(index);
    groups.set(key, group);
  });
  let best = null;
  for (const group of groups.values()) {
    if (group.indexes.length >= 2 && (!best || group.indexes.length > best.indexes.length)) best = group;
  }
  return best;
}

function imageUrlOf(cssImage) {
  const match = cssImage.match(/^url\((["']?)(.*)\1\)$/);
  return match ? match[2] : null;
}

function loadImage(win, src) {
  return new Promise((resolve, reject) => {
    const image = new win.Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('background image failed to load'));
    image.src = src;
  });
}

/**
 * 共通背景を、スライドと同じ縦横比のPNGへ描く（背景色＋cover/containで中央に配置した画像）。
 * dom-to-pptxがスライドごとの背景に行っている処理と同じく、スライド寸法の2倍の解像度で描く。
 */
async function renderMasterBackground(win, background, size) {
  const image = await loadImage(win, imageUrlOf(background.image));
  const scale = 2;
  const canvas = win.document.createElement('canvas');
  canvas.width = Math.round(size.width * scale);
  canvas.height = Math.round(size.height * scale);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = background.color;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const ratio = background.size === 'cover'
    ? Math.max(canvas.width / image.naturalWidth, canvas.height / image.naturalHeight)
    : Math.min(canvas.width / image.naturalWidth, canvas.height / image.naturalHeight);
  const w = image.naturalWidth * ratio;
  const h = image.naturalHeight * ratio;
  ctx.drawImage(image, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
  return canvas.toDataURL('image/png');
}

/**
 * 共通背景を持つスライドを、背景付きのレイアウト（スライドマスター側）で作るよう準備する。
 * 対象のスライドは、出力用の文書でだけ背景を外して data-mdutil-master を付ける
 * （個別の背景・![bg]・背景色の異なるスライドは、従来どおりスライド上に背景を出力する）。
 * @returns {Promise<{ title: string, data: string } | null>}
 */
export async function prepareCommonBackground(win, roots, size) {
  const backgrounds = roots.map((root) => {
    if (root.tagName.toLowerCase() !== 'section') return null; // ![bg] のスライド（foreignObject）は対象外
    const style = win.getComputedStyle(root);
    if (!style.backgroundImage || style.backgroundImage === 'none') return null;
    return {
      image: style.backgroundImage,
      size: style.backgroundSize,
      position: style.backgroundPosition,
      repeat: style.backgroundRepeat,
      color: style.backgroundColor,
    };
  });
  const common = pickCommonBackground(backgrounds);
  if (!common) return null;

  let data;
  try {
    data = await renderMasterBackground(win, common.background, size);
  } catch {
    return null; // 描けない場合は従来どおりスライドごとに背景を出力する
  }
  for (const index of common.indexes) {
    const section = roots[index];
    section.setAttribute('data-mdutil-master', '');
    section.style.setProperty('background-image', 'none', 'important');
    section.style.setProperty('background-color', 'transparent', 'important');
  }
  return { title: COMMON_BACKGROUND_LAYOUT, data };
}

function loadExportFrame(srcdoc) {
  return new Promise((resolve, reject) => {
    const frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true');
    frame.tabIndex = -1;
    frame.title = 'PPTX出力用（非表示）';
    // display:none/visibility:hiddenではレイアウト・計算後スタイルが得られず、
    // dom-to-pptxが要素を非表示として読み飛ばすため、画面外へ配置する。
    frame.style.cssText = [
      'position: fixed', 'left: -100000px', 'top: 0',
      'width: 2000px', 'height: 1200px', 'border: 0',
      'pointer-events: none',
    ].join(';');
    frame.addEventListener('load', () => resolve(frame), { once: true });
    frame.addEventListener('error', () => reject(new Error('export frame failed to load')), { once: true });
    frame.srcdoc = srcdoc;
    document.body.appendChild(frame);
  });
}

/**
 * レンダリング済みのスライドを.pptxへ変換する。
 * @param {{ html: string, css: string }} payload getRenderedPayload()の結果
 * @param {(index: number) => string} getNote スライドごとのスピーカーノート
 * @returns {Promise<Blob>}
 */
export async function buildPptxBlob(payload, getNote) {
  if (!payload || !payload.html) {
    throw new PptxExportError('表示できるスライドがありません。Markdownを入力してください。');
  }

  let frame;
  try {
    try {
      frame = await loadExportFrame(buildExportDocument(payload));
    } catch (cause) {
      throw new PptxExportError('PPTX出力機能を読み込めませんでした。ページを再読み込みしてください。', { cause });
    }

    const win = frame.contentWindow;
    const lib = win && win.domToPptx;
    if (!lib || typeof lib.exportToPptx !== 'function') {
      throw new PptxExportError('PPTX出力機能を読み込めませんでした。ページを再読み込みしてください。');
    }

    // Webフォントの読み込み完了を待ってから計測する（同梱フォントのみ。外部取得はしない）。
    if (win.document.fonts && win.document.fonts.ready) {
      await win.document.fonts.ready;
    }

    const sections = selectSlideRoots(win.document);
    if (sections.length === 0) {
      throw new PptxExportError('表示できるスライドがありません。Markdownを入力してください。');
    }
    const size = slideSizeOf(payload.html);
    const master = await prepareCommonBackground(win, sections, size);
    hideImagePseudoElements(win, sections);
    await resolveExportFonts(win, sections);
    for (const section of sections) prepareNestedLists(win, section);
    sections.forEach((section, index) => attachNote(section, getNote ? getNote(index) : ''));

    let blob;
    try {
      blob = await lib.exportToPptx(sections, {
        skipDownload: true,
        // 自動検出したWebフォントの取得・埋め込みは行わない（閉域利用・ライセンス・外部通信の観点）。
        autoEmbedFonts: false,
        fonts: [],
        width: size.width / PX_PER_INCH,
        height: size.height / PX_PER_INCH,
        // 共通背景をスライドマスター（レイアウト）側に1つだけ置く（#53。dom-to-pptxへの修正で対応）
        ...(master ? { mdutilMaster: master } : {}),
      });
    } catch (cause) {
      throw new PptxExportError('PPTXファイルを作成できませんでした。スライドの内容を確認して、もう一度お試しください。', { cause });
    }
    if (!(blob instanceof win.Blob || blob instanceof Blob)) {
      throw new PptxExportError('PPTXファイルを作成できませんでした。スライドの内容を確認して、もう一度お試しください。');
    }
    // iframeを破棄した後もダウンロードできるよう、親ウィンドウのBlobへ写す。
    return new Blob([await blob.arrayBuffer()], {
      type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    });
  } finally {
    if (frame) frame.remove();
  }
}
