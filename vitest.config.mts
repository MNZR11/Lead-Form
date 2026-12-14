import { existsSync } from "node:fs";
import path from "node:path";
import { defineConfig } from "vitest/config";

for (const file of [".env.local", ".env"]) if (existsSync(file)) process.loadEnvFile(file);

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      "server-only": path.resolve(import.meta.dirname, "tests/stubs/empty.ts"),
    },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    globalSetup: ["./tests/global-setup.ts"],
    fileParallelism: false,
    env: {
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? "",
      HASH_SECRET: process.env.HASH_SECRET || "test-only-secret-0123456789abcdef0123456789",
      APP_ENV: "test",
    },
  },
});
