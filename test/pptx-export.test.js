// pptx-export.test.js
// pptx-export.jsのうち、ブラウザ（iframe・dom-to-pptx）を必要としない部分を検証する。
// 実際の.pptx生成はdom-to-pptxがブラウザのレイアウト計測に依存するため、
// docs/TESTING.mdの「PPTX出力」の手順で実ブラウザから確認する。

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';

import {
  buildExportDocument,
  chooseExportFont,
  FALLBACK_MONO_FAMILIES,
  FALLBACK_SANS_FAMILIES,
  parseFontFamilies,
  slideSizeOf,
} from '../js/pptx-export.js';

const SVG_169 = '<div class="marpit"><svg data-marpit-svg="" viewBox="0 0 1280 720"><foreignObject width="1280" height="720"><section id="1"><h1>題名</h1></section></foreignObject></svg></div>';

test('slideSizeOf: MarpのSVGのviewBoxからスライドの寸法を求める（16:9 / 4:3）', () => {
  assert.deepEqual(slideSizeOf(SVG_169), { width: 1280, height: 720 });
  assert.deepEqual(slideSizeOf('<svg data-marpit-svg="" viewBox="0 0 960 720">'), { width: 960, height: 720 });
  assert.deepEqual(slideSizeOf(''), { width: 1280, height: 720 });
});

