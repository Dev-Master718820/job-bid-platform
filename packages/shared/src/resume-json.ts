import { z } from "zod";
import {
  blankResumeItem,
  resumeDocumentSchema,
  resumeItemSchema,
  resumeKinds,
} from "./resume-generator.js";
import type { ResumeDocumentData, ResumeItem } from "./resume-generator.js";

const text = z.string().trim().max(400);
const summary = z.string().max(3000);
const date = resumeItemSchema.shape.from.nullish();
const extras = z.json();
const contact = z
  .object({
    name: text.min(1),
    headline: text.nullish(),
    email: resumeDocumentSchema.shape.email.nullish(),
    phone: text.nullish(),
    location: text.nullish(),
    website: resumeDocumentSchema.shape.link.nullish(),
  })
  .catchall(extras);
const entries = z
  .object({
    title: text.optional(),
    name: text.optional(),
    position: text.optional(),
    role: text.optional(),
    company: text.optional(),
    organization: text.optional(),
    location: text.nullish(),
    from: date,
    to: date,
    degree: text.optional(),
    school: text.optional(),
    field: text.optional(),
    certification_name: text.optional(),
    issuer: text.optional(),
    language: text.optional(),
    proficiency: text.optional(),
    publisher: text.optional(),
    issued_date: z.iso.date().optional(),
    subtitle: text.optional(),
    highlights: resumeItemSchema.shape.highlights.optional(),
    description: z.string().trim().max(3000).optional(),
  })
  .catchall(extras);
const skillGroup = z
  .object({ category: text.min(1), items: z.array(text.min(1)).max(100) })
  .catchall(extras);
const item = z.union([text.min(1), entries]);
const itemList = z.array(item).max(100).optional();

export const structuredResumeJsonSchema = z
  .object({
    schema_version: z.literal(1).optional(),
    personal_info: contact,
    summary: summary.nullish(),
    experience: z
      .array(entries.extend({ company: text.min(1), position: text.min(1) }))
      .max(100)
      .optional(),
    education: z
      .array(entries.extend({ school: text.min(1), degree: text.min(1) }))
      .max(100)
      .optional(),
    skills: z
      .array(z.union([text.min(1), skillGroup]))
      .max(100)
      .optional(),
    certifications: itemList,
    projects: itemList,
    languages: itemList,
    awards: itemList,
    publications: itemList,
    volunteer_experience: itemList,
    interests: itemList,
    custom_sections: z
      .array(
        z
          .object({
            title: text.min(1),
            kind: z.enum(resumeKinds).optional(),
            visible: z.boolean().optional(),
            items: z.array(item).max(100).optional(),
            description: z.string().max(3000).optional(),
          })
          .catchall(extras),
      )
      .max(20)
      .optional(),
  })
  .catchall(extras);

function convertItem(value: z.infer<typeof item>): ResumeItem {
  if (typeof value === "string") return { ...blankResumeItem(), title: value };
  const {
    title,
    name,
    degree,
    position,
    role,
    company,
    school,
    organization,
    certification_name,
    issuer,
    language,
    proficiency,
    publisher,
    issued_date,
    subtitle,
    location,
    from,
    to,
    highlights,
    description,
    ...additional
  } = value;
  const titleValue =
    title ||
    name ||
    degree ||
    position ||
    role ||
    certification_name ||
    language;
  const details: Record<string, string> = description ? { description } : {};
  if (issued_date) details.issued_date = issued_date;
  return {
    ...additional,
    ...details,
    title: titleValue || company || school || organization || "",
    subtitle:
      subtitle ||
      company ||
      school ||
      organization ||
      issuer ||
      proficiency ||
      publisher ||
      "",
    location: location ?? "",
    from: from ?? issued_date?.slice(0, 7) ?? "",
    to: to ?? "",
    highlights:
      highlights ??
      (description && description.length <= 700 ? [description] : []),
  };
}

export function normalizeStructuredResume(value: unknown): ResumeDocumentData {
  const {
    personal_info: {
      name,
      headline,
      email,
      phone,
      location,
      website,
      ...contactExtras
    },
    summary,
    experience,
    education,
    skills,
    certifications,
    projects,
    languages,
    awards,
    publications,
    volunteer_experience,
    interests,
    custom_sections,
    ...other
  } = structuredResumeJsonSchema.parse(value);
  const sections: ResumeDocumentData["sections"] = [];
  if (experience)
    sections.push({
      title: "Experience",
      kind: "experience",
      items: experience.map(convertItem),
    });
  if (education)
    sections.push({
      title: "Education",
      kind: "education",
      items: education.map((entry) => ({
        ...convertItem(entry),
        title: entry.school,
        subtitle: [entry.degree, entry.field].filter(Boolean).join(" · "),
      })),
    });
  if (skills) {
    const skillItems = skills.flatMap((entry) => {
      if (typeof entry === "string") return [convertItem(entry)];
      const { category, items, ...fields } = entry;
      return items.map((title) => ({
        ...blankResumeItem(),
        title,
        subtitle: category,
        skill_group: fields,
      }));
    });
    if (skillItems.length > 100)
      throw new Error("Skills must contain no more than 100 entries.");
    const skill_groups = skills.flatMap((entry) => {
      if (typeof entry === "string") return [];
      const { items: _items, ...rest } = entry;
      return [rest];
    });
    sections.push({
      title: "Skills",
      kind: "skills",
      items: skillItems,
      skill_groups,
    });
  }
  if (certifications)
    sections.push({
      title: "Certifications",
      kind: "certifications",
      items: certifications.map(convertItem),
    });
  for (const [title, items] of [
    ["Projects", projects],
    ["Languages", languages],
    ["Awards", awards],
    ["Publications", publications],
    ["Volunteer Experience", volunteer_experience],
    ["Interests", interests],
  ] as const)
    if (items)
      sections.push({ title, kind: "custom", items: items.map(convertItem) });
  for (const {
    items,
    kind,
    title,
    description,
    ...section
  } of custom_sections ?? []) {
    sections.push({
      ...section,
      ...(description ? { description } : {}),
      title,
      kind: kind ?? "custom",
      items:
        items?.map(convertItem) ??
        (description ? [convertItem({ title, description })] : []),
    });
  }
  return resumeDocumentSchema.parse({
    ...other,
    ...(Object.keys(contactExtras).length
      ? { personal_info: contactExtras }
      : {}),
    name,
    headline: headline ?? "",
    email: email ?? "",
    phone: phone ?? "",
    location: location ?? "",
    link: website ?? "",
    summary: summary ?? "",
    sections,
  });
}

