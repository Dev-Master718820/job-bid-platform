import { z } from "zod";
import type { ResumeFormatting } from "./resume-generator.js";

export const resumeFonts = {
  sans: ["Arial", "Arial, Helvetica, sans-serif"],
  serif: ["Georgia", "Georgia, 'Times New Roman', serif"],
  mono: ["Courier New", "'Courier New', monospace"],
  aptos: ["Aptos", "Aptos, Calibri, Arial, sans-serif"],
  calibri: ["Calibri", "Calibri, 'Carlito', Arial, sans-serif"],
  cambria: ["Cambria", "Cambria, 'Caladea', Georgia, serif"],
  garamond: ["Garamond", "Garamond, 'Palatino Linotype', Georgia, serif"],
  helvetica: ["Helvetica", "Helvetica, Arial, sans-serif"],
  palatino: [
    "Palatino Linotype",
    "'Palatino Linotype', Palatino, Georgia, serif",
  ],
  tahoma: ["Tahoma", "Tahoma, Verdana, sans-serif"],
  times: [
    "Times New Roman",
    "'Times New Roman', Times, 'Liberation Serif', serif",
  ],
  trebuchet: ["Trebuchet MS", "'Trebuchet MS', Arial, sans-serif"],
  verdana: ["Verdana", "Verdana, Geneva, sans-serif"],
} as const;
export const resumeFontSchema = z.enum(
  Object.keys(resumeFonts) as (keyof typeof resumeFonts)[],
);

export const resumePaper = {
  A4: [210, 297],
  Letter: [215.9, 279.4],
  Legal: [215.9, 355.6],
} as const;
export const resumeAlignments = ["left", "center", "right", "justify"] as const;
export const resumeLayoutChoices = [
  "template",
  "single",
  "sidebar-left",
  "sidebar-right",
] as const;
export const resumeBulletStyles = [
  "disc",
  "circle",
  "square",
  "dash",
  "numbered",
  "none",
] as const;
export const resumeBulletSymbols = {
  disc: "•",
  circle: "◦",
  square: "▪",
  dash: "–",
  numbered: "%1.",
  none: "",
} as const;
export const resumeSides = ["top", "right", "bottom", "left"] as const;
const spacing = (max: number) =>
  z.partialRecord(z.enum(resumeSides), z.number().int().min(0).max(max));
export const resumePageSchema = z.strictObject({
  size: z.enum(["A4", "Letter", "Legal"]).optional(),
  orientation: z.enum(["portrait", "landscape"]).optional(),
  layout: z.enum(resumeLayoutChoices).optional(),
  margin: spacing(35).optional(),
  padding: spacing(70).optional(),
  sidebarWidth: z.number().int().min(20).max(40).optional(),
  columnGap: z.number().int().min(8).max(64).optional(),
  sectionGap: z.number().int().min(0).max(50).optional(),
  entryGap: z.number().int().min(0).max(40).optional(),
});
export const resumeTypographySchema = z.strictObject({
  bodyAlign: z.enum(resumeAlignments).optional(),
  headerAlign: z.enum(["left", "center", "right"]).optional(),
  footerAlign: z.enum(["left", "center", "right"]).optional(),
  bodySize: z.number().min(9).max(20).optional(),
  lineHeight: z.number().min(1).max(2).optional(),
});
export const resumeSectionTitleSchema = z.strictObject({
  font: resumeFontSchema.optional(),
  align: z.enum(["left", "center", "right"]).optional(),
  size: z.number().min(9).max(28).optional(),
  weight: z.enum(["normal", "bold"]).optional(),
  case: z.enum(["normal", "uppercase", "lowercase"]).optional(),
  rule: z.enum(["none", "line", "dashed"]).optional(),
  gap: z.number().int().min(0).max(25).optional(),
});
export const resumeBulletsSchema = z.strictObject({
  style: z.enum(resumeBulletStyles).optional(),
  indent: z.number().int().min(0).max(56).optional(),
  gap: z.number().int().min(0).max(18).optional(),
});

export function resumePageDimensions(page?: ResumeFormatting["page"]) {
  const [portraitWidth, portraitHeight] = resumePaper[page?.size ?? "A4"];
  return page?.orientation === "landscape"
    ? { width: portraitHeight, height: portraitWidth }
    : { width: portraitWidth, height: portraitHeight };
}
export function resumeColumns(
  layout: string,
  override?: ResumeFormatting["page"],
) {
  if (override?.layout === "single") return "single";
  if (override?.layout === "sidebar-left") return "left";
  if (override?.layout === "sidebar-right") return "right";
  if (layout === "left") return "left";
  return layout === "right" || layout === "feature" ? "right" : "single";
}
export function resumeTitleText(
  title: string,
  style?: ResumeFormatting["sectionTitles"],
) {
  if (style?.case === "uppercase") return title.toUpperCase();
  if (style?.case === "lowercase") return title.toLowerCase();
  return title;
}