test('buildExportDocument: スライドを元の寸法で配置し、dom-to-pptxを同梱ファイルから読み込む', () => {
  const doc = buildExportDocument({ html: SVG_169, css: 'section { color: red; }' });

  assert.match(doc, /^<!DOCTYPE html>/);
  assert.match(doc, /section \{ color: red; \}/);
  assert.match(doc, /svg\[data-marpit-svg\] \{ display: block; width: 1280px; height: 720px; \}/);
  assert.match(doc, /<h1>題名<\/h1>/);
  assert.match(doc, /<script src="[^"]*\/vendor\/dom-to-pptx\/dom-to-pptx\.bundle\.js"><\/script>/);
  assert.ok(!/https?:\/\/(?!127\.0\.0\.1)[^"]*cdn/i.test(doc), 'CDN等の外部URLを参照している');
});

test('buildExportDocument: Marpの自動縮小スクリプトは実行させない（コードブロックが空になるため）', () => {
  const html = `${SVG_169}<script>!function(){customElements.define('marp-pre', class {})}();</script>`;
  const doc = buildExportDocument({ html, css: '' });

  assert.ok(!doc.includes('marp-pre'), 'Marpのスクリプトが出力用の文書に残っている');
  assert.equal((doc.match(/<script\b/g) || []).length, 1, 'dom-to-pptxの読み込み以外のscriptがある');
});

test('buildExportDocument: テーマCSS内の</style>で<style>を抜け出させない', () => {
  const doc = buildExportDocument({ html: SVG_169, css: 'a::after { content: "</style><script>alert(1)</script>"; }' });

  assert.ok(!doc.includes('</style><script>alert(1)'));
});

test('buildExportDocument: 変換できない装飾を外すCSSを含み、フォントは一律に上書きしない', () => {
  const doc = buildExportDocument({ html: SVG_169, css: '' });

  // v0.8.0では游ゴシックを!importantで一律指定していたため、MarkdownのCSSのフォント指定が無視された（#41）。
  assert.ok(!/font-family:[^;]*!important/.test(doc), 'フォントを一律に上書きしている');
  assert.match(doc, /section code:not\(pre code\) \{ border-radius: 0 !important; \}/);
  assert.match(doc, /foreignObject > section \{ background-image: none; \}/);
  assert.match(doc, /\[data-pptx-hide-before\]::before \{ content: none !important; \}/);
});

test('vendor/dom-to-pptx: npm配布物のブラウザ向けバンドルとライセンスを同梱している', () => {
  const dir = new URL('../vendor/dom-to-pptx/', import.meta.url);
  const pkg = JSON.parse(readFileSync(new URL('package.json', dir), 'utf8'));

  assert.equal(pkg.name, 'dom-to-pptx');
  assert.equal(pkg.license, 'MIT');
  for (const name of ['dom-to-pptx.bundle.js', 'LICENSE']) {
    assert.ok(statSync(new URL(name, dir)).size > 0, `${name} が無いか空`);
  }
  // PPTX出力が依存するAPI（UMDのグローバルdomToPptx.exportToPptx）を公開している。
  const bundle = readFileSync(new URL('dom-to-pptx.bundle.js', dir), 'utf8');
  assert.match(bundle, /factory\(global\.domToPptx = \{\}\)/);
  assert.match(bundle, /exports\.exportToPptx = exportToPptx/);
});

/* ---- フォントの選択（#41: 計測に使うフォントとPPTXのフォントをそろえる） ---- */

function fakeProbe(installed, japanese) {
  return {
    installed: (name) => installed.includes(name),
    hasJapanese: (name) => japanese.includes(name),
  };
}

test('parseFontFamilies: 引用符を外し、指定順の配列にする', () => {
  assert.deepEqual(
    parseFontFamilies('-apple-system, BlinkMacSystemFont, "Segoe UI", \'Noto Sans\', sans-serif'),
    ['-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Noto Sans', 'sans-serif'],
  );
});

test('chooseExportFont: MarkdownのCSSで指定したフォントが使えれば、それを優先する', () => {
  const probe = fakeProbe(['Meiryo', 'Yu Gothic'], ['Meiryo', 'Yu Gothic']);

  assert.equal(chooseExportFont(['Meiryo', 'sans-serif'], { japanese: true, monospace: false }, probe), 'Meiryo');
});

test('chooseExportFont: PowerPointに無い名前・未導入のフォントは飛ばして次の候補へ進む', () => {
  const probe = fakeProbe(['IPAGothic', 'Yu Gothic'], ['IPAGothic', 'Yu Gothic']);

  assert.equal(
    chooseExportFont(['-apple-system', 'BlinkMacSystemFont', 'Meiryo', 'IPAGothic', 'sans-serif'], { japanese: true, monospace: false }, probe),
    'IPAGothic',
  );
});

test('chooseExportFont: 日本語を含む要素には、日本語の字形を持たないフォントを選ばない', () => {
  const probe = fakeProbe(['Segoe UI', 'Yu Gothic'], ['Yu Gothic']);
  const families = ['-apple-system', 'Segoe UI', 'sans-serif'];

  assert.equal(chooseExportFont(families, { japanese: true, monospace: false }, probe), 'Yu Gothic');
  assert.equal(chooseExportFont(families, { japanese: false, monospace: false }, probe), 'Segoe UI');
});

test('chooseExportFont: 指定に使えるものが無ければ既定候補（本文は游ゴシック、コードはConsolas）から選ぶ', () => {
  const probe = fakeProbe(['Yu Gothic', 'Consolas'], ['Yu Gothic']);

  assert.equal(FALLBACK_SANS_FAMILIES[0], 'Yu Gothic');
  assert.equal(FALLBACK_MONO_FAMILIES[0], 'Consolas');
  assert.equal(chooseExportFont(['Lato', 'sans-serif'], { japanese: true, monospace: false }, probe), 'Yu Gothic');
  assert.equal(chooseExportFont(['Roboto Mono', 'monospace'], { japanese: false, monospace: true }, probe), 'Consolas');
});

test('chooseExportFont: 候補が1つも使えなければnull（フォントを変更しない）', () => {
  assert.equal(chooseExportFont(['Lato', 'sans-serif'], { japanese: true, monospace: false }, fakeProbe([], [])), null);
});

/* ---- dom-to-pptxへの修正（#41: tools/patch-dom-to-pptx.mjs） ---- */

test('vendor/dom-to-pptx: MarkdownUtilの修正（1行テキストの余裕幅・箇条書きの余白）が適用されている', async () => {
  const bundle = readFileSync(new URL('../vendor/dom-to-pptx/dom-to-pptx.bundle.js', import.meta.url), 'utf8');
  const { PATCH_MARKER } = await import('../tools/patch-dom-to-pptx.mjs');

  // 補助関数（開始・終了）＋5箇所の呼び出し。vendorを更新したときに修正の当て忘れを検知する。
  assert.equal(bundle.split(PATCH_MARKER).length - 1, 7);
  for (const name of ['mdutilWidenSingleLineText', 'mdutilWidenPseudoText', 'mdutilListMargin']) {
    assert.match(bundle, new RegExp(`function ${name}\\(`), `${name}が無い`);
  }
});

test('tools/patch-dom-to-pptx.mjs: 置換対象が見つからない配布物には当てない', async () => {
  const { patchBundle } = await import('../tools/patch-dom-to-pptx.mjs');

  assert.throws(() => patchBundle('別の内容'), /置換対象が0箇所/);
});

/* ---- 同梱バンドルに出力された補助関数そのものの動作（#41 レビュー指摘: エスケープ消失の検知） ---- */

const XHTML = 'http://www.w3.org/1999/xhtml';
const SVG = 'http://www.w3.org/2000/svg';

/** vendorのバンドルから、MarkdownUtilが追加した補助関数を取り出して模擬DOMの上で使えるようにする。 */
function loadBundleHelpers() {
  const bundle = readFileSync(new URL('../vendor/dom-to-pptx/dom-to-pptx.bundle.js', import.meta.url), 'utf8');
  const start = bundle.indexOf('// [MarkdownUtil patch #41] ここから');
  const end = bundle.indexOf('// [MarkdownUtil patch #41] ここまで');
  assert.ok(start >= 0 && end > start, '補助関数の範囲が見つからない');
  const styles = new Map();
  const win = { getComputedStyle: (el) => styles.get(el) };
  const factory = new Function('window', 'document', 'PX_TO_INCH',
    `${bundle.slice(start, end)}\nreturn { mdutilIsDecorated, mdutilGrowBounds, mdutilApplySlack };`);
  return { ...factory(win, {}, 1 / 96), styles };
}

function el(helpers, { tag = 'div', ns = XHTML, rect, style = {}, parent = null }) {
  const node = { tagName: tag.toUpperCase(), namespaceURI: ns, parentElement: parent, children: [], offsetParent: null,
    getBoundingClientRect: () => ({ ...rect, width: rect.right - rect.left, height: rect.bottom - rect.top }) };
  if (parent) parent.children.push(node);
  helpers.styles.set(node, {
    display: 'block', position: 'static', backgroundImage: 'none', backgroundColor: 'rgba(0, 0, 0, 0)',
    borderTopWidth: '0px', borderRightWidth: '0px', borderBottomWidth: '0px', borderLeftWidth: '0px',
    borderTopStyle: 'none', borderRightStyle: 'none', borderBottomStyle: 'none', borderLeftStyle: 'none',
    overflowX: 'visible', paddingLeft: '0px', paddingRight: '0px', ...style,
  });
  return node;
}

/** スライド（foreignObject直下のsection、幅1280px）を作る。 */
function slide(helpers) {
  const fo = el(helpers, { tag: 'foreignObject', ns: SVG, rect: { left: 0, right: 1280, top: 0, bottom: 720 } });
  return el(helpers, { tag: 'section', parent: fo, rect: { left: 0, right: 1280, top: 0, bottom: 720 } });
}

/** 幅300px・文字の大きさ30pxの1行の文字枠に余裕幅を足し、結果の幅（px）を返す。 */
function widenedWidth(helpers, textNode, box) {
  const options = { x: box.left / 96, y: box.top / 96, w: (box.right - box.left) / 96, h: (box.bottom - box.top) / 96 };
  const config = { scale: 1, offX: 0, offY: 0, rootX: 0, rootY: 0 };
  const bounds = helpers.mdutilGrowBounds(textNode, true, { ...box, width: box.right - box.left, height: box.bottom - box.top });
  helpers.mdutilApplySlack(options, { ...box, width: box.right - box.left }, bounds, 30, config);
  return Math.round(options.w * 96 * 10) / 10;
}

test('補助関数: 計算後の透明色（rgba(0, 0, 0, 0)・transparent）は装飾として扱わない', () => {
  const helpers = loadBundleHelpers();
  const style = (s) => ({ backgroundImage: 'none', backgroundColor: 'rgba(0, 0, 0, 0)', overflowX: 'visible', display: 'block',
    borderTopWidth: '0px', borderRightWidth: '0px', borderBottomWidth: '0px', borderLeftWidth: '0px', ...s });

  assert.equal(helpers.mdutilIsDecorated(style({})), false);
  assert.equal(helpers.mdutilIsDecorated(style({ backgroundColor: 'transparent' })), false);
  assert.equal(helpers.mdutilIsDecorated(style({ backgroundColor: 'rgba(255, 255, 255, 0)' })), false);
  assert.equal(helpers.mdutilIsDecorated(style({ backgroundColor: 'rgb(255, 255, 255)' })), true);
  assert.equal(helpers.mdutilIsDecorated(style({ backgroundColor: 'rgba(0, 0, 0, 0.5)' })), true);
  assert.equal(helpers.mdutilIsDecorated(style({ borderLeftWidth: '4px', borderLeftStyle: 'solid' })), true);
});

test('補助関数: 透明な中間の箱は越えて、外側の境界まで余裕幅を確保する', () => {
  const helpers = loadBundleHelpers();
  const section = slide(helpers);
  const wrapper = el(helpers, { parent: section, rect: { left: 70, right: 370, top: 100, bottom: 140 } });
  const p = el(helpers, { tag: 'p', parent: wrapper, rect: { left: 70, right: 370, top: 100, bottom: 140 } });
  const text = { nodeType: 3, parentElement: p };

  // 余裕幅 = max(文字1字分 30px, 幅の6% 18px) = 30px
  assert.equal(widenedWidth(helpers, text, { left: 70, right: 370, top: 100, bottom: 140 }), 330);
});

test('補助関数: 背景のある箱の中では、その内容領域を越えて広げない', () => {
  const helpers = loadBundleHelpers();
  const section = slide(helpers);
  const card = el(helpers, { parent: section, rect: { left: 70, right: 380, top: 100, bottom: 140 },
    style: { backgroundColor: 'rgb(240, 240, 240)' } });
  const p = el(helpers, { tag: 'p', parent: card, rect: { left: 70, right: 370, top: 100, bottom: 140 } });

  assert.equal(widenedWidth(helpers, { nodeType: 3, parentElement: p }, { left: 70, right: 370, top: 100, bottom: 140 }), 310);
});

test('補助関数: 同じ行に並ぶブロック（2列の配置）の手前までしか広げない', () => {
  const helpers = loadBundleHelpers();
  const section = slide(helpers);
  const left = el(helpers, { tag: 'p', parent: section, rect: { left: 70, right: 330, top: 100, bottom: 140 } });
  el(helpers, { tag: 'p', parent: section, rect: { left: 380, right: 640, top: 100, bottom: 140 } });

  assert.equal(widenedWidth(helpers, { nodeType: 3, parentElement: left }, { left: 70, right: 370, top: 100, bottom: 140 }), 310);
});
