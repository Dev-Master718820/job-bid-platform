import type { AtsResult } from "@job-bid/shared";
import { ArrowUpRight, CheckCircle2, ClipboardCheck } from "lucide-react";
import { Button } from "@/components/ui/primitives";

const names: Record<keyof AtsResult["categories"], string> = {
  keyword_match: "Keyword match",
  skills_match: "Skills match",
  experience_relevance: "Experience relevance",
  requirement_coverage: "Required qualifications",
  structure: "Resume structure",
  formatting: "Formatting and readability",
};

export function AtsPanel({
  analysis,
  previous,
  outdated,
  busy,
  disabled,
  recalculate,
  navigate,
}: {
  analysis: AtsResult | null;
  previous: number | null;
  outdated: boolean;
  busy: boolean;
  disabled?: boolean;
  recalculate: () => void;
  navigate: (section: string) => void;
}) {
  const overall = analysis?.overall_score;
  const tone =
    overall == null
      ? "blue"
      : overall >= 90
        ? "green"
        : overall >= 80
          ? "blue"
          : overall >= 60
            ? "orange"
            : "red";
  return (
    <div className="rg-ats rg-editor-body">
      <div className="rg-panel-title">
        <ClipboardCheck size={19} />
        <h2>{analysis?.quality_only ? "Resume quality" : "ATS analysis"}</h2>
      </div>
      {analysis ? (
        <>
          <div className={`rg-score-hero rg-score-${tone}`}>
            <div
              className="rg-score-ring"
              aria-label={
                overall == null ? "Score unavailable" : `${overall} percent`
              }
            >
              <svg viewBox="0 0 112 112" aria-hidden="true">
                <circle cx="56" cy="56" r="47" />
                <circle
                  cx="56"
                  cy="56"
                  r="47"
                  pathLength="100"
                  strokeDasharray={`${overall ?? 0} 100`}
                />
              </svg>
              <strong>{overall == null ? "—" : `${overall}%`}</strong>
            </div>
            <div>
              <small>
                {analysis.quality_only
                  ? "Document quality"
                  : analysis.draft_mode === "illustrative"
                    ? "Illustrative draft match"
                    : "Estimated compatibility"}
              </small>
              <h3>{analysis.classification}</h3>
              {analysis.scoring_method && (
                <small>
                  {analysis.scoring_method === "openai"
                    ? "OpenAI assessment"
                    : "Standard checks"}
                </small>
              )}
              {previous !== null && overall != null && (
                <span className="rg-score-delta">
                  Previous {previous}% · {overall - previous > 0 ? "+" : ""}
                  {overall - previous} pts
                </span>
              )}
              {outdated && (
                <p className="rg-warning">
                  The resume or its settings changed. Recalculate to update the
                  score.
                </p>
              )}
            </div>
          </div>
          <Button
            flavor="secondary"
            disabled={busy || disabled}
            onClick={recalculate}
          >
            {busy ? "Analyzing…" : "Recalculate ATS score"}
          </Button>
          {Object.entries(analysis.categories).map(([key, category]) => (
            <details key={key} className="rg-ats-detail">
              <summary>
                <span>
                  {names[key as keyof AtsResult["categories"]]}{" "}
                  <small>{category.weight}% weight</small>
                </span>
                <strong>
                  {category.score == null
                    ? "Unavailable"
                    : `${category.score}/100`}
                </strong>
              </summary>
              {category.score !== null && (
                <progress
                  value={category.score}
                  max="100"
                  aria-label={names[key as keyof AtsResult["categories"]]}
                />
              )}
              <p>{category.explanation}</p>
              <p>{category.suggestion}</p>
            </details>
          ))}
          {!analysis.quality_only && (
            <fieldset className="rg-group">
              <legend>Job requirements and skills</legend>
              {(["matched", "partial", "missing"] as const).map((state) => (
                <details
                  key={state}
                  open={state === "matched"}
                  className={`rg-keywords rg-keywords-${state}`}
                >
                  <summary>
                    {state === "matched"
                      ? "Matched"
                      : state === "partial"
                        ? "Partially matched"
                        : "Missing"}{" "}
                    ({analysis.keywords[state].length})
                  </summary>
                  {analysis.keywords[state].length === 0 ? (
                    <p>No requirements in this group.</p>
                  ) : (
                    <ul>
                      {analysis.keywords[state].map((item) => (
                        <li key={item.term}>
                          <span className="rg-keyword">{item.term}</span>{" "}
                          <small>
                            {item.type}
                            {item.priority !== "unspecified"
                              ? ` · ${item.priority}`
                              : ""}
                          </small>
                          <p>{item.reason}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </details>
              ))}
            </fieldset>
          )}
          <fieldset className="rg-group">
            <legend>Recommended improvements</legend>
            {analysis.recommendations.length ? (
              analysis.recommendations.map((item, index) => (
                <div className="rg-recommendation" key={index}>
                  <CheckCircle2 size={16} />
                  <span>{item.text}</span>
                  <Button
                    flavor="secondary"
                    aria-label={`Go to ${item.section}`}
                    onClick={() => navigate(item.section)}
                  >
                    <ArrowUpRight size={15} />
                  </Button>
                </div>
              ))
            ) : (
              <p>No changes suggested by the available checks.</p>
            )}
          </fieldset>
          {analysis.warnings.map((warning) => (
            <p key={warning} className="rg-help">
              {warning}
            </p>
          ))}
        </>
      ) : (
        <>
          <p className="rg-help">
            Review structure and readability, or add a detailed job description
            for a job-specific estimate.
          </p>
          <Button disabled={busy || disabled} onClick={recalculate}>
            {busy ? "Analyzing…" : "Analyze resume"}
          </Button>
        </>
      )}
    </div>
  );
}
