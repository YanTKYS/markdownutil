// pdf-partial.js
// 画像のみのページ（OCRが必要なページ）を含むPDFを、利用者が了承した場合に限って、
// 文字として読み取れるページだけMarkdownへ変換する（部分変換）。
//
// AnyDoc（toMarkdownBytes）には一部のページだけを変換する引数が無いため、AnyDocが内部で使う
// FirecrawlのPDF抽出エンジンの公式ブラウザ版 @firecrawl/pdf-inspector-wasm（vendor/pdf-inspector/）を
// この機能を使うときだけ読み込み、processPdf(bytes, { pages }) で対象外ページを除いて抽出する。
// OCRは行わない。ブラウザ内で完結し、文書を外部へ送信しない。

import { formatPageRanges, ConversionError } from './converter.js';
import { logError } from './errors.js';

let modulePromise = null;

/**
 * pdf-inspector-wasmを読み込む（約6MB）。部分変換を選んだときと、変換結果に元のPDFの文字が足りず
 * 変換し直すとき（pdf-verify.js）だけ、一度だけ読み込む。
 */
export function loadInspector() {
  if (!modulePromise) {
    modulePromise = import('../vendor/pdf-inspector/pdf_inspector_wasm.js')
      .then(async (mod) => {
        await mod.default();
        return mod;
      })
      .catch((error) => {
        modulePromise = null;
        throw error;
      });
  }
  return modulePromise;
}

/**
 * `<!-- Page N -->` の目印で区切られたMarkdownを、ページ番号ごとの本文に分ける。
 * @returns {Map<number, string>}
 */
export function splitPages(markdown) {
  const sections = new Map();
  const pattern = /<!--\s*Page\s+(\d+)\s*-->/g;
  const marks = [...String(markdown || '').matchAll(pattern)];
  marks.forEach((mark, i) => {
    const start = mark.index + mark[0].length;
    const end = i + 1 < marks.length ? marks[i + 1].index : markdown.length;
    sections.set(Number(mark[1]), markdown.slice(start, end).trim());
  });
  return sections;
}

// 1.27.2は、総ページ数の3割（最低3ページ）以上で繰り返す行を、前後の数字の違いを無視して見出し・フッターと
// みなし、2回目以降を黙って省く（「受付番号 2026-001」と「2026-002」は同じ行とみなされる）。公開APIでは
// 止められないため、1回に渡すページ数をその数より少なくして、どの行も届かないようにする。
// この条件は test/pdf-verify.test.js で確かめている。
const REPEAT_MIN_PAGES = 3;
const REPEAT_RATIO = 0.3;

/**
 * 指定したページを、繰り返す行が省かれない組に分けて変換する。
 * 2ページ以下の文書では、代わりに上下の離れた小さな行が省かれることがある（呼び出し側の照合で示す）。
 * @returns {Promise<string>} ページの目印付きのMarkdown
 */
export async function inspectPages(inspector, bytes, pageNumbers, pageCount) {
  const groupSize = Math.max(REPEAT_MIN_PAGES, Math.floor(pageCount * REPEAT_RATIO)) - 1;
  const parts = [];
  for (let start = 0; start < pageNumbers.length; start += groupSize) {
    const result = inspector.processPdf(bytes, { pages: pageNumbers.slice(start, start + groupSize), includePageMarkers: true });
    parts.push(result.markdown || '');
    // 同期処理が続いて画面が固まったままにならないよう、組の合間に処理を戻す。
    await new Promise((resolve) => { setTimeout(resolve, 0); });
  }
  return parts.join('\n\n');
}

const FULL = { all: true }; // 確認・記録では全ページを示す（省略しない）

/**
 * 変換したページと除外したページから、Markdownを組み立てる。
 * 冒頭に除外したページを元のページ番号で明記し、除外した位置にも短い注記を残す
 * （保存・コピーした後も、どこが欠けているか分かるようにするため）。
 * 除外の理由は2種類を区別する：AnyDocが画像のみと判定したページ（imageOnly）と、
 * 抽出してみて文字が得られなかったページ（unreadable。画像のみとは限らない）。
 * @param {Map<number, string>} sections 変換できたページ（ページ番号 → 本文）
 * @param {number} pageCount 総ページ数
 * @param {number[]} imageOnly 画像のみと判定されて除外したページ（1始まり）
 * @param {number[]} [unreadable] 文字を抽出できずに除外したページ（1始まり）
 */
