import type {
  ResumeColorKey,
  ResumeDocumentData,
  ResumeFormatting,
} from "@job-bid/shared";
import {
  resumeBulletSymbols,
  resumeFonts,
  resumePageDimensions,
  resumeSides,
  resumeTitleText,
  templateById,
} from "@job-bid/shared";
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
  LevelFormat,
  PageOrientation,
  Table,
  TableCell,
  TableRow,
  TableLayoutType,
  WidthType,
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
  const font = resumeFonts[format.font][0];
  const page = format.page;
  const typography = format.typography;
  const titles = format.sectionTitles;
  const bullets = format.bullets;
  const bulletStyle = bullets?.style ?? "disc";
  const paper = resumePageDimensions({ size: page?.size });
  // docx takes portrait dimensions and swaps them when landscape is set.
  const twips = (mm: number) => Math.round((mm * 1440) / 25.4);
  const margin = Object.fromEntries(
    resumeSides.map((side) => {
      const horizontal = side === "left" || side === "right";
      const densityPadding = { compact: 39, standard: 49, airy: 53 }[
        format.density
      ];
      const edited =
        page?.margin?.[side] !== undefined ||
        page?.padding?.[side] !== undefined;
      return [
        side,
        edited
          ? twips(page?.margin?.[side] ?? 0) +
            (page?.padding?.[side] ?? (horizontal ? densityPadding : 28)) * 15
          : horizontal
            ? 850
            : 800,
      ];
    }),
  );
  const space = { compact: 70, standard: 110, airy: 160 }[format.density];
  const line = typography?.lineHeight
    ? Math.round(typography.lineHeight * 240)
    : undefined;
  const align = {
    left: AlignmentType.LEFT,
    center: AlignmentType.CENTER,
    right: AlignmentType.RIGHT,
    justify: AlignmentType.JUSTIFIED,
  };
  const bodyAlign = align[typography?.bodyAlign ?? "left"];
  const headerAlign =
    align[
      typography?.headerAlign ??
        (template.layout === "center" ? "center" : "left")
    ];
  const footerAlign = align[typography?.footerAlign ?? "left"];
  const bodyFontSize =
    typography?.bodySize === undefined
      ? 22
      : Math.round(typography.bodySize * 2);
  const headingFont = titles?.font ? resumeFonts[titles.font][0] : font;
  let listInstance = 0;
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
    size = bodyFontSize,
    bold = false,
    family = font,
  ) =>
    new TextRun({
      text: value,
      color: color(key) ?? color("body_text"),
      font: family,
      size,
      bold,
    });
  const paragraph = (value: string, colorKey?: ResumeColorKey) =>
    new Paragraph({
      children: [text(value, colorKey)],
      alignment: bodyAlign,
      spacing: { after: space, line },
    });
  const heading = (
    label: string,
    override?: import("@job-bid/shared").ResumePaint,
  ) =>
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      keepNext: true,
      alignment: titles?.align ? align[titles.align] : undefined,
      spacing: {
        before:
          page?.sectionGap === undefined ? space * 2 : page.sectionGap * 15,
        after: titles?.gap === undefined ? space : titles.gap * 15,
      },
      shading: shading("heading_background", override),
      children: [
        text(
          resumeTitleText(label, titles),
          "heading_text",
          titles?.size === undefined ? 26 : Math.round(titles.size * 2),
          titles?.weight !== "normal",
          headingFont,
        ),
      ],
      border:
        titles?.rule === "none"
          ? undefined
          : color("divider") || titles?.rule
            ? {
                bottom: {
                  style:
                    titles?.rule === "dashed"
                      ? BorderStyle.DASHED
                      : BorderStyle.SINGLE,
                  color: color("divider") ?? "DCE5EC",
                  size: 5,
                },
              }
            : undefined,
    });
  const body = [
    new Paragraph({
      heading: HeadingLevel.TITLE,
      alignment: headerAlign,
      shading: shading("header_background"),
      children: [text(resume.name, "name_text", 52, true)],
      keepNext: true,
    }),
  ];
  if (resume.headline)
    body.push(
      new Paragraph({
        alignment: headerAlign,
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
        alignment: headerAlign,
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
  const masthead = body.splice(0);
  const sidebar: Paragraph[] = [];
  const side =
    page?.layout === "sidebar-left"
      ? "left"
      : page?.layout === "sidebar-right"
        ? "right"
        : null;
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
    const lane =
      side && (section.kind === "skills" || section.kind === "certifications")
        ? sidebar
        : body;
    const sectionPaint = format.sectionColors?.[sectionColorKey(section)];
    lane.push(heading(section.title, sectionPaint?.heading));
    if (section.kind === "skills") {
      lane.push(
        new Paragraph({
          alignment: bodyAlign,
          spacing: { line },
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
      lane.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_2,
          alignment: bodyAlign,
          spacing: {
            line,
            ...(page?.entryGap === undefined
              ? {}
              : { before: page.entryGap * 15 }),
          },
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
        lane.push(
          new Paragraph({
            alignment: bodyAlign,
            spacing: { line },
            shading: fill,
            children: [
              text(
                [item.subtitle, item.location].filter(Boolean).join(" · "),
                "company_text",
              ),
            ],
          }),
        );
      listInstance++;
      for (const highlight of item.highlights)
        lane.push(
          new Paragraph({
            ...(bulletStyle === "none"
              ? { indent: { left: (bullets?.indent ?? 0) * 15 } }
              : {
                  numbering: {
                    reference: "resume-highlights",
                    level: 0,
                    instance: listInstance,
                  },
                }),
            alignment: bodyAlign,
            spacing: {
              line,
              after: bullets?.gap === undefined ? undefined : bullets.gap * 15,
            },
            shading: fill,
            children: [text(highlight)],
          }),
        );
    }
  }
  const content: (Paragraph | Table)[] = [...masthead, ...body];
  if (side && sidebar.length) {
    const fullWidth =
      twips(page?.orientation === "landscape" ? paper.height : paper.width) -
      margin.left -
      margin.right;
    const gap = (page?.columnGap ?? 24) * 15;
    const sidebarWidth = Math.round(
      ((fullWidth - gap) * (page?.sidebarWidth ?? 30)) / 100,
    );
    const mainWidth = fullWidth - gap - sidebarWidth;
    const widths =
      side === "left"
        ? [sidebarWidth, gap, mainWidth]
        : [mainWidth, gap, sidebarWidth];
    const noBorder = { style: BorderStyle.NONE };
    const cell = (
      width: number,
      children: Paragraph[],
      fill?: ReturnType<typeof shading>,
    ) =>
      new TableCell({
        width: { size: width, type: WidthType.DXA },
        children: children.length ? children : [new Paragraph("")],
        shading: fill,
      });
    const sidebarCell = cell(
      sidebarWidth,
      sidebar,
      shading(side === "left" ? "left_sidebar" : "right_sidebar"),
    );
    const mainCell = cell(mainWidth, body);
    const spacer = cell(gap, []);
    content.splice(
      masthead.length,
      body.length,
      new Table({
        layout: TableLayoutType.FIXED,
        width: { size: fullWidth, type: WidthType.DXA },
        columnWidths: widths,
        margins: { top: 0, left: 0, right: 0, bottom: 0 },
        borders: {
          top: noBorder,
          bottom: noBorder,
          left: noBorder,
          right: noBorder,
          insideHorizontal: noBorder,
          insideVertical: noBorder,
        },
        rows: [
          new TableRow({
            children:
              side === "left"
                ? [sidebarCell, spacer, mainCell]
                : [mainCell, spacer, sidebarCell],
          }),
        ],
      }),
    );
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
  const indent =
    (bulletStyle === "numbered"
      ? Math.max(25, bullets?.indent ?? 13)
      : (bullets?.indent ?? 13)) * 15;
  const doc = new Document({
    ...(bulletStyle !== "none" && {
      numbering: {
        config: [
          {
            reference: "resume-highlights",
            levels: [
              {
                level: 0,
                start: 1,
                format:
                  bulletStyle === "numbered"
                    ? LevelFormat.DECIMAL
                    : LevelFormat.BULLET,
                text: resumeBulletSymbols[bulletStyle],
                alignment: AlignmentType.START,
                style: {
                  run: { font, color: color("bullet_text") },
                  paragraph: { indent: { left: indent, hanging: indent } },
                },
              },
            ],
          },
        ],
      },
    }),
    background: color("page_background")
      ? { color: color("page_background")! }
      : undefined,
    sections: [
      {
        properties: {
          page: {
            size: {
              width: twips(paper.width),
              height: twips(paper.height),
              orientation:
                page?.orientation === "landscape"
                  ? PageOrientation.LANDSCAPE
                  : PageOrientation.PORTRAIT,
            },
            margin,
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
                    alignment: footerAlign,
                    shading: shading("footer_background"),
                    children: [text(format.footer, "footer_text", 18)],
                  }),
                ],
              }),
            }
          : undefined,
        children: content,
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
export function printResume(
  source: HTMLElement,
  page?: ResumeFormatting["page"],
) {
  const printable = document.createElement("div");
  printable.className = "rg-print";
  const paper = resumePageDimensions(page);
  const sizing = document.createElement("style");
  sizing.textContent =
    "@page { size: " + paper.width + "mm " + paper.height + "mm; margin: 0; }";
  printable.append(sizing, ...paginateResume(source));
  document.body.appendChild(printable);
  function clear() {
    printable.remove();
  }
  window.addEventListener("afterprint", clear, { once: true });
  window.print();
}
