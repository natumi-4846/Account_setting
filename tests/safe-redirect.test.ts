import { describe, expect, it } from "vitest";
import {
  isSafeExternalRedirect,
  isTrustedRequestOrigin,
  sanitizeInternalPath,
} from "@/lib/safe-redirect";

describe("sanitizeInternalPath", () => {
  it("同一オリジン内の絶対パスはそのまま返す", () => {
    expect(sanitizeInternalPath("/")).toBe("/");
    expect(sanitizeInternalPath("/oauth/consent")).toBe("/oauth/consent");
    expect(
      sanitizeInternalPath("/oauth/consent?authorization_id=abc#top"),
    ).toBe("/oauth/consent?authorization_id=abc#top");
  });

  it("値が無いときはフォールバック先を返す", () => {
    expect(sanitizeInternalPath(undefined)).toBe("/");
    expect(sanitizeInternalPath(null)).toBe("/");
    expect(sanitizeInternalPath("")).toBe("/");
    expect(sanitizeInternalPath(null, "/login")).toBe("/login");
  });

  it.each([
    ["絶対 URL", "https://evil.example/"],
    ["http の絶対 URL", "http://evil.example/path"],
    ["プロトコル相対 URL", "//evil.example/"],
    ["バックスラッシュ始まり", "/\\evil.example"],
    ["スラッシュで始まらない相対パス", "oauth/consent"],
    ["javascript スキーム", "javascript:alert(1)"],
  ])("外部へ向かう値（%s）はフォールバック先へ倒す", (_label, value) => {
    expect(sanitizeInternalPath(value, "/safe")).toBe("/safe");
  });

  it("ドットセグメントは正規化され、オリジンの外へは出ない", () => {
    expect(sanitizeInternalPath("/a/../b")).toBe("/b");
    expect(sanitizeInternalPath("/../../etc")).toBe("/etc");
  });
});

describe("isTrustedRequestOrigin", () => {
  const expected = "https://account.example";

  it("Origin が自オリジンと一致すれば許可する", () => {
    expect(isTrustedRequestOrigin(expected, null, expected)).toBe(true);
  });

  it("Origin が異なれば拒否する（Referer が一致していても Origin を優先）", () => {
    expect(
      isTrustedRequestOrigin("https://evil.example", `${expected}/x`, expected),
    ).toBe(false);
  });

  it("Origin のスキーム・ポートが異なれば拒否する", () => {
    expect(
      isTrustedRequestOrigin("http://account.example", null, expected),
    ).toBe(false);
    expect(
      isTrustedRequestOrigin("https://account.example:8443", null, expected),
    ).toBe(false);
  });

  it("Origin が無い場合は Referer のオリジンで判定する", () => {
    expect(
      isTrustedRequestOrigin(null, `${expected}/oauth/consent?x=1`, expected),
    ).toBe(true);
    expect(
      isTrustedRequestOrigin(null, "https://evil.example/page", expected),
    ).toBe(false);
  });

  it("Referer が URL として不正なら拒否する", () => {
    expect(isTrustedRequestOrigin(null, "not a url", expected)).toBe(false);
  });

  it("Origin も Referer も無ければ拒否する", () => {
    expect(isTrustedRequestOrigin(null, null, expected)).toBe(false);
    expect(isTrustedRequestOrigin(undefined, undefined, expected)).toBe(false);
    expect(isTrustedRequestOrigin("", "", expected)).toBe(false);
  });
});

describe("isSafeExternalRedirect", () => {
  it("https の絶対 URL は許可する", () => {
    expect(
      isSafeExternalRedirect("https://app.example/callback?code=x&state=y"),
    ).toBe(true);
  });

  it("http は既定では拒否し、開発用オプション指定時のみ許可する", () => {
    expect(isSafeExternalRedirect("http://localhost:3001/callback")).toBe(
      false,
    );
    expect(
      isSafeExternalRedirect("http://localhost:3001/callback", {
        allowInsecureHttp: true,
      }),
    ).toBe(true);
  });

  it.each([
    ["空文字", ""],
    ["null", null],
    ["undefined", undefined],
    ["相対パス", "/callback"],
    ["プロトコル相対 URL", "//app.example/callback"],
    ["javascript スキーム", "javascript:alert(1)"],
    ["data スキーム", "data:text/html,<script>alert(1)</script>"],
    ["ftp スキーム", "ftp://app.example/file"],
    ["URL として不正", "https://"],
  ])("安全でない値（%s）は拒否する", (_label, value) => {
    expect(isSafeExternalRedirect(value, { allowInsecureHttp: true })).toBe(
      false,
    );
  });
});
