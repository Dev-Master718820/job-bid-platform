import { afterEach, describe, expect, it, vi } from "vitest";
import {
  defaultResumeFormatting,
  importResumeContent,
  migrateResumeFormatting,
  paintSchema,
  resumeTemplateCatalog,
  resumeFormattingSchema,
  resumePageDimensions,
  resumeFromProfile,
} from "@job-bid/shared";
import type { Profile, ResumeRequest } from "@job-bid/shared";
import { analyzeResume } from "../src/services/ats-analysis.service.js";
import {
  fillTailoredSummary,
  tailorResume,
} from "../src/services/resume-tailor.js";

const profile: Profile = {
  id: "75000000-0000-4000-8000-000000000001",
  created_at: "",
  updated_at: "",
  name: "Avery Smith",
  address: null,
  email_address: "avery@example.com",
  phone_number: null,
  experience: [
    {
      position: "Backend Engineer",
      company: "Pine",
      location: "",
      from: "2022-02",
      to: null,
      work_type: "remote",
      employment_type: "full_time",
    },
  ],
  main_skills: ["TypeScript", "PostgreSQL"],
  education: [],
  certification: [],
};
const resume = resumeFromProfile(profile);
const input: ResumeRequest = {
  profile_id: profile.id,
  resume,
  formatting: defaultResumeFormatting(),
  job_description:
    "Required: TypeScript, PostgreSQL, Kubernetes\nPreferred: AWS Certification. Join our backend engineer team.",
};

afterEach(() => vi.unstubAllGlobals());

describe("resume analysis and templates", () => {
  it("scores supported evidence and keeps required and preferred gaps separate", () => {
    const result = analyzeResume(input, profile);
    expect(result.quality_only).toBe(false);
    expect(result.keywords.matched.map((x) => x.term)).toEqual(
      expect.arrayContaining(["TypeScript", "PostgreSQL"]),
    );
    expect(result.keywords.missing).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ term: "Kubernetes", priority: "required" }),
        expect.objectContaining({
          term: "AWS Certification",
          priority: "preferred",
        }),
      ]),
    );
    const categories = Object.values(result.categories);
    expect(categories.reduce((sum, category) => sum + category.weight, 0)).toBe(
      100,
    );
    const available = categories.filter((item) => item.score !== null);
    expect(result.overall_score).toBe(
      Math.round(
        available.reduce((sum, item) => sum + item.score! * item.weight, 0) /
          available.reduce((sum, item) => sum + item.weight, 0),
      ),
    );
  });
  it("gives no credit for self-reported additions that the profile cannot verify", () => {
    const resume = {
      ...input.resume,
      summary: "Kubernetes and AWS Certification",
    };
    const result = analyzeResume({ ...input, resume }, profile);
    expect(result.keywords.matched.some((x) => x.term === "Kubernetes")).toBe(
      false,
    );
    expect(result.keywords.partial).toEqual(
      expect.arrayContaining([expect.objectContaining({ term: "Kubernetes" })]),
    );
    expect(
      result.recommendations.some((x) => x.text.includes("Kubernetes")),
    ).toBe(false);
  });
  it("reports document quality when job requirements or profile evidence are unavailable", () => {
    for (const result of [
      analyzeResume({ ...input, job_description: "" }, profile),
      analyzeResume(input),
    ]) {
      expect(result.quality_only).toBe(true);
      expect(result.categories.keyword_match.score).toBeNull();
      expect(result.categories.structure.score).not.toBeNull();
    }
  });
  it("does not penalize the multi-color banner solely for using a gradient", () => {
    const banner = analyzeResume(input, profile);
    const creative = analyzeResume(
      { ...input, formatting: defaultResumeFormatting("portfolio") },
      profile,
    );
    expect(banner.categories.formatting.score).toBeGreaterThan(
      creative.categories.formatting.score!,
    );
    expect(
      new Set(resumeTemplateCatalog.map((template) => template.layout)).size,
    ).toBe(12);
  });
  it("migrates legacy color strings, preserves version 2 settings and validates stops", () => {
    const legacy = migrateResumeFormatting({
      schema_version: 1,
      template: "classic",
      colors: { page_background: "#FEFDFD" },
    });
    expect(legacy).toMatchObject({
      schema_version: 2,
      template: "classic",
      colors: { page_background: { type: "solid", value: "#FEFDFD" } },
    });
    expect(migrateResumeFormatting(legacy)).toEqual(legacy);
    expect(
      paintSchema.safeParse({
        type: "radial-gradient",
        stops: [{ color: "#FFFFFF", position: 110, opacity: 1 }],
        opacity: 1,
      }).success,
    ).toBe(false);
  });
  it("imports the legacy bid resume JSON shape without inventing sections or facts", () => {
    const imported = importResumeContent({
      name: "Avery",
      summary: "Backend engineer",
      skills: ["PostgreSQL"],
      experience: [
        {
          company: "Pine",
          role: "Engineer",
          start_date: "2022-02",
          highlights: ["Developed reporting APIs."],
        },
      ],
    });
    expect(imported.sections[0].items[0]).toMatchObject({
      title: "Engineer",
      subtitle: "Pine",
      from: "2022-02",
      highlights: ["Developed reporting APIs."],
    });
    expect(imported.sections[1].items).toEqual([]);
  });
});

