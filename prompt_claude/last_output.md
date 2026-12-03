# Account_OAuth 接続前の認証サーバー設定監査 報告

- 対象プロンプト：Account_OAuth（RP、Confidential、redirect `http://localhost:3001/auth/callback`、scope `openid email`）と OAuth/OIDC で接続する前に、Account_setting（認可サーバー）の現状を調べる
- 日付：2026-12-03
- 種別：**調査のみ**（ソース・環境変数・署名鍵・Dashboard・OAuth App・commit/push はどれも変更・実行していない。Supabase には接続していない。Supabase 公式ドキュメントは参照した）

## 1. JWT 署名方式
- **実装**：HS256 / RS256 / ES256 / JWKS を直接扱うコードはない。署名方式に依存する箇所は `src/lib/supabase/middleware.ts:36` の `getClaims()` だけ。SDK（auth-js 2.120.0）は、非対称鍵なら JWKS で検証し、HS256 なら Auth サーバーへの問い合わせに切り替えて検証するため、どちらの方式でもコードは動く。
- **プロジェクトの現在の方式**：**未確認**（Dashboard を見ていないため）。Supabase の既定は HS256。
- **公式仕様**：ID Token が返るのは `openid` スコープを要求したときだけで、そのときプロジェクトの署名方式が **RS256 か ES256 でなければならない**。HS256 のままだと ID Token の生成に失敗する。ID Token の有効期限は 1 時間。ID Token の署名方式を OAuth クライアントごとに指定・制限する設定は公式ドキュメントに見当たらない（プロジェクト全体の署名鍵の方式がそのまま使われる）。
- **必要な操作（Dashboard、ユーザーが実施）**：Project Settings > JWT Keys で現在の方式を確認する。HS256 の場合は、非対称鍵（ES256 推奨。RS256 も可）を作って「現在の鍵」にローテーションする。これによる Account_setting のコード修正は不要。

## 2. OAuth Server 設定
**実装側（確認済み）**
- 同意画面：`/oauth/consent`（`src/app/oauth/consent/page.tsx`）
- 許可・拒否：`/api/oauth/decision`（`src/app/api/oauth/decision/route.ts`）。SDK の `getAuthorizationDetails` → 本人照合 → `approveAuthorization` / `denyAuthorization` の順に呼ぶ
- 環境変数：`NEXT_PUBLIC_SUPABASE_URL` と `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` の 2 つだけ。OAuth 専用の環境変数はない（今の役割では不要）
- middleware は `/oauth/consent` をブロックしない（未ログインのときはページ側でログイン画面に送り、ログイン後に同じ同意画面へ戻す）

**エンドポイント（公式仕様。`https://<ref>.supabase.co` が付く。実在は未確認）**
- Authorization：`/auth/v1/oauth/authorize`
- Token：`/auth/v1/oauth/token`
- UserInfo：`/auth/v1/oauth/userinfo`
- OIDC Discovery：`/auth/v1/.well-known/openid-configuration`
- OAuth Discovery：`/.well-known/oauth-authorization-server/auth/v1`
- JWKS：`/auth/v1/.well-known/jwks.json`
- これらは Supabase がホストする。Account_setting に実装する必要はない。

**Dashboard 側（すべて未確認）**
- Authentication > OAuth Server：有効になっているか、Authorization Path が `/oauth/consent` か
- Authentication > URL Configuration：Site URL が Account_setting の URL（例：`http://localhost:3000`）か。同意画面の URL は「Site URL ＋ Authorization Path」で決まる
- 注意：Account_setting は `next dev` の既定ポート 3000 を使う想定。Account_OAuth には 3001 を割り当て、ポートが重ならないようにする

