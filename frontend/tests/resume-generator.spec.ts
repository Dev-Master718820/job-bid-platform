import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

const fixturePath = process.env.JOB_BID_TEST_FIXTURES;
const fixtures = fixturePath
  ? (JSON.parse(readFileSync(fixturePath, "utf8")) as {
      manager: { email: string; password: string };
    })
  : null;
test.skip(!fixtures, "Use fixtures from the disposable local Supabase stack.");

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
  await page.evaluate(() => {
    window.print = () => {};
  });
  await page.getByRole("button", { name: "PDF", exact: true }).click();
  await expect(page.locator(".rg-print .rg-doc-page")).toHaveCount(1);
  await page.emulateMedia({ media: "print" });
  const pdf = await page.pdf({
    printBackground: true,
    preferCSSPageSize: true,
  });
  expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
  await page.emulateMedia({ media: "screen" });
  await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));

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
}) => {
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
  await page.getByRole("button", { name: "Page view" }).click();
  const dialog = page.getByRole("dialog", { name: "Page preview" });
  await expect(
    dialog.getByRole("heading", { name: "Role 30", exact: true }),
  ).toBeVisible();
  const count = await dialog.locator(".rg-doc-page").count();
  expect(count).toBeGreaterThan(1);
  await expect(
    dialog.getByRole("heading", { name: "Avery Long", exact: true }),
  ).toHaveCount(count);
  await page.keyboard.press("Escape");
  await page.evaluate(() => {
    window.print = () => {};
  });
  await page.getByRole("button", { name: "PDF", exact: true }).click();
  await expect(page.locator(".rg-print .rg-doc-page")).toHaveCount(count);
  await expect(
    page
      .locator(".rg-print")
      .getByRole("heading", {
        name: "Role 30",
        exact: true,
        includeHidden: true,
      }),
  ).toHaveCount(1);
  await page.emulateMedia({ media: "print" });
  const pdf = await page.pdf({
    printBackground: true,
    preferCSSPageSize: true,
  });
  expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
  expect(pdf.toString("latin1").match(/\/Type\s*\/Page\b/g)?.length).toBe(
    count,
  );
});
