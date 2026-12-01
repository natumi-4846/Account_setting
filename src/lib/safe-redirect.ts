/**
 * オープンリダイレクト対策。
 *
 * ログイン後の戻り先として許可するのは「同一オリジン内の絶対パス」のみ。
 * 外部 URL（http://... や //evil.com など）やプロトコル相対 URL は拒否し、
 * 安全なフォールバック先へ倒す。
 */
export function sanitizeInternalPath(
  value: string | null | undefined,
  fallback = "/",
): string {
  if (!value) return fallback;

  // 単一スラッシュ始まり、かつ "//"（プロトコル相対）や "/\" でないこと。
  if (!value.startsWith("/")) return fallback;
  if (value.startsWith("//") || value.startsWith("/\\")) return fallback;

  // 念のため URL として解釈し、別オリジンへ化けないことを確認する。
  try {
    const parsed = new URL(value, "http://localhost");
    if (parsed.origin !== "http://localhost") return fallback;
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallback;
  }
}

/**
 * CSRF 対策：状態変更を伴う POST が、自サイト由来かどうかを判定する。
 *
 * ブラウザが付与する `Origin` ヘッダは JavaScript から偽装できないため、
 * これが自オリジンと一致することの確認で、クロスサイトからの POST を弾ける。
 * `Origin` が無い場合のみ `Referer` のオリジンで代替判定する。
 * どちらも無い場合は、安全側に倒して拒否する。
 */
export function isTrustedRequestOrigin(
  originHeader: string | null | undefined,
  refererHeader: string | null | undefined,
  expectedOrigin: string,
): boolean {
  if (originHeader) {
    return originHeader === expectedOrigin;
  }
  if (refererHeader) {
    try {
      return new URL(refererHeader).origin === expectedOrigin;
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * OAuth の redirect_url（Supabase SDK が返す外部 URL）として安全かを判定する。
 *
 * - 絶対 URL として解釈できること（相対 URL は不可）。
 * - スキームは https のみ許可。開発環境に限り http も許可する。
 * - 値の再構築はしない（判定のみ。利用側は元の値をそのまま使う）。
 */
export function isSafeExternalRedirect(
  value: string | null | undefined,
  options: { allowInsecureHttp?: boolean } = {},
): boolean {
  if (!value) return false;
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return false;
  }
  if (parsed.protocol === "https:") return true;
  if (parsed.protocol === "http:" && options.allowInsecureHttp === true) {
    return true;
  }
  return false;
}
