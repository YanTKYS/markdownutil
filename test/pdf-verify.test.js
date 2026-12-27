// pdf-verify.test.js
// 変換結果と元のPDFの照合（#71）を検証する。照合の判定と注記の組み立ては単体で、帳票の変換は、同梱の
// AnyDoc・pdf-inspector・PDF.jsを実際に動かして確かめる。架空の帳票はtest/helpers/pdf-write.jsで組み立てる。

import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { convertToMarkdown } from '../js/converter.js';
import { convertPdfExcludingPages } from '../js/pdf-partial.js';
import {
  checkNote, checkPartialConversion, checkSummary, findMissingText, linesOfPage, needsAttention, verifyConversion,
} from '../js/pdf-verify.js';
import { renderMarkdown } from '../js/preview.js';
import { buildDocxBlob } from '../js/word-export.js';
import { buildFormPdf, buildPdf } from './helpers/pdf-write.js';

// PDF.jsは読み込み時に描画用のクラスを参照する。文字を読むだけなので、Nodeでは空のクラスで足りる。
for (const name of ['DOMMatrix', 'Path2D', 'ImageData']) globalThis[name] ??= class {};

// 同梱ファイルのfetch（file:URL）を成立させる。blockedに一致するURLは、404相当として失敗させる。
const originalFetch = globalThis.fetch;
let blocked = null;
globalThis.fetch = async (input, options) => {
  const url = String(input?.url ?? input);
  if (!url.startsWith('file:')) return originalFetch(input, options);
  if (blocked?.test(url)) return new Response('not found', { status: 404 });
  return new Response(readFileSync(new URL(url)), { headers: { 'content-type': 'application/wasm' } });
};

const NOTHING = { shortage: 0, missing: [], pageNumbers: [] };

/* ---- 照合の判定 ---- */

test('findMissingText: 足りない数字・語をページごとに示し、空白・全角半角・表への組み替えの違いは無視する', () => {
  const pages = [['受付番号 ２０２６-００１', '請求金額 12,000 円'], ['受付番号 2026-002', '請求金額 12,000 円', '8902']];
  const complete = '|受付番号|2026-001|\n|--|--|\n|請求金額|12,000円|\n\n**受付番号** 2026-002 請求金額 12,000 円\n\n8902';
  assert.deepEqual(findMissingText(pages, complete), NOTHING);

  // 「受付番号」「2026」は1か所足りないが、どちらのページから抜けたかは全体の数だけでは決まらない
  const lost = findMissingText(pages, '受付番号 2026-001 請求金額 12,000 円\n\n請求金額 12,000 円\n\n18902');
  assert.deepEqual(lost.missing.map(({ page }) => page), [1, 2]);
  assert.ok(lost.missing[1].words.includes('8902'), '「18902」を「8902」と取り違えている');

  // ページごとの本文があれば、抜けたページだけを示す
  const sections = new Map([[1, '受付番号 2026-001 請求金額 12,000 円'], [2, '請求金額 12,000 円']]);
  assert.deepEqual(findMissingText(pages, [...sections.values()].join('\n\n'), sections).missing,
    [{ page: 2, words: ['受付番号', '2026-002', '8902'] }]);

  // リンク先・目印・文字参照の数字は、本文の数字として数えない
  assert.ok(findMissingText([['番号 8901']], '番号 [x](http://a/8901) <!-- Page 8901 --> &#8901;').shortage > 0);
});

test('findMissingText: 数量・ゼロ埋めの番号・1か所だけの数字を、ページ番号とみなして見逃さない', () => {
  const missing = (pages, markdown) => findMissingText(pages, markdown).missing.map(({ page, words }) => [page, ...words]);
  assert.deepEqual(missing([['数量', '10']], '数量'), [[1, '10']]);
  assert.deepEqual(missing([['番号', '0010'], ['番号', '0011'], ['番号', '0012']], '番号 番号 番号'), [[1, '0010'], [2, '0011'], [3, '0012']]);
  assert.deepEqual(missing([['番号', '8901'], ['番号', '8902'], ['番号', '8903']], '番号 番号 番号'), [[1, '8901'], [2, '8902'], [3, '8903']]);
  assert.deepEqual(missing([['数量', '5'], ['本文'], ['本文']], '数量 本文 本文'), [[1, '5']]);
  assert.deepEqual(missing([['期限', '4/10'], ['本文'], ['本文']], '期限 本文 本文'), [[1, '4/10']]);
});

