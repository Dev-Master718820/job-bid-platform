import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["backend/tests/**/*.test.ts", "frontend/tests/**/*.test.tsx"],
    maxWorkers: 1,
    testTimeout: 30_000,
  },
});
