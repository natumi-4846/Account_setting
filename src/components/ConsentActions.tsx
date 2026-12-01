"use client";

import { useState } from "react";
import { Spinner } from "./Spinner";

/**
 * 「許可」「拒否」ボタン。
 *
 * ネイティブのフォーム送信で /api/oauth/decision に POST し、
 * サーバー側でブラウザを連携元の redirect_url へリダイレクトさせる。
 * （fetch ではなくフルページ送信にして外部へのリダイレクトを確実に辿らせる）
 */
export function ConsentActions({
  authorizationId,
}: {
  authorizationId: string;
}) {
  const [pending, setPending] = useState<"approve" | "deny" | null>(null);

  return (
    <form
      method="post"
      action="/api/oauth/decision"
      onSubmit={(e) => {
        // 二重送信の防止：すでに送信中なら送信をキャンセルする。
        if (pending !== null) {
          e.preventDefault();
          return;
        }
        const decision = (
          (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null
        )?.value as "approve" | "deny" | undefined;
        setPending(decision ?? "approve");
      }}
      className="flex flex-col gap-3 sm:flex-row-reverse"
    >
      <input type="hidden" name="authorization_id" value={authorizationId} />

      <button
        type="submit"
        name="decision"
        value="approve"
        disabled={pending !== null}
        className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-400 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {pending === "approve" ? <Spinner /> : null}
        許可する
      </button>

      <button
        type="submit"
        name="decision"
        value="deny"
        disabled={pending !== null}
        className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-slate-400 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {pending === "deny" ? <Spinner /> : null}
        拒否する
      </button>
    </form>
  );
}
