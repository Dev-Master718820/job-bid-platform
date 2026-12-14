import { useState } from "react";
import type { ResumeDocumentData, ResumeFormatting } from "@job-bid/shared";
import {
  blankResumeItem,
  defaultResumeFormatting,
  resumeTemplateCatalog,
} from "@job-bid/shared";
import { ArrowRight, MoreHorizontal, Upload } from "lucide-react";
import { Button, DialogFrame } from "@/components/ui/primitives";
import { ResumeDocument } from "./resume-document";
import type { SavedResumeTemplate } from "./resume-template-import";

const templateSample: ResumeDocumentData = {
  name: "Jordan Lee",
  headline: "Senior Product Designer",
  email: "jordan@example.com",
  phone: "",
  location: "Portland, OR",
  link: "",
  summary:
    "Product designer focused on accessible digital services, design systems, and user research.",
  sections: [
    {
      kind: "experience",
      title: "Experience",
      items: [
        {
          ...blankResumeItem(),
          title: "Senior Product Designer",
          subtitle: "Northline Studio",
          from: "2022-04",
          highlights: [
            "Led a design system used by three product teams.",
            "Worked with engineers to improve the accessibility of account tools.",
          ],
        },
        {
          ...blankResumeItem(),
          title: "Product Designer",
          subtitle: "Fieldwork Labs",
          from: "2019-07",
          to: "2022-03",
          highlights: [
            "Designed and tested prototypes for customer onboarding.",
          ],
        },
      ],
    },
    {
      kind: "skills",
      title: "Skills",
      items: [
        "Product strategy",
        "Design systems",
        "Research",
        "Prototyping",
        "Accessibility",
      ].map((title) => ({ ...blankResumeItem(), title })),
    },
    {
      kind: "education",
      title: "Education",
      items: [
        {
          ...blankResumeItem(),
          title: "BA, Visual Communication",
          subtitle: "Westbridge College",
          from: "2016-09",
          to: "2019-06",
        },
      ],
    },
    {
      kind: "certifications",
      title: "Certifications",
      items: [{ ...blankResumeItem(), title: "Accessibility Foundations" }],
    },
  ],
};
const categories = [
  "All",
  "ATS Friendly",
  "Modern",
  "Creative",
  "Executive",
  "Minimal",
  "Professional",
];

export function TemplateGallery({
  current,
  select,
  resume,
  imported,
  selectedId,
  busy,
  onImport,
  apply,
  open,
  remove,
}: {
  current?: ResumeFormatting["template"];
  select: (id: ResumeFormatting["template"]) => void;
  resume: ResumeDocumentData;
  imported: SavedResumeTemplate[];
  selectedId?: string;
  busy: boolean;
  onImport: () => void;
  apply: (template: SavedResumeTemplate) => void;
  open: (template: SavedResumeTemplate) => void;
  remove: (template: SavedResumeTemplate) => void;
}) {
  const [category, setCategory] = useState("All");
  const [preview, setPreview] = useState<
    (typeof resumeTemplateCatalog)[number] | null
  >(null);
  return (
    <div className="rg-editor-body">
      <section
        className="rg-imported-templates"
        aria-labelledby="rg-saved-templates"
      >
        <div className="rg-row rg-wrap">
          <h3 id="rg-saved-templates">Saved templates</h3>
          <Button flavor="secondary" disabled={busy} onClick={onImport}>
            <Upload size={16} /> Import template
          </Button>
        </div>
        <p className="rg-help">
          Import a text-based PDF, Word document (.docx), or template JSON. PDF
          and Word imports rebuild editable content and approximate the original
          design. Templates are saved in this browser.
        </p>
        {imported.length > 0 && (
          <ul className="rg-saved-list">
            {imported.map((item) => (
              <li key={item.id} className="rg-template-card">
                <h3>{item.name}</h3>
                <div className="rg-row rg-wrap">
                  <Button
                    flavor="secondary"
                    disabled={busy || item.id === selectedId}
                    onClick={() => apply(item)}
                  >
                    {item.id === selectedId
                      ? "Formatting applied"
                      : "Apply formatting"}
                  </Button>
                  {item.resume && (
                    <Button
                      flavor="secondary"
                      disabled={busy}
                      onClick={() => open(item)}
                    >
                      Open imported resume
                    </Button>
                  )}
                  <Button
                    flavor="ghost"
                    disabled={busy}
                    aria-label={`Remove ${item.name}`}
                    onClick={() => remove(item)}
                  >
                    Remove
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      <div className="rg-row rg-wrap rg-template-filters">
        {categories.map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={value === category}
            onClick={() => setCategory(value)}
          >
            {value}
          </button>
        ))}
      </div>
      <div className="rg-template-grid">
        {resumeTemplateCatalog
          .filter(
            (item) =>
              category === "All" ||
              (category === "ATS Friendly"
                ? item.ats
                : item.category === category),
          )
          .map((item) => (
            <article className="rg-template-card" key={item.id}>
              <button
                type="button"
                className="rg-template-thumb"
                aria-label={`Preview ${item.name}`}
                onClick={() => setPreview(item)}
              >
                <ResumeDocument
                  resume={templateSample}
                  format={defaultResumeFormatting(item.id)}
                  thumbnail
                />
              </button>
              <div className="rg-template-meta">
                <span>{item.category}</span>
                <span className={item.ats ? "rg-compatible" : "rg-creative"}>
                  {item.ats ? "ATS friendly" : "Visual layout"}
                </span>
              </div>
              <h3>{item.name}</h3>
              <p>{item.description}</p>
              <div className="rg-row rg-wrap">
                <div
                  className="rg-swatches"
                  aria-label={`${item.name} color palette`}
                >
                  {[item.accent, item.end, item.ink].map((color, i) => (
                    <i key={i} style={{ background: color }} />
                  ))}
                </div>
                <Button
                  aria-label={`Select Template ${item.name}`}
                  flavor="secondary"
                  disabled={current === item.id}
                  onClick={() => select(item.id)}
                >
                  {current === item.id ? "Selected" : <ArrowRight size={15} />}
                </Button>
              </div>
            </article>
          ))}
      </div>
      {preview && (
        <DialogFrame
          wide
          open
          title={preview.name}
          onOpenChange={(open) => {
            if (!open) setPreview(null);
          }}
        >
          <div className="rg-template-preview-tools">
            <p>
              {preview.ats
                ? "Single-column, selectable document text."
                : "Visual layouts may have a different reading order in some applicant tracking systems."}
            </p>
            <Button
              onClick={() => {
                select(preview.id);
                setPreview(null);
              }}
            >
              Select template
            </Button>
          </div>
          <div className="rg-gallery-preview" aria-label="Template preview">
            <ResumeDocument
              resume={resume.name ? resume : templateSample}
              format={defaultResumeFormatting(preview.id)}
            />
          </div>
          <p className="rg-help">
            <MoreHorizontal size={17} /> Scroll to review the full document.
          </p>
        </DialogFrame>
      )}
    </div>
  );
}
