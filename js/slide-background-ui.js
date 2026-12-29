// slide-background-ui.js
// スライドツールバーの「背景画像」ダイアログ（標準の<dialog>。全スライド共通の背景だけを扱う）を担当する。
// Markdownの読み書きはslide-background.jsに任せ、ここでは
// 画像ファイルの選択・検証、配置の選択、結果の通知だけを行う。
// 設定の結果はMarkdown（editor.value）だけに残り、別の保存先は持たない。

import {
  checkBackground,
  clearBackground,
  DEFAULT_IMAGE_SIZE,
  hasSlideBackgrounds,
  MAX_IMAGE_BYTES,
  readBackground,
  setBackground,
  setBackgroundSize,
  toImageDataUri,
} from './slide-background.js';
import { logError } from './errors.js';

let els = null;
let deps = null;

function showMessage(text, tone = 'info') {
  els.message.textContent = text;
  if (tone === 'error') els.message.dataset.tone = 'error';
  else delete els.message.dataset.tone;
}

function refresh() {
  const { hasImage, size } = readBackground(deps.getMarkdown());
  els.state.textContent = hasImage ? `共通の背景: 設定済み（${size || '配置の指定なし'}）` : '共通の背景: なし';
  els.clearBtn.disabled = !hasImage;
  if (size) els.sizeSelect.value = size;
}

/** 設定・配置変更が効かないスライドがあり得るときの補足。 */
function slideBackgroundNote(markdown) {
  return hasSlideBackgrounds(markdown) ? ' スライドごとの背景指定がMarkdownにあり、そのスライドではそちらが優先される場合があります。' : '';
}

function decodes(uri) {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image.naturalWidth > 0 && image.naturalHeight > 0);
    image.onerror = () => resolve(false);
    image.src = uri;
  });
}

/** 選んだファイルを検証してdata URIへ変換する。失敗した場合は{ error }を返す。 */
async function readImageFile(file) {
  if (file.size > MAX_IMAGE_BYTES) {
    return { error: `画像が大きすぎます（${(file.size / 1024 / 1024).toFixed(1)}MB）。${MAX_IMAGE_BYTES / 1024 / 1024}MB以下の画像を選んでください。画像は Markdown に埋め込まれるため、大きいと編集が重くなります。` };
  }
  let bytes;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch (error) {
    logError('slideBackground: 画像ファイルの読み込みに失敗', error);
    return { error: '画像ファイルを読み込めませんでした。ファイルを選び直してください。' };
  }
  const image = toImageDataUri(bytes);
  if (!image) return { error: 'PNG または JPEG の画像を選んでください。' };
  if (!(await decodes(image.uri))) return { error: '画像を読み取れませんでした。ファイルが壊れていないか確認してください。' };
  return { uri: image.uri };
}

async function onFileChosen() {
  const file = els.fileInput.files && els.fileInput.files[0];
  els.fileInput.value = '';
  if (!file) return; // 選択をキャンセルした場合は何も変えない

  const markdown = deps.getMarkdown();
  const result = await readImageFile(file);
  // 読み込み中はダイアログを閉じて別の原稿を開ける。選んだときと違う原稿へは設定しない。
  if (deps.getMarkdown() !== markdown) {
    const message = '画像の読み込み中にMarkdownが変更されたため、背景画像は設定していません。もう一度画像を選んでください。';
    showMessage(message, 'error');
    deps.onError(message);
    return;
  }
  if (result.error) {
    showMessage(result.error, 'error');
    return;
  }

  const check = checkBackground(markdown);
  if (check.blocked) {
    showMessage(check.blocked, 'error');
    return;
  }
  if (check.confirm && !window.confirm(check.confirm)) {
    showMessage('背景画像は変更していません。');
    return;
  }

  const updated = setBackground(markdown, result.uri, els.sizeSelect.value || DEFAULT_IMAGE_SIZE);
  deps.applyMarkdown(updated, '共通の背景画像を設定しました');
  showMessage(`共通の背景を設定しました。${slideBackgroundNote(updated)}`);
  refresh();
}

function onSizeChanged() {
  const markdown = deps.getMarkdown();
  const size = els.sizeSelect.value;
  const updated = setBackgroundSize(markdown, size);
  if (updated === markdown) return; // 画像が無ければ、次に画像を選ぶときの配置として使う
  deps.applyMarkdown(updated, `共通の背景画像の配置を ${size} に変更しました`);
  showMessage(`配置を ${size} に変更しました。${slideBackgroundNote(updated)}`);
  refresh();
}

function onClear() {
  const markdown = deps.getMarkdown();
  const updated = clearBackground(markdown);
  if (updated === markdown) return;
  deps.applyMarkdown(updated, '共通の背景画像を解除しました');
  showMessage('共通の背景を解除しました。スライドごとの背景指定は変更していません。');
  refresh();
}

export function open() {
  if (els.dialog.open) return;
  showMessage('');
  refresh();
  els.dialog.showModal();
  els.chooseBtn.focus();
}

export function close() {
  if (els && els.dialog.open) els.dialog.close();
}

/**
 * @param {{
 *   openBtn: HTMLButtonElement, dialog: HTMLDialogElement, closeBtn: HTMLButtonElement,
 *   sizeSelect: HTMLSelectElement, chooseBtn: HTMLButtonElement,
 *   clearBtn: HTMLButtonElement, fileInput: HTMLInputElement, state: HTMLElement, message: HTMLElement,
 *   getMarkdown: () => string,
 *   applyMarkdown: (markdown: string, statusMessage: string) => void,
 *   onError: (message: string) => void,
 * }} elements
 */
export function init(elements) {
  els = elements;
  deps = elements;

  els.openBtn.addEventListener('click', open);
  els.closeBtn.addEventListener('click', close);
  els.chooseBtn.addEventListener('click', () => els.fileInput.click());
  els.fileInput.addEventListener('change', onFileChosen);
  els.sizeSelect.addEventListener('change', onSizeChanged);
  els.clearBtn.addEventListener('click', onClear);
  // 背景（::backdrop）のクリックはdialog自身へのクリックとして届く。
  els.dialog.addEventListener('click', (event) => {
    if (event.target === els.dialog) close();
  });
}
