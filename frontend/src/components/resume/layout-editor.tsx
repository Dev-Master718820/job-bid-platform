import { useState } from "react";
import {
  resumeAlignments,
  resumeBulletStyles,
  resumeFonts,
  resumeLayoutChoices,
  resumePaper,
  resumeSides,
} from "@job-bid/shared";
import type { ResumeFormatting } from "@job-bid/shared";

function title(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}
const fontNames = Object.keys(resumeFonts) as ResumeFormatting["font"][];
const layoutNames = {
  template: "Template default",
  single: "Single column",
  "sidebar-left": "Left sidebar",
  "sidebar-right": "Right sidebar",
};
const bulletNames = {
  disc: "Filled circle",
  circle: "Open circle",
  square: "Square",
  dash: "Dash",
  numbered: "Numbered",
  none: "No marker",
};

function Select<T extends string>({
  label,
  value,
  options,
  change,
  display = title,
}: {
  label: string;
  value: T;
  options: readonly T[];
  change: (value: T) => void;
  display?: (value: T) => string;
}) {
  return (
    <label className="rg-field">
      {label}
      <select
        className="ui-select"
        value={value}
        onChange={(event) => change(event.target.value as T)}
      >
        {options.map((option) => (
          <option key={option} value={option}>
            {display(option)}
          </option>
        ))}
      </select>
    </label>
  );
}

