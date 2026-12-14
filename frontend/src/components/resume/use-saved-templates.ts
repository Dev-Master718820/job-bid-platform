import { useMemo, useSyncExternalStore } from "react";
import { resumeDocumentSchema, resumeFormattingSchema } from "@job-bid/shared";
import { z } from "zod";
import type { SavedResumeTemplate } from "./resume-template-import";

const storedTemplate = z.object({
  id: z.uuid(),
  name: z.string().min(1).max(100),
  format: resumeFormattingSchema,
  resume: resumeDocumentSchema.optional(),
});
const eventName = "resume-templates-change";
const limit = 20;
const empty = () => null;

function subscribe(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener(eventName, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(eventName, listener);
  };
}

function parse(raw: string | null): SavedResumeTemplate[] {
  try {
    const data: unknown = JSON.parse(raw ?? "[]");
    if (!Array.isArray(data)) return [];
    return data.slice(0, limit).flatMap((value: unknown) => {
      const result = storedTemplate.safeParse(value);
      return result.success ? [result.data] : [];
    });
  } catch {
    return [];
  }
}

export function useSavedTemplates(accountId: string) {
  const key = `resume-templates:${accountId}`;
  const raw = useSyncExternalStore(
    subscribe,
    () => {
      try {
        return window.localStorage.getItem(key);
      } catch {
        return null;
      }
    },
    empty,
  );
  const templates = useMemo(() => parse(raw), [raw]);

  function save(
    update: (templates: SavedResumeTemplate[]) => SavedResumeTemplate[],
  ) {
    let updated: SavedResumeTemplate[];
    try {
      updated = update(parse(window.localStorage.getItem(key)));
    } catch {
      throw Error("This browser has blocked template storage.");
    }
    if (updated.length > limit)
      throw Error(
        "You have 20 saved templates. Remove a template to import another.",
      );
    try {
      window.localStorage.setItem(key, JSON.stringify(updated));
    } catch {
      throw Error(
        "The template could not be saved. Check storage permissions, or remove a saved template and try again.",
      );
    }
    window.dispatchEvent(new Event(eventName));
  }
  return { templates, save };
}
