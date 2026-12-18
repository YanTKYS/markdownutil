// converter.js
// 文書 -> Markdown 変換を担当する。AnyDoc WASMの初期化・呼び出し・エラー正規化のみを行い、
// UI操作（DOM更新やボタン制御など）はここに持ち込まない。外部との入出力は
// 「File/Blobを受け取りMarkdown文字列を返す」形に限定する。

import init, { formatFromPath, toMarkdownBytes } from '../vendor/anydoc/anydoc_wasm.js';
import { logError } from './errors.js';

// AnyDocを経由せず、そのままエディタへ読み込むテキスト系拡張子。
export const TEXT_EXTENSIONS = ['md', 'markdown', 'txt'];

// ファイル選択ダイアログの絞り込み（accept属性）に使うヒント用の一覧。
// 実際に変換できるかどうかはAnyDoc自身のformatFromPath()/formatFromBytes()が判定するため、
// ここでの一覧はUI上の目安に過ぎず、対応形式の正本ではない。
export const PICKER_EXTENSIONS_HINT = [
  ...TEXT_EXTENSIONS,
  'doc', 'docx', 'docm',
  'xls', 'xlsx', 'xlsm', 'xlsb',
  'ppt', 'pptx', 'pptm', 'pps', 'ppsx',
  'pdf', 'csv', 'rtf', 'epub',
  'odt', 'ods', 'odp',
];

export class ConversionError extends Error {
  constructor(message, { code = 'unknown', cause } = {}) {
    super(message);
    this.name = 'ConversionError';
    this.code = code;
    this.cause = cause;
  }
}

let initPromise = null;

/** AnyDoc WASMを初期化する。複数回呼ばれても初期化は一度だけ行う。 */
function ensureInit() {
  if (!initPromise) {
    initPromise = init().catch((cause) => {
      initPromise = null;
      throw new ConversionError(
        'WASMモジュールの初期化に失敗しました。ページを再読み込みしてください。',
        { code: 'initFailed', cause },
      );
    });
  }
  return initPromise;
}

/**
 * 起動時にバックグラウンドで初期化を始めておく。
 * ここでの失敗は利用者へ通知しない（まだ変換を要求されていない）が、原因を追えるように
 * コンソールへは残す。初期化はensureInit()側でinitPromiseが破棄されるため、実際に
 * 変換を実行したときに再試行され、そこで利用者向けのメッセージとして扱われる。
 */
export function preload() {
  ensureInit().catch((error) => {
    logError('preload: AnyDoc WASMの事前初期化に失敗（変換実行時に再試行する）', error);
  });
}

export function getExtension(filename) {
  const dot = filename.lastIndexOf('.');
  if (dot < 0 || dot === filename.length - 1) return '';
  return filename.slice(dot + 1).toLowerCase();
}

export function isTextFile(filename) {
  return TEXT_EXTENSIONS.includes(getExtension(filename));
}

// 連続するページ番号を「2〜4, 7」のようにまとめる。短い通知（ステータス欄等）では、ページが多い場合に
// 先頭の一部だけを示す。確認ダイアログやMarkdownへの記録のように全ページを示す必要がある箇所では
// `{ all: true }`を指定して省略しない。
const MAX_PAGE_RANGES = 10;

export function formatPageRanges(pages, { all = false } = {}) {
  const sorted = [...new Set(pages.filter((n) => Number.isInteger(n) && n > 0))].sort((a, b) => a - b);
  const ranges = [];
  for (const n of sorted) {
    const last = ranges[ranges.length - 1];
    if (last && n === last[1] + 1) last[1] = n;
    else ranges.push([n, n]);
  }
  const limit = all ? ranges.length : MAX_PAGE_RANGES;
  const text = ranges
    .slice(0, limit)
    .map(([from, to]) => (from === to ? `${from}` : `${from}〜${to}`))
    .join(', ');
  return ranges.length > limit ? `${text} ほか` : text;
}

