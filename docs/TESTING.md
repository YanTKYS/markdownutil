# テスト

MarkdownUtilの検証手段は、Node.js上のユニットテストと、実ブラウザでの手動確認の2つです。
過去のリリースで何を修正・確認したかは[`docs/release-note.md`](release-note.md)とGit履歴を
参照してください。

## ユニットテスト

Node.js組み込みのテストランナー（`node --test`）だけで実行でき、追加の依存パッケージは
不要です（閉域環境でも`npm install`なしに実行できます）。

```bash
npm test              # Node.js 20以上
npm run test:coverage # カバレッジ付き（Node.js 22以上）
```

- ブラウザ専用のAPI（DOM・`window.open`・クリップボード）は`test/helpers/fake-dom.js`の
  最小限の代用で置き換えています。
- Marp Core・docx・AnyDoc WASMは差し替えず、`vendor/`配下の実体をそのまま読み込みます。
  DOCXの中身は`test/helpers/docx-zip.js`（`node:zlib`のみ使用）で展開して検証します。
- AnyDocの変換テストで使う`.docx` / `.ods`は、`test/helpers/zip-write.js`でその場で
  組み立てます。リポジトリへバイナリのfixtureを置かないための方式です。
- `test/vendor-manifest.test.js`は、`vendor/manifest.json`とREADME・
  `LICENSES/THIRD_PARTY_NOTICES.md`・各vendor配下のバージョン整合性を検証します
  （[`docs/dependencies.md`](dependencies.md)参照）。
- `js/app.js`・`js/help.js`は画面全体の組み立て（UI配線）が中心のため、ユニットテストでは
  なく後述の手動確認で担保しています。

## 実ブラウザでの手動確認

`file://`では動作しないため、簡易HTTPサーバ経由で確認します。

```bash
python3 -m http.server 8801
```

機能に触れる変更を加えた場合は、少なくとも次を一通り確認してください。

| 区分 | 確認内容 |
| --- | --- |
| 変換 | Word / Excel / PowerPoint / PDF / CSV / RTF / OpenDocument / EPUBを開き、Markdownへ変換される |
| 変換（異常系） | パスワード保護・破損ファイル・画像のみのPDFで、`js/converter.js`の日本語メッセージが表示される |
| 編集・プレビュー | 入力に追従して文書プレビューが更新される。front matterとHTMLコメントが本文へ出ない |
| 保存・コピー | `.md`保存とクリップボードコピーが成功し、ステータス欄へ結果が出る |
| Word出力 | `.docx`が保存され、Wordで見出し・リスト・表・コードブロックが崩れず開ける |
| スライド | スライドモードへの切替・枚数表示・テーマ切替（front matterへの反映） |
| スライド出力 | HTML出力したファイル単体でスライドショーできる。印刷ウィンドウが開く |
| プレゼン | 投影用ウィンドウと発表者ビューが同期する。キーボード・ボタン・終了操作 |
| ヘルプ | 開閉・タブ切替（クリック・←/→キー）・記法例のコピー・サンプル挿入。Escで閉じてヘルプボタンへフォーカスが戻る。Tab/Shift+Tabがダイアログ外へ抜けない |
| キーボード・表示 | Tab順が「開く→保存→コピー→Word出力→クリア→ヘルプ→編集欄→タブ→プレビュー」。全操作にフォーカスリングが出る。Enter/Spaceで操作できる |
| レイアウト | 幅320〜1500pxで、横スクロール・ボタンの重なり・画面外への押し出しがない。幅861〜1100pxで文書/スライドとも左右のペインヘッダの高さが同じ |
| 閉域条件 | 開発者ツールのNetworkタブで、配信元オリジンとBlob URL以外への通信が0件 |
| コンソール | エラーが出ていない（faviconの404を除く） |

変換品質を実業務の文書で確かめる場合は、結合セルを多用した帳票Word・図形を多く含む
PowerPoint・レイアウトの複雑なPDFなど、プログラムで生成したサンプルでは再現しにくい
文書を使ってください。

## 直近の確認結果

最新リリース分のみを記載します（過去分はGit履歴を参照）。

- v0.7.4（AnyDoc WASM 0.2.5・docx 9.16.2への更新）
  - `npm test`: 180件すべて成功
  - Chromium（Playwright）で、静的HTTPサーバ（`python3 -m http.server`）から配信して確認:
    Word（.docx）・Excel（.xlsx）・CSV・テキストPDFがMarkdownへ変換されること、
    スキャンページを含むPDF（2〜3ページ目が画像のみの3ページ）が
    「2〜3ページ目（全3ページ中）がスキャン画像のみで…」のメッセージで表示されること、
    日本語・見出し・箇条書き・表を含むMarkdownのWord出力（`.docx`のダウンロード）が成功すること。
    外部ホストへの通信は0件
  - 生成した`.docx`は、全パートがXMLとして正しく、9.7.1の出力と内容（見出し・段落・リスト・表・
    コード・引用、Marpのfront matterとコメントの除去）が同じこと、AnyDocでMarkdownへ読み戻せること
    を確認した
  - 未確認: Firefox ESR・Edge/Chrome実機（Linux上のChromiumのみで確認）、実機のMicrosoft Wordでの
    .docxの表示（Wordが無いため。表のセル幅・既定スタイル・テーマがライブラリ既定値で追加される差がある）、
    IISでのMIME設定。実際の業務文書・実際のスキャンPDFでの確認は行っていない
    （テスト用のPDFはプログラムで生成した画像のみのページ）

## IIS実機配置後の確認

[`docs/deployment.md`](deployment.md)の設定を行ったうえで、開発者ツールのNetworkタブで
次を確認します。

- `vendor/anydoc/anydoc_wasm_bg.wasm`が200・`application/wasm`で返る
- `vendor/markdown-it/markdown-it.esm.min.mjs`と`vendor/marp/marp-core.bundle.mjs`が
  200・`text/javascript`で返る（`.mjs`が未登録だと404になり、画面またはスライド表示が
  動作しません）
- 外部ホストへの通信が発生していない

## 依存ライブラリを更新した場合

[`docs/dependencies.md`](dependencies.md)の手順に従い、更新前後で変換結果・レンダリング結果を
比較してください。AnyDocの更新時は、代表的な形式を一通り変換し直し、`error.code`ごとの
エラーメッセージが従来どおり成立することもあわせて確認します。
