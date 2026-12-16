import { z } from "zod";

export const roles = ["admin", "manager", "bidder"] as const;
export const accountStatuses = ["active", "inactive", "suspended"] as const;
export const workTypes = ["remote", "hybrid", "onsite"] as const;
export const employmentTypes = [
  "full_time",
  "part_time",
  "contract",
  "internship",
  "temporary",
] as const;
export const roleSchema = z.enum(roles);
export const accountStatusSchema = z.enum(accountStatuses);
export const uuid = z.uuid();
export const positiveId = z.number().int().positive().max(2147483647);
export const timestamp = z.iso.datetime({ offset: true });
const requiredText = z.string().trim().min(1).max(255);
const optionalText = z.string().trim().max(500).nullable();
const email = z.email().max(254).trim();
const month = z
  .string()
  .regex(/^(?!0000)[0-9]{4}-(0[1-9]|1[0-2])$/, "Use YYYY-MM");
const dateRange = { from: month, to: month.nullable() };
const validRange = (entry: { from: string; to: string | null }) =>
  entry.to === null || entry.to >= entry.from;

const experienceSchema = z
  .strictObject({
    company: requiredText,
    position: requiredText,
    location: z.string().trim().max(255),
    work_type: z.enum(workTypes),
    employment_type: z.enum(employmentTypes),
    description: z.string().trim().max(3000).optional(),
    responsibilities: z
      .array(z.string().trim().min(1).max(700))
      .max(20)
      .optional(),
    achievements: z.array(z.string().trim().min(1).max(700)).max(20).optional(),
    technologies: z.array(z.string().trim().min(1).max(120)).max(30).optional(),
    projects: z.array(z.string().trim().min(1).max(700)).max(20).optional(),
    ...dateRange,
  })
  .refine(validRange, {
    path: ["to"],
    message: "End month must be at or after the start month",
  });

const educationSchema = z
  .strictObject({
    school: requiredText,
    degree: requiredText,
    field: requiredText,
    location: z.string().trim().max(255),
    ...dateRange,
  })
  .refine(validRange, {
    path: ["to"],
    message: "End month must be at or after the start month",
  });

const certificationSchema = z.strictObject({
  certification_name: requiredText,
  issued_date: z.iso.date(),
});

const profileLink = z
  .string()
  .trim()
  .max(400)
  .pipe(z.url({ protocol: /^https?$/ }))
  .refine((value) => {
    const url = new URL(value);
    return !url.username && !url.password;
  }, "Links cannot contain credentials")
  .nullable()
  .optional();

export const profileSchema = z.strictObject({
  name: requiredText,
  address: optionalText,
  email_address: email.nullable(),
  phone_number: z.string().trim().max(50).nullable(),
  linkedin_url: profileLink,
  github_url: profileLink,
  website_url: profileLink,
  experience: z.array(experienceSchema).max(60),
  education: z.array(educationSchema).max(60),
  certification: z.array(certificationSchema).max(60),
  main_skills: z
    .array(z.string().trim().min(1).max(70))
    .max(100)
    .refine(
      (skills) =>
        new Set(skills.map((skill) => skill.toLowerCase())).size ===
        skills.length,
      "Skills must be unique",
    ),
});

export const profileCreateSchema = profileSchema
  .partial()
  .required({ name: true });
export const profilePatchSchema = profileSchema
  .partial()
  .refine(
    (value) => Object.keys(value).length > 0,
    "Provide at least one field",
  );
export const resumeContentSchema = z.record(z.string(), z.json());
export const resumePatchSchema = z.strictObject({
  content: resumeContentSchema,
});

const safeJobUrl = z
  .url({ protocol: /^https?$/ })
  .max(2048)
  .refine((value) => {
    if (!URL.canParse(value)) return false;
    const url = new URL(value);
    return !url.username && !url.password;
  }, "Job URL cannot contain credentials");
