"use client";

import { ThemeProvider as NextThemeProvider } from "next-themes";
import { useEffect, useSyncExternalStore } from "react";
import type { ReactNode } from "react";

export const defaultAccent = "#235bea";
const storageKey = "job-bid-accent";
const eventName = "job-bid-accent-change";
const safeColor = /^#[0-9a-f]{6}$/i;
let temporaryAccent = "";

function accentSnapshot() {
  if (temporaryAccent) return temporaryAccent;
  try {
    const value = localStorage.getItem(storageKey);
    return value && safeColor.test(value) ? value.toLowerCase() : defaultAccent;
  } catch {
    return defaultAccent;
  }
}

function subscribe(callback: () => void) {
  const storage = (event: StorageEvent) => {
    if (event.key === storageKey || event.key === null) callback();
  };
  window.addEventListener("storage", storage);
  window.addEventListener(eventName, callback);
  return () => {
    window.removeEventListener("storage", storage);
    window.removeEventListener(eventName, callback);
  };
}

export function useAccent() {
  return useSyncExternalStore(subscribe, accentSnapshot, () => defaultAccent);
}

export function setAppearanceAccent(value: string) {
  if (!safeColor.test(value)) return;
  try {
    localStorage.setItem(storageKey, value.toLowerCase());
    temporaryAccent = "";
  } catch {
    temporaryAccent = value.toLowerCase();
  }
  window.dispatchEvent(new Event(eventName));
}

// Keep the primary button readable with white text for a light custom accent.
function actionColor(hex: string) {
  let rgb = [1, 3, 5].map((start) =>
    Number.parseInt(hex.slice(start, start + 2), 16),
  );
  const luminance = () =>
    rgb
      .map((value) => {
        const channel = value / 255;
        return channel <= 0.04045
          ? channel / 12.92
          : ((channel + 0.055) / 1.055) ** 2.4;
      })
      .reduce(
        (sum, channel, index) =>
          sum + channel * [0.2126, 0.7152, 0.0722][index],
        0,
      );
  while (1.05 / (luminance() + 0.05) < 4.5)
    rgb = rgb.map((value) => Math.floor(value * 0.93));
  return "rgb(" + rgb.join(" ") + ")";
}

export function AppearanceProvider({ children }: { children: ReactNode }) {
  const accent = useAccent();
  useEffect(() => {
    document.documentElement.style.setProperty("--accent-color", accent);
    document.documentElement.style.setProperty(
      "--accent-action",
      actionColor(accent),
    );
  }, [accent]);
  return (
    <NextThemeProvider
      attribute="data-theme"
      storageKey="job-bid-theme"
      defaultTheme="system"
      enableSystem
    >
      {children}
    </NextThemeProvider>
  );
}
