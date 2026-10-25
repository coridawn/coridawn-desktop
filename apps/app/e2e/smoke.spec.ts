import { expect, test } from "@playwright/test";

test("shell: home, command palette, AI panel, sample data", async ({ page }) => {
  await page.goto("http://localhost:3000/");
  await expect(page.getByRole("heading", { name: "Hello Asha" })).toBeVisible();
  await page.keyboard.press("Control+k");
  await page.getByPlaceholder("Search pages and actions…").fill("Reports");
  await page.getByRole("option", { name: "Go to Reports" }).click();
  await expect(page).toHaveURL(/\/reports$/);
  await page.getByRole("checkbox", { name: "Select Day book" }).click();
  await expect(page.getByText("1 selected")).toBeVisible();
  await page.getByRole("button", { name: "AI assistant" }).click();
  await expect(page.getByRole("complementary", { name: "AI assistant" })).toBeVisible();
  await page.goto("http://localhost:3000/dashboard");
  await expect(page.getByText("₹18.45 L")).toBeVisible();
  await page.getByRole("button", { name: "Show details" }).first().click();
  await expect(page.getByRole("cell", { name: "Mon" })).toBeVisible();
  await expect(page.getByText("Sample data").first()).toBeVisible();
});

test("hindi locale switches copy", async ({ page }) => {
  await page.goto("http://localhost:3000/?lang=hi");
  await expect(page.getByRole("heading", { name: "नमस्ते Asha" })).toBeVisible();
});

test("accounts onboarding card steps forward", async ({ page }) => {
  await page.goto("http://localhost:3001/onboarding");
  await expect(page.getByRole("heading", { name: "Company details" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Skip for now" })).toBeVisible();
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByRole("heading", { name: "Tax registration" })).toBeVisible();
});

test("dev gallery renders and toast works", async ({ page }) => {
  await page.goto("http://localhost:3000/dev/ui");
  await expect(page.getByRole("heading", { name: "UI gallery" })).toBeVisible();
  await page.getByRole("button", { name: "Toast" }).click();
  await expect(page.getByText("Voucher saved")).toBeVisible();
});
