// confirm-dialog.js
// 「続行」「キャンセル」を選ぶだけの確認ダイアログ（標準の<dialog>）。
// window.confirm と違い、ボタンの文言を操作の内容に合わせられ、既存のヘルプ等と同じ見た目になる。

let els = null;

/**
 * @param {{ dialog: HTMLDialogElement, title: HTMLElement, message: HTMLElement,
 *   confirmBtn: HTMLButtonElement, cancelBtn: HTMLButtonElement }} elements
 */
export function init(elements) {
  els = elements;
}

/**
 * 確認ダイアログを開き、続行ならtrue、キャンセル（Esc・背景クリックを含む）ならfalseで解決する。
 * @param {{ title: string, message: string, confirmLabel: string, cancelLabel?: string }} options
 * @returns {Promise<boolean>}
 */
export function ask({ title, message, confirmLabel, cancelLabel = 'キャンセル' }) {
  return new Promise((resolve) => {
    els.title.textContent = title;
    els.message.textContent = message;
    els.confirmBtn.textContent = confirmLabel;
    els.cancelBtn.textContent = cancelLabel;

    let answer = false;
    const onConfirm = () => {
      answer = true;
      els.dialog.close();
    };
    const onCancel = () => els.dialog.close();
    const onBackdrop = (event) => {
      if (event.target === els.dialog) els.dialog.close();
    };
    const onClose = () => {
      els.confirmBtn.removeEventListener('click', onConfirm);
      els.cancelBtn.removeEventListener('click', onCancel);
      els.dialog.removeEventListener('click', onBackdrop);
      resolve(answer);
    };
    els.confirmBtn.addEventListener('click', onConfirm);
    els.cancelBtn.addEventListener('click', onCancel);
    els.dialog.addEventListener('click', onBackdrop);
    els.dialog.addEventListener('close', onClose, { once: true });
    els.dialog.showModal();
    // 内容を伴わない誤操作で続行しないよう、初期フォーカスは「キャンセル」に置く。
    els.cancelBtn.focus();
  });
}
