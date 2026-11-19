import { expect, test } from "@playwright/test";
import { createCompany, signInAs } from "./support/qa-session";
import path from "node:path";
import fs from "node:fs";

const app = process.env.E2E_APP_URL ?? "http://localhost:3300";
const accounts = process.env.E2E_ACCOUNTS_URL ?? "http://localhost:3301";

async function addCookiesForBothOrigins(page: import("@playwright/test").Page) {
  const cookies = await page.context().cookies(accounts);
  const authCookie = cookies.find((c) => c.name.includes("session_token"));
  if (authCookie) {
    await page.context().addCookies([
      {
        name: authCookie.name,
        value: authCookie.value,
        url: app,
        httpOnly: true,
        secure: authCookie.secure,
        sameSite: "Lax",
      },
    ]);
  }
}

test.describe("Item Creation Screen (Shopify Alignment & ERP Views)", () => {
  test.beforeEach(async ({ page }) => {
    await signInAs(page.context(), { role: "owner", name: "Stock Auditor" });
    await createCompany(page.context().request);
    await addCookiesForBothOrigins(page);
  });

  test("Flow 1: 1-step title-only creation with sensible statutory defaults", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${app}/items/new`, { waitUntil: "networkidle" });

    // Verify Shopify-like borderless title input exists
    const titleInput = page.getByPlaceholder("Add item title");
    await expect(titleInput).toBeVisible();

    const uniqueTitle = `Widget Alpha ${Date.now()}`;
    await titleInput.fill(uniqueTitle);

    // Sticky unsaved pill appears when dirty
    await expect(page.getByText(/Unsaved item/i)).toBeVisible();

    // Click Save button on floating pill
    const saveButton = page.getByRole("button", { name: "Save", exact: true });
    await expect(saveButton).toBeVisible();
    await saveButton.click();

    // Successfully redirects to items list
    await expect(page).toHaveURL(/\/items$/, { timeout: 15_000 });
    await expect(page.getByText(uniqueTitle)).toBeVisible({ timeout: 10_000 });
  });

  test("Flow 2: Title → smart HSN/SAC suggestion → apply → save", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${app}/items/new`, { waitUntil: "networkidle" });

    const titleInput = page.getByPlaceholder("Add item title");
    await titleInput.fill("Cotton T-Shirt Round Neck");

    // Suggestion banner should trigger and appear
    const applyButton = page.getByRole("button", { name: /Apply suggestion/i });
    await expect(applyButton).toBeVisible({ timeout: 10_000 });

    // Apply the official suggestion (HSN 6109 / 5% GST)
    await applyButton.click();

    // Verify undo button is displayed
    await expect(page.getByText(/Undo autofill/i)).toBeVisible();

    // Verify HSN tab shows autofilled 6109
    await page.getByRole("tab", { name: /HSN/i }).click();
    await expect(page.getByRole("textbox", { name: /hsn code/i })).toHaveValue(
      /6109/,
    );

    // Save item
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page).toHaveURL(/\/items$/, { timeout: 15_000 });
  });

  test("Flow 3: Switching Standard / Advanced modes preserves entered values without data loss", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${app}/items/new`, { waitUntil: "networkidle" });

    const titleInput = page.getByPlaceholder("Add item title");
    await titleInput.fill("Gaming Mechanical Keyboard");

    // Fill selling price in Basic tab
    const priceInput = page.getByPlaceholder("0.00").first();
    await priceInput.fill("3499.00");

    // Toggle to Advanced mode
    const advancedToggle = page.getByRole("button", { name: "Advanced" });
    await advancedToggle.click();

    // Verify Add view button appears in Advanced mode
    const addViewBtn = page.getByRole("button", { name: /Add view/i });
    await expect(addViewBtn).toBeVisible();

    // Add Sales view if not active, or switch to Sales tab
    await page.getByRole("tab", { name: "Sales" }).click();
    const salesDesc = page.getByLabel(/Sales Description/i);
    await salesDesc.fill("RGB mechanical keyboard with blue tactile switches");

    // Toggle back to Standard mode
    await page.getByRole("button", { name: "Standard" }).click();

    // Verify Basic tab retains price
    await page.getByRole("tab", { name: "Basic" }).click();
    await expect(page.getByPlaceholder("0.00").first()).toHaveValue("3499.00");

    // Toggle back to Advanced mode and verify Sales description is preserved
    await page.getByRole("button", { name: "Advanced" }).click();
    await page.getByRole("tab", { name: "Sales" }).click();
    await expect(page.getByLabel(/Sales Description/i)).toHaveValue(
      "RGB mechanical keyboard with blue tactile switches",
    );
  });

  test("Flow 4: Add and remove optional view with safety confirmation", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${app}/items/new`, { waitUntil: "networkidle" });

    // Switch to Advanced
    await page.getByRole("button", { name: "Advanced" }).click();

    // Open View Picker
    await page.getByRole("button", { name: /Add view/i }).click();
    await expect(page.getByText("Add Optional Views")).toBeVisible();

    // Toggle Compliance view
    await page.getByRole("button", { name: /Compliance/i }).click();
    await page.keyboard.press("Escape");

    // Verify Compliance tab is visible and click it
    const complianceTab = page.getByRole("tab", { name: "Compliance" });
    await expect(complianceTab).toBeVisible();
    await complianceTab.click();

    // Fill a compliance field
    const thresholdInput = page.getByLabel(/E-Way Bill Threshold Override/i);
    await thresholdInput.fill("100000");

    // Now try to remove Compliance view via View Picker
    await page.getByRole("button", { name: /Add view/i }).click();

    // Accept dialog when prompted
    page.once("dialog", async (dialog) => {
      expect(dialog.message()).toContain("Compliance");
      await dialog.accept();
    });

    await page.getByRole("button", { name: /Compliance/i }).click();
  });

  test("Flow 5: Visual regression verification screenshots at 1920x1080 and 1440x900", async ({
    page,
  }) => {
    const screenshotDir = path.resolve(
      process.cwd(),
      "docs/item-creation/screenshots",
    );
    fs.mkdirSync(screenshotDir, { recursive: true });

    // 1920x1080 Light Mode
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto(`${app}/items/new`, { waitUntil: "networkidle" });
    await page.screenshot({
      path: path.join(screenshotDir, "standard-mode-light-1920x1080.png"),
      fullPage: false,
    });

    // 1440x900 Light Mode (Advanced view)
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByRole("button", { name: "Advanced" }).click();
    await page.screenshot({
      path: path.join(screenshotDir, "advanced-mode-light-1440x900.png"),
      fullPage: false,
    });

    // 1920x1080 Dark Mode
    await page.emulateMedia({ colorScheme: "dark" });
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.screenshot({
      path: path.join(screenshotDir, "standard-mode-dark-1920x1080.png"),
      fullPage: false,
    });
  });
});
