// pdf-verify.js
// PDFの変換結果を、別のライブラリ（PDF.js）で読んだ元の文字と照合する（#71）。
//
// AnyDoc・pdf-inspectorは、次の文字を何も知らせずに省く。金額・受付番号・日付等が含まれるため、
// 足りない文字があれば変換し直して補い、それでも足りない文字はページ番号と内容を示す。
//  - 3ページ以上で繰り返す行（前後の数字の違いは無視される。詳細はpdf-partial.jsのinspectPages()）
//  - 4桁以下の数字だけの行（ページ番号とみなされる）
//  - 入力欄（フォーム）の値（省かれるか、文字化けする）
//
// 比べるのは文字の種類と個数で、完全に一致していることの保証ではない（文字の誤り・位置のずれ・画像の中の
// 文字は分からない）。足りない文字を自動で本文へ戻すと、別の項目の値に見えるおそれがあるため戻さない。
// 移植元: benri（Issue #280 / PR #282）のDocumentMarkdownConverter。案内に余分な語が並ばないよう、
// 行の分け方（linesOfPage()）と、語が残っているかの判定（createWordJudge()）を一部改めている。

import { formatPageRanges, getExtension } from './converter.js';
import { inspectPages, loadInspector, splitPages } from './pdf-partial.js';
import { logError } from './errors.js';

/* ---------- 元のPDFの文字を読む（PDF.js） ---------- */

const PDFJS_DIR = new URL('../vendor/pdfjs/', import.meta.url);
let pdfjsPromise = null;

/** PDF.jsを読み込む（worker・CMapを除き約0.4MB。PDFを変換したときだけ、一度だけ読み込む）。 */
function loadPdfjs() {
  if (!pdfjsPromise) {
    pdfjsPromise = import('../vendor/pdfjs/pdf.min.mjs')
      .then((pdfjs) => {
        pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdf.worker.min.mjs', PDFJS_DIR).href;
        return pdfjs;
      })
      .catch((error) => {
        pdfjsPromise = null;
        throw error;
      });
  }
  return pdfjsPromise;
}

/**
 * 文字の対応表（CMap）を読み込むクラスを作る。読み込めないとPDF.jsは警告だけで続行し、
 * 日本語等の文字が欠けたまま「読めた」ことになるため、失敗をfailedへ残す。
 */
function createCMapReader(failed) {
  return class {
    constructor({ baseUrl }) {
      this.baseUrl = baseUrl;
    }

    async fetch({ name }) {
      try {
        // 名前はPDFの中で指定されるため、配布物にある形式だけを許す。
        if (!/^[A-Za-z0-9_-]+$/.test(name)) throw new Error('invalid CMap name');
        const response = await fetch(`${this.baseUrl}${name}.bcmap`);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const cMapData = new Uint8Array(await response.arrayBuffer());
        // 見つからないときに、案内のHTMLを200で返すサーバがある。
        if (cMapData[0] === 0x3c) throw new Error('unexpected content');
        return { cMapData, isCompressed: true };
      } catch (error) {
        failed.push(name);
        throw error;
      }
    }
  };
}

/** 照合のため、文字と数字だけにそろえる（全角・半角、空白、記号の違いは無視する）。 */
function comparable(text) {
  return String(text ?? '').normalize('NFKC').replace(/[^\p{L}\p{N}]/gu, '');
}

/** PDF.jsの1ページ分の結果（文字と注釈）を、入力欄の値を含む行の一覧にする。 */
export function linesOfPage(items, annotations = []) {
  const lines = [];
  let line = '';
  let previous = null;
  for (const item of items) {
    if (typeof item.str !== 'string') continue;
    // 太字に見せるため、同じ文字をわずかにずらして重ねるPDFがある。1回だけ数える。
    const isOverlay = previous && item.str.trim() && item.str === previous.str
      && Math.abs(item.transform[4] - previous.transform[4]) < 2
      && Math.abs(item.transform[5] - previous.transform[5]) < 2;
    // 離れた位置のページ番号等が、行末の印が無いまま続くことがある。前の行の一部にしない。
    const isApart = previous && item.str.trim() && item.height > 0
      && Math.abs(item.transform[5] - previous.transform[5]) > item.height * 3;
    if (isApart && line) {
      lines.push(line);
      line = '';
    }
    if (!isOverlay) line += item.str;
    if (item.str.trim()) previous = item;
    if (item.hasEOL) {
      lines.push(line);
      line = '';
    }
  }
  lines.push(line);
  for (const { subtype, fieldType, fieldValue, hidden, password } of annotations) {
    if (subtype !== 'Widget' || (fieldType !== 'Tx' && fieldType !== 'Ch') || hidden || password) continue;
    for (const value of [fieldValue ?? []].flat()) lines.push(...String(value).split(/\r?\n/));
  }
  return lines.filter((value) => comparable(value) !== '');
}

