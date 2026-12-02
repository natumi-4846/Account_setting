import { describe, expect, it } from "vitest";
import {
  isAuthorizationForUser,
  isValidAuthorizationId,
  type OAuthAuthorizationDetails,
} from "@/lib/supabase/oauth";

/**
 * SDK（auth-js 2.120.0）と同じ組み立て方で URL を作る。
 * SDK は authorization_id をエンコードせずにパスへ埋め込む。
 */
const SDK_BASE = "https://project.supabase.example/auth/v1";
function sdkPath(authorizationId: string): string {
  return new URL(`${SDK_BASE}/oauth/authorizations/${authorizationId}/consent`)
    .pathname;
}

describe("isValidAuthorizationId", () => {
  it.each([
    ["UUID 形式", "6f1c2b3a-4d5e-4f60-8a7b-9c0d1e2f3a4b"],
    ["英数字", "abcDEF123"],
    ["記号（- _ . ~）を含む", "a-b_c.d~e"],
    ["ドットを含むがドットだけではない", "..."],
  ])("正常な値（%s）は受け付ける", (_label, value) => {
    expect(isValidAuthorizationId(value)).toBe(true);
  });

  it.each([
    ["空文字", ""],
    ["スラッシュ", "abc/def"],
    ["パス遡り", "../../admin"],
    ["クエリ", "abc?x=1"],
    ["フラグメント", "abc#frag"],
    ["パーセント（エンコード済み文字）", "abc%2F..%2F"],
    ["バックスラッシュ", "abc\\def"],
    ["半角スペース", "abc def"],
    ["タブ", "abc\tdef"],
    ["改行", "abc\ndef"],
    ["全角スペース", "abc　def"],
    ["ノーブレークスペース", "abc def"],
    ["NUL 文字", "abc\u0000def"],
    ["DEL 文字", "abc\u007fdef"],
    ["ドット1つ", "."],
    ["ドット2つ", ".."],
  ])("不正な値（%s）は拒否する", (_label, value) => {
    expect(isValidAuthorizationId(value)).toBe(false);
  });

  it.each([
    ["undefined", undefined],
    ["null", null],
    ["数値", 123],
    ["配列（クエリの重複指定）", ["a", "b"]],
    ["オブジェクト", { id: "abc" }],
  ])("文字列以外（%s）は拒否する", (_label, value) => {
    expect(isValidAuthorizationId(value)).toBe(false);
  });

  it("受け付けた値は SDK の URL に埋め込んでもパス構造が変わらない", () => {
    const expectedSegments = sdkPath("x").split("/").length;
    // 印字可能な ASCII 1 文字を前後に挟んだ値をすべて試す。
    for (let code = 0x20; code <= 0x7e; code++) {
      const ch = String.fromCharCode(code);
      for (const value of [ch, `a${ch}b`, `${ch}${ch}`]) {
        if (!isValidAuthorizationId(value)) continue;
        const path = sdkPath(value);
        expect(path.startsWith("/auth/v1/oauth/authorizations/")).toBe(true);
        expect(path.endsWith("/consent")).toBe(true);
        expect(path.split("/").length).toBe(expectedSegments);
      }
    }
  });

  it("拒否される代表例は、実際にパス構造を変えてしまう値である", () => {
    expect(sdkPath("..")).toBe("/auth/v1/oauth/consent");
    expect(sdkPath("a/b")).not.toMatch(/^\/auth\/v1\/oauth\/authorizations\/[^/]+\/consent$/);
    expect(sdkPath("a?b")).toBe("/auth/v1/oauth/authorizations/a");
    expect(sdkPath("a#b")).toBe("/auth/v1/oauth/authorizations/a");
  });
});

describe("isAuthorizationForUser", () => {
  const base: OAuthAuthorizationDetails = {
    authorization_id: "auth-1",
    client: { name: "Test App" },
    redirect_uri: "https://app.example/callback",
    scope: "openid",
  };

  it("認可要求のユーザーとログインユーザーが一致すれば true", () => {
    expect(
      isAuthorizationForUser({ ...base, user: { id: "user-1" } }, "user-1"),
    ).toBe(true);
  });

  it("一致しなければ false", () => {
    expect(
      isAuthorizationForUser({ ...base, user: { id: "user-2" } }, "user-1"),
    ).toBe(false);
  });

  it.each([
    ["user が無い", base],
    ["user.id が無い", { ...base, user: {} }],
    ["user.id が空文字", { ...base, user: { id: "" } }],
    ["user.id が文字列以外", { ...base, user: { id: 1 } }],
  ])("ユーザー情報が想定外（%s）なら false", (_label, details) => {
    expect(isAuthorizationForUser(details, "user-1")).toBe(false);
  });

  it("ログインユーザー ID が空文字でも、空の user.id とは一致させない", () => {
    expect(isAuthorizationForUser({ ...base, user: { id: "" } }, "")).toBe(
      false,
    );
  });
});
