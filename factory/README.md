# Software Factory Lab

本番 `nawoto/nawo.to` の公開済みコードを SHA
`f091f61ee64e00e38d751a74f8313d92fdc832ba` で固定して複製した実験版です。
公開先は `https://lab.nawo.to/` です。GitHub Pages の Custom domain と、Cloudflare の
`lab` CNAME（`nawoto.github.io`、DNS only）の両方で設定します。本番ドメインは変更しません。

- [使い方と運用](docs/operations.md)
- [プロダクト文脈](docs/product-context.md)・[完了条件](docs/definition-of-done.md)
- [公開・ロールバック](docs/release-policy.md)
- [初回の要求](pilot/issue.md)・[仕様](pilot/spec.md)
- [Codex のオプトイン起動](agent/README.md)

## 判断の記録

- [StrongDM の原則](https://factory.strongdm.ai/principles)を参考に、実装と受け入れ判定を分けました。
  制御された検証コード／契約は PR のベース SHA からチェックアウトし、実装ブランチから変更できません。
  公開リポジトリなので契約の秘密性は保証しません。実験のアプリ差分に対する変更不能性が主眼です。
- 既存の Astro、React、Tailwind、ロックファイルを維持。ラボでは本番向け CNAME、
  Webmention、Giscus、拍手、動的カード・外部埋め込みを無効化。最終 HTML に noindex と
  通信制限ポリシーを付与します。外部リンクを読者がクリックすることまでは止めません。
- [標準 Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)
  で、公開用の権限とビルドを分離。管理画面の Pages Source は GitHub Actions、環境は main 限定。
  公開確認が失敗したら停止・通知。自動ロールバックは行わず、前回成功ランを指定する方式です。
- [Codex Action](https://learn.chatgpt.com/docs/github-action)は別途API課金・認証が必要。
  承認までは無効。承認後でも、範囲は About の既存ホームリンクの文言変更か新規追加だけ。
  仕様、実装案、別セッションのレビュー、修正1回まで。任意コードや GitHub 権限は渡さず、
  テスト/PR/公開は別経路。仕様生成はこの狭い範囲の実証であり、汎用自動実装ではありません。
- [GitHub のトークン制約](https://docs.github.com/en/actions/concepts/security/github_token)
  により、標準ワークフロートークンで起票した PR を無条件に後続 CI や公開へは送れません。
  追加認証なしの試行では ChatGPT で依頼し、既存 GitHub 接続を使う経路を採用します。

## 初回の公開手順（リポジトリ接続後）

1. ラボの `main` に、リンク追加前の環境だけを配置して CI/Pages を検証する。
2. Issue に `pilot/issue.md` の要求を登録。ブランチ `factory/pilot-about-home` から PR を作る。
3. PR で既存品質ゲートに加えて、ベースの受け入れ契約、内部リンク、PC/モバイル表示を検証する。
4. 実行担当が独立レビュー済み SHA と最新の main SHA を固定してマージし、公開マーカーを確認する。
   `node factory/promote/check.mjs PR番号 HEAD_SHA BASE_SHA` は照会のみ。
   `--merge` は既存の認証済み `gh`、main の必須チェックに最新化ルール、
   CI 成功、完全一致するコミットがそろった場合だけ使う。新しい認証は自動設定しない。

別 Issue の無人取込、Codex から PR への接続、実環境のブランチ保護、公開、公開後の
ロールバックは、GitHub の権限・接続状態を確かめて初めて完了になります。

## 計測

`node factory/metrics/summarize.mjs run.json` で、要求作成から検証・公開までの秒数、
要求送信後の人間の介入回数、実装修正回数、API課金と入出力トークンを集計します。
`started_at` / `validated_at` / `live_verified_at` は ISO 8601。
中断・未公開・計測権限なしの項目は `null` とし、ゼロ扱いしません。
API追加課金と既存プランの利用量は別に記録します。
