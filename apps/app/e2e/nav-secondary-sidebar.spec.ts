import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { createCompany, signInAs } from "./support/qa-session";

const app = process.env.E2E_APP_URL ?? "http://localhost:3300";
const accounts = process.env.E2E_ACCOUNTS_URL ?? "http://localhost:3301";

async function addCookiesForBothOrigins(
  page: import("@playwright/test").Page,
) {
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

test.describe("Section Secondary Sidebar & Navigation Overhaul", () => {
  test("end-to-end verification across desktop, mobile, keyboard, axe, and screenshots", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });

    await signInAs(page.context(), {
      role: "owner",
      name: "Nav QA Owner",
    });
    await createCompany(page.context().request, {
      legalName: "Dev Enterprises",
      state: "06",
    });
    await addCookiesForBothOrigins(page);

    // =========================================================================
    // 1. Desktop 1440x900: Home -> click Sales
    // =========================================================================
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${app}/`, { waitUntil: "networkidle" });

    const primaryAside = page.locator('aside[aria-label="Primary navigation"]');
    await expect(primaryAside).toBeVisible();
    await expect(primaryAside).toHaveAttribute("data-rail", "false");

    await page.screenshot({
      path: "../../docs/nav/screens/01-home-expanded.png",
    });

    // (a) Click Sales: primary collapses to rail, Sales secondary sidebar appears
    const salesLink = primaryAside.getByRole("link", { name: "Sales" });
    await salesLink.click();
    await page.waitForURL(/\/vouchers\?type=sales/i, { timeout: 15_000 });

    // Primary sidebar turns into rail
    await expect(primaryAside).toHaveAttribute("data-rail", "true");

    // Section secondary sidebar is mounted and visible
    const sectionAside = page.locator('aside[aria-label="Sales section"]');
    await expect(sectionAside).toBeVisible();
    await expect(sectionAside.getByText("Sales")).toBeVisible();
    await expect(sectionAside.getByText("Transactions")).toBeVisible();
    await expect(sectionAside.getByText("Customers & records")).toBeVisible();

    // Invoices is highlighted with aria-current="page"
    const invoicesLink = sectionAside.getByRole("link", { name: "Invoices" });
    await expect(invoicesLink).toBeVisible();
    await expect(invoicesLink).toHaveAttribute("aria-current", "page");

    await page.screenshot({
      path: "../../docs/nav/screens/02-sales-secondary-1440x900.png",
    });

    // =========================================================================
    // 2. Deep-link reload on Purchases (b)
    // =========================================================================
    await page.goto(`${app}/vouchers?type=purchases`, {
      waitUntil: "networkidle",
    });
    const purchasesAside = page.locator(
      'aside[aria-label="Purchases section"]',
    );
    await expect(purchasesAside).toBeVisible();
    await expect(purchasesAside.getByText("Purchases")).toBeVisible();
    await expect(purchasesAside.getByText("Transactions")).toBeVisible();
    await expect(purchasesAside.getByText("Suppliers & records")).toBeVisible();

    const billsLink = purchasesAside.getByRole("link", { name: "Bills" });
    await expect(billsLink).toBeVisible();
    await expect(billsLink).toHaveAttribute("aria-current", "page");

    await page.screenshot({
      path: "../../docs/nav/screens/03-purchases-secondary.png",
    });

    // =========================================================================
    // 3. Inventory (inline accordion parent) (e)
    // =========================================================================
    // Navigate to /items directly
    await page.goto(`${app}/items`, { waitUntil: "networkidle" });
    // Section sidebar should not be visible for Inventory (it's inline, < 5 children)
    await expect(
      page.locator('aside[aria-label$="section"]'),
    ).toHaveCount(0);

    // =========================================================================
    // 4. Leaving to Banking restores expanded/rail saved preference (g)
    // =========================================================================
    await page.goto(`${app}/banking`, { waitUntil: "networkidle" });
    await expect(primaryAside).toHaveAttribute("data-rail", "false");
    await page.screenshot({
      path: "../../docs/nav/screens/04-banking-restored.png",
    });

    // =========================================================================
    // 5. Accounting secondary sidebar & Beginner mode (h)
    // =========================================================================
    await page.goto(`${app}/vouchers`, { waitUntil: "networkidle" });
    const acctAside = page.locator('aside[aria-label="Accounting section"]');
    await expect(acctAside).toBeVisible();
    await expect(acctAside.getByText("All transactions")).toBeVisible();
    await expect(acctAside.getByText("GST")).toBeVisible();

    await page.screenshot({
      path: "../../docs/nav/screens/05-accounting-secondary.png",
    });

    // Toggle Hide advanced
    const hideAdvBtn = primaryAside.getByRole("button", {
      name: /Hide advanced/i,
    });
    if (await hideAdvBtn.isVisible()) {
      await hideAdvBtn.click();
      // Accounting still uses secondary sidebar
      await expect(acctAside).toBeVisible();
      // Chart of accounts should now be hidden in beginner mode
      await expect(
        acctAside.getByRole("link", { name: "Chart of accounts" }),
      ).toHaveCount(0);
      // Toggle back to show advanced
      const showAdvBtn = primaryAside.getByRole("button", {
        name: /Show advanced/i,
      });
      if (await showAdvBtn.isVisible()) {
        await showAdvBtn.click();
      }
    }

    // =========================================================================
    // 6. Secondary sidebar collapse via ']' shortcut and flyout (f, j)
    // =========================================================================
    await page.goto(`${app}/vouchers?type=sales`, { waitUntil: "networkidle" });
    await expect(sectionAside).toBeVisible();

    // Press ']' to collapse secondary sidebar
    await page.keyboard.press("]");
    await expect(sectionAside).toHaveCount(0);

    // Hard reload preserves collapsed state
    await page.reload({ waitUntil: "networkidle" });
    await expect(sectionAside).toHaveCount(0);

    // Press ']' to expand secondary sidebar back
    await page.keyboard.press("]");
    await expect(sectionAside).toBeVisible();

    // =========================================================================
    // 7. Command Palette Ctrl K finding aliases (i)
    // =========================================================================
    await page.keyboard.press("Control+k");
    const cmdInput = page.getByRole("combobox", { name: /Search pages/i });
    await expect(cmdInput).toBeVisible();

    // Alias 1: 'payment receipts' finds 'Payments received'
    await cmdInput.fill("payment receipts");
    await expect(
      page.getByText("Sales › Payments received").first(),
    ).toBeVisible();

    // Alias 2: 'day book' finds 'All transactions'
    await cmdInput.fill("day book");
    await expect(
      page.getByText("Accounting › All transactions").first(),
    ).toBeVisible();

    // Alias 3: 'vendors' finds 'Suppliers'
    await cmdInput.fill("vendors");
    await expect(
      page.getByText("Purchases › Suppliers").first(),
    ).toBeVisible();

    await page.screenshot({
      path: "../../docs/nav/screens/06-command-search-aliases.png",
    });
    await page.keyboard.press("Escape");

    // =========================================================================
    // 8. Settings mode & search filter (Defect 7.1)
    // =========================================================================
    await primaryAside.getByRole("link", { name: "Settings" }).click();
    await page.waitForURL(/\/settings\/profile/i, { timeout: 15_000 });
    const settingsAside = page.locator(
      'aside[aria-label="Settings navigation"]',
    );
    await expect(settingsAside).toBeVisible();

    const settingsSearch = settingsAside.getByPlaceholder("Search settings");
    await expect(settingsSearch).toBeVisible();
    await settingsSearch.fill("profile");
    await expect(
      settingsAside.getByRole("link", { name: "Business profile" }),
    ).toBeVisible();

    await page.screenshot({
      path: "../../docs/nav/screens/07-settings-secondary.png",
    });

    // =========================================================================
    // 9. Axe accessibility scan on shell landmarks (k)
    // =========================================================================
    const axe = await new AxeBuilder({ page })
      .include('aside[aria-label="Primary navigation"]')
      .include('aside[aria-label="Settings navigation"]')
      .disableRules(["color-contrast"])
      .analyze();
    expect(axe.violations).toEqual([]);

    // =========================================================================
    // 10. Mobile 390x844 Drill-down Drawer (m)
    // =========================================================================
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${app}/`, { waitUntil: "networkidle" });

    // Open mobile drawer
    await page.getByRole("button", { name: "Open navigation menu" }).click();

    const mobileDrawer = page.locator('[role="dialog"]');
    await expect(mobileDrawer).toBeVisible();

    // In mobile drawer, secondary parent "Sales" has drilldown chevron
    const mobileSalesBtn = mobileDrawer.getByRole("button", { name: "Sales" });
    await expect(mobileSalesBtn).toBeVisible();
    await mobileSalesBtn.click();

    // Drawer switches to drilldown view with "Back" button
    const backBtn = mobileDrawer.getByRole("button", { name: /Back|Sales/i });
    await expect(backBtn).toBeVisible();
    await expect(mobileDrawer.getByRole("link", { name: "Invoices" })).toBeVisible();
    await expect(mobileDrawer.getByRole("link", { name: "Credit notes" })).toBeVisible();

    await page.screenshot({
      path: "../../docs/nav/screens/08-mobile-drilldown.png",
    });

    // Clicking Back returns to main primary list
    await backBtn.click();
    await expect(mobileDrawer.getByRole("link", { name: "Home" })).toBeVisible();

    // Ensure zero runtime console errors
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
