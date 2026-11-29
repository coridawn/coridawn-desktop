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

  // The sidebar collapses to an icon rail and expands back.
  await page.getByRole("button", { name: "Collapse sidebar" }).click();
  const expandBtn = page.getByRole("button", { name: "Expand sidebar" });
  await expect(expandBtn).toBeVisible();
  await expandBtn.click({ force: true });
  await expect(
    page.getByRole("button", { name: "Collapse sidebar" }),
  ).toBeVisible();

  // The command palette reaches the reports index.
  await page.keyboard.press("Control+k");
  await page.getByRole("dialog").getByRole("combobox").fill("reports");
  await page
    .getByRole("option", { name: /^Reports\b/ })
    .first()
    .click();
  await expect(page).toHaveURL(/\/reports$/, { timeout: 15_000 });
  await expect(page.getByRole("heading", { name: "Reports" })).toBeVisible();

  await page.getByRole("button", { name: "AI assistant" }).first().click();
  await expect(
    page.getByRole("complementary", { name: "AI assistant" }),
  ).toBeVisible();

  // Home setup guide links to screens that exist.
  await page.goto(`${app}/`);
  await expect(
    page.getByRole("heading", { name: "Setup guide" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Create invoice" }).first().click();
  await expect(page).toHaveURL(/\/vouchers\/new(?:\?|$)/, { timeout: 15_000 });
});

test("dashboard asks a signed-out visitor to sign in", async ({ page }) => {
  await page.goto(`${app}/dashboard`);
  const url = new URL(page.url());
  expect(url.pathname).toBe("/sign-in");
  expect(url.searchParams.get("return_to")).toBe("/dashboard");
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
  await expect(page.getByRole("heading", { name: "Log in" })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Continue with email" }),
  ).toBeVisible();
});

test("dev gallery returns 404 in production builds (LB-14)", async ({
  page,
}) => {
  await signInAs(page.context(), { role: "owner", name: "QA Gallery Owner" });
  await createCompany(page.context().request);
  const res = await page.goto(`${app}/dev/ui`);
  expect(res?.status()).toBe(404);
});
