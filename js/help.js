// help.js
// 「? ヘルプ」で開くモーダルを担当する。「使い方」「Markdown」「Marp」「プレゼン」の
// 4タブで構成され、コンテンツの保持、タブ切替、開閉、記法例のクリップボードコピーを
// ここへ集約する。app.jsには要素の受け渡しとボタンの配線程度しか持ち込まない。
// 載せる内容は「その場で読める使い方・早見表」に収め、README相当の詳細解説は持ち込まない。
// 「使い方」タブの「文書」「スライド」の案内から開くサンプルも、利用者がどちらを選んだかを
// onInsertDocumentSample / onInsertSlideSample で（案内の見出し・説明とともに）通知するだけで、サンプル本文の
// 保持やエディタ・Marpへの反映はapp.js（とsamples.js）の責務とする。

import { copyText, COPY_FAILED_MESSAGE } from './clipboard.js';
import { createElement as el, setTabSelected, bindTabArrowKeys } from './dom.js';

const MARKDOWN_ITEMS = [
  {
    title: '見出し',
    desc: '#の数で見出しレベルを表す。',
    code: '# 見出し1\n## 見出し2\n### 見出し3',
  },
  {
    title: '太字・斜体',
    desc: '`**`で太字、`*`で斜体。',
    code: '**太字**\n*斜体*',
  },
  {
    title: '箇条書き',
    desc: '`-`で項目。半角スペースのインデントで子項目にする。',
    code: '- 項目1\n- 項目2\n  - 子項目',
  },
  {
    title: '番号付きリスト',
    desc: '`数字.`で番号付きの項目。',
    code: '1. 項目1\n2. 項目2',
  },
  {
    title: 'リンク',
    desc: '`[表示文字](URL)`の形式。',
    code: '[表示文字](https://example.com)',
  },
  {
    title: '画像',
    desc: '`![代替テキスト](画像のパス)`の形式。',
    code: '![代替テキスト](image.png)',
  },
  {
    title: '引用',
    desc: '行頭に`>`を付ける。',
    code: '> 引用文',
  },
  {
    title: 'コード',
    desc: '` ``` `で囲むとコードブロック（固定幅表示）になる。',
    code: '```text\nコード・固定幅表示\n```',
  },
  {
    title: '表',
    desc: '`|`で列を区切り、2行目に`---`の区切り行を置く。',
    code: '| 項目 | 内容 |\n| --- | --- |\n| A | 説明 |\n| B | 説明 |',
  },
  {
    title: '水平線',
    desc: '`-`を3つ以上並べる。※スライドモードでは、この`---`はMarpのスライド区切りとして扱われる（「Marp」タブの「スライド区切り」を参照）。',
    code: '---',
  },
];

const MARP_ITEMS = [
  {
    title: 'Marp有効化',
    desc: '先頭のfront matterに`marp: true`を書くと、Marp記法が有効なスライドとして扱われる。',
    code: '---\nmarp: true\n---',
  },
  {
    title: 'スライド区切り',
    desc: '本文中の`---`（前後に空行）でスライドを区切る。',
    code: '---',
  },
  {
    title: 'テーマ',
    desc: '`theme:`で切り替える。MarkdownUtilで使える既存テーマは default / gaia / uncover の3種類。',
    code: '---\nmarp: true\ntheme: default\n---',
  },
  {
    title: 'ページ番号',
    desc: '`paginate: true`でスライドにページ番号を表示する。',
    code: '---\npaginate: true\n---',
  },
  {
    title: '背景色',
    desc: 'そのスライドだけに適用するディレクティブ（`_`始まり）。',
    code: '<!-- _backgroundColor: #f5f5f5 -->',
  },
  {
    title: '文字色',
    desc: 'そのスライドだけの文字色を指定する。',
    code: '<!-- _color: #333333 -->',
  },
  {
    title: 'スライド単位のクラス',
    desc: 'テーマが用意するクラス（`lead`等）をそのスライドへ適用する。',
    code: '<!-- _class: lead -->',
  },
  {
    title: '背景画像',
    desc: '`![bg]`でスライド背景に画像を敷く。`cover`を付けるとスライド全体を覆うように拡大表示する。',
    code: '![bg](image.jpg)\n![bg cover](image.jpg)',
  },
  {
    title: 'スライド単位の背景画像',
    desc: 'そのスライドだけ背景画像を変える。共通の背景より優先される。`none`にするとそのスライドだけ背景画像を外す。',
    code: '<!-- _backgroundImage: url("image.jpg") -->\n<!-- _backgroundSize: contain -->',
  },
  {
    title: 'スピーカーノート',
    desc: 'スライドの区切りの間に書いたHTMLコメントは、発表時のメモ（スピーカーノート）として扱われる。発表者ビューに表示される。',
    code: '<!--\nここに発表時のメモを書く。\n発表者ビューに表示される。\n-->',
  },
];

