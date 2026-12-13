import { useState } from "react";
import type {
  ResumeColorKey,
  ResumeDocumentData,
  ResumeFormatting,
  ResumePaint,
} from "@job-bid/shared";
import {
  defaultResumeFormatting,
  gradient,
  hexColor,
  paintSchema,
  resumeColorKeys,
  resumeColorTargets,
  solid,
} from "@job-bid/shared";
import { Pipette, Plus, Redo2, RotateCcw, Undo2, X } from "lucide-react";
import { Button } from "@/components/ui/primitives";
import { z } from "zod";
import { paintColor, paintCss, sectionColorKey } from "./resume-document";

const palettes = [
  ["Corporate Blue", "#FFFFFF", "#1D3967", "#E9F1FA"],
  ["Navy and Gold", "#FFFCF6", "#202D45", "#BE9D56"],
  ["Black and White", "#FFFFFF", "#242424", "#E4E4E4"],
  ["Emerald and White", "#FFFFFF", "#14634D", "#D9F3EA"],
  ["Purple and Lavender", "#FEFCFF", "#55398D", "#EADFFD"],
  ["Teal and Gray", "#F6FAFC", "#155E62", "#CEE6E5"],
  ["Charcoal and Orange", "#FFFFFF", "#323842", "#F5C79D"],
  ["Burgundy and Cream", "#FEFAF0", "#713449", "#F2D6D9"],
  ["Blue and Cyan", "#FFFFFF", "#193F7A", "#C6EDFC"],
  ["Rose and Slate", "#FFF9FA", "#4B3C59", "#EDCCDC"],
] as const;
const presets = [
  ["Ocean Blue", "#0F668A", "#193BA0"],
  ["Blue to Purple", "#2563EB", "#7C3AED"],
  ["Purple Dream", "#45278B", "#AA5DCA"],
  ["Sunset", "#B44938", "#723C83"],
  ["Midnight", "#102133", "#323A68"],
  ["Emerald", "#065943", "#18876C"],
  ["Rose Gold", "#A96875", "#DBA676"],
  ["Aurora", "#0B6E71", "#6451BC"],
  ["Royal Purple", "#3F2A71", "#7146A1"],
  ["Cyan Glow", "#086B7C", "#15A6BD"],
  ["Warm Coral", "#AE4B43", "#F3A780"],
  ["Charcoal Silver", "#343943", "#96A4AF"],
  ["Deep Space", "#14213D", "#533782"],
  ["Soft Pastel", "#E9DDF7", "#C7EAF4"],
] as const;

