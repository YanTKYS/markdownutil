// app.js
// UI全体の面倒を見る: ファイル選択、ドラッグ&ドロップ、エディタ更新、ボタン操作、
// 保存、コピー、クリア、ステータス表示、文書/スライドのプレビュー切替。
// 文書変換の詳細はconverter.js、通常プレビューの詳細はpreview.js、
// スライドプレビューの詳細はslide-preview.jsに委ね、ここでは呼び出しと画面更新のみ行う。

import { convertToMarkdown, isTextFile, getExtension, ConversionError, preload, PICKER_EXTENSIONS_HINT, formatPageRanges } from './converter.js';
import { convertPdfExcludingPages } from './pdf-partial.js';
import { verifyConversion, checkPartialConversion, checkNote, checkSummary, needsAttention } from './pdf-verify.js';
import { FRONT_MATTER_UNCLEAR_MESSAGE, canWriteFrontMatter } from './markdown-engine.js';
import { updatePreview } from './preview.js';
import * as slidePreview from './slide-preview.js';
import * as presenter from './presenter.js';
import * as help from './help.js';
import * as slideBackground from './slide-background-ui.js';
import * as confirmDialog from './confirm-dialog.js';
import { DOCUMENT_SAMPLE, SLIDE_SAMPLE } from './samples.js';
import { buildDocxBlob, WordExportError } from './word-export.js';
import { buildPptxBlob, PptxExportError } from './pptx-export.js';
import { copyText, COPY_FAILED_MESSAGE } from './clipboard.js';
import { downloadBlob, downloadTextFile } from './download.js';
import { setTabSelected, bindTabArrowKeys } from './dom.js';
import { logError } from './errors.js';

const openBtn = document.getElementById('open-btn');
const fileInput = document.getElementById('file-input');
const saveBtn = document.getElementById('save-btn');
const copyBtn = document.getElementById('copy-btn');
const wordExportBtn = document.getElementById('word-export-btn');
const clearBtn = document.getElementById('clear-btn');
const statusBar = document.getElementById('status-bar');
const editor = document.getElementById('editor');
const previewEl = document.getElementById('preview');
const dropZone = document.getElementById('editor-drop-zone');

const modeDocBtn = document.getElementById('mode-doc-btn');
const modeSlideBtn = document.getElementById('mode-slide-btn');
const slideToolbar = document.getElementById('slide-toolbar');
const slideStatus = document.getElementById('slide-status');
const slideThemeSelect = document.getElementById('slide-theme-select');
const slideBackgroundBtn = document.getElementById('slide-background-btn');
const slideExportBtn = document.getElementById('slide-export-html-btn');
const slideExportPptxBtn = document.getElementById('slide-export-pptx-btn');
const slidePrintBtn = document.getElementById('slide-print-btn');
const slidePresentBtn = document.getElementById('slide-present-btn');
const slideFrame = document.getElementById('slide-frame');

const presenterCurrentFrame = document.getElementById('presenter-current-frame');
const presenterNextFrame = document.getElementById('presenter-next-frame');
const presenterNotes = document.getElementById('presenter-notes');
const presenterPosition = document.getElementById('presenter-position');
const presenterPrevBtn = document.getElementById('presenter-prev-btn');
const presenterNextBtn = document.getElementById('presenter-next-btn');
const presenterEndBtn = document.getElementById('presenter-end-btn');

const helpBtn = document.getElementById('help-btn');
const helpDialog = document.getElementById('help-dialog');
const helpCloseBtn = document.getElementById('help-close-btn');
const helpTabGuideBtn = document.getElementById('help-tab-guide');
const helpTabMarkdownBtn = document.getElementById('help-tab-markdown');
const helpTabMarpBtn = document.getElementById('help-tab-marp');
const helpTabPresentationBtn = document.getElementById('help-tab-presentation');
const helpGuidePanel = document.getElementById('help-panel-guide');
const helpMarkdownPanel = document.getElementById('help-panel-markdown');
const helpMarpPanel = document.getElementById('help-panel-marp');
const helpPresentationPanel = document.getElementById('help-panel-presentation');
const sampleSourceEl = document.getElementById('sample-source');
const sampleSourceRef = document.getElementById('sample-source-ref');
const sampleSourceHeading = document.getElementById('sample-source-heading');
const sampleSourceDesc = document.getElementById('sample-source-desc');
const sampleSourceMode = document.getElementById('sample-source-mode');

