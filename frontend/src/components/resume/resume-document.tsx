import type {
  ResumeColorKey,
  ResumeDocumentData,
  ResumeFormatting,
  ResumePaint,
} from "@job-bid/shared";
import {
  groupResumeSkills,
  resumeBulletSymbols,
  resumeColorTargets,
  resumeColumns,
  resumeFonts,
  resumePageDimensions,
  resumeSides,
  templateById,
} from "@job-bid/shared";
import type { CSSProperties } from "react";
import { CircleUserRound, Globe, Mail, MapPin, Phone } from "lucide-react";

export function paintColor(paint?: ResumePaint) {
  if (!paint || paint.type === "transparent") return undefined;
  return paint.type === "solid"
    ? paint.value
    : [...paint.stops].sort((a, b) => a.position - b.position)[0].color;
}
export function rgba(hex: string, opacity: number) {
  return `rgba(${[1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16)).join(",")},${opacity})`;
}
export function paintCss(paint?: ResumePaint) {
  if (!paint || paint.type === "transparent") return "transparent";
  if (paint.type === "solid") return rgba(paint.value, paint.opacity);
  const stops = [...paint.stops]
    .sort((a, b) => a.position - b.position)
    .map(
      (stop) =>
        `${rgba(stop.color, stop.opacity * paint.opacity)} ${stop.position}%`,
    )
    .join(",");
  return paint.type === "linear-gradient"
    ? `linear-gradient(${paint.angle}deg,${stops})`
    : `radial-gradient(circle at center,${stops})`;
}
export function paintImage(paint?: ResumePaint) {
  if (!paint || paint.type === "transparent") return "none";
  return paint.type === "solid"
    ? `linear-gradient(${paintCss(paint)},${paintCss(paint)})`
    : paintCss(paint);
}
export const sectionColorKey = (
  section: ResumeDocumentData["sections"][number],
) => `${section.kind}:${section.title.toLowerCase()}`;
export function textPaint(paint?: ResumePaint): CSSProperties | undefined {
  if (!paint) return;
  if (paint.type === "solid" || paint.type === "transparent")
    return { color: paintCss(paint) };
  return {
    backgroundImage: paintCss(paint),
    color: "transparent",
    backgroundClip: "text",
    WebkitBackgroundClip: "text",
  };
}
const backgroundTargets = [
  ...resumeColorTargets.Backgrounds,
  ...resumeColorTargets.Accents,
];

export const formatDateRange = (from: string, to: string, ongoing: boolean) =>
  [from, to || (from && ongoing ? "Present" : "")].filter(Boolean).join(" – ");
type Section = ResumeDocumentData["sections"][number];