test('findMissingText: ページ番号と分かる書き方だけを除き、数字だけの並びは断定せずに区別して示す', () => {
  const bodies = ['本文一', '本文二', '本文三'];
  const check = (footer) => findMissingText(bodies.map((text, i) => [text, footer(i + 1)]), bodies.join('\n\n'));
  for (const footer of [(n) => `- ${n} -`, (n) => `${n} / 3`, (n) => `${n + 2} / 9`, (n) => `${n}ページ`, (n) => `Page ${n} of 3`]) {
    assert.deepEqual(check(footer), NOTHING, footer(1));
  }
  const bare = check(String);
  assert.deepEqual([bare.shortage, bare.pageNumbers.map(({ word }) => word)], [0, ['1', '2', '3']]);
  assert.equal(needsAttention(bare), false);
  assert.match(checkSummary(bare), /ページ番号とみられる数字（1〜3ページ目）は、変換結果にありません/);
  assert.match(checkNote(bare), /受付番号・数量等でないか、元のPDFで確認してください/);
});

test('findMissingText: 本文に残っている語は、含まれる数字が別の場所で抜けていても挙げない', () => {
  const pages = [['項目 第2章の概要', '数量 2'], ['合計 12円', '合計 512円']];
  assert.deepEqual(findMissingText(pages, '項目 第2章の概要 数量 合計 12円 合計 512円').missing, [{ page: 1, words: ['2'] }]);
  // 「512円」の一部を「12円」と取り違えない
  assert.deepEqual(findMissingText(pages, '項目 第2章の概要 数量 2 合計 合計 512円').missing, [{ page: 2, words: ['12円'] }]);
});

test('linesOfPage: 入力欄の値を含め、太字に見せるための重ね書きは1回だけ数える', () => {
  const item = (str, x, y, hasEOL = false) => ({ str, transform: [12, 0, 0, 12, x, y], height: 12, hasEOL });
  assert.deepEqual(linesOfPage([item('本文の', 60, 700), item('続き', 96, 700), item('3', 300, 40)]), ['本文の続き', '3']);
  assert.deepEqual(linesOfPage([item('合計', 60, 700), item('合計', 60.3, 700, true), item('8901', 60, 680)], [
    { subtype: 'Widget', fieldType: 'Tx', fieldValue: '77101' },
    { subtype: 'Widget', fieldType: 'Tx', fieldValue: 'secret', password: true },
    { subtype: 'Widget', fieldType: 'Btn', fieldValue: 'Yes' },
    { subtype: 'Link' },
  ]), ['合計', '8901', '77101']);
});

/* ---- 利用者への案内 ---- */

test('checkNote・checkSummary: 知らせることが無ければ何も足さず、あればページと内容を示す', () => {
  for (const check of [null, NOTHING]) {
    assert.equal(checkSummary(check), '');
    assert.equal(checkNote(check), '');
  }
  const many = Array.from({ length: 102 }, (_, i) => String(i));
  const check = { shortage: 9, missing: [{ page: 2, words: ['8902'] }, { page: 3, words: many }], pageNumbers: [] };
  assert.equal(needsAttention(check), true);
  assert.match(checkSummary(check), /変換結果に見つかりません（2〜3ページ目）/);
  assert.match(checkNote(check), /^> \*\*注意：.*\n>\n> - 2ページ目：8902\n> - 3ページ目：0　.*　99　ほか2件\n\n$/);
  assert.match(checkNote({ ...NOTHING, shortage: 3 }), /3文字.*場所は特定できませんでした/);
  assert.match(checkNote({ unverified: true }), /元のPDFと照合できていません/);
});

