# 依存ライブラリの管理

MarkdownUtilが同梱している外部ライブラリの管理方針をまとめます。ライブラリごとの
ライセンス・入手元・利用目的は[`LICENSES/THIRD_PARTY_NOTICES.md`](../LICENSES/THIRD_PARTY_NOTICES.md)、
各形式の変換仕様は[`docs/formats.md`](formats.md)を参照してください。過去の更新時の照合・比較の記録は`docs/archive/`にあります
（一覧は[README](../README.md)の「詳細ドキュメント」）。この文書には、現在の版に当てはまることだけを書きます。

## 管理対象

| id | ライブラリ | 用途 |
| --- | --- | --- |
| `anydoc` | AnyDoc WASM（`@firecrawl/anydoc-wasm`） | 文書 → Markdown変換 |
| `pdf-inspector` | PDF Inspector WASM（`@firecrawl/pdf-inspector-wasm`） | PDFの部分変換（画像のみのページを除く）と、抜けた行の補正 |
| `pdfjs` | PDF.js（`pdfjs-dist`） | PDFの変換結果と元の文字の照合 |
| `markdown-it` | markdown-it | Markdownプレビュー |
| `marp` | Marp Core（`@marp-team/marp-core`） | スライド表示 |
| `docx` | docx | Word出力 |
| `dom-to-pptx` | dom-to-pptx | PPTX出力（試験機能） |

## 正本

[`vendor/manifest.json`](../vendor/manifest.json)を、MarkdownUtilが現在同梱している
外部ライブラリとバージョンの正本とします。README.mdのライブラリ一覧表、
`LICENSES/THIRD_PARTY_NOTICES.md`のバージョン表記は、このファイルの内容と一致させてください。
`npm test`にこの一致を検証するテスト（`test/vendor-manifest.test.js`）があり、
1箇所だけ更新して他が古いままになる状態を検知できます。

## 更新時の原則

```text
upstream最新版確認
↓
release note / breaking change確認
↓
公式成果物取得
↓
vendor差し替え
↓
manifest更新
↓
ライセンス確認
↓
回帰テスト
↓
docs更新
```

配布物自体は静的ファイルのみで、利用者端末にNode.js等は不要です。`vendor/`配下の
更新作業自体にはNode.jsを使用します（`esbuild`での再バンドルを含む）。

## ライブラリ別の注意

### AnyDoc WASM

npm配布物の3ファイル（`anydoc_wasm.js` / `anydoc_wasm_bg.wasm` / `anydoc_wasm.d.ts`）を、
**同一リリースから同時に取得**してください。WASM本体だけ新しくしてJS glueやTypeScript
定義が旧バージョンのまま、といった部分更新は禁止です。npm配布物に含まれる
`package.json` / `LICENSE` / `README.md`（`UPSTREAM_README.md`として配置）もあわせて
取り込みます。

- 取得元: `https://registry.npmjs.org/@firecrawl/anydoc-wasm/-/anydoc-wasm-<version>.tgz`
- 配置先: `vendor/anydoc/`
- バージョン確認: `vendor/anydoc/package.json`の`version`

### PDF Inspector WASM

AnyDocと同じく、npm配布物の3ファイル（`pdf_inspector_wasm.js` / `pdf_inspector_wasm_bg.wasm` /
`pdf_inspector_wasm.d.ts`）を**同一リリースから同時に取得**し、`package.json` / `LICENSE` / `README.md`
（`UPSTREAM_README.md`として配置）もあわせて取り込みます。再バンドル・改変はしません。
`js/pdf-partial.js`が、画像のみのページを含むPDFの部分変換を選んだときと、変換結果に抜けがあって変換し直すときだけ、
動的importで読み込みます。

- 取得元: `https://registry.npmjs.org/@firecrawl/pdf-inspector-wasm/-/pdf-inspector-wasm-<version>.tgz`
- 配置先: `vendor/pdf-inspector/`
- バージョン確認: `vendor/pdf-inspector/package.json`の`version`

