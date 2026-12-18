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
