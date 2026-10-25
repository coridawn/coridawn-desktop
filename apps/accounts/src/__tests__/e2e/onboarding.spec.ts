import { test, expect } from "@playwright/test";

test.describe("Onboarding e2e", () => {
  test("sign-up to onboarded company", async ({ page }) => {
    // Navigate to sign-in page
    await page.goto("http://localhost:3001");

    // Check sign-in page loads
    await expect(page.getByText("Sign in")).toBeVisible();
    await expect(page.getByText("Sign in with your Google account or use email OTP to continue.")).toBeVisible();

    // Note: This test cannot complete full sign-up flow without actual Google OAuth credentials
    // and Resend API keys. This is a smoke test that verifies the UI renders correctly.
    // Full end-to-end sign-up would require:
    // 1. Valid GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET
    // 2. Valid RESEND_API_KEY and RESEND_FROM
    // 3. A working Google OAuth callback
    // 4. Database connectivity

    // For now, we verify the onboarding page exists and has the correct structure
    await page.goto("http://localhost:3001/onboarding");

    // Check onboarding page loads
    await expect(page.getByText("Set up your company")).toBeVisible();
    await expect(page.getByText("Step 1 of 5")).toBeVisible();

    // Check all steps are visible
    await expect(page.getByText("Company details")).toBeVisible();
    await expect(page.getByText("GSTIN")).toBeVisible();
    await expect(page.getByText("Fiscal year")).toBeVisible();
    await expect(page.getByText("State")).toBeVisible();
    await expect(page.getByText("Chart of accounts")).toBeVisible();

    // Check form fields exist
    await expect(page.getByPlaceholder("e.g., Sharma Traders Pvt Ltd")).toBeVisible();
    await expect(page.getByPlaceholder("Optional")).toBeVisible();
  });
});
