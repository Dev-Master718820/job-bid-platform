import {
  blankResumeItem,
  resumeDocumentSchema,
  resumeFonts,
  resumePaper,
  type ResumeDocumentData,
  type ResumeFormatting,
} from "@job-bid/shared";

export type TemplateLine = {
  text: string;
  kind?: "name" | "section" | "entry" | "bullet";
};

export function matchResumeFont(
  name: string,
): ResumeFormatting["font"] | undefined {
  const normalized = name.toLowerCase().replace(/[^a-z]/g, "");
  return (
    (
      Object.entries(resumeFonts) as [
        ResumeFormatting["font"],
        readonly string[],
      ][]
    ).find(([, [label]]) =>
      normalized.includes(label.toLowerCase().replace(/[^a-z]/g, "")),
    )?.[0] ??
    (normalized === "sansserif"
      ? "sans"
      : normalized === "serif"
        ? "serif"
        : normalized === "monospace"
          ? "mono"
          : undefined)
  );
}

export function inferResumePage(
  width: number,
  height: number,
): ResumeFormatting["page"] {
  if (!width || !height) return undefined;
  const portrait = width <= height;
  const sizes = Object.entries(resumePaper) as [
    keyof typeof resumePaper,
    readonly [number, number],
  ][];
  const distance = ([w, h]: readonly [number, number]) =>
    Math.abs(w - Math.min(width, height)) +
    Math.abs(h - Math.max(width, height));
  return {
    size: sizes.reduce((best, size) =>
      distance(size[1]) < distance(best[1]) ? size : best,
    )[0],
    orientation: portrait ? "portrait" : "landscape",
    layout: "single",
  };
}

const email = /[\w.!#$%&'*+/=?^`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+/i;
const website = /(?:https?:\/\/|www\.)[^\s·|]+/i;
const phone = /(?:\+?\d[\d(). -]{7,}\d|\(\d{3}\)[\d -]{7,}\d)/;
const bullet = /^\s*(?:[•●◦▪■‣–—-]|\d{1,2}[.)])\s+/;
const summaryHeading =
  /^(?:(?:professional|career|executive) )?(?:summary|profile|objective|about(?: me)?)$/i;

function sectionKind(
  label: string,
): ResumeDocumentData["sections"][number]["kind"] | undefined {
  if (
    /^(?:(?:work|professional|relevant|career|industry|technical) )?(?:experience|employment|work history|employment history)$/i.test(
      label,
    )
  )
    return "experience";
  if (
    /^(?:education(?: and qualifications)?|qualifications|academic (?:background|history))$/i.test(
      label,
    )
  )
    return "education";
  if (
    /^(?:(?:technical|core|professional|key|relevant) )?(?:skills(?: and technologies)?|technologies|competencies|expertise|tools)$/i.test(
      label,
    )
  )
    return "skills";
  if (
    /^(?:certifications?(?: and licenses)?|licenses(?: and certifications)?|credentials)$/i.test(
      label,
    )
  )
    return "certifications";
  if (
    /^(?:projects|awards|languages|publications|volunteering|interests|references|achievements|professional development)$/i.test(
      label,
    )
  )
    return "custom";
}

function splitText(text: string, max: number) {
  const parts: string[] = [];
  let rest = text.trim();
  while (rest.length > max) {
    const lastSpace = rest.lastIndexOf(" ", max);
    const end = lastSpace > max / 2 ? lastSpace : max;
    parts.push(rest.slice(0, end));
    rest = rest.slice(end).trimStart();
  }
  if (rest) parts.push(rest);
  return parts;
}

