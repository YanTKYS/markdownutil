// pdf-partial.test.js
// pdf-partial.js のうち、WASMを使わない部分（ページの分割・Markdownの組み立て）を検証する。
// 実際の部分変換は converter-wasm.test.js で、同梱のWASMを使って確認する。

import test from 'node:test';
import assert from 'node:assert/strict';

import { buildPartialMarkdown, splitPages } from '../js/pdf-partial.js';

test('splitPages: <!-- Page N --> の目印でページごとの本文に分ける', () => {
  const sections = splitPages('<!-- Page 1 -->\n\n一枚目\n\n<!-- Page 4 -->\n\n四枚目\n本文\n\n<!-- Page 6 -->\n\n');

  assert.deepEqual([...sections.entries()], [[1, '一枚目'], [4, '四枚目\n本文'], [6, '']]);
  assert.equal(splitPages('').size, 0);
});

test('buildPartialMarkdown: 冒頭に除外ページを明記し、除外した位置に注記を残す（連続ページはまとめる）', () => {
  const sections = new Map([[1, 'A'], [4, 'D'], [7, 'G']]);
  const md = buildPartialMarkdown(sections, 7, [2, 3, 5, 6]);

  assert.equal(md, [
    '> **注意：このMarkdownは、PDFの一部のページを含みません。** 全7ページのうち、2〜3, 5〜6ページ目は文字として読み取れない画像のみのページのため、変換していません（OCRには対応していません）。内容は元の文書かOCR済みのPDFで確認してください。',
    'A',
    '> 〔2〜3ページ目：画像のみのページのため未変換〕',
    'D',
    '> 〔5〜6ページ目：画像のみのページのため未変換〕',
    'G',
    '',
  ].join('\n\n').replace(/\n\n$/, '\n'));
});

test('buildPartialMarkdown: 先頭・末尾のページを除外した場合も位置を示す', () => {
  const md = buildPartialMarkdown(new Map([[2, '本文']]), 3, [1, 3]);

  assert.match(md, /全3ページのうち、1, 3ページ目は/);
  assert.match(md, /\n\n> 〔1ページ目：画像のみのページのため未変換〕\n\n本文\n\n> 〔3ページ目：画像のみのページのため未変換〕\n$/);
});

/* ---- PRレビュー指摘（#56）: 全範囲の表示・抽出できなかったページの表現 ---- */

const twelveRanges = [2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24];

test('formatPageRanges: 短い通知は10範囲で省略し、{ all: true }では省略しない', async () => {
  const { formatPageRanges } = await import('../js/converter.js');

  assert.equal(formatPageRanges(twelveRanges), '2, 4, 6, 8, 10, 12, 14, 16, 18, 20 ほか');
  assert.equal(formatPageRanges(twelveRanges, { all: true }), '2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24');
});

test('buildPartialMarkdown: 非連続の除外ページが11範囲以上でも、冒頭に全ページを記録する', () => {
  const sections = new Map(Array.from({ length: 25 }, (_, i) => [i + 1, `本文${i + 1}`]).filter(([p]) => !twelveRanges.includes(p)));
  const md = buildPartialMarkdown(sections, 25, twelveRanges);
  const head = md.split('\n\n')[0];

  assert.match(head, /全25ページのうち、2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24ページ目は/);
  assert.ok(!head.includes('ほか'), '冒頭の記録が省略されている');
  assert.equal((md.match(/〔\d+ページ目：画像のみのページのため未変換〕/g) || []).length, 12);
});

test('buildPartialMarkdown: 文字を抽出できなかったページは「画像のみ」と断定せず、理由を分けて記録する', () => {
  const md = buildPartialMarkdown(new Map([[1, 'A'], [4, 'D']]), 5, [2], [3, 5]);

  assert.match(md, /全5ページのうち、2ページ目は文字として読み取れない画像のみのページのため、3, 5ページ目は文字を抽出できなかったため、変換していません/);
  assert.match(md, /> 〔2ページ目：画像のみのページのため未変換〕\n\n> 〔3ページ目：文字を抽出できなかったため未変換〕\n\nD\n\n> 〔5ページ目：文字を抽出できなかったため未変換〕\n$/);
});
