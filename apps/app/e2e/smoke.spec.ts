import { expect, test } from "@playwright/test";
import { createCompany, signInAs } from "./support/qa-session";

const app = process.env.E2E_APP_URL ?? "http://localhost:3300";
const accounts = process.env.E2E_ACCOUNTS_URL ?? "http://localhost:3301";

test("shell: home, sidebar, command palette, AI panel, quick start", async ({
  page,
}) => {
  await signInAs(page.context(), { role: "owner", name: "QA Smoke Owner" });
  await createCompany(page.context().request);
  await page.goto(`${app}/`);
  await expect(
    page.getByRole("heading", { name: /^(?:Hello|Welcome to Indisoftpro)/ }),
  ).toBeVisible();

  // The sidebar resizes horizontally and collapses to an icon rail.
  await expect(
    page.getByRole("separator", { name: "Resize sidebar" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Collapse sidebar" }).click();
  await expect(
    page.getByRole("button", { name: "Expand sidebar" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Expand sidebar" }).click();
  await expect(
    page.getByRole("button", { name: "Collapse sidebar" }),
  ).toBeVisible();

  // The command palette reaches the reports index.
  await page.keyboard.press("Control+k");
  await page
    .getByPlaceholder("Search pages, reports and actions…")
    .fill("reports");
  await page.getByRole("option", { name: /Reports/ }).click();
  await expect(page).toHaveURL(/\/reports$/, { timeout: 15_000 });
  await expect(page.getByRole("heading", { name: "Reports" })).toBeVisible();

  await page.getByRole("button", { name: "AI assistant" }).first().click();
  await expect(
    page.getByRole("complementary", { name: "AI assistant" }),
  ).toBeVisible();

  // Quick start links to screens that exist.
  await page.getByRole("button", { name: /Quick start/ }).click();
  await expect(page.getByText("Set up your books")).toBeVisible();
  await page.getByRole("link", { name: "Add your first entry" }).click();
  await expect(page).toHaveURL(/\/vouchers\/new$/, { timeout: 15_000 });
});

test("dashboard asks a signed-out visitor to sign in", async ({ page }) => {
  await page.goto(`${app}/dashboard`);
  const url = new URL(page.url());
  expect(url.pathname).toBe("/sign-in");
  expect(url.searchParams.get("next")).toBe("/dashboard");
});

test("copy stays English whatever lang is asked for", async ({ page }) => {
  await signInAs(page.context(), { role: "owner", name: "QA Locale Owner" });
  await createCompany(page.context().request);
  await page.goto(`${app}/?lang=hi`);
  await expect(
    page.getByRole("heading", { name: /^(?:Hello|Welcome to Indisoftpro)/ }),
  ).toBeVisible();
  await expect(page.locator("main[lang]")).toHaveAttribute("lang", "en");
});

test("accounts onboarding gates behind sign-in", async ({ page }) => {
  await page.goto(`${accounts}/onboarding`);
  // The account onboarding card keeps its sign-in gate visible for anonymous visitors.
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Sign in with email OTP" }),
  ).toBeVisible();
});

test("dev gallery renders and toast works", async ({ page }) => {
  await signInAs(page.context(), { role: "owner", name: "QA Gallery Owner" });
  await createCompany(page.context().request);
  await page.goto(`${app}/dev/ui`);
  await expect(page.getByRole("heading", { name: "UI gallery" })).toBeVisible();
  await page.getByRole("button", { name: "Toast" }).click();
  await expect(page.getByText(/^(?:Entry|Voucher) saved$/)).toBeVisible();
});
