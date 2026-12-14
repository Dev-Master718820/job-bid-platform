import { resumeJobDescriptionLimit } from "@job-bid/shared";
import type { ResumeGenerationRequest } from "@job-bid/shared";
import { Button } from "@/components/ui/primitives";
import { GenerationPrompt } from "./generation-prompt";
import { ArrowDownToLine } from "lucide-react";

export type JobDetails = {
  url: string;
  company: string;
  role: string;
  description: string;
  location: string;
  employment: string;
};
export const emptyJob: JobDetails = {
  url: "",
  company: "",
  role: "",
  description: "",
  location: "",
  employment: "",
};
export type ResumeModels = { models: string[]; default_model: string | null };

export function TailorFields({
  job,
  change,
  prompt,
  defaultPrompt,
  changePrompt,
  model,
  changeModel,
  models,
  extract,
  extracting,
  disabled,
  error,
}: {
  job: JobDetails;
  change: (job: JobDetails) => void;
  prompt: string;
  defaultPrompt: string;
  changePrompt: (value: string) => void;
  model: ResumeGenerationRequest["model"];
  changeModel: (value: string) => void;
  models?: ResumeModels;
  extract: () => void;
  extracting: boolean;
  disabled: boolean;
  error: string;
}) {
  return (
    <>
      <div className="rg-job-url">
        <label className="rg-field">
          Job URL
          <input
            className="ui-input"
            type="url"
            maxLength={2048}
            value={job.url}
            onChange={(event) => change({ ...job, url: event.target.value })}
            placeholder="https://company.com/careers/role"
          />
        </label>
        <Button
          flavor="secondary"
          disabled={disabled || !job.url.trim()}
          onClick={extract}
        >
          <ArrowDownToLine size={15} />
          {extracting ? "Retrieving…" : "Get Job Description"}
        </Button>
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <label className="rg-field">
        Company name
        <input
          className="ui-input"
          maxLength={255}
          value={job.company}
          onChange={(event) => change({ ...job, company: event.target.value })}
        />
      </label>
      <label className="rg-field">
        Job description
        <textarea
          className="ui-textarea"
          rows={5}
          aria-invalid={
            job.description.length > resumeJobDescriptionLimit || undefined
          }
          aria-describedby={
            job.description.length > resumeJobDescriptionLimit
              ? "rg-job-limit"
              : undefined
          }
          value={job.description}
          onChange={(event) =>
            change({ ...job, description: event.target.value })
          }
          placeholder="Paste job requirements, or leave blank for general resume improvements"
        />
      </label>
      {job.description.length > resumeJobDescriptionLimit && (
        <p id="rg-job-limit" className="field-error">
          Job description exceeds the{" "}
          {resumeJobDescriptionLimit.toLocaleString("en-US")}-character limit.
        </p>
      )}
      <GenerationPrompt
        value={prompt}
        defaultPrompt={defaultPrompt}
        change={changePrompt}
        disabled={disabled}
      />
      <details className="rg-import">
        <summary>Target role and AI options</summary>
        <div className="rg-tailor-options">
          <label className="rg-field">
            Target job role
            <input
              className="ui-input"
              maxLength={255}
              value={job.role}
              onChange={(event) => change({ ...job, role: event.target.value })}
            />
          </label>
          <div className="rg-form-grid">
            <label className="rg-field">
              Job location
              <input
                className="ui-input"
                maxLength={255}
                value={job.location}
                onChange={(event) =>
                  change({ ...job, location: event.target.value })
                }
              />
            </label>
            <label className="rg-field">
              Employment type
              <input
                className="ui-input"
                maxLength={255}
                value={job.employment}
                onChange={(event) =>
                  change({ ...job, employment: event.target.value })
                }
              />
            </label>
          </div>
          <label className="rg-field">
            AI model
            <select
              className="ui-select"
              disabled={disabled || !models?.default_model}
              value={model ?? ""}
              onChange={(event) => changeModel(event.target.value)}
            >
              <option value="">
                {models?.default_model
                  ? "Default · " + models.default_model
                  : "No model available"}
              </option>
              {models?.models.map((id) => (
                <option key={id} value={id}>
                  {id}
                </option>
              ))}
            </select>
          </label>
        </div>
      </details>
    </>
  );
}
