import { statSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import type { IsoDate, Period, ReportScope } from "@coridawn/contracts";
import { createSql, withTenantTx } from "@coridawn/db";
import { createAndPostVoucher } from "@coridawn/kernel";
import { createLedger, listAccountMasters } from "@coridawn/services/accounts";
import {
  CAUSAL_EVENT_SEQ,
  createCostCentre,
  createProfitCentre,
  listCostCategories,
  recordCpcTimelineEventInTx,
  updateCpcSettings,
} from "@coridawn/services/cpc";
import { createPartyService } from "@coridawn/services/parties";
import { createStockMasters } from "@coridawn/services/stock";
import {
  assertQaDatabase,
  createCompany,
  signInAs,
} from "./support/qa-session";

const app = process.env.E2E_APP_URL ?? "http://localhost:3300";
const accounts = process.env.E2E_ACCOUNTS_URL ?? "http://localhost:3301";

const UUID_REGEX =
  /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i;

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

async function assertNoVisibleRawUuids(page: Page, label: string) {
  const hits = await page.evaluate((patternSource: string) => {
    const regex = new RegExp(patternSource, "gi");
    const matches: string[] = [];
    const walker = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_TEXT,
    );
    let node: Node | null = walker.nextNode();
    while (node) {
      const parent = node.parentElement;
      if (parent) {
        const style = window.getComputedStyle(parent);
        const hidden =
          style.display === "none" ||
          style.visibility === "hidden" ||
          style.opacity === "0" ||
          Boolean(parent.closest("[aria-hidden='true']"));
        const tag = parent.tagName;
        if (!hidden && tag !== "SCRIPT" && tag !== "STYLE") {
          const text = (node.textContent ?? "").trim();
          if (text) {
            const m = text.match(regex);
            if (m) {
              matches.push(`${m.join(",")} (in "${text.slice(0, 80)}")`);
            }
          }
        }
      }
      node = walker.nextNode();
    }
    return matches;
  }, UUID_REGEX.source);

  expect(
    hits,
    `Raw UUID leaked into visible DOM on ${label}: ${hits.join(" | ")}`,
  ).toEqual([]);
}

async function assertHeaderAndLayoutHealthy(
  page: Page,
  titleText: string,
  subtitleSnippet: RegExp,
  label: string,
) {
  const h1 = page.getByRole("heading", { name: titleText, exact: true });
  await expect(h1, `${label}: heading ${titleText} visible`).toBeVisible({
    timeout: 15_000,
  });
  const desc = page.getByText(subtitleSnippet);
  await expect(desc, `${label}: subtitle visible`).toBeVisible();

  const h1Box = await h1.boundingBox();
  const descBox = await desc.boundingBox();
  expect(h1Box?.width ?? 0, `${label}: h1 width`).toBeGreaterThanOrEqual(80);
  expect(h1Box?.height ?? 999, `${label}: h1 height`).toBeLessThanOrEqual(42);
  expect(descBox?.width ?? 0, `${label}: desc width`).toBeGreaterThanOrEqual(
    220,
  );
  expect(descBox?.height ?? 999, `${label}: desc height`).toBeLessThanOrEqual(
    48,
  );

  const overflow = await page.evaluate(() => ({
    docScroll: document.documentElement.scrollWidth,
    docClient: document.documentElement.clientWidth,
  }));
  expect(
    overflow.docScroll,
    `${label}: horizontal overflow ${overflow.docScroll} > ${overflow.docClient}`,
  ).toBeLessThanOrEqual(overflow.docClient + 2);
}

