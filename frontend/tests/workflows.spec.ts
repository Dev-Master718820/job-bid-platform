import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

type Login = { email: string; password: string };
const path = process.env.JOB_BID_TEST_FIXTURES;
const fixtures = path
  ? (JSON.parse(readFileSync(path, "utf8")) as {
      admin: Login;
      bidder: Login;
      manager: Login;
    })
  : null;
test.skip(!fixtures, "Use fixtures from the disposable local Supabase stack.");

async function signIn(page: Page, account: Login) {
  await page.goto("/signin");
  await page.getByLabel("Email address").fill(account.email);
  await page.getByLabel("Password", { exact: true }).fill(account.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

test("protects routes, supports signup, and signs out from the account menu", async ({
  page,
}) => {
  await page.goto("/profiles");
  await expect(page).toHaveURL(/\/signin$/);
  await page.getByRole("link", { name: "Create an account" }).click();
  await page.getByLabel("Full name").fill("Browser Signup");
  await page
    .getByLabel("Email address")
    .fill(`browser-${randomUUID()}@example.com`);
  await page.getByLabel("Password", { exact: true }).fill("Browser1!password");
  await page.getByRole("button", { name: "Show password" }).click();
  await expect(page.getByLabel("Password", { exact: true })).toHaveAttribute(
    "type",
    "text",
  );
  await page.getByLabel("Confirm password").fill("Browser1!password");
  await page.getByRole("button", { name: "Sign up", exact: true }).click();
  await expect(
    page
      .getByRole("heading", { name: "Dashboard" })
      .or(page.getByText("Check your inbox", { exact: false })),
  ).toBeVisible();
  if (!page.url().includes("/dashboard")) await signIn(page, fixtures!.manager);
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/signin$/);
});

test("creates, searches, previews, edits and deletes a profile with dynamic entries", async ({
  page,
}) => {
  await signIn(page, fixtures!.manager);
  await page.getByRole("link", { name: "Profile", exact: true }).click();
  await expect(
    page.getByText("Select a profile to view its details."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Create Profile" }).click();
  const dialog = page.getByRole("dialog");
  const name = `Profile Browser ${randomUUID().slice(0, 8)}`;
  await dialog.getByLabel("Name", { exact: true }).fill(name);
  await dialog.getByRole("button", { name: "Add experience" }).click();
  await dialog.getByLabel("Company").fill("Test Company");
  await dialog.getByLabel("Position").fill("Engineer");
  await dialog.getByLabel("From", { exact: true }).fill("2024-01");
  await dialog
    .getByText("Responsibilities, projects, and technologies", { exact: true })
    .click();
  await dialog.getByLabel("Role description").fill("Improved data ingestion.");
  await dialog
    .getByRole("textbox", { name: "Responsibilities", exact: true })
    .fill("Built event pipelines.\nMaintained reporting APIs.");
  await dialog
    .getByRole("textbox", { name: "Technologies", exact: true })
    .fill("Kafka\nPostgreSQL");
  await dialog.getByRole("button", { name: "Add education" }).click();
  await dialog.getByLabel("School").fill("Example University");
  await dialog.getByLabel("Degree").fill("Bachelor");
  await dialog.getByLabel("Field", { exact: true }).fill("Computing");
  await dialog.getByLabel("From", { exact: true }).nth(1).fill("2020-01");
  await dialog
    .getByLabel("To (optional)", { exact: true })
    .nth(1)
    .fill("2023-12");
  await dialog.getByLabel("Main skills").fill("PostgreSQL");
  await dialog.getByLabel("Main skills").press("Enter");
  await dialog.getByRole("button", { name: "Save profile" }).click();
  await expect(dialog).toBeHidden();
  const details = page.getByRole("complementary", { name: "Profile details" });
  await expect(details.getByText("Engineer · Test Company")).toBeVisible();
  await expect(
    details.getByText("Bachelor · Example University"),
  ).toBeVisible();
  await expect(details.getByText("PostgreSQL")).toBeVisible();
  await page.getByRole("searchbox", { name: "Search profiles" }).fill(name);
  const row = page.getByRole("row", { name: new RegExp(name) });
  await row.click();
  await expect(row).toHaveAttribute("aria-selected", "true");
  await row.getByRole("button", { name: `Edit ${name}` }).click();
  await dialog
    .getByText("Responsibilities, projects, and technologies", { exact: true })
    .click();
  await expect(dialog.getByLabel("Role description")).toHaveValue(
    "Improved data ingestion.",
  );
  await expect(
    dialog.getByRole("textbox", { name: "Responsibilities", exact: true }),
  ).toHaveValue("Built event pipelines.\nMaintained reporting APIs.");
  await expect(
    dialog.getByRole("textbox", { name: "Technologies", exact: true }),
  ).toHaveValue("Kafka\nPostgreSQL");
  await dialog.getByLabel("Address", { exact: true }).fill("Denver");
  await dialog.getByRole("button", { name: "Save profile" }).click();
  await expect(details.getByText("Denver")).toBeVisible();
  await row.getByRole("button", { name: `Delete ${name}` }).click();
  await dialog.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(
    page.getByText("Select a profile to view its details."),
  ).toBeVisible();
});

test("updates bid status for a manager and gives bidders read-only access", async ({
  page,
}) => {
  await signIn(page, fixtures!.manager);
  await expect(page.getByRole("link", { name: "Admin" })).toHaveCount(0);
  await page.getByRole("link", { name: "Job Tracker" }).click();
  const status = page.getByRole("combobox", {
    name: "Status for Fixture Company bid",
  });
  const nextStatus =
    (await status.locator("option:checked").innerText()) === "Interviewing"
      ? "Applied"
      : "Interviewing";
  await status.selectOption({ label: nextStatus });
  await expect(page.getByText("Status updated")).toBeVisible();
  await expect(status.locator("option:checked")).toHaveText(nextStatus);

  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await signIn(page, fixtures!.bidder);
  await page.goto("/job-tracker");
  await expect(
    page.getByText("Fixture Company", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("cell", { name: nextStatus, exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Create Bid" })).toHaveCount(0);
  await expect(
    page.getByRole("combobox", { name: "Status for Fixture Company bid" }),
  ).toHaveCount(0);
  await page.goto("/admin", { waitUntil: "domcontentloaded" });
  await expect(page).toHaveURL(/\/dashboard$/);
});

test("displays the admin resources and offers a recoverable table error", async ({
  page,
}) => {
  await signIn(page, fixtures!.admin);
  await page.getByRole("link", { name: "Admin" }).click();
  await expect(
    page.getByRole("tab", { name: "Users", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("tab", { name: "Blacklist Companies" }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Roles", exact: true }).click();
  await expect(
    page.getByRole("cell", { name: "Manager", exact: true }),
  ).toBeVisible();
  await page.route("**/api/v1/profiles?*", (route) => route.abort());
  await page.getByRole("tab", { name: "Profiles", exact: true }).click();
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  await page.unroute("**/api/v1/profiles?*");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(
    page.getByRole("cell", { name: "Fixture Profile", exact: true }),
  ).toBeVisible();
});

test("creates and edits manual bids, and applies a user-specific display timezone", async ({
  page,
}) => {
  const hydrationErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error" && /hydrat/i.test(message.text()))
      hydrationErrors.push(message.text());
  });
  await signIn(page, fixtures!.manager);
  await page.getByRole("link", { name: "Job Tracker" }).click();

  const timezone = page.getByRole("combobox", { name: "Timezone" });
  await expect(timezone).toHaveValue("UTC");
  await page.getByRole("button", { name: "Create Bid" }).click();
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("combobox", { name: "Job", exact: true }),
  ).toHaveCount(0);
  await expect(dialog.getByLabel("Bid owner")).toHaveCount(0);
  await expect(dialog.getByLabel("Bid date")).toHaveCount(0);
  await dialog
    .getByRole("combobox", { name: "Profile" })
    .selectOption({ label: "Fixture Profile" });
  const company = `Manual ${randomUUID().slice(0, 8)}`;
  await dialog.getByLabel("Company").fill(company);
  await dialog.getByLabel("Role").fill("Engineer");
  await dialog.getByLabel("Job description").fill("A pasted description.");
  await dialog.getByLabel("Resume JSON").fill("[]");
  await dialog.getByRole("button", { name: "Save bid" }).click();
  await expect(dialog.getByRole("alert")).toContainText(
    "must be a JSON object",
  );
  await dialog.getByLabel("Resume JSON").fill("{}");
  await dialog.getByRole("button", { name: "Save bid" }).click();
  await expect(dialog).toBeHidden();
  const row = page
    .getByRole("row")
    .filter({ has: page.getByRole("cell", { name: company, exact: true }) });
  await expect(row.getByRole("cell", { name: "—", exact: true })).toBeVisible();
  const original = await row.getByRole("cell").first().textContent();
  await row.getByRole("button", { name: `Edit ${company} bid` }).click();
  await expect(dialog.getByLabel("Bid date")).toHaveCount(0);
  await dialog.getByLabel("Job URL").fill("https://example.com/manual");
  await dialog.getByRole("button", { name: "Save bid" }).click();
  await expect(row.getByRole("link", { name: "Open job" })).toHaveAttribute(
    "href",
    "https://example.com/manual",
  );
  await expect(row.getByRole("cell").first()).toHaveText(original!);
  await row.getByRole("button", { name: `Edit ${company} bid` }).click();
  await dialog.getByLabel("Job URL").clear();
  await dialog.getByRole("button", { name: "Save bid" }).click();
  await expect(row.getByRole("cell", { name: "—", exact: true })).toBeVisible();

  let reads = 0;
  page.on("request", (request) => {
    if (request.method() === "GET" && request.url().includes("/api/v1/bids?"))
      reads++;
  });
  await timezone.fill("Asia/Tokyo");
  await timezone.press("Tab");
  await expect(timezone).toHaveValue("Asia/Tokyo");
  await expect(row.getByRole("cell").first()).not.toHaveText(original!);
  expect(reads).toBe(0);

  await page.reload();
  await expect(timezone).toHaveValue("Asia/Tokyo");
  await row.getByRole("button", { name: `Delete ${company} bid` }).click();
  await dialog.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(row).toHaveCount(0);
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await signIn(page, fixtures!.bidder);
  await page.getByRole("link", { name: "Job Tracker" }).click();
  await expect(timezone).toHaveValue("UTC");
  await page.setViewportSize({ width: 390, height: 844 });
  const from = page.getByLabel("From", { exact: true });
  const utcRequest = page.waitForRequest((request) => {
    const url = new URL(request.url());
    return (
      url.pathname === "/api/v1/bids" &&
      url.searchParams.get("from") === "2026-12-13T00:00:00.000Z"
    );
  });
  await from.fill("2026-12-13");
  await utcRequest;
  const indiaRequest = page.waitForRequest((request) => {
    const url = new URL(request.url());
    return (
      url.pathname === "/api/v1/bids" &&
      url.searchParams.get("from") === "2026-12-12T18:30:00.000Z"
    );
  });
  await timezone.fill("Asia/Kolkata");
  await timezone.press("Tab");
  await indiaRequest;
  await expect(timezone).toHaveValue("Asia/Kolkata");
  await expect(from).toHaveValue("2026-12-13");
  await expect(page.getByRole("button", { name: "Create Bid" })).toHaveCount(0);
  expect(hydrationErrors).toEqual([]);
});
