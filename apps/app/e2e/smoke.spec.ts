import { expect, test } from "@playwright/test";

test("shell: home, sidebar, command palette, AI panel, sample data", async ({
  page,
}) => {
  await page.goto("http://localhost:3000/");
  await expect(page.getByRole("heading", { name: "Hello Asha" })).toBeVisible();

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

  // Quick start checklist opens as a popover.
  await page.keyboard.press("Control+k");
  await page
    .getByPlaceholder("Search pages, reports and actions…")
    .fill("reports");
  await page.getByRole("option", { name: "Reports Accounting" }).click();
  await expect(page).toHaveURL(/\/reports$/);
  await page.getByRole("checkbox", { name: "Select Day book" }).click();
  await expect(page.getByText("1 selected")).toBeVisible();
  await page.getByRole("button", { name: "AI assistant" }).click();
  await expect(
    page.getByRole("complementary", { name: "AI assistant" }),
  ).toBeVisible();
  await page.goto("http://localhost:3000/dashboard");
  await expect(page.getByText("₹18.45 L")).toBeVisible();
  await page.getByRole("button", { name: /Quick start/ }).click();
  await expect(page.getByText("Set up your books")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Show details" }).first().click();
  await expect(page.getByRole("cell", { name: "Mon" })).toBeVisible();
  await expect(page.getByText("Sample data").first()).toBeVisible();
});

test("hindi locale switches copy", async ({ page }) => {
  await page.goto("http://localhost:3000/?lang=hi");
  await expect(
    page.getByRole("heading", { name: "नमस्ते Asha" }),
  ).toBeVisible();
});

test("accounts onboarding gates behind sign-in", async ({ page }) => {
  await page.goto("http://localhost:3001/onboarding");
  // OnboardingCard renders the sign-in gate inline for an anonymous visitor;
  // the Company details / Tax registration steps need a real session, which
  // redirect-matrix.spec.ts covers once Better Auth is wired.
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Sign in with email OTP" }),
  ).toBeVisible();
});

test("dev gallery renders and toast works", async ({ page }) => {
  await page.goto("http://localhost:3000/dev/ui");
  await expect(page.getByRole("heading", { name: "UI gallery" })).toBeVisible();
  await page.getByRole("button", { name: "Toast" }).click();
  await expect(page.getByText("Voucher saved")).toBeVisible();
});