export function reconstructResume(lines: TemplateLine[]): ResumeDocumentData {
  const content = lines
    .map((line) => ({ ...line, text: line.text.replace(/\s+/g, " ").trim() }))
    .filter(({ text }) => text);
  if (!content.length)
    throw Error(
      "No selectable text was found. Use a text-based PDF or an editable Word document.",
    );
  const explicitName = content.findIndex(
    (line) => line.kind === "name" && !email.test(line.text),
  );
  const firstLine =
    explicitName <= 0 &&
    /^(?:resume|curriculum vitae|cv)$/i.test(content[0].text) &&
    content.length > 1
      ? 1
      : Math.max(0, explicitName);
  const name = content[firstLine].text;
  const resume: ResumeDocumentData = {
    name: name.slice(0, 400),
    headline: "",
    email: "",
    phone: "",
    location: "",
    link: "",
    summary: "",
    sections: [],
  };
  let current: ResumeDocumentData["sections"][number] | undefined;
  let inSummary = false;
  let header = true;
  function openSection(
    title: string,
    kind: NonNullable<ReturnType<typeof sectionKind>>,
  ) {
    if (resume.sections.length >= 20)
      throw Error(
        "This document has more than 20 sections. Import a shorter version.",
      );
    const section = { title: title.slice(0, 400), kind, items: [] };
    resume.sections.push(section);
    return section;
  }
  function addItem(title = "") {
    current ??= openSection("Additional information", "custom");
    if (current.items.length >= 100)
      throw Error(
        "A document section has more than 100 entries. Import a shorter version.",
      );
    const item = { ...blankResumeItem(), title };
    current.items.push(item);
    return item;
  }
  function addHighlights(text: string) {
    for (const part of splitText(text, 700)) {
      const previous = current?.items.at(-1);
      const item =
        previous && previous.highlights.length < 20 ? previous : addItem();
      item.highlights.push(part);
    }
  }
  for (const [index, line] of content.entries()) {
    if (index === firstLine) continue;
    const { text, kind } = line;
    if (index < firstLine && /^(?:resume|curriculum vitae|cv)$/i.test(text))
      continue;
    const heading = text.replace(/:$/, "");
    const commonHeading =
      heading.length <= 48 && !/[.!?]/.test(heading)
        ? sectionKind(heading)
        : undefined;
    if (
      kind !== "bullet" &&
      !bullet.test(text) &&
      (kind === "section" || commonHeading || summaryHeading.test(heading))
    ) {
      header = false;
      inSummary = summaryHeading.test(heading);
      current = inSummary
        ? undefined
        : openSection(heading, commonHeading ?? "custom");
      continue;
    }
    if (header) {
      const foundEmail = text.match(email)?.[0];
      const foundLink = text.match(website)?.[0]?.replace(/[),.;]+$/, "");
      const foundPhone = text
        .replace(foundLink ?? "", "")
        .match(phone)?.[0]
        ?.trim();
      if (foundEmail || foundLink || foundPhone) {
        const remainder = text
          .replace(foundEmail ?? "", "")
          .replace(foundLink ?? "", "")
          .replace(foundPhone ?? "", "")
          .replace(/^[·|\s,]+|[·|\s,]+$/g, "")
          .replace(/^[-·|\s]+$/, "");
        resume.email ||= foundEmail ?? "";
        resume.phone ||= foundPhone ?? "";
        if (foundLink && foundLink.length <= 390)
          resume.link ||= foundLink.startsWith("www.")
            ? `https://${foundLink}`
            : foundLink;
        if (remainder && !resume.location)
          resume.location = remainder.slice(0, 400);
        continue;
      }
      if (
        !resume.headline &&
        text.length <= 120 &&
        !bullet.test(text) &&
        kind !== "bullet"
      ) {
        resume.headline = text;
        continue;
      }
      header = false;
      inSummary = true;
    }
    const isBullet = kind === "bullet" || bullet.test(text);
    if (
      inSummary &&
      !isBullet &&
      resume.summary.length + text.length + 1 <= 3000
    ) {
      resume.summary = [resume.summary, text].filter(Boolean).join("\n");
    } else if (isBullet && current?.kind !== "skills") {
      addHighlights(text.replace(bullet, ""));
    } else if (current?.kind === "skills") {
      for (const skill of text.replace(bullet, "").split(/\s+[·|•]\s+/)) {
        for (const part of splitText(skill, 400)) addItem(part);
      }
    } else if (kind === "entry" || !current?.items.length) {
      for (const part of splitText(text.replace(bullet, ""), 400))
        addItem(part);
    } else {
      const previous = current.items.at(-1);
      if (
        previous?.title &&
        !previous.subtitle &&
        !previous.highlights.length &&
        text.length <= 120
      )
        previous.subtitle = text;
      else addHighlights(text);
    }
  }
  return resumeDocumentSchema.parse(resume);
}