/** ページごとの行を読む。文字を読み切れない可能性があるときは例外にする。 */
async function readPdfLines(bytes) {
  const pdfjs = await loadPdfjs();
  const failedCMaps = [];
  const task = pdfjs.getDocument({
    data: bytes.slice(), // 渡した配列はworkerへ移されて空になるため、写しを渡す
    cMapUrl: new URL('cmaps/', PDFJS_DIR).href,
    cMapPacked: true,
    CMapReaderFactory: createCMapReader(failedCMaps),
    useWorkerFetch: false,
    verbosity: 0,
  });
  try {
    const pdf = await task.promise;
    const pages = [];
    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number);
      const [content, annotations] = await Promise.all([page.getTextContent(), page.getAnnotations()]);
      pages.push(linesOfPage(content.items, annotations));
      page.cleanup();
    }
    if (failedCMaps.length > 0) throw new Error(`CMapを読み込めない: ${failedCMaps.join(', ')}`);
    return pages;
  } finally {
    await task.destroy();
  }
}

/* ---------- 照合 ---------- */

/** Markdownのうち、元の文書に無い文字（目印・リンク先・文字参照）を除く。 */
function withoutMarkup(markdown) {
  return markdown.replace(/<!--[\s\S]*?-->/g, ' ').replace(/\]\([^)\n]*\)/g, '] ').replace(/&#?\w+;/g, ' ');
}

function countItems(items) {
  const counts = new Map();
  for (const item of items) counts.set(item, (counts.get(item) || 0) + 1);
  return counts;
}

/** 数字を、桁の並びごとに取り出す（「34,800-1,443」は2つの数。桁区切りは除く）。 */
function numbersIn(text) {
  return (text.normalize('NFKC').match(/\d+(?:[,.]\d+)*/g) || []).map(comparable);
}

const MAX_PAGE_OFFSET = 20; // 表紙・目次の分のずれ。これより大きい番号は、受付番号等とみる

/** ページ番号の書き方の行なら、書き方の種類と番号を返す。 */
function readPageNumber(line) {
  const text = line.normalize('NFKC').trim();
  let match;
  if ((match = text.match(/^([1-9]\d{0,3})$/))) return { kind: 'bare', value: Number(match[1]) };
  if ((match = text.match(/^[-‐–—]\s*([1-9]\d{0,3})\s*[-‐–—]$/))) return { kind: 'dash', value: Number(match[1]) };
  if ((match = text.match(/^(?:page\s*|p\.?\s*)?([1-9]\d{0,3})\s*(?:\/|of)\s*([1-9]\d{0,3})(?:\s*(?:ページ|頁))?$/i))) {
    return Number(match[1]) > Number(match[2]) ? null : { kind: `total${match[2]}`, value: Number(match[1]) };
  }
  if ((match = text.match(/^(?:page\s*|p\.\s*)([1-9]\d{0,3})$/i) || text.match(/^([1-9]\d{0,3})\s*(?:ページ|頁)$/))) {
    return { kind: 'word', value: Number(match[1]) };
  }
  return null;
}

/**
 * ページの最初か最後の行から、ページ番号を分ける。数量・受付番号等を黙って見逃さないよう、書き方で
 * ページ番号と分かるものだけを除き、数字だけの行は「ページ番号とみられる数字」（uncertain）として残す。
 *  - 除く: 「- 3 -」「3 / 10」「3ページ」「Page 3」等で、実際のページと同じ順に並ぶもの
 *  - uncertain: 数字だけで、半数を超えるページ（2ページ以上）に同じ順で並ぶもの。受付番号の1、2、3と区別できない
 *  - それ以外（1ページだけの「10」、ゼロ埋めの「0010」、8901から始まる番号等）は、本文として扱う
 */