test('checkNote: PDFの文字がMarkdownの記法・コメントとして働かず、プレビューとWord出力の両方に残る', async () => {
  const words = ['<!--A1', '-->', '**B2**', '[C3](x)', '$4', '&amp;', '`D5`'];
  const markdown = `${checkNote({ shortage: 1, missing: [{ page: 1, words }], pageNumbers: [] })}# 本文\n`;
  const text = renderMarkdown(markdown).replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  assert.ok(text.includes(`1ページ目：${words.join('　')}`), text);

  const word = await convertToMarkdown(new File([await buildDocxBlob(markdown)], 'a.docx'));
  assert.match(word, /このMarkdownに見つかりません/);
  assert.match(word, /D5/);
});

/* ---- 架空の帳票の変換（実際のエンジン） ---- */

// pdf-inspectorは一度読み込むと保持されるため、読み込みに失敗する確認を最初に行う。
test('抜けた行を補う変換ができないときは、最初の結果に抜けた内容を示し、次に開いたときに補う', async () => {
  const lines = (n) => [`Reception No: ${7000 + n}`, `Section ${'ABC'[n - 1]}`, `Amount due ${91000 + n * 7}`];
  const file = new File([buildFormPdf([1, 2, 3].map((n) => ({ lines: lines(n) })))], 'form.pdf');
  const raw = await convertToMarkdown(file);
  blocked = /pdf_inspector_wasm_bg/;
  const failed = await verifyConversion(file, raw);
  blocked = null;
  assert.equal(failed.markdown, raw);
  assert.equal(failed.check.repairFailed, true);
  assert.ok(failed.check.missing.some(({ page, words }) => page === 2 && words.includes('7002')));
  assert.match(checkSummary(failed.check), /もう一度ファイルを開いてください/);
  assert.deepEqual((await verifyConversion(file, raw)).check, NOTHING);
});

