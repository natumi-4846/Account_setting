import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/**
 * /api/oauth/decision の振る舞いテスト。
 *
 * モックの境界：`@/lib/supabase/server` の createClient だけを差し替え、
 * Supabase クライアント（auth.getUser と auth.oauth.*）を偽物にする。
 * Route Handler・入力検証・Origin 検証・redirect_url 検証は本物のコードを使う。
 * 実際の Supabase には接続しない。
 */

const supabaseMock = {
  auth: {
    getUser: vi.fn(),
    oauth: {
      getAuthorizationDetails: vi.fn(),
      approveAuthorization: vi.fn(),
      denyAuthorization: vi.fn(),
    },
  },
};
const createClientMock = vi.fn(async () => supabaseMock);

vi.mock("@/lib/supabase/server", () => ({
  createClient: () => createClientMock(),
}));

const { POST } = await import("@/app/api/oauth/decision/route");

const ORIGIN = "http://localhost:3000";
const AUTH_ID = "6f1c2b3a-4d5e-4f60-8a7b-9c0d1e2f3a4b";
const USER_ID = "11111111-2222-4333-8444-555555555555";
const APPROVED_URL = "https://app.example/callback?code=abc&state=xyz";
const DENIED_URL =
  "https://app.example/callback?error=access_denied&state=xyz";

function makeRequest(
  fields: Record<string, string>,
  headers: Record<string, string> = { origin: ORIGIN },
): NextRequest {
  const body = new FormData();
  for (const [key, value] of Object.entries(fields)) body.append(key, value);
  return new NextRequest(`${ORIGIN}/api/oauth/decision`, {
    method: "POST",
    headers,
    body,
  });
}

function details(userId: string | null = USER_ID) {
  return {
    authorization_id: AUTH_ID,
    client: { id: "client-1", name: "Test App" },
    redirect_uri: "https://app.example/callback",
    scope: "openid email",
    ...(userId === null ? {} : { user: { id: userId, email: "u@example.com" } }),
  };
}

function location(res: Response): string {
  return res.headers.get("location") ?? "";
}

const { getUser } = supabaseMock.auth;
const { getAuthorizationDetails, approveAuthorization, denyAuthorization } =
  supabaseMock.auth.oauth;

beforeEach(() => {
  vi.clearAllMocks();
  getUser.mockResolvedValue({ data: { user: { id: USER_ID } }, error: null });
  getAuthorizationDetails.mockResolvedValue({ data: details(), error: null });
  approveAuthorization.mockResolvedValue({
    data: { redirect_url: APPROVED_URL },
    error: null,
  });
  denyAuthorization.mockResolvedValue({
    data: { redirect_url: DENIED_URL },
    error: null,
  });
});

