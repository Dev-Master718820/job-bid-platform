import OpenAI from "openai";
import { z } from "zod";
import {
  defaultIllustrativeResumePrompt,
  defaultResumeGenerationPrompt,
  resumeDocumentSchema,
  resumeFromProfile,
  resumeKinds,
  type Profile,
  type ResumeDocumentData,
  type ResumeGenerationRequest,
  type ResumeGenerationResult,
} from "@job-bid/shared";
import { instructionsForResume } from "../prompts/resume-tailoring.prompt.js";
import { resumeAiClient } from "./resume-ai-client.js";
import { HttpError } from "../utils/http.js";

const text = z.string();
const nullableCount = z.number().int().positive().nullable();
const outputSchema = z.strictObject({
  resume: z.strictObject({
    name: text,
    headline: text,
    email: text,
    phone: text,
    location: text,
    link: text,
    summary: text,
    sections: z.array(
      z.strictObject({
        kind: z.enum(resumeKinds),
        title: text,
        items: z.array(
          z.strictObject({
            title: text,
            subtitle: text,
            location: text,
            from: text,
            to: text,
            highlights: z.array(text),
            evidence: z.array(text),
          }),
        ),
      }),
    ),
  }),
  warnings: z.array(text),
  checks: z.strictObject({
    summary_sentences: nullableCount,
    summary_words: nullableCount,
    experience_bullets: z.number().int().nonnegative().nullable(),
    role_bullet_counts: z.array(
      z.strictObject({
        employer: text,
        role_index: z.number().int().nonnegative().nullable(),
        count: z.number().int().nonnegative(),
      }),
    ),
    section_order: z.array(text),
    excluded_sections: z.array(text),
    omit_metrics: z.boolean(),
    custom_skill_groups: z.boolean(),
    excluded_credentials: z.array(text),
    max_pages: nullableCount,
  }),
});
type ModelOutput = z.infer<typeof outputSchema>;
type ModelResume = ModelOutput["resume"];

// The provider still receives the strict schema. Locally, ancillary metadata
// and omitted optional text should not invalidate an otherwise usable draft.
const optionalText = z
  .string()
  .nullish()
  .transform((value) => value ?? "");
const modelSection = outputSchema.shape.resume.shape.sections.element;
const modelItem = modelSection.shape.items.element;
const illustrativeOutput = outputSchema.shape.resume.extend({
  name: optionalText,
  headline: optionalText,
  email: optionalText,
  phone: optionalText,
  location: optionalText,
  link: optionalText,
  summary: optionalText,
  sections: z.array(
    modelSection.extend({
      items: z.array(
        modelItem.extend({
          subtitle: optionalText,
          location: optionalText,
          from: optionalText,
          to: optionalText,
          highlights: z
            .array(text)
            .nullish()
            .transform((value) => value ?? []),
          evidence: z
            .array(text)
            .nullish()
            .transform((value) => value ?? []),
        }),
      ),
    }),
  ),
});
const modelEnvelope = z.object({
  resume: z.unknown(),
  warnings: z.unknown().optional(),
  checks: z.unknown().optional(),
});
const emptyChecks: ModelOutput["checks"] = {
  summary_sentences: null,
  summary_words: null,
  experience_bullets: null,
  role_bullet_counts: [],
  section_order: [],
  excluded_sections: [],
  omit_metrics: false,
  custom_skill_groups: false,
  excluded_credentials: [],
  max_pages: null,
};

function readModelOutput(content: string, illustrative: boolean): ModelOutput {
  const envelope = modelEnvelope.parse(JSON.parse(content));
  const rawChecks = z
    .record(z.string(), z.unknown())
    .safeParse(envelope.checks);
  const checks = outputSchema.shape.checks.safeParse(
    rawChecks.success
      ? {
          custom_skill_groups: false,
          excluded_credentials: [],
          ...rawChecks.data,
        }
      : rawChecks.data,
  );
  const warnings = Array.isArray(envelope.warnings)
    ? envelope.warnings.filter(
        (value): value is string => typeof value === "string",
      )
    : [];
  return {
    resume: (illustrative
      ? illustrativeOutput
      : outputSchema.shape.resume
    ).parse(envelope.resume),
    checks: checks.success ? checks.data : emptyChecks,
    warnings,
  };
}