// 「使い方」タブに載せる内容（このページで何ができて、どう使うかの要約）。
const GUIDE_FEATURES = [
  'Office文書（Word/Excel/PowerPoint）やPDFをMarkdownへ変換する',
  '変換したMarkdown、または直接書いたMarkdownをその場で編集する',
  '編集結果を「文書」タブで整形表示する',
  '編集結果を「スライド」タブで表示する（Marp記法対応）',
  'Markdownをテキストファイルとして保存する',
  '編集内容をクリップボードへコピーする',
  'Markdownを Word ファイル（.docx）として保存する',
  'スライドをHTMLファイルとして書き出す（発表用スライドショーとして単体で開ける）',
  'スライドを印刷・PDF化する',
];

const GUIDE_STEPS = [
  'ファイルをドラッグ＆ドロップするか「ファイルを開く」で読み込む（Office文書・PDFはMarkdownへ自動変換される。すでにMarkdownがあれば直接貼り付けてもよい）',
  '左側のMarkdownエディタで内容を確認・編集する',
  '右側の「文書」「スライド」タブを切り替えて、仕上がりを確認する',
  '必要に応じて保存・コピー・Word出力・HTML出力・PPTX出力・印刷を行う',
  'スライドを人前で見せたい場合は「プレゼン」タブを参照する',
];

const GUIDE_FILE_TYPES = 'Word／Excel／PowerPoint／PDF／CSV／RTF／OpenDocument（.odt/.ods/.odp）／EPUB／Markdown（.md, .txt）など、代表的な形式に対応する（実際に変換できるかどうかは読み込み時にAnyDocが判定する）。';
const GUIDE_FILE_NOTE = 'スキャンしたページ（文字情報を持たない画像のみのページ）は文字として読み取れない（OCRには対応していない）。一部のページだけが画像のみのPDFは、対象ページを示して確認し、「変換を続行」を選ぶと残りのページだけを変換して、除外したページ番号をMarkdownの冒頭に記載する。全ページが画像のみの場合は変換できない。内容が必要な場合は元文書やOCR済みのPDFを利用する。';
const GUIDE_PDF_NOTE = 'PDFの金額・日付・受付番号などは、必ず元のPDFの各ページと照合する（特に、同じ形のページが続く帳票）。変換結果に見つからない文字があればMarkdownの冒頭に示すが、すべての抜けや、文字の誤り・位置のずれを見つけられるとは限らない。確認が済んだら、冒頭の注記は削除してよい。';

// 「文書」「スライド」の案内。それぞれの説明のすぐ下に、対応するサンプルと記法早見表の
// 入口を置く（説明を読んだその場で試せるようにする）。heading / desc はサンプルを開いたときの
// 参照元表示（app.js）にもそのまま渡すため、ここが唯一の正本になる。
const GUIDE_DOC_VS_SLIDE = [
  {
    heading: '「文書」タブ',
    desc: '同じMarkdownを、見出し・箇条書き・表などを整形した「読み物」として表示する。',
    sampleLabel: '文書サンプルを開く',
    sampleCallback: 'onInsertDocumentSample',
    sheetLabel: 'Markdown記法の早見表',
    sheetTab: 'markdown',
  },
  {
    heading: '「スライド」タブ',
    desc: '同じMarkdownを「---」で区切り、1枚ずつのスライドとして表示する。Marp独自の記法（テーマ・背景・スピーカーノート等）は「Marp」タブを参照。',
    sampleLabel: 'スライドサンプルを開く',
    sampleCallback: 'onInsertSlideSample',
    sheetLabel: 'Marp記法の早見表',
    sheetTab: 'marp',
  },
];