const INITIAL_STATUS = 'ファイルを開くか、Markdownをドラッグ&ドロップしてください。';
// ファイル名が決まっていないとき（起動直後・クリア後・直接入力）の保存名。
// HTML出力・Word出力のファイル名もこれを元に作る。
const DEFAULT_SAVE_FILENAME = 'document.md';

const state = {
  isConverting: false,
  isExportingWord: false,
  isExportingPptx: false,
  saveFilename: DEFAULT_SAVE_FILENAME,
  mode: 'doc', // 'doc' | 'slide'
  // ヘルプの案内からサンプルを開いたときの参照元（{ label, heading, desc }）。それ以外はnull。
  // 画面表示のためだけにメモリ上で持ち、Markdown・保存ファイル・ストレージへは書き込まない。
  sampleSource: null,
};

// 直近のスライド描画で起きたエラー（Marp読み込み失敗・Markdownの解析エラー）。
// 出力・印刷・プレゼン表示を止めるとき、「描画がまだ追いついていない」のか
// 「描画自体が失敗している」のかで案内すべき内容が変わるため、区別できるよう保持する。
// 描画が成功すればnullへ戻る。
let slideError = null;

function setStatus(message, tone = 'info') {
  statusBar.textContent = message;
  // 長い通知は表示領域で省略されるため（高さ固定。css/app.cssの.status-bar）、全文をtitleにも持たせる。
  statusBar.title = message;
  if (tone === 'info') {
    statusBar.removeAttribute('data-tone');
  } else {
    statusBar.setAttribute('data-tone', tone);
  }
}

function setConverting(value) {
  state.isConverting = value;
  // 変換完了時にeditor.valueを置き換えるため、処理中の編集を許すと職員が入力した
  // 内容が予告なく失われる。Markdown自体を変更できる操作だけを一時的に止める。
  openBtn.disabled = value;
  editor.disabled = value;
  dropZone.setAttribute('aria-busy', String(value));
  clearBtn.disabled = value;
  slideThemeSelect.disabled = value;
  slideBackgroundBtn.disabled = value; // 背景の設定もMarkdownを書き換える
  wordExportBtn.disabled = value || state.isExportingWord;
}

function debounce(fn, waitMs) {
  let timer = null;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), waitMs);
  };
}

function deriveSaveFilename(sourceFilename) {
  if (!sourceFilename) return DEFAULT_SAVE_FILENAME;
  const ext = getExtension(sourceFilename);
  if (ext === 'md' || ext === 'markdown') {
    // Markdownを直接開いた場合は元のファイル名をそのまま使う。
    return sourceFilename;
  }
  const dot = sourceFilename.lastIndexOf('.');
  const base = dot > 0 ? sourceFilename.slice(0, dot) : sourceFilename;
  return `${base}.md`;
}

/**
 * 保存用ファイル名から拡張子を取り除いた部分（HTML出力・Word出力のファイル名や
 * スライドのタイトルの元にする）。
 */
function saveFilenameBase() {
  return (state.saveFilename || DEFAULT_SAVE_FILENAME).replace(/\.(md|markdown)$/i, '');
}

/* ---------- プレビュー（文書 / スライド） ---------- */

function refreshDocPreview() {
  try {
    updatePreview(previewEl, editor.value);
  } catch (error) {
    // プレビューの失敗を黙って見逃すと、編集しても右ペインが古い内容のままになる。
    // 編集内容は残したまま、反映できていないことを利用者へ伝える。
    logError('refreshDocPreview: 文書プレビューの描画に失敗', error);
    setStatus('プレビューを更新できませんでした。表示は直前の内容のままです。編集内容は残っているので、保存してからページを再読み込みしてください。', 'error');
  }
}

