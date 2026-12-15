import { resumeColumns, templateById } from "@job-bid/shared";
import type {
  AtsCategory,
  AtsKeyword,
  AtsResult,
  Profile,
  ResumeRequest,
} from "@job-bid/shared";

const vocab: Record<string, string[]> = {
  Languages: [
    "JavaScript",
    "TypeScript",
    "Python",
    "Java",
    "C#",
    "C++",
    "Go",
    "Ruby",
    "Rust",
    "Kotlin",
    "Swift",
    "SQL",
  ],
  Frameworks: [
    "React",
    "Next.js",
    "Node.js",
    "Express",
    "Angular",
    "Vue",
    "Django",
    "Spring",
    "Flutter",
    ".NET",
  ],
  Tools: [
    "PostgreSQL",
    "MySQL",
    "MongoDB",
    "Redis",
    "Git",
    "Docker",
    "Kubernetes",
    "AWS",
    "Azure",
    "Google Cloud",
    "Terraform",
    "CI/CD",
    "Jenkins",
    "Figma",
    "Excel",
    "Tableau",
    "Power BI",
  ],
  "Soft skills": [
    "communication",
    "collaboration",
    "leadership",
    "stakeholder management",
    "project management",
    "problem solving",
  ],
  Certifications: [
    "AWS Certification",
    "PMP",
    "CPA",
    "CISSP",
    "Scrum Master",
    "CompTIA",
  ],
  "Industry terminology": [
    "REST APIs",
    "distributed systems",
    "cloud architecture",
    "machine learning",
    "data analysis",
    "accessibility",
    "data pipelines",
    "quality assurance",
    "technical writing",
    "financial reporting",
    "customer service",
    "product design",
    "agile",
    "cybersecurity",
  ],
};
const normalize = (text: string) =>
  " " +
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}+#.]+/gu, " ")
    .replace(/\.(?=\s|$)/g, "")
    .trim() +
  " ";
const has = (corpus: string, term: string) => corpus.includes(normalize(term));
const ignored = new Set(
  "about after and are apply based can company experience for from have help hiring into job join knowledge looking must need our position preferred provide required requirement requirements role skills strong team that the their this using work will with years your you".split(
    " ",
  ),
);

function extract(job: string, verifiedSkills: string[]) {
  const entries = new Map<string, Omit<AtsKeyword, "reason">>();
  const dictionary = Object.entries(vocab).flatMap(([type, terms]) =>
    terms.map((term) => ({ type, term })),
  );
  for (const term of verifiedSkills)
    if (!dictionary.some((item) => normalize(item.term) === normalize(term)))
      dictionary.push({ type: "Technical skills", term });
  let priority: AtsKeyword["priority"] = "unspecified";
  for (const line of job.split(/\n|(?<=[.!?])\s+/)) {
    const heading = line.trim().toLowerCase();
    if (/\b(preferred|nice.to.have|bonus|desirable)\b/.test(heading))
      priority = "preferred";
    else if (/\b(required|must.have|minimum)\b/.test(heading))
      priority = "required";
    const corpus = normalize(line);
    function add(term: string, type: string) {
      const key = normalize(term);
      if (
        !entries.has(key) ||
        (priority === "required" && entries.get(key)?.priority !== "required")
      )
        entries.set(key, { term, type, priority });
    }
    for (const { term, type } of dictionary)
      if (has(corpus, term)) add(term, type);
    for (const years of line.match(
      /\b\d{1,2}\+?\s+years?(?: of experience)?/gi,
    ) ?? [])
      add(years, "Experience requirements");
    for (const phrase of line.match(
      /\b(?:bachelor'?s|master'?s|doctoral)\s+degree\b/gi,
    ) ?? [])
      add(phrase, "Education");
    if (priority !== "unspecified") {
      for (const item of line
        .replace(/^\s*[-*•]\s*/, "")
        .split(/[,;:]/)
        .slice(0, 8)) {
        const term = item
          .replace(
            /^\s*(?:experience with|knowledge of|proficiency in|ability to|familiarity with)\s+/i,
            "",
          )
          .trim()
          .replace(/[.!]$/, "");
        const words = normalize(term)
          .trim()
          .split(" ")
          .filter((word) => word.length > 2 && !ignored.has(word));
        if (
          words.length &&
          term.split(/\s+/).length <= 5 &&
          !dictionary.some((entry) => has(normalize(term), entry.term))
        )
          add(term, "Job requirements");
      }
    }
  }
  return [...entries.values()].slice(0, 55);
}