const SAMPLE_INTRO = 'MarkdownUtilの使い方を、実際のMarkdownを編集しながら試せます。';

const WORD_EXPORT_INTRO = '上部の「Word出力」で、現在のMarkdownをWord（.docx）形式で保存できます。ブラウザ内で生成するため、保存時に本文が外部へ送信されることはありません。';
const WORD_EXPORT_NOTE = '見出し・太字・斜体・箇条書き・番号付きリスト・表・コード・引用などに対応しています。画像の埋め込みなど一部のMarkdown要素はWord出力に対応していません。';

// 「プレゼン」タブに載せる内容。
const PRESENTATION_STEPS = [
  '「スライド」タブに切り替え、内容を確認する',
  'スライドツールバーの「プレゼン表示」を押す（別ウィンドウが開く）',
  '開いた別ウィンドウを、プロジェクターや外部ディスプレイ側へ手動でドラッグして移動する（自動での移動・全画面化は行わない。IIS配置はHTTP想定のため、ブラウザの画面配置API等には依存しない）',
  '必要であれば別ウィンドウ側で全画面表示にする。元のウィンドウには発表者ビュー（現在/次のスライド・スピーカーノート・ページ位置）が表示され、進行操作は元のウィンドウ側から行う',
];

const PRESENTER_VIEW_FEATURES = [
  '現在のスライドと次のスライドを並べて表示する',
  'スピーカーノート（発表メモ）を表示する',
  '現在のページ位置（例: 2 / 5）を表示する',
  '「前へ」「次へ」ボタンとキーボード操作でスライドを進める',
  '「終了」でプレゼンを終了し、別ウィンドウも閉じる',
];

const PRESENTATION_NOTE_EXAMPLE = {
  title: 'スピーカーノートの書き方（例）',
  desc: 'スライドの区切りの間に書いたHTMLコメントが、発表者ビューのメモになる。記法の詳細は「Marp」タブを参照。',
  code: '<!--\nここに発表時のメモを書く。\n発表者ビューに表示される。\n-->',
};

const BACKGROUND_NOTE = 'スライドツールバーの「背景画像」で、PNG / JPEG の画像を全スライド共通の背景に設定・変更・解除できる。配置は cover（全面表示）か contain（画像全体を表示）から選ぶ。選んだ画像はサーバへ送信されず、Markdown の front matter（backgroundImage）に1回だけ埋め込まれる。そのため Markdown の保存・コピー・読み込みで背景も保たれるが、画像が大きいと Markdown が長くなる（5MB まで）。スライドごとの背景は、Markdown に _backgroundImage や ![bg] を直接書いて指定・変更する（記法は「Marp」タブを参照）。スライドごとの指定があるスライドでは、共通の背景より優先される場合がある。';
const PPTX_EXPORT_NOTE = 'スライドツールバーの「PPTX出力」（試験機能）で、PowerPointで編集できる.pptxファイルとして保存できる。文字・表は編集できる要素になり、スピーカーノートは発表者ノートへ引き継ぐ。Markdownが原本で、PPTXで編集した内容はMarkdownへ戻らない。見た目は完全には再現されない（入れ子のリスト・数式・テーマの装飾等）ため、出力後にPowerPointで確認する。';
const HTML_EXPORT_NOTE = 'スライドツールバーの「HTML出力」で、Marp Coreを同梱せず、単体でスライドショーできるHTMLファイルとして保存できる。キーボード・クリックでのページ送り、全画面表示、印刷に対応する（発表者ビューなしの簡易版）。';

