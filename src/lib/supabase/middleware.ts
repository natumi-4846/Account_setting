import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseEnv } from "./env";

/**
 * セッション Cookie を更新する middleware ヘルパー。
 *
 * ここではリダイレクトを一切行わない。
 * 特に /oauth/consent は未ログインでも到達できる必要があり、
 * ここでログイン画面へ強制リダイレクトすると OAuth フローが途切れてしまう。
 * 認証が必要な画面の保護は、各ページ側（サーバー側）で判定する。
 */
export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  const { url, publishableKey } = getSupabaseEnv();

  const supabase = createServerClient(url, publishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value),
        );
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options),
        );
      },
    },
  });

  // getClaims() を呼ぶことでトークンの検証とセッション更新が行われる。
  await supabase.auth.getClaims();

  return supabaseResponse;
}