AnyDocを更新した場合は、AnyDocが内部で使うpdf-inspectorと出力・OCR要否の判定が一致するかを、
`test/converter-wasm.test.js`の部分変換のテスト（文字・画像混在の架空PDF）で確認してください。
現在の組み合わせ（AnyDoc 0.2.5・pdf-inspector-wasm 1.27.2）では、同じPDFに対する出力と判定が一致しています。

AnyDoc・pdf-inspectorを更新したら、`test/pdf-verify.test.js`も確認してください。「前提」の確認が失敗した場合は、繰り返す行や
数字だけの行を省く仕様が変わっています。分けて変換する処理（`js/pdf-partial.js`の`inspectPages()`）が要るかを見直します。

### PDF.js

npm配布物の`build/pdf.min.mjs`・`build/pdf.worker.min.mjs`と`cmaps/`一式を、**同一リリースから同時に取得**し、`package.json` /
`LICENSE`もあわせてそのまま配置します（版が違うと動作しません）。`js/pdf-verify.js`が、PDFを変換したときだけ動的importで
読み込みます。文字を読むだけなので、`wasm/`・`standard_fonts/`・`iccs/`・`web/`等は配置しません。

- 取得元: `https://registry.npmjs.org/pdfjs-dist/-/pdfjs-dist-<version>.tgz`
  （5.4.530のtarballのSHA-256: `1705c73bde40396960cc494db060f3b3d3106d08420dcd75340910acf954af13`）
- 配置先: `vendor/pdfjs/`（173ファイル、約2.7MB。うち`cmaps/`が約1.2MB）
- バージョン確認: `vendor/pdfjs/package.json`の`version`
- 圧縮時に消える第三者の著作権表示を`LICENSES/pdfjs-dist-dependencies/`に転記しています。更新時は、npm配布物の
  ソースマップと照合してください

追加した理由（v0.9.9、#71）：抜けに気づくには、変換エンジンとは別に、ページごとの元の文字を読む手段が必要です。同梱済みの
pdf-inspectorの`extractText()`は抜けの検出量はほぼ同じでしたが、ページの区切りが無く、抜けたページ番号を示せません。また、
変換と同じ文字の読み取りを使うため、対応表の無い日本語フォントの文字化けに気づけませんでした。版は、同じ用途で確認済みの
benriと揃えています（2026-12-27時点で、npmに登録された勧告は無し）。

### markdown-it

ブラウザ向けESMビルド（`dist/browser/markdown-it.esm.min.mjs`）を、npm配布物そのまま
`vendor/markdown-it/markdown-it.esm.min.mjs`として配置します。再バンドルは不要です。同じ配布物の
`markdown-it.esm.min.mjs.map`・`package.json`・`LICENSE`もあわせて更新し、整形・改変はしません。
Marp Coreのバンドルが内包するmarkdown-it（14系）とは別のファイルなので、勧告はそれぞれ確認してください。
`npm audit`に反映されていない勧告があるため、上流リポジトリの勧告（Security advisories）も確認します。

使っているのは、文書プレビューとWord出力（`html: false` / `linkify: true` / `breaks: false`）、コードの位置を調べる解析
（`html: false`）、スライドごとの背景指定の有無の判定（`js/slide-background.js`。`html: true`。描画には使わない）です。
勧告が該当するかは、この使い方と突き合わせて判断し、更新時はこのすべてで結果を比べます。

- 取得元: `https://registry.npmjs.org/markdown-it/-/markdown-it-<version>.tgz`
- 配置先: `vendor/markdown-it/`
- バージョン確認: `vendor/markdown-it/package.json`の`version`

### Marp Core

npmパッケージをそのまま配置するのではなく、**MarkdownUtil向けに再バンドルが必要**です。
`@marp-team/marp-core`を`esbuild`でブラウザ向けの単一ESMにまとめ、`vendor/marp/marp-core.bundle.mjs`として配置します。
ビルドに必要なものは[`tools/marp-bundle/`](../tools/marp-bundle/)にまとめてあります（開発専用。配布先・利用者端末での
`npm install`やビルドは不要です）。