describe('架空の帳票の変換', () => {
  const pdf = (bytes) => new File([bytes], 'form.pdf');
  const convert = async (bytes) => {
    const file = pdf(bytes);
    const raw = await convertToMarkdown(file);
    return { raw, ...await verifyConversion(file, raw) };
  };
  const flat = (text) => text.replace(/[\s#]/g, '');
  const assertAll = (markdown, expected) => {
    for (const line of expected) assert.ok(flat(markdown).includes(flat(line)), `「${line}」が無い`);
  };
  const japanese = (n) => [`受付番号 2026-00${n}`, `受付日 令和8年4月${n + 9}日`, `請求金額 ${(12000 + n * 18600).toLocaleString('en-US')} 円`,
    '内容をご確認のうえ処理願います。', `担当部署 ${['総務課', '財政課', '市民課', '福祉課', '建設課', '税務課'][n - 1]}`, `管理番号 2026-00${n}`];
  const english = (n) => [`Reception No: ${7000 + n}`, `Section ${String.fromCharCode(64 + (n % 26))}${n}`, `Amount due ${91000 + n * 7}`];
  const forms = (count, lines) => buildFormPdf(Array.from({ length: count }, (_, i) => ({ lines: lines(i + 1) })));

  test('日本語・英語の帳票: エンジンだけでは消える番号・日付・金額・定型文が、全ページ分残る', async () => {
    const ja = await convert(forms(3, japanese));
    // 前提。更新でここが失敗したら、分けて変換する処理（inspectPages・verifyConversion）が要るかを見直す
    assert.ok(!ja.raw.includes('2026-002') && ja.raw.includes('49,200'));
    assert.deepEqual(ja.check, NOTHING);
    assertAll(ja.markdown, [1, 2, 3].flatMap(japanese));
    assert.equal(ja.markdown.match(/内容をご確認のうえ処理願います/g).length, 3);
    assert.ok(!ja.markdown.includes('<!--'));

    for (const count of [12, 40]) { // 組の大きさが変わるページ数
      const en = await convert(forms(count, english));
      assert.equal(en.check.shortage, 0, `${count}ページ`);
      assertAll(en.markdown, Array.from({ length: count }, (_, i) => english(i + 1)).flat());
    }
  });

  test('2ページの帳票・抜けの無いPDFは、変換結果を変えず注記も付けない', async () => {
    for (const bytes of [forms(2, japanese), buildPdf(['text', 'text', 'text'])]) {
      const { raw, markdown, check } = await convert(bytes);
      assert.deepEqual(check, NOTHING);
      assert.equal(markdown, raw);
    }
  });

  test('数字だけの行・入力欄の値は、変換結果に残るか、必ずページと内容が示される', async () => {
    const lines = (n) => [`架空の集計票 ${'甲乙丙'[n - 1]}`, String(8900 + n), `次の欄 ${'一二三'[n - 1]}`, '入力欄の金額', `終わり ${'東西南'[n - 1]}`];
    const form = await convert(buildFormPdf([1, 2, 3].map((n) => ({ lines: lines(n), spacing: 52, field: `77${n}01` }))));
    assertAll(form.markdown, ['77101', '77201', '77301']);

    for (const numbers of [['10', '12', '7'], ['0010', '0011', '0012'], ['5', null, null], ['1', '2', '3'], ['10', null]]) {
      const { raw, markdown, check } = await convert(buildFormPdf(numbers.map((number, i) => ({
        lines: [`Fictional sheet ${'ABC'[i]}`, `Section ${'KLM'[i]} of the form`, 'Quantity', ...(number ? [[number, 164]] : [])], spacing: 20,
      }))));
      const has = (text, number) => new RegExp(`(?<!\\d)${number}(?!\\d)`).test(text);
      const reported = [...check.missing.flatMap(({ page, words }) => words.map((word) => `${page}:${word}`)),
        ...check.pageNumbers.map(({ page, word }) => `${page}:${word}`)];
      numbers.forEach((number, i) => {
        if (!number) return;
        assert.ok(!has(raw, number), `前提: エンジンだけで${number}が残る`);
        assert.ok(has(markdown, number) || reported.includes(`${i + 1}:${number}`), `${numbers}: ${number}が無警告で欠けた`);
      });
    }
  });

  test('部分変換: 画像のページを除いた帳票でも、残りのページの番号と金額がそろう', async () => {
    const pages = [1, 2, 3, 4, 5, 6].map((n) => ([1, 4, 6].includes(n) ? { lines: japanese(n) } : null));
    const { partial } = await convertToMarkdown(pdf(buildFormPdf(pages))).catch((error) => error);
    const result = await convertPdfExcludingPages(partial);
    assert.deepEqual(result.excluded, [2, 3, 5]);
    assertAll(result.markdown, [1, 4, 6].flatMap(japanese));
    assert.deepEqual(await checkPartialConversion(partial.bytes, result.sections), NOTHING);

    // 補えない行は、部分変換でも示す
    result.sections.set(4, result.sections.get(4).replaceAll('2026-004', ''));
    assert.deepEqual((await checkPartialConversion(partial.bytes, result.sections)).missing, [{ page: 4, words: ['2026-004'] }]);
  });

  test('PDF以外は照合しない。拡張子が無くても、内容がPDFなら照合する', async () => {
    assert.deepEqual(await verifyConversion(new File(['a,b\n1,2\n'], '表.csv'), 'x'), { markdown: 'x', check: null });
    const { check } = await verifyConversion(new File([forms(1, japanese)], '拡張子なし'), '');
    assert.ok(check.shortage > 0);
  });

  test('照合できないとき（壊れたPDF・CMapを読めない）は、成功とせずその旨を示す', async () => {
    assert.deepEqual((await verifyConversion(pdf('%PDF-1.4 broken'), 'x')), { markdown: 'x', check: { unverified: true } });

    // 文字の対応表を持たないPDFは、CMapのデータが無いと読んだ文字が欠けるため、照合に使わない
    const file = pdf(buildFormPdf([{ lines: japanese(1) }], { encoding: 'UniJIS-UTF16-H' }));
    const verify = async () => (await verifyConversion(file, japanese(1).join('\n'))).check;
    blocked = /\.bcmap$/;
    assert.deepEqual(await verify(), { unverified: true });
    blocked = null;
    assert.deepEqual(await verify(), NOTHING); // 復旧後は、読み込み直して照合できる
    assert.ok((await verifyConversion(file, '')).check.shortage > 0, 'CMapで日本語を読めていない');
  });
});