let els = null; // { openBtn, dialog, closeBtn, tabButtons, panels, ... }
let rendered = false;

/** クリックでテキストをコピーするボタン。ラベルは`flashCopied()`が一時的に書き換える。 */
function buildCopyButton(className, label, text) {
  const button = el('button', className, label);
  button.type = 'button';
  button.addEventListener('click', () => copySnippet(text, button));
  return button;
}

function buildItem(item) {
  const article = el('article', 'help-item');

  article.appendChild(el('h3', 'help-item__title', item.title));
  article.appendChild(el('p', 'help-item__desc', item.desc));

  const codeWrap = el('div', 'help-item__code-wrap');

  const pre = el('pre', 'help-item__code');
  pre.appendChild(el('code', null, item.code));
  codeWrap.appendChild(pre);
  codeWrap.appendChild(buildCopyButton('btn btn-small help-item__copy-btn', 'コピー', item.code));

  article.appendChild(codeWrap);
  return article;
}

function buildPanel(items) {
  const section = el('div', 'help-panel');
  items.forEach((item) => section.appendChild(buildItem(item)));
  return section;
}

/** 見出し + 本文（説明・補足）という、解説タブで繰り返し使う組み合わせ。 */
function appendSection(wrap, title, ...paragraphs) {
  wrap.appendChild(el('h3', 'help-section__title', title));
  paragraphs.forEach(([className, text]) => wrap.appendChild(el('p', className, text)));
}

/** 文字列の配列を、そのままリスト（`ul` / `ol`）の項目として並べる。 */
function buildList(tag, className, texts) {
  const list = el(tag, className);
  texts.forEach((text) => list.appendChild(el('li', null, text)));
  return list;
}

/**
 * 「文書」「スライド」の案内1件分（店先）。見出し・説明の直下に、その案内に対応する
 * サンプルを開く操作と記法早見表への切替を置く。サンプルを開いたことはapp.js側へ
 * 案内の見出し・説明（参照元）とともに通知するだけで、挿入やモード切替はapp.jsの責務。
 */
function buildShop(entry, index) {
  const shop = el('section', 'help-shop');
  const titleId = `help-shop-title-${index}`;
  shop.setAttribute('aria-labelledby', titleId);

  const title = el('h4', 'help-shop__title', entry.heading);
  title.id = titleId;
  shop.appendChild(title);
  shop.appendChild(el('p', 'help-shop__desc', entry.desc));

  const actions = el('div', 'help-shop__actions');
  const sampleBtn = el('button', 'btn help-shop__sample-btn', entry.sampleLabel);
  sampleBtn.type = 'button';
  sampleBtn.addEventListener('click', () => {
    if (typeof els[entry.sampleCallback] === 'function') {
      els[entry.sampleCallback]({ heading: entry.heading, desc: entry.desc });
    }
  });
  actions.appendChild(sampleBtn);

  // 早見表は既存のタブへ切り替えるだけ（内容は複製しない）。
  const sheetBtn = el('button', 'btn btn-subtle help-shop__sheet-btn', `${entry.sheetLabel}へ`);
  sheetBtn.type = 'button';
  sheetBtn.addEventListener('click', () => {
    setTab(entry.sheetTab);
    els.tabButtons[entry.sheetTab].focus();
  });
  actions.appendChild(sheetBtn);

  shop.appendChild(actions);
  return shop;
}

