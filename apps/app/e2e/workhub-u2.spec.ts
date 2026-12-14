import { expect, test } from "@playwright/test";
import type { IsoDate, ReportScope } from "@coridawn/contracts";
import { createSql } from "@coridawn/db";
import { ADVANCED_ITEM_COLUMNS, FieldMappingEngine } from "@coridawn/importers";
import { createPurchaseOrder } from "@coridawn/services/procurement";
import { createStockMasters } from "@coridawn/services/stock";
import { createTransactionService } from "@coridawn/services/transactions";
import {
  commitExtendedMasterRows,
  validateItemsGodownsForImport,
} from "../src/app/(shell)/import/universal-master-commits";
import {
  assertQaDatabase,
  createCompany,
  signInAs,
} from "./support/qa-session";

const app = process.env.E2E_APP_URL ?? "http://localhost:3300";

test.describe("Wave 2 (wh-u2): Batch Mfg/Expiry, FEFO Picker & Per-Line Leaf Godowns", () => {
  test("auto-suggests expiry from shelfLifeDays, preserves overridden per-line leaf godowns, and picks FEFO batch on Sale", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    assertQaDatabase();

    const session = await signInAs(page.context(), {
      role: "owner",
      name: "Wave 2 QA Owner",
    });
    const { companyId } = await createCompany(page.context().request, {
      legalName: "Workhub Wave2 Pharma",
      state: "27",
    });

    const sql = createSql();
    const stockMasters = createStockMasters();
    const txService = createTransactionService();
    const scope: ReportScope = {
      companyId,
      userId: session.userId,
      period: {
        key: "this_fy",
        from: "2026-04-01" as IsoDate,
        to: "2027-03-31" as IsoDate,
      },
    };

    const leafGodownBName = "Cold Storage Rack B";
    const containerName = "West Zone Container";

    await sql`
      UPDATE company
      SET multi_godown_enabled = true
      WHERE id = ${companyId}::uuid
    `;

    const existingGodowns = await stockMasters.listGodowns(scope);
    const leafGodownAName = existingGodowns[0]!.name;

    const container = await stockMasters.createGodown(scope, {
      name: containerName,
      allowDirectStock: false,
      includeInStockReports: false,
    });

    await stockMasters.createGodown(scope, {
      name: leafGodownBName,
      parentId: container.id,
      allowDirectStock: true,
    });

    await txService.createParty(scope, {
      name: "Cipla Wholesale Pharma",
      partyType: "creditor",
      stateCode: "27",
    });
    await txService.createParty(scope, {
      name: "MedPlus Retail Pharmacy",
      partyType: "debtor",
      stateCode: "27",
    });

    const units = await stockMasters.listUnits(scope);
    const nosUnit = units.find((u) => u.symbol === "Nos") ?? units[0]!;
    await stockMasters.createItem(scope, {
      name: "Vitamin D3 60K Sachet",
      unitId: nosUnit.id,
      hsnSac: "30049099",
      gstRate: "18.00",
      buyingPrice: "100.00",
      sellingPrice: "150.00",
      isBatchWise: true,
      trackExpiry: true,
      shelfLifeDays: 180,
      defaultGodownId: existingGodowns[0]!.id,
    });

    // 1. Open Purchase Bill entry flow at 1440px
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${app}/vouchers/new?flow=purchase`, {
      waitUntil: "domcontentloaded",
    });

    // Pick Supplier
    await page
      .getByRole("button", { name: "Select a Client or Enter GSTIN" })
      .click();
    await page.getByText("Cipla Wholesale Pharma").first().click();

    // Line 1: select Vitamin D3 60K Sachet, set Mfg 2026-09-01 -> auto-suggests Expiry 2027-02-28 (180d)
    await page.locator("#line-0-desc").click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: /Vitamin D3 60K Sachet/i })
      .first()
      .click();
    await page.getByLabel("Line 1 batch number").fill("LOT-LATER");
    const mfg0 = page.getByLabel("Line 1 manufacturing date");
    await mfg0.fill("2026-09-01");
    await mfg0.blur();
    await expect(page.getByLabel("Line 1 expiry date")).toHaveValue(
      /28\/02\/2027|2027-02-28/,
    );
    await page.getByLabel("Line 1 expiry date").fill("2027-06-30");
    await page.getByLabel("Line 1 expiry date").blur();
    await page.getByRole("button", { name: "Line 1 quantity" }).click();
    await page.keyboard.type("10");
    await page.keyboard.press("Enter");

    // Pick leafGodownA on line 1, verifying container godown is not directly selectable
    await page.locator("#line-0-godown").click();
    await page.getByPlaceholder("Search godowns…").fill(containerName);
    await expect(
      page.getByRole("option", { name: new RegExp(`^${containerName}$`, "i") }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("option", { name: new RegExp(leafGodownBName, "i") }),
    ).toBeVisible();
    await page.getByPlaceholder("Search godowns…").fill(leafGodownAName);
    await page
      .getByRole("option", { name: new RegExp(leafGodownAName, "i") })
      .first()
      .click();

    // Add Line 2 with earlier expiry in Cold Storage Rack B
    await page.getByRole("button", { name: "Add a Line" }).click();
    await page.locator("#line-1-desc").click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: /Vitamin D3 60K Sachet/i })
      .first()
      .click();
    await page.getByLabel("Line 2 batch number").fill("LOT-SOONER");
    await page.getByLabel("Line 2 manufacturing date").fill("2026-08-01");
    await page.getByLabel("Line 2 manufacturing date").blur();
    await page.getByLabel("Line 2 expiry date").fill("2027-01-15");
    await page.getByLabel("Line 2 expiry date").blur();
    await page.getByRole("button", { name: "Line 2 quantity" }).click();
    await page.keyboard.type("6");
    await page.keyboard.press("Enter");
    await page.locator("#line-1-godown").click();
    await page.getByPlaceholder("Search godowns…").fill(leafGodownBName);
    await page
      .getByRole("option", { name: new RegExp(leafGodownBName, "i") })
      .first()
      .click();

    await page.getByRole("button", { name: "Reference" }).click();
    await page.keyboard.type("INV-U2-101");
    await page.keyboard.press("Enter");

    await page.screenshot({
      path: "../../docs/workhub/screens/u2/purchase-batch-godown-1440.png",
    });

    // Save/Post Purchase Bill -> PostSuccessModal -> View Entry Details
    await page.getByRole("button", { name: "Post", exact: true }).click();
    await page.getByRole("button", { name: "View Entry Details" }).click();
    await page.waitForURL(/\/vouchers\/[0-9a-f-]+/i, { timeout: 20_000 });

    // Verify voucher detail shows Multiple godowns + per-line batch/mfg/expiry
    await expect(page.getByText("Multiple godowns")).toBeVisible();
    await expect(page.getByText(/Batch: LOT-SOONER/i)).toBeVisible();
    await expect(page.getByText(/Mfg: 2026-08-01/i)).toBeVisible();
    await expect(page.getByText(/Exp: 2027-01-15/i)).toBeVisible();

    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByText(/Batch: LOT-LATER/i)).toBeVisible();

    // 2. Open Sales Invoice & pick FEFO batch
    await page.goto(`${app}/vouchers/new?flow=sale`, {
      waitUntil: "domcontentloaded",
    });
    await page
      .getByRole("button", { name: "Select a Client or Enter GSTIN" })
      .click();
    await page.getByText("MedPlus Retail Pharmacy").first().click();

    await page.locator("#line-0-desc").click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: /Vitamin D3 60K Sachet/i })
      .first()
      .click();

    await page.getByRole("button", { name: /Pick batch \(FEFO\)/i }).click();
    await expect(page.getByText("LOT-SOONER")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText("LOT-LATER")).toBeVisible();
    await page.screenshot({
      path: "../../docs/workhub/screens/u2/sale-fefo-picker-1440.png",
    });

    await page.getByText("LOT-SOONER").first().click();
    await expect(page.getByLabel("Line 1 batch number")).toHaveValue(
      "LOT-SOONER",
    );
    await expect(page.getByLabel("Line 1 expiry date")).toHaveValue(
      /15\/01\/2027|2027-01-15/,
    );

    // 3. Mobile 390px responsiveness check
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${app}/vouchers/new?flow=purchase`, {
      waitUntil: "domcontentloaded",
    });
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.screenshot({
      path: "../../docs/workhub/screens/u2/purchase-mobile-390.png",
    });
  });

  test("validates multi-godown opening stock parity and auto-creates Main Delhi Warehouse during Advanced Catalog items import", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    assertQaDatabase();

    const session = await signInAs(page.context(), {
      role: "owner",
      name: "Wave 2 Import QA Owner",
    });
    const { companyId } = await createCompany(page.context().request, {
      legalName: "J.B. Jain Hardware Udyog QA",
      state: "07",
    });

    const sql = createSql();
    await sql`
      UPDATE company
      SET multi_godown_enabled = true
      WHERE id = ${companyId}::uuid
    `;

    const stockMasters = createStockMasters();
    const scope: ReportScope = {
      companyId,
      userId: session.userId,
      period: {
        key: "this_fy",
        from: "2026-04-01" as IsoDate,
        to: "2027-03-31" as IsoDate,
      },
    };

    const sampleWithGodown = [
      "Hex Bolt M10x50",
      "Stock",
      "Fasteners",
      "Hardware",
      "NOS",
      "680.00",
      "520.00",
      "73181500",
      "18%",
      "10",
      "4.10",
      "Main Delhi Warehouse",
      "HB-M10-50",
      "M10 Bolt",
      "Jain Hardware",
      "8901234567890",
      "",
      "",
      "",
      "",
      "50",
      "10",
      "No",
      "No",
      "0",
      "Taxable",
      "No",
      "No",
      "Eligible",
      "",
      "",
      "750.00",
      "Galvanized hex bolt",
      "500",
      "",
      "",
      "",
      "",
      "",
    ];
    const sampleMissingGodown = [...sampleWithGodown];
    sampleMissingGodown[0] = "Hex Bolt Missing Godown";
    sampleMissingGodown[11] = "";
    sampleMissingGodown[12] = "HB-M10-MISS";

    const mapped = FieldMappingEngine.autoMapColumns({
      entityType: "items",
      headers: [...ADVANCED_ITEM_COLUMNS],
      sampleRows: [sampleWithGodown],
    });
    expect(mapped.columnMap["buyingPrice"]).toBe(6);
    expect(mapped.columnMap["openingRate"]).toBe(10);
    expect(mapped.columnMap["godown"]).toBe(11);

    // Step 3 parity: missing godown in multi-godown mode MUST be flagged before commit
    const transformedCheck = FieldMappingEngine.transformRows({
      entityType: "items",
      rows: [sampleWithGodown, sampleMissingGodown],
      columnMap: mapped.columnMap,
    });
    const reviewGodownErrors = await validateItemsGodownsForImport(
      scope,
      "items",
      transformedCheck.validRows,
    );
    expect(reviewGodownErrors.get(2)).toBeUndefined();
    expect(reviewGodownErrors.get(3)?.[0]).toContain(
      "Select a godown for every opening stock row with quantity > 0",
    );

    // Step 4 commit: Main Delhi Warehouse does not exist yet -> auto-creates and posts opening stock + distinct buyingPrice/openingRate
    const transformedCommit = FieldMappingEngine.transformRows({
      entityType: "items",
      rows: [sampleWithGodown],
      columnMap: mapped.columnMap,
    });
    const result = await commitExtendedMasterRows({
      scope,
      entityType: "items",
      jobId: crypto.randomUUID(),
      validRows: transformedCommit.validRows,
      rawRowsByNumber: new Map([[2, sampleWithGodown]]),
      duplicateMode: "skip",
    });

    expect(result.created).toBe(1);
    expect(result.errorRows).toHaveLength(0);

    const godownsAfter = await stockMasters.listGodowns(scope);
    const delhiWarehouse = godownsAfter.find(
      (g) => g.name === "Main Delhi Warehouse",
    );
    expect(delhiWarehouse).toBeDefined();
    expect(delhiWarehouse?.allowDirectStock).toBe(true);

    const itemsAfter = await stockMasters.listItems(scope);
    const importedItem = itemsAfter.find((it) => it.sku === "HB-M10-50");
    expect(importedItem).toBeDefined();
    expect(Number(importedItem?.buyingPrice)).toBe(520);
    expect(Number(importedItem?.openingRate)).toBe(4.1);
    expect(Number(importedItem?.openingQuantity)).toBe(10);
  });

  test("fixes runaway checkbox selection under /items filters and supports bulk Delete with mixed skip reporting", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    assertQaDatabase();

    const session = await signInAs(page.context(), {
      role: "owner",
      name: "Items Bulk Delete QA Owner",
    });
    const { companyId } = await createCompany(page.context().request, {
      legalName: "Bearings & Bulk Delete QA",
      state: "27",
    });

    const stockMasters = createStockMasters();
    const txService = createTransactionService();
    const scope: ReportScope = {
      companyId,
      userId: session.userId,
      period: {
        key: "this_fy",
        from: "2026-04-01" as IsoDate,
        to: "2027-03-31" as IsoDate,
      },
    };

    const [unitRows, godownRows] = await Promise.all([
      stockMasters.listUnits(scope),
      stockMasters.listGodowns(scope),
    ]);
    const unitId =
      unitRows[0]?.id ??
      (
        await stockMasters.createUnit(scope, {
          name: "Pieces",
          symbol: "PCS",
          isSimple: true,
        })
      ).id;
    const godownId = godownRows[0]?.id ?? null;
    const bearingsGroup = await stockMasters.createStockGroup(scope, {
      name: "Bearings",
    });
    const fastenersGroup = await stockMasters.createStockGroup(scope, {
      name: "Fasteners",
    });

    await stockMasters.createItem(scope, {
      name: "Ball Bearing 6205",
      itemType: "stock",
      unitId,
      stockGroupId: bearingsGroup.id,
      godownId,
    });
    const deletableFastener = await stockMasters.createItem(scope, {
      name: "M8 Anchor Bolt",
      itemType: "stock",
      unitId,
      stockGroupId: fastenersGroup.id,
      godownId,
    });
    const usedFastener = await stockMasters.createItem(scope, {
      name: "Voucher Protected Nut",
      itemType: "stock",
      unitId,
      stockGroupId: fastenersGroup.id,
      godownId,
    });

    const supplier = await txService.createParty(scope, {
      name: "PO Guard Supplier",
      partyType: "creditor",
      stateCode: "27",
    });
    await createPurchaseOrder(scope, {
      supplierAccountId: supplier.id,
      poDate: "2026-04-10" as IsoDate,
      ...(godownId ? { deliveryGodownId: godownId } : {}),
      lines: [
        {
          stockItemId: usedFastener.id,
          itemName: usedFastener.name,
          orderedQty: "1",
          rate: "100.00",
          gstRate: "0.00",
          ...(godownId ? { godownId } : {}),
        },
      ],
    });

    await page.goto(`${app}/items`, {
      waitUntil: "domcontentloaded",
    });

    const selectAll = page.getByRole("checkbox", { name: "Select all" });
    await expect(selectAll).toBeVisible({ timeout: 15_000 });

    // 1. Select all 3 items -> search down to 1 ("Ball Bearing 6205") -> selection must prune to 1, never multiply!
    await selectAll.click();
    const bulkBar = page.locator('[data-slot="bulk-action-bar"]');
    await expect(bulkBar).toContainText("3 selected");

    const searchBox = page.getByRole("textbox", { name: "Search items" });
    await searchBox.fill("Ball Bearing 6205");
    await expect(bulkBar).toContainText("1 selected");

    // Repeated toggle while filtered must stay at most 1 and drop cleanly to 0 when unchecked
    await selectAll.click();
    await expect(bulkBar).toBeHidden();
    await selectAll.click();
    await expect(bulkBar).toContainText("1 selected");
    await selectAll.click();
    await expect(bulkBar).toBeHidden();

    // 2. Clear search, select Fasteners (1 deletable + 1 voucher-protected), and bulk delete
    await searchBox.fill("Fasteners");
    await selectAll.click();
    await expect(bulkBar).toContainText("2 selected");

    await bulkBar.getByRole("button", { name: /Delete \(2\)/i }).click();
    const confirmDialog = page.getByRole("dialog", {
      name: "Delete 2 items?",
    });
    await expect(confirmDialog).toBeVisible();
    await expect(confirmDialog.getByText(deletableFastener.name)).toBeVisible();
    await expect(confirmDialog.getByText(usedFastener.name)).toBeVisible();

    await confirmDialog
      .getByRole("button", { name: "Delete 2 items", exact: true })
      .click();

    await expect(confirmDialog).toBeHidden({ timeout: 15_000 });
    await expect(bulkBar).toBeHidden();
    await expect(page.getByText(/Deleted 1 item; 1 skipped/i)).toBeVisible({
      timeout: 10_000,
    });
    await expect(
      page.getByRole("link", { name: deletableFastener.name, exact: true }),
    ).toBeHidden();
    await expect(
      page.getByRole("link", { name: usedFastener.name, exact: true }),
    ).toBeVisible();
  });
});
