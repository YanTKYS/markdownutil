# AGENTS.md

AIエージェントがこのリポジトリで作業するときの最低限の固有ルールです。仕様・手順の詳細は
[`README.md`](README.md)と`docs/`直下のガイドを正本とし、ここでは重複して説明しません。

## 前提を壊さない

- 配布物は静的ファイルのみ。閉域の静的HTTP配信（IIS等）で動くことを保ち、サーバ側処理・ビルド必須の構成・
  利用者端末へのランタイム導入を持ち込まない。ESモジュール・`.wasm`・`.mjs`の相対配置を崩さない
  （[`docs/deployment.md`](docs/deployment.md)）。
- 実行時の外部通信（CDN・外部API・Webフォント・テレメトリ等）を追加しない。文書やMarkdown本文を
  ブラウザ外やストレージへ送信・保存しない。`index.html`のCSPを緩めない。
- `vendor/`は指示なく改変・更新しない。同梱バージョンの正本は[`vendor/manifest.json`](vendor/manifest.json)、
  更新手順・ライセンスは[`docs/dependencies.md`](docs/dependencies.md)と`LICENSES/`に従う。
  dom-to-pptxへの修正は`tools/patch-dom-to-pptx.mjs`経由でのみ当てる。
- PPTX出力は試験機能。現行方式（dom-to-pptx・出力専用の一時iframe）と既存の補正（`[MarkdownUtil patch #41]`・`#53`等）を
  尊重し、指示なく方式を置き換えない（[`docs/slides.md`](docs/slides.md)）。
- 出力（PPTX・Word・HTML・印刷）専用の補正を、元のMarkdown・通常プレビュー・スライドプレビュー・
  発表者ビューに混入させない。Markdownが原本で、出力物から書き戻さない。
- プレビューのmarkdown-itは生HTML無効の安全側設定を保つ。

## 作業の進め方

- Issueの範囲だけを変更する。要件外の再設計・依存追加・過剰なテストやルール追加をしない。
- 機能の変更では`npm test`を実行し（依存パッケージなし）、実ブラウザ確認は[`docs/TESTING.md`](docs/TESTING.md)に従う。
  確認できなかった事項はPRに明記する。
- 利用者向けの変更は既存の運用どおり`docs/release-note.md`・`package.json`のバージョン・README等の関係箇所を更新し、
  コミットメッセージは日本語で末尾にIssue番号（`（#NN）`）を付ける。
- PRを作成したら、実装担当はマージせずレビューを待つ。

## 文書の扱い

- 現行の仕様・配備・確認手順は`docs/`直下の用途別ガイド、変更履歴は`docs/release-note.md`、未完了の作業・開発候補・
  実機確認はGitHub Issuesを正本とする。同じ説明を複数の文書に書かず、正本を参照する。
- 機能を変えたら該当するガイドを最新化し、廃止した仕様の記述を現行ガイドから除く。過去の履歴・調査の根拠は消さない。
- 一時的な調査・技術評価はIssue / PRに記録する。再現性や証跡のためにファイルが必要な場合だけ`docs/archive/`へ置く。
  `docs/archive/`は調査時点の記録なので、現行仕様の根拠にせず、現在の仕様に合わせて書き換えない。
