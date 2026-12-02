import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  getOAuthApi,
  isAuthorizationDetails,
  isAuthorizationForUser,
  isValidAuthorizationId,
} from "@/lib/supabase/oauth";
import { isSafeExternalRedirect } from "@/lib/safe-redirect";
import { AuthCard } from "@/components/AuthCard";
import { Alert } from "@/components/Alert";
import { ConsentActions } from "@/components/ConsentActions";

export const dynamic = "force-dynamic";

export default async function OAuthConsentPage({
  searchParams,
}: {
  searchParams: Promise<{
    authorization_id?: string | string[];
    error?: string | string[];
  }>;
}) {
  const { authorization_id: authorizationId, error: decisionError } =
    await searchParams;

  // authorization_id が無ければ処理しない（推測・改変を避け、勝手に承認しない）。
  if (!authorizationId) {
    return (
      <AuthCard title="認可リクエスト">
        <Alert variant="error">
          認可リクエストが見つかりません（authorization_id がありません）。
          連携元のアプリケーションからやり直してください。
        </Alert>
      </AuthCard>
    );
  }

  // 形式が不正な値では Supabase SDK を呼び出さない（値の書き換えもしない）。
  if (!isValidAuthorizationId(authorizationId)) {
    return (
      <AuthCard title="認可リクエスト">
        <Alert variant="error">
          認可リクエストの形式が正しくありません。連携元のアプリケーションからやり直してください。
        </Alert>
      </AuthCard>
    );
  }

  const supabase = await createClient();

  // ログイン状態をサーバー側で検証する。
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // 未ログインならログイン画面へ。認証後にこの同意画面（同じ authorization_id）へ戻す。
  if (!user) {
    const back = `/oauth/consent?authorization_id=${encodeURIComponent(
      authorizationId,
    )}`;
    redirect(`/login?redirect=${encodeURIComponent(back)}`);
  }

  // 認可要求の詳細を取得する。
  const oauth = getOAuthApi(supabase);
  const { data, error } = await oauth.getAuthorizationDetails(authorizationId);

  if (error || !data) {
    return (
      <AuthCard title="認可リクエスト">
        <Alert variant="error">
          認可リクエストの取得に失敗しました。リクエストが無効か、有効期限が切れている可能性があります。
        </Alert>
      </AuthCard>
    );
  }

  // すでに同意済みの場合は、返却された redirect_url へ遷移する。
  // ただし無条件には信用せず、安全な外部 URL か検証してから遷移する。
  if (!isAuthorizationDetails(data)) {
    const allowInsecureHttp = process.env.NODE_ENV !== "production";
    if (!isSafeExternalRedirect(data.redirect_url, { allowInsecureHttp })) {
      return (
        <AuthCard title="認可リクエスト">
          <Alert variant="error">
            リダイレクト先が無効なため、処理を中断しました。連携元のアプリケーションからやり直してください。
          </Alert>
        </AuthCard>
      );
    }
    redirect(data.redirect_url);
  }

  // 本人照合：認可要求のユーザーが現在のログインユーザーと一致しなければ、
  // 許可・拒否ボタンを表示せず処理を止める。
  if (!isAuthorizationForUser(data, user.id)) {
    return (
      <AuthCard title="認可リクエスト">
        <Alert variant="error">
          この認可リクエストは、現在ログイン中のアカウントのものではありません。処理を中断しました。
        </Alert>
      </AuthCard>
    );
  }

  const clientName = data.client?.name?.trim() || "不明なアプリケーション";
  const scopes = data.scope
    ? data.scope.split(/\s+/).filter(Boolean)
    : [];

  return (
    <AuthCard
      title="アクセスの許可"
      description={
        <>
          <span className="font-medium text-slate-700">{clientName}</span>{" "}
          が、あなたの Account へのアクセスを求めています。
        </>
      }
    >
      <div className="space-y-5">
        {decisionError ? (
          <Alert variant="error">
            前回の処理を完了できませんでした。もう一度お試しください。
          </Alert>
        ) : null}

        <dl className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm">
          <div>
            <dt className="text-slate-500">アプリケーション</dt>
            <dd className="mt-0.5 font-medium text-slate-900 break-all">
              {clientName}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">リダイレクト先</dt>
            <dd className="mt-0.5 font-mono text-xs text-slate-600 break-all">
              {data.redirect_uri}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">ログイン中のアカウント</dt>
            <dd className="mt-0.5 font-medium text-slate-900 break-all">
              {user.email}
            </dd>
          </div>
        </dl>

        <div>
          <p className="mb-2 text-sm font-medium text-slate-700">
            要求されている権限（スコープ）
          </p>
          {scopes.length > 0 ? (
            <ul className="flex flex-wrap gap-2">
              {scopes.map((scope) => (
                <li
                  key={scope}
                  className="rounded-full border border-slate-200 bg-white px-3 py-1 font-mono text-xs text-slate-700"
                >
                  {scope}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-500">
              追加のスコープは要求されていません。
            </p>
          )}
        </div>

        <ConsentActions authorizationId={data.authorization_id} />

        <p className="text-center text-xs text-slate-400">
          「許可」すると、上記の情報へのアクセスがこのアプリケーションに付与されます。
        </p>
      </div>
    </AuthCard>
  );
}
