import { useState } from "react";
import type { ResumeDocumentData, ResumeItem } from "@job-bid/shared";
import { blankResumeItem, resumeKinds } from "@job-bid/shared";
import { ChevronDown, ChevronUp, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/primitives";

const contactFields = [
  ["name", "Full name"],
  ["headline", "Headline"],
  ["email", "Email"],
  ["phone", "Phone"],
  ["location", "Location"],
  ["link", "Portfolio or website"],
  ["linkedin", "LinkedIn"],
  ["github", "GitHub"],
] as const;
const standardNames: Record<(typeof resumeKinds)[number], string> = {
  experience: "Experience",
  education: "Education",
  skills: "Skills",
  certifications: "Certifications",
  custom: "Custom section",
};

export function ResumeEditor({
  resume,
  change,
}: {
  resume: ResumeDocumentData;
  change: (resume: ResumeDocumentData) => void;
}) {
  function setSection(
    index: number,
    section: ResumeDocumentData["sections"][number],
  ) {
    change({
      ...resume,
      sections: resume.sections.map((value, i) =>
        i === index ? section : value,
      ),
    });
  }
  function moveSection(index: number, direction: number) {
    const next = [...resume.sections];
    [next[index], next[index + direction]] = [
      next[index + direction],
      next[index],
    ];
    change({ ...resume, sections: next });
  }
  return (
    <div className="rg-editor-body">
      <fieldset className="rg-group" id="rg-section-contact">
        <legend>Contact information</legend>
        <div className="rg-form-grid">
          {contactFields.map(([key, title]) => (
            <label className="rg-field" key={key}>
              {title}
              <input
                className="ui-input"
                maxLength={400}
                type={
                  key === "email"
                    ? "email"
                    : ["link", "linkedin", "github"].includes(key)
                      ? "url"
                      : "text"
                }
                value={resume[key] ?? ""}
                onChange={(e) => change({ ...resume, [key]: e.target.value })}
              />
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="rg-group" id="rg-section-summary">
        <legend>Professional summary</legend>
        <label className="rg-field">
          <span className="sr-only">Professional summary</span>
          <textarea
            className="ui-textarea"
            rows={4}
            maxLength={3000}
            value={resume.summary}
            onChange={(e) => change({ ...resume, summary: e.target.value })}
          />
        </label>
      </fieldset>
      {resume.sections.map((section, index) => {
        function setItem(itemIndex: number, item: ResumeItem) {
          setSection(index, {
            ...section,
            items: section.items.map((value, i) =>
              i === itemIndex ? item : value,
            ),
          });
        }
        return (
          <details
            className="rg-section-editor"
            key={index}
            id={`rg-section-${section.kind}`}
          >
            <summary>
              <strong>{section.title || "Untitled section"}</strong>
              <small>
                {section.items.length}{" "}
                {section.items.length === 1 ? "entry" : "entries"}
              </small>
            </summary>
            <div className="rg-section-fields">
              <label className="rg-check">
                <input
                  type="checkbox"
                  checked={section.visible !== false}
                  onChange={(e) =>
                    setSection(index, { ...section, visible: e.target.checked })
                  }
                />{" "}
                Show section in resume
              </label>
              <div className="rg-row rg-wrap">
                <label className="rg-field rg-grow">
                  Section title
                  <input
                    className="ui-input"
                    maxLength={400}
                    value={section.title}
                    onChange={(e) =>
                      setSection(index, { ...section, title: e.target.value })
                    }
                  />
                </label>
                <Button
                  flavor="secondary"
                  aria-label={`Move ${section.title} up`}
                  disabled={index === 0}
                  onClick={() => moveSection(index, -1)}
                >
                  <ChevronUp size={16} />
                </Button>
                <Button
                  flavor="secondary"
                  aria-label={`Move ${section.title} down`}
                  disabled={index === resume.sections.length - 1}
                  onClick={() => moveSection(index, 1)}
                >
                  <ChevronDown size={16} />
                </Button>
                <Button
                  flavor="secondary"
                  aria-label={`Remove ${section.title} section`}
                  onClick={() =>
                    change({
                      ...resume,
                      sections: resume.sections.filter((_, i) => i !== index),
                    })
                  }
                >
                  <Trash2 size={15} />
                </Button>
              </div>
              {section.items.map((item, itemIndex) => (
                <div className="rg-entry" key={itemIndex}>
                  <div className="rg-row">
                    <label className="rg-field rg-grow">
                      {section.kind === "skills"
                        ? "Skill"
                        : section.kind === "experience"
                          ? "Job title"
                          : section.kind === "education"
                            ? "School"
                            : "Title"}
                      <input
                        className="ui-input"
                        value={item.title}
                        maxLength={400}
                        onChange={(e) =>
                          setItem(itemIndex, { ...item, title: e.target.value })
                        }
                      />
                    </label>
                    <Button
                      flavor="secondary"
                      aria-label={`Remove entry ${itemIndex + 1} from ${section.title}`}
                      onClick={() =>
                        setSection(index, {
                          ...section,
                          items: section.items.filter(
                            (_, i) => i !== itemIndex,
                          ),
                        })
                      }
                    >
                      <Trash2 size={15} />
                    </Button>
                  </div>
                  {section.kind === "skills" ? (
                    <label className="rg-field">
                      Category
                      <input
                        className="ui-input"
                        value={item.subtitle}
                        maxLength={400}
                        placeholder="For example, Backend"
                        onChange={(event) =>
                          setItem(itemIndex, {
                            ...item,
                            subtitle: event.target.value,
                          })
                        }
                      />
                    </label>
                  ) : (
                    <>
                      <div className="rg-form-grid">
                        {(
                          [
                            [
                              "subtitle",
                              section.kind === "experience"
                                ? "Company"
                                : section.kind === "education"
                                  ? "Degree and field"
                                  : "Organization",
                            ],
                            ["location", "Location"],
                            ["from", "Start month"],
                            ["to", "End month"],
                          ] as const
                        ).map(([key, title]) => (
                          <label className="rg-field" key={key}>
                            {title}
                            <input
                              className="ui-input"
                              type={
                                key === "from" || key === "to"
                                  ? "month"
                                  : "text"
                              }
                              maxLength={400}
                              value={item[key]}
                              onChange={(e) =>
                                setItem(itemIndex, {
                                  ...item,
                                  [key]: e.target.value,
                                })
                              }
                            />
                          </label>
                        ))}
                      </div>
                      <Highlights
                        values={item.highlights}
                        change={(highlights) =>
                          setItem(itemIndex, { ...item, highlights })
                        }
                      />
                    </>
                  )}
                </div>
              ))}
              <Button
                flavor="secondary"
                disabled={section.items.length >= 100}
                onClick={() =>
                  setSection(index, {
                    ...section,
                    items: [...section.items, blankResumeItem()],
                  })
                }
              >
                <Plus size={15} /> Add entry
              </Button>
            </div>
          </details>
        );
      })}
      <label className="rg-field">
        Add section
        <select
          className="ui-select"
          value=""
          disabled={resume.sections.length >= 20}
          onChange={(e) => {
            const kind = resumeKinds.find((value) => value === e.target.value);
            if (kind)
              change({
                ...resume,
                sections: [
                  ...resume.sections,
                  { kind, title: standardNames[kind], items: [] },
                ],
              });
          }}
        >
          <option value="">Choose section type</option>
          {resumeKinds.map((kind) => (
            <option key={kind} value={kind}>
              {standardNames[kind]}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

function Highlights({
  values,
  change,
}: {
  values: string[];
  change: (highlights: string[]) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <label className="rg-field">
      Highlights <small>One per line</small>
      <textarea
        className="ui-textarea"
        rows={3}
        maxLength={14000}
        value={draft ?? values.join("\n")}
        onChange={(event) => {
          const next = event.target.value;
          setDraft(next);
          change(
            next
              .split("\n")
              .map((line) => line.trim().slice(0, 700))
              .filter(Boolean)
              .slice(0, 20),
          );
        }}
        onBlur={() => setDraft(null)}
      />
    </label>
  );
}
