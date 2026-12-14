# Resume Generator implementation

The existing Resume Generator shares a validated document between Content, Resume JSON, preview, export, ATS analysis, and Applied bids. Formatting and template choices remain separate. The database schema is unchanged.

## Tailor and Apply

Select a profile to generate a new resume. Tailor reads the selected profile through the caller’s existing permissions and sends three fields to OpenAI. The candidate profile and full job description are sent as reference data. The exact custom prompt is sent separately as the final user message and takes priority over default writing preferences. The model is verified against the OpenAI project before generation. Each request starts fresh, independently of the Resume JSON editor and the previous draft.

Tailor starts with **Illustrative work history** enabled. It writes hypothetical projects and accomplishments even when the profile lists only employers and dates. Use the checkbox to choose standard, evidence-backed generation. The ATS panel reports an illustrative draft match based on visible text and formatting. The draft mode is saved with the resume JSON.

**Custom generation prompt** starts with editable instructions. Clear, Reset to default, Copy, and Expand are available. A blank prompt uses the documented starter prompt. The editor supports up to 16,000 characters for the prompt and 40,000 for the description, with an explicit error for longer input. The current multiline value is passed unchanged when it contains instructions.

Structured Outputs constrain the response to a resume, warnings, and a checklist of measurable instructions identified by the model. The server validates the resume schema and contact fields. Illustrative generation normalizes common date formats. Tailor restores Education and Certifications from the selected profile in both modes, including when the model omits them. Grouped skills store each skill in title and its category in subtitle. The editor, preview, PDF, and DOCX support these categories. Missing model metadata does not block a usable resume. If validation still fails, the error identifies the field or condition. Standard generation also checks employment details and source quotes for experience bullets. It checks reported bullet counts, summary length, section names and order, and optional metrics. The server can make one additional generation request after missing bullet counts, incomplete output that exhausted its budget, or a temporary provider failure. A valid first draft remains available if its correction fails. If the result is valid with remaining instruction gaps, the UI lists those gaps. Subjective writing choices and the meaning of paraphrases still require review. Page targets are measured against the rendered preview and the selected formatting.

Generated content replaces the current draft only on success. A manual draft prompts for confirmation before replacement. ATS runs separately with the generated content and current formatting. Without a job description, it reports document quality. It leaves the generated content available even if ATS analysis fails.

In **Profiles → Create or Edit → Work experience**, expand an entry to add its role description, responsibilities, achievements, technologies, and projects. The fields are optional and stored in the existing experience JSON. Existing profiles work without migration. You can also give the model explicit additional professional facts in the prompt. Generation never writes those facts back to the profile.

**Get Job Description** reads public pages with Schema.org JobPosting JSON-LD or microdata, plus supported Greenhouse postings. It fills empty fields and keeps manual edits. Server-side lookups accept HTTP(S) on its standard ports, resolve and check every address before connecting, pin the checked address for the connection, and recheck redirects. Oversized postings report a length error. Sites that require sign-in, JavaScript rendering, or unsupported metadata can be entered manually.

**Save as Applied** uses the job URL, company, role, and description from the form and the current resume snapshot. Those job metadata fields remain available in the editor throughout generation.

Set `OPENAI_API_KEY` and `RESUME_AI_MODEL` on the API server. The optional `RESUME_AI_MODELS` setting can add model choices. The backend uses the OpenAI Node SDK, disables response storage, and makes no automatic SDK retries.

## Resume JSON

The editor accepts the native document shape, the earlier resume import shape, and version 1 JSON with `personal_info` and named sections. It supports ongoing job dates, grouped skills, standard optional resume sections, and custom sections. Imported versions normalize into the shared document form. CodeMirror provides syntax coloring, line numbers, find, formatting, and edit history.

- Paste or change JSON to update the structured editor and preview after a short validation delay.
- Invalid JSON stays in the editor and leaves the last valid preview in place. Export, Applied, ATS, and structured edits are disabled until the document is valid.
- Importing into an existing draft asks before replacement. The file stays local. Download exports the normalized resume content under the selected filename. Template JSON has its own import and download.
- Sample is available in Normal mode. Clear asks for confirmation and empties the resume while keeping the selected profile, template, formatting, section configuration, filename, and job inputs.

For browser PDF, DOCX fallbacks, and the underlying ATS evaluation, see [implementation progress](resume-generator-progress.md).

## Verification

Mocked provider tests exercise exact prompt transmission, different content and section layouts, evidence validation, and provider failures. Playwright covers empty-draft generation, error and retry, regenerating after an editor change, ATS, exports, and Applied. To evaluate the configured model using a synthetic candidate, run `RUN_LIVE_RESUME_TEST=1 node --env-file=backend/.env node_modules/vitest/vitest.mjs run backend/tests/resume-generation.test.ts -t "configured live model"`.

## Page and typography controls

In **Format**, use **Page & layout** to select A4, US Letter, or Legal, portrait or landscape, and the template layout, a single column, or a left or right skills and certifications sidebar. Page margins are in millimeters. Content padding, column gaps, and section and entry spacing are in pixels. **Typography & alignment** includes system font families, body size and line height, and independent header, body, and footer alignment. **Section titles & bullets** controls title font, size, weight, case, alignment and divider, and bullet markers, indent and spacing. All controls participate in the existing formatting history and template reset.

The preview and PDF use the selected paper size and column layout. DOCX applies the paper size, orientation, margins or content padding, text styles and list settings. An explicitly selected sidebar exports as an editable Word table with the chosen column width and gap. The template-default setting keeps the existing linear Word reading order. Font families use system fonts in the browser and may fall back when a font is unavailable. Existing formatting files remain compatible.

## Imported templates and appearance

The Templates tab imports selectable-text PDFs, Word .docx files, and template JSON. PDF and Word imports create an editable resume and infer supported formatting. Word imports can recover common settings such as header alignment, typeface, paper size, margins, text colors, and headings. PDF imports use text order, font family where available, and page dimensions and alignment. Graphics, complex layout, and scanned PDFs without selectable text require separate preparation. Files are read in the browser. Saved templates are available to that account in the same browser. Apply formatting retains the current draft, and Open imported resume restores a saved copy of the imported text.

Header alignment is available at the top of Format. Zoom in, Zoom out, and Fit change the live preview. Appearance settings are available on the sign-in screens and in the dashboard header. The mode and accent preference persist in the browser and apply to the platform interface. Resume colors come from the document's own format.

The live preview shows the document as numbered sheets. The name and contact header appears on the first sheet. Expanded Page view and PDF share the live pagination. The PDF button downloads the file in the browser, including the page design and a selectable text layer. DOCX downloads as an editable Word file.
