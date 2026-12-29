# markdown-itの追加のセキュリティ更新（v0.9.7、Issue #67）

> **過去の記録（v0.9.7・2026-12-27時点）です。** 現在の版・更新手順・残る制約は[`docs/dependencies.md`](../dependencies.md)を参照してください。
> 本文は当時のままで、移動に伴うリンクだけを直しています。リンク先のファイルは現在の内容なので、当時の内容は[v0.9.7のコミット](https://github.com/YanTKYS/markdownutil/tree/de28df9744ce18b88bb33569f4390dd522227113)で確認してください。

[v0.9.6の記録](marp-bundle-review-v0.9.6.md)より後に公開された、markdown-itの勧告への対応の記録です
（確認日: 2026-12-27）。勧告との照合は確認日時点の公開情報によるもので、安全性を保証するものではありません。

## 結論

[GHSA-jjvp-r8pp-c49x](https://github.com/markdown-it/markdown-it/security/advisories/GHSA-jjvp-r8pp-c49x)
（高。V8でリンク・画像のラベルを解析すると、入力の長さの2乗に比例して時間がかかる）に対応し、単体とMarp内包の
`markdown-it`を更新した。対象の版は15.2.1と14.4.0で、v0.9.6に同梱していた2つはどちらも該当する。

| | v0.9.6 | v0.9.7 |
| --- | --- | --- |
| 単体`markdown-it`（`vendor/markdown-it/`） | 15.2.1 | **15.2.2** |
| `markdown-it.esm.min.mjs`のSHA-256 | `45ddda4ba70c7fc97745bad22464c61a2426f8f7b91032f43726a00fafcc18eb` | `b3f1c42a8d418fd92e2007021f87e6e38b40a235eb377636f93d30627ce5723e` |
| 容量 | 129,773バイト | 129,833バイト |
| Marpが内包する`markdown-it` | 14.4.0 | **14.4.1** |
| `marp-core.bundle.mjs`のSHA-256 | `0bec089d73af2b162984514626e0b8ad242a857fca2d8dc2d0551c425c56cce1` | `20fb8c22d4b2b7d72edb249cb28c850543a539a4d32619516edbf8d1a7e01bde` |
| 容量（gzip -9） | 3,825,339バイト（1,194,879） | 3,825,349バイト（1,194,902） |

- 上流の変更は、ラベル解析のキャッシュを`{}`から`Map`へ替える2ファイルだけ。ライセンス全文、内包する依存の版は変わらない
- 単体版はnpm公式配布物そのまま（改変・再バンドルなし）。integrity:
  `sha512-pGN/uzpFJntXypDJ9SCeQaeDqppePXLyoXEjLWG1d0M5HEkMWCXyAG41SDoWZN80alIzb7HnbURo4ixRWiV32A==`
- Marp Core 4.4.0・Marpit 3.2.2・esbuild 0.28.2と、他の内包依存は変えていない。lockfileの変更は`markdown-it`の1件だけで、
  別のディレクトリで`npm ci`からやり直しても同じSHA-256になる

## 到達と処理時間

上流が15.2.2で追加した回帰テストの入力（`:![[^a][^a]`の繰り返し）を、Node.js 22で測った（ミリ秒。参考値）。

| 繰り返し（文字数） | 経路 | v0.9.6 | v0.9.7 |
| --- | --- | --- | --- |
| 10,000（11万） | 文書プレビュー / Word出力 / 背景の解析 / スライド | 253 / 277 / 259 / 234 | 74 / 92 / 39 / 169 |
| 40,000（44万） | 同上 | 3,763 / 3,556 / 3,419 / 284 | 145 / 164 / 142 / 286 |
| 80,000（88万） | 同上 | 14,821 / 15,862 / 14,911 / 525 | 340 / 434 / 329 / 569 |

- **単体版を使う文書プレビュー・Word出力・背景画像の解析は、この問題に到達していた**（入れ子の上限は100）。
- Marpのスライド描画は、入れ子の上限が20のため、この入力では遅くならない。14.4.0でも上限を100にすると同じように
  遅くなることは確認した。上限20ならどの入力でも影響が無いとまでは確かめていないため、内包版も更新した。
- Chromiumで編集欄へ同じ入力を入れてから文書プレビューに反映されるまで（入力の間引きを含む）は、40,000回で
  約1.8秒→約0.3秒。

## 他の内包依存

`npm audit`と上流の勧告を確認し、今回の範囲（markdown-it）の外は変えていない。

- `npm audit`に出るのは`katex` 0.17.0（GHSA-238p-pmpm-9mq7、低）だけで、判断はv0.9.4の記録のとおり。
- `xss` 1.0.15のGHSA-f256-xhmq-qx5vは、v0.9.6の記録のとおり到達しない。次に内包依存を更新する機会に含める。
- markdown-itのGHSA-j5w4-mvg7-mr9mは15.1.0 / 14.3.4で修正済みで、現行の版は対象外。
- npmには`@marp-team/marpit` 3.2.3、`postcss` 8.5.35、`postcss-selector-parser` 7.2.1などの新しい版がある。
  変更履歴には不具合の修正（`postcss` 8.5.34の解析の遅さの修正を含む）があるが、今回は更新していない。

## 比較結果（v0.9.6とv0.9.7）

- Node.js: 同梱文書・サンプル・角括弧や画像を多用する特殊な入力35件（LF / CRLF）と、記号を無作為に並べた入力6,000件で、
  文書プレビューのHTML、トークン、生HTMLを有効にした解析、背景の解析、Marpの描画（HTML・CSS・ノート）がすべて一致。
  Word出力のXMLは、うち220件で一致。`new Marp().markdown.constructor`の設定・規則の数・トークンも同じ
- Chromium（通常のHTTP、IPアドレスでアクセスし`isSecureContext`は偽）で同じ操作: 文書サンプル・スライドサンプル・
  表/数式/コード/ノート/背景を含む原稿・PPTX用のfixture 2件・`math: katex`の原稿で、画面は画素単位で一致し、HTML出力と
  PDFの枚数が一致。Word・PPTXは部品の一覧と内容が一致し（日時と、dom-to-pptxが毎回付ける乱数のIDを除く）、参照切れ0件。
  背景の設定・配置変更・解除、発表者ビューとノートも同じ結果。外部通信0件、コンソールエラー0件。CSPは変更していない
- 未確認: 庁内IIS、Windows、Microsoft Word・PowerPoint実機、Edge・Firefox、低速な端末

## `slide` / `benri`への移植

バンドルの生成条件は次のとおり（[`tools/marp-bundle/`](../../tools/marp-bundle/)）。

| 項目 | 内容 |
| --- | --- |
| 環境 | Node.js 22・npm 10。`npm ci --ignore-scripts && npm run build` |
| 依存 | `@marp-team/marp-core` 4.4.0、`esbuild` 0.28.2 |
| `overrides` | `@marp-team/marpit` 3.2.2、`js-yaml` 4.3.3、`linkify-it` 5.0.4、`markdown-it` **14.4.1**、`postcss-selector-parser` 7.1.8、`source-map-js` 1.2.4 |
| esbuild | `bundle` / `minify` / `format: esm` / `platform: browser` / `target: es2019` / `legalComments: inline` |
| v0.9.6からの差分 | `markdown-it`の`overrides`を14.4.0→14.4.1（`package.json`とlockfileのみ） |

- `benri`: `marp/marp-core.bundle.mjs`をv0.9.7のものへ一度差し替えればよい（途中の版は挟まなくてよい）。コードと
  ライセンス通知の変更は不要。容量・SHA-256・取得元・内包版の記録と`BUILD.json`を合わせて更新する。その他の注意は
  [v0.9.6の記録](marp-bundle-review-v0.9.6.md)のとおり。
- `slide`: MarkdownUtilのバンドル（ESM）をそのまま置き換えられるとは限らない。自身の生成方式のまま、内包する
  `markdown-it`が14.4.1以上になるようにする。単体の15系を同梱している場合は15.2.2以上にする。
- 今回は`slide`・`benri`のどちらも参照・変更していない。現在の同梱状況は、移植時に確認する。
