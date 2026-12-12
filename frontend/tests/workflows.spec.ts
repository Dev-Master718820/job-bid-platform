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
