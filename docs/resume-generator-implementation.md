# Resume Generator implementation

The existing Resume Generator shares a validated document between Content, Resume JSON, preview, export, ATS analysis, and Applied bids. Formatting and template choices remain separate. The database schema is unchanged.

## Tailor and Apply

Choose an authorized profile. The job URL, company name, and description are optional. The target role, location, employment type, prompt, and model can be edited in **Target role and AI options**. Generating without a job description uses the existing profile and draft evidence for general improvement. ATS analysis reports document quality when it lacks a usable job description.

**Get Job Description** reads public pages with Schema.org JobPosting JSON-LD or microdata, plus supported Greenhouse posting pages. It fills empty fields and keeps manual edits. Server-side lookups accept HTTP(S) on its standard ports, resolve and check every address before connecting, pin the checked address for the connection, and recheck redirects. Response size, redirect count, and request duration are bounded. Sites that require sign-in, JavaScript rendering, or metadata the extractor cannot identify fall back to manual entry.

**Save as Applied** prefills the company, role, and URL. Confirm the required company and role in the dialog. The existing bid API attaches the resume snapshot, allows null job URL and description, and derives the owner and timestamp in Supabase.

Set server-side `OPENAI_API_KEY` and `RESUME_AI_MODEL` for Tailor. An optional comma-separated `RESUME_AI_MODELS` allowlist adds choices. The server rejects unconfigured model IDs and resolves profile access through the caller's existing permissions. The model ranks supplied facts. The backend validates the result and computes ATS analysis separately.

## Resume JSON

The editor accepts the native document shape, the earlier resume import shape, and version 1 JSON with `personal_info` and named sections. It supports ongoing job dates, grouped skills, standard optional resume sections, and custom sections. Imported versions normalize into the shared document form. CodeMirror provides syntax coloring, line numbers, find, formatting, and edit history.

- Paste or change JSON to update the structured editor and preview after a short validation delay.
- Invalid JSON stays in the editor and leaves the last valid preview in place. Export, Applied, ATS, and structured edits are disabled until the document is valid.
- Importing into an existing draft asks before replacement. The file stays local. Download exports the normalized resume content under the selected filename. Template JSON has its own import and download.
- Sample is available in Normal mode. Clear asks for confirmation and empties the resume while keeping the selected profile, template, formatting, section configuration, filename, and job inputs.

For browser PDF, DOCX fallbacks, and the underlying ATS evaluation, see [implementation progress](resume-generator-progress.md).

## Verification

Lint, TypeScript checks, the production build, 70 application tests, and nine Playwright workflows passed. The browser tests covered invalid JSON recovery, import confirmation, metadata and template preservation, Tailor without a job description, and saving edited job information through the real Applied bid API. The authenticated extraction endpoint also returned the employer, title, location, and description from a live public Greenhouse posting. The browser test used a controlled Tailor response. A live AI provider request still requires a configured API key and model.
