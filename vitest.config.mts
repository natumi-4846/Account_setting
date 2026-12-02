import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

/**
 * Vitest 設定。
 * - テストは Node 環境で実行する（Route Handler と純関数が対象）。
 * - tsconfig の "@/*" エイリアスを src に合わせる。
 * - Supabase の実環境には接続しない（テスト側で SDK クライアントをモックする）。
 */
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
  },
});
