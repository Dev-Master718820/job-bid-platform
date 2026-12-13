import { resumeRequestSchema } from "@job-bid/shared";
import type { endpointBinder } from "../controllers/endpoints.js";
import type { Env } from "../config/env.js";
import { readProfile } from "../repositories/workspace.js";
import { analyzeResume } from "../services/ats-analysis.service.js";
import {
  fillTailoredSummary,
  tailorResume,
} from "../services/resume-tailor.js";
import type { Profile } from "@job-bid/shared";
import { HttpError } from "../utils/http.js";

export function registerResumeGenerator(
  register: ReturnType<typeof endpointBinder>,
  env: Env,
) {
  const usage = new Map<string, { window: number; count: number }>();
  const windowMs = 60 * 60 * 1000;
  const tag = "Resume Generator";
  register(
    {
      method: "post",
      path: "/resume-generator/analyze-ats",
      tag,
      summary: "Estimate resume compatibility",
      body: resumeRequestSchema,
    },
    async ({ context, body }) =>
      analyzeResume(
        body,
        body.profile_id
          ? ((await readProfile(context.db, body.profile_id)) as Profile)
          : undefined,
      ),
  );
  register(
    {
      method: "post",
      path: "/resume-generator/generate",
      tag,
      summary: "Tailor a resume using existing evidence",
      body: resumeRequestSchema,
    },
    async ({ context, body }) => {
      const profile = body.profile_id
        ? ((await readProfile(context.db, body.profile_id)) as Profile)
        : undefined;
      if (!profile || body.job_description.trim().split(/\s+/).length < 8)
        throw new HttpError(
          422,
          "TAILOR_INPUT_REQUIRED",
          "Select a profile and provide a detailed job description.",
        );
      const now = Date.now();
      for (const [key, entry] of usage)
        if (entry.window <= now) usage.delete(key);
      const entry = usage.get(context.account.id) ?? {
        window: now + windowMs,
        count: 0,
      };
      if (
        entry.count >= 5 ||
        (usage.size >= 1000 && !usage.has(context.account.id))
      )
        throw new HttpError(
          429,
          "TAILOR_LIMIT",
          "The AI tailoring limit was reached. Try again later.",
        );
      usage.set(context.account.id, { ...entry, count: entry.count + 1 });
      const resume = fillTailoredSummary(
        await tailorResume(body, env.resumeAi),
        profile,
      );
      return { resume, analysis: analyzeResume({ ...body, resume }, profile) };
    },
  );
}
