# OAuth認可処理の未検証仕様・安全性 追加調査報告

- 対象プロンプト：OAuth 同意画面に残る未検証事項（getAuthorizationDetails の副作用／user の実応答／authorization_id の仕様）の追加調査
- 日付：2026-12-02
- 種別：**調査・分析のみ**（ソース・設定・依存関係・Supabase・commit/push は一切変更していない）

---

## A. 調査概要

- 調査日：2026-12-02
- 対象バージョン：`@supabase/auth-js` / `@supabase/supabase-js` **2.120.0**（`node_modules` 実物で確認）、Next.js 15.5、`@supabase/ssr` ^0.7.0
- 調査範囲：`src/app/api/oauth/decision/route.ts`、`src/app/oauth/consent/page.tsx`、`src/lib/supabase/oauth.ts`、`src/lib/safe-redirect.ts`、auth-js の実装・型定義、Supabase 公式ドキュメント
- 調査方法：ローカルの SDK ソース/型の精読、公式ドキュメント（getting-started / oauth-flows）の確認。Supabase 実環境には接続していない

---

## B. getAuthorizationDetails の副作用

- **HTTP メソッド・宛先**：`GET ${url}/oauth/authorizations/${authorizationId}`（`GoTrueClient.js:5334`）。JWT（access_token）をヘッダで送り、**body なし**。
  - 比較：approve/deny は `POST ${url}/oauth/authorizations/${authorizationId}/consent`（`:5362` / `:5398`）、body `{ action: 'approve' | 'deny' }`。**GET と POST はパスが異なる**（approve/deny は末尾に `/consent`）。
- **内部処理**：`_useSession` でセッション必須 → `_request` で取得 → `xform: (data) => ({ data, error: null })`。サーバ応答を**無加工でそのまま返す**。
- **副作用（SDK 側）**：GET は body を持たない純粋な読み取りで、SDK 側に状態変更は無い。
- **副作用（サーバ側）**：公式ドキュメントは「retrieve（取得）」としか書かず、**消費・承認・期限更新などの記載は無い＝未検証**。ドキュメントにある「単回・有効 10 分」は**認可コード**の仕様であり、`authorization_id` や GET の話ではない（混同しない）。
- **繰り返し呼び出しの安全性**：SDK 側は冪等（同じ GET）。サーバ側で繰り返し取得が無害かは**未検証**。
- **現行実装への評価**：決定 API が approve/deny の前に getAuthorizationDetails を呼んで本人照合する設計は**妥当**（同意画面と決定時の二重検証になる）。「GET だから副作用なし」と断定はできないが、現時点で有害という根拠も無い。実害の有無は実環境で確認する項目。

---

## C. user のレスポンス仕様

- **公式型定義**（`types.d.ts:2545-2561`）：`OAuthAuthorizationDetails.user` は **必須**で `{ id: string; email: string }`。任意ではない。
- **SDK 実装**：上記のとおり応答を無加工で返すため、`user` が実際に入るかは**サーバ応答に依存**。
- **公式ドキュメント**：getting-started / oauth-flows には**レスポンスの user オブジェクトの記載が無い**。したがって「常に返る」保証はドキュメント上には**無い**（型（コンパイル時契約）が必須にしているだけで、Beta の実行時保証ではない）。
- **結論**：型＝必須。**Beta 実環境で常に返るかは未検証。**
- **現行 `isAuthorizationForUser` の評価**：`user?.id` が文字列でない/空/欠落なら**不一致扱い＝安全側で拒否**。**妥当**。独自型で `user?` を任意にしているのも、実行時検証を強制するため**適切**。
  - 補足（軽微）：独自型は `client.client_id?` としているが SDK 実型は `client.id`（UUID）。ただし画面は `client.name` しか参照しないため実害なし。

---

## D. authorization_id の仕様

- **形式**：SDK 型は `authorization_id: string` のみ。**UUID の明記は無い**（同じ型で `client.id`・`user.id` には `(UUID)` 注記があるのと対照的）。ドキュメントも `?authorization_id=<id>` と示すだけ。→ **UUID と断定できない。**
- **長さ**：上限・下限とも SDK・ドキュメントに規定**無し＝不明**。
- **発行**：Supabase Auth がフロー開始時に同意パスへのリダイレクトのクエリとして付与。生成方法は**記載なし**。
- **ユーザー/クライアントとの紐付け**：応答に user・client が含まれる（型上）ことから束縛はあるが、紐付けの仕組みは**記載なし**。
- **有効期限**：SDK に期限フィールド無し、ドキュメント記載も**無し＝不明**（10 分は認可コードの話）。
- **単回性／承認・拒否後の再利用／再取得／期限切れ・不正 ID 時の挙動**：いずれも公式・SDK に**記載なし＝不明**。SDK は ID をサーバへ渡すだけで、サーバ挙動は未検証。
- **確認できた事実**：SDK は `authorization_id` を**未エンコードのまま URL パスへ埋め込む**（`:5334` / `:5362` / `:5398`）。→ 現行 `isValidAuthorizationId`（パス構造を壊す文字の拒否、形式は決めつけない）は**妥当**。

