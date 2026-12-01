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

/** 同意が必要な詳細（authorization_id を含む）かどうかを判定する。 */
export function isAuthorizationDetails(
  data: OAuthAuthorizationDetails | OAuthRedirect | null,
): data is OAuthAuthorizationDetails {
  return data != null && "authorization_id" in data;
}