const responseFormat = {
  type: "json_schema",
  name: "generated_resume",
  strict: true,
  schema: z.toJSONSchema(outputSchema, { target: "draft-7" }),
} as const;

const normalize = (value: string) =>
  value.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
const normalizedIncludes = (source: string, excerpt: string) =>
  !!excerpt.trim() && normalize(source).includes(normalize(excerpt));
function hasSkill(source: string, skill: string) {
  if (!skill.trim()) return false;
  const escaped = normalize(skill).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(
    `(?:^|[^\\p{L}\\p{N}])${escaped}(?:$|[^\\p{L}\\p{N}])`,
    "u",
  ).test(normalize(source));
}
const same = (left: string, right: string | null) =>
  normalize(left) === normalize(right ?? "");
const metrics = (value: string) =>
  value.match(
    /(?:[$€£]\s*\d+(?:[.,]\d+)*|\b\d+(?:[.,]\d+)*\s*(?:%|percent\b|[kmb]\b|\+|engineers?\b|(?:micro)?services?\b|users?\b|requests?\b|years?\b|teams?\b|projects?\b|customers?\b|databases?\b))/gi,
  ) ?? [];

function employmentEvidence(row: Profile["experience"][number] | undefined) {
  return [
    row?.description,
    ...(row?.responsibilities ?? []),
    ...(row?.achievements ?? []),
    ...(row?.technologies ?? []),
    ...(row?.projects ?? []),
  ].filter((value): value is string => !!value);
}

function preserveCredentials(
  draft: ModelResume,
  profile: Profile,
  exclusions: string[],
  excludedCredentials: string[],
): ModelResume {
  const omitted = new Set(exclusions.map(normalize));
  const excludesEducation = [
    "education",
    "academic background",
    "academic history",
  ].some((name) => omitted.has(name));
  const excludesCertifications = [
    "certification",
    "certifications",
    "credentials",
    "professional certifications",
  ].some((name) => omitted.has(name));
  const credentials = new Set(excludedCredentials.map(normalize));
  const official = resumeFromProfile(profile)
    .sections.filter(
      (section) =>
        ((section.kind === "education" && !excludesEducation) ||
          (section.kind === "certifications" && !excludesCertifications)) &&
        section.items.length,
    )
    .map((section) => ({
      ...section,
      items: section.items
        .filter((item) => !credentials.has(normalize(item.title)))
        .map((item) => ({ ...item, evidence: [] })),
    }));
  const pending = new Map(
    official
      .filter((section) => section.items.length)
      .map((section) => [section.kind, section]),
  );
  const sections = draft.sections.flatMap((section) => {
    if (omitted.has(normalize(section.title)) || omitted.has(section.kind))
      return [];
    if (section.kind !== "education" && section.kind !== "certifications")
      return [section];
    const saved = pending.get(section.kind);
    pending.delete(section.kind);
    return saved
      ? [{ ...saved, title: section.title.trim() || saved.title }]
      : [];
  });
  return {
    ...draft,
    summary:
      omitted.has("summary") || omitted.has("professional summary")
        ? ""
        : draft.summary,
    sections: [...sections, ...pending.values()],
  };
}

const skillCategoryAliases: Record<string, string> = {
  language: "Programming Languages",
  languages: "Programming Languages",
  "programming language": "Programming Languages",
  "programming languages": "Programming Languages",
  frontend: "Frontend",
  "front end": "Frontend",
  "frontend and full stack": "Frontend",
  backend: "Backend",
  "back end": "Backend",
  database: "Databases",
  databases: "Databases",
  "databases and data modeling": "Databases",
};