function syncThemeSelect() {
  const theme = slidePreview.readTheme(editor.value);
  slideThemeSelect.value = slidePreview.THEMES.includes(theme) ? theme : 'default';
}

// スライドの状態（枚数・エラー）はスライドツールバー内に表示する。
// 描画のたびに上書きされるため、エラーが解消すれば自動的に消える。
function setSlideStatus(text, tone) {
  slideStatus.textContent = text;
  slideStatus.title = text;
  if (tone) {
    slideStatus.dataset.tone = tone;
  } else {
    delete slideStatus.dataset.tone;
  }
}

// 記号が別の文字に見えると意味が変わり得る（黒板太字のRが普通のRになる等）ため、描画のたびに知らせる。
const KATEX_NOTICE = '数式の記号が正しく表示されないことがあります（math: katex の指定）。指定を外すと、同梱の MathJax で表示します。';

async function refreshSlidePreview() {
  // Marp Coreの初回読み込み中だけ表示される（読み込み済みなら描画前に上書きされる）。
  setSlideStatus('スライドを準備しています...');

  // render()は想定される失敗（Marpの読み込み失敗・解析エラー等）をerrorとして返すが、
  // それ以外の例外で拒否された場合に「スライドを準備しています...」のまま残して
  // 未処理のPromise拒否として消してしまわないよう、ここでも表示へ反映させる。
  let result;
  try {
    result = await slidePreview.render(editor.value);
  } catch (error) {
    logError('refreshSlidePreview: スライドプレビューの描画に失敗', error);
    slideError = 'スライドを表示できませんでした。';
    setSlideStatus(slideError, 'error');
    return;
  }

  slideError = result.error;
  if (result.error) {
    setSlideStatus(result.error, 'error');
  } else {
    const count = result.slideCount > 0 ? `${result.slideCount}枚` : '';
    if (slidePreview.usesKatexMath()) setSlideStatus(`${count}　${KATEX_NOTICE}`, 'notice');
    else setSlideStatus(count);
  }
  syncThemeSelect();
}

function refreshActivePreview() {
  if (state.mode === 'slide') {
    refreshSlidePreview();
  } else {
    refreshDocPreview();
  }
}

const debouncedRefreshActive = debounce(refreshActivePreview, 150);

function applyModeUI(mode) {
  state.mode = mode;
  const isSlide = mode === 'slide';

  setTabSelected(modeDocBtn, !isSlide);
  setTabSelected(modeSlideBtn, isSlide);

  previewEl.hidden = isSlide;
  slideFrame.hidden = !isSlide;
  slideToolbar.hidden = !isSlide;
  sampleSourceMode.textContent = isSlide ? '「スライド」タブ' : '「文書」タブ';
}

/* ---------- サンプルの参照元表示 ---------- */

// 狭い幅（ペインを上下に積む幅。css/app.cssのレスポンシブ参照）では、案内の説明を
// 閉じた状態で出し、見出しだけを残して編集欄の高さを確保する。
const NARROW_QUERY = '(max-width: 860px)';

/**
 * 参照元表示を更新する。sourceがnullなら非表示にする（ファイル読込・クリア・直接入力の
 * いずれも参照元を持たないため、推測した参照元は出さない）。
 * @param {{label: string, heading: string, desc: string} | null} source
 */
function setSampleSource(source) {
  state.sampleSource = source;
  sampleSourceEl.hidden = !source;
  if (!source) return;
  sampleSourceHeading.textContent = `ヘルプ「使い方」の${source.heading}の案内（${source.label}）`;
  sampleSourceDesc.textContent = source.desc;
  sampleSourceRef.open = !window.matchMedia(NARROW_QUERY).matches;
}

function switchMode(mode) {
  if (state.mode === mode) return;
  applyModeUI(mode);
  refreshActivePreview();
}

/* ---------- ファイル読み込み ---------- */

/**
 * エディタの内容を丸ごと入れ替える。ファイル読み込み・サンプル挿入・クリアの
 * いずれもこの1か所を通し、「本文・保存名・表示モード・プレビュー」が
 * ばらばらに更新されることがないようにする。
 * @param {string} markdown 新しい本文
 * @param {string} filename 保存時に使うファイル名
 * @param {'doc'|'slide'} [mode] 表示モードも切り替える場合に指定する
 * @param {{label: string, heading: string, desc: string} | null} [source]
 *   ヘルプの案内から開いたサンプルの参照元。それ以外（ファイル読込・クリア）はnull
 */
