import { readFileSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

const fixturePath = process.env.JOB_BID_TEST_FIXTURES;
const fixtures = fixturePath
  ? (JSON.parse(readFileSync(fixturePath, "utf8")) as {
      url: string;
      publishableKey: string;
      secretKey: string;
    })
  : null;
const frontend = "http://localhost:3000";
export default defineConfig({
  testDir: "./frontend/tests",
  testMatch: "**/*.spec.ts",
  timeout: 150_000,
  expect: { timeout: 45_000 },
  workers: 1,
  use: {
    ...devices["Desktop Chrome"],
    baseURL: frontend,
    trace: "off",
    launchOptions: process.env.PLAYWRIGHT_CHROME_PATH
      ? { executablePath: process.env.PLAYWRIGHT_CHROME_PATH }
      : undefined,
  },
  webServer: fixtures
    ? [
        {
          command: "npm run dev -w backend",
          url: "http://localhost:4000/health",
          reuseExistingServer: false,
          timeout: 300_000,
          stdout: "pipe",
          env: {
            PORT: "4000",
            LOG_LEVEL: "silent",
            FRONTEND_URL: frontend,
            SUPABASE_URL: fixtures.url,
            SUPABASE_PUBLISHABLE_KEY: fixtures.publishableKey,
            SUPABASE_SECRET_KEY: fixtures.secretKey,
          },
        },
        {
          command: "npm run dev -w frontend",
          url: `${frontend}/signin`,
          reuseExistingServer: false,
          timeout: 300_000,
          stdout: "pipe",
          env: {
            NEXT_PUBLIC_SUPABASE_URL: fixtures.url,
            NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: fixtures.publishableKey,
            NEXT_PUBLIC_API_URL: "http://localhost:4000/api/v1",
          },
        },
      ]
    : undefined,
});