function separatePageNumbers(pages) {
  // 位置（最初・最後）・書き方・実際のページとのずれが同じものを、ひとまとまりの並びとする。
  const sequences = new Map();
  pages.forEach((lines, i) => {
    for (const at of new Set([0, lines.length - 1])) {
      const number = lines[at] === undefined ? null : readPageNumber(lines[at]);
      const offset = number ? number.value - (i + 1) : 0;
      if (!number || Math.abs(offset) > MAX_PAGE_OFFSET) continue;
      const key = `${at === 0 ? 'top' : 'bottom'}:${number.kind}:${offset}`;
      if (!sequences.has(key)) sequences.set(key, { kind: number.kind, offset, entries: [] });
      sequences.get(key).entries.push({ page: i + 1, at, word: lines[at].trim() });
    }
  });

  const dropped = new Set();
  const uncertain = [];
  for (const { kind, offset, entries } of sequences.values()) {
    if (kind === 'bare') {
      if (entries.length < 2 || entries.length <= pages.length / 2) continue;
      uncertain.push(...entries.map(({ page, word }) => ({ page, word })));
    } else if (entries.length < 2 && !(offset === 0 && (kind === 'word' || kind === `total${pages.length}`))) {
      continue; // 1か所だけでは、日付（4/10）や表の値（- 5 -）と区別できない
    }
    for (const { page, at } of entries) dropped.add(`${page}:${at}`);
  }
  return {
    body: pages.map((lines, i) => lines.filter((_, at) => !dropped.has(`${i + 1}:${at}`))),
    uncertain,
  };
}

/** ページ番号とみられる数字のうち、Markdownに足りないもの（同じ数字が本文にもあるため、個数で比べる）。 */
function missingPageNumbers(pages, uncertain, plain) {
  if (uncertain.length === 0) return [];
  const have = countItems(numbersIn(plain));
  const need = countItems(numbersIn(pages.flat().join('\n')));
  return uncertain.filter(({ word }) => (have.get(comparable(word)) || 0) < need.get(comparable(word)));
}

/**
 * 語がMarkdownに足りないかを判定する関数を作る。
 * 数字は「12」と「2012」を取り違えないよう、桁の並びごとに数える。
 * @param {string[]} words 元のPDFの語（空白で区切ったもの）
 * @param {string} plain withoutMarkup()を通したMarkdown
 * @param {Set<string>} short 足りない文字。これを含まない語は調べない
 */
function createWordJudge(words, plain, short) {
  const text = comparable(plain);
  const hasShortChar = (value) => [...value].some((char) => short.has(char));
  const numbersHave = countItems(numbersIn(plain));
  const numbersNeed = countItems(words.flatMap(numbersIn));
  const wordsNeed = countItems(words.map(comparable));
  // 文書中にtimes回以上あるか。isWholeなら、端の数字が別の数の一部（「512円」の「12円」）である箇所を数えない。
  const appears = (word, times, isWhole) => {
    let from = 0;
    for (let found = 0; found < times;) {
      const at = text.indexOf(word, from);
      if (at < 0) return false;
      from = at + word.length;
      if (!isWhole || !(/\d\d/.test(text.slice(at - 1, at + 1)) || /\d\d/.test(text.slice(from - 1, from + 1)))) found += 1;
    }
    return true;
  };
  return (word) => {
    const key = comparable(word);
    if (!hasShortChar(key)) return false;
    // 1文字だけの語は、ほかの語の一部と区別できない。
    if (!/^\d+$/.test(key) && key.length > 1) {
      if (!appears(key, wordsNeed.get(key), false)) return true;
      if (appears(key, wordsNeed.get(key), true)) return false; // 数字を含めて、語がそのまま残っている
    }
    return numbersIn(word).some((number) => hasShortChar(number) && (numbersHave.get(number) || 0) < numbersNeed.get(number));
  };
}

/**
 * 元のPDFにあって、Markdownに足りない文字を探す。行の順序・表への組み替えに左右されないよう、まず文字の
 * 種類ごとの個数で比べ、足りないときだけ語・数字を特定する。同じ語が複数のページにあり、どこから抜けたか
 * 分からないときは、該当するすべてのページを示す。
 * @param {string[][]} pages ページごとの行
 * @param {string} markdown
 * @param {Map<number, string>} [sections] Markdownをページごとに分けたもの（あれば、抜けたページを絞り込む）
 * @returns {{ shortage: number, missing: Array<{ page: number, words: string[] }>, pageNumbers: Array<{ page: number, word: string }> }}
 *   shortage: 足りない文字数。missing: ページごとの足りない語（特定できなければ空）。
 *   pageNumbers: 足りない数字のうち、ページ番号とみられるもの（shortage・missingには含めない）
 */