| ファイル | 内容 |
| --- | --- |
| `tools/marp-bundle/package.json` | Marp Coreと`esbuild`の版。勧告に対応するため、内包依存の一部を`overrides`で固定する |
| `tools/marp-bundle/package-lock.json` | すべての依存の版・取得元・integrity |
| `tools/marp-bundle/build.mjs` | ビルド設定（`esm` / `bundle` / `minify` / `browser` / `es2019`）と記録の作成 |
| `vendor/marp/BUILD.json` | 生成物。バンドルのSHA-256・容量と、**実際に取り込まれた**パッケージの版（lockfileにはバンドルへ入らない依存も含まれる） |

再ビルドはNode.js 22・npm 10で確認しています（`tools/marp-bundle/`で実行）。

```bash
npm ci --ignore-scripts
```

```bash
npm run build
```

`npm run check`は、書き込まずに`vendor/marp/`の内容と一致するかだけを確かめます。同じlockfileからは同じSHA-256になります。

内包依存を更新するときは、`overrides`の版を変えて`npm install --package-lock-only --ignore-scripts`でlockfileを更新し、
`npm audit`で残る勧告を確認してからビルドします。`npm audit`に出ない勧告があるため、更新するパッケージと、原稿を直接解析する
パッケージ（`markdown-it`・`linkify-it`・`js-yaml`・`postcss`・`postcss-selector-parser`・`xss`等）は、上流リポジトリの
Security advisoriesも確認してください。勧告の有無だけでなく、MarkdownUtilの使い方で該当する処理に到達するかを
確認し、Marp Core・Marpitが宣言する範囲（同じメジャー）の版を選んでください。

再ビルド後は、次を確認してください。

- CDN依存やリモートアセット（Webフォントの`@import`、絵文字画像化のCDN等）が新たに混入していないこと（詳細は
  [`docs/slides.md`](slides.md)の「外部通信について」を参照）
- `BUILD.json`のパッケージとライセンス全文が、[`LICENSES/THIRD_PARTY_NOTICES.md`](../LICENSES/THIRD_PARTY_NOTICES.md)・
  `LICENSES/marp-core-dependencies/`と一致すること
- 更新前後で同じ原稿の描画結果を比べ、差が意図したものだけであること

- 配置先: `vendor/marp/`
- バージョン確認: `vendor/marp/marp-core.bundle.mjs`先頭のコメント、`vendor/marp/BUILD.json`、`vendor/manifest.json`

#### 残っている勧告・制約（2026-12-26〜27の確認）

勧告との照合は確認日時点の公開情報によるもので、安全性を保証するものではありません。次に更新するときに見直してください。

| 対象 | 内容 | 扱い |
| --- | --- | --- |
| `katex` 0.17.0 | GHSA-238p-pmpm-9mq7（低。修正版0.18.2）。別の不具合でプロトタイプが汚染されていることが前提で、原稿に`math: katex`と書いた場合だけ使われる | Marp Core 4.4.0の指定（`^0.17.0`）では修正版にできない。既定の`math: 'mathjax'`（`js/slide-preview.js`）を維持する |
| `xss` 1.0.15 | GHSA-f256-xhmq-qx5v（中。修正版1.0.16）。フォームの送信先を独自に許可した場合の問題で、Marpの許可リストでは到達しない | 次に内包依存を更新する機会に含める |
| Marpit 3.2.2 | コメントの処理に、細工された原稿で所要時間が大きく伸びる経路が残る（公開勧告は未確認。3.2.3も同じ処理） | バンドルを直接書き換えず、上流の修正を待つ |
| `mathjax-full` 3.2.2 | npmで非推奨（後継は`@mathjax/src`） | 上流のMarp Coreの移行を待つ |

- 閉域での利用やCSPは、原稿の解析そのものにかかる負荷を防ぎません。出所の分からない原稿で画面が止まった場合は、
  タブを閉じて開き直します。
- `overrides`を使わずに解決すると、確認日時点ではMarpitが3.2.3になり、`js-yaml`が5系へ変わります（YAML解析のメジャー変更）。
- KaTeX用のフォントは同梱せず、Marpが付ける外部CDNのフォント指定を`js/slide-preview.js`で取り除いています。表示への影響は
  [`docs/slides.md`](slides.md)の「数式」を参照してください。

