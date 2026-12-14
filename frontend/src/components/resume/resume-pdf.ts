import fontkit from "@pdf-lib/fontkit";
import html2canvas from "html2canvas-pro";
import {
  PDFDocument,
  PDFName,
  PDFString,
  type PDFFont,
  type PDFPage,
} from "pdf-lib";

const fontFiles = [
  new URL(
    "@fontsource/noto-sans/files/noto-sans-latin-400-normal.woff",
    import.meta.url,
  ),
  new URL(
    "@fontsource/noto-sans/files/noto-sans-latin-ext-400-normal.woff",
    import.meta.url,
  ),
  new URL(
    "@fontsource/noto-sans/files/noto-sans-cyrillic-400-normal.woff",
    import.meta.url,
  ),
  new URL(
    "@fontsource/noto-sans/files/noto-sans-greek-400-normal.woff",
    import.meta.url,
  ),
];
type TextFont = { font: PDFFont; characters: Set<number> };

async function selectableFonts(pdf: PDFDocument): Promise<TextFont[]> {
  pdf.registerFontkit(fontkit);
  return Promise.all(
    fontFiles.map(async (url) => {
      const response = await fetch(url);
      if (!response.ok)
        throw Error("Could not load the PDF text fonts. Please try again.");
      const font = await pdf.embedFont(await response.arrayBuffer(), {
        subset: true,
      });
      return { font, characters: new Set(font.getCharacterSet()) };
    }),
  );
}

function addTextLayer(page: PDFPage, root: HTMLElement, fonts: TextFont[]) {
  const bounds = root.getBoundingClientRect();
  const factorX = page.getWidth() / bounds.width;
  const factorY = page.getHeight() / bounds.height;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (
      !parent ||
      root.contains(parent.closest('[aria-hidden="true"], svg')) ||
      !node.textContent?.trim()
    )
      continue;
    const style = getComputedStyle(parent);
    if (style.visibility !== "visible") continue;
    // Map wrapped DOM text to positions on the PDF independently of preview zoom.
    const lines: {
      text: string;
      left: number;
      right: number;
      top: number;
      bottom: number;
    }[] = [];
    for (const match of node.textContent.matchAll(/\S+/gu)) {
      range.setStart(node, match.index);
      range.setEnd(node, match.index + match[0].length);
      const rect = range.getClientRects()[0];
      if (!rect?.width || rect.bottom > bounds.bottom + 1) continue;
      const previous = lines.at(-1);
      if (previous && Math.abs(rect.top - previous.top) < 1) {
        previous.text += " " + match[0];
        previous.right = Math.max(rect.right, previous.right);
      } else {
        lines.push({
          text: match[0],
          left: rect.left,
          right: rect.right,
          top: rect.top,
          bottom: rect.bottom,
        });
      }
    }
    for (const line of lines) {
      const text =
        style.textTransform === "uppercase"
          ? line.text.toLocaleUpperCase()
          : style.textTransform === "lowercase"
            ? line.text.toLocaleLowerCase()
            : line.text;
      const runs: { font: PDFFont; text: string }[] = [];
      for (const char of text.normalize("NFC")) {
        const selected = fonts.find(({ characters }) =>
          characters.has(char.codePointAt(0)!),
        );
        const font = selected?.font ?? fonts[0].font;
        const value = selected ? char : " ";
        const previous = runs.at(-1);
        if (previous?.font === font) previous.text += value;
        else runs.push({ font, text: value });
      }
      const widths = runs.map(({ font, text }) =>
        font.widthOfTextAtSize(text, 1),
      );
      const naturalWidth = widths.reduce((sum, width) => sum + width, 0);
      if (!naturalWidth) continue;
      const size = ((line.right - line.left) * factorX) / naturalWidth;
      let x = (line.left - bounds.left) * factorX;
      for (const [index, run] of runs.entries()) {
        page.drawText(run.text, {
          font: run.font,
          size,
          x,
          y:
            page.getHeight() -
            (line.bottom - bounds.top) * factorY +
            size * 0.15,
          opacity: 0,
        });
        x += widths[index] * size;
      }
    }
  }
  for (const anchor of root.querySelectorAll("a[href]")) {
    const link = (anchor as HTMLAnchorElement).href;
    if (!/^https?:\/\//i.test(link)) continue;
    for (const rect of anchor.getClientRects()) {
      if (!rect.width || rect.bottom > bounds.bottom + 1) continue;
      const annotation = page.doc.context.obj({
        Type: "Annot",
        Subtype: "Link",
        Border: [0, 0, 0],
        Rect: [
          (rect.left - bounds.left) * factorX,
          page.getHeight() - (rect.bottom - bounds.top) * factorY,
          (rect.right - bounds.left) * factorX,
          page.getHeight() - (rect.top - bounds.top) * factorY,
        ],
        A: { S: "URI", URI: PDFString.of(link) },
      });
      page.node.addAnnot(page.doc.context.register(annotation));
    }
  }
}

export async function makeResumePdf(
  pages: readonly HTMLElement[],
  paper: { width: number; height: number },
  name: string,
) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(name);
  pdf.catalog.set(
    PDFName.of("Lang"),
    PDFString.of(document.documentElement.lang || "en"),
  );
  const fonts = await selectableFonts(pdf);
  const host = document.createElement("div");
  host.className = "rg-pdf-capture";
  host.setAttribute("aria-hidden", "true");
  document.body.append(host);
  try {
    for (const source of pages) {
      const element = source.cloneNode(true) as HTMLElement;
      host.replaceChildren(element);
      const page = pdf.addPage([
        (paper.width * 72) / 25.4,
        (paper.height * 72) / 25.4,
      ]);
      const canvas = await html2canvas(element, {
        scale: 2,
        backgroundColor: "#ffffff",
        logging: false,
        onclone: (_document, clone) => {
          clone.style.overflow = "hidden";
        },
      });
      try {
        const blob = await new Promise<Blob>((resolve, reject) => {
          canvas.toBlob((image) =>
            image
              ? resolve(image)
              : reject(Error("The resume page could not be rendered.")),
          );
        });
        page.drawImage(await pdf.embedPng(await blob.arrayBuffer()), {
          x: 0,
          y: 0,
          width: page.getWidth(),
          height: page.getHeight(),
        });
      } finally {
        canvas.width = 0;
        canvas.height = 0;
      }
      addTextLayer(page, element, fonts);
    }
    return new Blob([new Uint8Array(await pdf.save())], {
      type: "application/pdf",
    });
  } finally {
    host.remove();
  }
}