function replaceEditorContent(markdown, filename, mode, source = null) {
  editor.value = markdown;
  state.saveFilename = filename;
  if (mode) applyModeUI(mode);
  setSampleSource(source);
  refreshActivePreview();
}

async function handleFile(file) {
  if (state.isConverting) return;

  setConverting(true);
  try {
    if (isTextFile(file.name)) {
      setStatus(`${file.name} を読み込んでいます。完了するまで編集やファイル操作はできません。`, 'busy');
      const text = await file.text();
      replaceEditorContent(text, deriveSaveFilename(file.name));
      setStatus(`${file.name} を読み込みました`, 'success');
    } else {
      setStatus(`${file.name} を変換しています。完了するまで編集やファイル操作はできません。`, 'busy');
      let markdown;
      try {
        markdown = await convertToMarkdown(file);
      } catch (error) {
        // 画像のみのページを含むPDFは、利用者が了承した場合だけ残りのページを変換する。
        if (error instanceof ConversionError && error.partial) {
          await convertPdfPartiallyWithConsent(file, error.partial);
          return;
        }
        throw error;
      }
      // PDFは、変換エンジンが黙って省いた文字が無いかを元のPDFと照合する（PDF以外は何もしない）。
      const result = await verifyConversion(file, markdown);
      showConverted(file, result.markdown, result.check, `${file.name} → Markdown変換完了`);
    }
  } catch (error) {
    // ConversionError以外（file.text()の失敗や想定外の例外）は要約メッセージだけを見せるため、
    // 原因が分かるようコンソールへは常に残す。
    logError(`handleFile: ${file.name} の読み込み・変換に失敗`, error);
    const message = error instanceof ConversionError
      ? error.message
      : 'ファイルを読み込めませんでした。ファイルを確認して、もう一度お試しください。';
    setStatus(message, 'error');
  } finally {
    setConverting(false);
  }
}

/**
 * 変換結果を編集欄へ入れる。元のPDFの文字が足りないときは、Markdownの冒頭（コピー・保存・Word出力の
 * 後も残る）とステータス欄の両方で知らせる。
 * @param {object | null} check 元のPDFとの照合結果（PDF以外はnull）
 */
function showConverted(file, markdown, check, message) {
  replaceEditorContent(checkNote(check) + markdown, deriveSaveFilename(file.name));
  const warning = checkSummary(check);
  setStatus(warning ? `${message}。${warning}` : message, needsAttention(check) ? 'error' : 'success');
}

/**
 * 画像のみのページ（OCRが必要なページ）を含むPDFについて、除外するページを示して確認し、
 * 続行が選ばれた場合だけ残りのページを変換する。キャンセル・失敗の場合は、エディタ・ファイル名・
 * プレビューを変更しない。抽出してみて文字を得られないページが他にも見つかった場合は、改めて確認する。
 */