### docx

npmパッケージをそのまま配置するのではなく、**ブラウザ向けに再バンドルが必要**です。
npmパッケージの`dist/index.mjs`をエントリポイントとして`esbuild`でブラウザ向けESM
単一ファイルへ再バンドル・minifyし、`vendor/docx/docx.esm.min.mjs`として配置します。

再ビルド後は、bundle内へ取り込まれる依存ライブラリのバージョン・ライセンスも
[`LICENSES/docx-dependencies/`](../LICENSES/docx-dependencies/)とあわせて確認してください。
`docx`の配布物は依存ライブラリを取り込み済みのため、`esbuild`のmetafileには`docx`自身しか
現れません。配布物内の`// node_modules/...`コメントと、バンドル内の識別文字列で確認します
（9.16.2は`fflate`・`nanoid`・`@oxc-project/runtime`。9.15.0以降、ZIP処理が`jszip`から`fflate`へ
変わり、9.7.1で取り込んでいた`jszip` / `hash.js` / `xml` / `xml-js`等は含まれません）。

- 配置先: `vendor/docx/`
- バージョン確認: `vendor/docx/package.json`の`version`

### dom-to-pptx

npm配布物のブラウザ向けバンドル（`dist/dom-to-pptx.bundle.js`、UMD形式・依存ライブラリ同梱済み）に、
**MarkdownUtil用の小さな修正**（後述）を当てたものを`vendor/dom-to-pptx/dom-to-pptx.bundle.js`として配置し
（再バンドル・minifyはしない）、`LICENSE`と、名前・バージョン・依存を残した`package.json`もあわせて置きます。
`js/pptx-export.js`がPPTX出力時に一時iframeの`<script>`として読み込むため、ESMへの変換は不要です。

- 取得元: `https://registry.npmjs.org/dom-to-pptx/-/dom-to-pptx-<version>.tgz`
  （`npm pack dom-to-pptx@<version>`。`npm install`は`puppeteer`等のNode.js向け依存を取得するため不要）
- 配置先: `vendor/dom-to-pptx/`
- バージョン確認: `vendor/dom-to-pptx/package.json`の`version`

#### 方式の判断

ブラウザが描画したMarpスライドの座標・スタイルを写し取る現在の方式を続け、試験機能として限定的に改善する方針です。

- 理由は、Marpのテーマ・CSSレイアウトを作り直さずに使え、文字・表・ノートを編集できる形で出力でき、閉域のブラウザだけで
  完結することです。PptxGenJSを直接使う方式はレイアウト・文字計測・テーマの再現を自前で持つ必要があり、Marp公式の
  編集可能なPPTX出力（`--pptx-editable`）はLibreOfficeとCLIを前提とするため、採用していません（2026-12-01時点の評価）。
