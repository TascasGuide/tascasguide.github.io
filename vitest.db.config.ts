import { defineConfig } from "vitest/config";

// Integration tests against a real PostgreSQL (see docker-compose.yml). They need DATABASE_URL
// and are kept out of `pnpm test`, which must run anywhere with no services.
export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/integration/**/*.test.ts"],
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 30_000,
  },
});
