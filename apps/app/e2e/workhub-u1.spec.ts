import { expect, test } from "@playwright/test";
import { createCompany, signInAs } from "./support/qa-session";

const app = process.env.E2E_APP_URL ?? "http://localhost:3300";

test.describe("Wave 1 (wh-u1): Page Transitions, Shopify Filter Pills & PO/GRN DataGrid Modal", () => {
  test("preserves persistent sidebar/top bar during route transitions, filters lists, and imports PO/GRN via DataGrid modal", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await signInAs(page.context(), {
      role: "owner",
      name: "Wave 1 QA Owner",
    });
    await createCompany(page.context().request, {
      legalName: "Workhub Wave1 Enterprises",
      state: "27",
    });

    // 1. Navigate to /purchases/orders, record persistent chrome refs, then client-navigate to /purchases/grn
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${app}/purchases/orders`, { waitUntil: "networkidle" });
    await page.evaluate(() => {
      const topBar = document.querySelector('[data-slot="unified-top-bar"]');
      const sidebar = document.querySelector(
        '[aria-label="Primary navigation"]',
      );
      (window as unknown as Record<string, unknown>).__whTopBar = topBar;
      (window as unknown as Record<string, unknown>).__whSidebar = sidebar;
    });

    // Client-side navigation via link keeps FrameHeader & PrimarySidebar DOM nodes identical
    await page
      .getByRole("link", { name: /Goods receipts \(GRN\)/i })
      .first()
      .click();
    await expect(page).toHaveURL(/\/purchases\/grn/, { timeout: 15_000 });
    await expect(
      page.locator('[data-slot="page-transition-content"]'),
    ).toBeVisible();
    const chromePersisted = await page.evaluate(() => {
      const topBar = document.querySelector('[data-slot="unified-top-bar"]');
      const sidebar = document.querySelector(
        '[aria-label="Primary navigation"]',
      );
      const w = window as unknown as Record<string, unknown>;
      return Boolean(
        topBar &&
        sidebar &&
        topBar === w.__whTopBar &&
        sidebar === w.__whSidebar,
      );
    });
    expect(chromePersisted).toBe(true);

    // 2. Create a supplier & PO, approve it, and test PO/GRN DataGrid picker in Purchase Voucher
    await page.goto(`${app}/parties`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "New party" }).click();
    const partyDialog = page.getByRole("dialog");
    await partyDialog.getByRole("combobox").first().click();
    await page.getByRole("option", { name: "Supplier" }).click();
    await partyDialog.locator("#party-name").fill("Bajaj Switchgear Ltd");
    await partyDialog.getByRole("button", { name: "Create party" }).click();
    await expect(partyDialog).toBeHidden({ timeout: 10_000 });

    await page.goto(`${app}/purchases/orders/new`, {
      waitUntil: "domcontentloaded",
    });
    await page.getByRole("button", { name: "Select supplier" }).click();
    await page
      .getByRole("option", { name: /Bajaj Switchgear Ltd/i })
      .first()
      .click();

    await page.getByRole("button", { name: "Select item" }).click();
    const itemSearch = page.getByPlaceholder(/Search items/i);
    await itemSearch.fill("MCB 32A Double Pole");
    await page
      .getByRole("button", { name: /Add "MCB 32A Double Pole"/i })
      .click();
    const itemDialog = page.getByRole("dialog");
    await expect(itemDialog).toBeVisible();
    await itemDialog.getByRole("button", { name: "Save to catalog" }).click();
    await expect(itemDialog).toBeHidden({ timeout: 10_000 });

    const qtyInput = page.getByLabel("Row 1 quantity");
    const rateInput = page.getByLabel("Row 1 rate");
    await qtyInput.fill("12");
    await rateInput.fill("450.00");
    await page.getByRole("button", { name: /Submit purchase order/i }).click();
    await page.waitForURL(/\/purchases\/orders\/[0-9a-f-]+/i, {
      timeout: 15_000,
    });

    // Approve PO if pending approval so it appears in Import from PO / GRN
    const approveBtn = page.getByRole("button", { name: /Approve/i }).first();
    if (await approveBtn.isVisible().catch(() => false)) {
      await approveBtn.click();
      await page.waitForLoadState("domcontentloaded");
    }

    // Open New Purchase Bill and open Import from PO / GRN modal
    await page.goto(`${app}/vouchers/new?flow=purchase`, {
      waitUntil: "domcontentloaded",
    });
    await page.getByRole("button", { name: /Import from PO \/ GRN/i }).click();
    const importDialog = page.getByRole("dialog", {
      name: /Import from Purchase Order or GRN/i,
    });
    await expect(importDialog).toBeVisible();
    await expect(
      importDialog.getByText("Bajaj Switchgear Ltd").first(),
    ).toBeVisible({ timeout: 15_000 });

    // Filter using Shopify FilterPill & SortPopoverPill
    await importDialog
      .getByRole("button", { name: "Filter by Doc Type" })
      .click();
    await page.getByText("Purchase Orders (PO)").click();
    await page.keyboard.press("Escape");

    await importDialog.getByRole("button", { name: "Sort records" }).click();
    await page.getByRole("radio", { name: /Remaining qty/i }).click();

    // Expand row details
    const expandBtn = importDialog
      .locator('[data-slot="data-grid-table-row-expand"] button')
      .first();
    await expandBtn.click();
    await expect(importDialog.getByText("MCB 32A Double Pole")).toBeVisible();

    // Capture desktop screenshot of modal
    await page.screenshot({
      path: "../../docs/workhub/screens/u1/po-grn-picker-desktop-1440.png",
    });

    // Multi-select checkbox & verify footer summary
    await importDialog.getByRole("checkbox").nth(1).click();
    await expect(importDialog.getByText(/1 document selected/i)).toBeVisible();

    // Apply selected -> auto-fills supplier & item line
    await importDialog
      .getByRole("button", { name: /Apply selected \(1\)/i })
      .click();
    await expect(importDialog).toBeHidden();
    await expect(page.getByText("MCB 32A Double Pole").first()).toBeVisible();
    await expect(page.getByText(/PO linked/i)).toBeVisible();

    // Mobile 390px view check on /purchases/orders with filter pills
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${app}/purchases/orders`, {
      waitUntil: "domcontentloaded",
    });
    await expect(page.locator("h1")).toBeVisible();
    await page.screenshot({
      path: "../../docs/workhub/screens/u1/purchase-orders-mobile-390.png",
    });
  });
});
