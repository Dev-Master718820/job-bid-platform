"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import type {
  AtsResult,
  BidResponse,
  Profile,
  ResumeDocumentData,
  ResumeFormatting,
  Row,
} from "@job-bid/shared";
import {
  bidCreateSchema,
  defaultResumeFormatting,
  importResumeContent,
  migrateResumeFormatting,
  resumeDocumentSchema,
  resumeFromProfile,
  resumeRequestSchema,
  templateById,
} from "@job-bid/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDownToLine,
  ArrowRight,
  ClipboardCheck,
  FileText,
  LayoutTemplate,
  Palette,
  PanelTop,
  Sparkles,
} from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { ZodError } from "zod";
import { RecordPicker } from "@/components/common/option-picker";
import { PageHeader, useAccount } from "@/components/layout/shell";
import { Button, DialogFrame } from "@/components/ui/primitives";
import { api } from "@/lib/api/client";
import { bidService } from "@/lib/api/services";
import { AtsPanel } from "./ats-panel";
import { ColorEditor } from "./color-editor";
import { ResumeDocument } from "./resume-document";
import { ResumeEditor } from "./resume-editor";
import { paginateResume } from "./resume-pagination";
import { TemplateGallery } from "./template-gallery";

const emptyResume: ResumeDocumentData = {
  name: "",
  headline: "",
  email: "",
  phone: "",
  location: "",
  link: "",
  summary: "",
  sections: [],
};
const tabs = [
  ["content", "Content", FileText],
  ["templates", "Templates", LayoutTemplate],
  ["format", "Format", Palette],
  ["ats", "ATS analysis", ClipboardCheck],
] as const;
type Tab = (typeof tabs)[number][0];
type Analysis = {
  current: AtsResult;
  previous: number | null;
  signature: string;
};
function errorText(error: unknown, fallback: string) {
  if (error instanceof ZodError) {
    const issue = error.issues[0];
    return issue
      ? [issue.path.join(" › "), issue.message].filter(Boolean).join(" · ")
      : fallback;
  }
  return error instanceof Error ? error.message : fallback;
}

