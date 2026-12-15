import { z } from "zod";
import {
  resumeFontSchema,
  resumePageSchema,
  resumeTypographySchema,
  resumeSectionTitleSchema,
  resumeBulletsSchema,
} from "./resume-layout.js";
import type { Profile } from "./index.js";

const line = z.string().trim().max(400);
const month = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
  .or(z.literal(""));
export const resumeKinds = [
  "experience",
  "education",
  "skills",
  "certifications",
  "custom",
] as const;
export const resumeItemSchema = z
  .object({
    title: line,
    subtitle: line,
    location: line,
    from: month,
    to: month,
    highlights: z.array(z.string().trim().min(1).max(700)).max(20),
  })
  .catchall(z.json())
  .refine(
    (item) => !item.from || !item.to || item.to >= item.from,
    "End month must follow the start month",
  );
export const resumeDocumentSchema = z
  .object({
    schema_version: z.literal(1).optional(),
    draft_mode: z.literal("illustrative").optional(),
    name: line.min(1),
    headline: line,
    email: z.email().or(z.literal("")),
    phone: line,
    location: line,
    link: z
      .url({ protocol: /^https?$/ })
      .max(400)
      .or(z.literal("")),
    linkedin: z
      .url({ protocol: /^https?$/ })
      .max(400)
      .or(z.literal(""))
      .optional(),
    github: z
      .url({ protocol: /^https?$/ })
      .max(400)
      .or(z.literal(""))
      .optional(),
    summary: z.string().trim().max(3000),
    sections: z
      .array(
        z
          .object({
            kind: z.enum(resumeKinds),
            title: line.min(1),
            visible: z.boolean().optional(),
            items: z.array(resumeItemSchema).max(100),
          })
          .catchall(z.json()),
      )
      .max(20),
  })
  .catchall(z.json());

export type ResumeDocumentData = z.infer<typeof resumeDocumentSchema>;
export type ResumeItem = z.infer<typeof resumeItemSchema>;
export const blankResumeItem = (): ResumeItem => ({
  title: "",
  subtitle: "",
  location: "",
  from: "",
  to: "",
  highlights: [],
});
export function groupResumeSkills(items: readonly ResumeItem[]) {
  const groups = new Map<string, { label: string; skills: string[] }>();
  for (const { title, subtitle } of items) {
    if (!title.trim()) continue;
    const label = subtitle.trim().replace(/:$/, "").trimEnd();
    const key = label.toLocaleLowerCase("en-US");
    const group = groups.get(key) ?? { label, skills: [] };
    if (
      !group.skills.some((skill) => skill.toLowerCase() === title.toLowerCase())
    )
      group.skills.push(title);
    groups.set(key, group);
  }
  return [...groups.values()];
}
export function resumeFromProfile(profile: Profile): ResumeDocumentData {
  return {
    name: profile.name,
    headline: profile.experience[0]?.position ?? "",
    email: profile.email_address ?? "",
    phone: profile.phone_number ?? "",
    location: profile.address ?? "",
    link: profile.website_url ?? "",
    ...(profile.linkedin_url && { linkedin: profile.linkedin_url }),
    ...(profile.github_url && { github: profile.github_url }),
    summary: "",
    sections: [
      {
        title: "Experience",
        kind: "experience",
        items: profile.experience.map((row) => ({
          ...blankResumeItem(),
          title: row.position,
          subtitle: row.company,
          location: row.location,
          from: row.from,
          to: row.to ?? "",
        })),
      },
      {
        title: "Education",
        kind: "education",
        items: profile.education.map((row) => ({
          ...blankResumeItem(),
          title: row.school,
          subtitle: [row.degree, row.field].filter(Boolean).join(" · "),
          location: row.location,
          from: row.from,
          to: row.to ?? "",
        })),
      },
      {
        title: "Skills",
        kind: "skills",
        items: profile.main_skills.map((title) => ({
          ...blankResumeItem(),
          title,
        })),
      },
      {
        title: "Certifications",
        kind: "certifications",
        items: profile.certification.map((row) => ({
          ...blankResumeItem(),
          title: row.certification_name,
          from: row.issued_date.slice(0, 7),
        })),
      },
    ],
  };
}

