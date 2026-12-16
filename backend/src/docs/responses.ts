import {
  accountStatuses,
  atsResultSchema,
  jobExtractionResultSchema,
  resumeGenerationResultSchema,
  jobSchema,
  profileSchema,
  roles,
  uuid,
} from "@job-bid/shared";
import { z } from "zod";

const dated = z.object({
  id: uuid,
  created_at: z.string(),
  updated_at: z.string(),
});
const status = z.object({ id: z.number().int(), type: z.string() });
const name = z.object({ name: z.string() });
export const payloadSchemas = {
  AtsAnalysis: atsResultSchema,
  ExtractedJob: jobExtractionResultSchema,
  ResumeModels: z.object({
    models: z.array(z.string()),
    default_model: z.string().nullable(),
  }),
  TailoredResume: resumeGenerationResultSchema,
  Account: z.object({
    id: uuid,
    name: z.string(),
    email: z.string(),
    role: z.enum(roles),
    status: z.enum(accountStatuses),
  }),
  Profile: dated.extend({
    name: z.string(),
    address: z.string().nullable(),
    email_address: z.string().nullable(),
    phone_number: z.string().nullable(),
    main_skills: z.array(z.string()),
    ...profileSchema.pick({
      experience: true,
      education: true,
      certification: true,
    }).shape,
  }),
  Bid: dated.extend({
    datetime: z.iso.datetime(),
    user_id: uuid,
    profile_id: uuid,
    job_id: uuid.nullable(),
    resume_id: uuid,
    status_id: z.number().int(),
    company: z.string(),
    role: z.string(),
    job_url: z.string().nullable(),
    job_description: z.string().nullable(),
    profile_name: z.string().nullable().optional(),
    owner_name: z.string().nullable().optional(),
    status_type: z.string().nullable().optional(),
  }),
  BidCompanyHistory: z.object({
    id: uuid,
    datetime: z.string(),
    role: z.string(),
    status_type: z.string(),
    job_url: z.string().nullable(),
  }),
  Status: status,
  Job: dated.extend({
    ...jobSchema.shape,
    job_description: z.string().nullable(),
    work_type: z.string().nullable(),
    employ_type: z.string().nullable(),
    location: z.string().nullable(),
    post_datetime: z.string().nullable(),
  }),
  Resume: dated.extend({ content: z.record(z.string(), z.json()) }),
  User: dated.extend({
    name: z.string(),
    email: z.string(),
    role_id: z.number().int(),
    role: z.string().optional(),
    roles: name.nullable(),
    status: z.enum(accountStatuses),
  }),
  Role: name.extend({ id: z.number().int() }),
  Assignment: z.object({
    user_id: uuid,
    profile_id: uuid,
    created_at: z.string(),
    users: name.extend({ email: z.string() }).nullable().optional(),
    profiles: name.nullable().optional(),
  }),
  BlacklistCompany: dated.extend({ name: z.string() }),
};

const resourceSchemas: Record<string, keyof typeof payloadSchemas> = {
  "analyze-ats": "AtsAnalysis",
  "extract-job": "ExtractedJob",
  models: "ResumeModels",
  generate: "TailoredResume",
  auth: "Account",
  profiles: "Profile",
  bids: "Bid",
  "bid-statuses": "Status",
  jobs: "Job",
  resumes: "Resume",
  users: "User",
  roles: "Role",
  "user-profiles": "Assignment",
  "blacklist-companies": "BlacklistCompany",
};

export function responseBody(path: string, multiple: boolean) {
  const [, first, second] = path.split("/");
  const resource =
    first === "bids" && second === "company-history"
      ? "BidCompanyHistory"
      : resourceSchemas[
          first === "admin" || first === "resume-generator" ? second : first
        ];
  const ref = { $ref: `#/components/schemas/${resource}` };
  return multiple ? { type: "array", items: ref } : ref;
}

export function componentSchema(
  name: string,
  schema: z.ZodType,
  io: "input" | "output" = "output",
) {
  const definition = z.toJSONSchema(schema, { io });
  delete definition.$schema;
  function resolve(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(resolve);
    if (!value || typeof value !== "object") return value;
    return Object.fromEntries(
      Object.entries(value).map(([key, child]) => [
        key,
        key === "$ref" && typeof child === "string" && child.startsWith("#")
          ? `#/components/schemas/${name}${child.slice(1)}`
          : resolve(child),
      ]),
    );
  }
  return resolve(definition);
}
