# サードパーティライブラリ一覧

MarkdownUtilが同梱している外部ライブラリの一覧です。いずれもリポジトリ内 `vendor/` 配下に
実体を配置しており、CDNや実行時のダウンロードには依存していません。

## 本ファイルの対象範囲

本ファイルと`LICENSES/`配下は、MarkdownUtilが同梱する第三者ライブラリの通知です。
MarkdownUtil自身のコード・文書には、ルートの[`LICENSE`](../LICENSE)（MIT License、
Copyright (c) 2026 YanTKYS）が適用されます。ただし`vendor/`配下の第三者ライブラリには適用されず、
各ライブラリの元のライセンスが引き続き適用されます。

## @firecrawl/anydoc-wasm

| 項目 | 内容 |
| --- | --- |
| ライブラリ名 | `@firecrawl/anydoc-wasm`（[anydoc](https://github.com/firecrawl/anydoc) のWebAssembly版） |
| バージョン | 0.2.5 |
| ライセンス | MIT License（Copyright (c) 2026 Sideguide Technologies Inc.） |
| 入手元 | npm レジストリ: https://www.npmjs.com/package/@firecrawl/anydoc-wasm （ソース: https://github.com/firecrawl/anydoc） |
| 利用目的 | Word / Excel / PowerPoint / PDF / CSV / RTF / OpenDocument / EPUB 等の文書をブラウザ内でMarkdownへ変換するため |
| 配置場所 | `vendor/anydoc/`（`anydoc_wasm.js` / `anydoc_wasm_bg.wasm` / `anydoc_wasm.d.ts`） |
| ライセンス全文 | `vendor/anydoc/LICENSE`、`LICENSES/anydoc-wasm-LICENSE.txt` |

## @firecrawl/pdf-inspector-wasm

| 項目 | 内容 |
| --- | --- |
| ライブラリ名 | `@firecrawl/pdf-inspector-wasm`（[pdf-inspector](https://github.com/firecrawl/pdf-inspector) のWebAssembly版。AnyDocが内部で使うPDF抽出エンジン） |
| バージョン | 1.27.2 |
| ライセンス | MIT License（Copyright (c) 2026 Firecrawl）。WASM本体に埋め込まれたAdobe CMapsはBSD-3-Clause（Copyright 1990-2009 Adobe Systems Incorporated）で、通知はLICENSEファイル内の「Third-party notices」に含まれる |
| 入手元 | npm レジストリ: https://www.npmjs.com/package/@firecrawl/pdf-inspector-wasm （ソース: https://github.com/firecrawl/pdf-inspector） |
| 利用目的 | 画像のみのページを含むPDFを、利用者が了承した場合に、文字として読めるページだけMarkdownへ変換するため（`processPdf(bytes, { pages })`）と、変換結果で抜けた行を補うため。必要なときだけ読み込む |
| 配置場所 | `vendor/pdf-inspector/`（`pdf_inspector_wasm.js` / `pdf_inspector_wasm_bg.wasm` / `pdf_inspector_wasm.d.ts`、npm配布物のまま） |
| ライセンス全文 | `vendor/pdf-inspector/LICENSE`、`LICENSES/pdf-inspector-wasm-LICENSE.txt`（Adobe CMapsの通知を含む） |

## pdfjs-dist

| 項目 | 内容 |
| --- | --- |
| ライブラリ名 | `pdfjs-dist`（[PDF.js](https://github.com/mozilla/pdf.js)） |
| バージョン | 5.4.530 |
| ライセンス | Apache License 2.0（Mozilla Foundation）。`cmaps/`はBSD-3-Clause相当（Copyright 1990-2009 Adobe Systems Incorporated） |
| 入手元 | npm レジストリ: https://www.npmjs.com/package/pdfjs-dist （ソース: https://github.com/mozilla/pdf.js/tree/v5.4.530） |
| 利用目的 | PDFの元の文字を読み、変換結果に抜けが無いかを照合するため（描画には使わない）。PDFを変換したときだけ読み込む |
| 配置場所 | `vendor/pdfjs/`（`pdf.min.mjs` / `pdf.worker.min.mjs` / `cmaps/`、npm配布物のまま） |
| ライセンス全文 | `vendor/pdfjs/LICENSE`、`LICENSES/pdfjs-dist-LICENSE.txt`、`vendor/pdfjs/cmaps/LICENSE` |

配布物に取り込まれている、著作権表示が別にあるコードは次のとおり（表示はソースマップから転記したもの）。

| 内容 | ライセンス | 表示・全文 |
| --- | --- | --- |
| XPDFの移植（CCITT・Flate）、popplerのIDCTの移植、MurmurHash3（Opera Software） | Apache-2.0 等 | `LICENSES/pdfjs-dist-dependencies/embedded-NOTICE.txt` |
| qcmsの呼び出し部分（本体のWASMは同梱していない） | BSD-2-Clause | `LICENSES/pdfjs-dist-dependencies/qcms-LICENSE.txt` |
| ファイル名を読み取る関数（[`content_disposition.js`](https://github.com/mozilla/pdf.js/blob/v5.4.530/src/display/content_disposition.js)）。[`open-in-browser`](https://github.com/Rob--W/open-in-browser/blob/7e2e35a38b8b4e981b11da7b2f01df0149049e92/extension/content-disposition.js)の関数が元 | Apache-2.0の表示。元のコードはMPL-2.0 | `LICENSES/pdfjs-dist-dependencies/open-in-browser-LICENSE.txt`、`LICENSES/pdfjs-dist-dependencies/MPL-2.0-LICENSE.txt` |

## markdown-it

| 項目 | 内容 |
| --- | --- |
| ライブラリ名 | `markdown-it` |
| バージョン | 15.2.2 |
| ライセンス | MIT License（Copyright (c) 2014 Vitaly Puzrin, Alex Kocharin） |
| 入手元 | npm レジストリ: https://www.npmjs.com/package/markdown-it （ソース: https://github.com/markdown-it/markdown-it） |
| 利用目的 | Markdownをプレビュー表示用のHTMLへ変換するため（`html: false` の安全な既定設定で使用） |
| 配置場所 | `vendor/markdown-it/`（ブラウザ向けビルド済みESM: `markdown-it.esm.min.mjs`） |
| ライセンス全文 | `vendor/markdown-it/LICENSE`、`LICENSES/markdown-it-LICENSE.txt` |

このファイルには、以下のライブラリが取り込まれている（2026-12-26に配布物のソースマップと各パッケージの内容を照合。15.2.2でも取り込まれるソースの一覧と依存の版は同じ）。
ライセンス全文は、Marp Coreのバンドルが内包する同名のライブラリと同じ内容のため、同じファイルを参照する。

| ライブラリ名 | 版 | ライセンス | ライセンス全文 |
| --- | --- | --- | --- |
| `linkify-it` | 6.1.2 | MIT | `LICENSES/marp-core-dependencies/linkify-it-LICENSE.txt` |
| `entities` | 8.1.0 | BSD-2-Clause | `LICENSES/marp-core-dependencies/entities-LICENSE.txt` |
| `mdurl` | 2.1.0 | MIT | `LICENSES/marp-core-dependencies/mdurl-LICENSE.txt` |
| `uc.micro` | 3.0.0 | MIT | `LICENSES/marp-core-dependencies/uc.micro-LICENSE.txt` |
| `punycode.js` | 2.3.1 | MIT | `LICENSES/marp-core-dependencies/punycode.js-LICENSE.txt` |

## @marp-team/marp-core

| 項目 | 内容 |
| --- | --- |
| ライブラリ名 | `@marp-team/marp-core` |
| バージョン | 4.4.0 |
| ライセンス | MIT License（Copyright (c) 2018 Marp team） |
| 入手元 | npm レジストリ: https://www.npmjs.com/package/@marp-team/marp-core （ソース: https://github.com/marp-team/marp-core） |
| 利用目的 | Marp Markdownをスライド（HTML/CSS/SVG）へレンダリングするため（スライドプレビュー・HTML出力・印刷の元データ生成） |
| 配置場所 | `vendor/marp/`（自前ビルドしたブラウザ向けESMバンドル: `marp-core.bundle.mjs`） |
| ライセンス全文 | `vendor/marp/LICENSE`、`LICENSES/marp-core-LICENSE.txt` |
| 備考 | [`slide`（iSlide）](https://github.com/YanTKYS/slide)リポジトリで検証済みの初期化オプション（`emoji: { shortcode: true, unicode: false }`、`math: 'mathjax'`）を踏襲し、絵文字画像化（twemoji CDN）を避けている。バンドル自体はMarkdownUtil向けに`esbuild`でESM形式として再ビルドしたもので、iSlideのビルド済みファイルをそのまま転用してはいない。 |

`@marp-team/marp-core`は内部で以下のライブラリをバンドルしている。いずれも`vendor/marp/marp-core.bundle.mjs`に
含まれており、個別のファイルとしては配置していないが、ライセンス全文を`LICENSES/marp-core-dependencies/`に
同梱している。

「直接の依存」は`@marp-team/marp-core`・`@marp-team/marpit`が直接読み込むライブラリ、
「推移的な依存」はそれらがさらに読み込むライブラリである。一覧は、ビルド時に`esbuild`のmetafileから
列挙した`vendor/marp/BUILD.json`（実際に取り込まれたパッケージの版・取得元・integrityと、バンドルのSHA-256）と
一致する。ライセンス全文は、2026-12-26に各パッケージの配布物と照合した。

### 直接の依存

| ライブラリ名 | ライセンス | ライセンス全文 |
| --- | --- | --- |
| `@marp-team/marpit` | MIT | `LICENSES/marp-core-dependencies/marpit-LICENSE.txt` |
| `@marp-team/marpit-svg-polyfill` | MIT | `LICENSES/marp-core-dependencies/marpit-svg-polyfill-LICENSE.txt` |
| `highlight.js` | BSD-3-Clause | `LICENSES/marp-core-dependencies/highlight.js-LICENSE.txt` |
| `katex` | MIT | `LICENSES/marp-core-dependencies/katex-LICENSE.txt` |
| `mathjax-full` | Apache-2.0 | `LICENSES/marp-core-dependencies/mathjax-full-LICENSE.txt` |
| `postcss-selector-parser` | MIT | `LICENSES/marp-core-dependencies/postcss-selector-parser-LICENSE.txt` |
| `xss` | MIT | `LICENSES/marp-core-dependencies/xss-LICENSE.txt` |

### 推移的な依存

| ライブラリ名 | ライセンス | ライセンス全文 |
| --- | --- | --- |
| `postcss` | MIT | `LICENSES/marp-core-dependencies/postcss-LICENSE.txt` |
| `nanoid`（postcssが使用。3.x） | MIT | `LICENSES/marp-core-dependencies/nanoid-LICENSE.txt` |
| `picocolors` | ISC | `LICENSES/marp-core-dependencies/picocolors-LICENSE.txt` |
| `source-map-js` | BSD-3-Clause | `LICENSES/marp-core-dependencies/source-map-js-LICENSE.txt` |
| `@csstools/postcss-is-pseudo-class` | MIT-0 | `LICENSES/marp-core-dependencies/csstools-postcss-is-pseudo-class-LICENSE.txt` |
| `@csstools/selector-resolve-nested` | MIT-0 | `LICENSES/marp-core-dependencies/csstools-selector-resolve-nested-LICENSE.txt` |
| `@csstools/selector-specificity` | MIT-0 | `LICENSES/marp-core-dependencies/csstools-selector-specificity-LICENSE.txt` |
| `postcss-nesting` | MIT-0 | `LICENSES/marp-core-dependencies/postcss-nesting-LICENSE.txt` |
| `cssesc`（`postcss-selector-parser`が内蔵する改変版のコードを含む） | MIT | `LICENSES/marp-core-dependencies/cssesc-LICENSE.txt` |
| `cssfilter`（`xss`が使用） | MIT | `LICENSES/marp-core-dependencies/cssfilter-LICENSE.txt` |
| `markdown-it`（marpitが使用。14.x。上記の`vendor/markdown-it/`とは別のバンドル内コピー） | MIT | `LICENSES/marp-core-dependencies/markdown-it-LICENSE.txt` |
| `markdown-it-front-matter` | MIT | `LICENSES/marp-core-dependencies/markdown-it-front-matter-LICENSE.txt` |
| `linkify-it` | MIT | `LICENSES/marp-core-dependencies/linkify-it-LICENSE.txt` |
| `mdurl` | MIT | `LICENSES/marp-core-dependencies/mdurl-LICENSE.txt` |
| `uc.micro` | MIT | `LICENSES/marp-core-dependencies/uc.micro-LICENSE.txt` |
| `punycode.js` | MIT | `LICENSES/marp-core-dependencies/punycode.js-LICENSE.txt` |
| `entities` | BSD-2-Clause | `LICENSES/marp-core-dependencies/entities-LICENSE.txt` |
| `js-yaml` | MIT | `LICENSES/marp-core-dependencies/js-yaml-LICENSE.txt` |
| `lodash.kebabcase` | MIT | `LICENSES/marp-core-dependencies/lodash.kebabcase-LICENSE.txt` |
| `mhchemparser`（`mathjax-full`が使用） | Apache-2.0 | `LICENSES/marp-core-dependencies/mhchemparser-LICENSE.txt` |
| `util-deprecate` | MIT | `LICENSES/marp-core-dependencies/util-deprecate-LICENSE.txt` |

### バンドルのCSSに含まれるスタイル

`@marp-team/marp-core`のdefaultテーマ（`themes/default.scss`）は、`github-markdown-css` 5.9.0の
CSSをコンパイルして取り込んでいる。`esbuild`のmetafileには現れないが、`vendor/marp/marp-core.bundle.mjs`
内のdefaultテーマのCSSに含まれる（gaia / uncoverテーマには含まれない）。

| ライブラリ名 | ライセンス | ライセンス全文 |
| --- | --- | --- |
| `github-markdown-css`（defaultテーマのCSS） | MIT（Copyright (c) Sindre Sorhus） | `LICENSES/marp-core-dependencies/github-markdown-css-LICENSE.txt` |

「HTML出力」「印刷」で生成するスライドHTMLは、このCSSを埋め込むため、`<style>`の先頭に
Marp Core・Marpitと、`highlight.js`（コードのシンタックスハイライトのCSS。全テーマ）、
`github-markdown-css`（defaultテーマのみ）のライセンス全文をコメントとして残している
（`js/slide-licenses.js`。利用者の本文・画像は対象外）。

## docx

| 項目 | 内容 |
| --- | --- |
| ライブラリ名 | `docx` |
| バージョン | 9.16.2 |
| ライセンス | MIT License（Copyright (c) 2016 Dolan） |
| 入手元 | npm レジストリ: https://www.npmjs.com/package/docx （ソース: https://github.com/dolanmiu/docx、ドキュメント: https://docx.js.org） |
| 利用目的 | 現在のMarkdownをMicrosoft Word形式（.docx）としてブラウザ内で生成するため |
| 配置場所 | `vendor/docx/`（npmパッケージの`dist/index.mjs`を`esbuild`でブラウザ向けESM単一ファイルへ再バンドル・minifyした`docx.esm.min.mjs`） |
| ライセンス全文 | `vendor/docx/LICENSE`、`LICENSES/docx-dependencies/`（同梱している依存ライブラリ分） |

`docx@9.16.2`の配布物（`dist/index.mjs`）は、以下のライブラリを取り込み済みで、
`vendor/docx/docx.esm.min.mjs`に含まれている。個別のファイルとしては配置していないが、
ライセンス全文を`LICENSES/docx-dependencies/`に同梱している。

| ライブラリ名 | ライセンス | 用途・備考 | ライセンス全文 |
| --- | --- | --- | --- |
| `fflate` | MIT | .docx（ZIP）の生成・読み込み。9.15.0で`jszip`から置き換わった | `LICENSES/docx-dependencies/fflate-LICENSE.txt` |
| `nanoid` | MIT | 一意IDの生成（`non-secure` / `url-alphabet`のみ） | `LICENSES/docx-dependencies/nanoid-LICENSE.txt` |
| `@oxc-project/runtime` | MIT | トランスパイル用のヘルパー関数（docxのビルド時にdistへ取り込み済み） | `LICENSES/docx-dependencies/oxc-project-runtime-LICENSE.txt` |

2026-11-30に、`docx@9.16.2`のnpm配布物を`esbuild`でバンドルし直し、配布物（`dist/index.mjs`）内の
取り込み元の記録（`// node_modules/...`コメント）と、実体の`vendor/docx/docx.esm.min.mjs`内の
識別文字列（`fflate`のエラーメッセージ、`nanoid`の文字集合）で照合して作成した。
9.7.1で記載していた`jszip` / `hash.js` / `xml` / `xml-js`とその推移依存（`pako`・`sax`等）は、
9.16.2のバンドルには含まれないため、通知から外した（同梱していないライブラリの通知は不要）。

## dom-to-pptx

| 項目 | 内容 |
| --- | --- |
| ライブラリ名 | `dom-to-pptx` |
| バージョン | 2.1.2 |
| ライセンス | MIT License（Copyright (c) 2025 Atharva Dharmendra Jagtap and dom-to-pptx contributors） |
| 入手元 | npm レジストリ: https://www.npmjs.com/package/dom-to-pptx （ソース: https://github.com/atharva9167j/dom-to-pptx） |
| 利用目的 | レンダリング済みのMarpスライドを、PowerPointで編集できる.pptxへ変換するため（PPTX出力。試験機能） |
| 配置場所 | `vendor/dom-to-pptx/`（npm配布物の`dist/dom-to-pptx.bundle.js`（SHA-256: `df8fca27232864a4ad01d7ad8a5be1e867ab26b9562a3e5e66c8429b644256d4`）に、MarkdownUtilの修正（`tools/patch-dom-to-pptx.mjs`。テキストの余裕幅・箇条書きの余白・同一画像パーツの共有・共通背景のレイアウト、詳細は`docs/dependencies.md`）を当てたもの。修正部分には`[MarkdownUtil patch #41]`・`[MarkdownUtil patch #53]`の目印がある） |
| ライセンス全文 | `vendor/dom-to-pptx/LICENSE`、`LICENSES/dom-to-pptx-LICENSE.txt`、`LICENSES/dom-to-pptx-dependencies/`（バンドルに含まれる依存ライブラリ分） |

`dom-to-pptx.bundle.js`は、dom-to-pptx自身のビルド（rollup）で以下のライブラリを取り込んだ単一ファイルである。
個別のファイルとしては配置していないが、ライセンス全文を`LICENSES/dom-to-pptx-dependencies/`に同梱している。
2026-11-30に、バンドル内の著作権表示・バージョン表記と、同じnpm配布物の`dist/dom-to-pptx.mjs`の
import文・依存関係（`esbuild`のmetafileで列挙）を照合して作成した。バージョンはバンドル内の表記を優先し、
表記がないものは`dom-to-pptx@2.1.2`の依存指定（`^`付き）から解決される版である。

| ライブラリ名 | バンドル内で確認した版 | ライセンス | 用途・備考 | ライセンス全文 |
| --- | --- | --- | --- | --- |
| `pptxgenjs` | 4.0.1 | MIT（OfficeGen由来部分を含む） | PPTXの生成 | `LICENSES/dom-to-pptx-dependencies/pptxgenjs-LICENSE.txt` |
| `jszip`（配布ビルド`jszip.min.js`） | 3.10.1 | MIT（MIT / GPL-3.0のデュアルライセンスのうちMITを採用） | PPTX（ZIP）の生成・読み込み | `LICENSES/dom-to-pptx-dependencies/jszip-LICENSE.txt` |
| `pako` | 2.x（dom-to-pptxが直接使用）、1.x（`jszip.min.js`に内包） | MIT AND Zlib | 圧縮・展開 | `LICENSES/dom-to-pptx-dependencies/pako-LICENSE.txt`（両版とも同じ全文） |
| `lie` / `immediate` / `setimmediate` | `jszip.min.js`に内包 | MIT | Promise・非同期実行の互換処理 | `LICENSES/dom-to-pptx-dependencies/lie-LICENSE.txt`、`LICENSES/dom-to-pptx-dependencies/immediate-LICENSE.txt`、`LICENSES/dom-to-pptx-dependencies/setimmediate-LICENSE.txt` |
| `html2canvas` | 1.4.1 | MIT | 疑似要素等の部分的な画像化 | `LICENSES/dom-to-pptx-dependencies/html2canvas-LICENSE.txt` |
| `css-line-break` / `text-segmentation` / `utrie` / `base64-arraybuffer` | 2.1.0 / 1.0.3 / 1.0.2 / 1.0.2（`html2canvas`に内包） | MIT | 改行位置・文字分割の判定 | `LICENSES/dom-to-pptx-dependencies/`配下の同名`-LICENSE.txt` |
| `tslib` | `html2canvas`・`pptxgenjs`のビルドに内包されたヘルパー | 0BSD | TypeScriptのヘルパー関数 | `LICENSES/dom-to-pptx-dependencies/tslib-LICENSE.txt` |
| `opentype.js` | 2.x | MIT | フォント解析（フォント埋め込み用。MarkdownUtilでは無効化） | `LICENSES/dom-to-pptx-dependencies/opentype.js-LICENSE.txt` |
| `fonteditor-core` | 2.x | MIT | フォント変換（同上） | `LICENSES/dom-to-pptx-dependencies/fonteditor-core-LICENSE.txt` |
| `@xmldom/xmldom` | 0.8.x（`fonteditor-core`が使用） | MIT | XML解析 | `LICENSES/dom-to-pptx-dependencies/xmldom-LICENSE.txt` |
| WOFF2（Google `woff2`・`brotli`をWebAssemblyへビルドしたもの。`fonteditor-core`が使用） | — | MIT | WOFF2フォントの変換（同上。base64のdata URIとして内包し、外部取得はしない） | `LICENSES/dom-to-pptx-dependencies/woff2-LICENSE.txt`、`LICENSES/dom-to-pptx-dependencies/brotli-LICENSE.txt` |
| `rollup-plugin-polyfill-node` | 0.10.x（ビルド時にNode.js互換のコードを挿入） | MIT | `Buffer`・`process`のブラウザ向け互換コード | `LICENSES/dom-to-pptx-dependencies/rollup-plugin-polyfill-node-LICENSE.txt` |
| `buffer`（feross）・`base64-js`・`ieee754` | 上記の互換コードに含まれる | MIT / MIT / BSD-3-Clause | `Buffer`の互換実装 | `LICENSES/dom-to-pptx-dependencies/buffer-LICENSE.txt`、`LICENSES/dom-to-pptx-dependencies/base64-js-LICENSE.txt`、`LICENSES/dom-to-pptx-dependencies/ieee754-LICENSE.txt` |
| `process`（node-process） | 上記の互換コードに含まれる | MIT | `process`の互換実装 | `LICENSES/dom-to-pptx-dependencies/process-LICENSE.txt` |

`dom-to-pptx`の`package.json`が依存に含める`puppeteer`・`@puppeteer/browsers`は、Node.js向けのCLI用で
ブラウザ向けバンドルには含まれないため、通知の対象外とした。`pptxgenjs`の依存`image-size`・`https`も
Node.js向けで、ブラウザ向けバンドルでは使用されない。

MarkdownUtilでは、フォントの自動検出・埋め込み（`autoEmbedFonts`）を無効にして呼び出すため、
`opentype.js`・`fonteditor-core`・WOFF2のコードは同梱されているが実行されず、フォントファイルの取得・
PPTXへのフォント埋め込みは行わない。

## slide / iSlide との関係

MarkdownUtilのスライドプレビュー機能は、[`slide`リポジトリ](https://github.com/YanTKYS/slide)の
`iSlide`（MIT License）で検証済みだったMarp Core利用方式（初期化オプション、iframe +
`postMessage`によるプレビュー分離、リモートWebフォント`@import`の除去、HTML出力・印刷・
プレゼン表示の組み立て方）を参考に、MarkdownUtil向けへ再構成して実装した。iSlideのHTML/CSSや
エディタ・ファイル入出力・localStorage自動保存・splitter等はそのまま移植しておらず、
MarkdownUtil自身のUI・データフロー（AnyDoc変換・編集・保存等）に合わせて
`js/slide-preview.js`として書き直している。

## それ以外の依存

上記以外の外部ライブラリは使用していません。ファイル保存・クリップボードコピー等は
ブラウザ標準API（`Blob` / `URL.createObjectURL` / `Clipboard API` など）のみで実装しています。

## 追加時の方針

新たに外部ライブラリを追加する場合は、標準Web APIで代替できないかをまず検討し、
必要と判断した場合のみ `vendor/` へ実体を配置し、本ファイルへライブラリ名・バージョン・
ライセンス・入手元・利用目的を追記してください。