function buildGuidePanel() {
  const wrap = el('div', 'help-guide');

  wrap.appendChild(el('p', 'help-guide__intro', 'MarkdownUtilは、Office文書やPDFをMarkdownへ変換し、そのままブラウザ上で編集・「文書」「スライド」表示ができるツール。文書変換・編集・表示はブラウザ内で処理し、MarkdownUtil自身は外部APIやCDNへ通信しない。'));

  appendSection(wrap, 'できること');
  wrap.appendChild(buildList('ul', 'help-guide__list', GUIDE_FEATURES));

  appendSection(wrap, '基本的な利用の流れ');
  wrap.appendChild(buildList('ol', 'help-guide__steps', GUIDE_STEPS));

  const flow = el('div', 'help-flow');
  flow.appendChild(el('div', 'help-flow__box', 'Office文書 / PDF'));
  flow.appendChild(el('div', 'help-flow__arrow', '↓ 変換'));
  flow.appendChild(el('div', 'help-flow__box', 'Markdown（編集可能）'));
  flow.appendChild(el('div', 'help-flow__arrow', '↓ 表示切替'));
  const branch = el('div', 'help-flow__branch');
  branch.appendChild(el('div', 'help-flow__box', '文書タブ'));
  branch.appendChild(el('div', 'help-flow__box', 'スライドタブ'));
  flow.appendChild(branch);
  wrap.appendChild(flow);

  appendSection(
    wrap,
    '読み込めるファイル',
    ['help-guide__text', GUIDE_FILE_TYPES],
    ['help-guide__note', GUIDE_FILE_NOTE],
    ['help-guide__note', GUIDE_PDF_NOTE],
  );

  appendSection(wrap, '「文書」タブと「スライド」タブの違い・サンプルで試す', ['help-guide__text', SAMPLE_INTRO]);
  const shops = el('div', 'help-shops');
  GUIDE_DOC_VS_SLIDE.forEach((entry, index) => shops.appendChild(buildShop(entry, index)));
  wrap.appendChild(shops);

  appendSection(
    wrap,
    'Wordとして保存',
    ['help-guide__text', WORD_EXPORT_INTRO],
    ['help-guide__note', WORD_EXPORT_NOTE],
  );

  return wrap;
}

function buildPresentationPanel() {
  const wrap = el('div', 'help-guide');

  wrap.appendChild(el('p', 'help-guide__intro', 'スライド表示の内容を、別ウィンドウを使って発表用に映すための機能。'));

  appendSection(wrap, 'プレゼン表示（外部ディスプレイの利用）');
  wrap.appendChild(buildList('ol', 'help-guide__steps', PRESENTATION_STEPS));
  wrap.appendChild(el('p', 'help-guide__note', 'HTTP配信（IISでの閉域環境配置）を前提としているため、外部ディスプレイへの自動移動・自動全画面化は行わない。ウィンドウの移動・全画面化は手動で行う。'));

  appendSection(wrap, '発表者ビュー');
  wrap.appendChild(buildList('ul', 'help-guide__list', PRESENTER_VIEW_FEATURES));

  appendSection(wrap, 'スピーカーノート');
  wrap.appendChild(buildItem(PRESENTATION_NOTE_EXAMPLE));

  appendSection(wrap, '背景画像', ['help-guide__text', BACKGROUND_NOTE]);
  appendSection(wrap, 'HTML出力', ['help-guide__text', HTML_EXPORT_NOTE]);
  appendSection(wrap, 'PPTX出力（試験機能）', ['help-guide__text', PPTX_EXPORT_NOTE]);

  return wrap;
}

// 一時的に「コピー済み」表示へ切り替える（ステータス表示はオーバーレイの背面になり
// 目に入りにくいため、コピー元のボタン自体でも分かるようにする）。
function flashCopied(button) {
  if (button._copyResetTimer) {
    window.clearTimeout(button._copyResetTimer);
  } else {
    button.dataset.originalLabel = button.textContent;
  }
  button.textContent = 'コピー済み';
  button._copyResetTimer = window.setTimeout(() => {
    button.textContent = button.dataset.originalLabel;
    button._copyResetTimer = null;
  }, 1200);
}

async function copySnippet(text, triggerBtn) {
  if (await copyText(text)) {
    notify('記法例をコピーしました', 'success');
    flashCopied(triggerBtn);
  } else {
    notify(COPY_FAILED_MESSAGE, 'error');
  }
  // 代替手段（execCommand）は一時的なtextareaへフォーカスを移すため、
  // 呼び出し元の「コピー」ボタンへフォーカスを戻す。
  if (document.activeElement !== triggerBtn) {
    triggerBtn.focus();
  }
}

