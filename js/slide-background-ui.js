// slide-background-ui.js
// スライドツールバーの「背景画像」ダイアログ（標準の<dialog>）を担当する。
// Markdownの読み書きはslide-background.jsに任せ、ここでは
// 画像ファイルの選択・検証、範囲/配置の選択、結果の通知だけを行う。
// 設定の結果はMarkdown（editor.value）だけに残り、別の保存先は持たない。

import {
  canTargetSlides,
  checkBackground,
  clearBackground,
  countSlides,
  DEFAULT_IMAGE_SIZE,
  MAX_IMAGE_BYTES,
  readBackground,
  setBackground,
  setBackgroundSize,
  toImageDataUri,
} from './slide-background.js';
import { logError } from './errors.js';

let els = null;
let deps = null;

function scopeValue() {
  const value = els.scopeSelect.value;
  return value === 'all' ? 'all' : Number(value);
}

function scopeLabel(scope) {
  return scope === 'all' ? '全スライド' : `スライド${scope + 1}`;
}

function showMessage(text, tone = 'info') {
  els.message.textContent = text;
  if (tone === 'error') els.message.dataset.tone = 'error';
  else delete els.message.dataset.tone;
}

/** 適用範囲の選択肢を、今のMarkdownのスライド枚数に合わせて作り直す。 */
function renderScopeOptions(markdown) {
  const previous = els.scopeSelect.value;
  const total = countSlides(markdown);
  const renderedCount = deps.getRenderedSlideCount();
  // 描画されたスライド数と食い違う場合（見出しでの自動分割など）、スライドの番号がずれるため個別指定を出さない。
  const canTarget = canTargetSlides(markdown) && (renderedCount === null || renderedCount === total);

  els.scopeSelect.textContent = '';
  const add = (value, label) => {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = label;
    els.scopeSelect.appendChild(option);
  };
  add('all', '全スライド（共通の背景）');
  if (canTarget) {
    for (let i = 0; i < total; i++) add(String(i), `スライド${i + 1}のみ`);
  }
  els.scopeSelect.value = [...els.scopeSelect.options].some((o) => o.value === previous) ? previous : 'all';
  return canTarget;
}

function describeState(markdown, scope) {
  const own = readBackground(markdown, scope);
  if (scope === 'all') {
    return own.hasImage ? `共通の背景: 設定済み（${own.size || '配置の指定なし'}）` : '共通の背景: なし';
  }
  if (own.hasImage) return `${scopeLabel(scope)}: 個別の背景を設定済み（${own.size || '配置の指定なし'}）`;
  const common = readBackground(markdown, 'all');
  return common.hasImage
    ? `${scopeLabel(scope)}: 個別の背景なし（共通の背景を使用）`
    : `${scopeLabel(scope)}: 個別の背景なし`;
}

function refresh() {
  const markdown = deps.getMarkdown();
  const scope = scopeValue();
  const own = readBackground(markdown, scope);
  els.state.textContent = describeState(markdown, scope);
  els.clearBtn.disabled = !own.hasImage;
  if (own.size) els.sizeSelect.value = own.size;
  els.clearBtn.title = scope === 'all' ? '共通の背景だけを解除します（個別に設定したスライドはそのまま）' : '個別の背景だけを解除します（共通の背景があれば元に戻ります）';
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

  const result = await readImageFile(file);
  if (result.error) {
    showMessage(result.error, 'error');
    return;
  }

  const markdown = deps.getMarkdown();
  const scope = scopeValue();
  const check = checkBackground(markdown, scope);
  if (check.blocked) {
    showMessage(check.blocked, 'error');
    return;
  }
  if (check.confirm && !window.confirm(check.confirm)) {
    showMessage('背景画像は変更していません。');
    return;
  }

  const updated = setBackground(markdown, scope, result.uri, els.sizeSelect.value || DEFAULT_IMAGE_SIZE);
  deps.applyMarkdown(updated, `背景画像を設定しました（${scopeLabel(scope)}）`);
  let note = `背景画像を設定しました（${scopeLabel(scope)}）。`;
  if (check.notes.length > 0) {
    note += ` スライド${check.notes.join('・')}には個別の背景指定があり、そちらが優先されます。`;
  }
  if (check.continuesFrom !== null) {
    note += ` スライド${check.continuesFrom}以降には、後ろのスライドにも効く背景指定（_なしの backgroundImage）があり、`
      + 'そのスライドから共通の背景より優先される場合があります。';
  }
  showMessage(note);
  refresh();
}

function onSizeChanged() {
  const markdown = deps.getMarkdown();
  const scope = scopeValue();
  const updated = setBackgroundSize(markdown, scope, els.sizeSelect.value);
  if (updated === markdown) return; // 画像が無い範囲では、次に画像を選ぶときの配置として使う
  deps.applyMarkdown(updated, `背景画像の配置を ${els.sizeSelect.value} に変更しました（${scopeLabel(scope)}）`);
  showMessage(`配置を ${els.sizeSelect.value} に変更しました。`);
  refresh();
}

function onClear() {
  const markdown = deps.getMarkdown();
  const scope = scopeValue();
  const updated = clearBackground(markdown, scope);
  if (updated === markdown) return;
  deps.applyMarkdown(updated, `背景画像を解除しました（${scopeLabel(scope)}）`);
  showMessage(scope === 'all' ? '共通の背景を解除しました。個別に設定したスライドはそのままです。' : '個別の背景を解除しました。');
  refresh();
}

export function open() {
  if (els.dialog.open) return;
  const markdown = deps.getMarkdown();
  const canTarget = renderScopeOptions(markdown);
  showMessage(canTarget ? '' : '見出しでスライドが自動で分かれている、先頭が水平線（---）で始まる、または表示が最新でないため、スライドを指定した設定は選べません。');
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
 *   scopeSelect: HTMLSelectElement, sizeSelect: HTMLSelectElement, chooseBtn: HTMLButtonElement,
 *   clearBtn: HTMLButtonElement, fileInput: HTMLInputElement, state: HTMLElement, message: HTMLElement,
 *   getMarkdown: () => string,
 *   applyMarkdown: (markdown: string, statusMessage: string) => void,
 *   getRenderedSlideCount: () => number|null,
 * }} elements
 */
export function init(elements) {
  els = elements;
  deps = elements;

  els.openBtn.addEventListener('click', open);
  els.closeBtn.addEventListener('click', close);
  els.chooseBtn.addEventListener('click', () => els.fileInput.click());
  els.fileInput.addEventListener('change', onFileChosen);
  els.scopeSelect.addEventListener('change', () => {
    showMessage('');
    refresh();
  });
  els.sizeSelect.addEventListener('change', onSizeChanged);
  els.clearBtn.addEventListener('click', onClear);
  // 背景（::backdrop）のクリックはdialog自身へのクリックとして届く。
  els.dialog.addEventListener('click', (event) => {
    if (event.target === els.dialog) close();
  });
}
