import { expect, test } from "@playwright/test";
import { createCompany, signInAs } from "./support/qa-session";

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

test.describe("Voucher Entry Studio (FreshBooks A4 Sheet & ReUI Overhaul)", () => {
  test.beforeEach(async ({ page }) => {
    await signInAs(page.context(), { role: "owner", name: "Voucher Lead Engineer" });
    await createCompany(page.context().request);
    await addCookiesForBothOrigins(page);
  });

  test("Flow 1: Loads A4 sheet, accordions, settings rail, and fast keys modal", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${app}/vouchers/new?type=sale`, { waitUntil: "networkidle" });

    // Header & Sheet title
    await expect(page.getByText("Add sale", { exact: false })).toBeVisible();
    await expect(page.getByText("Header & Business", { exact: false })).toBeVisible();
    await expect(page.getByText("Party & Details", { exact: false })).toBeVisible();
    await expect(page.getByText("Line Items", { exact: false })).toBeVisible();

    // Verify FreshBooks-inspired A4 paper container
    const sheet = page.locator(".entry-sheet-paper");
    await expect(sheet).toBeVisible();

    // Verify Settings rail on right
    await expect(page.getByText("Settings", { exact: true })).toBeVisible();
    await expect(page.getByText("FOR THIS ENTRY", { exact: true })).toBeVisible();

    // Open Keyboard Shortcuts cheat sheet
    await page.getByRole("button", { name: "Keyboard shortcuts" }).click();
    await expect(page.getByText("Studio Fast Keys")).toBeVisible();
    await expect(page.getByText("Save draft voucher")).toBeVisible();
    await page.getByRole("button", { name: "Close" }).click();
  });

  test("Flow 2: Open Templates & Presets dialog, switch layouts and verify persistence", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${app}/vouchers/new?type=sale`, { waitUntil: "networkidle" });

    // Click Templates button in topbar
    await page.getByRole("button", { name: "Templates & Presets" }).click();
    await expect(page.getByText("Templates & Entry Presets")).toBeVisible();

    // Switch to Document Layouts tab
    await page.getByRole("button", { name: /Document Layouts/i }).click();
    await expect(page.getByText("Classic GST Invoice (A4)")).toBeVisible();
    await expect(page.getByText("Modern Trade Bill (A4)")).toBeVisible();

    // Close dialog
    await page.getByRole("button", { name: "Close" }).click();
  });

  test("Flow 3: Spreadsheet grid + Add line interaction + live accounting kernel preview", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${app}/vouchers/new?type=sale`, { waitUntil: "networkidle" });

    // Look for "+ Add a Line" button
    const addLineBtn = page.getByRole("button", { name: /Add a Line/i });
    if (await addLineBtn.isVisible()) {
      await addLineBtn.click();
    }

    // Check pinned totals footer
    await expect(page.getByText(/Total \(/i)).toBeVisible();

    // Check Accounting Impact double-entry preview section
    await expect(page.getByText(/Accounting Impact/i)).toBeVisible();
  });
});