export function ResumeDocument({
  resume,
  format,
  thumbnail = false,
}: {
  resume: ResumeDocumentData;
  format: ResumeFormatting;
  thumbnail?: boolean;
}) {
  const template = templateById(format.template);
  const paper = resumePageDimensions(format.page);
  const page = format.page;
  const typography = format.typography;
  const titles = format.sectionTitles;
  const bullets = format.bullets;
  const columns = resumeColumns(template.layout, page);
  const bulletStyle = bullets?.style ?? "disc";
  const color = (key: ResumeColorKey) => textPaint(format.colors[key]);
  const theme = Object.fromEntries(
    backgroundTargets.map((key) => [
      `--rg-${key}`,
      paintCss(format.colors[key]),
    ]),
  );
  const body = {
    ...theme,
    "--rg-font": resumeFonts[format.font][1],
    "--rg-page-width": paper.width + "mm",
    "--rg-page-height": paper.height + "mm",
    "--rg-column-gap":
      page?.columnGap === undefined ? undefined : page.columnGap + "px",
    "--rg-side-width":
      page?.sidebarWidth === undefined ? undefined : page.sidebarWidth + "%",
    "--rg-custom-section-gap":
      page?.sectionGap === undefined ? undefined : page.sectionGap + "px",
    "--rg-entry-gap":
      page?.entryGap === undefined ? undefined : page.entryGap + "px",
    "--rg-body-size":
      typography?.bodySize === undefined
        ? undefined
        : typography.bodySize + "pt",
    "--rg-body-line": typography?.lineHeight,
    "--rg-title-font": titles?.font ? resumeFonts[titles.font][1] : undefined,
    "--rg-title-size":
      titles?.size === undefined ? undefined : titles.size + "pt",
    "--rg-title-weight": titles?.weight,
    "--rg-title-case": titles?.case === "normal" ? "none" : titles?.case,
    "--rg-title-align": titles?.align,
    "--rg-title-gap": titles?.gap === undefined ? undefined : titles.gap + "px",
    "--rg-divider-ink": paintColor(format.colors.divider) ?? "#DCE5EC",
    "--rg-bullet-gap":
      bullets?.gap === undefined ? undefined : bullets.gap + "px",
    "--rg-bullet-indent":
      bullets?.indent === undefined ? undefined : bullets.indent + "px",
    ...Object.fromEntries(
      resumeSides.flatMap((side) => [
        ...(page?.margin?.[side] === undefined
          ? []
          : [["--rg-margin-" + side, page.margin[side] + "mm"]]),
        ...(page?.padding?.[side] === undefined
          ? []
          : [["--rg-content-" + side, page.padding[side] + "px"]]),
      ]),
    ),
    color: paintColor(format.colors.body_text),
    "--rg-page-border-image": paintImage(format.colors.page_border),
    "--rg-section-border-image": paintImage(format.colors.section_border),
    "--rg-sidebar-border-image": paintImage(format.colors.sidebar_border),
    "--rg-border-width": `${format.border.width}px`,
    "--rg-border-radius": `${format.border.radius}px`,
    "--rg-border-style": format.border.style,
  } as CSSProperties;
  const contact: { value?: string; icon: typeof Globe; href?: string }[] = [
    { value: resume.email, icon: Mail },
    { value: resume.phone, icon: Phone },
    { value: resume.location, icon: MapPin },
    ...[resume.link, resume.linkedin, resume.github].map((link) => ({
      value: link,
      icon: Globe,
      href: link,
    })),
  ];
  const sections = resume.sections.filter(
    (s) =>
      s.visible !== false &&
      s.items.some((i) => i.title || i.subtitle || i.highlights.length),
  );
  const sidebarSections =
    columns !== "single"
      ? sections.filter(
          (s) => s.kind === "skills" || s.kind === "certifications",
        )
      : [];
  const main = sections.filter((s) => !sidebarSections.includes(s));

  function renderSection(section: Section, index: number) {
    const override = format.sectionColors?.[sectionColorKey(section)];
    const style = {
      ...(override?.background && {
        "--rg-local-background": paintCss(override.background),
      }),
      ...(override?.heading && {
        "--rg-heading_background": paintCss(override.heading),
      }),
    } as CSSProperties;
    return (
      <section
        style={style}
        key={`${section.kind}-${index}`}
        className={`rg-doc-section rg-kind-${section.kind}`}
      >
        <h2>
          <span style={color("heading_text")}>{section.title}</span>
        </h2>
        {section.kind === "skills"
          ? groupResumeSkills(section.items).map(({ label, skills }) =>
              label ? (
                <p
                  key={label}
                  className="rg-doc-skill-group"
                  style={color("skills_text")}
                >
                  <strong>{label}:</strong> {skills.join(", ")}
                </p>
              ) : (
                <ul key="" className="rg-doc-skills">
                  {skills.map((skill, index) => (
                    <li key={index}>
                      <span style={color("skills_text")}>{skill}</span>
                    </li>
                  ))}
                </ul>
              ),
            )
          : section.items.map((item, i) => (
              <article key={i} className="rg-doc-item">
                <div className="rg-doc-item-top">
                  <h3>
                    <span
                      style={color(
                        section.kind === "education"
                          ? "education_text"
                          : section.kind === "certifications"
                            ? "certification_text"
                            : "title_text",
                      )}
                    >
                      {item.title}
                    </span>
                  </h3>
                  <span style={color("date_text")} className="rg-doc-date">
                    {formatDateRange(
                      item.from,
                      item.to,
                      section.kind === "experience",
                    )}
                  </span>
                </div>
                {(item.subtitle || item.location) && (
                  <div className="rg-doc-company">
                    <span style={color("company_text")}>
                      {[item.subtitle, item.location]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </div>
                )}
                {!!item.highlights.length && (
                  <ul>
                    {item.highlights.map((entry, k) => (
                      <li key={k}>
                        {bulletStyle !== "none" && (
                          <span
                            aria-hidden="true"
                            style={color("bullet_text")}
                            className="rg-doc-bullet"
                          >
                            {bulletStyle === "numbered"
                              ? k + 1 + "."
                              : resumeBulletSymbols[bulletStyle]}
                          </span>
                        )}
                        <span style={color("body_text")}>{entry}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </article>
            ))}
      </section>
    );
  }
  return (
    <div
      className={`rg-doc rg-layout-${template.layout} rg-density-${format.density}${thumbnail ? " rg-document-thumbnail" : ""}`}
      style={body}
      data-columns={sidebarSections.length ? columns : "single"}
      data-header-alignment={typography?.headerAlign}
      data-body-alignment={typography?.bodyAlign}
      data-footer-alignment={typography?.footerAlign}
      data-title-rule={titles?.rule}
      data-bullet-style={bulletStyle}
    >
      <header className="rg-doc-header">
        {format.decorations && (
          <i aria-hidden="true" className="rg-doc-shape" />
        )}
        {format.photoPlaceholder && (
          <div className="rg-doc-photo" aria-hidden="true">
            <CircleUserRound size={43} />
          </div>
        )}
        <div className="rg-doc-identity">
          <h1>
            <span style={color("name_text")}>{resume.name}</span>
          </h1>
          {resume.headline && (
            <p>
              <span style={color("headline_text")}>{resume.headline}</span>
            </p>
          )}
        </div>
        {contact.some((item) => item.value) && (
          <ul className="rg-doc-contact">
            {contact
              .filter((item) => item.value)
              .map(({ value, icon: Icon, href }, index) => (
                <li key={index}>
                  {format.decorations && <Icon size={13} aria-hidden="true" />}
                  {href && !thumbnail ? (
                    <a href={href} target="_blank" rel="noreferrer">
                      <span style={color("link_text") ?? color("contact_text")}>
                        {value}
                      </span>
                    </a>
                  ) : (
                    <span style={color("contact_text")}>{value}</span>
                  )}
                </li>
              ))}
          </ul>
        )}
      </header>
      <div className="rg-doc-content">
        <div className="rg-doc-main">
          {resume.summary && (
            <section className="rg-doc-section rg-doc-summary">
              <h2>
                <span style={color("heading_text")}>Professional Summary</span>
              </h2>
              <p style={color("body_text")}>{resume.summary}</p>
            </section>
          )}
          {main.map(renderSection)}
        </div>
        {sidebarSections.length > 0 && (
          <aside className="rg-doc-side">
            {sidebarSections.map(renderSection)}
          </aside>
        )}
      </div>
      {format.footer && (
        <footer className="rg-doc-footer">
          <span style={color("footer_text")}>{format.footer}</span>
        </footer>
      )}
    </div>
  );
}
