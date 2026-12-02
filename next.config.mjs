/**
 * すべてのレスポンスに付与するセキュリティヘッダ。
 *
 * - フレーム埋め込みを禁止し、OAuth 同意画面などへのクリックジャッキングを防ぐ。
 *   （iframe 内からの送信は Origin が自サイトになり、Origin 検証では防げないため）
 * - CSP は意図的に frame-ancestors のみに限定している。script-src などを
 *   追加すると Next.js のインラインスクリプトを止めるおそれがあるため、
 *   包括的な CSP は別途検証してから導入する。
 */
const securityHeaders = [
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