export function findMissingText(pages, markdown, sections = new Map()) {
  const { body, uncertain } = separatePageNumbers(pages);
  const plain = withoutMarkup(markdown);
  const pageNumbers = missingPageNumbers(pages, uncertain, plain);
  const have = countItems(comparable(plain));
  const short = new Set();
  let shortage = 0;
  for (const [char, count] of countItems(comparable(body.flat().join('')))) {
    const lack = count - (have.get(char) || 0);
    if (lack <= 0) continue;
    short.add(char);
    shortage += lack;
  }
  if (shortage === 0) return { shortage, missing: [], pageNumbers };

  const wordsByPage = body.map((lines) => lines.flatMap((line) => line.trim().split(/\s+/)));
  const lacksInDocument = createWordJudge(wordsByPage.flat(), plain, short);
  const missing = [];
  wordsByPage.forEach((words, i) => {
    // 表の続きが前のページへまとめられることがあるため、文書全体で足りている語は、ページに無くても示さない。
    const section = sections.get(i + 1);
    const lacksInPage = section === undefined ? () => true : createWordJudge(words, withoutMarkup(section), short);
    const found = [...new Set(words)].filter((word) => lacksInDocument(word) && lacksInPage(word));
    if (found.length > 0) missing.push({ page: i + 1, words: found });
  });
  return { shortage, missing, pageNumbers };
}

/* ---------- 変換結果の確認 ---------- */

const UNVERIFIED = { unverified: true };

/** PDFとして変換されたファイルか（拡張子が無い等の場合は、AnyDocと同じく内容から判断する）。 */
async function isPdf(file) {
  if (getExtension(file.name) === 'pdf') return true;
  return (await file.slice(0, 5).text()) === '%PDF-';
}

/**
 * 変換したMarkdownを元のPDFと照合し、足りない文字があれば、行が省かれない方法で変換し直す。
 * 足りていれば渡されたMarkdownをそのまま返す（抜けの無いPDFの結果は変えない）。
 * 照合・変換し直しに失敗しても、変換結果は使えるようにし、checkへ残して利用者へ示す。
 * @param {File} file 変換したファイル
 * @param {string} markdown convertToMarkdown()の結果
 * @returns {Promise<{ markdown: string, check: object | null }>} PDF以外はcheckがnull
 */
export async function verifyConversion(file, markdown) {
  let bytes;
  let pages;
  let first;
  try {
    if (!await isPdf(file)) return { markdown, check: null };
    bytes = new Uint8Array(await file.arrayBuffer());
    pages = await readPdfLines(bytes);
    first = { markdown, check: findMissingText(pages, markdown) };
  } catch (error) {
    logError('verifyConversion: 元のPDFとの照合に失敗', error);
    return { markdown, check: UNVERIFIED };
  }
  // 2ページ以下では繰り返しによる省略は起きず、足りないのは数字だけの行か入力欄の値（変換し直しても戻らない）。
  if (first.check.shortage === 0 || pages.length < 3) return first;

  try {
    const marked = await inspectPages(await loadInspector(), bytes, pages.map((_, i) => i + 1), pages.length);
    const sections = splitPages(marked);
    const repaired = `${[...sections.values()].filter(Boolean).join('\n\n')}\n`;
    const check = findMissingText(pages, repaired, sections);
    return check.shortage < first.check.shortage ? { markdown: repaired, check } : first;
  } catch (error) {
    logError('verifyConversion: 抜けた行を補う変換に失敗', error);
    return { markdown, check: { ...first.check, repairFailed: true } };
  }
}

/**
 * 部分変換（convertPdfExcludingPages()）の結果を照合する。除外したページは別に案内するため対象にしない。
 * @param {Uint8Array} bytes
 * @param {Map<number, string>} sections 変換したページごとの本文
 */
