import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { getSupabaseEnv } from "./env";

/**
 * サーバー（Server Component / Route Handler）用の Supabase クライアント。
 *
 * Publishable key のみを使用する。ユーザーのセッションは Cookie 経由で
 * サーバー側でも検証されるため、クライアントの自己申告に依存しない。
 */
export async function createClient() {
  const cookieStore = await cookies();
  const { url, publishableKey } = getSupabaseEnv();

  return createServerClient(url, publishableKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Server Component から呼ばれた場合は set できないことがある。
          // セッション更新は middleware が担当するため、ここでは無視してよい。
        }
      },
    },
  });
}