export const resumeColorTargets = {
  Backgrounds: [
    "page_background",
    "header_background",
    "footer_background",
    "left_sidebar",
    "right_sidebar",
    "section_background",
    "heading_background",
    "experience_background",
    "skills_background",
    "contact_background",
    "custom_background",
  ],
  Text: [
    "name_text",
    "headline_text",
    "contact_text",
    "heading_text",
    "body_text",
    "company_text",
    "title_text",
    "date_text",
    "education_text",
    "skills_text",
    "certification_text",
    "link_text",
    "bullet_text",
    "footer_text",
  ],
  Accents: [
    "page_border",
    "section_border",
    "sidebar_border",
    "divider",
    "accent",
    "shape",
    "underline",
  ],
} as const;
export const resumeColorKeys = [
  ...resumeColorTargets.Backgrounds,
  ...resumeColorTargets.Text,
  ...resumeColorTargets.Accents,
] as const;
export type ResumeColorKey = (typeof resumeColorKeys)[number];
export const hexColor = z
  .string()
  .regex(/^#[0-9a-f]{6}$/i, "Use a 6-digit HEX color");
const opacity = z.number().min(0).max(1);
const stops = z
  .array(
    z.strictObject({
      color: hexColor,
      opacity,
      position: z.number().min(0).max(100),
    }),
  )
  .min(2)
  .max(8);
export const paintSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("solid"), value: hexColor, opacity }),
  z.strictObject({ type: z.literal("transparent") }),
  z.strictObject({
    type: z.literal("linear-gradient"),
    angle: z.number().min(0).max(360),
    opacity,
    stops,
  }),
  z.strictObject({ type: z.literal("radial-gradient"), opacity, stops }),
]);
export type ResumePaint = z.infer<typeof paintSchema>;
export const solid = (value: string): ResumePaint => ({
  type: "solid",
  value,
  opacity: 1,
});
export const gradient = (
  first: string,
  last: string,
  angle = 135,
): ResumePaint => ({
  type: "linear-gradient",
  angle,
  opacity: 1,
  stops: [
    { color: first, position: 0, opacity: 1 },
    { color: last, position: 100, opacity: 1 },
  ],
});

export const resumeTemplateCatalog = [
  {
    id: "classic",
    name: "Classic ATS",
    category: "ATS Friendly",
    description: "Traditional type and one clear reading column.",
    layout: "classic",
    ats: true,
    accent: "#27496B",
    ink: "#1B2738",
    end: "#FFFFFF",
  },
  {
    id: "minimal",
    name: "Minimal Elegant",
    category: "Minimal",
    description: "Quiet typography and generous white space.",
    layout: "minimal",
    ats: true,
    accent: "#756652",
    ink: "#27221E",
    end: "#FAF7F2",
  },
  {
    id: "gradient",
    name: "Modern Gradient",
    category: "Modern",
    description: "An indigo-to-violet banner above a clean body.",
    layout: "banner",
    ats: true,
    accent: "#233B92",
    ink: "#162447",
    end: "#6933A4",
  },
  {
    id: "midnight",
    name: "Midnight Executive",
    category: "Executive",
    description: "A navy left rail with understated gold accents.",
    layout: "left",
    ats: false,
    accent: "#182A47",
    ink: "#24334A",
    end: "#AE8952",
  },
  {
    id: "ocean",
    name: "Ocean Professional",
    category: "Professional",
    description: "A teal header and a narrow contact strip.",
    layout: "contact",
    ats: true,
    accent: "#086278",
    ink: "#123741",
    end: "#124D90",
  },
  {
    id: "portfolio",
    name: "Creative Portfolio",
    category: "Creative",
    description: "An asymmetric purple-and-rose feature block.",
    layout: "feature",
    ats: false,
    accent: "#702259",
    ink: "#3F2435",
    end: "#A32961",
  },
  {
    id: "corporate",
    name: "Corporate Blue",
    category: "Professional",
    description: "A blue right sidebar balanced against work history.",
    layout: "right",
    ats: false,
    accent: "#1E4F91",
    ink: "#1C334C",
    end: "#DBEAFE",
  },
  {
    id: "emerald",
    name: "Emerald Modern",
    category: "Modern",
    description: "Green accents and a vertical experience timeline.",
    layout: "timeline",
    ats: true,
    accent: "#146A4D",
    ink: "#1B3C30",
    end: "#D1F5E3",
  },
  {
    id: "sunset",
    name: "Sunset Creative",
    category: "Creative",
    description: "A coral gradient and structured skills cards.",
    layout: "cards",
    ats: false,
    accent: "#913A37",
    ink: "#432C30",
    end: "#703E85",
  },
  {
    id: "luxury",
    name: "Luxury Executive",
    category: "Executive",
    description: "A centered masthead with charcoal and warm gold.",
    layout: "center",
    ats: true,
    accent: "#262626",
    ink: "#282727",
    end: "#BB9B55",
  },
  {
    id: "scandinavian",
    name: "Scandinavian Minimal",
    category: "Minimal",
    description: "A muted side-by-side heading and airy sections.",
    layout: "split",
    ats: true,
    accent: "#43595C",
    ink: "#293839",
    end: "#ECF1EE",
  },
  {
    id: "tech",
    name: "Tech Professional",
    category: "Modern",
    description: "Cyan accents and inline skills above experience.",
    layout: "tech",
    ats: true,
    accent: "#155A70",
    ink: "#182E3C",
    end: "#D7F5FA",
  },
] as const;

