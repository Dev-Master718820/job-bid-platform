"use client";

import { Laptop, Moon, Palette, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useState } from "react";
import { Button, DialogFrame } from "@/components/ui/primitives";
import {
  defaultAccent,
  setAppearanceAccent,
  useAccent,
} from "@/providers/appearance-provider";

const modes = [
  { value: "light", label: "Bright", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Laptop },
] as const;
const accents = [
  { name: "Blue", value: defaultAccent },
  { name: "Violet", value: "#733ae1" },
  { name: "Teal", value: "#067966" },
  { name: "Rose", value: "#b92a60" },
  { name: "Amber", value: "#b46516" },
] as const;

export function AppearanceSettings({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  const { theme, setTheme } = useTheme();
  const accent = useAccent();
  return (
    <>
      <Button
        flavor="ghost"
        className={["icon-button", className].filter(Boolean).join(" ")}
        aria-label="Appearance settings"
        title="Appearance settings"
        onClick={() => setOpen(true)}
      >
        <Palette size={19} />
      </Button>
      {open && (
        <DialogFrame
          title="Appearance"
          description="Choose how Job Bid looks in this browser."
          open
          onOpenChange={setOpen}
        >
          <div className="appearance-body">
            <fieldset>
              <legend>Theme</legend>
              <div className="appearance-modes" role="group" aria-label="Theme">
                {modes.map(({ value, label, icon: Icon }) => (
                  <Button
                    key={value}
                    flavor="secondary"
                    aria-pressed={(theme ?? "system") === value}
                    onClick={() => setTheme(value)}
                  >
                    <Icon size={18} />
                    {label}
                  </Button>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend>Accent color</legend>
              <div className="appearance-swatches">
                {accents.map(({ name, value }) => (
                  <button
                    type="button"
                    className="appearance-swatch"
                    key={value}
                    style={{ backgroundColor: value }}
                    title={name}
                    aria-label={name + " accent"}
                    aria-pressed={accent === value}
                    onClick={() => setAppearanceAccent(value)}
                  />
                ))}
              </div>
              <label className="appearance-custom">
                Custom accent{" "}
                <input
                  type="color"
                  aria-label="Custom accent color"
                  value={accent}
                  onChange={(event) => setAppearanceAccent(event.target.value)}
                />
              </label>
            </fieldset>
          </div>
        </DialogFrame>
      )}
    </>
  );
}
