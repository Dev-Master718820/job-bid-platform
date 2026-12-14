# Resume Generator implementation progress

See the [current implementation guide](resume-generator-implementation.md) for job URL extraction, Tailor options, and the Resume JSON editor.

The profile-backed editor replaces the Resume Generator placeholder. Existing profile queries and bid writes keep their original access rules. No database migration is required.

| Area                | Implementation                                                                                                                                                                                                                                                                                                                                                    |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Resume authoring    | Normal mode builds a draft from a visible profile. Users edit contact details, summary, sections, and entries. The generator imports its own JSON, supports the documented legacy name/experience/education/skills shape, and can open a visible bid's supported resume.                                                                                          |
| Templates           | Twelve layout designs use one React document renderer. The gallery shows document thumbnails, categories, and ATS compatibility. The workspace has an A4 paged preview.                                                                                                                                                                                           |
| Formatting          | Version 2 stores formatting alongside resume content. The editor supports named regions, per-section backgrounds, solid and transparent paint, linear and radial gradients, up to eight stops, colors and opacity, Undo and Redo, borders, font families, and browser-local reusable palettes and gradients. Template JSON supports older version 1 HEX settings. |
| ATS analysis        | The deterministic backend checks explicit terms, profile evidence, experience alignment, structure, and template metadata. The dashboard shows a weighted estimate, requirement groups, recommended changes, and the previous score. Edits mark analysis as out of date.                                                                                          |
| AI Tailor           | With server credentials configured, the provider ranks entries inside each section using the job description. The server validates the ordering and preserves the original facts. It returns the tailored document and the backend's independent ATS analysis.                                                                                                    |
| Applied integration | Admins and managers can save a new Applied bid, using the dynamically loaded Applied status, through the existing atomic resume and bid creation route. Bidder access remains read-only for bids.                                                                                                                                                                 |

## Export and scoring boundaries

PDF uses the browser print dialog and the rendered A4 document. Keep **Background graphics** enabled if your print dialog provides that setting. The preview uses the same pagination function and templates as PDF. Headers and optional footers are repeated across pages. Explicit section or entry boundaries keep grouped text together when space permits.

DOCX uses editable Word paragraphs, headings, hyperlinks, bullets, page borders and optional repeating footers. Visual sidebars export in a linear reading order. Colors and shading use a solid fallback for gradients. Decorative shapes, clipped gradient text, opacity, precise browser page breaks, and rounded corners depend on the output viewer and can differ in Word.

The estimator uses normalized text and explicit keyword patterns. It does not run a proprietary ATS, inspect every export with an ATS parser, or verify off-platform qualifications. Missing evidence is displayed explicitly. Without a usable job description and a selected profile, it reports document quality. Tailoring reorders existing entries within each section. If the summary is empty, the backend can fill it with profile-backed facts already present in the draft. Existing summaries and experience claims remain editable.

Drafts can be downloaded as JSON or saved with an Applied bid. Palettes are browser-local to the signed-in account. Tailoring requires server-side OpenAI credentials and has an in-memory rate limit per API process. Local automated tests cover the provider request and response contract. A live provider test requires configured credentials.

## Verification

- Lint, workspace type checks, and the production build passed.
- All 61 application tests passed with the disposable Supabase stack, including the ATS, format migration, legacy import, and AI response validation tests.
- All seven Playwright workflows passed against the production build. The new workflows exercised profile drafts, template preview, gradient editing and Undo, ATS recalculation, DOCX download, Applied bid creation, and A4 multipage PDF pagination.
- Text extraction from a Chromium-generated PDF recovered the candidate name, company, and skill text. No live AI provider call or production deployment was performed.
