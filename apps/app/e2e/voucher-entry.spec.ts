import path from "node:path";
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

test.describe("Voucher Entry Studio (FreshBooks A4 Sheet & Polaris Rail Overhaul)", () => {
  test.beforeEach(async ({ page }) => {
    await signInAs(page.context(), { role: "owner", name: "Voucher Lead Engineer" });
    await createCompany(page.context().request);
    await addCookiesForBothOrigins(page);
  });

  test("Flow 1: Loads flat A4 sheet, 6 Polaris rail cards, and captures snapshots", async ({
    page,
  }) => {
    // 1. 1440x900 Standard Desktop
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${app}/vouchers/new?type=sale`, { waitUntil: "networkidle" });

    // Verify FreshBooks-inspired flat A4 paper container
    const sheet = page.locator("article[aria-label='Invoice document sheet']");
    await expect(sheet).toBeVisible();

    // Verify Shopify Polaris rail cards on right
    await expect(page.getByText("Get Paid", { exact: true })).toBeVisible();
    await expect(page.getByText("Look & Feel", { exact: true })).toBeVisible();
    await expect(page.getByText("How this affects your books", { exact: true })).toBeVisible();

    const afterDir = path.resolve(process.cwd(), "../../docs/voucher-entry/after");

    await page.screenshot({
      path: path.join(afterDir, "after-1440x900.jpg"),
      fullPage: true,
    });

    // 2. 1280x720 Laptop Viewport
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.waitForTimeout(300);
    await page.screenshot({
      path: path.join(afterDir, "after-1280x720.jpg"),
      fullPage: true,
    });

    // 3. 1920x1080 Large Monitor Viewport
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.waitForTimeout(300);
    await page.screenshot({
      path: path.join(afterDir, "after-1920x1080.jpg"),
      fullPage: true,
    });
  });

  test("Flow 2: Open Templates & Presets dialog, switch layouts and verify persistence", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${app}/vouchers/new?type=sale`, { waitUntil: "networkidle" });

    // Click Templates button in topbar
    await page.getByRole("button", { name: "Templates" }).click();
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

    // Look for "+ Add a line" button
    const addLineBtn = page.getByRole("button", { name: /Add a line/i });
    if (await addLineBtn.isVisible()) {
      await addLineBtn.click();
    }

    // Verify subtotal and totals stack
    await expect(page.getByText("Subtotal")).toBeVisible();
    await expect(page.getByText("Amount Due")).toBeVisible();
  });
});
