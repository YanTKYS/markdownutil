# MarkdownUtil

閉域環境（インターネットに接続できない庁内LAN等）でも利用できる、文書 → Markdown変換・
Markdown編集・Markdownプレビュー・スライド表示・Word出力・PowerPoint出力（試験機能）を1画面にまとめたブラウザツールです。

Word・Excel・PowerPoint・PDF・CSV・RTF・OpenDocument等の文書を、サーバへアップロードせず
ブラウザ内だけでMarkdownへ変換します。文書内容はブラウザの外へ一切送信されません。

## 主な機能

- AnyDoc WASMによる、ブラウザ内・完全ローカルの文書 → Markdown変換
- 画像のみのページを含むPDFは、確認のうえ文字として読めるページだけを変換（除外したページ番号をMarkdownに明記。OCRは非対応）
- PDFの変換結果を元のPDFの文字と照合し、抜けた行を補正。補えない文字はページ番号と内容をMarkdownの冒頭に明記
- Markdown編集（`textarea`）とMarkdownプレビュー（`markdown-it`。生HTMLは無効化した
  安全側の設定）
- Marp Coreによるスライドプレビュー・HTML出力・印刷（PDF化）・プレゼン表示（発表者ビュー付き）
- 全スライド共通の背景画像（PNG / JPEG）をファイルから選んで設定・変更・解除（画像はMarkdownへ埋め込み）
- Markdownの保存（`.md`ダウンロード）・コピー
- Markdown → Word（`.docx`）出力（`docx`ライブラリ、Microsoft Word不要）
- Marpスライド → PowerPoint（`.pptx`）出力（試験機能。`dom-to-pptx`、文字・表は編集できる要素として出力）
- Markdown / Marpの記法早見表と、文書 / スライドのサンプルを試せる「? ヘルプ」
- 外部API不要・CDN不要・インターネット接続不要。静的Webサーバ（IIS等）に配置するだけで
  利用可能
- 利用者端末にNode.js等のランタイムは不要（本リポジトリの開発・ビルド時のみNode.jsを使用）

## 基本的な使い方

1. IIS等の静的Webサーバへ`markdownutil/`フォルダを配置し、配信されたURLへブラウザでアクセスする
   （`file://`で`index.html`を直接開くと動作しません。詳しくは「配置・閉域利用」を参照）
2. ツールバーの「ファイルを開く」から文書を選択する、または編集領域へファイルをドラッグ&ドロップする
3. 対応文書であれば自動的にMarkdownへ変換される（`.md` / `.markdown` / `.txt` はそのまま読み込まれる）
4. 左側のMarkdown編集領域で内容を必要に応じて編集する
5. 右側のプレビューで表示結果を確認する。「文書」ではmarkdown-itによる通常のプレビュー、
   「スライド」ではMarp Coreによるスライドプレビューを表示する
6. 「Markdownをコピー」でクリップボードへコピー、または「Markdownを保存」で`.md`ファイルとして保存する

画面上部のステータス表示に、変換完了・読み込み完了・変換中・エラー等の状態が随時表示されます。
左右2ペイン構成で、画面幅が狭い場合（目安860px以下）は上下に切り替わります。

## 対応形式

Word・Excel・PowerPoint・PDF（テキストを含むもの）・CSV・RTF・OpenDocument・EPUBを、
AnyDoc WASM経由でMarkdownへ変換します。`.md` / `.markdown` / `.txt` はAnyDocを経由せず
そのままエディタへ読み込みます。

文書からMarkdownで表現できる文章構造や内容を抽出します。元文書のレイアウトや装飾を
完全に再現することは目的としていません。

**PDFの金額・日付・受付番号等は、必ず元のPDFの各ページと照合してください。** 抜けた文字は自動で補い、補えないものは
Markdownの冒頭に示しますが、すべての抜けや誤りを見つけられるとは限りません。**v0.9.8以前に変換した3ページ以上の帳票の
Markdownには、番号・金額等の抜けがある可能性があります**（[リリースノート](docs/release-note.md)）。

形式ごとの対応拡張子・変換仕様（数式・チェックボックス・PDF・Spreadsheetの扱い等）の詳細は
[`docs/formats.md`](docs/formats.md)を参照してください。

## 同梱ライブラリ

| ライブラリ | バージョン | 用途 |
| --- | --- | --- |
| AnyDoc WASM | 0.2.5 | 文書 → Markdown変換 |
| PDF Inspector WASM | 1.27.2 | PDFの部分変換（画像のみのページを除く）と、抜けた行の補正（使うときだけ読み込み） |
| PDF.js | 5.4.530 | PDFの変換結果と元の文字の照合（PDFを変換したときだけ読み込み） |
| markdown-it | 15.2.2 | Markdownプレビュー |
| Marp Core | 4.4.0 | スライド表示 |
| docx | 9.16.2 | Word出力 |
| dom-to-pptx | 2.1.2 | PPTX出力（試験機能） |

