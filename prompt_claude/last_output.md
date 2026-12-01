# 出力結果（最新プロンプト）

- 対象：Account_setting セキュリティ改善（作業A）＋共通認証方式の調査・設計（作業B）
- 日付：2026-12-02
- 種別：実装あり（作業A＝Account_setting 内のコード修正）／調査・設計（作業B）。Supabase 接続・DB・鍵・Git・`.env.local` には触れていない。

---

## 1. 修正したファイルと修正内容（作業A）
- `src/lib/safe-redirect.ts`：純関数 `isTrustedRequestOrigin()`（CSRF 用 Origin/Referer 判定）と `isSafeExternalRedirect()`（redirect_url 検証）を追加。既存 `sanitizeInternalPath` は変更なし。
- `src/app/api/oauth/decision/route.ts`：**M-1** POST 冒頭で Origin（無ければ Referer）が自オリジンと一致するか検証し、不一致は 403。**M-2** Supabase 返却の redirect_url を検証（絶対 URL かつ https、開発時のみ http）、不正時は同意画面へ error 遷移。
- `src/app/oauth/consent/page.tsx`：**M-2** 同意済み分岐の redirect_url も検証し、不正時は安全なエラー画面。
- `src/components/SignOutButton.tsx`：**L-1** `signOut()` の error を確認し、失敗時は遷移せず Alert 通知（成功誤認・セッション残存を防止）。
- `src/components/ConsentActions.tsx`：**L-5** 送信中は `preventDefault()` で二重送信を防止（ボタン disable と二重化）。
- **L-2**（postcss）：Next 15.5.29 内包の postcss が対象。Next 15.x 最新＝15.5.29（導入済み）で非破壊の修正版なし、解消は next 16（breaking）のみ → 今回据え置き。
- **L-3/L-4**（Cookie）：HttpOnly は `@supabase/ssr` のブラウザ読取設計を壊すため付与しない。Secure 一律付与は http 開発を壊す。SameSite は既定 Lax。今回コード変更せず、`cookieOptions` での Secure/SameSite 明示を本番前確認事項として残す。

CSRF は Origin 検証で十分（Origin は JS から偽装不可）と判断し、追加 CSRF トークンは導入せず（過剰化回避）。

## 2. テスト結果
- 純関数の単体テスト（一時スクリプト、22ケース）：CSRF 正常/異常（Origin 一致・不一致・Referer 代替・両欠如・Origin 優先）、redirect_url 許可/拒否（https 可 / http 既定不可 / 開発 http 可 / 相対・javascript・ftp・data・空・null 不可）、内部パス検証 → **22件すべて成功・失敗0**。
- `npx tsc --noEmit`：エラー0。`npx next lint`：警告・エラー0。`npx next build`：成功（6ルート、middleware 出力あり）。
- 正規フロー影響：同意フォームは同一オリジン POST のため Origin 一致で検証通過（正常系に影響なし）。
- 未実施：Supabase 実接続の結合テスト（実ログイン・実 OAuth 同意）、実ブラウザでの 403/二重送信/ログアウト失敗の手動確認（`.env.local`・Supabase 設定が未整備）。

## 3. 未修正・保留項目
- L-2 postcss：Next 16 でのみ解消（今回未対応）。
- L-3/L-4 Cookie の Secure/SameSite 明示：本番前確認事項として保留。
- authorization_id のユーザー束縛・単回利用・期限：Supabase 仕様未確認（保証済みと扱わない）。二重送信のサーバ側安全失敗は Supabase の単回利用に一部依存（未確認）。

## 4. 共通認証方式の比較表（作業B）

