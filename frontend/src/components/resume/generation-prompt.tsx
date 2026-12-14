import { useState } from "react";
import {
  defaultResumeGenerationPrompt,
  resumePromptLimit,
} from "@job-bid/shared";
import { toast } from "sonner";
import { Button, DialogFrame } from "@/components/ui/primitives";

export function GenerationPrompt({
  value,
  change,
  disabled,
}: {
  value: string;
  change: (value: string) => void;
  disabled: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const overLimit = value.length > resumePromptLimit;
  const editor = (id: string, rows: number) => (
    <div className="rg-tailor-options">
      <label className="rg-field" htmlFor={id}>
        Custom generation prompt
        <textarea
          id={id}
          className="ui-textarea"
          rows={rows}
          value={value}
          disabled={disabled}
          aria-invalid={overLimit || undefined}
          aria-describedby={id + "-count"}
          onChange={(event) => change(event.target.value)}
          placeholder="Describe the resume you want to generate."
        />
      </label>
      <small
        id={id + "-count"}
        className={overLimit ? "field-error" : "rg-help"}
      >
        {overLimit
          ? `Prompt exceeds the ${resumePromptLimit.toLocaleString("en-US")}-character limit. `
          : ""}
        {value.length.toLocaleString("en-US")} /{" "}
        {resumePromptLimit.toLocaleString("en-US")}
        {!value.trim() && " · An empty prompt uses the default instructions."}
      </small>
      <div className="rg-row rg-wrap">
        <Button
          flavor="secondary"
          disabled={!value || disabled}
          onClick={() => change("")}
        >
          Clear prompt
        </Button>
        <Button
          flavor="secondary"
          disabled={disabled || value === defaultResumeGenerationPrompt}
          onClick={() => change(defaultResumeGenerationPrompt)}
        >
          Reset to default prompt
        </Button>
        <Button
          flavor="secondary"
          disabled={!value}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(value);
              toast.success("Prompt copied.");
            } catch {
              toast.error("Could not copy the prompt.");
            }
          }}
        >
          Copy prompt
        </Button>
        {!expanded && (
          <Button
            flavor="secondary"
            disabled={disabled}
            onClick={() => setExpanded(true)}
          >
            Expand prompt editor
          </Button>
        )}
      </div>
    </div>
  );
  return expanded ? (
    <DialogFrame open wide title="Generation prompt" onOpenChange={setExpanded}>
      {editor("expanded-generation-prompt", 16)}
    </DialogFrame>
  ) : (
    editor("generation-prompt", 6)
  );
}
