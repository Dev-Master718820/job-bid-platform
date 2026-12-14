import {
  defaultResumeFormatting,
  migrateResumeFormatting,
  resumeSides,
  solid,
  type ResumeDocumentData,
  type ResumeFormatting,
} from "@job-bid/shared";
import { unzipSync, strFromU8 } from "fflate";
import {
  inferResumePage,
  matchResumeFont,
  reconstructResume,
  type TemplateLine,
} from "./template-content";

export type SavedResumeTemplate = {
  id: string;
  name: string;
  format: ResumeFormatting;
  resume?: ResumeDocumentData;
};

const word = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const megabyte = 1024 * 1024;
const children = (node: Element | Document | undefined, tag: string) =>
  node ? Array.from(node.getElementsByTagNameNS(word, tag)) : [];
const child = (node: Element | undefined, tag: string) =>
  Array.from(node?.children ?? []).find(
    (element) => element.namespaceURI === word && element.localName === tag,
  );
const attr = (node: Element | undefined, key = "val") =>
  node?.getAttributeNS(word, key) ?? "";
const rgb = (value: string) =>
  /^[\da-f]{6}$/i.test(value) ? solid(`#${value.toUpperCase()}`) : undefined;
const alignment = (value: string) =>
  value === "center" || value === "right" || value === "left"
    ? value
    : undefined;

function xml(bytes: Uint8Array | undefined) {
  if (!bytes) return undefined;
  const source = strFromU8(bytes);
  if (/<!\s*(?:DOCTYPE|ENTITY)\b/i.test(source))
    throw Error("This Word document contains unsupported XML.");
  const doc = new DOMParser().parseFromString(source, "application/xml");
  if (doc.getElementsByTagName("parsererror").length)
    throw Error("This Word document could not be read.");
  return doc;
}

