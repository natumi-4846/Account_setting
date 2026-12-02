# OAuth クライアント（RP）コールバック実装状況の調査報告

- 対象プロンプト：Supabase OAuth Server の動作確認用クライアントを登録する前に、本 Next.js アプリに OAuth コールバック処理（認可コード受領・トークン交換・PKCE）が存在するかの調査
- 日付：2026-12-02
- 種別：**調査・分析のみ**（ソース・設定・依存関係・Supabase・commit/push は一切変更していない）

---

## 前提：このアプリの役割

`Account_setting` は OAuth の**サーバー（認可サーバー／IdP）側**として実装されている。
`/oauth/consent`（同意画面）と `/api/oauth/decision`（approve/deny 実行）がそれで、Supabase OAuth 2.1 Server API（`supabase.auth.oauth.approveAuthorization/denyAuthorization`）を呼ぶ構成。

質問の「OAuth クライアント（RP）としてのコールバック」＝認可コードを受け取ってトークン交換する側は**別の役割**であり、以下その観点で回答する。

---

## 1. OAuth クライアントとしてのコールバックルートの有無

**存在しない。** `src/app` 配下のルートは以下の 6 つのみで、クライアント用コールバック（`/auth/callback`・`/callback` 等）は無い。

- `layout.tsx` / `page.tsx` / `loading.tsx` / `globals.css`
- `login/page.tsx`
- `oauth/consent/page.tsx` … OAuth サーバー側（同意画面）
- `api/oauth/decision/route.ts` … OAuth サーバー側（決定処理）

grep で出た `/callback` は、すべて**テストコード内の架空クライアントの redirect_uri**（`https://app.example/callback` 等）で、本アプリのルートではない。

## 2. 正確な URL パス

該当なし（クライアント用コールバックルート未実装）。

## 3. Authorization Code 交換処理の実装状況

**未実装。** `exchangeCodeForSession`・`code_verifier`・`grant_type`・`token_endpoint`・`client_secret` いずれもコード本体に存在しない（`docs/dev-log` の設計メモに言及があるのみ）。

- `client.ts` / `server.ts` は `@supabase/ssr` で **Publishable key のみ**使用。
- ログイン（`LoginForm`）はメール＋パスワード認証で、OAuth コードフローの受け手ではない。
- PKCE（`flowType: 'pkce'` 等）の明示設定も無い。

## 4. Public / Confidential のどちらに適した構成か

**現状はどちらのクライアントでもない**（サーバー側実装のみ）。クライアントとして作るなら、CLAUDE.md とサーバー側制約（Secret をフロントに置かない／サーバーで検証）から **Confidential Client（サーバー側でコード→トークン交換）が前提**。`docs/dev-log/2026-12-02_共通認証方式の調査設計.md` でも「各アプリの backend が認可コード＋PKCE verifier を交換」と明記（PKCE 必須）。

ただし注意：本 `Account_setting` は**認可サーバー側**なので、通常は自分自身の Client Secret を持つ必要はない。RP になるのは Account を使う**各アプリ側**。

## 5. Supabase OAuth App 登録に必要な Redirect URI の推奨値

登録対象は「動作確認用クライアント」の redirect_uri。本アプリ内にコールバックを作る場合、Next.js の慣例に合わせて：

- ローカル確認：`http://localhost:3000/auth/callback`
- 本番：`https://<本番ドメイン>/auth/callback`

（`safe-redirect` は開発環境のみ http を許可する実装なので、localhost の http と整合する。）

## 6. 未実装の場合、最小限必要な実装内容

本アプリにクライアント用コールバックを追加する場合の最小構成：

1. `src/app/auth/callback/route.ts`（Route Handler）を新設し、`code`・`state` を受領。
2. `state` 検証（CSRF 対策。既存 `isTrustedRequestOrigin` とは別物）。
3. PKCE `code_verifier` を認可リクエスト時に生成・保存 → コールバックで取り出し。
4. **サーバー側**でトークンエンドポイントへ `authorization_code` 交換（Confidential なら Secret 使用）。Secret は `NEXT_PUBLIC_` を付けずサーバー限定。
5. 取得トークン／セッションの保存とリダイレクト先検証（既存 `safe-redirect` 流用可）。

---

## 結論：登録を進めてよいか

**「本アプリにクライアント用コールバックが存在する」前提での登録は進められない**（未実装のため）。目的が Supabase OAuth Server 単体の動作確認なら、進め方は 2 通り：

- **(A) 別アプリ／ツールで確認**：本アプリの `/oauth/consent` 同意フローは実装済みなので、**別の確認用クライアント**（簡易スクリプトや別アプリ）を Supabase に登録し、その redirect_uri を指定すれば本アプリ変更なしで確認できる → **登録を進めてよい**。
- **(B) 本アプリ自身を RP にして確認**：上記 6 の実装が必要で**今は未実装**。先にコールバック実装の可否・範囲を判断する必要がある（CLAUDE.md 上、実装にはファイル編集許可が必要）。

→ (A)/(B) どちらを想定するかをユーザーに確認依頼中。(A) なら登録に進んで問題なし。

---

## Git・作業ツリーの状態

- 調査のみ。ソース・設定・依存・Supabase への変更なし。commit/push・checkout/reset は未実施。
- 今回更新したのはログ 2 ファイル（`prompt_claude/prompt_log.txt`・`prompt_claude/last_output.md`）のみ。詳細ログは作成していない（調査のみのため）。
