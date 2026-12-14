# Resume Generator implementation

The existing Resume Generator shares a validated document between Content, Resume JSON, preview, export, ATS analysis, and Applied bids. Formatting and template choices remain separate. The database schema is unchanged.

## Tailor and Apply

Choose an authorized profile. The job URL, company name, and description are optional. The target role, location, employment type, prompt, and model can be edited in **Target role and AI options**. Generating without a job description uses the existing profile and draft evidence for general improvement. ATS analysis reports document quality when it lacks a usable job description.

**Get Job Description** reads public pages with Schema.org JobPosting JSON-LD or microdata, plus supported Greenhouse posting pages. It fills empty fields and keeps manual edits. Server-side lookups accept HTTP(S) on its standard ports, resolve and check every address before connecting, pin the checked address for the connection, and recheck redirects. Response size, redirect count, and request duration are bounded. Sites that require sign-in, JavaScript rendering, or metadata the extractor cannot identify fall back to manual entry.

**Save as Applied** prefills the company, role, and URL. Confirm the required company and role in the dialog. The existing bid API attaches the resume snapshot, allows null job URL and description, and derives the owner and timestamp in Supabase.

Set server-side `OPENAI_API_KEY` and `RESUME_AI_MODEL` for Tailor. An optional comma-separated `RESUME_AI_MODELS` allowlist adds choices. The server rejects unconfigured model IDs and resolves profile access through the caller's existing permissions. The model ranks supplied facts and can shorten bullets using the existing text, including removing a numeric metric when requested. It keeps employers, dates, skills, and other source facts. The backend validates the output and computes ATS analysis separately. Tailor displays configuration, model access, billing, timeout, and generation errors by the Generate button. Use a model supported by the server API key’s OpenAI project.

## Resume JSON

The editor accepts the native document shape, the earlier resume import shape, and version 1 JSON with `personal_info` and named sections. It supports ongoing job dates, grouped skills, standard optional resume sections, and custom sections. Imported versions normalize into the shared document form. CodeMirror provides syntax coloring, line numbers, find, formatting, and edit history.

- Paste or change JSON to update the structured editor and preview after a short validation delay.
- Invalid JSON stays in the editor and leaves the last valid preview in place. Export, Applied, ATS, and structured edits are disabled until the document is valid.
- Importing into an existing draft asks before replacement. The file stays local. Download exports the normalized resume content under the selected filename. Template JSON has its own import and download.
- Sample is available in Normal mode. Clear asks for confirmation and empties the resume while keeping the selected profile, template, formatting, section configuration, filename, and job inputs.

For browser PDF, DOCX fallbacks, and the underlying ATS evaluation, see [implementation progress](resume-generator-progress.md).

## Verification

Lint, TypeScript checks, the production build, 70 application tests, and nine Playwright workflows passed. The browser tests covered invalid JSON recovery, import confirmation, metadata and template preservation, Tailor without a job description, and saving edited job information through the real Applied bid API. The authenticated extraction endpoint also returned the employer, title, location, and description from a live public Greenhouse posting. The browser test used a controlled Tailor response. A live AI provider request still requires a configured API key and model.

## Page and typography controls

In **Format**, use **Page & layout** to select A4, US Letter, or Legal, portrait or landscape, and the template layout, a single column, or a left or right skills and certifications sidebar. Page margins are in millimeters. Content padding, column gaps, and section and entry spacing are in pixels. **Typography & alignment** includes system font families, body size and line height, and independent header, body, and footer alignment. **Section titles & bullets** controls title font, size, weight, case, alignment and divider, and bullet markers, indent and spacing. All controls participate in the existing formatting history and template reset.

The preview and PDF use the selected paper size and column layout. DOCX applies the paper size, orientation, margins or content padding, text styles and list settings. An explicitly selected sidebar exports as an editable Word table with the chosen column width and gap. The template-default setting keeps the existing linear Word reading order. Font families use system fonts in the browser and may fall back when a font is unavailable. Existing formatting files remain compatible.

## Imported templates and appearance

The Templates tab imports selectable-text PDFs, Word .docx files, and template JSON. PDF and Word imports create an editable resume and infer supported formatting. Word imports can recover common settings such as header alignment, typeface, paper size, margins, text colors, and headings. PDF imports use text order, font family where available, and page dimensions and alignment. Graphics, complex layout, and scanned PDFs without selectable text require separate preparation. Files are read in the browser. Saved templates are available to that account in the same browser. Apply formatting retains the current draft, and Open imported resume restores a saved copy of the imported text.

Header alignment is available at the top of Format. Zoom in, Zoom out, and Fit change the live preview. Appearance settings are available on the sign-in screens and in the dashboard header. The mode and accent preference persist in the browser and apply to the platform interface. Resume colors come from the document's own format.

The live preview shows the document as numbered sheets. The name and contact header appears on the first sheet. Expanded Page view and PDF share the live pagination. The PDF button downloads the file in the browser, including the page design and a selectable text layer. DOCX downloads as an editable Word file.
