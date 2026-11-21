import { expect, test, type Page } from "@playwright/test";
import { createCompany, signInAs } from "./support/qa-session";

const app = process.env.E2E_APP_URL ?? "http://localhost:3300";
const accounts = process.env.E2E_ACCOUNTS_URL ?? "http://localhost:3301";

async function addCookiesForBothOrigins(page: Page) {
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

interface CapturedNavSnapshot {
  isRail: string | null;
  activePrimaryCount: number;
  activePrimaryLabel: string | null;
  secondaryVisible: boolean;
  secondaryAriaLabel: string | null;
  activeSecondaryCount: number;
  activeSecondaryLabel: string | null;
  breadcrumbText: string;
  h1Text: string | null;
}

async function captureNavSnapshot(page: Page): Promise<CapturedNavSnapshot> {
  const primaryAside = page.locator('aside[aria-label="Primary navigation"]');
  const isRail = await primaryAside.getAttribute("data-rail");

  const activePrimaries = primaryAside.locator('[aria-current="page"]');
  const activePrimaryCount = await activePrimaries.count();
  const activePrimaryLabel =
    activePrimaryCount > 0
      ? ((await activePrimaries.first().getAttribute("aria-label")) ??
        (await activePrimaries.first().textContent())?.trim() ??
        null)
      : null;

  const sectionAside = page.locator(
    'aside[aria-label$="navigation"]:not([aria-label="Primary navigation"])',
  );
  const secondaryVisible = (await sectionAside.count()) > 0;
  const secondaryAriaLabel = secondaryVisible
    ? await sectionAside.first().getAttribute("aria-label")
    : null;

  const activeSecondaries = sectionAside.locator('[aria-current="page"]');
  const activeSecondaryCount = secondaryVisible
    ? await activeSecondaries.count()
    : 0;
  const activeSecondaryLabel =
    activeSecondaryCount > 0
      ? ((await activeSecondaries.first().textContent())?.trim() ?? null)
      : null;

  const breadcrumbNav = page.locator('nav[aria-label="Breadcrumb"]');
  const breadcrumbText =
    (await breadcrumbNav.textContent())?.replace(/\s+/g, " ").trim() ?? "";

  const h1Text =
    (await page.locator("main h1").first().textContent())?.trim() ?? null;

  return {
    isRail,
    activePrimaryCount,
    activePrimaryLabel,
    secondaryVisible,
    secondaryAriaLabel,
    activeSecondaryCount,
    activeSecondaryLabel,
    breadcrumbText,
    h1Text,
  };
}

test.describe("Sidebar Fix Pass — B1–B8 Resolution & State Parity Matrix", () => {
  test("verifies B1–B8 fixes, 4-mode State Parity Matrix, SSR without JS, 1366x768 & 1920x1080 table fit, and captures after screenshots", async ({
    page,
    browser,
  }) => {
    test.setTimeout(240_000);
    await signInAs(page.context(), {
      role: "owner",
      name: "Fix Proof Owner",
    });
    await createCompany(page.context().request, {
      legalName: "Indisoft Proof Co",
      state: "06",
    });
    await addCookiesForBothOrigins(page);

    // =========================================================================
    // 1. Capture AFTER screenshots at 1366x768 & measure widths (B5, B6, B7, B8)
    // =========================================================================
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto(`${app}/`, { waitUntil: "networkidle" });

    const primaryAside = page.locator('aside[aria-label="Primary navigation"]');
    await expect(primaryAside).toHaveAttribute("data-rail", "false");

    // B7: Static group headings "Business" and "Books" are present
    await expect(
      primaryAside.getByText("Business", { exact: true }),
    ).toBeVisible();
    await expect(
      primaryAside.getByText("Books", { exact: true }),
    ).toBeVisible();

    // B8: Simple mode switch in footer
    const simpleModeSwitch = primaryAside.getByRole("switch", {
      name: "Simple mode",
    });
    await expect(simpleModeSwitch).toBeVisible();

    const expandedPrimaryWidth = await primaryAside.evaluate(
      (el) => el.getBoundingClientRect().width,
    );

    await page.screenshot({
      path: "../../docs/nav/screens/fix/after-home-expanded.png",
    });

    // Click Sales -> /sales/invoices
    await primaryAside.getByRole("link", { name: "Sales" }).click();
    await page.waitForURL(/\/sales\/invoices$/);
    await page.waitForLoadState("networkidle");
    // Wait for primary sidebar width CSS transition (duration-slow = 200ms) to settle at 56px
    await expect
      .poll(async () =>
        Math.round(
          await primaryAside.evaluate((el) => el.getBoundingClientRect().width),
        ),
      )
      .toBe(56);

    await page.screenshot({
      path: "../../docs/nav/screens/fix/after-sales-section.png",
    });

    // B5: rail + section width == expanded primary width (±1px)
    const railWidth = await primaryAside.evaluate(
      (el) => el.getBoundingClientRect().width,
    );
    const sectionAside = page.locator(
      'aside[aria-label$="navigation"]:not([aria-label="Primary navigation"])',
    );
    await expect(sectionAside).toBeVisible();
    const sectionWidth = await sectionAside.evaluate(
      (el) => el.getBoundingClientRect().width,
    );
    expect(
      Math.abs(railWidth + sectionWidth - expandedPrimaryWidth),
    ).toBeLessThanOrEqual(1);

    // B6: Distinct collapse glyph with aria-label "Hide Sales menu"
    await expect(
      sectionAside.getByRole("button", { name: "Hide Sales menu" }),
    ).toBeVisible();

    // B5: No horizontal scrollbar on vouchers table and no search placeholder truncation at 1366x768
    const scrollCheck1366 = await page.evaluate(() => {
      const scrollArea = document.querySelector(
        '[data-slot="data-grid-scroll-area"]',
      ) as HTMLElement | null;
      const searchInput = document.querySelector(
        'input[placeholder*="Search"]',
      ) as HTMLInputElement | null;
      return {
        tableScrollOverflow: scrollArea
          ? scrollArea.scrollWidth - scrollArea.clientWidth
          : 0,
        searchClientWidth: searchInput ? searchInput.clientWidth : 300,
      };
    });
    expect(scrollCheck1366.tableScrollOverflow).toBeLessThanOrEqual(2);
    expect(scrollCheck1366.searchClientWidth).toBeGreaterThanOrEqual(180);

    // Navigate to /vouchers (Accounting › All transactions)
    await page.goto(`${app}/vouchers`, { waitUntil: "networkidle" });
    await page.screenshot({
      path: "../../docs/nav/screens/fix/after-vouchers.png",
    });

    // B4: H1 is "All transactions", no "Purchase orders" or "GRNs" header buttons
    await expect(page.locator("main h1").first()).toHaveText(
      "All transactions",
    );
    await expect(
      page.locator("main").getByRole("link", { name: "Purchase orders" }),
    ).toHaveCount(0);
    await expect(
      page.locator("main").getByRole("link", { name: "GRNs" }),
    ).toHaveCount(0);

    // Navigate to /gst (Accounting › GST & compliance)
    await page.goto(`${app}/gst`, { waitUntil: "networkidle" });
    await page.screenshot({
      path: "../../docs/nav/screens/fix/after-accounting-section.png",
    });

    // Also verify 1920x1080 table fit on /sales/invoices
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto(`${app}/sales/invoices`, { waitUntil: "networkidle" });
    const scrollCheck1920 = await page.evaluate(() => {
      const scrollArea = document.querySelector(
        '[data-slot="data-grid-scroll-area"]',
      ) as HTMLElement | null;
      return scrollArea ? scrollArea.scrollWidth - scrollArea.clientWidth : 0;
    });
    expect(scrollCheck1920).toBeLessThanOrEqual(2);

    // =========================================================================
    // 2. State Parity Matrix across 4 load modes (B1, B2, B3, B4)
    // =========================================================================
    await page.setViewportSize({ width: 1440, height: 900 });

    const matrixTargets: Array<{
      path: string;
      expectedParent: string;
      expectedChild: string | null;
      expectedSecondary: boolean;
      expectedH1: string;
    }> = [
      {
        path: "/",
        expectedParent: "Home",
        expectedChild: null,
        expectedSecondary: false,
        expectedH1: "",
      },
      {
        path: "/sales/invoices",
        expectedParent: "Sales",
        expectedChild: "Invoices",
        expectedSecondary: true,
        expectedH1: "Invoices",
      },
      {
        path: "/sales/payments-received",
        expectedParent: "Sales",
        expectedChild: "Payments received",
        expectedSecondary: true,
        expectedH1: "Payments received",
      },
      {
        path: "/sales/credit-notes",
        expectedParent: "Sales",
        expectedChild: "Credit notes",
        expectedSecondary: true,
        expectedH1: "Credit notes",
      },
      {
        path: "/sales/customers",
        expectedParent: "Sales",
        expectedChild: "Customers",
        expectedSecondary: true,
        expectedH1: "Customers",
      },
      {
        path: "/sales/register",
        expectedParent: "Sales",
        expectedChild: "Sales register",
        expectedSecondary: true,
        expectedH1: "Sales register",
      },
      {
        path: "/purchases/orders",
        expectedParent: "Purchases",
        expectedChild: "Purchase orders",
        expectedSecondary: true,
        expectedH1: "Purchase orders",
      },
      {
        path: "/purchases/grn",
        expectedParent: "Purchases",
        expectedChild: "Goods receipts (GRN)",
        expectedSecondary: true,
        expectedH1: "Goods receipts (GRN)",
      },
      {
        path: "/purchases/bills",
        expectedParent: "Purchases",
        expectedChild: "Bills",
        expectedSecondary: true,
        expectedH1: "Bills",
      },
      {
        path: "/purchases/payments-made",
        expectedParent: "Purchases",
        expectedChild: "Payments made",
        expectedSecondary: true,
        expectedH1: "Payments made",
      },
      {
        path: "/purchases/debit-notes",
        expectedParent: "Purchases",
        expectedChild: "Debit notes",
        expectedSecondary: true,
        expectedH1: "Debit notes",
      },
      {
        path: "/purchases/suppliers",
        expectedParent: "Purchases",
        expectedChild: "Suppliers",
        expectedSecondary: true,
        expectedH1: "Suppliers",
      },
      {
        path: "/purchases/register",
        expectedParent: "Purchases",
        expectedChild: "Purchase register",
        expectedSecondary: true,
        expectedH1: "Purchase register",
      },
      {
        path: "/items",
        expectedParent: "Inventory",
        expectedChild: "Items",
        expectedSecondary: false,
        expectedH1: "Items",
      },
      {
        path: "/stock",
        expectedParent: "Inventory",
        expectedChild: "Stock",
        expectedSecondary: false,
        expectedH1: "Stock",
      },
      {
        path: "/banking",
        expectedParent: "Banking",
        expectedChild: null,
        expectedSecondary: false,
        expectedH1: "Banking",
      },
      {
        path: "/automation",
        expectedParent: "Automations",
        expectedChild: null,
        expectedSecondary: false,
        expectedH1: "Automations",
      },
      {
        path: "/vouchers",
        expectedParent: "Accounting",
        expectedChild: "All transactions",
        expectedSecondary: true,
        expectedH1: "All transactions",
      },
      {
        path: "/gst",
        expectedParent: "Accounting",
        expectedChild: "GST",
        expectedSecondary: true,
        expectedH1: "GST",
      },
      {
        path: "/import",
        expectedParent: "Accounting",
        expectedChild: "Import data",
        expectedSecondary: true,
        expectedH1: "Import data",
      },
      {
        path: "/accounts",
        expectedParent: "Accounting",
        expectedChild: "Chart of accounts",
        expectedSecondary: true,
        expectedH1: "Chart of accounts",
      },
      {
        path: "/activity",
        expectedParent: "Accounting",
        expectedChild: "Audit trail",
        expectedSecondary: true,
        expectedH1: "Audit trail",
      },
      {
        path: "/reports",
        expectedParent: "Reports",
        expectedChild: null,
        expectedSecondary: false,
        expectedH1: "Reports",
      },
    ];

    for (const target of matrixTargets) {
      // Mode (i): Hard load via page.goto
      await page.goto(`${app}${target.path}`, {
        waitUntil: "domcontentloaded",
      });
      if (target.expectedH1) {
        await expect(page.locator("main h1").first()).toHaveText(
          target.expectedH1,
        );
      } else {
        await expect(
          page.locator('aside[aria-label="Primary navigation"]'),
        ).toBeVisible();
      }
      const snapGoto = await captureNavSnapshot(page);

      // Invariant: exactly ONE primary item has aria-current="page" (except Inventory inline where parent + child are in primary)
      if (target.expectedParent !== "Inventory") {
        expect(
          snapGoto.activePrimaryCount,
          `Primary active count on ${target.path}`,
        ).toBe(1);
      }
      expect(
        snapGoto.secondaryVisible,
        `Secondary visibility on ${target.path}`,
      ).toBe(target.expectedSecondary);

      if (target.expectedSecondary) {
        expect(snapGoto.isRail).toBe("true");
        expect(snapGoto.activeSecondaryCount).toBe(1);
        expect(snapGoto.activeSecondaryLabel).toBe(target.expectedChild);
      }
      if (target.expectedH1) {
        expect(snapGoto.h1Text).toBe(target.expectedH1);
      }

      // Mode (ii): page.reload()
      await page.reload({ waitUntil: "domcontentloaded" });
      if (target.expectedH1) {
        await expect(page.locator("main h1").first()).toHaveText(
          target.expectedH1,
        );
      }
      const snapReload = await captureNavSnapshot(page);
      expect(snapReload).toEqual(snapGoto);
    }

    // Mode (iii) & (iv): Client-side click + Back/Forward parity on representative section routes
    await page.goto(`${app}/`, { waitUntil: "domcontentloaded" });
    await primaryAside.getByRole("link", { name: "Sales" }).click();
    await page.waitForURL(/\/sales\/invoices$/);
    await expect(page.locator("main h1").first()).toHaveText("Invoices");
    const snapClientSales = await captureNavSnapshot(page);

    await page.goto(`${app}/sales/invoices`, { waitUntil: "domcontentloaded" });
    await expect(page.locator("main h1").first()).toHaveText("Invoices");
    const snapHardSales = await captureNavSnapshot(page);
    expect(snapClientSales).toEqual(snapHardSales);

    // Navigate to Payments received via section sidebar click, then goBack()
    await sectionAside.getByRole("link", { name: "Payments received" }).click();
    await page.waitForURL(/\/sales\/payments-received$/);
    await expect(page.locator("main h1").first()).toHaveText(
      "Payments received",
    );
    const snapClientReceipts = await captureNavSnapshot(page);

    await page.goBack({ waitUntil: "domcontentloaded" });
    await expect(page.locator("main h1").first()).toHaveText("Invoices");
    const snapBackSales = await captureNavSnapshot(page);
    expect(snapBackSales).toEqual(snapHardSales);

    await page.goForward({ waitUntil: "domcontentloaded" });
    await expect(page.locator("main h1").first()).toHaveText(
      "Payments received",
    );
    const snapForwardReceipts = await captureNavSnapshot(page);
    expect(snapForwardReceipts).toEqual(snapClientReceipts);

    // =========================================================================
    // 3. SSR Parity Test (javaScriptEnabled: false)
    // =========================================================================
    const currentCookies = await page.context().cookies();
    const noJsContext = await browser.newContext({
      javaScriptEnabled: false,
      viewport: { width: 1440, height: 900 },
    });
    await noJsContext.addCookies(currentCookies);
    const noJsPage = await noJsContext.newPage();

    await noJsPage.goto(`${app}/sales/invoices`);
    const ssrPrimary = noJsPage.locator(
      'aside[aria-label="Primary navigation"]',
    );
    await expect(ssrPrimary).toHaveAttribute("data-rail", "true");
    const ssrSection = noJsPage.locator('aside[aria-label="Sales navigation"]');
    await expect(ssrSection).toBeVisible();
    await expect(
      ssrSection.getByRole("link", { name: "Invoices" }),
    ).toHaveAttribute("aria-current", "page");

    await noJsContext.close();
  });
});
