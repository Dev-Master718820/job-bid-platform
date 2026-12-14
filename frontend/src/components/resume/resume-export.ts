import type {
  ResumeColorKey,
  ResumeDocumentData,
  ResumeFormatting,
} from "@job-bid/shared";
import { templateById } from "@job-bid/shared";
import {
  Document,
  Footer,
  HeadingLevel,
  Packer,
  Paragraph,
  TextRun,
  ShadingType,
  BorderStyle,
  AlignmentType,
  ExternalHyperlink,
} from "docx";
import {
  formatDateRange,
  paintColor,
  sectionColorKey,
} from "./resume-document";
import { paginateResume } from "./resume-pagination";

export async function makeResumeDocx(
  resume: ResumeDocumentData,
  format: ResumeFormatting,
) {
  const color = (key: ResumeColorKey) =>
    paintColor(format.colors[key])?.slice(1);
  const template = templateById(format.template);
  const font = { sans: "Arial", serif: "Georgia", mono: "Courier New" }[
    format.font
  ];
  const space = { compact: 70, standard: 110, airy: 160 }[format.density];
  const shading = (
    key: ResumeColorKey,
    override?: import("@job-bid/shared").ResumePaint,
  ) => {
    const fill = override ? paintColor(override)?.slice(1) : color(key);
    return fill ? { type: ShadingType.CLEAR, fill, color: "auto" } : undefined;
  };
  const text = (
    value: string,
    key: ResumeColorKey = "body_text",
    size = 22,
    bold = false,
  ) =>
    new TextRun({
      text: value,
      color: color(key) ?? color("body_text"),
      font,
      size,
      bold,
    });
  const paragraph = (value: string, colorKey?: ResumeColorKey) =>
    new Paragraph({
      children: [text(value, colorKey)],
      spacing: { after: space },
    });
  const centered =
    template.layout === "center" ? AlignmentType.CENTER : undefined;
  const heading = (
    label: string,
    override?: import("@job-bid/shared").ResumePaint,
  ) =>
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      keepNext: true,
      spacing: { before: space * 2, after: space },
      shading: shading("heading_background", override),
      children: [text(label, "heading_text", 26, true)],
      border: color("divider")
        ? {
            bottom: {
              style: BorderStyle.SINGLE,
              color: color("divider"),
              size: 5,
            },
          }
        : undefined,
    });
  const body = [
    new Paragraph({
      heading: HeadingLevel.TITLE,
      alignment: centered,
      shading: shading("header_background"),
      children: [text(resume.name, "name_text", 52, true)],
      keepNext: true,
    }),
  ];
  if (resume.headline)
    body.push(
      new Paragraph({
        alignment: centered,
        shading: shading("header_background"),
        children: [text(resume.headline, "headline_text", 26)],
      }),
    );
  const contact = [resume.email, resume.phone, resume.location]
    .filter(Boolean)
    .join(" · ");
  if (contact || resume.link)
    body.push(
      new Paragraph({
        alignment: centered,
        shading: shading("contact_background") ?? shading("header_background"),
        spacing: { after: space },
        children: [
          ...(contact ? [text(contact, "contact_text")] : []),
          ...(resume.link
            ? [
                ...(contact ? [text(" · ", "contact_text")] : []),
                new ExternalHyperlink({
                  link: resume.link,
                  children: [
                    text(
                      resume.link,
                      format.colors.link_text ? "link_text" : "contact_text",
                    ),
                  ],
                }),
              ]
            : []),
        ],
      }),
    );
  if (resume.summary)
    body.push(heading("Professional Summary"), paragraph(resume.summary));
  const sections = resume.sections.filter(
    (section) =>
      section.visible !== false &&
      section.items.some(
        (item) => item.title || item.subtitle || item.highlights.length,
      ),
  );
  if (template.layout === "tech")
    sections.sort(
      (a, b) => Number(b.kind === "skills") - Number(a.kind === "skills"),
    );
  for (const section of sections) {
    const sectionPaint = format.sectionColors?.[sectionColorKey(section)];
    body.push(heading(section.title, sectionPaint?.heading));
    if (section.kind === "skills") {
      body.push(
        new Paragraph({
          shading: shading("skills_background", sectionPaint?.background),
          children: [
            text(
              section.items
                .map((item) => item.title)
                .filter(Boolean)
                .join(" · "),
              "skills_text",
            ),
          ],
        }),
      );
      continue;
    }
    for (const item of section.items.filter(
      (item) => item.title || item.subtitle || item.highlights.length,
    )) {
      const dates = formatDateRange(
        item.from,
        item.to,
        section.kind === "experience",
      );
      const fill = shading(
        section.kind === "experience"
          ? "experience_background"
          : section.kind === "custom"
            ? "custom_background"
            : "section_background",
        sectionPaint?.background,
      );
      body.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_2,
          keepNext: !!(item.subtitle || item.highlights.length),
          shading: fill,
          children: [
            text(
              item.title,
              section.kind === "education"
                ? "education_text"
                : section.kind === "certifications"
                  ? "certification_text"
                  : "title_text",
              23,
              true,
            ),
            ...(dates ? [text(`  ·  ${dates}`, "date_text", 19)] : []),
          ],
        }),
      );
      if (item.subtitle || item.location)
        body.push(
          new Paragraph({
            shading: fill,
            children: [
              text(
                [item.subtitle, item.location].filter(Boolean).join(" · "),
                "company_text",
              ),
            ],
          }),
        );
      for (const line of item.highlights)
        body.push(
          new Paragraph({
            bullet: { level: 0 },
            shading: fill,
            children: [text(line)],
          }),
        );
    }
  }
  const pageBorder =
    color("page_border") && format.border.width
      ? {
          style: {
            solid: BorderStyle.SINGLE,
            dashed: BorderStyle.DASHED,
            dotted: BorderStyle.DOTTED,
            double: BorderStyle.DOUBLE,
          }[format.border.style],
          color: color("page_border"),
          size: Math.round(format.border.width * 6),
          space: 14,
        }
      : undefined;
  const doc = new Document({
    background: color("page_background")
      ? { color: color("page_background")! }
      : undefined,
    sections: [
      {
        properties: {
          page: {
            size: { width: 11906, height: 16838 },
            margin: { top: 800, bottom: 800, left: 850, right: 850 },
            ...(pageBorder && {
              borders: {
                pageBorderTop: pageBorder,
                pageBorderBottom: pageBorder,
                pageBorderLeft: pageBorder,
                pageBorderRight: pageBorder,
              },
            }),
          },
        },
        footers: format.footer
          ? {
              default: new Footer({
                children: [
                  new Paragraph({
                    shading: shading("footer_background"),
                    children: [text(format.footer, "footer_text", 18)],
                  }),
                ],
              }),
            }
          : undefined,
        children: body,
      },
    ],
  });
  return Packer.toBlob(doc);
}

export function downloadResume(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.download = name;
  anchor.href = url;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function printResume(source: HTMLElement) {
  const printable = document.createElement("div");
  printable.className = "rg-print";
  printable.append(...paginateResume(source));
  document.body.appendChild(printable);
  function clear() {
    printable.remove();
  }
  window.addEventListener("afterprint", clear, { once: true });
  window.print();
}