async function convertPdfPartiallyWithConsent(file, partial) {
  const pagesText = formatPageRanges(partial.pages, { all: true }); // 了承するページはすべて示す
  const proceed = await confirmDialog.ask({
    title: '画像のみのページがあります',
    message: `「${file.name}」の全${partial.pageCount}ページのうち、${pagesText}ページ目は文字として読み取れない画像のみのページです（OCRには対応していません）。\n`
      + '「変換を続行」を選ぶと、これらのページは出力せず、残りのページだけを元の順序で変換します。'
      + '除外したページの番号は、Markdownの冒頭に記載します。',
    confirmLabel: '変換を続行',
  });
  if (!proceed) {
    setStatus(`${file.name} の変換をキャンセルしました（${pagesText}ページ目が画像のみのページです）。編集中の内容は変更していません。`, 'info');
    return;
  }

  setStatus(`${file.name} の画像のみのページを除いて変換しています。完了するまで編集やファイル操作はできません。`, 'busy');
  const result = await convertPdfExcludingPages(partial);
  if (result.extra.length > 0) {
    const again = await confirmDialog.ask({
      title: '他にも読み取れないページがあります',
      message: `変換してみたところ、${formatPageRanges(result.extra, { all: true })}ページ目からも文字を抽出できませんでした。\n`
        + `合わせて${formatPageRanges(result.excluded, { all: true })}ページ目（全${partial.pageCount}ページ中）を除いた内容で読み込みますか？`,
      confirmLabel: '読み込む',
    });
    if (!again) {
      setStatus(`${file.name} の変換をキャンセルしました。編集中の内容は変更していません。`, 'info');
      return;
    }
  }
  const check = await checkPartialConversion(partial.bytes, result.sections);
  // ステータス欄は短い通知なので、ページが多い場合は従来どおり先頭の一部だけを示す（全ページは冒頭に記載）。
  const imageOnly = result.excluded.filter((page) => !result.extra.includes(page));
  const detail = result.extra.length > 0
    ? `${formatPageRanges(imageOnly)}ページ目は画像のみ、${formatPageRanges(result.extra)}ページ目は文字を抽出できなかったため除外`
    : `${formatPageRanges(result.excluded)}ページ目は画像のみのため除外`;
  showConverted(file, result.markdown, check, `${file.name} → Markdown変換完了（一部のみ：${detail}。冒頭に記載）`);
}

/* ---------- コピー / 保存 / クリア ---------- */

async function copyMarkdown() {
  if (await copyText(editor.value)) {
    setStatus('Markdownをコピーしました', 'success');
  } else {
    setStatus(COPY_FAILED_MESSAGE, 'error');
  }
}

function saveMarkdown() {
  const filename = state.saveFilename || DEFAULT_SAVE_FILENAME;
  // 保存に失敗しても例外がボタンのclickハンドラへ抜けるだけだと、画面には何も出ず
  // 「保存できたのか分からない」状態になる。成功した場合だけ成功を名乗る。
  try {
    downloadTextFile(filename, editor.value, 'text/markdown');
  } catch (error) {
    logError(`saveMarkdown: ${filename} の保存に失敗`, error);
    setStatus('ファイルを保存できませんでした。ブラウザのダウンロード設定を確認して、もう一度お試しください。', 'error');
    return;
  }
  setStatus(`${filename} を保存しました`, 'success');
}

async function exportWord() {
  if (state.isConverting || state.isExportingWord) return;
  if (!editor.value.trim()) {
    setStatus('Word出力するMarkdownがありません。Markdownを入力するか、ファイルを開いてください。', 'error');
    return;
  }

  // Word出力を押した時点のMarkdownとファイル名をスナップショットする。生成は非同期
  // （長文ほど時間がかかる）なので、await中にeditor.value/state.saveFilenameが
  // 別ファイルの読み込み等で変わっても、押した瞬間の文書がその文書の名前で保存されるようにする。
  const markdown = editor.value;
  const filename = `${saveFilenameBase()}.docx`;

  state.isExportingWord = true;
  wordExportBtn.disabled = true;
  setStatus('Wordファイルを作成しています。完了するまでWord出力は押せません。', 'busy');
  try {
    const blob = await buildDocxBlob(markdown);
    downloadBlob(filename, blob);
    setStatus(`${filename} を保存しました`, 'success');
  } catch (error) {
    logError(`exportWord: ${filename} の生成・保存に失敗`, error);
    const message = error instanceof WordExportError
      ? error.message
      : 'Wordファイルを作成できませんでした。もう一度お試しください。';
    setStatus(message, 'error');
  } finally {
    state.isExportingWord = false;
    wordExportBtn.disabled = state.isConverting;
  }
}

function clearAll() {
  if (editor.value.trim() && !window.confirm('編集中のMarkdownを消去します。よろしいですか？')) {
    return;
  }
  replaceEditorContent('', DEFAULT_SAVE_FILENAME, 'doc');
  setStatus(INITIAL_STATUS);
}

/* ---------- ヘルプのサンプル挿入 ---------- */

