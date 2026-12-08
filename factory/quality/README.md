# 品質ゲート

- Node.js 22 を使い、ルートから `npm ci --prefix factory/quality --ignore-scripts` を実行する。
- GitHub Actions では `factory/quality/node_modules/.bin/playwright install --with-deps chromium` を実行する。
- 候補と基準は同じ環境・同じ設定でビルドし、ビルド時の外部ネットワークアクセスを遮断する。
- この検証に書き込みトークンやモデルキーを渡さない。候補コードは、検証ロジックと受け入れ条件を変更できない経路で評価する。

```sh
node factory/quality/check.mjs validate /tmp/contract.json
node factory/quality/check.mjs links candidate/dist /nawo.to-lab/
node factory/quality/check.mjs smoke candidate/dist /nawo.to-lab/
node factory/quality/check.mjs acceptance candidate/dist /nawo.to-lab/ /tmp/contract.json
node factory/quality/check.mjs regress baseline/dist candidate/dist /nawo.to-lab/ /tmp/contract.json /tmp/screenshots
```

`FACTORY_SITE_ORIGIN` の既定値は `https://nawoto.github.io`。
Chromium はそのオリジンへのリクエストにローカルの成果物だけで応答し、外部リクエストと
WebSocket を遮断する。内部リンク検査は生成された HTML 内のリンクと埋め込み参照を対象にし、
プロジェクトのベースパスからの逸脱、リンク切れ、生成されたページのアンカー切れを検出する。
外部リンクの稼働状況は検査しない。

受け入れ条件は、実装前に別の処理で作成・固定する JSON。
見出しのアクセシブル名と、リンクのアクセシブル名・遷移先を宣言できる。
対象ルートは `/`、`/about/`、`/texts/`、`/backtrace/`。URL、CSS セレクター、任意コードは入力させない。
同じ条件が基準版では失敗し、候補版では PC・モバイルの両方で成功する必要がある。

表示回帰は PC とモバイルで同一ラン中の両ビルドを比較する。
対象外のページは全ページ、変更対象ページは先頭 240 px のみ比較する。
初回は About の下部だけを変えるため、この範囲を比較する。変更対象の残りは受け入れ条件で確認する。
上部を変更する要求や、この契約で表現できない要求は自動リリースしない。
表示が一致しない場合は基準版・候補版の PNG を出力する。
