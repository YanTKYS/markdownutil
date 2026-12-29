# 配置・閉域利用

MarkdownUtilはビルド済みの静的ファイル一式です。`markdownutil/` フォルダ全体を、IIS等の
静的Webサーバの公開フォルダへ配置するだけで利用できます。サーバ側での文書変換処理は
一切行わないため、追加のアプリケーションプール設定やランタイムのインストールは不要です。

## HTTP配信が必須（`file://`では動作しない）

`js/app.js`はESモジュールとしてimportを使って構成されているため、`file://`で`index.html`を
直接開くとブラウザのCORS制約によりモジュールを読み込めません。IIS等の本番配置に限らず、
開発時にローカルで確認する場合も、`python3 -m http.server`等の簡易HTTPサーバ経由で
開いてください。

## `.wasm`・`.mjs`・`.bcmap` の配信について

本ツールは`.wasm`・`.mjs`（ビルド済みESモジュール）・`.bcmap`（PDF.jsが使う文字の対応表）を、静的ファイルとしてそのまま
配信します。IISのバージョンやサーバ設定によっては、これらの拡張子がMIMEマップに未登録のことがあります。未登録だと404になり、
次の影響が出ます。

| ファイル | 読み込む時機 | 配信できない場合 |
| --- | --- | --- |
| `vendor/markdown-it/markdown-it.esm.min.mjs`<br>`vendor/docx/docx.esm.min.mjs` | 画面を開いたとき | **画面全体が動作しない**（どちらか1つでも） |
| `vendor/anydoc/anydoc_wasm_bg.wasm` | 画面を開いたとき | 文書を変換できない（「WASMモジュールの初期化に失敗しました。」）。Markdownの編集・プレビュー等は使える |
| `vendor/marp/marp-core.bundle.mjs` | 初めて「スライド」へ切り替えたとき | スライドを表示できない（「スライド表示機能を読み込めませんでした。」）。変換・編集・文書プレビュー・保存・コピーは使える |
| `vendor/pdfjs/pdf.min.mjs`<br>`vendor/pdfjs/pdf.worker.min.mjs` | PDFを変換したとき | 変換はできるが、「元のPDFと照合できていません」と注記が付く |
| `vendor/pdfjs/cmaps/*.bcmap` | 文字の対応表を持たない一部の日本語PDFを変換したとき | そのPDFだけ、上と同じ注記が付く |
| `vendor/pdf-inspector/pdf_inspector_wasm_bg.wasm` | 画像のみのページを除いて変換するときと、抜けた行を補うとき | 部分変換ができない（「部分変換の機能を読み込めませんでした。」）。抜けた行は補われず、抜けた文字が冒頭に示される |

登録するMIME typeは次のとおりです。

| 拡張子 | MIME type | 誤ったMIME typeで配信された場合 |
| --- | --- | --- |
| `.mjs` | `text/javascript` | ブラウザがモジュールとして読み込まず、404と同じ影響が出る |
| `.wasm` | `application/wasm` | `application/octet-stream`等でも動作するが、初期化がわずかに遅くなる |
| `.bcmap` | `application/octet-stream` | 内容だけを使うため影響しない（404にならなければよい） |

登録方法は次のいずれかです。

- IISマネージャーの「MIME の種類」で、上の表の3つの拡張子を追加する
- 既存の`web.config`がある場合は、`<staticContent>`セクションへ以下を追記する

  ```xml
  <staticContent>
    <remove fileExtension=".wasm" />
    <mimeMap fileExtension=".wasm" mimeType="application/wasm" />
    <remove fileExtension=".mjs" />
    <mimeMap fileExtension=".mjs" mimeType="text/javascript" />
    <remove fileExtension=".bcmap" />
    <mimeMap fileExtension=".bcmap" mimeType="application/octet-stream" />
  </staticContent>
  ```

既存のIIS設定・`web.config`と競合する可能性があるため、本リポジトリでは`web.config`を同梱していません。必要に応じて
配置環境側で追加してください。配置後は[`docs/TESTING.md`](TESTING.md)の「IIS実機配置後の確認」に沿って確認します。

## 配置場所とブラウザ

- 各ファイルは互いを相対パスで読み込みます。`markdownutil/`フォルダごとであれば、配置場所（サブフォルダ・仮想ディレクトリ）を
  変えても動作します。フォルダ内の相対配置は崩さないでください。
- 更新時は、`vendor/`と`LICENSES/`も含めてフォルダ全体を差し替えてください。
- PDFの照合に使うPDF.jsは、`Promise.withResolvers`に対応したブラウザを必要とします。対応していない古いブラウザ（Edge・Chromeは
  118以前）では、変換はできますが「元のPDFと照合できていません」と注記が付きます。

## 閉域環境での利用について

- CDNを利用していません。必要なファイルはすべて`vendor/`配下に同梱されています。
- 外部APIを利用していません。文書の変換・Markdownのレンダリングはすべてブラウザ内で完結します。
- 選択した文書の内容をサーバへアップロードすることはありません。
- 実行時にインターネット接続を必要としません。初回アクセス時も含め、MarkdownUtil自身が外部ホストへ通信することは
  ありません（Markdownに外部URLの画像を書いた場合だけ、ブラウザが取得しに行きます。
  [`docs/slides.md`](slides.md)の「外部通信について」を参照）。
- テレメトリ・アクセス解析等の外部送信も行っていません。
- localStorage / sessionStorage / IndexedDB / Cookie / 外部サーバのいずれにも、読み込んだ
  文書やMarkdown本文を保存しません。ページを閉じると内容は消えます（明示的に
  「Markdownを保存」した場合のみファイルとして残ります）。

## CSP（Content-Security-Policy）とpostMessageの制限

`index.html`に`Content-Security-Policy`を設定し、同梱ファイル以外の読み込みと外部への
送信を明示的に禁止しています（`default-src 'self'`を基本に、AnyDoc WASM実行に必要な
`wasm-unsafe-eval`、スライド表示用ドキュメント・Marpが生成するインライン`<script>`/`<style>`に
必要な`unsafe-inline`、埋め込み画像・フォントの`data:`、出力用の`blob:`等を個別に許可）。スクリプト等の通信先（`connect-src`）は
配信元だけです。Markdown内に書いた外部URL画像（`img-src`）は表示できます。設定値の正本は`index.html`です。
「HTML出力」で保存したファイルには、このCSPは含まれません。

あわせて、スライドプレビュー用iframe・プレゼン専用ウィンドウとの`postMessage`によるやり取りは、
送信元のwindowと送信元オリジンの両方を照合し、一致しないメッセージは受け付けません。
`window.open()`は他オリジンのページからも参照でき、描画（`render`）メッセージを偽装されると
MarkdownUtilのオリジンで任意のHTML/スクリプトを実行されるおそれがあるための対策です。
送信時も、可能な場合は本体自身のオリジンを送信先に指定します（`file://`等でオリジンが
定まらない場合のみ`'*'`を使います）。1つの送信先へのpostMessageが失敗しても、
他の送信先（発表者ビューの現在/次スライドや投影用ウィンドウ）への同期は止まりません。
