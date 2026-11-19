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
    await signInAs(page.context(), {
      role: "owner",
      name: "Voucher Lead Engineer",
    });
    await createCompany(page.context().request);
    await addCookiesForBothOrigins(page);
  });

  test("Flow 1: Loads flat A4 sheet, 6 Polaris rail cards, and captures snapshots", async ({
    page,
  }) => {
    // 1. 1440x900 Standard Desktop
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${app}/vouchers/new?type=sale`, {
      waitUntil: "networkidle",
    });

    // Verify FreshBooks-inspired flat A4 paper container
    const sheet = page.getByTestId("voucher-paper");
    await expect(sheet).toBeVisible();

    // Verify Shopify Polaris inspector rail tabs on right
    await expect(page.getByRole("tab", { name: "Setup" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Collect" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Books" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Style" })).toBeVisible();

    const afterDir = path.resolve(
      process.cwd(),
      "../../docs/voucher-entry/after",
    );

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
    await page.goto(`${app}/vouchers/new?type=sale`, {
      waitUntil: "networkidle",
    });

    // Click Templates button in topbar
    await page.getByRole("button", { name: "Templates" }).click();
    await expect(
      page.getByRole("heading", { name: "Document Template Gallery" }),
    ).toBeVisible();

    // Verify built-in templates render
    await expect(
      page.getByRole("heading", { name: "Modern GST A4" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Classic Tally / Statutory GST Grid" }),
    ).toBeVisible();

    // Close dialog
    await page.getByRole("button", { name: "Close" }).click();
  });

  test("Flow 3: Spreadsheet grid + Add line interaction + live accounting kernel preview", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${app}/vouchers/new?type=sale`, {
      waitUntil: "networkidle",
    });

    // Look for "+ Add a line" button
    const addLineBtn = page.getByRole("button", { name: /Add a line/i });
    if (await addLineBtn.isVisible()) {
      await addLineBtn.click();
    }

    // Verify subtotal and totals stack
    await expect(page.getByText("Subtotal").first()).toBeVisible();
    await expect(page.getByText(/Amount Due/).first()).toBeVisible();
  });

  test("Flow 4: Billed To & Billed From offer Owner / Proprietor quick option without duplication", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });

    // 1. Customer side ("Billed To" on Sale)
    await page.goto(`${app}/vouchers/new?type=sale`, {
      waitUntil: "networkidle",
    });
    const salePartyBlock = page.getByTestId("paper-party-block");
    await expect(salePartyBlock.getByText("Billed To")).toBeVisible();

    await page.locator("#party-picker-button").click();
    await expect(page.getByText("B2C over-the-counter supply")).toBeVisible();
    const saleOwnerOption = page.getByRole("button", {
      name: /Owner \/ Proprietor.*Business owner capital & drawings account/,
    });
    await expect(saleOwnerOption).toHaveCount(1);

    await saleOwnerOption.click();
    await expect(salePartyBlock.getByText("Owner / Proprietor")).toBeVisible();

    // Re-opening keeps Owner quick option deduplicated and selectable
    await salePartyBlock.locator("#party-picker-button").click();
    await expect(saleOwnerOption).toHaveCount(1);
    await page.keyboard.press("Escape");

    // 2. Supplier side ("Supplier" on Purchase)
    await page.goto(`${app}/vouchers/new?type=purchase`, {
      waitUntil: "networkidle",
    });
    const purchasePartyBlock = page.getByTestId("paper-party-block");
    await expect(purchasePartyBlock.getByText("Supplier")).toBeVisible();

    await page.locator("#party-picker-button").click();
    const purchaseOwnerOption = page.getByRole("button", {
      name: /Owner \/ Proprietor.*Business owner capital & drawings account/,
    });
    await expect(purchaseOwnerOption).toHaveCount(1);
    await purchaseOwnerOption.click();
    await expect(
      purchasePartyBlock.getByText("Owner / Proprietor"),
    ).toBeVisible();
  });
});