// 挿入はreplaceEditorContent()を通す。debounce・文書プレビュー・スライドプレビュー・
// isRenderCurrent()による整合性はすべてrefreshActivePreview()側で一括して面倒を見るため、
// ここで個別に描画処理を呼び直すことはしない。
// キーはそのまま挿入後の表示モード（'doc' | 'slide'）としても使う。
const SAMPLES = {
  doc: { markdown: DOCUMENT_SAMPLE, filename: DEFAULT_SAVE_FILENAME, label: '文書サンプル' },
  slide: { markdown: SLIDE_SAMPLE, filename: 'slide.md', label: 'スライドサンプル' },
};

/**
 * @param {'doc'|'slide'} mode
 * @param {{heading: string, desc: string}} [guide] サンプルを開いたヘルプの案内（見出し・説明）
 */
function insertSample(mode, guide) {
  const sample = SAMPLES[mode];

  // 変換完了時にeditor.valueを置き換えるため（setConverting()参照）、変換中に
  // サンプルを挿入すると変換結果で上書きされて消えてしまう。ヘルプ自体は開いたまま
  // 読めてよいので、挿入操作だけをここで止める。
  if (state.isConverting) {
    setStatus('変換中はサンプルを開けません。変換完了後にもう一度お試しください。', 'error');
    return;
  }
  if (editor.value.trim()
    && !window.confirm(`現在のMarkdownを${sample.label}に置き換えます。\nよろしいですか？`)) {
    return;
  }

  const source = guide ? { label: sample.label, heading: guide.heading, desc: guide.desc } : null;
  replaceEditorContent(sample.markdown, sample.filename, mode, source);
  help.close();
  setStatus(`${sample.label}を挿入しました`, 'success');
  editor.focus();
}

/* ---------- ドラッグ&ドロップ ---------- */

function setupDragAndDrop() {
  const activate = (event) => {
    event.preventDefault();
    if (state.isConverting) return;
    dropZone.classList.add('drag-active');
  };
  const deactivate = (event) => {
    if (!event || !dropZone.contains(event.relatedTarget)) {
      dropZone.classList.remove('drag-active');
    }
  };

  dropZone.addEventListener('dragenter', activate);
  dropZone.addEventListener('dragover', activate);
  dropZone.addEventListener('dragleave', deactivate);
  dropZone.addEventListener('dragend', () => dropZone.classList.remove('drag-active'));

  dropZone.addEventListener('drop', (event) => {
    event.preventDefault();
    dropZone.classList.remove('drag-active');
    if (state.isConverting) return;
    const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
    if (file) handleFile(file);
  });

  // ウィンドウ全体では既定動作（ブラウザがファイルを直接開く）を防ぐだけにする。
  window.addEventListener('dragover', (event) => event.preventDefault());
  window.addEventListener('drop', (event) => event.preventDefault());
}

/* ---------- スライド専用操作 ---------- */

/**
 * 出力・印刷・プレゼン表示の前提を満たしているか確認し、満たさない場合は
 * その理由をステータス欄へ表示してfalseを返す。
 * 入力のdebounce待ちや再描画中のように「画面のスライドがまだ今のMarkdownを
 * 反映していない」間は、古い内容を出力してしまうため許可しない。
 */
function ensureSlidesReady() {
  // 描画自体が失敗している場合、待っても解消しない。「少し待ってから」と案内すると
  // 利用者が再試行を繰り返すことになるため、失敗の内容をそのまま伝える。
  if (slideError) {
    setStatus(slideError, 'error');
    return false;
  }
  if (!slidePreview.isRenderCurrent(editor.value)) {
    setStatus('現在のMarkdownがまだスライドへ反映されていません。少し待ってから再度お試しください。', 'error');
    return false;
  }
  // Marpは本文が空でも「白紙1枚」として描画するため、枚数だけでは中身の有無を判断できない。
  // 中身がないまま進むと、白紙だけのHTMLファイルが「保存しました」として出てきたり、
  // 白紙のまま編集画面が発表者ビューへ切り替わってしまうため、本文自体も確認する。
  if (!editor.value.trim() || slidePreview.getSlideCount() === 0) {
    setStatus('表示できるスライドがありません。Markdownを入力してください。', 'error');
    return false;
  }
  return true;
}