本体のライセンスは、PDF.jsがApache License 2.0、それ以外はMIT Licenseで（バンドルに含まれる依存ライブラリのライセンスは通知ファイルを参照）、
CDNや実行時のダウンロードには依存せず`vendor/`配下に実体を同梱しています。同梱バージョンの正本は[`vendor/manifest.json`](vendor/manifest.json)です。
ライセンス・入手元・利用目的の詳細は
[`LICENSES/THIRD_PARTY_NOTICES.md`](LICENSES/THIRD_PARTY_NOTICES.md)、更新手順は
[`docs/dependencies.md`](docs/dependencies.md)を参照してください。

## 配置・閉域利用

IIS等の静的Webサーバの公開フォルダへ配置するだけで利用できます。サーバ側での文書変換処理は
行わないため、追加のランタイムのインストールは不要です。外部API・CDNへの通信は行わず、
文書の変換・Markdownのレンダリングはすべてブラウザ内で完結します。

配置時は次の2点にご注意ください。

- **HTTP配信が必須です。** `file://`で`index.html`を直接開くと、ESモジュールがブラウザの
  CORS制約で読み込めません（開発時のローカル確認も簡易HTTPサーバ経由で行ってください）。
- **IISでは`.wasm`・`.mjs`・`.bcmap`のMIME設定を確認してください。** `.mjs`が未登録の場合は404となり、
  画面が動作しません。`.wasm`が未登録の場合は文書を変換できず、`.bcmap`が未登録の場合は、一部の日本語PDFで
  元のPDFとの照合ができません。

詳しいMIME設定手順、閉域環境での確認項目、CSPの設定内容は
[`docs/deployment.md`](docs/deployment.md)を参照してください。

## ライセンス

MarkdownUtil自身のコード（`index.html` / `js/` / `css/` / `test/` / `tools/`）および自作の文書（`README.md` /
`docs/`）は、[MIT License](LICENSE)（Copyright (c) 2026 YanTKYS）のもとで公開しています。

`vendor/`配下の同梱ライブラリ（AnyDoc WASM・PDF Inspector WASM・PDF.js・markdown-it・Marp Core・docx・dom-to-pptx）と、そのバンドルに
含まれる依存ライブラリは本ライセンスの対象外で、それぞれの元のライセンスに従います。
ライセンス全文は`vendor/`各配下の`LICENSE`と[`LICENSES/`](LICENSES/)、一覧は
[`LICENSES/THIRD_PARTY_NOTICES.md`](LICENSES/THIRD_PARTY_NOTICES.md)を参照してください。
配置・再配布の際は、ルートの`LICENSE`、`LICENSES/`、`vendor/`各配下の`LICENSE`を含めてください。

## 詳細ドキュメント

現行の仕様・手順は、次の用途別のガイドを正本とします。

- [対応形式・変換仕様](docs/formats.md)
- [スライドプレビュー（Marp）](docs/slides.md)
- [Markdown → Word出力](docs/word-export.md)
- [配置・閉域利用](docs/deployment.md)
- [依存ライブラリの管理](docs/dependencies.md)
- [テスト](docs/TESTING.md)
- [ライセンス](LICENSE)
- [Third-party notices](LICENSES/THIRD_PARTY_NOTICES.md)

変更履歴は[リリースノート](docs/release-note.md)、未完了の作業・開発候補・実機確認は
[Issues](https://github.com/YanTKYS/markdownutil/issues)で管理します。

過去の技術評価は、調査時点の記録として`docs/archive/`に残しています（現行の仕様ではありません）。

- [PPTX出力の技術評価（v0.8.1）](docs/archive/pptx-technical-evaluation-v0.8.1.md)
- [Marp Coreバンドルの内包依存の更新（v0.9.4）](docs/archive/marp-bundle-review-v0.9.4.md)
- [単体markdown-itの更新とKaTeXの外部フォント対策（v0.9.5）](docs/archive/markdown-it-katex-review-v0.9.5.md)
- [Marpのバンドルが内包するmarkdown-itの追加更新（v0.9.6）](docs/archive/marp-bundle-review-v0.9.6.md)
- [markdown-itの追加のセキュリティ更新（v0.9.7）](docs/archive/markdown-it-review-v0.9.7.md)

これらはv0.9.10まで`docs/`直下にありました。以前のIssue・PRにある旧パスのリンクは、同じファイル名で`docs/archive/`を見るか、
[移動前のコミット](https://github.com/YanTKYS/markdownutil/tree/d2e8ff90d5b105aea9a5bf0e77bd8dd24130ad01/docs)で開けます。
