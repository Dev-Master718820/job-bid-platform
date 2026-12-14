import { useEffect, useRef, useState } from "react";
import { importResumeContent } from "@job-bid/shared";
import type { ResumeDocumentData } from "@job-bid/shared";
import { ZodError } from "zod";

export type ResumeJsonIssue = { message: string; position?: number };
type Draft = { text: string; pending: boolean; issue: ResumeJsonIssue | null };

export function jsonIssue(error: unknown, text: string): ResumeJsonIssue {
  if (error instanceof ZodError) {
    const issue = error.issues[0];
    if (!issue)
      return { message: "The resume does not match the JSON schema." };
    const key = [...issue.path]
      .reverse()
      .find((part) => typeof part === "string");
    const match = key === undefined ? -1 : text.indexOf(JSON.stringify(key));
    return {
      message: `${issue.path.join(".") || "Resume"} · ${issue.message}`,
      position: match >= 0 ? match : undefined,
    };
  }
  if (error instanceof SyntaxError) {
    const match = error.message.match(/position (\d+)/i);
    const location = error.message.match(/line (\d+) column (\d+)/i);
    const position = match
      ? Number(match[1])
      : location
        ? text
            .split("\n")
            .slice(0, Number(location[1]) - 1)
            .reduce((sum, line) => sum + line.length + 1, 0) +
          Number(location[2]) -
          1
        : /end of json/i.test(error.message)
          ? text.length
          : undefined;
    return { message: `JSON syntax error. ${error.message}`, position };
  }
  return {
    message:
      error instanceof Error ? error.message : "Unable to read resume JSON.",
  };
}

export function readResumeJson(text: string): ResumeDocumentData {
  if (text.length > 262144)
    throw Error("Resume JSON must be smaller than 256 KB.");
  const source: unknown = JSON.parse(text);
  return importResumeContent(
    source &&
      typeof source === "object" &&
      "resume" in source &&
      !("name" in source) &&
      !("personal_info" in source)
      ? source.resume
      : source,
  );
}

export function useResumeJson(
  resume: ResumeDocumentData,
  accept: (resume: ResumeDocumentData) => void,
) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  function reset() {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setDraft(null);
  }
  function edit(text: string) {
    if (timer.current) clearTimeout(timer.current);
    setDraft({ text, pending: true, issue: null });
    timer.current = setTimeout(() => {
      timer.current = null;
      try {
        const next = readResumeJson(text);
        accept(next);
        setDraft({ text, pending: false, issue: null });
      } catch (error) {
        setDraft({ text, pending: false, issue: jsonIssue(error, text) });
      }
    }, 240);
  }
  return {
    value:
      draft?.text ??
      (resume.name.trim() ? JSON.stringify(resume, null, 2) : ""),
    edited: draft !== null,
    issue: draft?.issue ?? null,
    pending: draft?.pending ?? false,
    blocked: !!draft && (draft.pending || !!draft.issue),
    edit,
    reset,
  };
}