async function exportPptx() {
  if (state.isExportingPptx) return;
  if (!ensureSlidesReady()) return;

  // 押した時点のレンダリング結果・ノート・ファイル名をスナップショットする。変換は数秒かかるため、
  // その間に編集・再描画されても、押した瞬間のスライドがその名前で保存されるようにする。
  const payload = slidePreview.getRenderedPayload();
  const notes = Array.from({ length: slidePreview.getSlideCount() }, (_, i) => slidePreview.getNoteForIndex(i));
  const filename = `${saveFilenameBase()}.pptx`;

  state.isExportingPptx = true;
  slideExportPptxBtn.disabled = true;
  setStatus('PPTXファイルを作成しています（試験機能）。完了するまでPPTX出力は押せません。', 'busy');
  try {
    const blob = await buildPptxBlob(payload, (index) => notes[index] || '');
    downloadBlob(filename, blob);
    setStatus(`${filename} を保存しました（試験機能のため、見た目が元のスライドと異なる場合があります）`, 'success');
  } catch (error) {
    logError(`exportPptx: ${filename} の生成・保存に失敗`, error);
    const message = error instanceof PptxExportError
      ? error.message
      : 'PPTXファイルを作成できませんでした。もう一度お試しください。';
    setStatus(message, 'error');
  } finally {
    state.isExportingPptx = false;
    slideExportPptxBtn.disabled = false;
  }
}

function setupSlideControls() {
  slidePreview.init(slideFrame);
  presenter.init({
    currentFrame: presenterCurrentFrame,
    nextFrame: presenterNextFrame,
    notesEl: presenterNotes,
    positionEl: presenterPosition,
    prevBtn: presenterPrevBtn,
    nextBtn: presenterNextBtn,
    endBtn: presenterEndBtn,
  });

  modeDocBtn.addEventListener('click', () => switchMode('doc'));
  modeSlideBtn.addEventListener('click', () => switchMode('slide'));
  bindTabArrowKeys([modeDocBtn, modeSlideBtn]);

  slideThemeSelect.addEventListener('change', () => {
    if (!canWriteFrontMatter(editor.value)) {
      setStatus(FRONT_MATTER_UNCLEAR_MESSAGE, 'error');
      syncThemeSelect(); // 選択欄を、変わっていない実際のテーマへ戻す
      return;
    }
    const updated = slidePreview.writeTheme(editor.value, slideThemeSelect.value);
    if (updated !== editor.value) {
      editor.value = updated;
    }
    refreshSlidePreview();
  });

  slideExportBtn.addEventListener('click', () => {
    if (!ensureSlidesReady()) return;
    const title = saveFilenameBase();

    // 組み立てに失敗した場合（null）をそのまま保存すると、中身が"null"とだけ書かれた
    // HTMLファイルを「保存しました」として渡してしまうため、保存前に確かめる。
    const html = slidePreview.buildStandaloneHtml(title, false);
    if (!html) {
      setStatus('スライドをHTMLとして出力できませんでした。スライドの表示を確認してください。', 'error');
      return;
    }

    try {
      downloadTextFile(`${title}.html`, html, 'text/html');
    } catch (error) {
      logError(`slideExport: ${title}.html の保存に失敗`, error);
      setStatus('HTMLファイルを保存できませんでした。ブラウザのダウンロード設定を確認して、もう一度お試しください。', 'error');
      return;
    }
    setStatus(`${title}.html を保存しました`, 'success');
  });

  slideExportPptxBtn.addEventListener('click', exportPptx);

  slideBackground.init({
    openBtn: slideBackgroundBtn,
    dialog: document.getElementById('bg-dialog'),
    closeBtn: document.getElementById('bg-close-btn'),
    scopeSelect: document.getElementById('bg-scope'),
    sizeSelect: document.getElementById('bg-size'),
    chooseBtn: document.getElementById('bg-choose-btn'),
    clearBtn: document.getElementById('bg-clear-btn'),
    fileInput: document.getElementById('bg-file'),
    state: document.getElementById('bg-state'),
    message: document.getElementById('bg-message'),
    getMarkdown: () => editor.value,
    // 背景の設定・変更・解除の結果はMarkdownだけに反映する（保存・コピー・再読み込みで保持される）。
    applyMarkdown: (markdown, statusMessage) => {
      editor.value = markdown;
      refreshSlidePreview();
      setStatus(statusMessage, 'success');
    },
    // 描画済みの枚数。表示が今のMarkdownに追いついていないときはnull。
    getRenderedSlideCount: () => (slidePreview.isRenderCurrent(editor.value) ? slidePreview.getSlideCount() : null),
  });

  slidePrintBtn.addEventListener('click', () => {
    if (!ensureSlidesReady()) return;
    if (!slidePreview.openPrintWindow(saveFilenameBase())) {
      setStatus('印刷用ウィンドウを開けませんでした。ポップアップの許可を確認してください。', 'error');
    }
  });

  slidePresentBtn.addEventListener('click', () => {
    if (!ensureSlidesReady()) return;
    if (!presenter.start()) {
      setStatus('プレゼン用ウィンドウを開けませんでした。ポップアップの許可を確認してください。', 'error');
    }
  });
}