| 観点 | 案A：Account＝OIDC IdP／各アプリ backend が JWKS で検証 | 案B：各アプリ Supabase が Account をサードパーティ(Custom OIDC)として信頼 | 案C：独立認証基盤を別構築 |
|---|---|---|---|
| セキュリティ | 高 | 高（成立すれば）／provider 未確認 | 実装品質次第 |
| 実装難易度 | 中（各アプリに検証 backend/Edge 要） | 低〜中（Dashboard 設定中心） | 高 |
| 運用負担 | 中 | 低〜中（Beta 依存） | 高 |
| 費用 | OAuth MAU 課金 | サードパーティ MAU＋OAuth | 追加インフラ |
| 一元性 | 高 | 高 | 高（二重管理リスク） |
| DB 分離 | 維持 | 維持 | 維持 |
| ログアウト・失効 | revokeGrant＋各自破棄 | revokeGrant＋Supabase 失効(要確認) | 自前 |
| アプリ追加 | 容易 | 容易 | 低〜中 |
| Beta 依存度 | 中 | **高** | 低 |

## 5. 推奨方式と理由
**案A（Account＝OIDC IdP、各アプリのバックエンドが JWKS で JWT 検証）** を推奨。
- 実現方法が公式で明確（JWKS・iss/aud/exp/client_id 検証・RS256/ES256）。
- 「スコープはアクセス制御に使えない」という Supabase の制約と整合（各アプリ権限を OAuth と分離して自前判定できる）。
- プロジェクト・鍵・所有者の分離を保ったまま、Account UUID（`sub`）のみを共通識別子にできる。
- 案B は「Supabase を別 Supabase のサードパーティ IdP にできるか」が公式に確認できず、Beta 依存度が最も高いため、検証が取れるまで非推奨。案C は過剰。

## 6. Account・Permission・ME2_web の連携構成（案A）
1. **Account 認証**：Account（本 Web）でログイン。
2. **OAuth 認可**：アプリ → Account `/authorize`（PKCE・state）→ 本アプリ `/oauth/consent` で同意 → 認可コードをアプリ redirect_uri へ。
3. **受け渡し**：アプリ backend がコード＋PKCE verifier をトークン交換（フロントに委ねない）。
4. **ユーザー識別**：backend が JWT を JWKS 検証（署名・iss=Account・aud・exp・client_id）、`sub`（Account UUID）を自アプリの `account_user_id` に保存。
5. **DB アクセス制御**：各アプリは自前 Supabase に自資格でアクセス、RLS は `account_user_id` で制御。**Account トークンを別プロジェクト Data API に直接渡さない**。
6. **管理権限**：Permission プロジェクトで申請・承認・保持。OAuth スコープや「Account ログイン」で代替しない。
7. **ログアウト・失効**：アプリ自セッション破棄＋Account refresh 破棄、連携解除は `revokeGrant(clientId)`、JWKS は長期キャッシュしない。

共通識別子は Account UUID（`sub`）。ME2_web は現状フロント中心のため、案A ではトークン交換・検証の backend 層（例：各プロジェクトの Edge Functions）の追加が前提。

## 7. 実装に必要な次の作業
- 推奨（案A）の承認可否を確認。
- 実環境で「未確認」項目（下記8と作業Bログ8章）を検証。
- 検証後、各アプリ側のトークン交換・JWT 検証層（Edge Function 等）を設計 → 実装。
- Permission の権限モデル（ロール・申請承認）を確定。
- 本番前に Cookie の Secure/SameSite を明示設定（L-3/L-4）。

## 8. Supabase Dashboard でユーザーが操作が必要な項目（Claude は実施しない）
- Account プロジェクト：Authentication > OAuth Server（beta）を有効化、Authorization URL を `/oauth/consent` に設定。
- Account プロジェクト：OAuth クライアント登録（ME2_web・Permission 等の client 名・redirect_uri）。登録は Secret key 必要で**フロントに置かない**。
- Account プロジェクト：JWT 署名鍵を**非対称（RS256/ES256）**に設定（ID トークン生成・JWKS 検証の前提。HS256 のままだと ID トークン生成が失敗）。
- Account の `.env.local` に `NEXT_PUBLIC_SUPABASE_URL` と `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` を設定。
- （案B を検証する場合のみ）各アプリ側プロジェクトで Account を Custom OIDC サードパーティとして設定できるか確認。

未確定事項は作業Bログ8章に明記。勝手な実装・設定は行っていない。