describe("AI tailoring response validation", () => {
  it("fills an empty summary using only profile-backed, visible resume facts", () => {
    const revised = fillTailoredSummary(
      {
        ...resume,
        sections: [
          ...resume.sections,
          {
            kind: "skills",
            title: "Skills",
            items: [
              {
                title: "Kubernetes",
                subtitle: "",
                location: "",
                from: "",
                to: "",
                highlights: [],
              },
            ],
          },
        ],
      },
      profile,
    );
    expect(revised.summary).toContain("Backend Engineer at Pine");
    expect(revised.summary).toContain("PostgreSQL");
    expect(revised.summary).not.toContain("Kubernetes");
    expect(
      fillTailoredSummary(
        { ...resume, summary: "Candidate-written summary." },
        profile,
      ).summary,
    ).toBe("Candidate-written summary.");
  });
  it("accepts only a reordering of the supplied facts", async () => {
    const fetcher = vi.fn(async (_url: string, _init: RequestInit) =>
      Response.json({
        output: [
          {
            content: [
              {
                type: "output_text",
                text: JSON.stringify({ order: [[0], [], [1, 0], []] }),
              },
            ],
          },
        ],
      }),
    );
    vi.stubGlobal("fetch", fetcher);
    const result = await tailorResume(input, {
      key: "fixture-key",
      model: "fixture-model",
    });
    expect(result.sections[2].items.map((item) => item.title)).toEqual([
      "PostgreSQL",
      "TypeScript",
    ]);
    expect(result.sections[0]).toEqual(input.resume.sections[0]);
    const init: RequestInit = fetcher.mock.calls[0][1];
    expect(JSON.parse(String(init.body))).toMatchObject({
      store: false,
      max_output_tokens: 8192,
    });
    expect(init.body).not.toContain(profile.email_address);
  });
  it("uses Luna's fast mode and applies only grounded bullet edits", async () => {
    const draft = structuredClone(input);
    draft.resume.sections[0].items[0].highlights = [
      "Built 14 services using Spring Boot.",
      "Helped plan the Kubernetes migration.",
    ];
    const fetcher = vi.fn(async (_url: string, _init: RequestInit) =>
      Response.json({
        status: "completed",
        output: [
          {
            content: [
              {
                type: "output_text",
                text: JSON.stringify({
                  order: [[0], [], [1, 0], []],
                  edits: [
                    {
                      section: 0,
                      item: 0,
                      bullet: 0,
                      text: "Built services using Spring Boot.",
                    },
                    {
                      section: 0,
                      item: 0,
                      bullet: 1,
                      text: "Led the Kubernetes migration.",
                    },
                  ],
                }),
              },
            ],
          },
        ],
      }),
    );
    vi.stubGlobal("fetch", fetcher);
    const result = await tailorResume(draft, {
      key: "fixture-key",
      model: "gpt-6-luna",
    });
    expect(result.sections[0].items[0].highlights).toEqual([
      "Built services using Spring Boot.",
      "Helped plan the Kubernetes migration.",
    ]);
    expect(JSON.parse(String(fetcher.mock.calls[0][1].body))).toMatchObject({
      reasoning: { effort: "none" },
    });
  });

  it.each([
    [401, "invalid_api_key", "TAILOR_CREDENTIALS"],
    [404, "model_not_found", "TAILOR_MODEL_ACCESS"],
    [429, "insufficient_quota", "TAILOR_QUOTA"],
    [429, "rate_limit_exceeded", "TAILOR_PROVIDER_LIMIT"],
  ])("classifies provider failure %s %s", async (status, code, expected) => {
    vi.stubGlobal("fetch", async () =>
      Response.json(
        { error: { code, message: "private upstream text" } },
        { status },
      ),
    );
    await expect(
      tailorResume(input, { key: "fixture-key", model: "fixture-model" }),
    ).rejects.toMatchObject({ code: expected });
  });

  it("reports a response that exhausted the output budget", async () => {
    vi.stubGlobal("fetch", async () =>
      Response.json({
        status: "incomplete",
        incomplete_details: { reason: "max_output_tokens" },
        output: [],
      }),
    );
    await expect(
      tailorResume(input, { key: "fixture-key", model: "fixture-model" }),
    ).rejects.toMatchObject({ code: "TAILOR_INCOMPLETE" });
  });

  it("rejects duplicate indices and reports unavailable configuration before network requests", async () => {
    const fetcher = vi.fn(async (_url: string, _init: RequestInit) =>
      Response.json({
        output: [
          {
            content: [
              {
                type: "output_text",
                text: JSON.stringify({ order: [[0], [], [0, 0], []] }),
              },
            ],
          },
        ],
      }),
    );
    vi.stubGlobal("fetch", fetcher);
    await expect(tailorResume(input, {})).rejects.toMatchObject({
      status: 503,
    });
    expect(fetcher).not.toHaveBeenCalled();
    await expect(
      tailorResume(input, { key: "fixture-key", model: "fixture-model" }),
    ).rejects.toMatchObject({ status: 502 });
  });
});

