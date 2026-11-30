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
