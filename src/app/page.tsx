import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { SignOutButton } from "@/components/SignOutButton";
import { AuthCard } from "@/components/AuthCard";

export default async function HomePage() {
  const supabase = await createClient();

  // getUser() は Supabase Auth サーバーに問い合わせてトークンを検証する。
  // Cookie の自己申告をそのまま信用しない。
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return (
      <AuthCard
        title="Account"
        description="共通アカウント・認証基盤"
        footer={
          <Link href="/login" className="font-medium text-slate-700 underline">
            ログイン画面へ
          </Link>
        }
      >
        <p className="text-center text-sm text-slate-500">
          現在ログインしていません。
        </p>
      </AuthCard>
    );
  }

  return (
    <AuthCard title="Account" description="ログイン済み">
      <dl className="space-y-3 text-sm">
        <div className="flex items-center justify-between gap-4">
          <dt className="text-slate-500">メールアドレス</dt>
          <dd className="font-medium text-slate-900 break-all">
            {user.email}
          </dd>
        </div>
        <div className="flex items-center justify-between gap-4">
          <dt className="text-slate-500">ユーザー ID</dt>
          <dd className="font-mono text-xs text-slate-500 break-all">
            {user.id}
          </dd>
        </div>
      </dl>

      <div className="mt-6">
        <SignOutButton />
      </div>
    </AuthCard>
  );
}