const knownSkillCategories: Record<string, string> = {
  "node.js": "Backend",
  nodejs: "Backend",
  express: "Backend",
  "express.js": "Backend",
  fastapi: "Backend",
  django: "Backend",
  "spring boot": "Backend",
  react: "Frontend",
  "react.js": "Frontend",
  angular: "Frontend",
  vue: "Frontend",
  postgresql: "Databases",
  mysql: "Databases",
  mongodb: "Databases",
  redis: "Databases",
};

function normalizeSkills(
  draft: ModelResume,
  customGroups: boolean,
): ModelResume {
  const seen = new Set<string>();
  return {
    ...draft,
    sections: draft.sections.map((section) =>
      section.kind !== "skills"
        ? section
        : {
            ...section,
            items: section.items.flatMap((item) => {
              const embedded = /^([^:]+):\s+(.+)$/.exec(item.title);
              const label = (
                item.subtitle.trim() ||
                embedded?.[1] ||
                ""
              ).replace(/:$/, "");
              return (embedded?.[2] ?? item.title)
                .split(/[,;]\s+/)
                .flatMap((value) => {
                  const title = value.trim();
                  const key = normalize(title);
                  if (!key || seen.has(key)) return [];
                  seen.add(key);
                  const subtitle =
                    customGroups || !label
                      ? label
                      : (knownSkillCategories[key] ??
                        skillCategoryAliases[normalize(label)] ??
                        label);
                  return [{ ...item, title, subtitle }];
                });
            }),
          },
    ),
  };
}

function normalizeMonth(value: string) {
  return /^(\d{4}-(?:0[1-9]|1[0-2]))(?:-\d{2})?$/.exec(value.trim())?.[1] ?? "";
}

function repairIllustrativeResume(
  draft: ModelResume,
  profile: Profile,
  prompt: string,
) {
  const warnings = new Set<string>();
  const sections = draft.sections.flatMap((section) => {
    const items = section.items.flatMap((source) => {
      const from = normalizeMonth(source.from);
      const end = normalizeMonth(source.to);
      const item = {
        ...source,
        from,
        to: from && end < from ? "" : end,
        highlights: source.highlights
          .map((bullet) => bullet.trim())
          .filter(Boolean),
      };
      if (
        (source.from.trim() && !item.from) ||
        (source.to.trim() &&
          !item.to &&
          !/^(present|current|ongoing)$/i.test(source.to.trim()))
      )
        warnings.add(
          "A date that could not be read as a valid month was left blank.",
        );
      return [item];
    });
    if (section.items.length && !items.length) return [];
    return [
      {
        ...section,
        title:
          section.title.trim() ||
          {
            experience: "Experience",
            education: "Education",
            skills: "Skills",
            certifications: "Certifications",
            custom: "Additional information",
          }[section.kind],
        items,
      },
    ];
  });
  const { email, phone, location, link } = resumeDocumentSchema.shape;
  const contact = (
    field: z.ZodType<string>,
    requested: string,
    saved: string | null,
  ) => {
    if (!requested.trim() || !saved) return "";
    const parsed = field.safeParse(saved);
    return parsed.success ? parsed.data : "";
  };
  return {
    resume: {
      ...draft,
      name: profile.name,
      email: contact(email, draft.email, profile.email_address),
      phone: contact(phone, draft.phone, profile.phone_number),
      location: contact(location, draft.location, profile.address),
      link:
        same(draft.link, profile.website_url ?? null) ||
        normalizedIncludes(prompt, draft.link)
          ? contact(link, draft.link, draft.link)
          : "",
      sections,
    },
    warnings: [...warnings],
  };
}

