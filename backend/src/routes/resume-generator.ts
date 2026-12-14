import {
  jobExtractionRequestSchema,
  resumeFromProfile,
  resumeGenerationRequestSchema,
  resumeRequestSchema,
} from "@job-bid/shared";
import type { endpointBinder } from "../controllers/endpoints.js";
import type { Env } from "../config/env.js";
import { readProfile } from "../repositories/workspace.js";
import { analyzeResume } from "../services/ats-analysis.service.js";
import {
  fillTailoredSummary,
  tailorResume,
} from "../services/resume-tailor.js";
import type { Profile } from "@job-bid/shared";
import { getJobInformation } from "../services/job-extraction.js";
import { HttpError } from "../utils/http.js";

export function registerResumeGenerator(
  register: ReturnType<typeof endpointBinder>,
  env: Env,
) {
  const usage = new Map<string, { window: number; count: number }>();
  const lookups = new Map<string, { window: number; count: number }>();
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
      method: "get",
      path: "/resume-generator/models",
      tag,
      summary: "List configured resume models",
    },
    () => ({
      models: env.resumeAi.key ? env.resumeAi.models : [],
      default_model: (env.resumeAi.key && env.resumeAi.model) || null,
    }),
  );
  register(
    {
      method: "post",
      path: "/resume-generator/extract-job",
      tag,
      summary: "Read a public employer job posting",
      body: jobExtractionRequestSchema,
    },
    ({ context, body }) => {
      throttle(
        lookups,
        context.account.id,
        60_000,
        8,
        "The job lookup limit was reached. Try again shortly.",
      );
      return getJobInformation(body.url);
    },
  );
  register(
    {
      method: "post",
      path: "/resume-generator/generate",
      tag,
      summary: "Tailor a resume using existing evidence",
      body: resumeGenerationRequestSchema,
    },
    async ({ context, body }) => {
      const profile = (await readProfile(
        context.db,
        body.profile_id,
      )) as Profile;
      if (body.model && !env.resumeAi.models.includes(body.model))
        throw new HttpError(
          422,
          "MODEL_UNAVAILABLE",
          "Choose a configured resume model.",
        );
      if (!env.resumeAi.key || !env.resumeAi.model)
        throw new HttpError(
          503,
          "TAILOR_UNAVAILABLE",
          "AI tailoring is unavailable. Ask your administrator to configure the server API key and model.",
        );
      throttle(
        usage,
        context.account.id,
        windowMs,
        5,
        "The AI tailoring limit was reached. Try again later.",
      );
      const material = {
        ...body,
        resume: body.resume ?? resumeFromProfile(profile),
        job_description: body.job_description ?? "",
      };
      const resume = fillTailoredSummary(
        await tailorResume(material, {
          key: env.resumeAi.key,
          model: body.model ?? env.resumeAi.model,
        }),
        profile,
      );
      return {
        resume,
        analysis: analyzeResume({ ...material, resume }, profile),
      };
    },
  );
}
function throttle(
  usage: Map<string, { window: number; count: number }>,
  id: string,
  windowMs: number,
  limit: number,
  message: string,
) {
  const now = Date.now();
  for (const [key, entry] of usage) if (entry.window <= now) usage.delete(key);
  const entry = usage.get(id) ?? { window: now + windowMs, count: 0 };
  if (entry.count >= limit || (usage.size >= 1000 && !usage.has(id)))
    throw new HttpError(429, "RESUME_RATE_LIMIT", message);
  usage.set(id, { ...entry, count: entry.count + 1 });
}