---

## E. 現在のセキュリティ実装の評価

**問題なし（維持推奨）**
- `isValidAuthorizationId`：未エンコード埋め込みに対する保守的検証として妥当。
- `isAuthorizationForUser`：欠落時に拒否＝安全側で妥当。
- Origin / Referer 検証：CSRF 対策として妥当（両方無ければ拒否＝安全側）。
- `redirect_url` 検証（https のみ・値を再構築しない）：妥当。
- 決定 API のログイン再検証（getUser）：サーバ側検証で妥当。
- 同意画面の本人照合：妥当。
- CSP `frame-ancestors 'none'` + `X-Frame-Options: DENY`：クリックジャッキング対策として妥当。
- 二重送信防止：UX 上妥当。

**矛盾**：防御間に矛盾は見当たらない。

**要注意＝過剰拒否（正常フローを止めうる）リスク（いずれも実環境要検証）**
1. Beta 応答に `user` が含まれない場合、`isAuthorizationForUser` が常に不一致となり**正規の同意が全てブロック**される。
2. リバースプロキシ配下で `nextUrl.origin` が実際の Origin とずれると、CSRF 検証が**403**になりうる。
3. 本番で `https` 以外（カスタムスキーム等）の redirect を登録したクライアントは `isSafeExternalRedirect` に**弾かれる**（現行 Web スコープでは問題ないが仕様として要確認）。

**セキュリティ上の不足（現時点で致命ではない）**
- `authorization_id` に妥当な上限長が無い（規定が無いため現状は許容。防御的に上限を設ける余地あり）。
- getAuthorizationDetails GET のサーバ側副作用が未検証（B 参照）。

---

## F. 次の実装方針（優先順位付き）

1. **（最優先）実環境検証**：getAuthorizationDetails の実応答に `user{id,email}` が含まれるか、`authorization_id` の単回性・有効期限・再利用/期限切れ/不正時の挙動。過剰拒否リスク1に直結。
2. プロキシ配下での Origin 検証の挙動確認（必要なら信頼プロキシ考慮）。
3. 本番の redirect スキーム要件の確定（https のみで足りるか）。
4. （任意・防御的）`authorization_id` に妥当な上限長を追加検討。
5. （既出）Cookie の `Secure` 設定など、前回ログの未検証事項の整理。

今回は**修正しない**（調査のみ）。

---

## G. Supabase 実環境での確認手順（ユーザー実施）

Dashboard と実フローで確認（**秘密情報はチャットに貼らない**）：
1. OAuth 2.1 Server（beta）を有効化し、テスト用クライアントを登録（redirect URI を正確に設定）。
2. 実フローを 1 回流し、getAuthorizationDetails の応答の**形**を確認（`user` が含まれるか、`id`/`email` があるか）。鍵・トークンは記録しない。
3. 承認後に**同じ `authorization_id`** を再度 getAuthorizationDetails / approve に渡し、挙動を観察（再利用可否）。
4. 時間を置いた/古い `authorization_id` で**期限切れ**挙動を観察。
5. **不正な `authorization_id`** を渡したときの API 応答を観察。
6. GET を 2 回連続で呼んでから approve し、**GET が状態を変えないか**を観察。

---

## H. Git・作業ツリーの状態

- ブランチ：`main`
- HEAD：`924dccbe2028a6d4bf42458bb93a31cc35d0b78f`（`ver0.0.2 開発再開時の確認ログ追加`）
- `origin/main` との関係：**一致（ahead 0 / behind 0）**
- `git status --short`：調査開始時のスナップショットと同一（既存の未コミット差分 M 5／?? 4 を保持）。
- 本調査で**既存の未コミット変更を消去・変更していない**。今回更新したのはログ 2 ファイル（`prompt_log.txt`・`last_output.md`）のみ。commit/push・checkout/reset/stash は未実施。

---

## I. 最終結論

- **確認できた（SDK 2.120.0 実物）**：getAuthorizationDetails=GET・body なし、approve/deny=POST `/consent`・`action` 指定、応答は無加工で返却、`user` は型上必須、`authorization_id` は `string`（UUID 明記なし）で未エンコードで URL パスに埋め込まれる。現行 7 防御はコードに反映済みで矛盾なし。
- **未検証（実環境が必要）**：GET のサーバ側副作用、Beta 実応答に `user` が常に含まれるか、`authorization_id` の単回性・有効期限・再利用/期限切れ/不正時の挙動。
- 現状のコードは**安全側（不足時は拒否）**に倒す設計で妥当だが、その「安全側」が正規フローを過剰に止めないか（特に `user` 欠落時）は**実環境で要確認**。実装の追加・変更は、F-1 の実環境検証の結果を見てから判断するのが適切。