export function ResumeWorkspace() {
  const account = useAccount();
  const client = useQueryClient();
  const [profileId, setProfileId] = useState("");
  const [loadedProfile, setLoadedProfile] = useState("");
  const [resume, setResume] = useState<ResumeDocumentData>(emptyResume);
  const [history, setHistory] = useState({
    items: [defaultResumeFormatting()],
    index: 0,
  });
  const format = history.items[history.index];
  const [mode, setMode] = useState<"normal" | "tailor">("normal");
  const [tab, setTab] = useState<Tab>("content");
  const [job, setJob] = useState("");
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [working, setWorking] = useState<
    "generate" | "analysis" | "docx" | "import" | "apply" | null
  >(null);
  const busy = useRef(false);
  const [error, setError] = useState("");
  const [applied, setApplied] = useState<string | null>(null);
  const [applyOpen, setApplyOpen] = useState(false);
  const [pagesOpen, setPagesOpen] = useState(false);
  const [applyError, setApplyError] = useState("");
  const [bidId, setBidId] = useState("");
  const doc = useRef<HTMLDivElement>(null);
  const importInput = useRef<HTMLInputElement>(null);
  const templateInput = useRef<HTMLInputElement>(null);
  const [scale, setScale] = useState(0.7);
  const profile = useQuery({
    queryKey: ["resume-profile", profileId],
    queryFn: () => api.data<Profile>(`/profiles/${profileId}`),
    enabled: !!profileId,
  });
  const template = templateById(format.template);
  const signature = useMemo(
    () =>
      JSON.stringify({
        profile_id: loadedProfile || undefined,
        resume,
        formatting: format,
        job_description: job.trim(),
      }),
    [loadedProfile, resume, format, job],
  );
  const input = () =>
    resumeRequestSchema.parse({
      profile_id: loadedProfile || undefined,
      resume,
      formatting: format,
      job_description: job,
    });
  const validatedResume = () => resumeDocumentSchema.parse(resume);
  function changeFormat(value: ResumeFormatting) {
    setHistory((previous) => {
      if (
        JSON.stringify(previous.items[previous.index]) === JSON.stringify(value)
      )
        return previous;
      const items = [
        ...previous.items.slice(0, previous.index + 1),
        value,
      ].slice(-60);
      return { items, index: items.length - 1 };
    });
  }
  const resizePreview = useCallback((element: HTMLDivElement | null) => {
    if (!element) return;
    const observer = new ResizeObserver(([entry]) =>
      setScale(Math.max(0.24, Math.min(1, entry.contentRect.width / 794))),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  async function run(
    kind: NonNullable<typeof working>,
    task: () => Promise<void>,
    onError = (message: string) => setError(message),
  ) {
    if (busy.current) return;
    busy.current = true;
    setWorking(kind);
    setError("");
    try {
      await task();
    } catch (ex) {
      onError(errorText(ex, "Could not complete the resume request."));
    } finally {
      busy.current = false;
      setWorking(null);
    }
  }
  function loadProfile() {
    if (!profile.data) return;
    const parsed = resumeDocumentSchema.safeParse(
      resumeFromProfile(profile.data),
    );
    if (!parsed.success) {
      setError("The selected profile contains unsupported resume data.");
      return;
    }
    setResume(parsed.data);
    setLoadedProfile(profile.data.id);
    setError("");
    setApplied(null);
    setTab("content");
  }
  function recordAnalysis(current: AtsResult, newSignature: string) {
    setAnalysis((old) => ({
      current,
      previous: old?.current.overall_score ?? null,
      signature: newSignature,
    }));
  }
  function analyze() {
    void run("analysis", async () => {
      const body = input();
      const result = await api.data<AtsResult>(
        "/resume-generator/analyze-ats",
        { method: "POST", body },
      );
      recordAnalysis(result, signature);
      setTab("ats");
    });
  }
  function generate() {
    if (mode === "normal") {
      loadProfile();
      return;
    }
    void run("generate", async () => {
      const body = input();
      const result = await api.data<{
        resume: ResumeDocumentData;
        analysis: AtsResult;
      }>("/resume-generator/generate", { method: "POST", body });
      const next = resumeDocumentSchema.parse(result.resume);
      setResume(next);
      recordAnalysis(
        result.analysis,
        JSON.stringify({ ...body, resume: next }),
      );
      setTab("ats");
    });
  }
  function moveTo(section: string) {
    if (section === "format") {
      setTab("format");
      return;
    }
    setTab("content");
    requestAnimationFrame(() => {
      const element = document.getElementById(`rg-section-${section}`);
      if (element instanceof HTMLDetailsElement) element.open = true;
      element?.scrollIntoView({ block: "nearest" });
      element
        ?.querySelector<HTMLElement>("input,textarea")
        ?.focus({ preventScroll: true });
    });
  }
  async function importFile(file: File, formatOnly: boolean) {
    if (file.size > 262144)
      throw Error("Choose a JSON file smaller than 256 KB.");
    const source: unknown = JSON.parse(await file.text());
    if (formatOnly) {
      changeFormat(migrateResumeFormatting(source));
      setTab("format");
      return;
    }
    const candidate =
      source && typeof source === "object" && "resume" in source
        ? source.resume
        : source;
    const imported = importResumeContent(candidate);
    const storedFormat =
      source && typeof source === "object" && "formatting" in source
        ? migrateResumeFormatting(source.formatting)
        : null;
    setResume(imported);
    if (storedFormat) changeFormat(storedFormat);
    setLoadedProfile("");
    setProfileId("");
    setApplied(null);
    setTab("content");
  }
  function loadBid() {
    void run("import", async () => {
      const bid = await api.data<BidResponse>(`/bids/${bidId}`);
      const saved = await api.data<Row<"resumes">>(`/resumes/${bid.resume_id}`);
      const source = saved.content;
      const content =
        source && typeof source === "object" && "resume" in source
          ? source.resume
          : source;
      const imported = importResumeContent(content);
      const storedFormat =
        source && typeof source === "object" && "formatting" in source
          ? migrateResumeFormatting(source.formatting)
          : null;
      setResume(imported);
      if (storedFormat) changeFormat(storedFormat);
      setLoadedProfile(bid.profile_id);
      setProfileId(bid.profile_id);
      setApplied(null);
      setJob(bid.job_description ?? "");
      setTab("content");
    });
  }
  function exportDocx() {
    void run("docx", async () => {
      const content = validatedResume();
      const { makeResumeDocx, downloadResume } =
        await import("./resume-export");
      downloadResume(
        await makeResumeDocx(content, format),
        `${filename(content.name)}.docx`,
      );
    });
  }
  function exportPdf() {
    void run("docx", async () => {
      validatedResume();
      const { printResume } = await import("./resume-export");
      const documentNode = doc.current?.firstElementChild;
      if (documentNode instanceof HTMLElement) printResume(documentNode);
    });
  }
  function exportJson(formatOnly: boolean) {
    void run("docx", async () => {
      const { downloadResume } = await import("./resume-export");
      const payload = formatOnly
        ? format
        : { resume: validatedResume(), formatting: format };
      downloadResume(
        new Blob([JSON.stringify(payload, null, 2)], {
          type: "application/json",
        }),
        `${formatOnly ? "resume-template" : filename(resume.name)}.json`,
      );
    });
  }
  function saveApplied(company: string, role: string, url: string) {
    void run(
      "apply",
      async () => {
        setApplyError("");
        const statuses = await bidService.statuses();
        const status = statuses.find(
          (item) => item.type.toLowerCase() === "applied",
        );
        if (!status) throw Error("The Applied status is unavailable.");
        const data = bidCreateSchema.parse({
          profile_id: loadedProfile,
          company,
          role,
          job_url: url,
          job_description: job.trim() || null,
          status_id: status.id,
          resume_content: { resume: validatedResume(), formatting: format },
        });
        const bid = await bidService.create(data);
        setApplied(bid.id);
        setApplyOpen(false);
        toast.success("Applied bid saved");
        void client.invalidateQueries({ queryKey: ["list", "/bids"] });
      },
      setApplyError,
    );
  }
  const showPages = useCallback((element: HTMLDivElement | null) => {
    const source = doc.current?.firstElementChild;
    if (element && source instanceof HTMLElement) {
      const pages = paginateResume(source);
      element.replaceChildren(...pages);
    }
  }, []);
  const nameReady = !!resume.name.trim();
  return (
    <div className="rg-workspace">
      <PageHeader title="Resume Generator">
        <div className="rg-row rg-wrap">
          <Button
            flavor="secondary"
            disabled={!nameReady || !!working}
            onClick={exportPdf}
          >
            <ArrowDownToLine size={16} /> PDF
          </Button>
          <Button
            flavor="secondary"
            disabled={!nameReady || !!working}
            onClick={exportDocx}
          >
            <ArrowDownToLine size={16} /> DOCX
          </Button>
          {account.role !== "bidder" && (
            <Button
              disabled={!nameReady || !loadedProfile || !!working || !!applied}
              onClick={() => {
                setApplyError("");
                setApplyOpen(true);
              }}
            >
              Save as Applied <ArrowRight size={16} />
            </Button>
          )}
        </div>
      </PageHeader>
      {error && (
        <p className="form-error rg-page-error" role="alert">
          {error}
        </p>
      )}
      {applied && (
        <p className="rg-success" role="status">
          Resume saved with its Applied bid.{" "}
          <Link href="/job-tracker">Open Job Tracker</Link>
        </p>
      )}
      <div className="rg-grid">
        <div className="rg-controls">
          <section className="rg-card rg-source" aria-label="Resume source">
            <div className="rg-panel-title">
              <Sparkles size={19} />
              <h2>Build your resume</h2>
            </div>
            <div className="rg-mode" aria-label="Generation mode">
              <button
                type="button"
                aria-pressed={mode === "normal"}
                onClick={() => setMode("normal")}
              >
                Normal
              </button>
              <button
                type="button"
                aria-pressed={mode === "tailor"}
                onClick={() => setMode("tailor")}
              >
                Tailor to a job
              </button>
            </div>
            <RecordPicker<Profile>
              path="/profiles"
              label="Profile"
              value={profileId}
              onChange={setProfileId}
              display={(value) => value.name}
            />
            {profile.isError && (
              <p className="rg-warning" role="alert">
                This profile could not be loaded.
              </p>
            )}
            {mode === "tailor" && (
              <label className="rg-field">
                Job description
                <textarea
                  className="ui-textarea"
                  rows={5}
                  maxLength={20000}
                  placeholder="Paste the job description and required qualifications"
                  value={job}
                  onChange={(e) => setJob(e.target.value)}
                />
              </label>
            )}
            <div className="rg-row rg-wrap">
              {mode === "tailor" && (
                <Button
                  flavor="secondary"
                  onClick={loadProfile}
                  disabled={!profile.data || !!working}
                >
                  Load profile
                </Button>
              )}
              <Button
                onClick={generate}
                disabled={
                  !!working ||
                  (mode === "normal"
                    ? !profile.data
                    : !nameReady || !loadedProfile || !job.trim())
                }
              >
                <Sparkles size={16} />
                {working === "generate"
                  ? "Generating…"
                  : mode === "normal"
                    ? "Generate resume"
                    : "Generate tailored resume"}
              </Button>
              {nameReady && (
                <Button
                  flavor="secondary"
                  disabled={!!working}
                  onClick={analyze}
                >
                  Analyze resume
                </Button>
              )}
            </div>
            <details className="rg-import">
              <summary>Import and download JSON</summary>
              <div className="rg-row rg-wrap">
                <Button
                  flavor="secondary"
                  disabled={!!working}
                  onClick={() => importInput.current?.click()}
                >
                  Import resume
                </Button>
                <Button
                  flavor="secondary"
                  disabled={!!working}
                  onClick={() => templateInput.current?.click()}
                >
                  Import template
                </Button>
                <Button
                  flavor="secondary"
                  disabled={!nameReady || !!working}
                  onClick={() => exportJson(false)}
                >
                  Download resume JSON
                </Button>
                <Button
                  flavor="secondary"
                  disabled={!!working}
                  onClick={() => exportJson(true)}
                >
                  Download template JSON
                </Button>
              </div>
              <input
                ref={importInput}
                type="file"
                accept=".json,application/json"
                hidden
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (file) void run("import", () => importFile(file, false));
                }}
              />
              <input
                ref={templateInput}
                type="file"
                accept=".json,application/json"
                hidden
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (file) void run("import", () => importFile(file, true));
                }}
              />
              <RecordPicker<BidResponse>
                path="/bids"
                label="Bid resume"
                value={bidId}
                onChange={setBidId}
                display={(bid) => `${bid.company} · ${bid.role}`}
              />
              <Button
                flavor="secondary"
                disabled={!bidId || !!working}
                onClick={loadBid}
              >
                Load bid resume
              </Button>
            </details>
          </section>
          <section className="rg-card rg-edit" aria-label="Resume editor">
            <div className="rg-tabs" aria-label="Editor view">
              {tabs.map(([key, title, Icon]) => (
                <button
                  type="button"
                  key={key}
                  aria-pressed={key === tab}
                  onClick={() => setTab(key)}
                >
                  <Icon size={16} />
                  {title}
                </button>
              ))}
            </div>
            {tab === "content" && (
              <ResumeEditor resume={resume} change={setResume} />
            )}
            {tab === "templates" && (
              <TemplateGallery
                current={format.template}
                resume={resume}
                select={(id) => changeFormat(defaultResumeFormatting(id))}
              />
            )}
            {tab === "format" && (
              <ColorEditor
                format={format}
                sections={resume.sections}
                change={changeFormat}
                storageKey={`resume-palettes:${account.id}`}
                undo={() =>
                  setHistory((old) => ({
                    ...old,
                    index: Math.max(0, old.index - 1),
                  }))
                }
                redo={() =>
                  setHistory((old) => ({
                    ...old,
                    index: Math.min(old.items.length - 1, old.index + 1),
                  }))
                }
                canUndo={history.index > 0}
                canRedo={history.index < history.items.length - 1}
              />
            )}
            {tab === "ats" && (
              <AtsPanel
                analysis={analysis?.current ?? null}
                previous={analysis?.previous ?? null}
                outdated={!!analysis && analysis.signature !== signature}
                busy={!!working}
                recalculate={analyze}
                navigate={moveTo}
              />
            )}
          </section>
        </div>
        <section className="rg-card rg-preview" aria-label="Resume preview">
          <div className="rg-preview-bar">
            <div className="rg-panel-title">
              <PanelTop size={18} />
              <h2>Live preview</h2>
            </div>
            <span>{template.name}</span>
          </div>
          <div className="rg-preview-frame" ref={resizePreview}>
            <div ref={doc} className="rg-preview-sheet" style={{ zoom: scale }}>
              {nameReady ? (
                <ResumeDocument resume={resume} format={format} />
              ) : (
                <div className="rg-empty-preview">
                  <span>
                    <FileText size={31} />
                  </span>
                  <h3>Your resume will appear here</h3>
                  <p>
                    Generate a draft from a profile or enter your name to start
                    editing.
                  </p>
                </div>
              )}
            </div>
          </div>
          <div className="rg-preview-foot rg-row">
            A4 · Selectable document text ·{" "}
            {template.ats ? "Single column" : "Visual layout"}{" "}
            <Button
              flavor="secondary"
              disabled={!nameReady}
              onClick={() => setPagesOpen(true)}
            >
              Page view
            </Button>
          </div>
        </section>
      </div>
      {pagesOpen && (
        <DialogFrame open wide title="Page preview" onOpenChange={setPagesOpen}>
          <div className="rg-gallery-preview rg-page-preview" ref={showPages} />
        </DialogFrame>
      )}
      {applyOpen && (
        <ApplyDialog
          error={applyError}
          working={working === "apply"}
          close={() => setApplyOpen(false)}
          save={saveApplied}
        />
      )}
    </div>
  );
}
function filename(name: string) {
  return (
    name
      .replace(/[^\p{L}\p{N}-]+/gu, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 70) || "resume"
  );
}
function ApplyDialog({
  error,
  working,
  close,
  save,
}: {
  error: string;
  working: boolean;
  close: () => void;
  save: (company: string, role: string, url: string) => void;
}) {
  const [company, setCompany] = useState("");
  const [role, setRole] = useState("");
  const [url, setUrl] = useState("");
  return (
    <DialogFrame
      open
      title="Save as Applied"
      onOpenChange={(open) => {
        if (!open && !working) close();
      }}
    >
      <form
        className="form-stack"
        onSubmit={(event) => {
          event.preventDefault();
          save(company, role, url);
        }}
      >
        <p className="rg-help">
          Create an Applied bid with this resume and the selected profile.
        </p>
        <label className="rg-field">
          Company
          <input
            className="ui-input"
            required
            maxLength={255}
            value={company}
            onChange={(e) => setCompany(e.target.value)}
          />
        </label>
        <label className="rg-field">
          Role
          <input
            className="ui-input"
            required
            maxLength={255}
            value={role}
            onChange={(e) => setRole(e.target.value)}
          />
        </label>
        <label className="rg-field">
          Job URL (optional)
          <input
            className="ui-input"
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
          />
        </label>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="dialog-actions">
          <Button flavor="secondary" disabled={working} onClick={close}>
            Cancel
          </Button>
          <Button disabled={working} type="submit">
            {working ? "Saving…" : "Save Applied bid"}
          </Button>
        </div>
      </form>
    </DialogFrame>
  );
}