function notify(message, tone) {
  if (els && typeof els.onStatus === 'function') {
    els.onStatus(message, tone);
  }
}

const TAB_NAMES = ['guide', 'markdown', 'marp', 'presentation'];

function renderPanelsOnce() {
  if (rendered) return;
  els.panels.guide.appendChild(buildGuidePanel());
  els.panels.markdown.appendChild(buildPanel(MARKDOWN_ITEMS));
  els.panels.marp.appendChild(buildPanel(MARP_ITEMS));
  els.panels.presentation.appendChild(buildPresentationPanel());
  rendered = true;
}

function setTab(name) {
  TAB_NAMES.forEach((tabName) => {
    const isActive = tabName === name;
    setTabSelected(els.tabButtons[tabName], isActive);
    els.panels[tabName].hidden = !isActive;
  });
}

// 標準の<dialog>をshowModal()で開く。背景の非活性化（Tabが背面へ抜けない）・Escで閉じる・
// 閉じたときに開く前の要素へフォーカスを戻す、はブラウザが行うため、独自のフォーカストラップや
// keydown処理は持たない。

export function open() {
  renderPanelsOnce();
  if (els.dialog.open) return;
  setTab('guide');
  els.dialog.showModal();
  // 開くたびに閉じるボタンへフォーカスする（先頭のフォーカス可能要素。長いパネルを自動で
  // スクロールさせないため、フォーカスの移動先を明示する）。
  els.closeBtn.focus();
}

export function close() {
  // init()前・既に閉じている場合は何もしない（サンプル挿入の後始末など、
  // ヘルプを開いていない状態から呼ばれることがある）。
  if (!els || !els.dialog.open) return;
  els.dialog.close();
}

/**
 * @param {{
 *   openBtn: HTMLButtonElement, dialog: HTMLDialogElement, closeBtn: HTMLButtonElement,
 *   tabGuideBtn: HTMLButtonElement, tabMarkdownBtn: HTMLButtonElement, tabMarpBtn: HTMLButtonElement,
 *   tabPresentationBtn: HTMLButtonElement,
 *   guidePanel: HTMLElement, markdownPanel: HTMLElement, marpPanel: HTMLElement, presentationPanel: HTMLElement,
 *   onStatus?: (message: string, tone: string) => void,
 *   onInsertDocumentSample?: (source: {heading: string, desc: string}) => void,
 *   onInsertSlideSample?: (source: {heading: string, desc: string}) => void,
 * }} elements
 */
export function init(elements) {
  els = {
    openBtn: elements.openBtn,
    dialog: elements.dialog,
    closeBtn: elements.closeBtn,
    tabButtons: {
      guide: elements.tabGuideBtn,
      markdown: elements.tabMarkdownBtn,
      marp: elements.tabMarpBtn,
      presentation: elements.tabPresentationBtn,
    },
    panels: {
      guide: elements.guidePanel,
      markdown: elements.markdownPanel,
      marp: elements.marpPanel,
      presentation: elements.presentationPanel,
    },
    onStatus: elements.onStatus,
    onInsertDocumentSample: elements.onInsertDocumentSample,
    onInsertSlideSample: elements.onInsertSlideSample,
  };

  els.openBtn.addEventListener('click', open);
  els.closeBtn.addEventListener('click', close);
  TAB_NAMES.forEach((tabName) => {
    els.tabButtons[tabName].addEventListener('click', () => setTab(tabName));
  });
  bindTabArrowKeys(TAB_NAMES.map((tabName) => els.tabButtons[tabName]));

  // 背景（::backdrop）のクリックはdialog要素自身へのクリックとして届く。ダイアログの中身は
  // dialogいっぱいに配置しているため、クリックされた要素がdialog自身のときだけ閉じる。
  els.dialog.addEventListener('click', (event) => {
    if (event.target === els.dialog) close();
  });
}
