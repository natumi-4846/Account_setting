"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Alert } from "./Alert";
import { Spinner } from "./Spinner";

/**
 * ログアウトボタン。
 * ブラウザ側でセッションを破棄したあと、サーバー側の状態を再取得する。
 * signOut() が失敗した場合はログアウト成功と誤認させず、エラーを表示する
 * （セッションが残っている可能性があるため、画面遷移はしない）。
 */
export function SignOutButton() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSignOut() {
    if (loading) return;
    setLoading(true);
    setError(null);

    try {
      const supabase = createClient();
      const { error: signOutError } = await supabase.auth.signOut();

      if (signOutError) {
        // 失敗時はセッションが残っている可能性がある。遷移せずに通知する。
        setError(
          "ログアウトに失敗しました。通信環境を確認して、もう一度お試しください。",
        );
        setLoading(false);
        return;
      }

      // 成功時のみ遷移し、サーバー側の状態を再取得する。
      router.replace("/login");
      router.refresh();
    } catch {
      setError(
        "ログアウト処理中にエラーが発生しました。もう一度お試しください。",
      );
      setLoading(false);
    }
  }

  return (
    <div className="space-y-3">
      {error ? <Alert variant="error">{error}</Alert> : null}
      <button
        type="button"
        onClick={handleSignOut}
        disabled={loading}
        className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-slate-400 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {loading ? <Spinner /> : null}
        ログアウト
      </button>
    </div>
  );
}
