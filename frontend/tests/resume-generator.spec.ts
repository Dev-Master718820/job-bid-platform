import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import { strFromU8, unzipSync } from "fflate";

const fixturePath = process.env.JOB_BID_TEST_FIXTURES;
const fixtures = fixturePath
  ? (JSON.parse(readFileSync(fixturePath, "utf8")) as {
      manager: { email: string; password: string };
    })
  : null;
test.skip(!fixtures, "Use fixtures from the disposable local Supabase stack.");

async function downloadPdf(page: Page) {
  await page.evaluate(() => {
    window.print = () => {
      document.body.dataset.printCalled = "true";
    };
  });
  const ready = page.waitForEvent("download", { timeout: 20_000 });
  await page.getByRole("button", { name: "PDF", exact: true }).click();
  const file = await ready;
  expect(file.suggestedFilename()).toMatch(/\.pdf$/);
  await expect(page.locator("body")).not.toHaveAttribute(
    "data-print-called",
    "true",
  );
  const bytes = readFileSync((await file.path())!);
  expect(bytes.subarray(0, 4).toString()).toBe("%PDF");
  return { file, bytes, pdf: await PDFDocument.load(bytes) };
}

test("edits a real profile resume, analyzes ATS, exports and creates an Applied bid", async ({
  page,
}) => {
  await page.goto("/signin");
  await page.getByLabel("Email address").fill(fixtures!.manager.email);
  await page
    .getByLabel("Password", { exact: true })
    .fill(fixtures!.manager.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto("/resume-generator");
  await expect(
    page.getByRole("heading", { name: "Resume Generator" }),
  ).toBeVisible();
  await page
    .getByRole("combobox", { name: "Profile", exact: true })
    .selectOption({ label: "Fixture Profile" });
  await page
    .getByRole("button", { name: "Generate resume", exact: true })
    .click();
  const preview = page.getByRole("region", { name: "Resume preview" });
  await expect(
    preview.getByRole("heading", { name: "Fixture Profile" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Templates", exact: true }).click();
  await expect(page.locator(".rg-template-card")).toHaveCount(12);
  await page
    .getByRole("button", { name: "Preview Ocean Professional" })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Select template" })
    .click();
  await expect(preview.getByText("Ocean Professional")).toBeVisible();
  await page.getByRole("button", { name: "Format", exact: true }).click();
  await page.getByRole("button", { name: "Radial", exact: true }).click();
  await page.getByRole("button", { name: "Add stop", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Select color stop 3" }),
  ).toBeVisible();
  await expect(preview.locator(".rg-doc-header")).toHaveCSS(
    "background-image",
    /radial-gradient/,
  );
  await page.getByRole("button", { name: "Undo formatting" }).click();
  await expect(
    page.getByRole("button", { name: "Select color stop 3" }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Tailor to a job" }).click();
  await page
    .getByLabel("Job description", { exact: true })
    .fill(
      "Required: PostgreSQL and Kubernetes. Join our backend development team and help build services.",
    );
  await page
    .getByRole("button", { name: "Analyze resume", exact: true })
    .click();
  await expect(
    page.getByText("Estimated compatibility", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Content", exact: true }).click();
  await page
    .getByRole("textbox", { name: "Headline", exact: true })
    .fill("Software Developer");
  await page.getByRole("button", { name: "ATS analysis", exact: true }).click();
  await expect(page.getByText(/settings changed/)).toBeVisible();
  await page.getByRole("button", { name: "Recalculate ATS score" }).click();
  await expect(page.getByText(/Previous \d+%/)).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "DOCX", exact: true }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/\.docx$/);
  expect(
    readFileSync((await file.path())!)
      .subarray(0, 2)
      .toString(),
  ).toBe("PK");
  await page.getByRole("button", { name: "Page view" }).click();
  await expect(
    page
      .getByRole("dialog", { name: "Page preview" })
      .getByRole("heading", { name: "Fixture Profile" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  const { pdf } = await downloadPdf(page);
  expect(pdf.getPageCount()).toBe(1);

  await page.getByRole("button", { name: "Save as Applied" }).click();
  const dialog = page.getByRole("dialog", { name: "Save as Applied" });
  const company = `Resume Test ${randomUUID().slice(0, 8)}`;
  await dialog.getByLabel("Company").fill(company);
  await dialog.getByLabel("Role").fill("Software Developer");
  await dialog.getByRole("button", { name: "Save Applied bid" }).click();
  await expect(
    page.getByText("Resume saved with its Applied bid."),
  ).toBeVisible();
  await page.getByRole("link", { name: "Open Job Tracker" }).click();
  const row = page
    .getByRole("row")
    .filter({ has: page.getByRole("cell", { name: company, exact: true }) });
  await expect(
    row.getByRole("combobox", { name: `Status for ${company} bid` }),
  ).toHaveValue(/\d+/);
  await expect(row.locator("option:checked")).toHaveText("Applied");
  await row.getByRole("button", { name: `Delete ${company} bid` }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Delete", exact: true })
    .click();
  await expect(row).toHaveCount(0);
});

test("imports a long resume and preserves text across A4 PDF pages", async ({
  page,
}, testInfo) => {
  await page.goto("/signin");
  await page.getByLabel("Email address").fill(fixtures!.manager.email);
  await page
    .getByLabel("Password", { exact: true })
    .fill(fixtures!.manager.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto("/resume-generator");
  await page.getByText("Import and download JSON", { exact: true }).click();
  await page
    .locator('input[type="file"]')
    .first()
    .setInputFiles({
      name: "long-resume.json",
      mimeType: "application/json",
      buffer: Buffer.from(
        JSON.stringify({
          name: "Avery Long",
          skills: ["PostgreSQL"],
          experience: Array.from({ length: 30 }, (_, i) => ({
            company: `Test Company ${i + 1}`,
            role: `Role ${i + 1}`,
            start_date: "2020-01",
            end_date: "2024-01",
            highlights: [
              "Built data dashboards focused on readability.",
              "Documented the results for product and engineering teams.",
            ],
          })),
        }),
      ),
    });
  const preview = page.getByRole("region", { name: "Resume preview" });
  await expect(
    preview.getByRole("heading", { name: "Role 30", exact: true }),
  ).toBeVisible();
  const count = await preview.locator(".rg-doc-page").count();
  expect(count).toBeGreaterThan(1);
  await expect(
    preview.getByText(`Page 1 of ${count}`, { exact: true }),
  ).toBeVisible();
  await expect(
    preview.getByText(`Page ${count} of ${count}`, { exact: true }),
  ).toBeVisible();
  await expect(
    preview.getByRole("heading", { name: "Avery Long", exact: true }),
  ).toHaveCount(1);
  await page.getByRole("button", { name: "Page view" }).click();
  const dialog = page.getByRole("dialog", { name: "Page preview" });
  await expect(dialog.locator(".rg-doc-page")).toHaveCount(count);
  await expect(
    dialog.getByRole("heading", { name: "Avery Long", exact: true }),
  ).toHaveCount(1);
  await page.keyboard.press("Escape");

  const { file, bytes, pdf } = await downloadPdf(page);
  await file.saveAs(testInfo.outputPath("numbered-pages.pdf"));
  expect(pdf.getPageCount()).toBe(count);
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const loading = getDocument({
    data: new Uint8Array(bytes),
    useSystemFonts: false,
  });
  try {
    const reader = await loading.promise;
    const getText = async (number: number) =>
      (await (await reader.getPage(number)).getTextContent()).items
        .flatMap((item) => ("str" in item ? [item.str] : []))
        .join(" ");
    expect(await getText(1)).toContain("Avery Long");
    const subsequent = (
      await Promise.all(
        Array.from({ length: count - 1 }, (_, index) => getText(index + 2)),
      )
    ).join(" ");
    expect(subsequent).not.toContain("Avery Long");
    expect(subsequent).toContain("Role 30");
  } finally {
    await loading.destroy();
  }
});

async function openResumeGenerator(page: import("@playwright/test").Page) {
  await page.goto("/signin");
  await page.getByLabel("Email address").fill(fixtures!.manager.email);
  await page
    .getByLabel("Password", { exact: true })
    .fill(fixtures!.manager.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto("/resume-generator");
}
async function selectProfile(page: import("@playwright/test").Page) {
  await page
    .getByRole("combobox", { name: "Profile", exact: true })
    .selectOption({ label: "Fixture Profile" });
}

test("synchronizes versioned Resume JSON, protects the last valid draft and keeps its template and filename", async ({
  page,
}) => {
  await openResumeGenerator(page);
  await selectProfile(page);
  await page.getByRole("button", { name: "Templates", exact: true }).click();
  await page
    .getByRole("button", { name: "Select Template Ocean Professional" })
    .click();
  await page.getByRole("button", { name: "Sample", exact: true }).click();
  const preview = page.getByRole("region", { name: "Resume preview" });
  await expect(
    preview.getByRole("heading", { name: "John Smith" }),
  ).toBeVisible();
  await expect(preview.getByText("Ocean Professional")).toBeVisible();
  const editor = page.getByRole("textbox", { name: "Resume JSON editor" });
  await expect(editor).toContainText("John Smith");
  await editor.fill('{"schema_version":');
  await expect(
    page.getByRole("alert").filter({ hasText: "JSON syntax error" }),
  ).toBeVisible();
  await expect(
    preview.getByRole("heading", { name: "John Smith" }),
  ).toBeVisible();
  for (const button of [
    "PDF",
    "DOCX",
    "Save as Applied",
    "Analyze resume",
    "Download JSON",
  ])
    await expect(
      page.getByRole("button", { name: button, exact: true }),
    ).toBeDisabled();
  await editor.fill(
    JSON.stringify({
      schema_version: 1,
      personal_info: {
        name: "Imported Applicant",
        headline: "Software Engineer",
        email: "import@example.com",
      },
      skills: [{ category: "Development", items: ["TypeScript"] }],
      custom_sections: [
        {
          title: "Interests",
          visible: false,
          items: [{ title: "Bike commuting" }],
        },
      ],
      field_notes: { context: "keep this data" },
    }),
  );
  await expect(
    preview.getByRole("heading", { name: "Imported Applicant" }),
  ).toBeVisible();
  await expect(preview.getByText("Bike commuting")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "PDF", exact: true }),
  ).toBeEnabled();

  await page.getByRole("button", { name: "Content", exact: true }).click();
  await expect(page.getByLabel("Full name", { exact: true })).toHaveValue(
    "Imported Applicant",
  );
  await page.getByLabel("Full name", { exact: true }).fill("Edited Applicant");
  await page.getByRole("button", { name: "Resume JSON", exact: true }).click();
  await expect(editor).toContainText("Edited Applicant");
  await expect(editor).toContainText("keep this data");
  await expect(editor).toContainText("Bike commuting");

  const rejected = page.waitForEvent("dialog");
  page.once("dialog", (dialog) => void dialog.dismiss());
  const file = page.locator('input[type="file"]').first();
  await file.setInputFiles({
    name: "Rejected.json",
    mimeType: "application/json",
    buffer: Buffer.from('{"name":"Rejected Import"}'),
  });
  await rejected;
  await expect(
    page.getByRole("button", { name: "Import JSON", exact: true }),
  ).toBeEnabled();
  await expect(
    preview.getByRole("heading", { name: "Edited Applicant" }),
  ).toBeVisible();
  page.once("dialog", (dialog) => void dialog.accept());
  await file.setInputFiles({
    name: "Candidate File.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      '{"name":"Candidate File","summary":"Imported from disk."}',
    ),
  });
  await expect(
    preview.getByRole("heading", { name: "Candidate File" }),
  ).toBeVisible();
  const started = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Download JSON", exact: true })
    .click();
  const download = await started;
  expect(download.suggestedFilename()).toBe("Candidate File.json");
  const content = JSON.parse(readFileSync((await download.path())!, "utf8"));
  expect(content).toMatchObject({
    name: "Candidate File",
    summary: "Imported from disk.",
  });
  expect(content).not.toHaveProperty("formatting");

  page.once("dialog", (dialog) => void dialog.accept());
  await page.getByRole("button", { name: "Clear JSON", exact: true }).click();
  await expect(preview.getByText("Your resume will appear here")).toBeVisible();
  await expect(preview.getByText("Ocean Professional")).toBeVisible();
  await expect(
    page
      .getByRole("combobox", { name: "Profile", exact: true })
      .locator("option:checked"),
  ).toHaveText("Fixture Profile");
  await expect(page.getByLabel("JSON filename")).toHaveValue(
    "Candidate File.json",
  );
});

test("keeps Tailor job details editable and carries them into the Applied bid", async ({
  page,
}) => {
  await page.route("**/api/v1/resume-generator/models", async (route) => {
    await route.fulfill({
      json: {
        success: true,
        data: { models: ["gpt-6-luna"], default_model: "gpt-6-luna" },
      },
    });
  });
  await openResumeGenerator(page);
  await selectProfile(page);
  await page
    .getByRole("button", { name: "Tailor to a job", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Sample", exact: true }),
  ).toHaveCount(0);
  const preview = page.getByRole("region", { name: "Resume preview" });
  await expect(preview.getByText("Your resume will appear here")).toBeVisible();
  const company = "Extracted Company " + randomUUID().slice(0, 8);
  const manualCompany = company + " edited";
  const jobUrl = "https://jobs.example.com/position";
  await page.route("**/api/v1/resume-generator/extract-job", async (route) => {
    if (route.request().postDataJSON().url !== jobUrl) {
      await route.fulfill({
        status: 422,
        json: {
          success: false,
          error: { code: "JOB_EXTRACTION_FAILED", message: "Lookup failed" },
        },
      });
      return;
    }
    await route.fulfill({
      json: {
        success: true,
        data: {
          company,
          role: "Senior Engineer",
          job_description:
            "Build reliable services and improve our application workflows.",
          location: "Denver",
          employment_type: "FULL_TIME",
        },
      },
    });
  });
  await page.getByLabel("Job URL", { exact: true }).fill(jobUrl);
  await page
    .getByRole("button", { name: "Get Job Description", exact: true })
    .click();
  await expect(page.getByLabel("Company name", { exact: true })).toHaveValue(
    company,
  );
  const description = page.getByRole("textbox", {
    name: "Job description",
    exact: true,
  });
  await expect(description).toHaveValue(
    "Build reliable services and improve our application workflows.",
  );
  await page.getByText("Target role and AI options", { exact: true }).click();
  await expect(page.getByLabel("Target job role")).toHaveValue(
    "Senior Engineer",
  );
  await expect(page.getByLabel("Job location")).toHaveValue("Denver");
  await page.getByLabel("Company name", { exact: true }).fill(manualCompany);
  await description.fill("Manually updated description");
  await page
    .getByLabel("Job URL", { exact: true })
    .fill("https://jobs.example.com/unavailable");
  await page
    .getByRole("button", { name: "Get Job Description", exact: true })
    .click();
  await expect(page.getByText("Lookup failed")).toBeVisible();
  await expect(page.getByLabel("Company name", { exact: true })).toHaveValue(
    manualCompany,
  );
  await expect(description).toHaveValue("Manually updated description");

  await description.clear();
  await page.getByLabel("Job URL", { exact: true }).clear();
  const prompt =
    "Write two concise sentences.\n" +
    "Prioritize existing engineering skills where supported.\n".repeat(66);
  await page.getByRole("button", { name: "Clear prompt" }).click();
  await expect(page.getByLabel("Custom generation prompt")).toHaveValue("");
  await page.getByRole("button", { name: "Reset to default prompt" }).click();
  await expect(page.getByLabel("Custom generation prompt")).toHaveValue(
    /complete, professional resume/,
  );
  await page.getByRole("button", { name: "Expand prompt editor" }).click();
  const editorDialog = page.getByRole("dialog", { name: "Generation prompt" });
  await editorDialog.getByLabel("Custom generation prompt").fill(prompt);
  await editorDialog.getByRole("button", { name: "Close dialog" }).click();
  const source = page.getByRole("region", { name: "Resume source" });
  const generate = source.getByRole("button", {
    name: "Generate tailored resume",
  });
  let generationAttempts = 0;
  const generated = {
    name: "Fixture Profile",
    headline: "Backend systems engineer",
    email: "",
    phone: "",
    location: "",
    link: "",
    summary: "Tailored from existing experience.",
    sections: [
      {
        kind: "experience",
        title: "Professional Experience",
        items: [
          {
            title: "Backend Engineer",
            subtitle: "Pine Systems",
            location: "",
            from: "2020-01",
            to: "",
            highlights: ["Built reliable integration services."],
          },
        ],
      },
      {
        kind: "skills",
        title: "Technical Skills",
        items: [
          {
            title: "PostgreSQL",
            subtitle: "Databases",
            location: "",
            from: "",
            to: "",
            highlights: [],
          },
        ],
      },
    ],
  };
  const nextPrompt = "Use a concise headline and keep technical skills.";
  await page.route("**/api/v1/resume-generator/generate", async (route) => {
    const body = route.request().postDataJSON();
    expect(body).toEqual({
      profile_id: expect.any(String),
      job_description: "",
      draft_mode: "illustrative",
      custom_prompt: generationAttempts < 2 ? prompt : nextPrompt,
    });
    if ([1, 3].includes(++generationAttempts)) {
      await route.fulfill({
        status: 503,
        json: {
          success: false,
          error: {
            code: "TAILOR_QUOTA",
            message: "The AI project has reached its API quota.",
          },
        },
      });
      return;
    }
    await route.fulfill({
      json: {
        success: true,
        data: {
          resume: {
            ...generated,
            draft_mode: "illustrative",
            headline:
              generationAttempts > 2
                ? "Platform integrations engineer"
                : generated.headline,
          },
          generation: {
            model: "gpt-6-luna",
            corrected: false,
            requested_pages: 1,
          },
          warnings: [],
        },
      },
    });
  });
  await generate.click();
  await expect(source.getByRole("alert")).toHaveText(
    "The AI project has reached its API quota.",
  );
  await expect(preview.getByText("Your resume will appear here")).toBeVisible();
  await expect(page.getByLabel("Custom generation prompt")).toHaveValue(prompt);

  const analyzed = page.waitForResponse(
    (response) => response.url().endsWith("/analyze-ats") && response.ok(),
  );
  await generate.click();
  const analysisResponse = await analyzed;
  expect(analysisResponse.request().postDataJSON().resume).toMatchObject({
    headline: generated.headline,
  });
  expect((await analysisResponse.json()).data.quality_only).toBe(true);
  await expect(preview.getByText(generated.summary)).toBeVisible();
  await expect(
    preview.getByText("Databases: PostgreSQL", { exact: true }),
  ).toBeVisible();
  await expect(preview.getByText(generated.headline)).toBeVisible();
  await expect(
    source.getByText("The preview fits within the requested one-page limit."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Resume JSON", exact: true }).click();
  const editor = page.getByRole("textbox", { name: "Resume JSON editor" });
  await expect(editor).toContainText(generated.summary);
  await editor.fill(
    JSON.stringify({ ...generated, headline: "A manually edited headline" }),
  );
  await expect(preview.getByText("A manually edited headline")).toBeVisible();
  await page.getByLabel("Custom generation prompt").fill(nextPrompt);
  page.once("dialog", (dialog) => void dialog.accept());
  await generate.click();
  await expect(source.getByRole("alert")).toHaveText(
    "The AI project has reached its API quota.",
  );
  await expect(preview.getByText("A manually edited headline")).toBeVisible();
  page.once("dialog", (dialog) => void dialog.accept());
  await generate.click();
  await expect(
    preview.getByText("Platform integrations engineer"),
  ).toBeVisible();
  await expect(editor).not.toBeVisible();
  await page.getByRole("button", { name: "Content", exact: true }).click();
  await expect(
    page.getByRole("textbox", { name: "Headline", exact: true }),
  ).toHaveValue("Platform integrations engineer");
  await expect(page.getByLabel("Custom generation prompt")).toHaveValue(
    nextPrompt,
  );

  const docxDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "DOCX", exact: true }).click();
  const docxBytes = readFileSync((await (await docxDownload).path())!);
  const wordDocument = strFromU8(unzipSync(docxBytes)["word/document.xml"]);
  expect(wordDocument).toContain("Platform integrations engineer");
  expect(wordDocument).toContain("Databases:");
  const { bytes } = await downloadPdf(page);
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const loading = getDocument({
    data: new Uint8Array(bytes),
    useSystemFonts: false,
  });
  try {
    const document = await loading.promise;
    const content = await (await document.getPage(1)).getTextContent();
    expect(
      content.items
        .flatMap((item) => ("str" in item ? [item.str] : []))
        .join(" "),
    ).toContain("Platform integrations engineer");
    expect(
      content.items
        .flatMap((item) => ("str" in item ? [item.str] : []))
        .join(" "),
    ).toMatch(/Databases\s*:\s*PostgreSQL/);
  } finally {
    await loading.destroy();
  }

  await page.getByLabel("Job URL", { exact: true }).fill(jobUrl);
  await description.fill("Final description for the application.");
  await page.route("**/api/v1/bids/company-history?*", async (route) => {
    expect(new URL(route.request().url()).searchParams.get("company")).toBe(
      manualCompany,
    );
    await route.fulfill({
      json: {
        success: true,
        data: [
          {
            id: randomUUID(),
            role: "Prior Engineer",
            status_type: "applied",
            datetime: "2026-12-01T12:00:00Z",
            job_url: null,
          },
        ],
        pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
      },
    });
  });
  let saveRequests = 0;
  page.on("request", (request) => {
    if (request.url().endsWith("/api/v1/bids") && request.method() === "POST")
      saveRequests++;
  });
  await page
    .getByRole("button", { name: "Save as Applied", exact: false })
    .click();
  const dialog = page.getByRole("dialog", { name: "Save as Applied" });
  await expect(dialog.getByLabel("Company")).toHaveValue(manualCompany);
  await expect(dialog.getByLabel("Role")).toHaveValue("Senior Engineer");
  await expect(dialog.getByLabel("Job URL (optional)")).toHaveValue(jobUrl);
  await expect(dialog.getByLabel("Job description (optional)")).toHaveValue(
    "Final description for the application.",
  );
  await expect(
    dialog.getByText("Prior Engineer", { exact: true }),
  ).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Save another bid" }),
  ).toBeDisabled();
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(saveRequests).toBe(0);
  await page
    .getByRole("button", { name: "Save as Applied", exact: false })
    .click();
  await dialog
    .getByRole("checkbox", {
      name: "I still want to bid for this company with this profile.",
    })
    .check();
  const saved = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/v1/bids") &&
      response.request().method() === "POST",
  );
  await dialog.getByRole("button", { name: "Save another bid" }).click();
  const response = await saved;
  expect(response.status()).toBe(201);
  expect(response.request().postDataJSON().allow_duplicate).toBe(true);
  expect((await response.json()).data).toMatchObject({
    company: manualCompany,
    role: "Senior Engineer",
    job_id: null,
    job_url: jobUrl,
    job_description: "Final description for the application.",
  });
  await page.getByRole("link", { name: "Open Job Tracker" }).click();
  const row = page.getByRole("row").filter({
    has: page.getByRole("cell", { name: manualCompany, exact: true }),
  });
  await row.getByRole("button", { name: "View JSON" }).click();
  const savedResume = page.getByRole("dialog", { name: "Resume JSON" });
  await expect(
    savedResume.getByText(/Platform integrations engineer/),
  ).toBeVisible();
  await savedResume.getByRole("button", { name: "Close dialog" }).click();
  await row.getByRole("button", { name: "View description" }).click();
  const savedDescription = page.getByRole("dialog", {
    name: `Senior Engineer at ${manualCompany}`,
  });
  await expect(
    savedDescription.getByText("Final description for the application."),
  ).toBeVisible();
  await savedDescription.getByRole("button", { name: "Close dialog" }).click();
  await page.goto("/resume-generator");
  await page
    .getByRole("button", { name: "Tailor to a job", exact: true })
    .click();
  await expect(page.getByLabel("Custom generation prompt")).toHaveValue(
    nextPrompt,
  );
  await page.goBack();
  await row
    .getByRole("button", { name: "Delete " + manualCompany + " bid" })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Delete", exact: true })
    .click();
  await expect(row).toHaveCount(0);
});

test("formats a resume and uses the selected layout and paper size in exports", async ({
  page,
}, testInfo) => {
  await openResumeGenerator(page);
  await page.getByRole("button", { name: "Sample", exact: true }).click();
  await page.getByRole("button", { name: "Format", exact: true }).click();
  const preview = page.getByRole("region", { name: "Resume preview" });
  const document = preview.locator(".rg-doc");
  await page
    .getByRole("combobox", { name: "Paper size", exact: true })
    .selectOption("Letter");
  await page
    .getByRole("combobox", { name: "Orientation", exact: true })
    .selectOption("landscape");
  await page
    .getByRole("combobox", { name: "Column layout", exact: true })
    .selectOption("sidebar-left");
  await page.getByLabel("Left margin", { exact: true }).fill("12");
  await page.getByLabel("Top padding", { exact: true }).fill("34");
  await expect(
    preview.getByText("Letter landscape", { exact: false }),
  ).toBeVisible();
  await expect(document).toHaveAttribute("data-columns", "left");
  await expect(
    document.locator(".rg-doc-side").getByText(/\bTypeScript\b/),
  ).toBeVisible();
  await expect(document).toHaveCSS("padding-left", /^45\.3/);
  await expect(document.locator(".rg-doc-content")).toHaveCSS(
    "padding-top",
    "34px",
  );

  await page.getByText("Typography & alignment", { exact: true }).click();
  await page
    .getByRole("combobox", { name: "Font family", exact: true })
    .selectOption("verdana");
  await page
    .getByRole("combobox", { name: "Header alignment", exact: true })
    .selectOption("center");
  await page
    .getByRole("combobox", { name: "Body alignment", exact: true })
    .selectOption("right");
  await expect(document).toHaveCSS("font-family", /Verdana/);
  await expect(document.locator(".rg-doc-header")).toHaveCSS(
    "text-align",
    "center",
  );
  await expect(document.locator(".rg-doc-content")).toHaveCSS(
    "text-align",
    "right",
  );

  await page.getByText("Section titles & bullets", { exact: true }).click();
  await page
    .getByRole("combobox", { name: "Section title case", exact: true })
    .selectOption("uppercase");
  await page
    .getByRole("combobox", { name: "Section title divider", exact: true })
    .selectOption("dashed");
  await page
    .getByRole("combobox", { name: "Bullet style", exact: true })
    .selectOption("dash");
  await expect(document.locator(".rg-doc-section h2").first()).toHaveCSS(
    "text-transform",
    "uppercase",
  );
  await expect(document.locator(".rg-doc-section h2").first()).toHaveCSS(
    "border-bottom-style",
    "dashed",
  );
  await expect(document.locator(".rg-doc-bullet").first()).toHaveText("–");

  const ready = page.waitForEvent("download");
  await page.getByRole("button", { name: "DOCX", exact: true }).click();
  const docx = await ready;
  await docx.saveAs(testInfo.outputPath("formatted-resume.docx"));
  expect(
    readFileSync((await docx.path())!)
      .subarray(0, 2)
      .toString(),
  ).toBe("PK");

  const { file, pdf } = await downloadPdf(page);
  await file.saveAs(testInfo.outputPath("formatted-resume.pdf"));
  expect(pdf.getPageCount()).toBe(1);
  expect(pdf.getPage(0).getWidth()).toBeCloseTo(792);
  expect(pdf.getPage(0).getHeight()).toBeCloseTo(612);
  await page.reload();
  await page.getByRole("button", { name: "Format", exact: true }).click();
  await expect(
    page.getByRole("combobox", { name: "Paper size", exact: true }),
  ).toHaveValue("Letter");
  await expect(
    page.getByRole("combobox", { name: "Orientation", exact: true }),
  ).toHaveValue("landscape");
  await expect(
    page.getByRole("combobox", { name: "Column layout", exact: true }),
  ).toHaveValue("sidebar-left");
});

test("imports a Word template and a text PDF into saved editable templates", async ({
  page,
}) => {
  await openResumeGenerator(page);
  await page.getByRole("button", { name: "Sample", exact: true }).click();
  await page.getByRole("button", { name: "Format", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Header alignment", exact: true })
    .selectOption("right");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "DOCX", exact: true }).click();
  const docx = readFileSync((await (await download).path())!);

  const { bytes: pdf } = await downloadPdf(page);

  const templates = page.getByRole("button", {
    name: "Templates",
    exact: true,
  });
  const source = page.locator('input[aria-label="Template source file"]');
  const preview = page.getByRole("region", { name: "Resume preview" });
  const confirm = page.waitForEvent("dialog").then((dialog) => dialog.accept());
  await templates.click();
  await expect(
    page.getByRole("button", { name: "Import template" }),
  ).toBeVisible();
  await source.setInputFiles({
    name: "Word example.docx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    buffer: docx,
  });
  await confirm;
  await expect(preview.locator(".rg-doc")).toHaveAttribute(
    "data-header-alignment",
    "right",
  );
  await expect(
    preview.getByRole("heading", { name: "John Smith" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Word example", exact: true }),
  ).toBeVisible();

  await page.reload();
  await templates.click();
  const savedWord = page.getByRole("listitem").filter({
    has: page.getByRole("heading", { name: "Word example", exact: true }),
  });
  await savedWord.getByRole("button", { name: "Apply formatting" }).click();
  await expect(preview.getByText("Your resume will appear here")).toBeVisible();
  await savedWord.getByRole("button", { name: "Open imported resume" }).click();
  await expect(
    preview.getByRole("heading", { name: "John Smith" }),
  ).toBeVisible();

  await page.reload();
  await templates.click();
  await source.setInputFiles({
    name: "PDF example.pdf",
    mimeType: "application/pdf",
    buffer: pdf,
  });
  await expect(
    page.getByRole("heading", { name: "PDF example", exact: true }),
  ).toBeVisible();
  await expect(
    preview.getByRole("heading", { name: "John Smith" }),
  ).toBeVisible();
  await expect(
    preview.getByText("TypeScript", { exact: false }).first(),
  ).toBeVisible();
});

test("fits and zooms the preview and persists platform appearance", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/signin");
  const root = page.locator("html");
  await expect(root).toHaveAttribute("data-theme", "dark");
  await page.getByRole("button", { name: "Appearance settings" }).click();
  const appearance = page.getByRole("dialog", { name: "Appearance" });
  await appearance.getByRole("button", { name: "Bright" }).click();
  await expect(root).toHaveAttribute("data-theme", "light");
  await appearance.getByRole("button", { name: "Teal accent" }).click();
  await page.keyboard.press("Escape");
  await openResumeGenerator(page);
  await expect(root).toHaveAttribute("data-theme", "light");
  await expect
    .poll(() =>
      root.evaluate((element) =>
        element.style.getPropertyValue("--accent-color"),
      ),
    )
    .toBe("#067966");
  await page.getByRole("button", { name: "Appearance settings" }).click();
  await appearance.getByRole("button", { name: "Dark" }).click();
  await expect(page.locator(".app-header")).toHaveCSS(
    "background-color",
    "rgb(27, 38, 59)",
  );
  await appearance.getByRole("button", { name: "System" }).click();
  await page.emulateMedia({ colorScheme: "light" });
  await expect(root).toHaveAttribute("data-theme", "light");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Sample", exact: true }).click();

  const zoom = page.getByRole("group", { name: "Resume preview zoom" });
  const fit = zoom.getByRole("button", { name: "Fit page" });
  const percentage = zoom.locator("output");
  const initial = Number.parseInt(await percentage.innerText(), 10);
  await zoom.getByRole("button", { name: "Zoom in" }).click();
  await expect(percentage).toHaveText(`${initial + 10}%`);
  await zoom.getByRole("button", { name: "Zoom out" }).click();
  await expect(percentage).toHaveText(`${initial}%`);
  await fit.click();
  await expect(fit).toHaveAttribute("aria-pressed", "true");
  await expect(percentage).toHaveText(`${initial}%`);
});