describe("POST /api/oauth/decision", () => {
  it("許可：本人確認のうえ approveAuthorization を呼び、redirect_url へ 303 で遷移する", async () => {
    const res = await POST(
      makeRequest({ authorization_id: AUTH_ID, decision: "approve" }),
    );

    expect(res.status).toBe(303);
    expect(location(res)).toBe(APPROVED_URL);
    expect(getAuthorizationDetails).toHaveBeenCalledWith(AUTH_ID);
    expect(approveAuthorization).toHaveBeenCalledTimes(1);
    expect(approveAuthorization).toHaveBeenCalledWith(AUTH_ID);
    expect(denyAuthorization).not.toHaveBeenCalled();
  });

  it("拒否：denyAuthorization を呼び、redirect_url へ遷移する（承認はしない）", async () => {
    const res = await POST(
      makeRequest({ authorization_id: AUTH_ID, decision: "deny" }),
    );

    expect(res.status).toBe(303);
    expect(location(res)).toBe(DENIED_URL);
    expect(denyAuthorization).toHaveBeenCalledWith(AUTH_ID);
    expect(approveAuthorization).not.toHaveBeenCalled();
  });

  it("未認証：ログイン画面へ誘導し、OAuth API は呼ばない", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: null });

    const res = await POST(
      makeRequest({ authorization_id: AUTH_ID, decision: "approve" }),
    );

    expect(res.status).toBe(303);
    const url = new URL(location(res));
    expect(url.pathname).toBe("/login");
    expect(url.searchParams.get("redirect")).toBe(
      `/oauth/consent?authorization_id=${AUTH_ID}`,
    );
    expect(getAuthorizationDetails).not.toHaveBeenCalled();
    expect(approveAuthorization).not.toHaveBeenCalled();
    expect(denyAuthorization).not.toHaveBeenCalled();
  });

  it.each([
    ["Origin が別サイト", { origin: "https://evil.example" }],
    ["Origin なし・Referer が別サイト", { referer: "https://evil.example/x" }],
    ["Origin も Referer もない", {} as Record<string, string>],
  ])("Origin 不一致（%s）：403 を返し、Supabase を一切呼ばない", async (_label, headers) => {
    const res = await POST(
      makeRequest({ authorization_id: AUTH_ID, decision: "approve" }, headers),
    );

    expect(res.status).toBe(403);
    expect(createClientMock).not.toHaveBeenCalled();
    expect(approveAuthorization).not.toHaveBeenCalled();
  });

  it("Origin なし・Referer が自サイトなら処理を続ける", async () => {
    const res = await POST(
      makeRequest(
        { authorization_id: AUTH_ID, decision: "approve" },
        { referer: `${ORIGIN}/oauth/consent?authorization_id=${AUTH_ID}` },
      ),
    );

    expect(location(res)).toBe(APPROVED_URL);
  });

  it.each([
    ["空文字", ""],
    ["パス遡り", "../../user"],
    ["クエリ混入", "abc?x=1"],
    ["フラグメント混入", "abc#x"],
    ["パーセント", "abc%2F"],
    ["バックスラッシュ", "abc\\def"],
    ["空白", "abc def"],
    ["ドット2つ", ".."],
  ])("不正な authorization_id（%s）：Supabase を一切呼ばず、値を引き回さない", async (_label, value) => {
    const res = await POST(
      makeRequest({ authorization_id: value, decision: "approve" }),
    );

    expect(res.status).toBe(303);
    const url = new URL(location(res));
    expect(url.pathname).toBe("/oauth/consent");
    expect(url.searchParams.get("error")).toBe("invalid_request");
    expect(url.searchParams.has("authorization_id")).toBe(false);
    expect(createClientMock).not.toHaveBeenCalled();
    expect(approveAuthorization).not.toHaveBeenCalled();
    expect(denyAuthorization).not.toHaveBeenCalled();
  });

  it("authorization_id が送られていない：Supabase を呼ばない", async () => {
    const res = await POST(makeRequest({ decision: "approve" }));

    expect(new URL(location(res)).searchParams.get("error")).toBe(
      "invalid_request",
    );
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("decision が approve / deny 以外：承認も拒否もしない", async () => {
    const res = await POST(
      makeRequest({ authorization_id: AUTH_ID, decision: "maybe" }),
    );

    expect(new URL(location(res)).searchParams.get("error")).toBe(
      "invalid_request",
    );
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("本人照合失敗（別ユーザーの認可要求）：承認も拒否もしない", async () => {
    getAuthorizationDetails.mockResolvedValue({
      data: details("99999999-0000-4000-8000-000000000000"),
      error: null,
    });

    for (const decision of ["approve", "deny"]) {
      const res = await POST(
        makeRequest({ authorization_id: AUTH_ID, decision }),
      );
      expect(new URL(location(res)).searchParams.get("error")).toBe(
        "user_mismatch",
      );
    }
    expect(approveAuthorization).not.toHaveBeenCalled();
    expect(denyAuthorization).not.toHaveBeenCalled();
  });

  it("本人照合失敗（レスポンスに user が無い）：承認しない", async () => {
    getAuthorizationDetails.mockResolvedValue({
      data: details(null),
      error: null,
    });

    const res = await POST(
      makeRequest({ authorization_id: AUTH_ID, decision: "approve" }),
    );

    expect(new URL(location(res)).searchParams.get("error")).toBe(
      "user_mismatch",
    );
    expect(approveAuthorization).not.toHaveBeenCalled();
  });

  it("認可要求の取得に失敗：承認しない", async () => {
    getAuthorizationDetails.mockResolvedValue({
      data: null,
      error: { message: "not found" },
    });

    const res = await POST(
      makeRequest({ authorization_id: AUTH_ID, decision: "approve" }),
    );

    expect(new URL(location(res)).searchParams.get("error")).toBe(
      "approve_failed",
    );
    expect(approveAuthorization).not.toHaveBeenCalled();
  });

  it("同意済み（redirect_url のみ返る）：ここでは承認・拒否せず同意画面へ戻す", async () => {
    getAuthorizationDetails.mockResolvedValue({
      data: { redirect_url: APPROVED_URL },
      error: null,
    });

    const res = await POST(
      makeRequest({ authorization_id: AUTH_ID, decision: "approve" }),
    );

    const url = new URL(location(res));
    expect(url.pathname).toBe("/oauth/consent");
    expect(url.searchParams.get("authorization_id")).toBe(AUTH_ID);
    expect(approveAuthorization).not.toHaveBeenCalled();
  });

  it.each(["approve", "deny"] as const)(
    "SDK エラー（%s）：承認扱いにせず、同意画面へエラーで戻す",
    async (decision) => {
      const fn =
        decision === "approve" ? approveAuthorization : denyAuthorization;
      fn.mockResolvedValue({ data: null, error: { message: "boom" } });

      const res = await POST(
        makeRequest({ authorization_id: AUTH_ID, decision }),
      );

      const url = new URL(location(res));
      expect(url.origin).toBe(ORIGIN);
      expect(url.pathname).toBe("/oauth/consent");
      expect(url.searchParams.get("error")).toBe(`${decision}_failed`);
    },
  );

  it("SDK が redirect_url を返さない：承認扱いにしない", async () => {
    approveAuthorization.mockResolvedValue({ data: {}, error: null });

    const res = await POST(
      makeRequest({ authorization_id: AUTH_ID, decision: "approve" }),
    );

    expect(new URL(location(res)).searchParams.get("error")).toBe(
      "approve_failed",
    );
  });

  it.each([
    ["javascript スキーム", "javascript:alert(1)"],
    ["相対パス", "/somewhere"],
  ])("SDK が安全でない redirect_url（%s）を返したら遷移しない", async (_label, bad) => {
    approveAuthorization.mockResolvedValue({
      data: { redirect_url: bad },
      error: null,
    });

    const res = await POST(
      makeRequest({ authorization_id: AUTH_ID, decision: "approve" }),
    );

    const url = new URL(location(res));
    expect(url.origin).toBe(ORIGIN);
    expect(url.searchParams.get("error")).toBe("invalid_redirect");
  });

  it("二重送信：2回目を Supabase が拒否した場合、2回目は承認扱いにならずエラーで戻す", async () => {
    // 1回目は成功、2回目は使用済みとして Supabase がエラーを返す想定。
    approveAuthorization
      .mockResolvedValueOnce({ data: { redirect_url: APPROVED_URL }, error: null })
      .mockResolvedValueOnce({
        data: null,
        error: { message: "authorization already processed" },
      });

    const first = await POST(
      makeRequest({ authorization_id: AUTH_ID, decision: "approve" }),
    );
    const second = await POST(
      makeRequest({ authorization_id: AUTH_ID, decision: "approve" }),
    );

    expect(location(first)).toBe(APPROVED_URL);
    const url = new URL(location(second));
    expect(url.origin).toBe(ORIGIN);
    expect(url.searchParams.get("error")).toBe("approve_failed");
  });

  it("二重送信：2回目の時点で同意済みになっていれば、承認を再実行しない", async () => {
    getAuthorizationDetails
      .mockResolvedValueOnce({ data: details(), error: null })
      .mockResolvedValueOnce({ data: { redirect_url: APPROVED_URL }, error: null });

    await POST(makeRequest({ authorization_id: AUTH_ID, decision: "approve" }));
    const second = await POST(
      makeRequest({ authorization_id: AUTH_ID, decision: "approve" }),
    );

    expect(approveAuthorization).toHaveBeenCalledTimes(1);
    expect(new URL(location(second)).pathname).toBe("/oauth/consent");
  });
});