export async function checkPartialConversion(bytes, sections) {
  try {
    const pages = await readPdfLines(bytes);
    return findMissingText(pages.map((lines, i) => (sections.get(i + 1) ? lines : [])), [...sections.values()].join('\n\n'), sections);
  } catch (error) {
    logError('checkPartialConversion: 元のPDFとの照合に失敗', error);
    return UNVERIFIED;
  }
}

/* ---------- 利用者への案内 ---------- */

const MAX_NOTE_PAGES = 50;
const MAX_NOTE_WORDS = 100;
const pagesOf = (entries) => entries.map(({ page }) => page);

/** 注意として目立たせるべき結果か（抜けがある・照合できない）。ページ番号とみられる数字だけなら偽。 */
export function needsAttention(check) {
  return !!check && (!!check.unverified || check.shortage > 0);
}

/** ステータス欄に添える短い文。知らせることが無ければ空文字。 */
export function checkSummary(check) {
  if (!check) return '';
  // PDF.jsはworkerの読み込み失敗を保持するため、開き直すだけでは直らない。
  if (check.unverified) return '元のPDFと照合できませんでした。ページを再読み込みして開き直すか、金額・日付・番号等を元のPDFで確認してください（冒頭に記載）';
  if (check.shortage > 0) {
    const pages = formatPageRanges(pagesOf(check.missing));
    return `元のPDFにある文字の一部が、変換結果に見つかりません${pages ? `（${pages}ページ目）` : ''}。`
      + `${check.repairFailed ? '抜けた行を補う変換ができなかったため、もう一度ファイルを開いてください。' : ''}`
      + '元のPDFで確認してください（冒頭に記載）';
  }
  if (check.pageNumbers.length === 0) return '';
  return `ページ番号とみられる数字（${formatPageRanges(pagesOf(check.pageNumbers))}ページ目）は、変換結果にありません（冒頭に記載）`;
}

/**
 * PDFの語を、文字のまま表示されるMarkdownにする。`<`は文字参照にする（`\<!--`では、プレビュー・Word出力の
 * コメント除去で消える）。`$`はスライドで数式とみなされないようにする。
 */
function escapeWord(word) {
  return word.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/[\\`*_~[\]>|$]/g, '\\$&');
}

/** 項目を区切って並べ、多いときは先頭だけを示して残りの件数を添える。 */
function listWords(words, separator) {
  const rest = words.length - MAX_NOTE_WORDS;
  return words.slice(0, MAX_NOTE_WORDS).map(escapeWord).join(separator) + (rest > 0 ? `　ほか${rest}件` : '');
}

/**
 * Markdownの冒頭に置く注記。コピー・保存・Word出力の後も残るよう、既存の部分変換の注記と同じ引用で書く
 * （HTMLコメントは、プレビュー・Word出力で取り除かれて伝わらない）。知らせることが無ければ空文字。
 */
export function checkNote(check) {
  if (!check) return '';
  if (check.unverified) {
    return '> **注意：このMarkdownは、元のPDFと照合できていません。** 金額・日付・番号等が欠けていないか、元のPDFで確認してください。\n\n';
  }
  let note = '';
  if (check.shortage > 0 && check.missing.length === 0) {
    note = `> **注意：元のPDFにある文字の一部（${check.shortage}文字）が、このMarkdownに見つかりません。** `
      + '場所は特定できませんでした。元のPDFで確認してください。\n\n';
  } else if (check.shortage > 0) {
    const rows = check.missing.slice(0, MAX_NOTE_PAGES).map(({ page, words }) => `> - ${page}ページ目：${listWords(words, '　')}`);
    const rest = check.missing.slice(MAX_NOTE_PAGES);
    if (rest.length > 0) rows.push(`> - ほか${rest.length}ページ（${formatPageRanges(pagesOf(rest), { all: true })}ページ目）`);
    note = '> **注意：元のPDFにある次の文字が、このMarkdownに見つかりません。** 元のPDFで位置と内容を確認してください。\n>\n'
      + `${rows.join('\n')}\n\n`;
  }
  if (check.pageNumbers.length > 0) {
    note += `> 注意：各ページの最初か最後にある数字（${listWords(check.pageNumbers.map(({ word }) => word), '、')}。`
      + `${formatPageRanges(pagesOf(check.pageNumbers), { all: true })}ページ目）は、ページ番号とみられ、このMarkdownにありません。`
      + '受付番号・数量等でないか、元のPDFで確認してください。\n\n';
  }
  return note;
}