function NumberField({
  label,
  value,
  change,
  min = 0,
  max,
  step = 1,
}: {
  label: string;
  value: number;
  change: (value: number) => void;
  min?: number;
  max: number;
  step?: number;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <label className="rg-field">
      {label}
      <input
        className="ui-input"
        type="number"
        min={min}
        max={max}
        step={step}
        value={draft ?? value}
        onChange={(event) => {
          setDraft(event.target.value);
          const next = event.target.valueAsNumber;
          if (
            next >= min &&
            next <= max &&
            (step !== 1 || Number.isInteger(next))
          )
            change(next);
        }}
        onBlur={() => setDraft(null)}
      />
    </label>
  );
}
export function LayoutEditor({
  format,
  change,
}: {
  format: ResumeFormatting;
  change: (value: ResumeFormatting) => void;
}) {
  const page = format.page ?? {};
  const typography = format.typography ?? {};
  const titles = format.sectionTitles ?? {};
  const bullets = format.bullets ?? {};
  const density = {
    compact: { side: 39, space: 13, line: 1.4 },
    standard: { side: 49, space: 21, line: 1.5 },
    airy: { side: 53, space: 28, line: 1.55 },
  }[format.density];
  const updatePage = (next: Partial<typeof page>) =>
    change({ ...format, page: { ...page, ...next } });
  const updateType = (next: Partial<typeof typography>) =>
    change({ ...format, typography: { ...typography, ...next } });
  const updateTitles = (next: Partial<typeof titles>) =>
    change({ ...format, sectionTitles: { ...titles, ...next } });
  const updateBullets = (next: Partial<typeof bullets>) =>
    change({ ...format, bullets: { ...bullets, ...next } });
  return (
    <>
      <fieldset className="rg-group">
        <legend>Header</legend>
        <Select
          label="Header alignment"
          value={typography.headerAlign ?? ""}
          options={["", "left", "center", "right"]}
          change={(headerAlign) =>
            updateType({ headerAlign: headerAlign || undefined })
          }
          display={(value) => (value ? title(value) : "Template default")}
        />
      </fieldset>
      <details className="rg-format-group" open>
        <summary>Page &amp; layout</summary>
        <div className="rg-format-fields">
          <div className="rg-form-grid">
            <Select
              label="Paper size"
              value={page.size ?? "A4"}
              options={Object.keys(resumePaper) as (keyof typeof resumePaper)[]}
              change={(size) => updatePage({ size })}
              display={(value) => value}
            />
            <Select
              label="Orientation"
              value={page.orientation ?? "portrait"}
              options={["portrait", "landscape"]}
              change={(orientation) => updatePage({ orientation })}
            />
            <Select
              label="Column layout"
              value={page.layout ?? "template"}
              options={resumeLayoutChoices}
              change={(layout) => updatePage({ layout })}
              display={(value) => layoutNames[value]}
            />
            <Select
              label="Spacing preset"
              value={format.density}
              options={["compact", "standard", "airy"]}
              change={(density) => change({ ...format, density })}
            />
            <NumberField
              label="Sidebar width (%)"
              value={page.sidebarWidth ?? 30}
              min={20}
              max={40}
              change={(sidebarWidth) => updatePage({ sidebarWidth })}
            />
            <NumberField
              label="Column gap (px)"
              value={page.columnGap ?? 24}
              min={8}
              max={64}
              change={(columnGap) => updatePage({ columnGap })}
            />
          </div>
          <fieldset className="rg-group">
            <legend>Page margins (mm)</legend>
            <div className="rg-form-grid">
              {resumeSides.map((side) => (
                <NumberField
                  key={side}
                  label={title(side) + " margin"}
                  value={page.margin?.[side] ?? 0}
                  max={35}
                  change={(value) =>
                    updatePage({ margin: { ...page.margin, [side]: value } })
                  }
                />
              ))}
            </div>
          </fieldset>
          <fieldset className="rg-group">
            <legend>Content padding (px)</legend>
            <div className="rg-form-grid">
              {resumeSides.map((side) => (
                <NumberField
                  key={side}
                  label={title(side) + " padding"}
                  value={
                    page.padding?.[side] ??
                    (side === "top" || side === "bottom" ? 28 : density.side)
                  }
                  max={70}
                  change={(value) =>
                    updatePage({ padding: { ...page.padding, [side]: value } })
                  }
                />
              ))}
            </div>
          </fieldset>
          <div className="rg-form-grid">
            <NumberField
              label="Section gap (px)"
              value={page.sectionGap ?? density.space}
              max={50}
              change={(sectionGap) => updatePage({ sectionGap })}
            />
            <NumberField
              label="Entry gap (px)"
              value={page.entryGap ?? Math.round(density.space * 0.62)}
              max={40}
              change={(entryGap) => updatePage({ entryGap })}
            />
          </div>
        </div>
      </details>
      <details className="rg-format-group">
        <summary>Typography &amp; alignment</summary>
        <div className="rg-format-fields rg-form-grid">
          <Select
            label="Font family"
            value={format.font}
            options={fontNames}
            change={(font) => change({ ...format, font })}
            display={(value) => resumeFonts[value][0]}
          />
          <NumberField
            label="Body font size (pt)"
            value={typography.bodySize ?? 11.25}
            min={9}
            max={20}
            step={0.25}
            change={(bodySize) => updateType({ bodySize })}
          />
          <Select
            label="Body alignment"
            value={typography.bodyAlign ?? "left"}
            options={resumeAlignments}
            change={(bodyAlign) => updateType({ bodyAlign })}
          />
          <Select
            label="Footer alignment"
            value={typography.footerAlign ?? "left"}
            options={["left", "center", "right"]}
            change={(footerAlign) => updateType({ footerAlign })}
          />
          <NumberField
            label="Line height"
            value={typography.lineHeight ?? density.line}
            min={1}
            max={2}
            step={0.05}
            change={(lineHeight) => updateType({ lineHeight })}
          />
        </div>
      </details>
      <details className="rg-format-group">
        <summary>Section titles &amp; bullets</summary>
        <div className="rg-format-fields">
          <fieldset className="rg-group">
            <legend>Section titles</legend>
            <div className="rg-form-grid">
              <Select
                label="Section title font"
                value={titles.font ?? ""}
                options={["", ...fontNames]}
                change={(font) => updateTitles({ font: font || undefined })}
                display={(value) =>
                  value ? resumeFonts[value][0] : "Same as body"
                }
              />
              <Select
                label="Section title alignment"
                value={titles.align ?? ""}
                options={["", "left", "center", "right"]}
                change={(align) => updateTitles({ align: align || undefined })}
                display={(value) => (value ? title(value) : "Template default")}
              />
              <Select
                label="Section title case"
                value={titles.case ?? ""}
                options={["", "normal", "uppercase", "lowercase"]}
                change={(letterCase) =>
                  updateTitles({ case: letterCase || undefined })
                }
                display={(value) => (value ? title(value) : "Template default")}
              />
              <Select
                label="Section title weight"
                value={titles.weight ?? ""}
                options={["", "normal", "bold"]}
                change={(weight) =>
                  updateTitles({ weight: weight || undefined })
                }
                display={(value) => (value ? title(value) : "Template default")}
              />
              <Select
                label="Section title divider"
                value={titles.rule ?? ""}
                options={["", "none", "line", "dashed"]}
                change={(rule) => updateTitles({ rule: rule || undefined })}
                display={(value) => (value ? title(value) : "Template default")}
              />
              <NumberField
                label="Section title size (pt)"
                value={
                  titles.size ??
                  (format.template === "classic" ||
                  format.template === "scandinavian"
                    ? 9.75
                    : 12.75)
                }
                min={9}
                max={28}
                step={0.25}
                change={(size) => updateTitles({ size })}
              />
              <NumberField
                label="Section title gap (px)"
                value={titles.gap ?? 9}
                max={25}
                change={(gap) => updateTitles({ gap })}
              />
            </div>
          </fieldset>
          <fieldset className="rg-group">
            <legend>Bullets</legend>
            <div className="rg-form-grid">
              <Select
                label="Bullet style"
                value={bullets.style ?? "disc"}
                options={resumeBulletStyles}
                change={(style) => updateBullets({ style })}
                display={(value) => bulletNames[value]}
              />
              <NumberField
                label="Bullet indent (px)"
                value={bullets.indent ?? 13}
                max={56}
                change={(indent) => updateBullets({ indent })}
              />
              <NumberField
                label="Bullet spacing (px)"
                value={bullets.gap ?? 3}
                max={18}
                change={(gap) => updateBullets({ gap })}
              />
            </div>
          </fieldset>
        </div>
      </details>
    </>
  );
}