export { safeJobUrl };
const bidJobFields = {
  company: requiredText,
  role: requiredText,
  job_description: z.string().max(200_000).nullable().optional(),
  job_url: z
    .string()
    .trim()
    .refine(
      (value) => value === "" || safeJobUrl.safeParse(value).success,
      "Enter a valid HTTP or HTTPS URL",
    )
    .transform((value) => value || null)
    .nullable()
    .optional(),
};

export const bidCreateSchema = z.strictObject({
  profile_id: uuid,
  ...bidJobFields,
  status_id: positiveId.optional(),
  resume_content: resumeContentSchema,
  allow_duplicate: z.boolean().optional(),
});
export const bidPatchSchema = z
  .strictObject({
    ...bidJobFields,
    company: bidJobFields.company.optional(),
    role: bidJobFields.role.optional(),
    profile_id: uuid.optional(),
    status_id: positiveId.optional(),
    unlink_job: z.literal(true).optional(),
  })
  .refine(
    (value) => Object.keys(value).length > 0,
    "Provide at least one field",
  );
export const statusPatchSchema = z.strictObject({ status_id: positiveId });

export const jobSchema = z.strictObject({
  company: requiredText,
  role: requiredText,
  url: safeJobUrl,
  job_description: z.string().trim().max(30000).nullable().optional(),
  work_type: z.enum(workTypes).nullable().optional(),
  employ_type: z.enum(employmentTypes).nullable().optional(),
  location: optionalText.optional(),
  post_datetime: timestamp.nullable().optional(),
});
export const jobPatchSchema = jobSchema
  .partial()
  .refine(
    (value) => Object.keys(value).length > 0,
    "Provide at least one field",
  );
export const blacklistSchema = z.strictObject({ name: requiredText });
export const bidStatusSchema = z.strictObject({
  type: z
    .string()
    .trim()
    .regex(
      /^[a-z][a-z0-9_]{0,49}$/,
      "Use lowercase letters, numbers, and underscores",
    ),
});
export const assignmentSchema = z.strictObject({
  user_id: uuid,
  profile_id: uuid,
});

export const passwordSchema = z
  .string()
  .min(8, "Use at least 8 characters")
  .max(72);
export const signInSchema = z.strictObject({
  email,
  password: z.string().min(1, "Enter your password").max(72),
});
export const signUpSchema = z
  .strictObject({
    name: requiredText,
    email,
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((value) => value.password === value.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords must match",
  });
export const userCreateSchema = z.strictObject({
  name: requiredText,
  email,
  password: passwordSchema,
});
export const userPatchSchema = z.union([
  z.strictObject({ name: requiredText }),
  z.strictObject({ email }),
]);
export const userRoleSchema = z.strictObject({ role: roleSchema });
export const userStatusSchema = z.strictObject({ status: accountStatusSchema });

export const pageQuery = z.strictObject({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(100).optional(),
  sortOrder: z.enum(["asc", "desc"]).default("asc"),
});
export const bidCompanyHistoryQuery = pageQuery
  .pick({ page: true, limit: true })
  .extend({
    profileId: uuid,
    company: requiredText,
  });
export const profileListSchema = pageQuery.extend({
  sortBy: z
    .enum([
      "name",
      "email_address",
      "phone_number",
      "address",
      "created_at",
      "updated_at",
    ])
    .default("name"),
  assignedTo: uuid.optional(),
});
export const bidListSchema = pageQuery
  .extend({
    sortBy: z
      .enum(["datetime", "company", "role", "job_url", "status_id"])
      .default("datetime"),
    sortOrder: z.enum(["asc", "desc"]).default("desc"),
    profileId: uuid.optional(),
    statusId: z.coerce.number().int().positive().max(2147483647).optional(),
    from: timestamp.optional(),
    to: timestamp.optional(),
  })
  .refine(
    ({ from, to }) => !from || !to || Date.parse(from) <= Date.parse(to),
    {
      path: ["to"],
      message: "End date must be at or after start date",
    },
  );
export const jobListSchema = pageQuery.extend({
  sortBy: z
    .enum(["company", "role", "location", "post_datetime"])
    .default("company"),
});
