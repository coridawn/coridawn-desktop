import { test, expect } from "@playwright/test";

test.describe("R3 Onboarding Wizard E2E", () => {
  test("onboarding wizard layout: stepper, start choices, live card preview", async ({
    page,
  }) => {
    // Navigate to onboarding page
    await page.goto("http://localhost:3001/onboarding");

    // Check header
    await expect(page.getByText("Indisoftpro")).toBeVisible();

    // Check vertical stepper items on the left
    await expect(page.getByText("Start Mode")).toBeVisible();
    await expect(page.getByText("Company Details")).toBeVisible();
    await expect(page.getByText("Branding")).toBeVisible();
    await expect(page.getByText("Launch")).toBeVisible();

    // Check Step 0: How to start options
    await expect(page.getByText("How would you like to start?")).toBeVisible();
    await expect(page.getByText("Start fresh")).toBeVisible();
    await expect(
      page.getByText("Import from TallyPrime (Bridge)"),
    ).toBeVisible();
    await expect(page.getByText("Upload a file")).toBeVisible();

    // Check Live Company Card preview on the right
    await expect(page.getByText("Company Card Preview")).toBeVisible();
    await expect(
      page.getByText("Live preview • Updates as you complete each step"),
    ).toBeVisible();

    // Step navigation: select "Start fresh" and continue
    await page.getByText("Start fresh").click();
    await page.getByRole("button", { name: "Continue" }).click();

    // Step 2: Review Company Details is visible
    await expect(page.getByText("Review Company Details")).toBeVisible();
    await expect(page.getByText("Legal Company Name")).toBeVisible();
    await expect(
      page.getByPlaceholder("e.g. Acme Technologies Pvt Ltd"),
    ).toBeVisible();
    await expect(page.getByText("GSTIN")).toBeVisible();
    await expect(
      page.getByText("Fiscal Year Start Date (DD/MM/YYYY)"),
    ).toBeVisible();

    // Typing in legal name updates the live company card preview on the right
    await page
      .getByPlaceholder("e.g. Acme Technologies Pvt Ltd")
      .fill("Hindustan Trading Co");
    await expect(page.getByText("Hindustan Trading Co")).toBeVisible();
  });
});