## 3. Redirect URI 検証
- **Account_setting は redirect_uri そのものを検証していない。** 登録済み URI との完全一致の検証は Supabase の責務。公式仕様では完全一致が必須で、ワイルドカードやパターン指定は使えない。
- Account_setting が検証しているのは、SDK が返す `redirect_url`（遷移先）だけ。
  - `src/lib/safe-redirect.ts` の `isSafeExternalRedirect()`：絶対 URL であることを確認する。https は常に許可し、http は `allowInsecureHttp` が true のときだけ許可する。ホスト名による例外処理（localhost 限定など）はない。
  - 呼び出し側：`src/app/api/oauth/decision/route.ts:127-128` と `src/app/oauth/consent/page.tsx:82-83`。どちらも `allowInsecureHttp = process.env.NODE_ENV !== "production"` を渡している。
- **判定**
  - `npm run dev` で動かす場合：`http://localhost:3001/auth/callback?code=...` は**許可される**。
  - `npm run build && npm start`（NODE_ENV=production）で動かす場合：**拒否される**。この場合、承認は Supabase 側ですでに完了しているのに、画面は `error=invalid_redirect` になり RP へ遷移しない。
- Supabase 側が OAuth App の登録時に `http://localhost` を受け付けるかは、公式ドキュメントに明記がなく**未確認**。公式ドキュメントのローカル開発例には `http://localhost:3000/auth/callback` が載っており、本番では HTTPS が推奨されている。

## 4. OAuth App 登録（Dashboard：Authentication > OAuth Apps、ユーザーが実施）
| 項目 | 値 |
|---|---|
| Client name | Account_OAuth（同意画面に表示される名前） |
| Client type | Confidential |
| Redirect URIs | `http://localhost:3001/auth/callback`（完全一致） |
| Token endpoint auth method | client_secret_basic（Confidential の既定値） |
- スコープはクライアント登録の項目ではない。RP が認可リクエストで `scope=openid email` を指定する。
- Client Secret は**一度しか表示されない**。Account_OAuth のサーバー側の秘密の環境変数にだけ保存し、Account_setting には置かない。
- 実装側の作業：Account_setting は不要。Account_OAuth 側では、PKCE（`code_challenge` と `S256`、トークン交換時の `code_verifier`、どちらも必須）、`state`、Basic 認証でのトークン交換、ID Token の検証（JWKS・`iss`・`aud`・`exp`・`nonce`）が必要。

## 5. 接続可能性
**結論：Dashboard 設定が必要**
- Account_setting のソース修正は不要（`npm run dev` で動かす前提）
- 必要な Dashboard 設定：非対称署名鍵（HS256 の場合）、OAuth Server の有効化、Authorization Path、Site URL、OAuth App 登録
- 残る仕様確認：Supabase が `http://localhost` の redirect URI を受け付けるか（登録時に判明する）。Account_setting を production モードで動かす場合は http の扱いを決める必要がある（決めた結果によってはソース修正が必要）

## 6. 次の作業（最小限の順番）
1. （ユーザー）Dashboard で JWT 署名方式を確認し、HS256 なら ES256 などの非対称鍵へローテーションする
2. （ユーザー）OAuth Server を有効にし、Authorization Path を `/oauth/consent`、Site URL を `http://localhost:3000` に設定する
3. （ユーザー）OAuth App を登録する（上の表の値）。Client ID と Client Secret は Account_OAuth のサーバー側環境変数にだけ保存する
4. Account_setting を `npm run dev`（ポート 3000）で起動し、テスト用の一般ユーザーでログインできることを確認する
5. Account_OAuth（ポート 3001）から認可フローを実行する（PKCE、`openid email`）→ 同意画面で許可 → コールバックでトークンを交換し、ID Token を検証する
6. 確認後、OIDC Discovery と JWKS が実際に公開されていること、ID Token の `alg` が RS256 か ES256 であることを記録する

## 7. Git status
- 作業前：`main`、` M package-lock.json`（120 行の削除。今回の作業より前からある差分で、内容には触れていない）
- 作業後：同じ（ソースの変更なし）。今回更新したのはログ 2 ファイル（`prompt_claude/last_output.md` と `prompt_claude/prompt_log.txt`）だけ