export function buildPartialMarkdown(sections, pageCount, imageOnly, unreadable = []) {
  const reasonOf = new Map();
  imageOnly.forEach((page) => reasonOf.set(page, 'image'));
  unreadable.forEach((page) => { if (!reasonOf.has(page)) reasonOf.set(page, 'unreadable'); });
  const LABEL = { image: '画像のみのページのため未変換', unreadable: '文字を抽出できなかったため未変換' };

  const pagesOf = (reason) => [...reasonOf].filter(([, r]) => r === reason).map(([page]) => page);
  const reasons = [];
  if (pagesOf('image').length > 0) {
    reasons.push(`${formatPageRanges(pagesOf('image'), FULL)}ページ目は文字として読み取れない画像のみのページのため`);
  }
  if (pagesOf('unreadable').length > 0) {
    reasons.push(`${formatPageRanges(pagesOf('unreadable'), FULL)}ページ目は文字を抽出できなかったため`);
  }
  const parts = [
    `> **注意：このMarkdownは、PDFの一部のページを含みません。** 全${pageCount}ページのうち、`
      + `${reasons.join('、')}、変換していません（OCRには対応していません）。`
      + '内容は元の文書かOCR済みのPDFで確認してください。',
  ];

  let run = [];
  let runReason = null;
  const flushRun = () => {
    if (run.length > 0) {
      parts.push(`> 〔${formatPageRanges(run, FULL)}ページ目：${LABEL[runReason]}〕`);
      run = [];
      runReason = null;
    }
  };
  for (let page = 1; page <= pageCount; page++) {
    const reason = reasonOf.get(page);
    if (reason) {
      if (runReason && reason !== runReason) flushRun();
      runReason = reason;
      run.push(page);
      continue;
    }
    flushRun();
    const text = sections.get(page);
    if (text) parts.push(text);
  }
  flushRun();
  return `${parts.join('\n\n')}\n`;
}

/**
 * OCRが必要なページを除いてPDFを変換する。
 * @param {{ bytes: Uint8Array, pages: number[], pageCount: number }} partial convertToMarkdownのエラーが持つ候補
 * @returns {Promise<{ markdown: string, excluded: number[], extra: number[], sections: Map<number, string> }>}
 *   excluded: 除外した全ページ。extra: 利用者に確認したページ以外で、抽出してみて文字を得られなかったページ。
 *   sections: 変換したページごとの本文（元のPDFとの照合に使う）
 */
export async function convertPdfExcludingPages(partial) {
  const { bytes, pages, pageCount } = partial;
  let inspector;
  try {
    inspector = await loadInspector();
  } catch (cause) {
    logError('convertPdfExcludingPages: pdf-inspector-wasmの読み込みに失敗', cause);
    throw new ConversionError('部分変換の機能を読み込めませんでした。ページを再読み込みしてください。', { code: 'initFailed', cause });
  }

  const confirmed = new Set(pages);
  const keep = [];
  for (let page = 1; page <= pageCount; page++) if (!confirmed.has(page)) keep.push(page);

  let marked;
  try {
    marked = await inspectPages(inspector, bytes, keep, pageCount);
  } catch (cause) {
    logError('convertPdfExcludingPages: 一部のページの抽出に失敗', cause);
    throw new ConversionError('画像のみのページを除いた変換ができませんでした。元の文書かOCR済みのPDFを開いてください。', { code: 'partialFailed', cause });
  }

  // 抽出結果から、文字を得られなかったページを確かめる（確認していない欠落を黙って許容しない）。
  const sections = splitPages(marked);
  const extra = keep.filter((page) => !sections.get(page));
  const excluded = [...confirmed, ...extra].sort((a, b) => a - b);
  if (excluded.length >= pageCount) {
    throw new ConversionError('このPDFからは文字として読み取れるページが見つかりませんでした（OCRには対応していません）。元の文書かOCR済みのPDFを開いてください。', { code: 'needsOcr' });
  }
  return { markdown: buildPartialMarkdown(sections, pageCount, [...confirmed], extra), excluded, extra, sections };
}
