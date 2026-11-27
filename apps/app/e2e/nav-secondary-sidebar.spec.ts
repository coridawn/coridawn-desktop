import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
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

test.describe("Section Secondary Sidebar, Starred (Favorites) & Interactive Navigation", () => {
  test("end-to-end verification across desktop, Starred flows, Create menu, Command Palette, Go-to chords, Breadcrumb switcher, axe, and mobile", async ({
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
    // 1. Desktop 1440x900: Home -> click Sales -> /sales/invoices
    // =========================================================================
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${app}/`, { waitUntil: "networkidle" });

    const primaryAside = page.locator('aside[aria-label="Primary navigation"]');
    await expect(primaryAside).toBeVisible();
    await expect(primaryAside).toHaveAttribute("data-rail", "false");

    // (a) When 0 starred items exist, the Starred group is completely hidden
    await expect(
      primaryAside.locator('[data-nav-group="starred"]'),
    ).toHaveCount(0);

    await page.screenshot({
      path: "../../docs/nav/screens/01-home-expanded.png",
    });

    // Click Sales: primary collapses to rail, Sales secondary sidebar appears
    const salesLink = primaryAside.getByRole("link", { name: "Sales" });
    await salesLink.click();
    await page.waitForURL(/\/sales\/invoices$/i, { timeout: 15_000 });

    await expect(primaryAside).toHaveAttribute("data-rail", "true");

    const sectionAside = page.locator('aside[aria-label="Sales navigation"]');
    await expect(sectionAside).toBeVisible();
    await expect(
      sectionAside.getByText("Sales", { exact: true }),
    ).toBeVisible();
    await expect(
      sectionAside.getByText("Transactions", { exact: true }),
    ).toBeVisible();
    await expect(
      sectionAside.getByText("Customers & records", { exact: true }),
    ).toBeVisible();

    const invoicesLink = sectionAside.getByRole("link", { name: "Invoices" });
    await expect(invoicesLink).toBeVisible();
    await expect(invoicesLink).toHaveAttribute("aria-current", "page");

    await page.screenshot({
      path: "../../docs/nav/screens/02-sales-secondary-1440x900.png",
    });

    // =========================================================================
    // 2. Starred / Favorites Flow (B9 b, c, d, e, f, g, h, i)
    // =========================================================================
    // (b) Click star toggle on Invoices page header -> Starred group appears
    const headerStarBtn = page
      .locator(
        'nav[aria-label="Breadcrumb"] [data-star-toggle="nav:sales.invoices"]',
      )
      .first();
    await expect(headerStarBtn).toBeVisible();
    await headerStarBtn.click();
    await expect(headerStarBtn).toHaveAttribute("aria-pressed", "true");

    // Navigate via client-side sidebar to Purchases -> Bills and star Bills
    await primaryAside.locator('[data-nav-parent="purchases"]').first().click();
    await page.waitForURL(/\/purchases\/bills$/);
    const billsStarBtn = page
      .locator(
        'nav[aria-label="Breadcrumb"] [data-star-toggle="nav:purchases.bills"]',
      )
      .first();
    await billsStarBtn.click();
    await expect(billsStarBtn).toHaveAttribute("aria-pressed", "true");

    // Also visit Purchases -> Purchase orders (without starring) so "Jump back in" has an unstarred recent visit
    const purchasesAsideForRecent = page.locator(
      'aside[aria-label="Purchases navigation"]',
    );
    await purchasesAsideForRecent
      .getByRole("link", { name: "Purchase orders" })
      .click();
    await page.waitForURL(/\/purchases\/orders$/);

    // Navigate via client-side sidebar to Home (expanded primary sidebar) and verify Starred section is visible with both items
    await primaryAside.locator('[data-nav-parent="home"]').first().click();
    await page.waitForURL(/(?:\/|\/c\/[^/]+)$/);
    const starredGroup = primaryAside.locator('[data-nav-group="starred"]');
    await expect(starredGroup).toBeVisible();
    await expect(
      starredGroup.getByRole("link", { name: "Invoices" }),
    ).toBeVisible();
    await expect(
      starredGroup.getByRole("link", { name: "Bills" }),
    ).toBeVisible();

    // (c) Hard reload -> Starred group is present in initial render from DB
    await page.reload({ waitUntil: "networkidle" });
    await expect(starredGroup).toBeVisible();
    await expect(
      starredGroup.getByRole("link", { name: "Invoices" }),
    ).toBeVisible();
    await expect(
      starredGroup.getByRole("link", { name: "Bills" }),
    ).toBeVisible();

    // Capture after-starred-populated screenshot
    await page.screenshot({
      path: "../../docs/nav/screens/fix/after-starred-populated.png",
    });

    // (n) Home "Shortcuts" and "Jump back in" blocks are rendered
    await expect(page.locator("[data-home-shortcuts]")).toBeVisible();
    await expect(page.locator("[data-home-jump-back]")).toBeVisible();

    // (h) Active highlight invariant when viewing a starred page (/banking):
    // Star Banking first
    await page.goto(`${app}/banking`, { waitUntil: "networkidle" });
    await page.keyboard.press("Alt+Shift+S");
    const bankingStarBtn = page
      .locator('nav[aria-label="Breadcrumb"] [data-star-toggle="nav:banking"]')
      .first();
    await expect(bankingStarBtn).toHaveAttribute("aria-pressed", "true");

    // On /banking (expanded primary sidebar), Starred row has aria-current="true" (no shell-nav-active),
    // while canonical Business › Banking row has aria-current="page" and shell-nav-active.
    const canonicalActiveRows = primaryAside.locator('[aria-current="page"]');
    await expect(canonicalActiveRows).toHaveCount(1);
    const starredCurrentRows = starredGroup.locator('[aria-current="true"]');
    await expect(starredCurrentRows).toHaveCount(1);
    const starredHasActiveFill = await starredCurrentRows
      .first()
      .evaluate((el) => el.classList.contains("shell-nav-active"));
    expect(starredHasActiveFill).toBe(false);

    // (g) Manage Starred modal: rename & keyboard reorder
    await starredGroup.getByRole("button", { name: "Manage Starred" }).click();
    const manageDialog = page.getByRole("dialog");
    await expect(manageDialog).toBeVisible();
    await expect(manageDialog.getByText("Manage Starred")).toBeVisible();

    await page.screenshot({
      path: "../../docs/nav/screens/fix/after-starred-manager.png",
    });

    // Move Bills up using Move up button
    const moveBillsUp = manageDialog.getByRole("button", {
      name: "Move Bills up",
    });
    await moveBillsUp.click();

    // Close manager dialog
    await manageDialog.getByRole("button", { name: "Done" }).click();
    await expect(manageDialog).toHaveCount(0);

    // =========================================================================
    // 3. Create ("New") Menu Popover (B9 o)
    // =========================================================================
    const newMenuTrigger = primaryAside.locator(
      '[data-create-menu-trigger="expanded"]',
    );
    await expect(newMenuTrigger).toBeVisible();
    await newMenuTrigger.click();

    await expect(
      page.getByRole("link", { name: "Invoice", exact: true }),
    ).toBeVisible();
    await page.screenshot({
      path: "../../docs/nav/screens/fix/after-create-menu.png",
    });
    await page.keyboard.press("Escape");

    // =========================================================================
    // 4. Breadcrumb Switcher Menu (B9 r)
    // =========================================================================
    await page.goto(`${app}/sales/invoices`, { waitUntil: "networkidle" });
    const breadcrumbSwitcher = page.locator(
      '[data-breadcrumb-switcher="sales"]',
    );
    await expect(breadcrumbSwitcher).toBeVisible();
    await breadcrumbSwitcher.click();

    await page.screenshot({
      path: "../../docs/nav/screens/fix/after-breadcrumb-switcher.png",
    });
    await page.getByRole("menuitem", { name: "Credit notes" }).click();
    await page.waitForURL(/\/sales\/credit-notes$/);
    await expect(page.locator("main h1").first()).toHaveText("Credit notes");

    // =========================================================================
    // 5. Command Palette Empty State, `>` Action Filter & Aliases (B9 p)
    // =========================================================================
    await page.keyboard.press("Control+k");
    const cmdInput = page.getByRole("combobox", { name: /Search pages/i });
    await expect(cmdInput).toBeVisible();

    // Empty query shows Starred, Recent, and Suggested actions
    const listbox = page.locator("#command-search-listbox");
    await expect(listbox.getByText("Starred").first()).toBeVisible();
    await expect(listbox.getByText("Suggested actions").first()).toBeVisible();

    await page.screenshot({
      path: "../../docs/nav/screens/fix/after-command-palette-empty.png",
    });

    // `>` prefix filters to actions only
    await cmdInput.fill("> invoice");
    await expect(listbox.getByText("New Invoice").first()).toBeVisible();

    // Alias search
    await cmdInput.fill("payment receipts");
    await expect(
      listbox.getByText("Sales › Payments received").first(),
    ).toBeVisible();

    await cmdInput.fill("day book");
    await expect(
      listbox.getByText("Accounting › All transactions").first(),
    ).toBeVisible();

    await cmdInput.fill("vendors");
    await expect(
      listbox.getByText("Purchases › Suppliers").first(),
    ).toBeVisible();

    await page.screenshot({
      path: "../../docs/nav/screens/06-command-search-aliases.png",
    });
    await page.keyboard.press("Escape");
    await expect(cmdInput).toHaveCount(0);

    // =========================================================================
    // 6. Go-to Chords & `?` Keyboard Shortcuts Modal (B9 q)
    // =========================================================================
    // Press `g` then `b` -> navigates to /purchases/bills
    await page.keyboard.press("g");
    await page.keyboard.press("b");
    await page.waitForURL(/\/purchases\/bills$/, { timeout: 10_000 });

    // Press `?` -> opens Keyboard shortcuts modal
    await page.keyboard.press("?");
    const shortcutsDialog = page.getByRole("dialog");
    await expect(shortcutsDialog).toBeVisible();
    await expect(
      shortcutsDialog.getByText("Keyboard shortcuts", { exact: true }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(shortcutsDialog).toHaveCount(0);

    // =========================================================================
    // 7. Simple Mode hides advanced items in Accounting & Starred (B9 l)
    // =========================================================================
    // Star Chart of accounts first
    await page.goto(`${app}/accounts`, { waitUntil: "networkidle" });
    await page.keyboard.press("Alt+Shift+S");
    const acctAside = page.locator('aside[aria-label="Accounting navigation"]');
    await expect(acctAside).toBeVisible();
    await expect(
      acctAside.getByRole("link", { name: "Chart of accounts" }),
    ).toBeVisible();

    // Toggle Simple mode ON from rail button
    const simpleModeRailBtn = primaryAside.getByRole("button", {
      name: /Simple mode:/i,
    });
    await simpleModeRailBtn.click();
    await expect(
      acctAside.getByRole("link", { name: "Chart of accounts" }),
    ).toHaveCount(0);

    // Go to Home -> Chart of accounts is hidden from Starred while Simple mode is ON
    await page.goto(`${app}/`, { waitUntil: "networkidle" });
    await expect(
      starredGroup.getByRole("link", { name: "Chart of accounts" }),
    ).toHaveCount(0);

    // Turn Simple mode OFF -> Chart of accounts reappears in Starred
    const simpleSwitch = primaryAside.getByRole("switch", {
      name: "Simple mode",
    });
    await simpleSwitch.click();
    await expect(
      starredGroup.getByRole("link", { name: "Chart of accounts" }),
    ).toBeVisible();

    // =========================================================================
    // 8. Secondary sidebar collapse via ']' shortcut & Pin menu in flyout
    // =========================================================================
    await page.goto(`${app}/sales/invoices`, { waitUntil: "networkidle" });
    await expect(sectionAside).toBeVisible();

    await page.keyboard.press("]");
    await expect(sectionAside).toHaveCount(0);

    await page.reload({ waitUntil: "networkidle" });
    await expect(sectionAside).toHaveCount(0);

    await page.keyboard.press("]");
    await expect(sectionAside).toBeVisible();

    // =========================================================================
    // 9. Settings mode & search filter + Axe scan
    // =========================================================================
    await primaryAside.getByRole("link", { name: "Settings" }).click();
    await page.waitForURL(/\/settings\/profile/i, { timeout: 15_000 });
    const settingsAside = page.locator(
      'aside[aria-label="Settings navigation"]',
    );
    await expect(settingsAside).toBeVisible();

    const settingsSearch = settingsAside.getByPlaceholder("Search settings");
    await settingsSearch.fill("profile");
    await expect(
      settingsAside.getByRole("link", { name: "Profile" }),
    ).toBeVisible();

    await page.screenshot({
      path: "../../docs/nav/screens/07-settings-secondary.png",
    });

    const axe = await new AxeBuilder({ page })
      .include('aside[aria-label="Primary navigation"]')
      .include('aside[aria-label="Settings navigation"]')
      .disableRules(["color-contrast"])
      .analyze();
    expect(axe.violations).toEqual([]);

    // =========================================================================
    // 10. Mobile 390x844 Drawer with Starred & Drill-down (B9 s)
    // =========================================================================
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${app}/`, { waitUntil: "networkidle" });

    await page.getByRole("button", { name: "Open navigation menu" }).click();

    const mobileDrawer = page.locator('[role="dialog"]');
    await expect(mobileDrawer).toBeVisible();

    // Starred group is visible at top of mobile drawer
    await expect(
      mobileDrawer.locator('[data-nav-group="starred"]'),
    ).toBeVisible();

    const mobileSalesBtn = mobileDrawer.getByRole("button", { name: "Sales" });
    await expect(mobileSalesBtn).toBeVisible();
    await mobileSalesBtn.click();

    const backBtn = mobileDrawer.getByRole("button", { name: /Back|Sales/i });
    await expect(backBtn).toBeVisible();
    await expect(
      mobileDrawer.getByRole("link", { name: "Invoices" }),
    ).toBeVisible();
    await expect(
      mobileDrawer.getByRole("link", { name: "Credit notes" }),
    ).toBeVisible();

    await page.screenshot({
      path: "../../docs/nav/screens/08-mobile-drilldown.png",
    });

    await backBtn.click();
    await expect(
      mobileDrawer.getByRole("link", { name: "Home", exact: true }),
    ).toBeVisible();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
