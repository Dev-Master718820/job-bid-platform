import { describe, expect, it, vi } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { readEnv } from "../src/config/env.js";
import type { DatabaseClient, SupabaseAccess } from "../src/config/supabase.js";
import { tailorResume } from "../src/services/resume-tailor.js";

vi.mock("../src/services/resume-tailor.js");

const id = "40000000-0000-4000-8000-000000000001";
const profile = "40000000-0000-4000-8000-000000000002";
const env = readEnv({
  NODE_ENV: "test",
  FRONTEND_URL: "http://localhost:3000",
  SUPABASE_URL: "http://localhost:54321",
  SUPABASE_PUBLISHABLE_KEY: "publishable",
  SUPABASE_SECRET_KEY: "secret",
  LOG_LEVEL: "silent",
});

function app(config = env) {
  const access: SupabaseAccess = {
    verify: async (token) =>
      ["valid", "bidder", "suspended"].includes(token) ? id : null,
    scoped(token) {
      return {
        from: () => ({
          update: (changes: Record<string, unknown>) => ({
            eq: () => ({
              select: () => ({
                maybeSingle: async () => ({
                  data: { id: profile, ...changes },
                  error: null,
                }),
              }),
            }),
          }),
          select: () => ({
            limit: async () => ({ error: { code: "42703" } }),
            eq: (_column: string, value: string) => ({
              maybeSingle: async () => ({
                data:
                  value === profile ? { id: profile, name: "Candidate" } : null,
                error: null,
              }),
            }),
          }),
        }),
        rpc: () => ({
          maybeSingle: async () => ({
            data:
              token === "suspended"
                ? null
                : {
                    id,
                    name: "Test User",
                    email: "user@example.com",
                    role: token === "bidder" ? "bidder" : "manager",
                    status: "active",
                  },
            error: null,
          }),
        }),
      } as unknown as DatabaseClient;
    },
    authAdmin() {
      throw new Error("Privileged auth must not be called in this test");
    },
  };
  return createApp(config, access).app;
}

describe("REST API boundary", () => {
  it("reports the missing migration when saving a profile link", async () => {
    const api = request(app());
    const linkedin_url = "https://www.linkedin.com/in/example";

    const edited = await api
      .patch(`/api/v1/profiles/${profile}`)
      .set("Authorization", "Bearer valid")
      .send({ linkedin_url });
    expect(edited.status).toBe(503);
    expect(edited.body.error.code).toBe("PROFILE_LINKS_UNAVAILABLE");

    const created = await api
      .post("/api/v1/profiles")
      .set("Authorization", "Bearer valid")
      .send({ name: "Candidate", linkedin_url });
    expect(created.status).toBe(503);
    expect(created.body.error.code).toBe("PROFILE_LINKS_UNAVAILABLE");
  });

  it("still saves unrelated profile edits before the profile links migration", async () => {
    const response = await request(app())
      .patch(`/api/v1/profiles/${profile}`)
      .set("Authorization", "Bearer valid")
      .send({
        name: "Updated Candidate",
        linkedin_url: null,
        github_url: null,
        website_url: null,
      });
    expect(response.status).toBe(200);
    expect(response.body.data).toEqual({
      id: profile,
      name: "Updated Candidate",
    });
  });

  it("accepts more than five resume generation requests from the same account", async () => {
    const model = "test-model";
    const generate = vi.mocked(tailorResume);
    generate.mockResolvedValue({
      resume: {
        name: "Candidate",
        headline: "Software Engineer",
        email: "",
        phone: "",
        location: "",
        link: "",
        summary: "",
        sections: [],
      },
      warnings: [],
      generation: { model, corrected: false, requested_pages: null },
    });
    const api = request(
      app({ ...env, resumeAi: { key: "fixture-key", model, models: [model] } }),
    );

    for (let attempt = 0; attempt < 6; attempt++) {
      await api
        .post("/api/v1/resume-generator/generate")
        .auth("valid", { type: "bearer" })
        .send({ profile_id: profile, custom_prompt: "Tailor my resume." })
        .expect(200);
    }
    expect(generate).toHaveBeenCalledTimes(6);
  });

  it("exposes health without authentication", async () => {
    await request(app())
      .get("/health")
      .expect(200, { success: true, data: { status: "ok" } });
  });
  it.each(["", "Basic nonsense", "Bearer malformed", "Bearer expired"])(
    "rejects invalid bearer context %s",
    async (authorization) => {
      const res = await request(app())
        .get("/api/v1/auth/me")
        .set("Authorization", authorization)
        .expect(401);
      expect(res.body.success).toBe(false);
    },
  );
  it("returns the active account from the scoped database", async () => {
    const res = await request(app())
      .get("/api/v1/auth/me")
      .auth("valid", { type: "bearer" })
      .expect(200);
    expect(res.body.data).toMatchObject({
      id,
      role: "manager",
      status: "active",
    });
  });
  it("rejects a suspended account even with a valid token", async () => {
    await request(app())
      .get("/api/v1/profiles")
      .auth("suspended", { type: "bearer" })
      .expect(403);
  });
  it.each(["/admin/users", "/admin/jobs", "/admin/resumes"])(
    "protects the admin endpoint %s",
    async (path) => {
      await request(app())
        .get(`/api/v1${path}`)
        .auth("valid", { type: "bearer" })
        .expect(403);
    },
  );
  it("rejects bidder writes before any mutation", async () => {
    await request(app())
      .post("/api/v1/profiles")
      .auth("bidder", { type: "bearer" })
      .send({ name: "Denied" })
      .expect(403);
    await request(app())
      .patch(`/api/v1/bids/${profile}/status`)
      .auth("bidder", { type: "bearer" })
      .send({ status_id: 2 })
      .expect(403);
  });
  it("returns structured validation errors for unsafe queries and bodies", async () => {
    const res = await request(app())
      .get("/api/v1/profiles?limit=101&sortBy=unknown")
      .auth("valid", { type: "bearer" })
      .expect(422);
    expect(res.body.error).toMatchObject({
      code: "VALIDATION_ERROR",
      details: expect.any(Array),
    });
    await request(app())
      .post("/api/v1/profiles")
      .auth("valid", { type: "bearer" })
      .send({ name: "", role: "admin" })
      .expect(422);
  });
  it("rejects malformed JSON and cross-origin requests", async () => {
    await request(app())
      .post("/api/v1/profiles")
      .set("Content-Type", "application/json")
      .send("{*")
      .expect(400);
    await request(app())
      .get("/health")
      .set("Origin", "https://untrusted.example")
      .expect(403);
  });
  it("serves synchronized OpenAPI and describes admin security", async () => {
    const res = await request(app()).get("/api-docs/openapi.json").expect(200);
    expect(res.body.paths["/api/v1/admin/users"].get.security).toEqual([
      { bearerAuth: [] },
    ]);
    expect(
      res.body.paths["/api/v1/bids/{id}/status"].patch.requestBody,
    ).toBeDefined();
  });
});
