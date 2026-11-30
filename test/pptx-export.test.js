// pptx-export.test.js
// pptx-export.jsのうち、ブラウザ（iframe・dom-to-pptx）を必要としない部分を検証する。
// 実際の.pptx生成はdom-to-pptxがブラウザのレイアウト計測に依存するため、
// docs/TESTING.mdの「PPTX出力」の手順で実ブラウザから確認する。

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';

import { buildExportDocument, slideSizeOf } from '../js/pptx-export.js';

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

test('buildExportDocument: フォントを游ゴシックに統一し、変換できない装飾を外すCSSを含む', () => {
  const doc = buildExportDocument({ html: SVG_169, css: '' });

  assert.match(doc, /font-family: "Yu Gothic"/);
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