export function analyzeResume(
  input: ResumeRequest,
  profile?: Profile,
): AtsResult {
  const { formatting } = input;
  const illustrative = input.resume.draft_mode === "illustrative";
  const resume = {
    ...input.resume,
    sections: input.resume.sections.filter(
      (section) => section.visible !== false,
    ),
  };
  const items = resume.sections.flatMap(({ items }) => items);
  const corpus = normalize(
    [
      resume.headline,
      resume.summary,
      ...items.map((item) =>
        [item.title, item.subtitle, ...item.highlights].join(" "),
      ),
    ].join("\n"),
  );
  const verified = normalize(
    profile && !illustrative
      ? [
          ...profile.main_skills,
          ...profile.experience.flatMap((x) => [x.position, x.company]),
          ...profile.education.flatMap((x) => [x.degree, x.field]),
          ...profile.certification.map((x) => x.certification_name),
        ].join("\n")
      : "",
  );
  const jobSkills = illustrative
    ? resume.sections
        .filter(({ kind }) => kind === "skills")
        .flatMap(({ items }) => items.map(({ title }) => title))
        .filter(Boolean)
    : (profile?.main_skills ?? []);
  const entries = extract(input.job_description, jobSkills);
  const usableJob =
    normalize(input.job_description).trim().split(/\s+/).length >= 8 &&
    entries.length > 0;
  const quality_only = !usableJob || (!profile && !illustrative);
  const keywords: AtsResult["keywords"] = {
    matched: [],
    partial: [],
    missing: [],
  };
  if (!quality_only)
    for (const entry of entries) {
      if (
        has(corpus, entry.term) &&
        (illustrative || has(verified, entry.term))
      )
        keywords.matched.push({
          ...entry,
          reason: illustrative
            ? "Present in the draft text."
            : "Present in the resume and supported by the profile.",
        });
      else if (
        !illustrative &&
        (has(verified, entry.term) || has(corpus, entry.term))
      )
        keywords.partial.push({
          ...entry,
          reason: has(verified, entry.term)
            ? "Supported by the profile and missing from the resume."
            : "The resume mentions this. The selected profile does not verify it.",
        });
      else
        keywords.missing.push({
          ...entry,
          reason: illustrative
            ? "Missing from the draft text."
            : "No matching evidence in the selected profile or resume.",
        });
    }
  function coverage(filter: (entry: AtsKeyword) => boolean) {
    const total = Object.values(keywords).flat().filter(filter).length;
    return total
      ? Math.round((100 * keywords.matched.filter(filter).length) / total)
      : null;
  }
  const experience = resume.sections
    .filter((x) => x.kind === "experience")
    .flatMap((x) => x.items)
    .filter((x) => x.title);
  const dated = experience.filter((x) => x.from).length;
  const job = normalize(input.job_description);
  const relevant = experience.filter(
    (item) =>
      (illustrative ||
        profile?.experience.some(
          (row) =>
            normalize(row.position) === normalize(item.title) &&
            normalize(row.company) === normalize(item.subtitle),
        )) &&
      [...item.title.split(" "), ...keywords.matched.map((x) => x.term)].some(
        (term) =>
          (term.length > 2 || term.includes("#")) &&
          !ignored.has(term.toLowerCase()) &&
          has(job, term) &&
          has(normalize([item.title, ...item.highlights].join(" ")), term),
      ),
  ).length;
  const template = templateById(formatting.template);
  const atsPreview =
    formatting.page?.layout && formatting.page.layout !== "template"
      ? resumeColumns(template.layout, formatting.page) === "single"
      : template.ats;
  const checks = [
    !!(resume.email || resume.phone),
    !!resume.summary,
    !!experience.length,
    resume.sections.some(
      (s) => s.kind === "skills" && s.items.some((x) => x.title),
    ),
    ...(experience.length ? [dated === experience.length] : []),
    ...(!illustrative && profile?.education.length
      ? [
          resume.sections.some(
            (s) => s.kind === "education" && s.items.some((x) => x.title),
          ),
        ]
      : []),
    ...(keywords.matched.some((x) => x.type === "Certifications")
      ? [
          resume.sections.some(
            (s) => s.kind === "certifications" && s.items.some((x) => x.title),
          ),
        ]
      : []),
  ];
  const headings = resume.sections
    .filter((section) => section.items.some((item) => item.title))
    .every(
      (section) =>
        section.kind === "custom" ||
        /^(experience|work experience|employment|education|skills|certifications)$/i.test(
          section.title,
        ),
    );
  function category(
    score: number | null,
    weight: number,
    explanation: string,
    suggestion: string,
  ): AtsCategory {
    return {
      score,
      weight,
      explanation:
        score === null
          ? illustrative
            ? "Insufficient job description or draft text to score this category."
            : "Insufficient job or profile information to score this category."
          : explanation,
      suggestion,
    };
  }
  const categories: AtsResult["categories"] = {
    keyword_match: category(
      coverage(() => true),
      30,
      illustrative
        ? `${keywords.matched.length} of ${entries.length} extracted requirements appear in the draft.`
        : `${keywords.matched.length} of ${entries.length} extracted requirements are present and supported.`,
      "Review the keyword groups and surface existing qualifications that are absent from the draft.",
    ),
    skills_match: category(
      coverage((x) =>
        [
          "Languages",
          "Frameworks",
          "Technical skills",
          "Tools",
          "Soft skills",
        ].includes(x.type),
      ),
      20,
      illustrative
        ? "Measures which job skills appear in the draft."
        : "Measures representation of job skills supported by the selected profile.",
      illustrative
        ? "Place relevant skills in Skills or demonstrate them in an experience bullet."
        : "Highlight verified skills in Skills or the work entry where you used them.",
    ),
    experience_relevance: category(
      quality_only || (!illustrative && !profile?.experience.length)
        ? null
        : Math.round((100 * relevant) / Math.max(1, experience.length)),
      20,
      illustrative
        ? `${relevant} of ${experience.length} drafted roles mention relevant responsibilities or technologies.`
        : `${relevant} listed roles match profile experience and contain relevant role or technology evidence.`,
      illustrative
        ? "Describe specific responsibilities and outcomes that relate to the job."
        : "Describe responsibilities and verified accomplishments that relate to the target role.",
    ),
    requirement_coverage: category(
      coverage((x) => x.priority === "required"),
      15,
      "Measures evidence for explicitly required qualifications.",
      "Review required and preferred requirements separately.",
    ),
    structure: category(
      Math.round((100 * checks.filter(Boolean).length) / checks.length),
      10,
      "Checks contact details, summary, experience, relevant sections, and employment dates.",
      "Use standard section headings and add any missing contact details or dates.",
    ),
    formatting: category(
      (atsPreview ? 100 : 72) - (headings ? 0 : 12),
      5,
      atsPreview
        ? "The template uses selectable text and a linear reading order."
        : "A multi-column design can affect text reading order in some ATS software.",
      "Use Classic ATS if the employer asks for a simple single-column document.",
    ),
  };
  const recommendations: AtsResult["recommendations"] = [];
  if (!resume.summary)
    recommendations.push({
      section: "summary",
      text: "Write a brief summary to help the reader connect your existing experience to your goal.",
    });
  if (!resume.email && !resume.phone)
    recommendations.push({
      section: "contact",
      text: "Add an email address or phone so employers can contact you.",
    });
  if (experience.some((item) => !item.highlights.length))
    recommendations.push({
      section: "experience",
      text: illustrative
        ? "Add a specific outcome to each relevant role to show the impact of the work."
        : "Add a specific, verified achievement to each relevant role to explain your contribution.",
    });
  for (const keyword of keywords.partial
    .filter((x) => has(verified, x.term))
    .slice(0, 4))
    recommendations.push({
      section: "skills",
      text: `Your profile supports ${keyword.term}. Where relevant, describe how you used it.`,
    });
  if (!atsPreview)
    recommendations.push({
      section: "format",
      text: "Choose a single-column template when an employer requests strict ATS compatibility.",
    });
  return {
    ...scoreAtsCategories(categories),
    quality_only,
    ...(illustrative && { draft_mode: "illustrative" }),
    categories,
    keywords,
    recommendations,
    warnings: [
      ...(!usableJob
        ? [
            "Add a detailed job description to estimate job-specific compatibility.",
          ]
        : []),
      ...(profile || illustrative
        ? []
        : [
            "Select a profile to verify the qualifications described in the resume.",
          ]),
      ...(!atsPreview
        ? ["Multi-column reading order varies by ATS and document export."]
        : []),
      illustrative
        ? "Illustrative score based on the visible draft text and template. Employers and ATS software may score the same document differently."
        : "This estimate is based on the visible text and template structure. Employers and ATS software can evaluate the same document differently.",
    ],
  };
}

export function scoreAtsCategories(categories: AtsResult["categories"]) {
  const available = Object.values(categories).filter((c) => c.score !== null);
  const overall_score = available.length
    ? Math.round(
        available.reduce((sum, c) => sum + c.score! * c.weight, 0) /
          available.reduce((sum, c) => sum + c.weight, 0),
      )
    : null;
  const score = overall_score ?? 0;
  const classification =
    overall_score === null
      ? "Unavailable"
      : score >= 90
        ? "Excellent"
        : score >= 80
          ? "Very Good"
          : score >= 70
            ? "Good"
            : score >= 60
              ? "Needs Improvement"
              : "Poor";
  return { overall_score, classification };
}