// AnyDoc 0.2.4以降、スキャン等でテキストを取得できないページを含むPDFは、そのページだけ
// 黙って欠落させず`needsOcr`で通知される。`pages`は対象ページ（1始まり）、`pageCount`は総ページ数。
function messageForNeedsOcr(error) {
  const pages = Array.isArray(error.pages) ? formatPageRanges(error.pages) : '';
  const pageCount = Number.isInteger(error.pageCount) && error.pageCount > 0 ? error.pageCount : 0;
  const target = pages
    ? `${pages}ページ目${pageCount ? `（全${pageCount}ページ中）` : ''}`
    : '一部のページ';
  return `このPDFは、${target}がスキャン画像のみで文字として読み取れないため変換できません（OCRには対応していません）。OCR済みのPDFか、元の文書を開いてください。`;
}

function messageForError(error) {
  const code = error && error.code;
  const rawMessage = (error && error.message) || '';

  switch (code) {
    case 'encrypted':
      return 'このファイルはパスワード保護されているため変換できません。保護を解除してから開いてください。';
    case 'needsOcr':
      return messageForNeedsOcr(error);
    case 'unsupported':
      if (/scanned/i.test(rawMessage) || /ocr/i.test(rawMessage)) {
        return 'このPDFからテキストを取得できませんでした（スキャンPDFは非対応）。OCR済みのファイルか元の文書を開いてください。';
      }
      return 'この形式は変換に対応していません。ヘルプの「使い方」にある対応形式のファイルを開いてください。';
    case 'malformed':
      return 'ファイルが破損しているか、読み取れない構造のため変換できません。元のアプリで保存し直したファイルを開いてください。';
    case 'resourceLimit':
      return 'ファイルの規模が処理可能な上限を超えています。内容を分割するなど小さくしてから開いてください。';
    case 'missingPart':
      return '変換に必要なデータがファイル内に見つかりません。元のアプリで保存し直したファイルを開いてください。';
    case 'initFailed':
      return 'WASMモジュールの初期化に失敗しました。ページを再読み込みしてください。';
    default:
      return '変換できませんでした。ファイルが破損していないか確認してください。';
  }
}

/**
 * File(またはBlob)をMarkdown文字列へ変換する。
 * .md / .markdown / .txt はこの関数を使わず、呼び出し側でテキストとして直接読み込むこと。
 *
 * @param {File} file
 * @returns {Promise<string>}
 */
export async function convertToMarkdown(file) {
  await ensureInit();

  let buffer;
  try {
    buffer = await file.arrayBuffer();
  } catch (cause) {
    throw new ConversionError('ファイルを読み込めませんでした。ファイルを選び直してください。', { code: 'readFailed', cause });
  }

  const bytes = new Uint8Array(buffer);
  // 拡張子からAnyDocの形式を判定する。判定できない場合はundefinedを渡し、
  // AnyDoc自身に内容（バイト列）からの自動判定を委ねる。
  // 判定自体が例外になった場合も、変換を打ち切るのではなく自動判定へ委ねる
  // （拡張子が想定外でも中身から変換できる場合があるため）。
  let format;
  try {
    format = formatFromPath(file.name) ?? undefined;
  } catch (error) {
    logError('convertToMarkdown: 拡張子からの形式判定に失敗（バイト列からの自動判定へ委ねる）', error);
    format = undefined;
  }

  try {
    return toMarkdownBytes(bytes, format);
  } catch (error) {
    logError('convertToMarkdown: AnyDocでの変換に失敗', error);
    const conversionError = new ConversionError(messageForError(error), { code: error && error.code, cause: error });
    conversionError.partial = partialCandidate(error, bytes);
    throw conversionError;
  }
}

/**
 * PDFの一部のページだけが画像のみ（needsOcr）の場合に、残りのページを変換できる候補を返す。
 * 全ページが対象・ページ情報が無い場合はnull（従来どおり変換不可として案内する）。
 * 実際に残りのページから文字を得られるかは、pdf-partial.jsで抽出してから確かめる。
 */
function partialCandidate(error, bytes) {
  if (!error || error.code !== 'needsOcr') return null;
  const pageCount = Number.isInteger(error.pageCount) ? error.pageCount : 0;
  const pages = Array.isArray(error.pages) ? [...new Set(error.pages.filter((n) => Number.isInteger(n) && n >= 1 && n <= pageCount))] : [];
  if (pageCount <= 0 || pages.length === 0 || pages.length >= pageCount) return null;
  return { bytes, pages: pages.sort((a, b) => a - b), pageCount };
}