function validateFacts(
  output: ModelOutput["resume"],
  profile: Profile,
  userPrompt: string,
  illustrative: boolean,
) {
  const issues: string[] = [];
  const warnings: string[] = [];
  if (!same(output.name, profile.name))
    issues.push("Use the candidate's verified name.");
  const contacts = [
    [output.email, profile.email_address],
    [output.phone, profile.phone_number],
    [output.location, profile.address],
  ] as const;
  if (contacts.some(([value, original]) => value && !same(value, original)))
    issues.push(
      "Preserve the candidate's verified contact details or omit them.",
    );
  if (
    output.link &&
    !same(output.link, profile.website_url ?? null) &&
    !normalizedIncludes(userPrompt, output.link)
  )
    issues.push("Omit the unsupported contact link.");
  const documentedSkills = [
    ...profile.main_skills,
    ...profile.experience.flatMap(employmentEvidence),
    ...profile.education.map(({ degree, field }) => degree + " " + field),
    ...profile.certification.map(
      ({ certification_name }) => certification_name,
    ),
  ];

  for (const section of output.sections) {
    for (const item of section.items) {
      if (section.kind === "experience") {
        if (illustrative) continue;
        const row = profile.experience.find(
          (entry) =>
            same(item.title, entry.position) &&
            same(item.subtitle, entry.company) &&
            item.from === entry.from &&
            item.to === (entry.to ?? "") &&
            same(item.location, entry.location),
        );
        const namedInPrompt = [
          item.title,
          item.subtitle,
          item.from,
          ...(item.to ? [item.to] : []),
          ...(item.location ? [item.location] : []),
        ].every((value) => normalizedIncludes(userPrompt, value));
        const matchingEmployer = profile.experience.some((entry) =>
          same(item.subtitle, entry.company),
        );
        if (!row && (matchingEmployer || !namedInPrompt)) {
          issues.push(
            `Preserve the verified employer, title, dates, and location for each included experience entry.`,
          );
          continue;
        }
        const sources = employmentEvidence(row);
        if (
          item.highlights.length === 0 &&
          sources.every((source) => !source.trim())
        ) {
          warnings.push(
            `No experience bullets were generated for ${item.subtitle} because supporting details were limited. Add responsibilities or achievements to the profile or prompt.`,
          );
        }
        if (
          item.highlights.length !== item.evidence.length ||
          item.highlights.some((bullet, index) => {
            const quote = item.evidence[index] ?? "";
            const supported =
              sources.some((source) => normalizedIncludes(source, quote)) ||
              (normalizedIncludes(userPrompt, quote) &&
                normalizedIncludes(quote, item.subtitle));
            return (
              !supported ||
              metrics(bullet).some(
                (metric) => !normalizedIncludes(quote, metric),
              )
            );
          })
        ) {
          issues.push(
            "Each experience bullet needs evidence from the same role or an explicit user statement naming its employer. Omit any unsupported metrics or bullets.",
          );
        }
      } else if (
        section.kind === "skills" &&
        !illustrative &&
        !documentedSkills.some((source) => hasSkill(source, item.title)) &&
        !item.evidence.some(
          (quote) =>
            normalizedIncludes(userPrompt, quote) &&
            hasSkill(quote, item.title),
        )
      ) {
        issues.push(
          "Use individual technical skills documented in the profile or explicitly stated as candidate facts in the user prompt.",
        );
      }
    }
  }
  return { issues: [...new Set(issues)], warnings: [...new Set(warnings)] };
}