function readDocx(bytes: Uint8Array) {
  let expanded = 0;
  const parts = unzipSync(bytes, {
    filter: ({ name, originalSize }) => {
      if (
        ![
          "word/document.xml",
          "word/styles.xml",
          "word/numbering.xml",
        ].includes(name)
      )
        return false;
      expanded += originalSize;
      if (expanded > 4 * megabyte)
        throw Error(
          "This Word document has too much text or formatting. Choose a smaller file.",
        );
      return true;
    },
  });
  const doc = xml(parts["word/document.xml"]);
  if (!doc || !children(doc, "body").length)
    throw Error("Choose a valid Word .docx file.");
  const styles = new Map(
    children(xml(parts["word/styles.xml"]), "style").map((style) => [
      attr(style, "styleId"),
      style,
    ]),
  );
  const numbering = xml(parts["word/numbering.xml"]);
  const paragraphs = children(doc, "p");
  if (paragraphs.length > 3000)
    throw Error("Choose a Word document with fewer than 3,000 paragraphs.");
  const format = defaultResumeFormatting("classic");
  format.font = "sans";
  Object.assign(format.colors, {
    body_text: solid("#202124"),
    name_text: solid("#202124"),
    headline_text: solid("#202124"),
    contact_text: solid("#202124"),
    heading_text: solid("#202124"),
    divider: solid("#D4D4D8"),
  });
  const section = children(doc, "sectPr")[0];
  const size = child(section, "pgSz");
  format.page = inferResumePage(
    (Number(attr(size, "w")) * 25.4) / 1440,
    (Number(attr(size, "h")) * 25.4) / 1440,
  );
  const margins = child(section, "pgMar");
  if (margins && format.page) {
    format.page.margin = {};
    format.page.padding = {};
    for (const side of resumeSides) {
      const raw = attr(margins, side);
      if (!raw) continue;
      const mm = Math.round((Number(raw) * 25.4) / 1440);
      if (mm >= 0 && mm <= 105) {
        format.page.margin[side] = Math.min(35, mm);
        format.page.padding[side] = Math.max(0, mm - 35);
      }
    }
  }

  let firstHeading = false;
  let bodyStyle = false;
  let titleStyle = false;
  const lines: TemplateLine[] = [];
  for (const paragraph of paragraphs) {
    const text = children(paragraph, "t")
      .map((node) => node.textContent ?? "")
      .join("")
      .trim();
    if (!text) continue;
    const props = child(paragraph, "pPr");
    const styleId = attr(child(props, "pStyle"));
    const style = styles.get(styleId);
    const label = attr(child(style, "name")) || styleId;
    const styleProps = child(style, "pPr");
    const styleRun = child(style, "rPr");
    const run = children(paragraph, "rPr").find(
      (node) => node.parentElement?.localName === "r",
    );
    const value = (tag: string) =>
      attr(child(run, tag)) || attr(child(styleRun, tag));
    const font = matchResumeFont(
      attr(child(run, "rFonts") ?? child(styleRun, "rFonts"), "ascii"),
    );
    const align = attr(child(props, "jc")) || attr(child(styleProps, "jc"));
    const shading = rgb(attr(child(props, "shd"), "fill"));
    const color = rgb(value("color"));
    const fontSize = Number(value("sz")) / 2;
    const numProps = child(props, "numPr") ?? child(styleProps, "numPr");
    let kind: TemplateLine["kind"];
    if (/^title$/i.test(label)) kind = "name";
    else if (
      /^heading\s*1$/i.test(label) ||
      attr(child(props, "outlineLvl")) === "0"
    )
      kind = "section";
    else if (/^heading\s*[2-9]$/i.test(label)) kind = "entry";
    else if (numProps || /list bullet|list number/i.test(label))
      kind = "bullet";
    if (kind === "section") firstHeading = true;
    if (kind === "name" || !lines.length) {
      format.typography = {
        ...format.typography,
        headerAlign: alignment(align) ?? "left",
      };
      if (shading) format.colors.header_background = shading;
      if (color) format.colors.name_text = color;
    } else if (kind === "section" && !titleStyle) {
      titleStyle = true;
      const border = child(child(props, "pBdr"), "bottom");
      const bottomStyle = attr(border);
      const caps = child(run, "caps") ?? child(styleRun, "caps");
      format.sectionTitles = {
        font,
        align: alignment(align),
        weight: value("b") === "0" ? "normal" : "bold",
        case: caps && attr(caps) !== "0" ? "uppercase" : "normal",
        rule: /dash/i.test(bottomStyle)
          ? "dashed"
          : bottomStyle && bottomStyle !== "none"
            ? "line"
            : "none",
        ...(fontSize >= 9 && fontSize <= 28 && { size: fontSize }),
      };
      if (shading) format.colors.heading_background = shading;
      if (color) format.colors.heading_text = color;
      const divider = rgb(attr(border, "color"));
      if (divider) format.colors.divider = divider;
    } else if (kind === "bullet" && !format.bullets) {
      const numId = attr(child(numProps, "numId"));
      const num = children(numbering, "num").find(
        (entry) => attr(entry, "numId") === numId,
      );
      const abstractId = attr(child(num, "abstractNumId"));
      const definition = children(numbering, "abstractNum").find(
        (entry) => attr(entry, "abstractNumId") === abstractId,
      );
      const levelId = attr(child(numProps, "ilvl")) || "0";
      const level = children(definition, "lvl").find(
        (entry) => attr(entry, "ilvl") === levelId,
      );
      const marker = attr(child(level, "lvlText"));
      const type = attr(child(level, "numFmt"));
      const indent = Math.round(
        Number(attr(child(child(level, "pPr"), "ind"), "left")) / 15,
      );
      format.bullets = {
        style:
          type === "decimal" || /list number/i.test(label)
            ? "numbered"
            : marker === "◦"
              ? "circle"
              : marker === "▪"
                ? "square"
                : marker === "–"
                  ? "dash"
                  : "disc",
        ...(indent > 0 && indent <= 56 && { indent }),
      };
    }
    if (firstHeading && !bodyStyle && kind !== "section" && kind !== "entry") {
      bodyStyle = true;
      format.font = font ?? format.font;
      const leading = Number(attr(child(props, "spacing"), "line")) / 240;
      format.typography = {
        ...format.typography,
        bodyAlign: align === "both" ? "justify" : alignment(align),
        ...(fontSize >= 9 && fontSize <= 20 && { bodySize: fontSize }),
        ...(leading >= 1 && leading <= 2 && { lineHeight: leading }),
      };
      if (color) format.colors.body_text = color;
    }
    if (!firstHeading && !kind && color)
      format.colors[lines.length === 1 ? "headline_text" : "contact_text"] =
        color;
    lines.push({ text, kind });
  }
  return { lines, format };
}

export async function importResumeTemplate(
  file: File,
): Promise<SavedResumeTemplate> {
  const template = {
    id: crypto.randomUUID(),
    name:
      file.name
        .replace(/\.[^.]*$/, "")
        .trim()
        .slice(0, 100) || "Imported template",
  };
  if (/\.json$/i.test(file.name)) {
    if (file.size > 256 * 1024)
      throw Error("Choose a JSON file smaller than 256 KB.");
    return {
      ...template,
      format: migrateResumeFormatting(JSON.parse(await file.text())),
    };
  }
  if (!/\.(pdf|docx)$/i.test(file.name))
    throw Error("Choose a .pdf, .docx, or .json template.");
  if (file.size > 8 * megabyte)
    throw Error("Choose a document smaller than 8 MB.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const source = /\.pdf$/i.test(file.name)
    ? await (await import("./pdf-template-reader")).readPdfTemplate(bytes)
    : readDocx(bytes);
  return {
    ...template,
    format: migrateResumeFormatting(source.format),
    resume: reconstructResume(source.lines),
  };
}
