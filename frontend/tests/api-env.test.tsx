import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clientEnv } from "../src/lib/env";

describe("public Job Bid API URL", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.example.com");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
  });
  afterEach(() => vi.unstubAllEnvs());

  it.each([
    ["https://jobs.example.com", "https://jobs.example.com/api/v1"],
    ["https://jobs.example.com/", "https://jobs.example.com/api/v1"],
    ["https://jobs.example.com/api/v1", "https://jobs.example.com/api/v1"],
    [
      "https://jobs.example.com/proxy/api/v1/",
      "https://jobs.example.com/proxy/api/v1/",
    ],
  ])("maps %s to %s", (configured, expected) => {
    vi.stubEnv("NEXT_PUBLIC_API_URL", configured);
    expect(clientEnv().apiUrl).toBe(expected);
  });
});
