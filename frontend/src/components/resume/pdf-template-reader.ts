import { getDocument, GlobalWorkerOptions } from "pdfjs-dist";
import { defaultResumeFormatting, solid } from "@job-bid/shared";
import {
  inferResumePage,
  matchResumeFont,
  type TemplateLine,
} from "./template-content";

export async function readPdfTemplate(bytes: Uint8Array) {
  GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.min.mjs",
    import.meta.url,
  ).href;
  const loading = getDocument({
    data: bytes,
    stopAtErrors: true,
    disableFontFace: true,
    useSystemFonts: false,
    useWasm: false,
  });
  const lines: TemplateLine[] = [];
  let characters = 0;
  const format = defaultResumeFormatting("classic");
  format.font = "sans";
  for (const key of [
    "body_text",
    "name_text",
    "headline_text",
    "contact_text",
    "heading_text",
  ] as const) {
    format.colors[key] = solid("#202124");
  }
  try {
    const pdf = await loading.promise;
    if (pdf.numPages > 12) throw Error("Choose a PDF with 12 pages or fewer.");
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
      const page = await pdf.getPage(pageNumber);
      const viewport = page.getViewport({ scale: 1 });
      const content = await page.getTextContent();
      const rows: {
        y: number;
        parts: {
          text: string;
          left: number;
          right: number;
          size: number;
          font: string;
        }[];
      }[] = [];
      for (const item of content.items) {
        if (!("str" in item) || !item.str.trim()) continue;
        characters += item.str.length;
        if (characters > 250_000)
          throw Error("This document has too much text. Choose a shorter PDF.");
        const [x, y] = viewport.convertToViewportPoint(
          item.transform[4],
          item.transform[5],
        );
        const size = Math.hypot(item.transform[0], item.transform[1]);
        const part = {
          text: item.str,
          left: x,
          right: x + item.width,
          size,
          font: content.styles[item.fontName]?.fontFamily ?? "",
        };
        const row = rows.at(-1);
        if (row && Math.abs(row.y - y) <= 2) row.parts.push(part);
        else rows.push({ y, parts: [part] });
      }
      // PDFs may paint text in layers. Recover the visible order on each page.
      rows.sort((first, second) => first.y - second.y);
      for (let index = rows.length - 1; index > 0; index--) {
        const previous = rows[index - 1];
        const row = rows[index];
        if (row.y - previous.y <= 2) {
          for (const part of row.parts) previous.parts.push(part);
          rows.splice(index, 1);
        }
      }
      for (const row of rows) {
        row.parts.sort((a, b) => a.left - b.left);
        let text = "";
        for (const [index, part] of row.parts.entries()) {
          const previous = row.parts[index - 1];
          if (
            previous &&
            part.left - previous.right > Math.max(1, part.size * 0.12)
          )
            text += " ";
          text += part.text;
        }
        lines.push({ text });
      }
      if (pageNumber === 1) {
        format.page = inferResumePage(
          (viewport.width * 25.4) / 72,
          (viewport.height * 25.4) / 72,
        );
        const [row] = rows;
        const first = row?.parts[0];
        if (first) {
          const right = row.parts.reduce(
            (max, part) => Math.max(max, part.right),
            first.right,
          );
          const left = first.left;
          const contentLeft = rows.reduce(
            (min, next) => Math.min(min, next.parts[0].left),
            left,
          );
          const contentRight = rows.reduce(
            (max, next) =>
              next.parts.reduce(
                (inner, part) => Math.max(inner, part.right),
                max,
              ),
            right,
          );
          const alignment =
            left - contentLeft < 9
              ? "left"
              : Math.abs((left + right) / 2 - viewport.width / 2) < 14
                ? "center"
                : contentRight - right < 12
                  ? "right"
                  : "left";
          const body = rows
            .flatMap((row) => row.parts)
            .sort((a, b) => a.size - b.size);
          const middle = body[Math.floor(body.length / 2)];
          format.font =
            matchResumeFont(middle?.font ?? first.font) ?? format.font;
          format.typography = {
            headerAlign: alignment,
            ...(middle?.size >= 9 &&
              middle.size <= 20 && {
                bodySize: Math.round(middle.size * 10) / 10,
              }),
          };
        }
      }
      page.cleanup();
      if (lines.length > 3000)
        throw Error("This document has too much text. Choose a shorter PDF.");
    }
    return { lines, format };
  } catch (error) {
    if (error instanceof Error && error.name === "PasswordException")
      throw Error("This PDF is password protected. Import an unlocked copy.");
    throw error;
  } finally {
    await loading.destroy();
  }
}
