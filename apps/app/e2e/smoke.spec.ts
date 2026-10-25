import { expect, test } from "@playwright/test";

test("app home renders INR in lakh/crore grouping", async ({ page }) => {
  await page.goto("http://localhost:3000/");
  await expect(page.getByRole("heading", { name: "Indisoftpro" })).toBeVisible();
  await expect(page.getByText("₹12,34,567.50")).toBeVisible();
  await expect(page.getByText("₹2.50 Cr")).toBeVisible();
});

test("hindi locale switches copy", async ({ page }) => {
  await page.goto("http://localhost:3000/?lang=hi");
  await expect(page.getByText("होम")).toBeVisible();
  await expect(page.getByText("₹2.50 करोड़")).toBeVisible();
});

test("accounts sign-in renders", async ({ page }) => {
  await page.goto("http://localhost:3001/");
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
});

test("dev gallery renders and toast works", async ({ page }) => {
  await page.goto("http://localhost:3000/dev/ui");
  await expect(page.getByRole("heading", { name: "UI gallery" })).toBeVisible();
  await page.getByRole("button", { name: "Toast" }).click();
  await expect(page.getByText("Voucher saved")).toBeVisible();
});