function checkCompliance(
  resume: ResumeDocumentData,
  checks: ModelOutput["checks"],
  illustrative: boolean,
) {
  const issues: string[] = [];
  const count = checks.experience_bullets;
  const entries = resume.sections
    .filter(({ kind }) => kind === "experience")
    .flatMap(({ items }) => items);
  if (
    count !== null &&
    entries.some(({ highlights }) => highlights.length !== count)
  )
    issues.push(
      `The prompt requested ${count} experience bullets per entry.${illustrative ? "" : " Use that count when sufficient evidence exists."}`,
    );
  for (const {
    employer,
    role_index,
    count: expected,
  } of checks.role_bullet_counts) {
    const role =
      role_index === null
        ? entries.find((entry) => same(entry.subtitle, employer))
        : entries[role_index];
    if (role?.highlights.length !== expected) {
      const label =
        role?.subtitle ||
        employer ||
        (role_index !== null ? `role ${role_index + 1}` : "the requested role");
      issues.push(
        `${label} has ${role?.highlights.length ?? 0} experience bullets. The prompt requested ${expected}.`,
      );
    }
  }

  if (
    illustrative &&
    !entries.some(({ highlights }) => highlights.length) &&
    checks.experience_bullets !== 0 &&
    !checks.role_bullet_counts.some(({ count }) => count === 0) &&
    !checks.excluded_sections.some((section) =>
      /experience|employment|work\s+history/i.test(section),
    )
  ) {
    issues.push(
      "Add a work history with concrete illustrative experience bullets, even when the profile lists only employer names and dates.",
    );
  }

  const summary = resume.summary.trim();
  if (checks.summary_sentences !== null) {
    const sentences = [
      ...new Intl.Segmenter("en", { granularity: "sentence" }).segment(summary),
    ].length;
    if (sentences !== checks.summary_sentences)
      issues.push(
        `The summary has ${sentences} sentences. The prompt requested ${checks.summary_sentences}.`,
      );
  }
  if (checks.summary_words !== null) {
    const words = summary.split(/\s+/).filter(Boolean).length;
    if (
      Math.abs(words - checks.summary_words) >
      Math.max(3, checks.summary_words * 0.15)
    )
      issues.push(
        `The summary has ${words} words. The prompt requested approximately ${checks.summary_words}.`,
      );
  }
  const sections = [
    ...(summary ? ["professional summary"] : []),
    ...resume.sections.map(({ title }) => normalize(title)),
  ];
  const positions = checks.section_order.map((name) =>
    sections.indexOf(normalize(name)),
  );
  if (
    positions.some(
      (position, index) =>
        position < 0 || (index > 0 && position <= positions[index - 1]),
    )
  )
    issues.push(
      "The generated section names or order differ from the prompt. Follow the requested section names and ordering.",
    );
  if (
    checks.excluded_sections.some((name) => sections.includes(normalize(name)))
  )
    issues.push(
      "The generated resume includes a section the prompt asked to exclude.",
    );
  if (
    checks.omit_metrics &&
    [
      resume.headline,
      summary,
      ...resume.sections.flatMap(({ items }) =>
        items.flatMap(({ highlights }) => highlights),
      ),
    ].some((value) => metrics(value).length)
  )
    issues.push(
      "The generated prose contains numerical metrics the prompt asked to omit.",
    );
  return issues;
}

function providerError(error: unknown): never {
  if (error instanceof HttpError) throw error;
  if (error instanceof OpenAI.APIConnectionTimeoutError)
    throw new HttpError(
      504,
      "TAILOR_TIMEOUT",
      "AI generation timed out. Try again or select a faster configured model.",
    );
  if (error instanceof OpenAI.APIError) {
    if (error.status === 401)
      throw new HttpError(
        503,
        "TAILOR_CREDENTIALS",
        "The AI provider rejected the server API key. Ask your administrator to update it.",
      );
    if (
      error.code === "insufficient_quota" ||
      error.type === "insufficient_quota" ||
      error.code === "billing_hard_limit_reached"
    )
      throw new HttpError(
        503,
        "TAILOR_QUOTA",
        "The AI project has reached its API quota. Ask your administrator to check billing and limits.",
      );
    if (
      error.status === 403 ||
      error.status === 404 ||
      error.code === "model_not_found"
    )
      throw new HttpError(
        503,
        "TAILOR_MODEL_ACCESS",
        "The AI project cannot use this model. Choose another configured model or ask your administrator to check access.",
      );
    if (error.status === 429)
      throw new HttpError(
        429,
        "TAILOR_PROVIDER_LIMIT",
        "The AI provider is rate-limiting requests. Try again shortly.",
      );
    if (error.status === 400)
      throw new HttpError(
        422,
        "TAILOR_MODEL_UNSUPPORTED",
        "The AI provider rejected this request. Verify that the selected model supports structured resume generation, or use a shorter prompt and job description.",
      );
  }
  throw new HttpError(
    502,
    "TAILOR_FAILED",
    "AI generation could not reach or receive a valid response from the provider. Try again.",
  );
}

