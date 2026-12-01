/**
 * 公開環境変数の読み取りと検証。
 *
 * ここで参照してよいのは Publishable key のみ。
 * Secret key / service_role key は決して読み込まない（フロントへ流出させない）。
 */

function readRequired(name: string, value: string | undefined): string {
  if (!value || value.trim() === "") {
    throw new Error(
      `環境変数 ${name} が設定されていません。.env.example を参考に .env.local を作成してください。`,
    );
  }
  return value;
}

export function getSupabaseEnv(): {
  url: string;
  publishableKey: string;
} {
  return {
    url: readRequired(
      "NEXT_PUBLIC_SUPABASE_URL",
      process.env.NEXT_PUBLIC_SUPABASE_URL,
    ),
    publishableKey: readRequired(
      "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    ),
  };
}
