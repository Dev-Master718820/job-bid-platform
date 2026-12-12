import { afterEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { createSupabaseAccess } from "../src/config/supabase.js";
import { readEnv } from "../src/config/env.js";

const env = readEnv({
  NODE_ENV: "test",
  SUPABASE_URL: "https://project.example.com",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
  SUPABASE_SECRET_KEY: "sb_secret_test",
  LOG_LEVEL: "silent",
});
const token = `header.${Buffer.from(JSON.stringify({ iss: "https://different.example.com/auth/v1" })).toString("base64url")}.signature`;

afterEach(() => vi.unstubAllGlobals());

function upstream(status: number, body: object) {
  const fetch = vi.fn(async () => Response.json(body, { status }));
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

describe("Supabase session verification", () => {
  it("returns 401 for a rejected user token and records a safe project mismatch flag", async () => {
    const fetch = upstream(403, {
      error_code: "bad_jwt",
      msg: "Auth rejected this token",
    });
    const warn = vi.fn();
    const app = createApp(env, createSupabaseAccess(env, { warn })).app;
    const response = await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${token}`)
      .expect(401);
    expect(response.body.error.code).toBe("INVALID_SESSION");
    expect(fetch).toHaveBeenCalledWith(
      `${env.url}/auth/v1/user`,
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: `Bearer ${token}`,
          apikey: env.publishableKey,
        }),
      }),
    );
    expect(warn).toHaveBeenCalledWith(
      {
        supabaseOrigin: env.url,
        upstreamStatus: 403,
        upstreamCode: "bad_jwt",
        issuerMatchesConfiguredProject: false,
      },
      "Supabase session verification failed",
    );
    expect(JSON.stringify(warn.mock.calls)).not.toContain(token);
  });

  it("distinguishes a rejected API key from a rejected user token", async () => {
    const fetch = upstream(401, { message: "Invalid API key" });
    const response = await request(createApp(env).app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${token}`)
      .expect(503);
    expect(response.body.error.code).toBe("AUTH_CONFIGURATION_ERROR");
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it.each([429, 503])(
    "returns 503 for temporary upstream failure %s",
    async (status) => {
      upstream(status, { message: "Unavailable" });
      const response = await request(createApp(env).app)
        .get("/api/v1/auth/me")
        .set("Authorization", `Bearer ${token}`)
        .expect(503);
      expect(response.body.error.code).toBe("AUTH_UNAVAILABLE");
    },
  );
});
