import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  getOAuthApi,
  isAuthorizationDetails,
  isAuthorizationForUser,
  isValidAuthorizationId,
} from "@/lib/supabase/oauth";
import {
  isSafeExternalRedirect,
  isTrustedRequestOrigin,
} from "@/lib/safe-redirect";

/**
 * OAuth 同意画面の決定（許可／拒否）を処理する Route Handler。
 *
 * - CSRF 対策として Origin（なければ Referer）が自サイトと一致するか検証する。
 * - authorization_id と decision をフォームから受け取る。
 * - サーバー側でログイン状態を再検証する（未ログインなら承認しない）。
 * - decision に応じて approveAuthorization / denyAuthorization を呼び、
 *   返却された redirect_url を検証したうえでブラウザをリダイレクトさせる。
 */
export async function POST(request: NextRequest) {
  const origin = request.nextUrl.origin;

  // CSRF 対策：クロスサイトからの状態変更 POST を拒否する。
  // Origin ヘッダは JS から偽装できないため、これで十分（追加トークンは導入しない）。
  if (
    !isTrustedRequestOrigin(
      request.headers.get("origin"),
      request.headers.get("referer"),
      origin,
    )
  ) {
    return new NextResponse("Forbidden", { status: 403 });
  }

  const formData = await request.formData();
  const authorizationId = formData.get("authorization_id");
  const decision = formData.get("decision");

  // 入力検証：authorization_id は必須かつ形式チェック済みの値のみ、
  // decision は approve / deny のみ許可。
  // 不正な authorization_id では Supabase SDK を一切呼び出さず、値も引き回さない。
  if (!isValidAuthorizationId(authorizationId)) {
    return NextResponse.redirect(
      new URL("/oauth/consent?error=invalid_request", origin),
      303,
    );
  }
  if (decision !== "approve" && decision !== "deny") {
    return NextResponse.redirect(
      new URL(
        `/oauth/consent?authorization_id=${encodeURIComponent(
          authorizationId,
        )}&error=invalid_request`,
        origin,
      ),
      303,
    );
  }

  const supabase = await createClient();

  // ログイン状態をサーバー側で再検証する。未ログインなら承認・拒否とも実行しない。
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    const back = `/oauth/consent?authorization_id=${encodeURIComponent(
      authorizationId,
    )}`;
    return NextResponse.redirect(
      new URL(`/login?redirect=${encodeURIComponent(back)}`, origin),
      303,
    );
  }

  const oauth = getOAuthApi(supabase);

  // 本人照合：承認・拒否の前に認可要求の詳細を取得し、
  // 現在のログインユーザーのものであることを確認する。
  const consentPage = `/oauth/consent?authorization_id=${encodeURIComponent(
    authorizationId,
  )}`;
  const { data: details, error: detailsError } =
    await oauth.getAuthorizationDetails(authorizationId);
  if (detailsError || !details) {
    return NextResponse.redirect(
      new URL(`${consentPage}&error=${decision}_failed`, origin),
      303,
    );
  }
  // 同意済み（redirect_url のみ返る）場合はここで承認・拒否しない。
  // 同意画面側で redirect_url を検証して遷移させる。
  if (!isAuthorizationDetails(details)) {
    return NextResponse.redirect(new URL(consentPage, origin), 303);
  }
  if (!isAuthorizationForUser(details, user.id)) {
    return NextResponse.redirect(
      new URL(`${consentPage}&error=user_mismatch`, origin),
      303,
    );
  }

  const { data, error } =
    decision === "approve"
      ? await oauth.approveAuthorization(authorizationId)
      : await oauth.denyAuthorization(authorizationId);

  // エラー時は勝手に承認扱いにせず、同意画面へ戻してエラーを表示する。
  if (error || !data?.redirect_url) {
    return NextResponse.redirect(
      new URL(
        `/oauth/consent?authorization_id=${encodeURIComponent(
          authorizationId,
        )}&error=${decision === "approve" ? "approve_failed" : "deny_failed"}`,
        origin,
      ),
      303,
    );
  }

  // 返却された redirect_url を検証する（無条件には信用しない）。
  // 絶対 URL かつ https（開発環境のみ http 許可）でなければ安全側に倒す。
  // 値の再構築はせず、問題なければ元の値をそのまま使う。
  const allowInsecureHttp = process.env.NODE_ENV !== "production";
  if (!isSafeExternalRedirect(data.redirect_url, { allowInsecureHttp })) {
    return NextResponse.redirect(
      new URL(
        `/oauth/consent?authorization_id=${encodeURIComponent(
          authorizationId,
        )}&error=invalid_redirect`,
        origin,
      ),
      303,
    );
  }

  // 連携元から指定された redirect_url（外部 URL）へ遷移する。
  return NextResponse.redirect(data.redirect_url, 303);
}