const ids = resumeTemplateCatalog.map(({ id }) => id);
export const resumeFormattingSchema = z.strictObject({
  schema_version: z.literal(2),
  template: z.enum(ids),
  colors: z.partialRecord(z.enum(resumeColorKeys), paintSchema),
  font: resumeFontSchema,
  density: z.enum(["compact", "standard", "airy"]),
  decorations: z.boolean(),
  photoPlaceholder: z.boolean(),
  border: z.strictObject({
    width: z.number().min(0).max(12),
    style: z.enum(["solid", "dashed", "dotted", "double"]),
    radius: z.number().min(0).max(30),
  }),
  footer: z.string().max(160),
  page: resumePageSchema.optional(),
  typography: resumeTypographySchema.optional(),
  sectionTitles: resumeSectionTitleSchema.optional(),
  bullets: resumeBulletsSchema.optional(),
  sectionColors: z
    .record(
      z.string().max(430),
      z.strictObject({
        background: paintSchema.optional(),
        heading: paintSchema.optional(),
      }),
    )
    .optional(),
});
export type ResumeFormatting = z.infer<typeof resumeFormattingSchema>;
export const templateById = (id: string) =>
  resumeTemplateCatalog.find((item) => item.id === id) ??
  resumeTemplateCatalog[0];
export function defaultResumeFormatting(
  template: ResumeFormatting["template"] = "gradient",
): ResumeFormatting {
  const t = templateById(template);
  const hero = ["banner", "contact", "feature", "cards", "center"].includes(
    t.layout,
  );
  return {
    schema_version: 2,
    template,
    font: ["classic", "center", "minimal"].includes(t.layout)
      ? "serif"
      : "sans",
    density: "standard",
    decorations: !["classic", "minimal", "split"].includes(t.layout),
    photoPlaceholder: false,
    footer: "",
    border: { width: 0, style: "solid", radius: 0 },
    colors: {
      page_background: solid("#FFFFFF"),
      body_text: solid(t.ink),
      name_text: solid(hero ? "#FFFFFF" : t.ink),
      headline_text: solid(hero ? "#FFFFFF" : t.accent),
      contact_text: solid(hero ? "#FFFFFF" : t.ink),
      heading_text: solid(t.accent),
      divider: solid("#DCE5EC"),
      accent: solid(t.accent),
      shape: solid(t.end),
      ...(hero && {
        header_background:
          t.layout === "center" ? solid(t.accent) : gradient(t.accent, t.end),
      }),
      ...(t.layout === "left" && {
        left_sidebar: gradient("#E6EDF7", "#F4F0E5"),
        header_background: solid("#F7F4ED"),
      }),
      ...(t.layout === "right" && {
        right_sidebar: solid(t.end),
        header_background: solid("#F0F6FC"),
      }),
      ...(t.layout === "feature" && {
        right_sidebar: gradient("#FBECF5", "#F5EAF0"),
      }),
      ...(t.layout === "cards" && { skills_background: solid("#FBEFE9") }),
      ...(t.layout === "split" && { header_background: solid("#EDF1EF") }),
      ...(t.layout === "tech" && {
        skills_background: solid(t.end),
        header_background: solid("#EFFAFA"),
      }),
    },
  };
}

export function migrateResumeFormatting(value: unknown): ResumeFormatting {
  const current = resumeFormattingSchema.safeParse(value);
  if (current.success) return current.data;
  const legacy = z
    .object({
      schema_version: z.literal(1).optional(),
      template: z.enum(ids).optional(),
      colors: z.partialRecord(z.enum(resumeColorKeys), hexColor).optional(),
      font: z.enum(["sans", "serif", "mono"]).optional(),
    })
    .parse(value);
  const defaults = defaultResumeFormatting(legacy.template);
  const overrides = Object.fromEntries(
    Object.entries(legacy.colors ?? {}).map(([key, color]) => [
      key,
      solid(color),
    ]),
  );
  return {
    ...defaults,
    font: legacy.font ?? defaults.font,
    colors: { ...defaults.colors, ...overrides },
  };
}
export const resumeJobDescriptionLimit = 40_000;
export const resumePromptLimit = 16_000;
export const defaultResumeGenerationPrompt = `Generate a complete, professional resume based on my candidate profile and the target job description.

Tailor the headline and summary to the role and my actual qualifications. Prioritize relevant experience and technical skills. Write specific, natural experience bullets using my documented responsibilities, technologies, projects, and achievements. Use job keywords where they accurately describe my experience. Preserve names, historical titles, dates, education, and certifications. Flag gaps in the available information.

Return a complete resume.`;

