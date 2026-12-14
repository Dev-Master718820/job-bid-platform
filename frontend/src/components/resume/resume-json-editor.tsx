"use client";

import { basicSetup } from "codemirror";
import { json } from "@codemirror/lang-json";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { tags } from "@lezer/highlight";
import { setDiagnostics } from "@codemirror/lint";
import { redo, undo } from "@codemirror/commands";
import { openSearchPanel } from "@codemirror/search";
import {
  Annotation,
  Compartment,
  EditorState,
  Transaction,
} from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import {
  Copy,
  Download,
  FileUp,
  Redo2,
  Search,
  Trash2,
  Undo2,
  WrapText,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/primitives";
import { sampleResumeJson } from "@job-bid/shared";
import type { ResumeJsonIssue } from "./use-resume-json";

const sync = Annotation.define<boolean>();
const jsonHighlight = syntaxHighlighting(
  HighlightStyle.define([
    { tag: tags.propertyName, color: "var(--rg-json-key)" },
    { tag: tags.string, color: "var(--rg-json-string)" },
    { tag: [tags.number, tags.bool, tags.null], color: "var(--rg-json-value)" },
    { tag: tags.invalid, color: "var(--danger)" },
  ]),
);
const example = JSON.stringify(sampleResumeJson, null, 2);

export function ResumeJsonEditor({
  value,
  onChange,
  issue,
  pending,
  active,
  disabled,
  onImport,
  onDownload,
  onClear,
  filename,
  onFilename,
}: {
  value: string;
  onChange: (value: string) => void;
  issue: ResumeJsonIssue | null;
  pending: boolean;
  active: boolean;
  disabled: boolean;
  onImport: () => void;
  onDownload: () => void;
  onClear: () => void;
  filename: string;
  onFilename: (value: string) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const editor = useRef<EditorView | null>(null);
  const current = useRef({ value, onChange, disabled });
  const [editable] = useState(() => new Compartment());
  useEffect(() => {
    current.current = { value, onChange, disabled };
  }, [value, onChange, disabled]);
  useEffect(() => {
    if (!host.current) return;
    const view = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: current.current.value,
        extensions: [
          basicSetup,
          json(),
          jsonHighlight,
          EditorState.allowMultipleSelections.of(false),
          EditorView.contentAttributes.of({
            "aria-label": "Resume JSON editor",
            "aria-describedby": "rg-json-feedback",
          }),
          editable.of(EditorState.readOnly.of(current.current.disabled)),
          EditorView.updateListener.of((update) => {
            if (
              update.docChanged &&
              !update.transactions.some((transaction) =>
                transaction.annotation(sync),
              )
            )
              current.current.onChange(update.state.doc.toString());
          }),
        ],
      }),
    });
    editor.current = view;
    return () => {
      view.destroy();
      editor.current = null;
    };
  }, [editable]);
  useEffect(() => {
    const view = editor.current;
    if (view && view.state.doc.toString() !== value)
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: value },
        annotations: [sync.of(true), Transaction.addToHistory.of(false)],
      });
  }, [value]);
  useEffect(() => {
    editor.current?.dispatch({
      effects: editable.reconfigure(EditorState.readOnly.of(disabled)),
    });
  }, [disabled, editable]);
  useEffect(() => {
    if (active) editor.current?.requestMeasure();
  }, [active]);
  useEffect(() => {
    const view = editor.current;
    if (!view) return;
    const index = Math.min(issue?.position ?? 0, view.state.doc.length);
    view.dispatch(
      setDiagnostics(
        view.state,
        issue && view.state.doc.length
          ? [
              {
                from: index,
                to: Math.min(index + 1, view.state.doc.length),
                message: issue.message,
                severity: "error",
              },
            ]
          : [],
      ),
    );
  }, [issue, value]);
  function format() {
    const view = editor.current;
    if (!view) return;
    try {
      const json = JSON.stringify(
        JSON.parse(view.state.doc.toString()),
        null,
        2,
      );
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: json },
      });
    } catch {
      view.focus();
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      toast.success("Resume JSON copied.");
    } catch {
      toast.error(
        "Clipboard access is unavailable. Select the JSON and copy it manually.",
      );
    }
  }
  return (
    <div hidden={!active} className="rg-json-panel">
      <div className="rg-editor-body">
        <div className="rg-panel-title">
          <WrapText size={18} />
          <h2>Resume JSON</h2>
        </div>
        <div className="rg-row rg-wrap">
          <Button
            flavor="secondary"
            disabled={disabled || !value.trim()}
            onClick={format}
          >
            Format JSON
          </Button>
          <Button
            flavor="secondary"
            disabled={!value}
            onClick={() => void copy()}
          >
            <Copy size={14} /> Copy JSON
          </Button>
          <Button
            flavor="secondary"
            onClick={() => {
              if (editor.current) openSearchPanel(editor.current);
            }}
          >
            <Search size={14} /> Search
          </Button>
          <Button
            flavor="secondary"
            aria-label="Undo JSON edit"
            disabled={disabled}
            onClick={() => {
              if (editor.current) undo(editor.current);
            }}
          >
            <Undo2 size={15} />
          </Button>
          <Button
            flavor="secondary"
            aria-label="Redo JSON edit"
            disabled={disabled}
            onClick={() => {
              if (editor.current) redo(editor.current);
            }}
          >
            <Redo2 size={15} />
          </Button>
        </div>
        <div className="rg-code-host" ref={host} />
        <div id="rg-json-feedback" aria-live="polite">
          {issue ? (
            <p className="form-error" role="alert">
              {issue.message}
            </p>
          ) : pending ? (
            <p className="rg-help">Validating JSON…</p>
          ) : (
            <p className="rg-help">
              {value
                ? "Changes update the resume and preview."
                : "Paste a resume or load the example below."}
            </p>
          )}
        </div>
        {!value && (
          <details className="rg-import">
            <summary>Show example JSON</summary>
            <pre className="rg-json-example">{example}</pre>
            <Button
              flavor="secondary"
              disabled={disabled}
              onClick={() => {
                const view = editor.current;
                if (view) {
                  view.dispatch({
                    changes: {
                      from: 0,
                      to: view.state.doc.length,
                      insert: example,
                    },
                  });
                  view.focus();
                }
              }}
            >
              Use example JSON
            </Button>
          </details>
        )}
        <label className="rg-field">
          JSON filename
          <input
            className="ui-input"
            value={filename}
            maxLength={80}
            onChange={(e) => onFilename(e.target.value)}
            placeholder="Candidate_Name_Resume.json"
          />
        </label>
        <div className="rg-row rg-wrap">
          <Button flavor="secondary" disabled={disabled} onClick={onImport}>
            <FileUp size={15} /> Import JSON
          </Button>
          <Button
            flavor="secondary"
            disabled={disabled || pending || !!issue || !value}
            onClick={onDownload}
          >
            <Download size={15} /> Download JSON
          </Button>
          <Button
            flavor="secondary"
            disabled={disabled || !value}
            onClick={onClear}
          >
            <Trash2 size={15} /> Clear JSON
          </Button>
        </div>
      </div>
    </div>
  );
}