describe("resume JSON exchange", () => {
  it("normalizes the versioned format, retains optional metadata and keeps ongoing employment", () => {
    const result = importResumeContent({
      schema_version: 1,
      personal_info: {
        name: "John Smith",
        headline: "Engineer",
        email: "john@example.com",
        website: "https://example.com",
        pronouns: "he/him",
      },
      summary: "An experienced engineer.",
      experience: [
        {
          company: "Example Company",
          position: "Software Engineer",
          from: "2021-01",
          to: null,
          location: "Denver",
          highlights: ["Built applications."],
          work_type: "remote",
        },
      ],
      skills: [{ category: "Programming", items: ["TypeScript", "React"] }],
      education: [],
      certifications: [],
      projects: [
        {
          name: "Task manager",
          description: "A shared planning app.",
          link: "https://example.com/project",
        },
      ],
      languages: ["English"],
      awards: ["Contributor award"],
      publications: [{ title: "Engineering notes" }],
      volunteer_experience: [{ role: "Mentor", organization: "Tech club" }],
      interests: ["Cycling"],
      custom_sections: [
        {
          title: "Personal details",
          visible: false,
          items: [{ title: "Detail", tag: "custom" }],
        },
      ],
      portfolio_theme: { color: "blue" },
    });
    expect(result).toMatchObject({
      name: "John Smith",
      link: "https://example.com",
      personal_info: { pronouns: "he/him" },
      portfolio_theme: { color: "blue" },
    });
    expect(result.sections[0].items[0]).toMatchObject({
      title: "Software Engineer",
      subtitle: "Example Company",
      to: "",
      work_type: "remote",
    });
    expect(
      result.sections.find((section) => section.kind === "skills")?.items,
    ).toMatchObject([
      { title: "TypeScript", subtitle: "Programming" },
      { title: "React" },
    ]);
    expect(
      result.sections.find((section) => section.title === "Projects")?.items[0],
    ).toMatchObject({
      title: "Task manager",
      link: "https://example.com/project",
    });
    expect(result.sections.at(-1)).toMatchObject({
      title: "Personal details",
      visible: false,
      items: [{ tag: "custom" }],
    });
    expect(importResumeContent({ ...result, name: "Updated Name" })).toEqual({
      ...result,
      name: "Updated Name",
    });
  });
  it("reports malformed optional fields and unsupported schema versions", () => {
    expect(() =>
      importResumeContent({
        schema_version: 77,
        personal_info: { name: "Person" },
      }),
    ).toThrow(/Invalid input/);
    expect(() =>
      importResumeContent({
        schema_version: 1,
        personal_info: { name: "Person" },
        publications: "wrong",
      }),
    ).toThrow(/publications/);
  });
  it("can rank a resume with no job description and pass the selected model and editing prompt", async () => {
    const fetcher = vi.fn(async (_url: string, _init: RequestInit) =>
      Response.json({
        output: [
          {
            content: [
              {
                type: "output_text",
                text: JSON.stringify({ order: [[0], [], [1, 0], []] }),
              },
            ],
          },
        ],
      }),
    );
    vi.stubGlobal("fetch", fetcher);
    const tailored = await tailorResume(
      {
        ...input,
        job_description: "",
        custom_prompt: "Prioritize database experience",
        company: "Example",
      },
      { key: "fixture-key", model: "chosen-test-model" },
    );
    expect(tailored.sections[2].items.map((item) => item.title)).toEqual([
      "PostgreSQL",
      "TypeScript",
    ]);
    const request = JSON.parse(String(fetcher.mock.calls[0][1].body));
    expect(request.model).toBe("chosen-test-model");
    expect(JSON.parse(request.input)).toMatchObject({
      preferences: "Prioritize database experience",
      job: { company: "Example", description: "" },
    });
    expect(
      analyzeResume(
        { ...input, resume: tailored, job_description: "" },
        profile,
      ).quality_only,
    ).toBe(true);
  });
});

