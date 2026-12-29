# テスト

MarkdownUtilの検証手段は、Node.js上のユニットテストと、実ブラウザでの手動確認の2つです。この文書には現在の確認手順を書き、
過去のリリースで何を修正・確認したかは[`docs/release-note.md`](release-note.md)と各PR、実機確認などの未完了の作業は
[Issues](https://github.com/YanTKYS/markdownutil/issues)を参照してください。

## ユニットテスト

Node.js組み込みのテストランナー（`node --test`）だけで実行でき、追加の依存パッケージは
不要です（閉域環境でも`npm install`なしに実行できます）。

```bash
npm test              # Node.js 22以上
npm run test:coverage # カバレッジ付き（Node.js 22以上）
```

Node.js 20では、PDF.jsが使う`Promise.withResolvers`が無いため、PDFの照合のテストが失敗します。

- ブラウザ専用のAPI（DOM・`window.open`・クリップボード）は`test/helpers/fake-dom.js`の
  最小限の代用で置き換えています。
- Marp Core・docx・AnyDoc WASM・PDF Inspector WASM・PDF.jsは差し替えず、`vendor/`配下の実体をそのまま読み込みます。
  DOCXの中身は`test/helpers/docx-zip.js`（`node:zlib`のみ使用）で展開して検証します。
- AnyDocの変換テストで使う`.docx` / `.ods`は、`test/helpers/zip-write.js`でその場で
  組み立てます（PDFは`test/helpers/pdf-write.js`）。リポジトリへバイナリのfixtureを置かないための方式です。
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
| 変換（異常系） | パスワード保護・破損ファイル・全ページが画像のみのPDFで、`js/converter.js`の日本語メッセージが表示される。一部のページだけが画像のみのPDFは確認ダイアログが出て、キャンセルで内容が変わらず、続行で残りのページだけが変換され除外ページが冒頭に明記される |
| PDFの照合 | 3ページ以上の同じ形の帳票で、全ページの番号・金額・日付が変換結果に残る（元のPDFを開いて見比べる）。補えない数字・入力欄の値は、ページ番号と内容がMarkdownの冒頭とステータス欄（赤）に出て、コピー・保存・Word出力・スライドにも残る。抜けの無いPDFでは注記が付かず、`vendor/pdf-inspector/`を読み込まない。`vendor/pdfjs/`・`vendor/pdf-inspector/`・`.bcmap`を404にすると、成功とせず照合・補正ができなかった旨が出て、復旧後にページを再読み込みして開き直すと直る |
| 編集・プレビュー | 入力に追従して文書プレビューが更新される。front matterとHTMLコメントが本文へ出ない（コードの中のコメント表記は残る） |
| 保存・コピー | `.md`保存とクリップボードコピーが成功し、ステータス欄へ結果が出る |
| Word出力 | `.docx`が保存され、Wordで見出し・リスト・表・コードブロックが崩れず開ける |
| スライド | スライドモードへの切替・枚数表示・テーマ切替（front matterへの反映。水平線で始まる本文は書き換えず、その前にfront matterを新設する） |
| 背景画像 | スライドツールバーの「背景画像」で、PNG/JPEGを全スライド共通の背景に設定・配置変更・解除できる。Markdownに直接書いたスライドごとの背景指定（`_backgroundImage`・`![bg]`）は、どの操作でも変わらず、共通背景より優先される旨が表示される。Markdownの保存→読み込みで再現される。壊れた画像・非対応形式・上限超過・キャンセル、読み込み中に別の原稿へ替えた場合は、Markdownが変わらない。プレビュー・プレゼン・HTML出力・印刷・PPTXに反映される |
| スライド出力 | HTML出力したファイル単体でスライドショーできる。印刷ウィンドウが開く。`math: katex`の数式を含む原稿でも、保存したHTMLから外部通信が発生しない |
| PPTX出力 | 3テーマ・16:9 / 4:3で`.pptx`が保存され、枚数・順序・寸法・スピーカーノートが元と一致する。文字・表が画像ではなく編集できる要素になっている（PowerPointで選択・編集できる）。実行中はボタンが無効になり、編集直後（未反映）は出力されない |
| プレゼン | 投影用ウィンドウと発表者ビューが同期する。キーボード・ボタン・終了操作 |
| ヘルプ | 開閉・タブ切替（クリック・←/→キー）・記法例のコピー・サンプル挿入（「使い方」の「文書」「スライド」の案内から。置換確認のキャンセルで何も変わらない）・案内から記法早見表タブへの切替。サンプルを開いたときだけ編集欄の上に参照元（赤系の枠）と現在の表示（深緑）が分かれて出て、モード切替で現在の表示だけが変わる。ファイル読込・クリア・直接入力では出ず、保存したMarkdownにも含まれない。Esc・×・背景クリックで閉じてヘルプボタンへフォーカスが戻る。Tab/Shift+Tabがダイアログ外（背面）へ抜けない。開くたびに「使い方」タブになる（標準の`<dialog>`） |
| キーボード・表示 | Tab順が「開く→保存→コピー→Word出力→クリア→ヘルプ→編集欄→タブ→プレビュー」。全操作にフォーカスリングが出る。Enter/Spaceで操作できる |
| レイアウト | 幅320〜1500pxで、横スクロール・ボタンの重なり・画面外への押し出しがない。幅861〜1100pxで文書/スライドとも左右のペインヘッダの高さが同じ |
| 閉域条件 | 開発者ツールのNetworkタブで、配信元オリジンとBlob URL以外への通信が0件 |
| コンソール | エラーが出ていない |
| favicon | タブ・ブックマークにfavicon（青地に白のM＋下向き矢印）が表示される。16px・32px相当でも見分けられる。`/favicon.ico`への要求が発生しない |

変換品質を実業務の文書で確かめる場合は、結合セルを多用した帳票Word・図形を多く含む
PowerPoint・レイアウトの複雑なPDFなど、プログラムで生成したサンプルでは再現しにくい
文書を使ってください。

## IIS実機配置後の確認

[`docs/deployment.md`](deployment.md)の設定を行ったうえで、開発者ツールのNetworkタブで次を確認します。配信できないときの影響も
同じ文書にあります。

- 画面を開いたとき、`vendor/markdown-it/markdown-it.esm.min.mjs`と`vendor/docx/docx.esm.min.mjs`が200・`text/javascript`、
  `vendor/anydoc/anydoc_wasm_bg.wasm`が200・`application/wasm`で返る
- 「スライド」へ切り替えたとき、`vendor/marp/marp-core.bundle.mjs`が200・`text/javascript`で返る
- PDFを変換したとき、`vendor/pdfjs/pdf.min.mjs`・`pdf.worker.min.mjs`が200・`text/javascript`で返る
- 一部のページだけが画像のみのPDFで「変換を続行」を選んだとき、`vendor/pdf-inspector/pdf_inspector_wasm_bg.wasm`が
  200・`application/wasm`で返る
- `vendor/pdfjs/cmaps/Adobe-Japan1-UCS2.bcmap`をブラウザで開き、404にならない
- 外部ホストへの通信が発生していない

## 依存ライブラリを更新した場合

[`docs/dependencies.md`](dependencies.md)の手順に従い、更新前後で変換結果・レンダリング結果を
比較してください。AnyDocの更新時は、代表的な形式を一通り変換し直し、`error.code`ごとの
エラーメッセージが従来どおり成立することもあわせて確認します。

## 直近の確認結果

最新リリースの時点で実際に確認した結果です。上の手順とは別の記録で、次のリリースで置き換えます（過去分はGit履歴と各PRを参照）。

- v0.9.10（背景画像の設定を全スライド共通に限定）
  - `npm test`: 264件すべて成功
  - Chromium（HTTP配信・非secure context）で、共通背景の設定→配置変更→解除で元の原稿に戻ること、保存→読み込みでの再現、
    front matterが無い・水平線で始まる・判別できない原稿、手書き指定の置き換え確認、選択取消・壊れた画像・非対応形式・
    上限超過・読み込み中の原稿差し替えで原稿が変わらないこと、幅320pxでの表示、外部通信0件を確認
  - v0.9.9と並べて、旧版で個別に設定した背景・手書きの`_backgroundImage`・`![bg]`・`headingDivider`・コード内の区切り・
    ノートを含む原稿と、共通背景だけの20枚の資料を比較。スライドの表示とHTML出力が一致し、PPTXは全パーツ（日時とIDを除く）・
    枚数・寸法・ノート・画像が一致。共通背景の画像はPPTX内に1つだけ（スライドマスター）
  - 未確認: PowerPoint実機での表示（PPTXはファイル構造のみ確認）、印刷・プレゼン表示、庁内IIS、WindowsのEdge・Chrome、
    Firefox・Safari