export const sampleResumeJson = {
  schema_version: 1,
  personal_info: {
    name: "John Smith",
    headline: "Senior Software Engineer",
    email: "john@example.com",
    phone: "+1 555 0100",
    location: "New York, USA",
    website: "https://example.com",
  },
  summary:
    "Experienced software engineer building accessible web applications.",
  experience: [
    {
      company: "Example Company",
      position: "Software Engineer",
      location: "New York",
      from: "2021-01",
      to: null,
      highlights: ["Developed web applications."],
    },
  ],
  education: [],
  skills: [
    { category: "Programming", items: ["TypeScript", "React", "Node.js"] },
  ],
  certifications: [],
  projects: [],
};

const legacyText = z.string().max(400);
const legacyResumeSchema = z
  .object({
    schema_version: z.literal(1).optional(),
    name: legacyText.min(1),
    headline: legacyText.optional(),
    email: z.email().optional(),
    phone: legacyText.optional(),
    location: legacyText.optional(),
    link: resumeDocumentSchema.shape.link.optional(),
    summary: z.string().max(3000).optional(),
    skills: z.array(legacyText).max(100).optional(),
    experience: z
      .array(
        z
          .object({
            company: legacyText,
            role: legacyText,
            start_date: date,
            end_date: date,
            highlights: z.array(z.string().min(1).max(700)).max(20).optional(),
          })
          .catchall(extras),
      )
      .max(100)
      .optional(),
    education: z
      .array(
        z
          .object({
            school: legacyText,
            degree: legacyText,
            field: legacyText.optional(),
            graduation_year: z.number().int().min(1900).max(2100).optional(),
          })
          .catchall(extras),
      )
      .max(100)
      .optional(),
  })
  .catchall(extras);
export function importResumeContent(value: unknown): ResumeDocumentData {
  if (
    value &&
    typeof value === "object" &&
    "sections" in value &&
    Array.isArray(value.sections)
  ) {
    value = {
      ...value,
      sections: value.sections.map((section: unknown) => {
        if (
          !section ||
          typeof section !== "object" ||
          !("items" in section) ||
          !Array.isArray(section.items)
        )
          return section;
        return {
          ...section,
          items: section.items.map((item: unknown) =>
            item && typeof item === "object" && "to" in item && item.to === null
              ? { ...item, to: "" }
              : item,
          ),
        };
      }),
    };
  }
  const current = resumeDocumentSchema.safeParse(value);
  if (current.success) return current.data;
  if (value && typeof value === "object" && "personal_info" in value)
    return normalizeStructuredResume(value);
  if (value && typeof value === "object" && "sections" in value)
    return resumeDocumentSchema.parse(value);
  const {
    name,
    headline,
    email,
    phone,
    location,
    link,
    summary,
    experience,
    education,
    skills,
    ...metadata
  } = legacyResumeSchema.parse(value);
  return resumeDocumentSchema.parse({
    ...metadata,
    name,
    headline: headline ?? "",
    email: email ?? "",
    phone: phone ?? "",
    location: location ?? "",
    link: link ?? "",
    summary: summary ?? "",
    sections: [
      {
        kind: "experience",
        title: "Experience",
        items: (experience ?? []).map(
          ({ role, company, start_date, end_date, highlights, ...item }) => ({
            ...blankResumeItem(),
            ...item,
            title: role,
            subtitle: company,
            from: start_date ?? "",
            to: end_date ?? "",
            highlights: highlights ?? [],
          }),
        ),
      },
      {
        kind: "education",
        title: "Education",
        items: (education ?? []).map(
          ({ school, degree, field, graduation_year, ...item }) => ({
            ...blankResumeItem(),
            ...item,
            title: school,
            subtitle: [degree, field, graduation_year]
              .filter(Boolean)
              .join(" · "),
          }),
        ),
      },
      {
        kind: "skills",
        title: "Skills",
        items: (skills ?? []).map((title) => ({
          ...blankResumeItem(),
          title,
        })),
      },
    ],
  });
}
