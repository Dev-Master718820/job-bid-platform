"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type {
  AtsResult,
  BidResponse,
  ExtractedJob,
  Profile,
  ResumeDocumentData,
  ResumeFormatting,
  ResumeGenerationResult,
  Row,
} from "@job-bid/shared";
import {
  bidCreateSchema,
  defaultResumeFormatting,
  defaultIllustrativeResumePrompt,
  defaultResumeGenerationPrompt,
  resumeGenerationResultSchema,
  importResumeContent,
  jobSourceUrl,
  resumeGenerationRequestSchema,
  sampleResumeJson,
  safeJobUrl,
  migrateResumeFormatting,
  resumeDocumentSchema,
  resumeColumns,
  resumePageDimensions,
  resumeFromProfile,
  resumeRequestSchema,
  resumePromptLimit,
  resumeJobDescriptionLimit,
  templateById,
} from "@job-bid/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDownToLine,
  ArrowRight,
  ClipboardCheck,
  FileText,
  LayoutTemplate,
  Maximize2,
  Minus,
  Plus,
  Braces,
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
import { readable } from "@/components/common/actions";
import { useTimezonePreference } from "@/hooks/use-timezone-preference";
import { formatBidDatetime } from "@/lib/bid-timezone";
import { api, ApiError } from "@/lib/api/client";
import { bidService, profileService } from "@/lib/api/services";
import { AtsPanel } from "./ats-panel";
import { ColorEditor } from "./color-editor";
import { ResumeDocument } from "./resume-document";
import { ResumeEditor } from "./resume-editor";
import { useSavedTemplates } from "./use-saved-templates";
import type { SavedResumeTemplate } from "./resume-template-import";
import { paginateResume, renderResumePages } from "./resume-pagination";
import { TemplateGallery } from "./template-gallery";
import { ResumeJsonEditor } from "./resume-json-editor";
import { readResumeJson, useResumeJson } from "./use-resume-json";
import { emptyJob, TailorFields } from "./tailor-fields";
import type { JobDetails, ResumeModels } from "./tailor-fields";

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
  ["json", "Resume JSON", Braces],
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

const subscribePreferences = () => () => {};
const emptyPreferences = () => null;

function readPreferences(raw: string | null) {
  try {
    const saved = JSON.parse(raw ?? "null");
    return {
      format: migrateResumeFormatting(saved?.format),
      prompt:
        typeof saved?.prompt === "string" &&
        saved.prompt.length <= resumePromptLimit
          ? (saved.prompt as string)
          : undefined,
      illustrative: saved?.illustrative !== false,
    };
  } catch {
    return { format: defaultResumeFormatting(), illustrative: true };
  }
}

