import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { sanitizeInternalPath } from "@/lib/safe-redirect";
import { AuthCard } from "@/components/AuthCard";
import { LoginForm } from "@/components/LoginForm";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ redirect?: string }>;
}) {
  const { redirect: rawRedirect } = await searchParams;
  const redirectTo = sanitizeInternalPath(rawRedirect, "/");

  // すでにログイン済みなら戻り先へ送る。
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user) {
    redirect(redirectTo);
  }

  return (
    <AuthCard
      title="ログイン"
      description="メールアドレスとパスワードでログインします。"
      footer={
        <Link href="/" className="font-medium text-slate-700 underline">
          トップへ戻る
        </Link>
      }
    >
      <LoginForm redirectTo={redirectTo} />
    </AuthCard>
  );
}
