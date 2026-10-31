import { expect, test } from "@playwright/test";

const app = process.env.E2E_APP_URL ?? "http://localhost:3000";
const accounts = process.env.E2E_ACCOUNTS_URL ?? "http://localhost:3001";

test("shell: home, sidebar, command palette, AI panel, quick start", async ({
  page,
}) => {
  await page.goto(`${app}/`);
  await expect(page.getByRole("heading", { name: /^Hello/ })).toBeVisible();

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
  await page.getByRole("option", { name: "Reports Accounting" }).click();
  await expect(page).toHaveURL(/\/reports$/, { timeout: 15_000 });
  await expect(page.getByRole("heading", { name: "Reports" })).toBeVisible();

  await page.getByRole("button", { name: "AI assistant" }).click();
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
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await expect(page.getByText("Sign in to open your books")).toBeVisible();
  // No figure is rendered for a visitor with no company.
  await expect(page.getByText("Money in bank and cash")).toHaveCount(0);
});

test("copy stays English whatever lang is asked for", async ({ page }) => {
  await page.goto(`${app}/?lang=hi`);
  await expect(page.getByRole("heading", { name: /^Hello/ })).toBeVisible();
  await expect(page.locator("main[lang]")).toHaveAttribute("lang", "en");
});

test("accounts onboarding gates behind sign-in", async ({ page }) => {
  await page.goto(`${accounts}/onboarding`);
  // OnboardingCard renders the sign-in gate inline for an anonymous visitor;
  // the Company details / Tax registration steps need a real session, which
  // redirect-matrix.spec.ts covers once Better Auth is wired.
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Sign in with email OTP" }),
  ).toBeVisible();
});

test("dev gallery renders and toast works", async ({ page }) => {
  await page.goto(`${app}/dev/ui`);
  await expect(page.getByRole("heading", { name: "UI gallery" })).toBeVisible();
  await page.getByRole("button", { name: "Toast" }).click();
  await expect(page.getByText("Voucher saved")).toBeVisible();
});