export const defaultIllustrativeResumePrompt = `Generate a complete, professional resume example based on my candidate profile and the target job description.

Tailor the headline, summary, and skills to the role. Write concrete, varied experience bullets for every listed role, even when the profile provides only job titles and dates. Use plausible illustrative projects, responsibilities, technologies, and achievements that fit the role. Keep the supplied dates for reused employment entries. Use relevant job keywords naturally.

Return a complete resume.`;

export const resumeRequestSchema = z.strictObject({
  profile_id: z.uuid().optional(),
  resume: resumeDocumentSchema,
  formatting: resumeFormattingSchema,
  job_description: z.string().trim().max(resumeJobDescriptionLimit),
});
export type ResumeRequest = z.infer<typeof resumeRequestSchema>;
export const jobSourceUrl = z
  .string()
  .trim()
  .max(2048)
  .pipe(z.url({ protocol: /^https?$/ }))
  .refine((value) => {
    const url = new URL(value);
    return !url.username && !url.password;
  }, "Enter a public HTTP or HTTPS URL without credentials");
export const jobExtractionRequestSchema = z.strictObject({ url: jobSourceUrl });
export const jobExtractionResultSchema = z.strictObject({
  company: z.string().max(255).nullable(),
  role: z.string().max(255).nullable(),
  job_description: z.string().min(1).max(resumeJobDescriptionLimit),
  location: z.string().max(255).nullable(),
  employment_type: z.string().max(255).nullable(),
});
export type ExtractedJob = z.infer<typeof jobExtractionResultSchema>;
export const resumeGenerationRequestSchema = z.strictObject({
  profile_id: z.uuid(),
  draft_mode: z.literal("illustrative").optional(),
  job_description: z
    .string()
    .max(
      resumeJobDescriptionLimit,
      `Job description must be ${resumeJobDescriptionLimit.toLocaleString("en-US")} characters or fewer.`,
    )
    .nullish(),
  custom_prompt: z
    .string()
    .max(
      resumePromptLimit,
      `Generation prompt must be ${resumePromptLimit.toLocaleString("en-US")} characters or fewer.`,
    )
    .default(""),
  model: z.string().trim().min(1).max(100).optional(),
});
export type ResumeGenerationRequest = z.infer<
  typeof resumeGenerationRequestSchema
>;
export const resumeGenerationResultSchema = z.strictObject({
  resume: resumeDocumentSchema,
  warnings: z.array(z.string()),
  generation: z.strictObject({
    model: z.string(),
    corrected: z.boolean(),
    requested_pages: z.number().int().positive().nullable(),
  }),
});
export type ResumeGenerationResult = z.infer<
  typeof resumeGenerationResultSchema
>;

const scoreSchema = z.number().int().min(0).max(100).nullable();
const atsCategorySchema = z.object({
  score: scoreSchema,
  weight: z.number(),
  explanation: z.string(),
  suggestion: z.string(),
});
const atsKeywordSchema = z.object({
  term: z.string(),
  type: z.string(),
  priority: z.enum(["required", "preferred", "unspecified"]),
  reason: z.string(),
});
export const atsResultSchema = z.object({
  overall_score: scoreSchema,
  classification: z.string(),
  quality_only: z.boolean(),
  scoring_method: z.enum(["openai", "rules"]).optional(),
  draft_mode: z.literal("illustrative").optional(),
  categories: z.object({
    keyword_match: atsCategorySchema,
    skills_match: atsCategorySchema,
    experience_relevance: atsCategorySchema,
    requirement_coverage: atsCategorySchema,
    structure: atsCategorySchema,
    formatting: atsCategorySchema,
  }),
  keywords: z.object({
    matched: z.array(atsKeywordSchema),
    partial: z.array(atsKeywordSchema),
    missing: z.array(atsKeywordSchema),
  }),
  recommendations: z.array(z.object({ section: z.string(), text: z.string() })),
  warnings: z.array(z.string()),
});

export type AtsResult = z.infer<typeof atsResultSchema>;
export type AtsCategory = z.infer<typeof atsCategorySchema>;
export type AtsKeyword = z.infer<typeof atsKeywordSchema>;
