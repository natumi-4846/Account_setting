import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Supabase OAuth 2.1 Server（beta）の型定義とアクセスヘルパー。
 *
 * これらのメソッドは supabase-js の公式 SDK が提供するもので、
 * 独自に認可コードやトークンを生成するものではない。
 * 型定義に未反映の場合に備え、ここで必要最小限の型を定義する。
 */

/** 同意が必要なとき getAuthorizationDetails が返す形。 */
export type OAuthAuthorizationDetails = {
  authorization_id: string;
  client: {
    client_id?: string;
    name?: string;
    [key: string]: unknown;
  };
  redirect_uri: string;
  /** スペース区切りの要求スコープ（例: "openid email profile"）。 */
  scope: string;
  /**
   * 認可要求に紐づくユーザー。SDK（auth-js 2.120.0）の型では必須項目だが、
   * Beta 機能のためレスポンスに含まれない場合も想定し、実行時に検証する。
   */
  user?: {
    id?: unknown;
    email?: unknown;
  };
  [key: string]: unknown;
};

/** すでに同意済みのとき返るリダイレクト先。 */
export type OAuthRedirect = {
  redirect_url: string;
};

type OAuthApi = {
  getAuthorizationDetails: (
    authorizationId: string,
  ) => Promise<{
    data: OAuthAuthorizationDetails | OAuthRedirect | null;
    error: { message: string } | null;
  }>;
  approveAuthorization: (
    authorizationId: string,
  ) => Promise<{
    data: OAuthRedirect | null;
    error: { message: string } | null;
  }>;
  denyAuthorization: (
    authorizationId: string,
  ) => Promise<{
    data: OAuthRedirect | null;
    error: { message: string } | null;
  }>;
};

/**
 * supabase.auth.oauth に型付きでアクセスする。
 * SDK のバージョンによって型が未提供でも動作するようにする。
 */
export function getOAuthApi(supabase: SupabaseClient): OAuthApi {
  const auth = supabase.auth as unknown as { oauth?: OAuthApi };
  if (!auth.oauth) {
    throw new Error(
      "この supabase-js では OAuth 2.1 Server API が利用できません。SDK のバージョンを確認してください。",
    );
  }
  return auth.oauth;
}

/**
 * authorization_id として受け付けてよい値かを判定する（値の書き換えはしない）。
 *
 * SDK（auth-js 2.120.0）は authorization_id をエンコードせずに
 * `${url}/oauth/authorizations/${authorizationId}` のように URL パスへ埋め込む。
 * SDK・型定義に形式（UUID 等）や長さの規定はないため、形式は決めつけず、
 * パス構造を変えうる値だけを拒否する保守的な検証にとどめる。
 *
 * 拒否するもの:
 * - 文字列以外・空文字
 * - `/` `?` `#` `%` `\`（パス区切り・クエリ・フラグメント・エンコード済み文字）
 * - 空白文字と制御文字（URL 解析で除去・変換されうるため）
 * - `.` と `..` だけの値（URL 解析でドットセグメントとして解決されるため）
 *
 * 長さの上限は、SDK・型定義に根拠となる規定が見つからないため設けていない。
 */
export function isValidAuthorizationId(value: unknown): value is string {
  if (typeof value !== "string" || value === "") return false;
  if (value === "." || value === "..") return false;
  return !/[/?#%\\\s\u0000-\u001f\u007f]/.test(value);
}

/**
 * 認可要求が、現在ログイン中のユーザーのものかを判定する。
 * ユーザー情報が欠けている・形式が想定外の場合は一致しないものとして扱う
 * （SDK の型では user.id は必須のため、欠けていれば異常なレスポンスとみなす）。
 */
export function isAuthorizationForUser(
  details: OAuthAuthorizationDetails,
  userId: string,
): boolean {
  const ownerId = details.user?.id;
  return typeof ownerId === "string" && ownerId !== "" && ownerId === userId;
}

/** 同意が必要な詳細（authorization_id を含む）かどうかを判定する。 */
export function isAuthorizationDetails(
  data: OAuthAuthorizationDetails | OAuthRedirect | null,
): data is OAuthAuthorizationDetails {
  return data != null && "authorization_id" in data;
}