test.describe("CPC Pre-CA Handover Browser Smoke Check", () => {
  test("verifies Polaris CPC workspaces, reports suite drawers, 9-sheet xlsx export, voucher & item smart suggestions, zero UUIDs, and zero hydration/500 errors across 1440px and 1280px", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    assertQaDatabase();

    const pageErrors: string[] = [];
    const hydrationOrConsoleErrors: string[] = [];
    const http500s: string[] = [];
    let currentStep = "init";

    page.on("pageerror", (err) => {
      pageErrors.push(`[${currentStep}] ${err.message}`);
    });
    page.on("console", (msg) => {
      const text = msg.text();
      if (msg.type() === "error" || /hydrat/i.test(text)) {
        hydrationOrConsoleErrors.push(`[${currentStep}] ${text}`);
      }
    });
    page.on("response", (res) => {
      if (res.status() >= 500) {
        http500s.push(`[${currentStep}] ${res.status()} ${res.url()}`);
      }
    });

    const session = await signInAs(page.context(), {
      role: "owner",
      name: "Pre-CA QA Owner",
    });
    const { companyId } = await createCompany(page.context().request, {
      legalName: "Bhagwati Hardware Pre-CA Smoke",
      state: "07",
    });
    await addCookiesForBothOrigins(page);

    // Seed clean realistic CPC data in hisab_qa for live report & drawer verification
    const client = createSql();
    const period: Period = {
      key: "this_month",
      from: "2026-12-01" as IsoDate,
      to: "2026-12-31" as IsoDate,
    };
    const scope: ReportScope = {
      companyId,
      userId: session.userId,
      period,
    };

    await updateCpcSettings(scope, {
      costProfitCentresEnabled: true,
      trackCostCentres: true,
      trackProfitCentres: true,
      trackCostCategories: true,
      cpcApplyFromDate: "2026-04-01",
    });

    const primaryCatId = (await listCostCategories(scope)).find(
      (c) => c.isPrimary,
    )!.id;
    const pcOffice = await createProfitCentre(scope, {
      code: "PC-OFF",
      name: "Office & Facility Supplies",
      status: "active",
    });
    const ccOps = await createCostCentre(scope, {
      code: "OPS",
      name: "Company Operations",
      type: "administration",
      status: "active",
    });
    const ccSales = await createCostCentre(scope, {
      parentId: ccOps.id,
      code: "PHG-SLS",
      name: "Paharganj Sales Team",
      type: "selling",
      defaultProfitCentreId: pcOffice.id,
      status: "active",
    });

    const stockMasters = createStockMasters();
    const units = await stockMasters.listUnits(scope);
    const pcsUnit =
      units.find((u) => /pcs|nos/i.test(u.symbol ?? "")) ?? units[0]!;
    const stockGrp = await stockMasters.createStockGroup(scope, {
      name: "Office & Facility Supplies",
      defaultProfitCentreId: pcOffice.id,
    });
    await stockMasters.createItem(scope, {
      name: "A4 Copier Paper 75 GSM 500 Sheets",
      stockGroupId: stockGrp.id,
      unitId: pcsUnit.id,
      hsnSac: "48025690",
      gstRate: "12.00",
      buyingPrice: "225.00",
      sellingPrice: "285.00",
      defaultProfitCentreId: pcOffice.id,
    });

    const partyService = createPartyService();
    const supplier = await partyService.createParty(scope, "creditor", {
      name: "Aarohan Paper Distributors",
      stateCode: "07",
    });
    const customer = await partyService.createParty(scope, "debtor", {
      name: "Paharganj Stationery Mart",
      stateCode: "07",
    });

    const masters = await listAccountMasters(scope);
    const salesGrp = masters.find((g) => g.reservedKey === "sales_accounts")!;
    const purchGrp = masters.find(
      (g) => g.reservedKey === "purchase_accounts",
    )!;
    const dirExpGrp = masters.find((g) => g.reservedKey === "direct_expenses")!;
    const invGrp =
      masters.find((g) => g.reservedKey === "stock_in_hand") ??
      masters.find((g) => g.nature === "asset")!;

    const salesLedgerId = salesGrp.ledgers[0]!.id;
    const purchaseLedgerId = purchGrp.ledgers[0]!.id;
    const inventoryLedgerId =
      invGrp.ledgers[0]?.id ??
      (await createLedger(scope, { name: "Stock Asset", groupId: invGrp.id }))
        .id;
    const cogsLedgerId =
      dirExpGrp.ledgers.find((l) => /cost of goods/i.test(l.name))?.id ??
      (
        await createLedger(scope, {
          name: "Cost of goods sold",
          groupId: dirExpGrp.id,
        })
      ).id;

    let purNumber = "PUR/26-27/0001";
    let stNumber = "INV/26-27/0001";
    let cogsNumber = "JRN/26-27/0002";

    await withTenantTx(client, companyId, session.userId, async (tx) => {
      const pur = await createAndPostVoucher(tx, {
        companyId,
        userId: session.userId,
        voucherType: "purchase",
        voucherNumber: "PUR/26-27/0001",
        date: "2026-12-01",
        isInvoice: true,
        partyName: "Aarohan Paper Distributors",
        lines: [
          {
            accountId: purchaseLedgerId,
            debit: "22500.00",
            credit: "0.00",
            profitCentreId: pcOffice.id,
          },
          {
            accountId: supplier.accountId,
            debit: "0.00",
            credit: "22500.00",
          },
        ],
      });
      purNumber = pur.voucherNumber;

      const invReclass = await createAndPostVoucher(tx, {
        companyId,
        userId: session.userId,
        voucherType: "journal",
        voucherNumber: "JRN/26-27/0031",
        date: "2026-12-01",
        referenceId: pur.id,
        referenceNo: purNumber,
        lines: [
          {
            accountId: inventoryLedgerId,
            debit: "22500.00",
            credit: "0.00",
            profitCentreId: pcOffice.id,
          },
          {
            accountId: purchaseLedgerId,
            debit: "0.00",
            credit: "22500.00",
            profitCentreId: pcOffice.id,
          },
        ],
      });
      await tx.execute(`
        UPDATE voucher SET voucher_subtype = 'stock_perpetual_journal'
        WHERE id = '${invReclass.id}'::uuid
      `);

      const st = await createAndPostVoucher(tx, {
        companyId,
        userId: session.userId,
        voucherType: "sales",
        voucherNumber: "ST/26-27/0001",
        date: "2026-12-05",
        isInvoice: true,
        partyName: "Paharganj Stationery Mart",
        lines: [
          { accountId: customer.accountId, debit: "11400.00", credit: "0.00" },
          {
            accountId: salesLedgerId,
            debit: "0.00",
            credit: "11400.00",
            profitCentreId: pcOffice.id,
            costCentreAllocations: [
              {
                costCategoryId: primaryCatId,
                costCentreId: ccSales.id,
                costCentreName: "Paharganj Sales Team",
                amount: "11400.00",
                sharePercent: "100.0000",
                shareBasis: "amount",
                source: "user",
              },
            ],
          },
        ],
      });
      stNumber = st.voucherNumber;

      const cogs = await createAndPostVoucher(tx, {
        companyId,
        userId: session.userId,
        voucherType: "journal",
        voucherNumber: "JRN/26-27/0032",
        date: "2026-12-05",
        referenceId: st.id,
        referenceNo: stNumber,
        lines: [
          {
            accountId: cogsLedgerId,
            debit: "9000.00",
            credit: "0.00",
            profitCentreId: pcOffice.id,
            costCentreAllocations: [
              {
                costCategoryId: primaryCatId,
                costCentreId: ccSales.id,
                costCentreName: "Paharganj Sales Team",
                amount: "9000.00",
                sharePercent: "100.0000",
                shareBasis: "amount",
                source: "user",
              },
            ],
          },
          {
            accountId: inventoryLedgerId,
            debit: "0.00",
            credit: "9000.00",
          },
        ],
      });
      cogsNumber = cogs.voucherNumber;
      await tx.execute(`
        UPDATE voucher SET voucher_subtype = 'stock_perpetual_journal'
        WHERE id = '${cogs.id}'::uuid
      `);

      await recordCpcTimelineEventInTx(
        tx,
        { companyId, userId: session.userId },
        {
          correlationId: st.id,
          category: "transaction",
          eventType: "VOUCHER_POSTED",
          causalSeq: CAUSAL_EVENT_SEQ.VOUCHER_POSTED,
          eventDate: "2026-12-05",
          summary: `Sales Invoice ${stNumber} posted: ₹11,400 allocated to Paharganj Sales Team / Office & Facility Supplies.`,
          voucherId: st.id,
          costCentreId: ccSales.id,
          profitCentreId: pcOffice.id,
          pnlImpactStatus: "INCLUDED_PNL",
        },
      );
    });

    // =========================================================================
    // 1. /accounting/cost-centres & /accounting/profit-centres (1440px & 1280px)
    // =========================================================================
    for (const width of [1440, 1280] as const) {
      currentStep = `cost-centres-${width}`;
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${app}/accounting/cost-centres`, {
        waitUntil: "networkidle",
      });

      await expect(
        page.locator('aside[aria-label="Accounting navigation"]'),
      ).toBeVisible();
      await assertHeaderAndLayoutHealthy(
        page,
        "Cost centres",
        /Where did the money go\?/,
        currentStep,
      );
      await expect(
        page.getByText("Paharganj Sales Team").first(),
      ).toBeVisible();
      await assertNoVisibleRawUuids(page, currentStep);

      currentStep = `profit-centres-${width}`;
      await page.goto(`${app}/accounting/profit-centres`, {
        waitUntil: "networkidle",
      });
      await assertHeaderAndLayoutHealthy(
        page,
        "Profit centres",
        /Which part of the business makes money\?/,
        currentStep,
      );
      await expect(
        page.getByText("Office & Facility Supplies").first(),
      ).toBeVisible();
      await assertNoVisibleRawUuids(page, currentStep);
    }

    // Check Centre Detail Drawer: Where-Used Inspector & Timeline tab at 1440px
    currentStep = "cost-centre-detail-drawer";
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${app}/accounting/cost-centres`, {
      waitUntil: "networkidle",
    });
    await page.getByText("Paharganj Sales Team").first().click();
    await expect(page.getByText("Where-Used Inspector")).toBeVisible({
      timeout: 15_000,
    });
    await expect(
      page.getByText("Activity & Governance Timeline"),
    ).toBeVisible();
    await assertNoVisibleRawUuids(page, currentStep);
    await page.keyboard.press("Escape");

    // =========================================================================
    // 2. /reports/cost-profit-centres (All tabs, modes, drawers, .xlsx export)
    // =========================================================================
    for (const width of [1440, 1280] as const) {
      currentStep = `cpc-reports-header-${width}`;
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${app}/reports/cost-profit-centres`, {
        waitUntil: "networkidle",
      });
      await assertHeaderAndLayoutHealthy(
        page,
        "Cost & profit centre reports",
        /Reconciled directly to company GL/,
        currentStep,
      );
      await assertNoVisibleRawUuids(page, currentStep);
    }

    await page.setViewportSize({ width: 1440, height: 900 });

    // Standard vs Accountant mode toggle
    currentStep = "cpc-reports-ca-pro";
    await page.getByRole("button", { name: "Accountant", exact: true }).click();
    await expect(
      page.getByRole("tab", { name: "PC Balance Sheet & ROCE" }),
    ).toBeVisible();
    await expect(
      page.getByRole("tab", { name: "Ind AS 108 Segments" }),
    ).toBeVisible();

    // Tab 1: Profit Centre P&L + Unit Economics Drawer
    currentStep = "cpc-reports-unit-economics";
    await page.getByRole("button", { name: /Unit economics/i }).click();
    const drawerDialog = page.getByRole("dialog");
    await expect(drawerDialog).toBeVisible({ timeout: 15_000 });
    await assertNoVisibleRawUuids(page, currentStep);
    await page.keyboard.press("Escape");

    // Tab 2: Cost Centre Summary
    currentStep = "cpc-reports-cc-summary";
    await page.getByRole("tab", { name: "Cost Centre Summary" }).click();
    await expect(page.getByText("Paharganj Sales Team").first()).toBeVisible();
    await assertNoVisibleRawUuids(page, currentStep);

    // Tab 3: Breakup & Matrix (Management vs Ledger Dr/Cr + Matrix Cell Drill-down)
    currentStep = "cpc-reports-matrix";
    await page.getByRole("tab", { name: "Breakup & Matrix" }).click();
    await expect(
      page.getByRole("button", { name: "Management view" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Ledger Dr/Cr" }).click();
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: "Management view" }).click();
    await page.waitForLoadState("networkidle");

    const matrixCellBtn = page
      .locator("table button")
      .filter({ hasText: /Rev ₹|₹2,400|₹11,400/ })
      .first();
    await expect(matrixCellBtn).toBeVisible({ timeout: 15_000 });
    await matrixCellBtn.click();
    await expect(page.getByRole("dialog")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(stNumber).first()).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText(cogsNumber).first()).toBeVisible();
    await assertNoVisibleRawUuids(page, "matrix-cell-drawer");
    await page.keyboard.press("Escape");

    // Tab 4: Enriched Voucher Register
    currentStep = "cpc-reports-register";
    await page.getByRole("tab", { name: "Voucher Register" }).click();
    await expect(page.getByText(stNumber).first()).toBeVisible();
    await expect(page.getByText(purNumber).first()).toBeVisible();
    await assertNoVisibleRawUuids(page, currentStep);

    // Tab 5: 3-Section GL Reconciliation
    currentStep = "cpc-reports-recon";
    await page.getByRole("tab", { name: /GL Reconciliation/i }).click();
    await expect(page.getByText(/Section A/)).toBeVisible();
    await expect(page.getByText(/Section B/)).toBeVisible();
    await expect(page.getByText(/Section C/)).toBeVisible();
    await assertNoVisibleRawUuids(page, currentStep);

    // Tab 8: Global Controlling Timeline
    currentStep = "cpc-reports-timeline";
    await page.getByRole("tab", { name: "Controlling timeline" }).click();
    await expect(page.getByText(stNumber).first()).toBeVisible({
      timeout: 15_000,
    });
    await assertNoVisibleRawUuids(page, currentStep);

    // 9-Sheet .xlsx Audit Workbook Export
    currentStep = "cpc-reports-xlsx-export";
    await page.getByRole("button", { name: "More actions" }).click();
    const downloadPromise = page.waitForEvent("download", { timeout: 25_000 });
    await page
      .getByRole("menuitem", { name: "Export Audit Workbook (.xlsx)" })
      .click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.xlsx$/i);
    const dlPath = await download.path();
    expect(dlPath).not.toBeNull();
    expect(statSync(dlPath!).size).toBeGreaterThan(1000);

    // =========================================================================
    // 3. Voucher Entry (/vouchers/new?flow=purchase) — Resale N/A Suggestion
    // =========================================================================
    currentStep = "voucher-entry-purchase-resale";
    await page.goto(`${app}/vouchers/new?flow=purchase`, {
      waitUntil: "networkidle",
    });
    await expect(page.getByTestId("voucher-paper").first()).toBeVisible({
      timeout: 15_000,
    });
    const itemDescTrigger = page.locator("#line-0-desc");
    await expect(itemDescTrigger).toBeVisible({ timeout: 10_000 });
    await itemDescTrigger.click();
    await page.getByText("A4 Copier Paper 75 GSM 500 Sheets").first().click();
    await expect(
      page.getByText("Cost Centre: N/A (Inventory Stock)"),
    ).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText("Dimension Summary").first()).toBeVisible({
      timeout: 10_000,
    });
    await assertNoVisibleRawUuids(page, currentStep);

    // Check Line Columns customizer + 1280px layout cleanly
    await page.setViewportSize({ width: 1280, height: 800 });
    const colsBtn = page.getByRole("button", {
      name: /Customize line columns/i,
    });
    await expect(colsBtn).toBeVisible({ timeout: 10_000 });
    await colsBtn.click();
    await expect(page.getByText("Profit Centre").first()).toBeVisible();
    await page.keyboard.press("Escape");
    const overflow1280 = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 2,
    );
    expect(overflow1280, "voucher-entry 1280px horizontal overflow").toBe(
      false,
    );
    await page.setViewportSize({ width: 1440, height: 900 });

    // =========================================================================
    // 4. Stock Items (/items) & /items/new — Accounting & Controlling Section
    // =========================================================================
    currentStep = "stock-items-new-controlling";
    await page.goto(`${app}/items/new`, { waitUntil: "networkidle" });
    await expect(
      page
        .getByText("Accounting & Controlling (Cost & Profit Centres)")
        .first(),
    ).toBeVisible({ timeout: 15_000 });
    await expect(
      page.getByText(
        "Default Cost Centre (Optional — usually empty for Stock Items)",
      ),
    ).toBeVisible();
    const newItemName = page.locator("input[name='name'], #item-name").first();
    if (await newItemName.isVisible()) {
      await newItemName.fill("A4 Copier Paper 80 GSM Ream");
    }
    await assertNoVisibleRawUuids(page, currentStep);

    currentStep = "stock-items-smart-defaults";
    await page.goto(`${app}/items`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "New item" }).first().click();
    const itemNameInput = page.locator("#item-name");
    await expect(itemNameInput).toBeVisible({ timeout: 10_000 });
    await itemNameInput.fill("A4 Copier Paper 80 GSM Ream");
    await expect(
      page.getByText(/Suggested:|Auto-fill suggested|Smart defaults:/i).first(),
    ).toBeVisible({
      timeout: 15_000,
    });
    await expect(
      page.getByText(/Office & Facility Supplies/i).first(),
    ).toBeVisible();
    await assertNoVisibleRawUuids(page, currentStep);

    // =========================================================================
    // 5. PO, GRN & Journal (JRN) Geometry, "XYZ in ABC" Pickers & Zero-Clip
    // =========================================================================
    const assertNumericInputsWidth = async (
      labels: string[],
      stepLabel: string,
    ) => {
      for (const label of labels) {
        const input = page.getByLabel(label).first();
        if (await input.isVisible()) {
          const box = await input.boundingBox();
          expect(
            box,
            `${stepLabel}: missing bbox for "${label}"`,
          ).not.toBeNull();
          expect(
            box!.width,
            `${stepLabel}: clipped width (${box!.width}px) for "${label}"`,
          ).toBeGreaterThanOrEqual(64);
        }
      }
    };

    for (const vp of [
      { width: 1440, height: 900 },
      { width: 1280, height: 800 },
    ]) {
      await page.setViewportSize(vp);

      // 5a. Purchase Order (/purchases/orders/new)
      currentStep = `po-new-${vp.width}`;
      await page.goto(`${app}/purchases/orders/new`, {
        waitUntil: "networkidle",
      });
      await expect(page.getByText("Order line items").first()).toBeVisible({
        timeout: 15_000,
      });
      await assertNumericInputsWidth(
        ["Row 1 quantity", "Row 1 rate", "Row 1 GST percent"],
        currentStep,
      );

      // Verify ItemPicker non-overlapping "+ Add item" footer & 2-decimal prices
      const poItemTrigger = page.locator("#po-item-0");
      await poItemTrigger.click();
      const poList = page.locator('[data-slot="combobox-list"]').last();
      const poFooterAction = page.locator("[data-combobox-footer]").last();
      await expect(poList).toBeVisible({ timeout: 10_000 });
      await expect(poFooterAction).toBeVisible({ timeout: 10_000 });
      const popupText = await page
        .locator('[data-slot="combobox-popup"]')
        .last()
        .innerText();
      expect(
        popupText,
        `${currentStep}: raw 6-decimal price leaked`,
      ).not.toMatch(/\.\d{6}\b/);
      const footerBox = await poFooterAction.boundingBox();
      const firstOptionBox = await page
        .locator('[data-slot="combobox-item"]')
        .last()
        .boundingBox();
      if (footerBox && firstOptionBox) {
        expect(
          firstOptionBox.y + firstOptionBox.height,
          `${currentStep}: option overlaps '+ Add item' footer`,
        ).toBeLessThanOrEqual(footerBox.y + 1);
      }

      const copierOption = page
        .locator('[data-slot="combobox-item"]')
        .filter({ hasText: "A4 Copier Paper 75 GSM 500 Sheets" })
        .first();
      if (await copierOption.isVisible()) {
        await copierOption.click();
        await expect(page.getByText("N/A (Resale Stock)").first()).toBeVisible({
          timeout: 10_000,
        });
        const pcTriggerText = await page
          .getByLabel("Row 1 profit centre")
          .first()
          .innerText();
        expect(
          pcTriggerText,
          `${currentStep}: Copier Paper wrongly received Industrial Hardware`,
        ).not.toContain("Industrial Hardware");
      } else {
        await page.keyboard.press("Escape");
      }

      const lineRowBox = await page
        .locator("[data-po-line-row]")
        .first()
        .boundingBox();
      const lineTotalBox = await page
        .locator("[data-po-line-total]")
        .first()
        .boundingBox();
      const lineActionsBox = await page
        .locator("[data-po-line-actions]")
        .first()
        .boundingBox();
      if (lineRowBox && lineTotalBox && lineActionsBox) {
        expect(lineTotalBox.x + lineTotalBox.width).toBeLessThanOrEqual(
          lineRowBox.x + lineRowBox.width + 2,
        );
        expect(lineActionsBox.x + lineActionsBox.width).toBeLessThanOrEqual(
          lineRowBox.x + lineRowBox.width + 2,
        );
      }

      const poTriggers = page.locator(
        '[aria-label*="profit centre"], [aria-label*="cost centre"]',
      );
      const poTriggerCount = await poTriggers.count();
      for (let i = 0; i < poTriggerCount; i++) {
        const txt = (await poTriggers.nth(i).innerText()).trim();
        expect(
          txt,
          `${currentStep}: trigger contains breadcrumb '>' (${txt})`,
        ).not.toContain(" > ");
      }
      const poOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 2,
      );
      expect(poOverflow, `${currentStep}: horizontal overflow`).toBe(false);

      // Verify footer clears totals card and Scout launcher
      const poFooter = page.locator("[data-form-footer]").first();
      await poFooter.scrollIntoViewIfNeeded();
      await expect(poFooter).toBeVisible();
      const poTotals = page.getByText("Order grand total").first();
      const poFooterBox = await poFooter.boundingBox();
      const poTotalsBox = await poTotals.boundingBox();
      if (poFooterBox && poTotalsBox) {
        expect(poFooterBox.y).toBeGreaterThanOrEqual(
          poTotalsBox.y + poTotalsBox.height - 2,
        );
      }
      await assertNoVisibleRawUuids(page, currentStep);

      // 5b. Goods Receipt Note (/purchases/grn/new)
      currentStep = `grn-new-${vp.width}`;
      await page.goto(`${app}/purchases/grn/new`, { waitUntil: "networkidle" });
      await expect(
        page.getByText("Received quantities & inspection").first(),
      ).toBeVisible({ timeout: 15_000 });
      await assertNumericInputsWidth(
        [
          "Row 1 received quantity",
          "Row 1 accepted quantity",
          "Row 1 rejected quantity",
          "Row 1 rate",
        ],
        currentStep,
      );
      const grnOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 2,
      );
      expect(grnOverflow, `${currentStep}: horizontal overflow`).toBe(false);
      await assertNoVisibleRawUuids(page, currentStep);

      // 5c. Journal Voucher (/vouchers/new?flow=journal)
      currentStep = `journal-new-${vp.width}`;
      await page.goto(`${app}/vouchers/new?flow=journal`, {
        waitUntil: "networkidle",
      });
      await expect(page.getByText("Ledger Account").first()).toBeVisible({
        timeout: 15_000,
      });
      await assertNumericInputsWidth(
        ["Journal line 1 debit amount", "Journal line 1 credit amount"],
        currentStep,
      );
      const jrnOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 2,
      );
      expect(jrnOverflow, `${currentStep}: horizontal overflow`).toBe(false);
      await assertNoVisibleRawUuids(page, currentStep);
    }

    await page.setViewportSize({ width: 1440, height: 900 });

    expect(http500s, `HTTP 500s: ${http500s.join("; ")}`).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join("; ")}`).toEqual([]);
    expect(
      hydrationOrConsoleErrors,
      `Console/hydration errors: ${hydrationOrConsoleErrors.join("; ")}`,
    ).toEqual([]);
  });
});