export async function tailorResume(
  input: Pick<
    ResumeGenerationRequest,
    "custom_prompt" | "job_description" | "draft_mode"
  >,
  profile: Profile,
  config: { key: string; model: string },
): Promise<ResumeGenerationResult> {
  const {
    name,
    email_address,
    phone_number,
    address,
    experience,
    education,
    certification,
    main_skills,
  } = profile;
  const illustrative = input.draft_mode === "illustrative";
  const defaultPrompt = illustrative
    ? defaultIllustrativeResumePrompt
    : defaultResumeGenerationPrompt;
  const prompt = input.custom_prompt.trim()
    ? input.custom_prompt
    : defaultPrompt;
  const userMessage = {
    CANDIDATE_PROFILE: {
      name,
      email_address,
      phone_number,
      address,
      experience,
      education,
      certification,
      main_skills,
      linkedin_url: profile.linkedin_url ?? null,
      github_url: profile.github_url ?? null,
      website_url: profile.website_url ?? null,
    },
    TARGET_JOB_DESCRIPTION: input.job_description ?? "",
  };
  const serialized = JSON.stringify(userMessage);
  if (serialized.length + prompt.length > 350_000)
    throw new HttpError(
      422,
      "TAILOR_INPUT_TOO_LARGE",
      "The selected profile and instructions exceed the generation limit. Reduce optional profile details or use a shorter prompt or job description.",
    );

  const client = resumeAiClient(config.key, 55_000);
  // The deadline covers model access verification and at most two generation calls.
  const signal = AbortSignal.timeout(100_000);
  let correction: string[] = [];
  let failureReason = "The model returned an unreadable resume.";
  let validatedDraft: ResumeGenerationResult | undefined;
  try {
    await client.models.retrieve(config.model, { timeout: 10_000, signal });
    for (let attempt = 0; attempt < 2; attempt++) {
      let response: OpenAI.Responses.Response;
      try {
        response = await client.responses.create(
          {
            model: config.model,
            store: false,
            max_output_tokens: 16_384,
            ...(config.model === "gpt-6-luna" && {
              reasoning: { effort: "low" as const },
            }),
            instructions: instructionsForResume(illustrative),
            input: [
              { role: "user", content: serialized },
              ...(correction.length
                ? [
                    {
                      role: "developer" as const,
                      content:
                        "Generate a fresh answer from the same three inputs. Address these validation findings while preserving the user's original request: " +
                        JSON.stringify(correction),
                    },
                  ]
                : []),
              { role: "user", content: prompt },
            ],
            text: { format: responseFormat },
          },
          { signal },
        );
      } catch (error) {
        const retryable =
          error instanceof OpenAI.APIConnectionError ||
          (error instanceof OpenAI.APIError && (error.status ?? 0) >= 500);
        if (!retryable || signal.aborted) throw error;
        if (attempt === 0) continue;
        if (validatedDraft) break;
        throw error;
      }
      if (response.status === "incomplete") {
        if (response.incomplete_details?.reason === "max_output_tokens") {
          if (attempt === 0) {
            correction = [
              "Fit the complete resume into the response budget. Shorten the prose while keeping the requested roles and bullets.",
            ];
            continue;
          }
          if (validatedDraft) break;
        }
        throw new HttpError(
          502,
          "TAILOR_INCOMPLETE",
          "The model returned an incomplete resume. Your current draft is still available.",
        );
      }
      if (response.status === "failed") {
        if (response.error?.code === "server_error") {
          if (attempt === 0) continue;
          if (validatedDraft) break;
        }
        throw new HttpError(
          502,
          "TAILOR_FAILED",
          "The AI provider could not complete resume generation. Your current draft is still available.",
        );
      }
      if (
        response.output.some(
          (item) =>
            item.type === "message" &&
            item.content.some((part) => part.type === "refusal"),
        )
      )
        throw new HttpError(
          422,
          "TAILOR_DECLINED",
          "The AI model declined this input. Try revising the generation prompt or job description.",
        );
      let output: ModelOutput;
      try {
        output = readModelOutput(response.output_text, illustrative);
      } catch {
        failureReason = "The model returned an unreadable resume.";
        correction = [
          "Return a complete JSON object conforming to the supplied schema.",
        ];
        continue;
      }
      const recovered = illustrative
        ? repairIllustrativeResume(output.resume, profile, prompt)
        : { resume: output.resume, warnings: [] };
      const candidate = normalizeSkills(
        preserveCredentials(
          recovered.resume,
          profile,
          output.checks.excluded_sections,
          output.checks.excluded_credentials,
        ),
        output.checks.custom_skill_groups,
      );
      const omitted = new Set(output.checks.excluded_sections.map(normalize));
      const omitLinks = omitted.has("links") || omitted.has("contact links");
      const facts = validateFacts(candidate, profile, prompt, illustrative);
      const parsed = resumeDocumentSchema.safeParse({
        ...candidate,
        link:
          omitLinks || omitted.has("website") || omitted.has("portfolio")
            ? ""
            : candidate.link || profile.website_url || "",
        ...(!omitLinks &&
          !omitted.has("linkedin") &&
          profile.linkedin_url && { linkedin: profile.linkedin_url }),
        ...(!omitLinks &&
          !omitted.has("github") &&
          profile.github_url && { github: profile.github_url }),
        ...(illustrative && { draft_mode: "illustrative" }),
        sections: candidate.sections.map((section) => ({
          ...section,
          items: section.items.map(({ evidence: _evidence, ...item }) => item),
        })),
      });
      if (!parsed.success) {
        const fields = parsed.error.issues
          .slice(0, 4)
          .map(({ path }) => path.join("."));
        failureReason = `The model returned invalid resume fields (${fields.join(", ")}).`;
        correction = [
          `Correct these resume fields: ${fields.join(", ")}.`,
          ...facts.issues,
        ];
        continue;
      }
      if (facts.issues.length) {
        failureReason = facts.issues[0];
        correction = facts.issues;
        continue;
      }
      if (
        !parsed.data.headline &&
        !parsed.data.summary &&
        !parsed.data.sections.some(({ items }) => items.length)
      ) {
        failureReason = "The model returned an empty resume.";
        correction = [
          "Return a substantive resume with the content requested by the user.",
        ];
        continue;
      }
      const compliance = checkCompliance(
        parsed.data,
        output.checks,
        illustrative,
      );
      const draft: ResumeGenerationResult = {
        resume: parsed.data,
        warnings: [
          ...new Set([
            ...output.warnings.filter((warning) => warning.trim()),
            ...recovered.warnings,
            ...facts.warnings,
            ...compliance,
          ]),
        ],
        generation: {
          model: config.model,
          corrected: attempt > 0,
          requested_pages: output.checks.max_pages,
        },
      };
      if (compliance.length && attempt === 0) {
        validatedDraft = draft;
        correction = compliance;
        continue;
      }
      return draft;
    }
    if (validatedDraft) return validatedDraft;
    throw new HttpError(
      502,
      "TAILOR_INVALID",
      `${failureReason} Your previous draft is still available.`,
    );
  } catch (error) {
    if (signal.aborted)
      throw new HttpError(
        504,
        "TAILOR_TIMEOUT",
        "AI generation timed out. Try again or choose a faster model.",
      );
    providerError(error);
  }
}
