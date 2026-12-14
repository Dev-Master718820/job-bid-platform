import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { defaultResumeFormatting } from "@job-bid/shared";
import type { Database } from "@job-bid/shared";
import { beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { readEnv } from "../src/config/env.js";

type Credential = { email: string; password: string; id: string };
type Fixtures = {
  url: string;
  publishableKey: string;
  secretKey: string;
  admin: Credential;
  manager: Credential;
  bidder: Credential;
  suspended: Credential;
  profileId: string;
  jobId: string;
  bidId: string;
  resumeId: string;
  privateProfileId: string;
};

const path = process.env.JOB_BID_TEST_FIXTURES;
describe.skipIf(!path)("Express with local Supabase Auth and RLS", () => {
  let data: Fixtures;
  let api: ReturnType<typeof request>;
  const tokens = {} as Record<
    "admin" | "manager" | "bidder" | "suspended",
    string
  >;
  beforeAll(async () => {
    data = JSON.parse(readFileSync(path!, "utf-8")) as Fixtures;
    if (!["localhost", "127.0.0.1"].includes(new URL(data.url).hostname))
      throw new Error("A disposable local Supabase is required.");
    const env = readEnv({
      NODE_ENV: "test",
      SUPABASE_URL: data.url,
      SUPABASE_PUBLISHABLE_KEY: data.publishableKey,
      SUPABASE_SECRET_KEY: data.secretKey,
      LOG_LEVEL: "silent",
    });
    api = request(createApp(env).app);
    await Promise.all(
      (["admin", "manager", "bidder", "suspended"] as const).map(
        async (role) => {
          const client = createClient<Database>(data.url, data.publishableKey, {
            auth: { persistSession: false, autoRefreshToken: false },
          });
          const session = await client.auth.signInWithPassword(data[role]);
          if (!session.data.session)
            throw new Error(`Could not sign in as ${role}.`);
          tokens[role] = session.data.session.access_token;
        },
      ),
    );
  }, 90_000);

  it("resolves a real token and rejects tampered tokens, suspended accounts and non-admin access", async () => {
    const response = await api
      .get("/api/v1/auth/me")
      .auth(tokens.manager, { type: "bearer" })
      .expect(200);
    expect(response.body.data.role).toBe("manager");
    const [header, payload, signature] = tokens.manager.split(".");
    const corrupt = `${header}.${payload}.${signature.startsWith("A") ? "B" : "A"}${signature.slice(1)}`;
    await api
      .get("/api/v1/auth/me")
      .auth(corrupt, { type: "bearer" })
      .expect(401);
    await api
      .get("/api/v1/auth/me")
      .auth(tokens.suspended, { type: "bearer" })
      .expect(403);
    await api
      .get("/api/v1/admin/users")
      .auth(tokens.manager, { type: "bearer" })
      .expect(403);
  });

  it("authorizes job extraction and rejects hidden profiles before AI tailoring even with no job description", async () => {
    const auth = { type: "bearer" as const };
    await api
      .post("/api/v1/resume-generator/extract-job")
      .send({ url: "https://example.com/job" })
      .expect(401);
    const extraction = await api
      .post("/api/v1/resume-generator/extract-job")
      .auth(tokens.manager, auth)
      .send({ url: "http://127.0.0.1/" })
      .expect(422);
    expect(extraction.body.error.code).toBe("JOB_EXTRACTION_FAILED");
    const input = {
      job_description: null,
      job_url: null,
      custom_prompt: "Prioritize recent experience",
      formatting: defaultResumeFormatting(),
    };
    await api
      .post("/api/v1/resume-generator/generate")
      .auth(tokens.manager, auth)
      .send({ ...input, profile_id: data.privateProfileId })
      .expect(404);
    const disabled = await api
      .post("/api/v1/resume-generator/generate")
      .auth(tokens.manager, auth)
      .send({ ...input, profile_id: data.profileId })
      .expect(503);
    expect(disabled.body.error.code).toBe("TAILOR_UNAVAILABLE");
  });

  it("performs manager profile CRUD, searches with pagination, and enforces shared and private access", async () => {
    const manager = { type: "bearer" as const };
    const name = `Manager profile ${randomUUID()}`;
    const created = await api
      .post("/api/v1/profiles")
      .auth(tokens.manager, manager)
      .send({ name })
      .expect(201);
    const id = created.body.data.id;
    const list = await api
      .get("/api/v1/profiles")
      .query({ search: name, page: 1, limit: 1, assignedTo: data.manager.id })
      .auth(tokens.manager, manager)
      .expect(200);
    expect(list.body.pagination).toMatchObject({ total: 1, page: 1, limit: 1 });
    expect(list.body.data[0].id).toBe(id);
    await api
      .patch(`/api/v1/profiles/${id}`)
      .auth(tokens.manager, manager)
      .send({ phone_number: "+15551234567" })
      .expect(200);
    await api
      .get(`/api/v1/profiles/${data.privateProfileId}`)
      .auth(tokens.manager, manager)
      .expect(404);
    await api
      .delete(`/api/v1/profiles/${data.profileId}`)
      .auth(tokens.manager, manager)
      .expect(409);
    await api
      .delete(`/api/v1/profiles/${id}`)
      .auth(tokens.manager, manager)
      .expect(204);
    await api
      .get(`/api/v1/profiles/${id}`)
      .auth(tokens.manager, manager)
      .expect(404);
  });

  it("creates and edits manual bids while preserving timestamps and read-only bidder access", async () => {
    const auth = { type: "bearer" as const };
    const statuses = await api
      .get("/api/v1/bid-statuses")
      .auth(tokens.manager, auth)
      .expect(200);
    const applied = statuses.body.data.find(
      (status: { type: string }) => status.type === "applied",
    ).id;
    const created = await api
      .post("/api/v1/bids")
      .auth(tokens.manager, auth)
      .send({
        profile_id: data.profileId,
        company: "Manual Company",
        role: "Engineer",
        job_url: "   ",
        resume_content: { summary: "REST bid" },
      })
      .expect(201);
    const bid = created.body.data;
    expect(bid).toMatchObject({
      company: "Manual Company",
      job_id: null,
      job_url: null,
      user_id: data.manager.id,
      owner_name: "Manager",
      profile_name: "Fixture Profile",
    });
    expect(bid.datetime).toMatch(/Z$/);
    expect(Math.abs(Date.now() - Date.parse(bid.datetime))).toBeLessThan(
      30_000,
    );
    await api
      .get(`/api/v1/bids/${bid.id}`)
      .auth(tokens.bidder, auth)
      .expect(200);
    await api
      .get(`/api/v1/resumes/${bid.resume_id}`)
      .auth(tokens.bidder, auth)
      .expect(200);
    await api
      .patch(`/api/v1/bids/${bid.id}/status`)
      .auth(tokens.bidder, auth)
      .send({ status_id: applied })
      .expect(403);
    const statusEdit = await api
      .patch(`/api/v1/bids/${bid.id}/status`)
      .auth(tokens.manager, auth)
      .send({ status_id: applied })
      .expect(200);
    expect(statusEdit.body.data.datetime).toBe(bid.datetime);
    const result = await api
      .patch(`/api/v1/bids/${bid.id}`)
      .auth(tokens.manager, auth)
      .send({
        company: "Renamed Company",
        job_url: "https://example.com/manual",
      })
      .expect(200);
    expect(result.body.data).toMatchObject({
      company: "Renamed Company",
      datetime: bid.datetime,
    });
    const cleared = await api
      .patch(`/api/v1/bids/${bid.id}`)
      .auth(tokens.manager, auth)
      .send({ job_url: "" })
      .expect(200);
    expect(cleared.body.data).toMatchObject({
      job_url: null,
      datetime: bid.datetime,
      resume_id: bid.resume_id,
    });
    await api
      .patch(`/api/v1/bids/${bid.id}`)
      .auth(tokens.manager, auth)
      .send({ datetime: "2026-12-12T15:00:00Z" })
      .expect(422);
    await api
      .post("/api/v1/bids")
      .auth(tokens.manager, auth)
      .send({
        profile_id: data.privateProfileId,
        company: "Denied",
        role: "Engineer",
        resume_content: {},
      })
      .expect(404);
    const linked = await api
      .get(`/api/v1/bids/${data.bidId}`)
      .auth(tokens.manager, auth)
      .expect(200);
    expect(linked.body.data.job_id).toBe(data.jobId);
    const direct = createClient<Database>(data.url, data.publishableKey, {
      global: { headers: { Authorization: `Bearer ${tokens.bidder}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const denied = await direct
      .from("bids")
      .update({ status_id: applied })
      .eq("id", bid.id)
      .select("id");
    expect(denied.error).toBeNull();
    expect(denied.data).toEqual([]);
    await api
      .delete(`/api/v1/bids/${bid.id}`)
      .auth(tokens.manager, auth)
      .expect(204);
    await api
      .get(`/api/v1/resumes/${bid.resume_id}`)
      .auth(tokens.manager, auth)
      .expect(404);
  });

  it("creates an admin-owned manual bid even when the admin is not assigned the profile", async () => {
    const auth = { type: "bearer" as const };
    const body = {
      profile_id: data.privateProfileId,
      company: "Admin Manual Co",
      role: "Engineer",
      resume_content: {},
    };
    const created = await api
      .post("/api/v1/bids")
      .auth(tokens.admin, auth)
      .send(body)
      .expect(201);
    expect(created.body.data).toMatchObject({
      user_id: data.admin.id,
      job_id: null,
      job_url: null,
    });
    await api
      .post("/api/v1/bids")
      .auth(tokens.admin, auth)
      .send({ ...body, user_id: data.manager.id })
      .expect(422);
    await api
      .post("/api/v1/bids")
      .auth(tokens.bidder, auth)
      .send(body)
      .expect(403);
    await api
      .delete(`/api/v1/bids/${created.body.data.id}`)
      .auth(tokens.admin, auth)
      .expect(204);
  });

  it("handles admin lookup, identity creation and email changes, and protected deletion", async () => {
    const auth = { type: "bearer" as const };
    await api.get("/api/v1/admin/roles").auth(tokens.admin, auth).expect(200);
    await api
      .get("/api/v1/admin/user-profiles")
      .query({ search: "Fixture" })
      .auth(tokens.admin, auth)
      .expect(200);
    await api
      .delete(`/api/v1/admin/users/${data.admin.id}`)
      .auth(tokens.admin, auth)
      .expect(409);
    await api
      .delete(`/api/v1/admin/users/${data.manager.id}`)
      .auth(tokens.admin, auth)
      .expect(409);
    const email = `api-${randomUUID()}@example.com`;
    const created = await api
      .post("/api/v1/admin/users")
      .auth(tokens.admin, auth)
      .send({ email, name: "API user", password: "Aa1!example-password" })
      .expect(201);
    expect(created.body.data.roles.name).toBe("bidder");
    const updated = await api
      .patch(`/api/v1/admin/users/${created.body.data.id}`)
      .auth(tokens.admin, auth)
      .send({ email: `updated-${email}` })
      .expect(200);
    expect(updated.body.data.email).toBe(`updated-${email}`);
    await api
      .delete(`/api/v1/admin/users/${created.body.data.id}`)
      .auth(tokens.admin, auth)
      .expect(204);
  });
});