function label(key: string) {
  return key.replaceAll("_", " ").replace(/^./, (c) => c.toUpperCase());
}
function readableColor(input: string) {
  const hex = hexColor.safeParse(input.trim());
  if (hex.success) return { color: hex.data };
  const rgb = input
    .trim()
    .match(
      /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*(0(?:\.\d+)?|1(?:\.0+)?|\.\d+))?\s*\)$/i,
    );
  if (rgb && rgb.slice(1, 4).every((n) => Number(n) <= 255))
    return {
      color:
        "#" +
        rgb
          .slice(1, 4)
          .map((n) => Number(n).toString(16).padStart(2, "0"))
          .join(""),
      opacity: rgb[4] ? Number(rgb[4]) : undefined,
    };
  const hsl = input
    .trim()
    .match(/^hsl\(\s*(\d{1,3})\s*,\s*(\d{1,3})%\s*,\s*(\d{1,3})%\s*\)$/i);
  if (
    !hsl ||
    Number(hsl[1]) > 360 ||
    Number(hsl[2]) > 100 ||
    Number(hsl[3]) > 100
  )
    return;
  const [h, s, l] = hsl.slice(1).map(Number);
  const amplitude = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const channels = [0, 8, 4].map((n) => {
    const k = (n + h / 30) % 12;
    return Math.round(
      255 * (l / 100 - amplitude * Math.max(-1, Math.min(k - 3, 9 - k, 1))),
    )
      .toString(16)
      .padStart(2, "0");
  });
  return { color: "#" + channels.join("") };
}
function ColorInput({
  color,
  change,
  title,
}: {
  color: string;
  change: (value: string, opacity?: number) => void;
  title: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
  const eyedropper =
    typeof window !== "undefined"
      ? (
          window as Window & {
            EyeDropper?: new () => { open(): Promise<{ sRGBHex: string }> };
          }
        ).EyeDropper
      : undefined;
  function commit(value: string) {
    const result = readableColor(value);
    if (!result) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    setDraft(null);
    change(result.color, result.opacity);
  }
  return (
    <div className="rg-color-field">
      <input
        aria-label={`${title} color picker`}
        type="color"
        value={color}
        onChange={(event) => {
          setDraft(null);
          setInvalid(false);
          change(event.target.value);
        }}
      />
      <input
        className="ui-input"
        aria-label={`${title} HEX, RGB or HSL`}
        aria-invalid={invalid}
        value={draft ?? color}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={(event) => commit(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
        }}
      />
      {eyedropper && (
        <Button
          flavor="secondary"
          aria-label={`Sample ${title} color`}
          onClick={async () => {
            try {
              commit((await new eyedropper().open()).sRGBHex);
            } catch {
              /* The user dismissed the picker. */
            }
          }}
        >
          <Pipette size={15} />
        </Button>
      )}
      {invalid && (
        <p className="rg-warning" role="alert">
          Enter a six-digit HEX, RGB, RGBA, or HSL color.
        </p>
      )}
    </div>
  );
}

function luminance(color: string) {
  const rgb = [1, 3, 5]
    .map((start) => Number.parseInt(color.slice(start, start + 2), 16) / 255)
    .map((value) =>
      value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4,
    );
  return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
}
function contrasts(first: string, second: string) {
  const values = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return (values[0] + 0.05) / (values[1] + 0.05);
}
type Saved = {
  name: string;
  kind: "palette" | "gradient";
  colors: ResumeFormatting["colors"];
};
const savedSchema = z
  .array(
    z.object({
      name: z.string(),
      kind: z.enum(["palette", "gradient"]),
      colors: z.partialRecord(z.enum(resumeColorKeys), paintSchema),
    }),
  )
  .max(30);
export function ColorEditor({
  format,
  sections,
  change,
  storageKey,
  undo,
  redo,
  canUndo,
  canRedo,
}: {
  format: ResumeFormatting;
  sections: ResumeDocumentData["sections"];
  change: (value: ResumeFormatting) => void;
  storageKey: string;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
}) {
  const [key, setKey] = useState<ResumeColorKey>("header_background");
  const [stopIndex, setStopIndex] = useState(0);
  const [section, setSection] = useState("");
  const [sectionPart, setSectionPart] = useState<"background" | "heading">(
    "background",
  );
  const [saved, setSaved] = useState<Saved[]>(() => {
    try {
      const data = savedSchema.safeParse(
        JSON.parse(localStorage.getItem(storageKey) ?? "[]"),
      );
      return data.success ? data.data : [];
    } catch {
      return [];
    }
  });
  const [name, setName] = useState("");
  const [notice, setNotice] = useState("");
  const paint = (section
    ? format.sectionColors?.[section]?.[sectionPart]
    : format.colors[key]) ?? { type: "transparent" as const };
  const stops = "stops" in paint ? paint.stops : [];
  const selected = stops[stopIndex];
  function setPaint(value: ResumePaint) {
    if (section) {
      change({
        ...format,
        sectionColors: {
          ...format.sectionColors,
          [section]: {
            ...format.sectionColors?.[section],
            [sectionPart]: value,
          },
        },
      });
      return;
    }
    change({ ...format, colors: { ...format.colors, [key]: value } });
  }
  function updateStop(props: Partial<(typeof stops)[number]>) {
    if (!("stops" in paint)) return;
    setPaint({
      ...paint,
      stops: stops.map((stop, i) =>
        i === stopIndex ? { ...stop, ...props } : stop,
      ),
    });
  }
  function setType(type: ResumePaint["type"]) {
    const current = paintColor(paint) ?? "#244089";
    setStopIndex(0);
    if (type === "solid") setPaint(solid(current));
    else if (type === "transparent") setPaint({ type });
    else if (type === "linear-gradient") setPaint(gradient(current, "#9168CB"));
    else
      setPaint({
        type,
        opacity: 1,
        stops: [
          { color: current, position: 0, opacity: 1 },
          { color: "#9168CB", position: 100, opacity: 1 },
        ],
      });
  }
  function save(kind: Saved["kind"], existing?: Saved) {
    if (!existing && !name.trim()) return;
    const entry: Saved = existing
      ? { ...existing, name: `${existing.name} copy` }
      : {
          name: name.trim(),
          kind,
          colors: kind === "gradient" ? { [key]: paint } : format.colors,
        };
    const next = [...saved, entry].slice(-30);
    setSaved(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      setNotice("Saved in this browser.");
    } catch {
      setNotice("Saved for this session. Browser storage is unavailable.");
    }
    setName("");
  }
  const body = paintColor(format.colors.body_text) ?? "#202B3B";
  const page = paintColor(format.colors.page_background) ?? "#FFFFFF";
  const header = paintColor(format.colors.header_background) ?? page;
  const nameColor = paintColor(format.colors.name_text) ?? body;
  const lowContrast =
    contrasts(body, page) < 4.5 || contrasts(nameColor, header) < 3;
  return (
    <div className="rg-editor-body">
      <div className="rg-row rg-wrap">
        <Button
          flavor="secondary"
          aria-label="Undo formatting"
          disabled={!canUndo}
          onClick={undo}
        >
          <Undo2 size={15} /> Undo
        </Button>
        <Button
          flavor="secondary"
          aria-label="Redo formatting"
          disabled={!canRedo}
          onClick={redo}
        >
          <Redo2 size={15} /> Redo
        </Button>
        <Button
          flavor="secondary"
          onClick={() => change(defaultResumeFormatting(format.template))}
        >
          <RotateCcw size={15} /> Reset template
        </Button>
      </div>
      <fieldset className="rg-group">
        <legend>Color editor</legend>
        {sections.length > 0 && (
          <label className="rg-field">
            Apply to
            <select
              className="ui-select"
              value={section}
              onChange={(e) => {
                setSection(e.target.value);
                setStopIndex(0);
              }}
            >
              <option value="">Document regions</option>
              {sections.map((item, i) => (
                <option key={i} value={sectionColorKey(item)}>
                  {item.title || "Untitled section"}
                </option>
              ))}
            </select>
          </label>
        )}
        {section ? (
          <label className="rg-field">
            Section region
            <select
              className="ui-select"
              value={sectionPart}
              onChange={(e) => {
                setSectionPart(
                  e.target.value === "heading" ? "heading" : "background",
                );
                setStopIndex(0);
              }}
            >
              <option value="background">Section background</option>
              <option value="heading">Heading background</option>
            </select>
          </label>
        ) : (
          <label className="rg-field">
            Region
            <select
              className="ui-select"
              value={key}
              onChange={(event) => {
                setKey(event.target.value as ResumeColorKey);
                setStopIndex(0);
              }}
            >
              {Object.entries(resumeColorTargets).map(([group, keys]) => (
                <optgroup key={group} label={group}>
                  {keys.map((target) => (
                    <option key={target} value={target}>
                      {label(target)}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
        )}
        <div className="rg-mode" aria-label="Paint mode">
          {(
            [
              ["solid", "Solid"],
              ["linear-gradient", "Linear"],
              ["radial-gradient", "Radial"],
              ["transparent", "Clear"],
            ] as const
          ).map(([value, title]) => (
            <button
              type="button"
              key={value}
              aria-pressed={paint.type === value}
              onClick={() => setType(value)}
            >
              {title}
            </button>
          ))}
        </div>
        <div
          className="rg-gradient-track"
          style={{ background: paintCss(paint) }}
          aria-label="Paint preview"
        >
          {stops.map((stop, index) => (
            <button
              type="button"
              key={index}
              style={{ left: `${stop.position}%`, background: stop.color }}
              aria-label={`Select color stop ${index + 1}`}
              aria-pressed={index === stopIndex}
              onClick={() => setStopIndex(index)}
            />
          ))}
        </div>
        {paint.type === "solid" && (
          <ColorInput
            title={label(key)}
            color={paint.value}
            change={(value, opacity) =>
              setPaint({ ...paint, value, opacity: opacity ?? paint.opacity })
            }
          />
        )}
        {"opacity" in paint && (
          <label className="rg-field">
            Opacity · {Math.round(paint.opacity * 100)}%
            <input
              type="range"
              min="0"
              max="100"
              value={Math.round(paint.opacity * 100)}
              onChange={(event) =>
                setPaint({
                  ...paint,
                  opacity: Number(event.target.value) / 100,
                })
              }
            />
          </label>
        )}
        {paint.type === "linear-gradient" && (
          <label className="rg-field">
            Gradient angle · {paint.angle}°
            <input
              type="range"
              min="0"
              max="360"
              value={paint.angle}
              onChange={(event) =>
                setPaint({ ...paint, angle: Number(event.target.value) })
              }
            />
          </label>
        )}
        {"stops" in paint && selected && (
          <>
            <div className="rg-row rg-wrap">
              <label className="rg-field">
                Color stop
                <select
                  className="ui-select"
                  value={stopIndex}
                  onChange={(e) => setStopIndex(Number(e.target.value))}
                >
                  {stops.map((s, i) => (
                    <option key={i} value={i}>
                      Stop {i + 1} · {s.position}%
                    </option>
                  ))}
                </select>
              </label>
              <Button
                flavor="secondary"
                disabled={stops.length >= 8}
                onClick={() => {
                  setStopIndex(stops.length);
                  setPaint({
                    ...paint,
                    stops: [
                      ...stops,
                      { color: selected.color, position: 50, opacity: 1 },
                    ],
                  });
                }}
              >
                <Plus size={15} /> Add stop
              </Button>
              <Button
                flavor="secondary"
                aria-label="Remove selected stop"
                disabled={stops.length <= 2}
                onClick={() => {
                  setStopIndex(Math.max(0, stopIndex - 1));
                  setPaint({
                    ...paint,
                    stops: stops.filter((_, i) => i !== stopIndex),
                  });
                }}
              >
                <X size={15} />
              </Button>
            </div>
            <ColorInput
              key={stopIndex}
              title={`Stop ${stopIndex + 1}`}
              color={selected.color}
              change={(color, opacity) =>
                updateStop({
                  color,
                  ...(opacity === undefined ? {} : { opacity }),
                })
              }
            />
            <label className="rg-field">
              Stop position · {selected.position}%
              <input
                type="range"
                min="0"
                max="100"
                value={selected.position}
                onChange={(event) =>
                  updateStop({ position: Number(event.target.value) })
                }
              />
            </label>
            <label className="rg-field">
              Stop opacity · {Math.round(selected.opacity * 100)}%
              <input
                type="range"
                min="0"
                max="100"
                value={Math.round(selected.opacity * 100)}
                onChange={(event) =>
                  updateStop({ opacity: Number(event.target.value) / 100 })
                }
              />
            </label>
          </>
        )}
        {lowContrast && (
          <p className="rg-warning">
            The page or header text may be difficult to read. Consider a
            higher-contrast color.
          </p>
        )}
      </fieldset>
      <fieldset className="rg-group">
        <legend>Gradient presets</legend>
        <div className="rg-presets">
          {presets.map(([title, a, b]) => (
            <button
              key={title}
              type="button"
              onClick={() => {
                setPaint(gradient(a, b));
                setStopIndex(0);
              }}
            >
              <i style={{ background: paintCss(gradient(a, b)) }} />
              {title}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset className="rg-group">
        <legend>Palettes</legend>
        <div className="rg-presets">
          {palettes.map(([title, background, ink, accent]) => (
            <button
              key={title}
              type="button"
              onClick={() =>
                change({
                  ...format,
                  colors: {
                    ...format.colors,
                    page_background: solid(background),
                    body_text: solid(ink),
                    heading_text: solid(ink),
                    accent: solid(accent),
                  },
                })
              }
            >
              <i
                style={{
                  background: `linear-gradient(90deg,${background} 33%,${ink} 33% 66%,${accent} 66%)`,
                }}
              />
              {title}
            </button>
          ))}
        </div>
        <label className="rg-field">
          Preset name
          <input
            className="ui-input"
            value={name}
            maxLength={60}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <div className="rg-row rg-wrap">
          <Button
            flavor="secondary"
            disabled={!name.trim()}
            onClick={() => save("palette")}
          >
            Save palette
          </Button>
          <Button
            flavor="secondary"
            disabled={!name.trim() || !("stops" in paint)}
            onClick={() => save("gradient")}
          >
            Save gradient
          </Button>
        </div>
        {saved.map((entry, index) => (
          <div key={index} className="rg-row rg-wrap">
            <Button
              flavor="secondary"
              onClick={() => {
                if (entry.kind === "gradient") {
                  const stored = Object.values(entry.colors)[0];
                  if (stored) {
                    setPaint(stored);
                    setStopIndex(0);
                  }
                } else
                  change({
                    ...format,
                    colors: { ...format.colors, ...entry.colors },
                  });
              }}
            >
              {entry.name}
            </Button>
            <Button
              flavor="secondary"
              aria-label={`Duplicate ${entry.name}`}
              onClick={() => save(entry.kind, entry)}
            >
              Duplicate
            </Button>
          </div>
        ))}
        {notice && <small role="status">{notice}</small>}
      </fieldset>
      <fieldset className="rg-group">
        <legend>Typography and details</legend>
        <div className="rg-form-grid">
          <label className="rg-field">
            Font
            <select
              className="ui-select"
              value={format.font}
              onChange={(e) =>
                change({
                  ...format,
                  font: e.target.value as ResumeFormatting["font"],
                })
              }
            >
              <option value="sans">Sans serif</option>
              <option value="serif">Serif</option>
              <option value="mono">Monospace</option>
            </select>
          </label>
          <label className="rg-field">
            Spacing
            <select
              className="ui-select"
              value={format.density}
              onChange={(e) =>
                change({
                  ...format,
                  density: e.target.value as ResumeFormatting["density"],
                })
              }
            >
              <option value="compact">Compact</option>
              <option value="standard">Standard</option>
              <option value="airy">Airy</option>
            </select>
          </label>
          <label className="rg-field">
            Border width
            <input
              type="range"
              min="0"
              max="12"
              value={format.border.width}
              onChange={(e) =>
                change({
                  ...format,
                  border: { ...format.border, width: Number(e.target.value) },
                })
              }
            />
          </label>
          <label className="rg-field">
            Border radius
            <input
              type="range"
              min="0"
              max="30"
              value={format.border.radius}
              onChange={(e) =>
                change({
                  ...format,
                  border: { ...format.border, radius: Number(e.target.value) },
                })
              }
            />
          </label>
          <label className="rg-field">
            Border style
            <select
              className="ui-select"
              value={format.border.style}
              onChange={(e) =>
                change({
                  ...format,
                  border: {
                    ...format.border,
                    style: e.target
                      .value as ResumeFormatting["border"]["style"],
                  },
                })
              }
            >
              {["solid", "dashed", "dotted", "double"].map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </label>
          <label className="rg-field">
            Footer
            <input
              className="ui-input"
              maxLength={160}
              value={format.footer}
              onChange={(e) => change({ ...format, footer: e.target.value })}
            />
          </label>
        </div>
        <label className="rg-check">
          <input
            type="checkbox"
            checked={format.decorations}
            onChange={(e) =>
              change({ ...format, decorations: e.target.checked })
            }
          />{" "}
          Decorative accents
        </label>
        <label className="rg-check">
          <input
            type="checkbox"
            checked={format.photoPlaceholder}
            onChange={(e) =>
              change({ ...format, photoPlaceholder: e.target.checked })
            }
          />{" "}
          Photo placeholder
        </label>
      </fieldset>
    </div>
  );
}