describe("resume layout formatting", () => {
  it("retains older formats and validates optional page settings", () => {
    const old = defaultResumeFormatting("classic");
    expect(migrateResumeFormatting(old)).toEqual(old);
    const custom = resumeFormattingSchema.parse({
      ...old,
      font: "verdana",
      page: {
        size: "Letter",
        orientation: "landscape",
        layout: "sidebar-left",
        margin: { left: 12 },
        padding: { top: 34 },
      },
      typography: { bodyAlign: "right" },
      sectionTitles: { rule: "dashed", case: "uppercase" },
      bullets: { style: "dash", indent: 24 },
    });
    expect(resumePageDimensions(custom.page)).toEqual({
      width: 279.4,
      height: 215.9,
    });
    expect(migrateResumeFormatting(custom)).toEqual(custom);
    expect(
      resumeFormattingSchema.safeParse({
        ...custom,
        page: { margin: { left: 55 } },
      }).success,
    ).toBe(false);
  });
  it("evaluates the selected column layout when estimating ATS formatting", () => {
    const formatting = defaultResumeFormatting("classic");
    const baseline = analyzeResume({ ...input, formatting }, profile);
    const withSidebar = analyzeResume(
      {
        ...input,
        formatting: { ...formatting, page: { layout: "sidebar-left" } },
      },
      profile,
    );
    expect(withSidebar.categories.formatting.score).toBeLessThan(
      baseline.categories.formatting.score!,
    );
  });
});