/* ---------- 起動 ---------- */

function init() {
  fileInput.accept = PICKER_EXTENSIONS_HINT.map((ext) => `.${ext}`).join(',');

  openBtn.addEventListener('click', () => {
    if (state.isConverting) return;
    fileInput.click();
  });

  fileInput.addEventListener('change', () => {
    const file = fileInput.files && fileInput.files[0];
    fileInput.value = '';
    if (file) handleFile(file);
  });

  saveBtn.addEventListener('click', saveMarkdown);
  copyBtn.addEventListener('click', copyMarkdown);
  wordExportBtn.addEventListener('click', exportWord);
  clearBtn.addEventListener('click', clearAll);

  editor.addEventListener('input', debouncedRefreshActive);
  // サンプルを消して空にした後の入力は直接入力として扱い、参照元を残さない。
  editor.addEventListener('input', () => {
    if (state.sampleSource && !editor.value.trim()) setSampleSource(null);
  });

  setupDragAndDrop();
  setupSlideControls();
  confirmDialog.init({
    dialog: document.getElementById('confirm-dialog'),
    title: document.getElementById('confirm-title'),
    message: document.getElementById('confirm-message'),
    confirmBtn: document.getElementById('confirm-ok-btn'),
    cancelBtn: document.getElementById('confirm-cancel-btn'),
  });
  help.init({
    openBtn: helpBtn,
    dialog: helpDialog,
    closeBtn: helpCloseBtn,
    tabGuideBtn: helpTabGuideBtn,
    tabMarkdownBtn: helpTabMarkdownBtn,
    tabMarpBtn: helpTabMarpBtn,
    tabPresentationBtn: helpTabPresentationBtn,
    guidePanel: helpGuidePanel,
    markdownPanel: helpMarkdownPanel,
    marpPanel: helpMarpPanel,
    presentationPanel: helpPresentationPanel,
    onStatus: setStatus,
    onInsertDocumentSample: (guide) => insertSample('doc', guide),
    onInsertSlideSample: (guide) => insertSample('slide', guide),
  });

  // 初期表示もapplyModeUI()から作る。index.html側の初期状態（hidden属性・is-active）と
  // state.modeを別々に書くと、片方だけ直したときに食い違うため、常にここを正本とする。
  applyModeUI(state.mode);
  refreshActivePreview();

  // 初回変換を速くするため、バックグラウンドでWASM初期化を始めておく。
  preload();
}

// 起動に失敗した場合、例外がコンソールへ出るだけでは、利用者には「ボタンを押しても
// 何も起きない画面」としてしか見えない。最低限、ステータス行で状態を伝える。
try {
  init();
} catch (error) {
  logError('init: 起動処理に失敗', error);
  if (statusBar) {
    setStatus('画面の初期化に失敗しました。ページを再読み込みしてください。', 'error');
  }
}
