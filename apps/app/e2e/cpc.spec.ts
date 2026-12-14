import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import { createCompany, signInAs } from "./support/qa-session";

const app = process.env.E2E_APP_URL ?? "http://localhost:3300";
const accounts = process.env.E2E_ACCOUNTS_URL ?? "http://localhost:3301";
const screensDir = resolve(process.cwd(), "../../docs/cpc/screens");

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

test.describe("Cost Centres, Profit Centres & Management Accounting E2E", () => {
  test("verifies CPC-OFF parity, 3-step enablement wizard, all CPC workspaces & reports, and responsive layouts with zero console/page errors", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    mkdirSync(screensDir, { recursive: true });

    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      const text = msg.text();
      if (msg.type() === "error" || /hydrat/i.test(text)) {
        consoleErrors.push(text);
      }
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });

    await signInAs(page.context(), {
      role: "owner",
      name: "CPC QA Owner",
    });
    await createCompany(page.context().request, {
      legalName: "CPC Manufacturing QA Co",
      state: "27",
    });
    await addCookiesForBothOrigins(page);

    // =========================================================================
    // 1. CPC-OFF PARITY (Desktop 1440x900)
    // =========================================================================
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${app}/vouchers`, { waitUntil: "networkidle" });

    const acctAside = page.locator('aside[aria-label="Accounting navigation"]');
    await expect(acctAside).toBeVisible();
    await expect(
      acctAside.getByRole("link", { name: "All transactions" }),
    ).toBeVisible();
    await expect(
      acctAside.getByRole("link", { name: "Chart of accounts" }),
    ).toBeVisible();

    await expect(
      acctAside.getByRole("link", { name: "Cost centres" }),
    ).toHaveCount(0);
    await expect(
      acctAside.getByRole("link", { name: "Profit centres" }),
    ).toHaveCount(0);
    await expect(acctAside.getByRole("link", { name: "Budgets" })).toHaveCount(
      0,
    );
    await expect(
      acctAside.getByRole("link", { name: "Cost allocation" }),
    ).toHaveCount(0);
    await expect(
      acctAside.getByRole("link", { name: "Needs allocation" }),
    ).toHaveCount(0);

    await page.screenshot({
      path: resolve(screensDir, "01-cpc-off-sidebar.png"),
    });

    // /reports must NOT list any CPC report when flag is OFF
    await page.goto(`${app}/reports`, { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: "Reports" })).toBeVisible();
    await expect(page.getByText("Cost centre summary")).toHaveCount(0);
    await expect(page.getByText("Profit centre P&L")).toHaveCount(0);
    await expect(page.getByText("CPC vs GL reconciliation")).toHaveCount(0);

    await page.screenshot({
      path: resolve(screensDir, "02-cpc-off-reports.png"),
    });

    // /vouchers/new must NOT render CPC controls when flag is OFF
    await page.goto(`${app}/vouchers/new?flow=adjustment`, {
      waitUntil: "networkidle",
    });
    await expect(page.getByText("Default cost centre...")).toHaveCount(0);
    await expect(page.getByText("Default profit centre...")).toHaveCount(0);

    await page.screenshot({
      path: resolve(screensDir, "03-cpc-off-voucher.png"),
    });

    // =========================================================================
    // 2. ENABLE CPC VIA 3-STEP SETUP WIZARD
    // =========================================================================
    await page.goto(`${app}/accounting/cost-centres/wizard`, {
      waitUntil: "networkidle",
    });
    await expect(
      page.getByRole("heading", { name: "Cost & profit centres setup" }),
    ).toBeVisible();

    await page.getByRole("button", { name: "Next", exact: true }).click();
    await page
      .getByRole("button", { name: /Manufacturing Production/ })
      .click();
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await page.getByRole("button", { name: "Finish & enable" }).click();

    await page.waitForURL(/\/accounting\/cost-centres$/, { timeout: 25_000 });
    await page.waitForLoadState("networkidle");

    // Verify Accounting sidebar now displays Cost & profit entries
    await expect(acctAside).toBeVisible();
    await expect(
      acctAside.getByRole("link", { name: "Cost centres" }),
    ).toBeVisible();
    await expect(
      acctAside.getByRole("link", { name: "Profit centres" }),
    ).toBeVisible();
    await expect(
      acctAside.getByRole("link", { name: "Budgets" }),
    ).toBeVisible();
    await expect(
      acctAside.getByRole("link", { name: "Cost allocation" }),
    ).toBeVisible();
    await expect(
      acctAside.getByRole("link", { name: "Needs allocation" }),
    ).toBeVisible();

    // Verify Manufacturing starter tree rendered on /accounting/cost-centres
    await expect(page.getByText("Production").first()).toBeVisible();
    await expect(page.getByText("Machining").first()).toBeVisible();
    await expect(page.getByText("Assembly").first()).toBeVisible();

    // Verify Polaris header layout across 1440px and 1280px (no flex-crush or vertical subtitle wrap)
    for (const width of [1440, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      const h1 = page.getByRole("heading", {
        name: "Cost centres",
        exact: true,
      });
      await expect(h1).toBeVisible();
      const desc = page.getByText(/Where did the money go\?/);
      await expect(desc).toBeVisible();
      const h1Box = await h1.boundingBox();
      const descBox = await desc.boundingBox();
      expect(h1Box?.width ?? 0).toBeGreaterThanOrEqual(80);
      expect(h1Box?.height ?? 999).toBeLessThanOrEqual(40);
      expect(descBox?.width ?? 0).toBeGreaterThanOrEqual(240);
      expect(descBox?.height ?? 999).toBeLessThanOrEqual(42);
      await expect(
        page.getByRole("button", { name: "New cost centre" }),
      ).toBeVisible();
    }
    await page.setViewportSize({ width: 1440, height: 900 });

    await page.screenshot({
      path: resolve(screensDir, "04-cost-centres-desktop.png"),
    });

    // =========================================================================
    // 3. CPC-ON WORKSPACES & REPORTS (Desktop 1440x900)
    // =========================================================================
    await acctAside.getByRole("link", { name: "Profit centres" }).click();
    await page.waitForURL(/\/accounting\/profit-centres$/, { timeout: 15_000 });
    await page.waitForLoadState("networkidle");
    await expect(page.getByText("Manufacturing Plant 1").first()).toBeVisible();
    await expect(page.getByText("Unassigned").first()).toBeVisible();

    await page.screenshot({
      path: resolve(screensDir, "05-profit-centres-desktop.png"),
    });

    await acctAside.getByRole("link", { name: "Budgets" }).click();
    await page.waitForURL(/\/accounting\/budgets$/, { timeout: 15_000 });
    await page.waitForLoadState("networkidle");
    await expect(
      page.getByRole("heading", { name: /^Budgets$/ }),
    ).toBeVisible();

    await page.screenshot({
      path: resolve(screensDir, "06-budgets-desktop.png"),
    });

    await acctAside.getByRole("link", { name: "Cost allocation" }).click();
    await page.waitForURL(/\/accounting\/cost-allocation$/, {
      timeout: 15_000,
    });
    await page.waitForLoadState("networkidle");
    await expect(
      page.getByRole("heading", { name: /^Cost allocation$/ }),
    ).toBeVisible();

    await page.screenshot({
      path: resolve(screensDir, "07-allocations-desktop.png"),
    });

    // /reports now includes Cost & Profit Centres catalogue
    await page.goto(`${app}/reports`, { waitUntil: "networkidle" });
    await expect(page.getByText("Cost centre summary").first()).toBeVisible();
    await expect(page.getByText("Profit centre P&L").first()).toBeVisible();
    await expect(
      page.getByText("CPC vs GL reconciliation").first(),
    ).toBeVisible();

    // Unified CPC financial reports suite
    await page.goto(`${app}/reports/cost-profit-centres`, {
      waitUntil: "networkidle",
    });
    await expect(
      page.getByRole("heading", {
        name: "Cost & profit centre reports",
        exact: true,
      }),
    ).toBeVisible();
    await page.screenshot({
      path: resolve(screensDir, "08b-cpc-reports-suite.png"),
    });

    // Needs Allocation exception queue
    await page.goto(`${app}/reports/needs-allocation`, {
      waitUntil: "networkidle",
    });
    await expect(
      page.getByRole("heading", { name: /Needs allocation/i }),
    ).toBeVisible();

    // Cost Centre Summary report
    await page.goto(`${app}/reports/cc-summary`, { waitUntil: "networkidle" });
    await expect(
      page.getByRole("heading", { name: "Cost centre summary", exact: true }),
    ).toBeVisible();

    // GL Reconciliation report (empty books balance at 0.00 diff)
    await page.goto(`${app}/reports/cpc-gl-reconciliation`, {
      waitUntil: "networkidle",
    });
    await expect(
      page.getByRole("heading", { name: /CPC vs GL/i }).first(),
    ).toBeVisible();
    await expect(page.getByText(/Balanced/i).first()).toBeVisible();

    await page.screenshot({
      path: resolve(screensDir, "08-cpc-reports-desktop.png"),
    });

    // =========================================================================
    // 4. RESPONSIVE CHECKS (Tablet 1024x768 & Mobile 390x844)
    // =========================================================================
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.goto(`${app}/accounting/cost-centres`, {
      waitUntil: "networkidle",
    });
    await expect(page.getByText("Production").first()).toBeVisible();
    const h1TabletBox = await page
      .getByRole("heading", { name: "Cost centres", exact: true })
      .boundingBox();
    expect(h1TabletBox?.width ?? 0).toBeGreaterThanOrEqual(80);
    expect(h1TabletBox?.height ?? 999).toBeLessThanOrEqual(40);
    await page.screenshot({
      path: resolve(screensDir, "09-cpc-tablet.png"),
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${app}/reports/cc-summary`, { waitUntil: "networkidle" });
    await expect(
      page.getByRole("heading", { name: "Cost centre summary", exact: true }),
    ).toBeVisible();
    await page.screenshot({
      path: resolve(screensDir, "10-cpc-mobile.png"),
    });

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
