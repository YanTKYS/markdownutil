# Marpのバンドルが内包するmarkdown-itの追加更新（v0.9.6、Issue #65）

> **過去の記録（v0.9.6・2026-12-26時点）です。** 現在の版・更新手順・残る制約は[`docs/dependencies.md`](../dependencies.md)を参照してください（この後、v0.9.7で`markdown-it`を更新）。
> 本文は当時のままで、移動に伴うリンクだけを直しています。リンク先のファイルは現在の内容なので、当時の内容は[v0.9.6のコミット](https://github.com/YanTKYS/markdownutil/tree/6961642dd80987a83015ae42dcc7a97cc14fcbdf)で確認してください。

[v0.9.5の記録](markdown-it-katex-review-v0.9.5.md)で申し送りとした、GHSA-fr4w-pm8g-6jv6への対応の記録です
（確認日: 2026-12-26）。勧告との照合は確認日時点の公開情報によるもので、安全性を保証するものではありません。

## 結論

内包する`markdown-it`だけを14.3.4から14.4.0へ更新した。Marp Core 4.4.0・Marpit 3.2.2・esbuild 0.28.2と、他の内包依存
27パッケージの版は変えていない。架空原稿の描画結果と各出力は、v0.9.5と一致した。

| | v0.9.4〜v0.9.5 | v0.9.6 |
| --- | --- | --- |
| 内包する`markdown-it` | 14.3.4 | **14.4.0** |
| SHA-256 | `bb00fc1df4aa9dde475f2ae5db3e1a6b6e726c61ced80ea1184ae2f049f80622` | `0bec089d73af2b162984514626e0b8ad242a857fca2d8dc2d0551c425c56cce1` |
| 容量（gzip） | 3,823,497バイト（1,194,592） | 3,825,339バイト（1,194,879） |

- 取得元: `https://registry.npmjs.org/markdown-it/-/markdown-it-14.4.0.tgz`（integrityは
  [`vendor/marp/BUILD.json`](../../vendor/marp/BUILD.json)とlockfileに記録）。lockfileの変更もこの1件だけ
- `tools/marp-bundle/`の手順で生成した。別のディレクトリで`npm ci`からやり直しても同じSHA-256になる
- ライセンス全文は14.3.4と同じで、通知の変更は無い

## 勧告の照合

`npm audit`に出ない勧告があるため、内包する主なパッケージについて、上流リポジトリのSecurity advisoriesを1件ずつ確認した
（`markdown-it`・`linkify-it`・`js-yaml`・`postcss`・`postcss-selector-parser`・csstools・`nanoid`・`xss`・`highlight.js`・
`katex`・MathJax・Marpit・Marp Core・`entities`・`source-map-js`）。

| 勧告 | 対象（修正版） | MarkdownUtilでの到達 | 対応 |
| --- | --- | --- | --- |
| GHSA-fr4w-pm8g-6jv6（高） | markdown-it 14.4.0未満（14.4.0） | 該当する処理（画像の説明文の入れ子の解析）は既定で有効。遅延は観測できていない（下記） | **更新で解消** |
| GHSA-f256-xhmq-qx5v（中） | xss 1.0.16未満（1.0.16） | 到達しない。フォームの送信先を独自に許可した場合の問題で、Marpの許可リストに`form`・`button`・`input`は無い（文字として表示されることを確認） | 1.0.15のまま。次に更新する機会に含める |
| GHSA-238p-pmpm-9mq7（低） | katex 0.18.2未満（0.18.2） | v0.9.4の記録のとおり | 変更なし |

markdown-itのほかの8件の勧告は、14.4.0では対象範囲に入らない。上の表以外に、確認したパッケージの現在の版が対象に入る
勧告は無かった。`cssesc`・`cssfilter`・`lodash.kebabcase`・`markdown-it-front-matter`・`mdurl`・`mhchemparser`・
`picocolors`・`punycode.js`・`uc.micro`・`util-deprecate`・`@marp-team/marpit-svg-polyfill`は、`npm audit`だけで確認した。

GHSA-fr4w-pm8g-6jv6の遅延は、画像と角括弧を入れ子にした単純な入力10種類（それぞれ最大1,000〜8,000段）では、更新前・更新後
とも再現しなかった。勧告は回避策として入れ子の上限（`maxNesting`）を30に下げることを挙げており、Marpは上限20の設定で
使っているため、影響が抑えられていた可能性がある。ただし、すべての入力を確かめたわけではなく、再現しなかったことは安全性の
保証ではない。

## 比較結果（v0.9.5とv0.9.6）

- 描画（HTML・CSS・ノート・設定）: 架空原稿89件をLF / CRLFで178件、すべて一致（`<style scoped>`に付く乱数の名前だけを
  揃えて比較）。リンク・参照・画像・引用・HTMLなどの特殊な書き方14件と、実際の文書25件も一致
- Chromium（通常のHTTP、IPアドレスでアクセスし`isSecureContext`は偽）で同じ操作: HTML出力は同一、画面は画素単位で一致、
  PDFの枚数が一致。PPTX 8種は部品の一覧と内容が一致し（日時と、dom-to-pptxが毎回付ける乱数のIDを除く）、参照切れ0件、
  共通背景のスライドマスターを維持。背景の設定・配置変更・解除・再読み込み、発表者ビュー、v0.9.3の安全対策も同じ結果
- `math: katex`の原稿: 保存したHTML・印刷・発表者ビュー・PPTXの外部要求0件（v0.9.5の対策を維持）
- 読み込み・描画の時間に、測定のばらつきを超える差は無い（Node.jsでの参考値）
- 未確認: 庁内IIS、Windows、Microsoft PowerPoint実機、Edge・Firefox、低速な端末

## 残る制約

[v0.9.4の記録](marp-bundle-review-v0.9.4.md)の「残る制約」のうち、Marpit自身のコメントの解析負荷、KaTeXの版、
`mathjax-full`の非推奨は変わらない。

## benriへの移植

benriの`marp/marp-core.bundle.mjs`はv0.9.3までのバンドル（`c15f2aad…`）のまま。v0.9.4を挟まず、v0.9.6を一度だけ反映すればよい。

| 項目 | 内容 |
| --- | --- |
| 差し替えるファイル | `marp/marp-core.bundle.mjs`（3,825,339バイト、SHA-256 `0bec089d73af2b162984514626e0b8ad242a857fca2d8dc2d0551c425c56cce1`） |
| 取得元 | markdownutilのv0.9.6のマージコミットの`vendor/marp/`（移植時に確定したコミットを記録する） |
| 更新前からの内包版の変化 | `markdown-it` 14.3.0→14.4.0、`linkify-it` 5.0.2→5.0.4、`js-yaml` 4.3.1→4.3.3、`postcss-selector-parser` 7.1.5→7.1.8（`source-map-js`はブラウザ向けでは中身が空） |
| 記録 | `marp/README.md`の容量・SHA-256・取得元・内包版。`BUILD.json`を一緒に置くか、markdownutilの`BUILD.json`を参照する |
| ライセンス通知 | 変更不要（全文に変更なし） |
| コード | 変更不要。背景の解析に使う`new Marp().markdown.constructor`の設定・規則の数・トークンは更新前と同じ |
| 単体markdown-it | 不要（同梱していない） |
| KaTeXの外部フォントの除去（v0.9.5） | 必須ではない（既存のCSPが外部フォントを止めている） |
| KaTeXの注意表示（v0.9.5） | 採用を推奨。記号の意味が変わって見える点はbenriでも同じ |

benriの最新main（`f30b4d8`）の作業用コピーでバンドルだけを差し替え、スライド関連のテスト93件がすべて成功した
（benriは変更していない）。
