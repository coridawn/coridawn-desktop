import { test, expect } from "@playwright/test";
import { signInAs } from "../../../../app/e2e/support/qa-session";

const accounts = process.env.E2E_ACCOUNTS_URL ?? "http://localhost:3301";

test.describe("R3 Onboarding Wizard E2E", () => {
  test("onboarding wizard layout and start choices", async ({ page }) => {
    await signInAs(page.context(), {
      role: "owner",
      name: "QA Onboarding Owner",
    });
    await page.goto(`${accounts}/onboarding`);

    // Check header
    await expect(page.getByText("Indisoftpro", { exact: true })).toBeVisible();

    // Check vertical stepper items on the left
    await expect(page.getByText("Start Mode", { exact: true })).toBeVisible();
    await expect(
      page.getByText("Company Details", { exact: true }),
    ).toBeVisible();
    await expect(page.getByText("Branding", { exact: true })).toBeVisible();
    await expect(page.getByText("Launch", { exact: true })).toBeVisible();

    // Check Step 0: How to start options
    await expect(page.getByText("How would you like to start?")).toBeVisible();
    await expect(page.getByText("Start fresh")).toBeVisible();
    await expect(page.getByText("Import from Tally Prime")).toBeVisible();
    await expect(page.getByText("Upload a XML or CSV file")).toBeVisible();

    // Step navigation: select "Start fresh" and continue
    await page.getByText("Start fresh").click();
    await page.getByRole("button", { name: "Continue" }).click();

    // Step 2: Review Company Details is visible
    await expect(page.getByText("Review Company Details")).toBeVisible();
    await expect(page.getByText("Legal Company Name")).toBeVisible();
    await expect(
      page.getByPlaceholder("Acme Technologies Pvt Ltd"),
    ).toBeVisible();
    await expect(page.getByText("GSTIN", { exact: true })).toBeVisible();
    await expect(
      page.getByText("Fiscal Year Start", { exact: true }),
    ).toBeVisible();

    const legalName = page.getByPlaceholder("Acme Technologies Pvt Ltd");
    await legalName.fill("Hindustan Trading Co");
    await expect(legalName).toHaveValue("Hindustan Trading Co");
  });
});