export function ResumeWorkspace() {
  const account = useAccount();
  const client = useQueryClient();
  const { templates: savedTemplates, save: saveTemplate } = useSavedTemplates(
    account.id,
  );
  const [profileId, setProfileId] = useState("");
  const [loadedProfile, setLoadedProfile] = useState("");
  const [resume, setResume] = useState<ResumeDocumentData>(emptyResume);
  const json = useResumeJson(resume, (next) => {
    setResume(next);
    setApplied(null);
  });
  const [jsonFilename, setJsonFilename] = useState("");
  const preferenceKey = `job-bid.resume-preferences.${account.id}`;
  const rawPreferences = useSyncExternalStore(
    subscribePreferences,
    () => {
      try {
        return window.localStorage.getItem(preferenceKey);
      } catch {
        return null;
      }
    },
    emptyPreferences,
  );
  const preferences = useMemo(
    () => readPreferences(rawPreferences),
    [rawPreferences],
  );
  const initialHistory = useMemo(
    () => ({ items: [preferences.format], index: 0 }),
    [preferences.format],
  );
  const [editedHistory, setHistory] = useState<typeof initialHistory | null>(
    null,
  );
  const history = editedHistory ?? initialHistory;
  const format = history.items[history.index];
  const [mode, setMode] = useState<"normal" | "tailor">("normal");
  const [tab, setTab] = useState<Tab>("content");
  const [job, setJob] = useState(emptyJob);
  const [extractionError, setExtractionError] = useState("");
  const [editedPrompt, setPrompt] = useState<string>();
  const [editedMode, setIllustrative] = useState<boolean>();
  const illustrative = editedMode ?? preferences.illustrative;
  const defaultPrompt = illustrative
    ? defaultIllustrativeResumePrompt
    : defaultResumeGenerationPrompt;
  const prompt = editedPrompt ?? preferences.prompt ?? defaultPrompt;

  useEffect(() => {
    if (
      !editedHistory &&
      editedPrompt === undefined &&
      editedMode === undefined
    )
      return;
    try {
      window.localStorage.setItem(
        preferenceKey,
        JSON.stringify({ format, prompt, illustrative }),
      );
    } catch {
      // Preferences still apply in this tab if browser storage is unavailable.
    }
  }, [
    preferenceKey,
    format,
    prompt,
    illustrative,
    editedHistory,
    editedPrompt,
    editedMode,
  ]);
  const [tailorError, setTailorError] = useState("");
  const [generation, setGeneration] = useState<ResumeGenerationResult | null>(
    null,
  );
  const latestGenerated = useRef<ResumeDocumentData | null>(null);
  const pageGoalStatus = useRef<HTMLParagraphElement>(null);
  const [model, setModel] = useState("");
  const models = useQuery({
    queryKey: ["resume-models"],
    queryFn: () => api.data<ResumeModels>("/resume-generator/models"),
    enabled: mode === "tailor",
  });
  const modelAvailable = !!models.data?.default_model;
  const selectedModel = models.data?.models.includes(model) ? model : "";
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [working, setWorking] = useState<
    | "generate"
    | "analysis"
    | "docx"
    | "pdf"
    | "import"
    | "apply"
    | "extract"
    | null
  >(null);
  const busy = useRef(false);
  const [error, setError] = useState("");
  const [applied, setApplied] = useState<string | null>(null);
  const [applyOpen, setApplyOpen] = useState(false);
  const [pagesOpen, setPagesOpen] = useState(false);
  const [applyError, setApplyError] = useState("");
  const [bidId, setBidId] = useState("");
  const resumeSource = useRef<HTMLDivElement>(null);
  const previewPages = useRef<HTMLDivElement>(null);
  const importInput = useRef<HTMLInputElement>(null);
  const templateInput = useRef<HTMLInputElement>(null);
  const previewViewport = useRef<HTMLDivElement>(null);
  const [fitScale, setFitScale] = useState(0.7);
  const [zoom, setZoom] = useState<number | null>(null);
  const scale = zoom ?? fitScale;
  const profile = useQuery({
    queryKey: ["profile", profileId],
    queryFn: ({ signal }) => profileService.read(profileId, signal),
    enabled: !!profileId,
  });
  const template = templateById(format.template);
  const selectedTemplate = savedTemplates.find(
    (item) => JSON.stringify(item.format) === JSON.stringify(format),
  );
  const paper = resumePageDimensions(format.page);
  const mediaWidth = (paper.width * 96) / 25.4;
  const mediaHeight = (paper.height * 96) / 25.4;
  const columnLayout = resumeColumns(template.layout, format.page);
  const signature = useMemo(
    () =>
      JSON.stringify({
        profile_id: loadedProfile || profileId || undefined,
        resume,
        formatting: format,
        job_description: job.description.trim(),
      }),
    [loadedProfile, profileId, resume, format, job.description],
  );
  const input = () =>
    resumeRequestSchema.parse({
      profile_id: loadedProfile || profileId || undefined,
      resume,
      formatting: format,
      job_description: job.description,
    });
  const validatedResume = () => {
    if (json.blocked)
      throw Error("Correct the Resume JSON before using this action.");
    return resumeDocumentSchema.parse(resume);
  };
  function replaceResume(next: ResumeDocumentData) {
    json.reset();
    setResume(next);
    setApplied(null);
    setGeneration(null);
  }
  function loadSample() {
    if (
      json.blocked &&
      !window.confirm("Replace the unsaved JSON with the sample resume?")
    )
      return;
    replaceResume(importResumeContent(sampleResumeJson));
    setLoadedProfile("");
    setError("");
    setTab("json");
  }
  function clearResume() {
    if (!json.value && !resume.name.trim()) return;
    if (!window.confirm("Clear the current resume content?")) return;
    if (!jsonFilename && resume.name.trim())
      setJsonFilename(resumeJsonFilename(resume.name));
    replaceResume({
      ...emptyResume,
      sections: resume.sections.map(
        ({ items: _items, description: _description, ...section }) => ({
          ...section,
          items: [],
        }),
      ),
    });
    setAnalysis(null);
    setError("");
  }
  function extractJob() {
    setExtractionError("");
    const url = jobSourceUrl.safeParse(job.url);
    if (!url.success) {
      setExtractionError("Enter a valid HTTP or HTTPS job URL.");
      return;
    }
    void run(
      "extract",
      async () => {
        const posting = await api.data<ExtractedJob>(
          "/resume-generator/extract-job",
          { method: "POST", body: { url: url.data } },
        );
        setJob((current) =>
          current.url.trim() !== url.data
            ? current
            : {
                ...current,
                company: current.company.trim()
                  ? current.company
                  : (posting.company ?? ""),
                description: current.description.trim()
                  ? current.description
                  : posting.job_description,
                role: current.role.trim() ? current.role : (posting.role ?? ""),
                location: current.location.trim()
                  ? current.location
                  : (posting.location ?? ""),
                employment: current.employment.trim()
                  ? current.employment
                  : (posting.employment_type ?? ""),
              },
        );
      },
      setExtractionError,
    );
  }
  function changeFormat(value: ResumeFormatting) {
    setHistory((current) => {
      const previous = current ?? initialHistory;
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
  const resizePreview = useCallback(
    (element: HTMLDivElement | null) => {
      if (!element) return;
      previewViewport.current = element;
      const observer = new ResizeObserver(([entry]) => {
        const { width, height } = entry.contentRect;
        setFitScale(Math.min(1, width / mediaWidth, height / mediaHeight));
      });
      observer.observe(element);
      return () => {
        observer.disconnect();
        previewViewport.current = null;
      };
    },
    [mediaWidth, mediaHeight],
  );
  function stepZoom(direction: number) {
    const next = Math.max(
      0.1,
      Math.min(2, Math.round((scale + direction * 0.1) * 100) / 100),
    );
    setZoom(next);
  }
  function fitPreview() {
    setZoom(null);
    previewViewport.current?.scrollTo({ top: 0, left: 0 });
  }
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
    if (
      json.blocked &&
      !window.confirm("Replace the unsaved JSON with the selected profile?")
    )
      return;
    const parsed = resumeDocumentSchema.safeParse(
      resumeFromProfile(profile.data),
    );
    if (!parsed.success) {
      setError("The selected profile contains unsupported resume data.");
      return;
    }
    replaceResume(parsed.data);
    setLoadedProfile(profile.data.id);
    setError("");
    setApplied(null);
    setTab("content");
  }
  function recordAnalysis(current: AtsResult, newSignature: string) {
    setAnalysis((old) => ({
      current,
      previous:
        old?.current.draft_mode === current.draft_mode
          ? (old?.current.overall_score ?? null)
          : null,
      signature: newSignature,
    }));
  }
  function analyze() {
    if (json.blocked) return;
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
    if (busy.current) return;
    const editedDraft =
      json.edited || (resume.name.trim() && resume !== latestGenerated.current);
    if (
      editedDraft &&
      !window.confirm(
        "Replace the current draft with a newly generated resume? The existing draft stays available if generation fails.",
      )
    )
      return;
    setTailorError("");
    void run(
      "generate",
      async () => {
        const body = resumeGenerationRequestSchema.parse({
          profile_id: profileId,
          job_description: job.description,
          custom_prompt: prompt,
          ...(illustrative && { draft_mode: "illustrative" }),
          model: selectedModel || undefined,
        });
        const result = resumeGenerationResultSchema.parse(
          await api.data<ResumeGenerationResult>("/resume-generator/generate", {
            method: "POST",
            body,
          }),
        );
        const next = result.resume;
        latestGenerated.current = next;
        replaceResume(next);
        setLoadedProfile(body.profile_id);
        setGeneration(result);
        setTab("content");
        const analysisInput = resumeRequestSchema.parse({
          profile_id: body.profile_id,
          resume: next,
          formatting: format,
          job_description: body.job_description ?? "",
        });
        try {
          const analysis = await api.data<AtsResult>(
            "/resume-generator/analyze-ats",
            { method: "POST", body: analysisInput },
          );
          recordAnalysis(analysis, JSON.stringify(analysisInput));
          setTab("ats");
        } catch {
          setTailorError(
            "The tailored resume is ready. ATS analysis could not run. Use Analyze resume to retry.",
          );
        }
      },
      setTailorError,
    );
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
  async function importResumeJson(file: File) {
    if (file.size > 262144)
      throw Error("Choose a JSON file smaller than 256 KB.");
    if (!/\.json$/i.test(file.name)) throw Error("Choose a .json file.");
    const imported = readResumeJson(await file.text());
    if (
      (resume.name.trim() || json.value) &&
      !window.confirm("Replace the current resume with this JSON file?")
    )
      return;
    replaceResume(imported);
    setLoadedProfile("");
    setJsonFilename(file.name);
    setTab("json");
  }

  function loadTemplateResume(item: SavedResumeTemplate) {
    if (!item.resume) return;
    replaceResume(item.resume);
    setLoadedProfile("");
    setJsonFilename(item.name + ".json");
  }

  async function importTemplate(file: File) {
    const { importResumeTemplate } = await import("./resume-template-import");
    const item = await importResumeTemplate(file);
    saveTemplate((previous) => [...previous, item]);
    if (
      item.resume &&
      (!(resume.name.trim() || json.value) ||
        window.confirm(
          "Load the imported resume in place of your current draft? Your imported template is already saved.",
        ))
    ) {
      loadTemplateResume(item);
      changeFormat(item.format);
    } else if (!item.resume) {
      changeFormat(item.format);
    }
    setTab("templates");
    toast.success("Template saved to this browser.");
  }

  function openTemplate(item: SavedResumeTemplate) {
    if (
      (resume.name.trim() || json.value) &&
      !window.confirm("Replace the current draft with the imported resume?")
    )
      return;
    loadTemplateResume(item);
    changeFormat(item.format);
    setTab("content");
  }

  function removeTemplate(item: SavedResumeTemplate) {
    if (
      !window.confirm(
        `Remove "${item.name}" from this browser’s saved templates?`,
      )
    )
      return;
    void run("import", async () =>
      saveTemplate((previous) => previous.filter(({ id }) => id !== item.id)),
    );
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
      replaceResume(imported);
      if (storedFormat) changeFormat(storedFormat);
      setLoadedProfile(bid.profile_id);
      setProfileId(bid.profile_id);
      setApplied(null);
      setJob({
        ...emptyJob,
        description: bid.job_description ?? "",
        url: bid.job_url ?? "",
        company: bid.company,
        role: bid.role,
      });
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
    void run("pdf", async () => {
      const content = validatedResume();
      const pages = [
        ...(previewPages.current?.querySelectorAll<HTMLElement>(
          ".rg-doc-page",
        ) ?? []),
      ];
      if (!pages.length)
        throw Error(
          "The resume preview is still loading. Try again in a moment.",
        );
      const [{ makeResumePdf }, { downloadResume }] = await Promise.all([
        import("./resume-pdf"),
        import("./resume-export"),
      ]);
      downloadResume(
        await makeResumePdf(pages, paper, content.name),
        `${filename(content.name)}.pdf`,
      );
    });
  }
  function exportJson(formatOnly: boolean) {
    void run("docx", async () => {
      const { downloadResume } = await import("./resume-export");
      const payload = formatOnly ? format : validatedResume();
      downloadResume(
        new Blob([JSON.stringify(payload, null, 2)], {
          type: "application/json",
        }),
        formatOnly
          ? "resume-template.json"
          : jsonFilename.trim()
            ? resumeJsonFilename(jsonFilename.replace(/\.json$/i, ""), false)
            : resumeJsonFilename(resume.name),
      );
    });
  }
  function saveApplied(
    company: string,
    role: string,
    url: string,
    description: string,
    allowDuplicate: boolean,
  ) {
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
          profile_id: loadedProfile || profileId,
          company,
          role,
          job_url: url,
          job_description: description.trim() || null,
          status_id: status.id,
          allow_duplicate: allowDuplicate,
          resume_content: { resume: validatedResume(), formatting: format },
        });
        const bid = await bidService
          .create(data)
          .catch(async (error: unknown) => {
            if (
              error instanceof ApiError &&
              error.code === "BID_HISTORY_EXISTS"
            ) {
              await client.invalidateQueries({
                queryKey: [
                  "bid-company-history",
                  data.profile_id,
                  data.company,
                ],
              });
            }
            throw error;
          });
        setApplied(bid.id);
        setJob((current) => ({ ...current, company, role, url, description }));
        setApplyOpen(false);
        toast.success("Applied bid saved");
        void client.invalidateQueries({ queryKey: ["list", "/bids"] });
        void client.invalidateQueries({
          queryKey: ["bid-company-history", data.profile_id],
        });
      },
      setApplyError,
    );
  }
  useLayoutEffect(() => {
    const source = resumeSource.current?.firstElementChild;
    if (!(source instanceof HTMLElement) || !previewPages.current) return;
    const pages = paginateResume(source);
    renderResumePages(previewPages.current, pages);
    const requested = generation?.generation.requested_pages;
    if (pageGoalStatus.current && requested) {
      const label = pages.length === 1 ? "page" : "pages";
      pageGoalStatus.current.textContent =
        pages.length > requested
          ? `This draft renders to ${pages.length} ${label} with the current formatting. The prompt requested at most ${requested}.`
          : `The preview fits within the requested ${requested === 1 ? "one-page" : requested + "-page"} limit.`;
    }
  }, [resume, format, generation, mode]);
  const showPages = useCallback(
    (element: HTMLDivElement | null) => {
      if (!element || !previewPages.current) return;
      const pages = [...previewPages.current.querySelectorAll(".rg-doc-page")];
      renderResumePages(
        element,
        pages.map((page) => page.cloneNode(true) as HTMLElement),
      );
      const observer = new ResizeObserver(([entry]) => {
        element.style.setProperty(
          "--rg-page-zoom",
          String(Math.min(1, entry.contentRect.width / mediaWidth)),
        );
      });
      observer.observe(element);
      return () => observer.disconnect();
    },
    [mediaWidth],
  );
  const nameReady = !!resume.name.trim();
  const actionsReady = nameReady && !json.blocked && !working;
  return (
    <div className="rg-workspace">
      <PageHeader title="Resume Generator">
        <div className="rg-row rg-wrap">
          <Button
            flavor="secondary"
            disabled={!actionsReady}
            onClick={exportPdf}
          >
            <ArrowDownToLine size={16} />{" "}
            {working === "pdf" ? "Preparing PDF…" : "PDF"}
          </Button>
          <Button
            flavor="secondary"
            disabled={!actionsReady}
            onClick={exportDocx}
          >
            <ArrowDownToLine size={16} /> DOCX
          </Button>
          {account.role !== "bidder" && (
            <Button
              disabled={
                !actionsReady || !(loadedProfile || profileId) || !!applied
              }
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
        <div className="rg-success rg-row rg-wrap">
          <span role="status">Resume saved with its Applied bid.</span>
          <Link href="/job-tracker">Open Job Tracker</Link>
          <Button
            flavor="secondary"
            disabled={!!working}
            onClick={() => {
              replaceResume(emptyResume);
              setLoadedProfile("");
              setJob(emptyJob);
              setAnalysis(null);
              setExtractionError("");
              setTailorError("");
              setJsonFilename("");
              setMode("tailor");
              setTab("content");
            }}
          >
            Start another job
          </Button>
        </div>
      )}
      {nameReady && (
        <div hidden ref={resumeSource}>
          <ResumeDocument resume={resume} format={format} />
        </div>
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
              <TailorFields
                job={job}
                change={(value) => {
                  setJob(value);
                  if (value.url !== job.url) setExtractionError("");
                }}
                prompt={prompt}
                defaultPrompt={defaultPrompt}
                changePrompt={setPrompt}
                model={selectedModel}
                changeModel={setModel}
                models={models.data}
                extract={extractJob}
                extracting={working === "extract"}
                disabled={!!working}
                error={extractionError}
              />
            )}
            {mode === "tailor" && (
              <div>
                <label className="rg-row rg-wrap">
                  <input
                    type="checkbox"
                    checked={illustrative}
                    disabled={!!working}
                    aria-describedby="rg-illustrative-help"
                    onChange={(event) => {
                      const enabled = event.target.checked;
                      setIllustrative(enabled);
                      if (prompt === defaultPrompt)
                        setPrompt(
                          enabled
                            ? defaultIllustrativeResumePrompt
                            : defaultResumeGenerationPrompt,
                        );
                    }}
                  />
                  <span>Illustrative work history</span>
                </label>
                <small id="rg-illustrative-help" className="rg-help">
                  Generate hypothetical roles, projects, and achievements based
                  on the profile and job description.
                </small>
              </div>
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
                    : !profileId || !modelAvailable)
                }
              >
                <Sparkles size={16} />
                {working === "generate"
                  ? "Generating…"
                  : mode === "normal"
                    ? "Generate resume"
                    : "Generate tailored resume"}
              </Button>
              {mode === "normal" && (
                <Button
                  flavor="secondary"
                  disabled={!!working}
                  onClick={loadSample}
                >
                  Sample
                </Button>
              )}
              {(nameReady || json.value) && (
                <Button
                  flavor="secondary"
                  disabled={!!working}
                  onClick={clearResume}
                >
                  Clear
                </Button>
              )}
              {nameReady && (
                <Button
                  flavor="secondary"
                  disabled={!actionsReady}
                  onClick={analyze}
                >
                  Analyze resume
                </Button>
              )}
            </div>
            {mode === "tailor" && (
              <>
                {models.isError && (
                  <div className="rg-row rg-wrap">
                    <p className="form-error" role="alert">
                      Could not load the available AI models.
                    </p>
                    <Button
                      flavor="secondary"
                      onClick={() => void models.refetch()}
                    >
                      Retry
                    </Button>
                  </div>
                )}
                {models.isSuccess && !modelAvailable && (
                  <p className="form-error" role="alert">
                    AI tailoring is unavailable. Ask your administrator to
                    configure the server API key and model.
                  </p>
                )}
                {tailorError && (
                  <p className="form-error" role="alert">
                    {tailorError}
                  </p>
                )}
                {generation && (
                  <section
                    aria-label="Generation result"
                    className="rg-success"
                  >
                    <p role="status">
                      Generated with {generation.generation.model}.{" "}
                      {generation.resume.sections.reduce(
                        (total, section) =>
                          total +
                          (section.kind === "experience"
                            ? section.items.reduce(
                                (sum, entry) => sum + entry.highlights.length,
                                0,
                              )
                            : 0),
                        0,
                      )}{" "}
                      experience bullets · {generation.resume.sections.length}{" "}
                      sections
                      {generation.resume.summary && " · Professional summary"}
                    </p>
                    {generation.generation.requested_pages && (
                      <p ref={pageGoalStatus} />
                    )}
                    {!!generation.warnings.length && (
                      <ul aria-label="Generation warnings">
                        {generation.warnings.map((warning, index) => (
                          <li key={index}>{warning}</li>
                        ))}
                      </ul>
                    )}
                  </section>
                )}
              </>
            )}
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
                  disabled={!actionsReady}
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
                  if (file) void run("import", () => importResumeJson(file));
                }}
              />
              <input
                ref={templateInput}
                type="file"
                accept=".pdf,.docx,.json"
                aria-label="Template source file"
                hidden
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (file) void run("import", () => importTemplate(file));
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
              <fieldset
                className="rg-content-lock"
                disabled={json.blocked || working === "generate"}
              >
                {json.blocked && (
                  <p className="rg-warning">
                    Finish editing the Resume JSON before editing structured
                    content.
                  </p>
                )}
                <ResumeEditor resume={resume} change={replaceResume} />
              </fieldset>
            )}
            <ResumeJsonEditor
              active={tab === "json"}
              value={json.value}
              onChange={json.edit}
              issue={json.issue}
              pending={json.pending}
              disabled={!!working}
              onImport={() => importInput.current?.click()}
              onDownload={() => exportJson(false)}
              onClear={clearResume}
              filename={jsonFilename}
              onFilename={setJsonFilename}
            />
            {tab === "templates" && (
              <TemplateGallery
                current={selectedTemplate ? undefined : format.template}
                imported={savedTemplates}
                selectedId={selectedTemplate?.id}
                busy={!!working}
                onImport={() => templateInput.current?.click()}
                apply={(item) => changeFormat(item.format)}
                open={openTemplate}
                remove={removeTemplate}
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
                  setHistory((current) => ({
                    ...(current ?? initialHistory),
                    index: Math.max(0, (current ?? initialHistory).index - 1),
                  }))
                }
                redo={() =>
                  setHistory((current) => {
                    const old = current ?? initialHistory;
                    return {
                      ...old,
                      index: Math.min(old.items.length - 1, old.index + 1),
                    };
                  })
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
                disabled={json.blocked}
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
            <span>{selectedTemplate?.name ?? template.name}</span>
          </div>
          <div
            className="rg-preview-toolbar"
            role="group"
            aria-label="Resume preview zoom"
          >
            <Button
              flavor="ghost"
              className="icon-button"
              aria-label="Zoom out"
              title="Zoom out"
              disabled={scale <= 0.1}
              onClick={() => stepZoom(-1)}
            >
              <Minus size={16} />
            </Button>
            <output aria-label="Zoom level">{Math.round(scale * 100)}%</output>
            <Button
              flavor="ghost"
              className="icon-button"
              aria-label="Zoom in"
              title="Zoom in"
              disabled={scale >= 2}
              onClick={() => stepZoom(1)}
            >
              <Plus size={16} />
            </Button>
            <Button
              flavor="ghost"
              aria-label="Fit page"
              aria-pressed={zoom === null}
              onClick={fitPreview}
            >
              <Maximize2 size={15} /> Fit
            </Button>
          </div>
          <div className="rg-preview-frame" ref={resizePreview}>
            {nameReady ? (
              <div
                ref={previewPages}
                className="rg-preview-sheet"
                style={{ zoom: scale, width: paper.width + "mm" }}
              />
            ) : (
              <div
                className="rg-preview-sheet"
                style={{ zoom: scale, width: paper.width + "mm" }}
              >
                <div
                  className="rg-empty-preview"
                  style={{ minHeight: paper.height + "mm" }}
                >
                  <span>
                    <FileText size={31} />
                  </span>
                  <h3>Your resume will appear here</h3>
                  <p>
                    Generate a draft from a profile or enter your name to start
                    editing.
                  </p>
                </div>
              </div>
            )}
          </div>
          <div className="rg-preview-foot rg-row">
            {format.page?.size ?? "A4"}
            {format.page?.orientation === "landscape" ? " landscape" : ""} ·
            Selectable document text ·{" "}
            {columnLayout === "single" ? "Single column" : "Visual layout"}{" "}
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
          profileId={loadedProfile || profileId}
          error={applyError}
          job={job}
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
function resumeJsonFilename(name: string, suffix = true) {
  const base = suffix
    ? filename(name).replaceAll("-", "_")
    : name
        .trim()
        .replace(/[^\p{L}\p{N}_. -]/gu, "_")
        .replace(/^\.+|\.+$/g, "")
        .slice(0, 75) || "Resume";
  return base + (suffix ? "_Resume" : "") + ".json";
}
function ApplyDialog({
  job,
  profileId,
  error,
  working,
  close,
  save,
}: {
  job: JobDetails;
  profileId: string;
  error: string;
  working: boolean;
  close: () => void;
  save: (
    company: string,
    role: string,
    url: string,
    description: string,
    allowDuplicate: boolean,
  ) => void;
}) {
  const [company, setCompany] = useState(job.company);
  const [role, setRole] = useState(job.role);
  const [url, setUrl] = useState(job.url);
  const [description, setDescription] = useState(job.description);
  const [companyToCheck, setCompanyToCheck] = useState(job.company.trim());
  const [historyPage, setHistoryPage] = useState(1);
  const [allowDuplicate, setAllowDuplicate] = useState(false);
  const { timezone } = useTimezonePreference(useAccount().id);
  const lookupCompany = company.trim();
  useEffect(() => {
    const timer = window.setTimeout(
      () => setCompanyToCheck(lookupCompany),
      300,
    );
    return () => window.clearTimeout(timer);
  }, [lookupCompany]);
  const lookupCurrent = !!lookupCompany && lookupCompany === companyToCheck;
  const history = useQuery({
    queryKey: ["bid-company-history", profileId, companyToCheck, historyPage],
    queryFn: ({ signal }) =>
      bidService.companyHistory(profileId, companyToCheck, historyPage, signal),
    enabled: !!profileId && lookupCurrent,
    staleTime: 0,
  });
  const matchingHistory = lookupCurrent ? history.data : undefined;
  const matchCount = matchingHistory?.pagination.total ?? 0;
  const hasHistory = matchCount > 0;
  const historyReady =
    lookupCurrent && history.isSuccess && !history.isFetching;
  const canSave = !working && historyReady && (!hasHistory || allowDuplicate);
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
          if (canSave)
            save(company, role, url, description, hasHistory && allowDuplicate);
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
            onChange={(event) => {
              setCompany(event.target.value);
              setHistoryPage(1);
              setAllowDuplicate(false);
            }}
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
        <label className="rg-field">
          Job description (optional)
          <textarea
            className="ui-textarea"
            rows={5}
            maxLength={resumeJobDescriptionLimit}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </label>
        {lookupCompany && (!lookupCurrent || history.isFetching) && (
          <p className="rg-help" role="status">
            Checking bid history…
          </p>
        )}
        {lookupCurrent && history.isError && (
          <div className="form-error" role="alert">
            Bid history could not be checked.{" "}
            <Button
              flavor="secondary"
              disabled={history.isFetching}
              onClick={() => void history.refetch()}
            >
              Retry history check
            </Button>
          </div>
        )}
        {matchingHistory && hasHistory && (
          <section className="rg-warning" aria-label="Matching bid history">
            <p role="status">
              <strong>
                {lookupCompany} already has {matchCount}{" "}
                {matchCount === 1 ? "bid" : "bids"} for this profile.
              </strong>
            </p>
            <ul>
              {matchingHistory.data.map((bid) => {
                const jobUrl = safeJobUrl.safeParse(bid.job_url);
                return (
                  <li key={bid.id}>
                    <strong>{bid.role}</strong> ·{" "}
                    {formatBidDatetime(bid.datetime, timezone)} ·{" "}
                    {readable(bid.status_type)}
                    {jobUrl.success && (
                      <>
                        {" "}
                        ·{" "}
                        <a
                          className="data-link"
                          href={jobUrl.data}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Open job
                        </a>
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
            {matchingHistory.pagination.totalPages > 1 && (
              <div className="rg-row rg-wrap">
                <Button
                  flavor="secondary"
                  disabled={working || historyPage <= 1}
                  onClick={() => setHistoryPage(historyPage - 1)}
                >
                  Previous bids
                </Button>
                <Button
                  flavor="secondary"
                  disabled={
                    working ||
                    historyPage >= matchingHistory.pagination.totalPages
                  }
                  onClick={() => setHistoryPage(historyPage + 1)}
                >
                  Next bids
                </Button>
              </div>
            )}
            <label className="rg-row">
              <input
                type="checkbox"
                checked={allowDuplicate}
                disabled={working}
                onChange={(event) => setAllowDuplicate(event.target.checked)}
              />
              I still want to bid for this company with this profile.
            </label>
          </section>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="dialog-actions">
          <Button flavor="secondary" disabled={working} onClick={close}>
            Cancel
          </Button>
          <Button disabled={!canSave} type="submit">
            {working
              ? "Saving…"
              : hasHistory
                ? "Save another bid"
                : "Save Applied bid"}
          </Button>
        </div>
      </form>
    </DialogFrame>
  );
}