- PowerPointで修復を求められる・開けない、多くのスライドで文字が大きく崩れる、ノートや表が使えない、のいずれかが見つかった
  場合は、方式を見直します。軽微なずれは個別に対処します。v0.8.1では、IIS環境での実際の資料の出力で実用上の問題が無いことを
  確認しています（[#41](https://github.com/YanTKYS/markdownutil/issues/41)）。
- 比較の詳細は[`docs/archive/pptx-technical-evaluation-v0.8.1.md`](archive/pptx-technical-evaluation-v0.8.1.md)にあります。

#### MarkdownUtilの修正（v0.8.1、Issue #41ほか）

修正は[`tools/patch-dom-to-pptx.mjs`](../tools/patch-dom-to-pptx.mjs)にまとめてあり、npm配布物から
次の手順で再現できます（元の配布物のSHA-256が想定と異なる場合・置換対象が見つからない場合は中止します）。

```bash
npm pack dom-to-pptx@2.1.2
```

```bash
tar xzf dom-to-pptx-2.1.2.tgz
```

```bash
node tools/patch-dom-to-pptx.mjs package/dist/dom-to-pptx.bundle.js vendor/dom-to-pptx/dom-to-pptx.bundle.js
```

| 修正 | 理由 |
| --- | --- |
| ブラウザ上で1行に収まっているテキストの図形に、余裕幅（文字の大きさ1字分と幅の6%の大きい方）を足す。余裕幅は、配置の向き（左揃えは右へ、右揃えは左へ、中央揃えは左右へ）に、スライドの余白の内側・枠や背景のある箱の内容領域・同じ行に並ぶブロック要素の手前までの範囲で足す | dom-to-pptxは図形の幅を「ブラウザで計測した文字列の幅」とほぼ同じにするため、PowerPointでわずかでも文字幅が大きいと、元は1行のテキスト（ヘッダー・フッター・ページ番号・幅がぎりぎりの本文等）が折り返していた |
| 箇条書きの左内部余白から、記号用の段落インデント（20pt×縮尺）を差し引く | CSSのpadding-left（記号を置く領域を含む）を内部余白にしたうえで、さらに記号の幅だけ段落インデントを取っており、本文が記号の幅だけ右へずれ、有効な文字幅も同じだけ狭くなっていた |
| （v0.9.1、#53）出力の最後に、`ppt/media/`内でバイト列が完全に一致する画像パーツ（拡張子も同じもの）を1つにまとめ、すべてのRelationshipの参照先を残したパーツへ付け替える。参照が残っていない重複パーツだけを削除する。画像の再圧縮はしない | dom-to-pptxは背景画像をスライドごとにcanvasで描き直し、別々のパーツとして格納するため、共通背景のある20枚の資料で同じPNGが20個格納されていた |
| （v0.9.1、#53）`options.mdutilMaster`が渡された場合、PptxGenJSの`defineSlideMaster()`で背景画像付きのレイアウトを作り、`data-mdutil-master`の付いたスライドをそのレイアウトで作る | 共通背景をスライドマスター（レイアウト）側に1つだけ置き、PowerPointの「スライドマスター」で一箇所から変更でき、通常のスライド編集で背景を誤って選択・移動しないようにするため |

元から複数行のテキスト・明示的な改行・表・背景や枠線のある図形・回転した図形・折り返し無効の要素は変更しません。
修正箇所には`[MarkdownUtil patch #41]`・`[MarkdownUtil patch #53]`の目印があり、`test/pptx-export.test.js`が修正の当て忘れと、
バンドルに出力された補助関数そのものの動作（透明色の判定・余裕幅を足す範囲）を検証します。
補助関数は`String.raw`のテンプレートで出力するため、正規表現のエスケープ（`\(`等）はそのまま保たれます。
dom-to-pptxを更新する場合は、新しい版で同じ修正が必要か確認し、必要なら`tools/patch-dom-to-pptx.mjs`の
想定SHA-256・置換対象を更新してから当て直してください。

更新時は、バンドルに含まれる依存ライブラリ（`pptxgenjs`・`jszip`・`html2canvas`等）を
[`LICENSES/THIRD_PARTY_NOTICES.md`](../LICENSES/THIRD_PARTY_NOTICES.md)の一覧と照合してください。
バンドルはminifyされていないため、著作権表示・バージョン表記を直接確認できます。あわせて、
同じnpm配布物の`dist/dom-to-pptx.mjs`を`esbuild`のmetafile付きでバンドルすると、import元の
パッケージを列挙できます（UMDバンドルには、これに加えてrollupが挿入した`Buffer`・`process`の互換コードが入ります）。

更新後は、`docs/TESTING.md`の「PPTX出力」の項目（3テーマ・4:3、外部通信0件、テキスト・表が
編集できる要素として出力されること）を確認してください。`autoEmbedFonts`（フォント自動埋め込み）・
`fetch`によるフォント取得を行わない呼び出し方（`js/pptx-export.js`）は維持します。

## テストの実行

`vendor/`を更新したら、バージョン整合性テストを含むユニットテストを実行してください。

```bash
npm test
```

`test/vendor-manifest.test.js`が、`vendor/manifest.json`と各vendor配下・README.md・
`LICENSES/THIRD_PARTY_NOTICES.md`の不一致を検出します。実ブラウザでの確認項目は
[`docs/TESTING.md`](TESTING.md)を参照してください。
