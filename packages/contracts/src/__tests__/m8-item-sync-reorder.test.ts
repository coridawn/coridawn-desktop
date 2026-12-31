import { describe, expect, it } from "vitest";
import {
  computeBatchExpiryStatus,
  computeReorderSuggestion,
  findOrphanOpeningAllocations,
  itemFormSchema,
  mapFormDataToItemSavePayload,
  mapStockItemRecordToFormData,
  mergeDuplicateWorkbookAllocations,
  reconcileItemOpeningStock,
  summarizeOpeningStockRows,
  validateImportedItemUnits,
  validateReorderPolicy,
} from "../index";

const GROUP_ID = "11111111-1111-4111-8111-111111111111";
const CAT_ID = "22222222-2222-4222-8222-222222222222";
const UNIT_ID = "33333333-3333-4333-8333-333333333333";
const ALT_UNIT_ID = "44444444-4444-4444-8444-444444444444";
const GODOWN_A = "55555555-5555-4555-8555-555555555555";
const GODOWN_B = "66666666-6666-4666-8666-666666666666";
const BRANCH_ID = "77777777-7777-4777-8777-777777777777";
const SUPPLIER_ID = "88888888-8888-4888-8888-888888888888";
const INCOME_ID = "99999999-9999-4999-8999-999999999999";
const EXPENSE_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ASSET_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const CC_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const PC_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

describe("M8 Canonical Item Form Mapper & Opening Stock", () => {
  it("hydrates and serializes 100% of fields cleanly with zero silent drops", () => {
    const formData = mapStockItemRecordToFormData(
      {
        id: "12345678-1234-4123-8123-123456789012",
        version: 4,
        name: "Amoxicillin 500mg Capsule",
        sku: "AMX-500",
        alias: "AMX500",
        description: "Antibiotic strip pack of 10",
        stockGroupId: GROUP_ID,
        stockCategoryId: CAT_ID,
        defaultGodownId: GODOWN_A,
        unitId: UNIT_ID,
        altUnit: "BOX",
        alternateUnitId: ALT_UNIT_ID,
        altConversion: "10.000000",
        unitConversions: [
          {
            id: "e1",
            itemId: "12345678-1234-4123-8123-123456789012",
            altUnitId: ALT_UNIT_ID,
            altUnitName: "Box",
            altUnitSymbol: "BOX",
            baseUnitId: UNIT_ID,
            baseUnitName: "Strip",
            baseUnitSymbol: "STR",
            factor: "10.000000",
            sortOrder: 0,
          },
        ],
        hsnSac: "300490",
        hsnDescription: "Medicaments in measured doses",
        taxCalculationType: "on_value",
        taxability: "taxable",
        gstRate: "12.00",
        gstSupplyType: "goods",
        taxInclusive: true,
        isTaxInclusivePurchase: true,
        reverseCharge: false,
        itcEligibility: "eligible",
        cessRate: "0.00",
        cessPerUnitPaise: 0,
        taxEffectiveFrom: "2026-04-01",
        sellingPrice: "145.00",
        buyingPrice: "95.00",
        mrp: "160.00",
        reorderLevel: "50.0000",
        reorderQty: "40.0000",
        minStockLevel: "25.0000",
        maxStockLevel: "250.0000",
        minimumOrderQty: "20.0000",
        reorderMinOrderQty: "20.0000",
        reorderMaxOrderQty: "100.0000",
        openingQuantity: "35.0000",
        openingRate: "90.00",
        openingValue: "3150.00",
        openingDate: "2026-04-01",
        isBatchWise: true,
        trackExpiry: true,
        shelfLifeDays: 365,
        expiryAlertDays: 45,
        isSerialWise: false,
        allowNegativeStock: false,
        sellOutOfStock: false,
        valuationMethod: "fifo",
        incomeAccountId: INCOME_ID,
        expenseAccountId: EXPENSE_ID,
        assetAccountId: ASSET_ID,
        defaultCostCentreId: CC_ID,
        defaultProfitCentreId: PC_ID,
        preferredSupplierId: SUPPLIER_ID,
        supplierPartNumber: "CIPLA-AMX",
        leadTimeDays: 5,
        brand: "Cipla",
        mpn: "MPN-500",
        barcode: "8901234567890",
        countryOfOrigin: "IN",
        notes: "Store below 25C",
        tags: ["Pharma", "ColdChain"],
      },
      {
        openingBalances: [
          {
            branchGstinId: BRANCH_ID,
            branchLabel: "Mumbai Main Branch",
            godownId: GODOWN_A,
            batchName: "B-2026-01",
            manufacturingDate: "2026-02-01",
            expiryDate: "2027-02-01",
            quantity: "20.0000",
            rate: "85.00",
            occurredOn: "2026-04-01",
          },
          {
            branchGstinId: BRANCH_ID,
            branchLabel: "Mumbai Main Branch",
            godownId: GODOWN_B,
            batchName: "B-2026-02",
            manufacturingDate: "2026-03-01",
            expiryDate: "2027-03-01",
            quantity: "15.0000",
            rate: "100.00",
            occurredOn: "2026-04-01",
          },
        ],
      },
    );

    expect(formData.sku).toBe("AMX-500");
    expect(formData.defaultGodownId).toBe(GODOWN_A);
    expect(formData.godownId).toBe(GODOWN_A);
    expect(formData.trackExpiry).toBe(true);
    expect(formData.shelfLifeDays).toBe(365);
    expect(formData.expiryAlertDays).toBe(45);
    expect(formData.reorderMinOrderQty).toBe("20.0000");
    expect(formData.reorderMaxOrderQty).toBe("100.0000");
    expect(formData.maxStockLevel).toBe("250.0000");
    expect(formData.reorderQuantity).toBe("40.0000");
    expect(formData.safetyStock).toBe("25.0000");
    expect(formData.defaultCostCentreId).toBe(CC_ID);
    expect(formData.defaultProfitCentreId).toBe(PC_ID);
    expect(formData.openingBalances).toHaveLength(2);
    expect(formData.openingQuantity).toBe("35.0000");
    expect(formData.openingValue).toBe("3200.00"); // 20*85 + 15*100 = 1700 + 1500
    expect(formData.openingRate).toBe("91.43"); // 3200 / 35

    const parsed = itemFormSchema.safeParse(formData);
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;

    const payload = mapFormDataToItemSavePayload(parsed.data);
    expect(payload.sku).toBe("AMX-500");
    expect(payload.defaultGodownId).toBe(GODOWN_A);
    expect(payload.reorderMinOrderQty).toBe("20.0000");
    expect(payload.reorderMaxOrderQty).toBe("100.0000");
    expect(payload.trackExpiry).toBe(true);
    expect(payload.shelfLifeDays).toBe(365);
    expect(payload.expiryAlertDays).toBe(45);
    expect(payload.openingBalances).toHaveLength(2);
    expect(payload.openingBalances?.[0]?.batchName).toBe("B-2026-01");
    expect(payload.openingBalances?.[1]?.godownId).toBe(GODOWN_B);
    expect(payload.defaultCostCentreId).toBe(CC_ID);
    expect(payload.defaultProfitCentreId).toBe(PC_ID);
  });

  it("enforces openingLocked by omitting openingBalances from edit payload when movements exist", () => {
    const formData = mapStockItemRecordToFormData(
      {
        id: "12345678-1234-4123-8123-123456789012",
        name: "Locked Stock Item",
        stockGroupId: GROUP_ID,
        unitId: UNIT_ID,
        taxability: "taxable",
        gstRate: "18",
        openingQuantity: "10.0000",
        openingRate: "50.00",
        openingValue: "500.00",
      },
      {
        openingBalances: [
          {
            godownId: GODOWN_A,
            quantity: "10.0000",
            rate: "50.00",
            occurredOn: "2026-04-01",
          },
        ],
      },
    );
    const payload = mapFormDataToItemSavePayload(formData, {
      openingLocked: true,
    });
    expect(payload.openingBalances).toBeUndefined();
  });

  it("rejects expiry date earlier than manufacturing date & duplicate godown+batch", () => {
    const badDates = itemFormSchema.safeParse({
      ...mapStockItemRecordToFormData({
        id: "12345678-1234-4123-8123-123456789012",
        name: "Bad Batch Dates",
        stockGroupId: GROUP_ID,
        unitId: UNIT_ID,
        gstRate: "12",
        isBatchWise: true,
        trackExpiry: true,
      }),
      openingBalances: [
        {
          godownId: GODOWN_A,
          batchName: "LOT-1",
          manufacturingDate: "2026-06-01",
          expiryDate: "2026-05-01",
          quantity: "10",
          rate: "20",
        },
      ],
    });
    expect(badDates.success).toBe(false);

    const dupBatch = itemFormSchema.safeParse({
      ...mapStockItemRecordToFormData({
        id: "12345678-1234-4123-8123-123456789012",
        name: "Dup Batch Item",
        stockGroupId: GROUP_ID,
        unitId: UNIT_ID,
        gstRate: "12",
        isBatchWise: true,
      }),
      openingBalances: [
        { godownId: GODOWN_A, batchName: "LOT-1", quantity: "5", rate: "10" },
        { godownId: GODOWN_A, batchName: "lot-1", quantity: "8", rate: "12" },
      ],
    });
    expect(dupBatch.success).toBe(false);
  });

  it("summarizes opening rows in Decimal precision without float drift", () => {
    const summary = summarizeOpeningStockRows([
      { quantity: "0.1", rate: "0.2" },
      { quantity: "3", rate: "100.33" },
    ]);
    expect(summary.totalQuantity).toBe("3.1000");
    expect(summary.totalValue).toBe("301.01"); // 0.02 + 300.99
  });

  it("computes batch expiry statuses accurately across expired/soon/healthy", () => {
    expect(computeBatchExpiryStatus("2026-04-10", "2026-04-11", 30)).toEqual({
      status: "expired",
      daysToExpiry: -1,
    });
    expect(computeBatchExpiryStatus("2026-05-05", "2026-04-11", 30)).toEqual({
      status: "expiring_soon",
      daysToExpiry: 24,
    });
    expect(computeBatchExpiryStatus("2026-08-01", "2026-04-11", 30)).toEqual({
      status: "healthy",
      daysToExpiry: 112,
    });
  });
});

describe("M8 Intelligent Reorder Suggested Order Engine", () => {
  it("marks healthy when available stock > reorder level", () => {
    const res = computeReorderSuggestion({
      currentAvailableStock: "51",
      reorderLevel: "50",
      minOrderQty: "20",
      maxOrderQty: "100",
    });
    expect(res.needsReorder).toBe(false);
    expect(res.status).toBe("healthy");
    expect(res.suggestedOrderQty).toBe("0.0000");
  });

  it("floors shortfall to MOQ when stock == reorder level or shortfall < MOQ", () => {
    const atReorder = computeReorderSuggestion({
      currentAvailableStock: "50",
      reorderLevel: "50",
      minOrderQty: "25",
      maxOrderQty: "100",
    });
    expect(atReorder.needsReorder).toBe(true);
    expect(atReorder.status).toBe("reorder_required");
    expect(atReorder.shortfallQty).toBe("0.0000");
    expect(atReorder.suggestedOrderQty).toBe("25.0000");
    expect(atReorder.moqApplied).toBe(true);
  });

  it("caps suggested order at maxOrderQty and flags capExceeded with alt-unit conversion", () => {
    const res = computeReorderSuggestion({
      currentAvailableStock: "0",
      reorderLevel: "120",
      minOrderQty: "20",
      maxOrderQty: "80",
      baseUnitLabel: "Nos",
      primaryAltConversion: {
        altUnitSymbol: "Box",
        baseUnitSymbol: "Nos",
        factor: "12",
      },
    });
    expect(res.needsReorder).toBe(true);
    expect(res.status).toBe("out_of_stock");
    expect(res.shortfallQty).toBe("120.0000");
    expect(res.suggestedOrderQty).toBe("80.0000");
    expect(res.capExceeded).toBe(true);
    expect(res.altUnitQty).toBe("6.67");
    expect(res.altUnitHint).toContain("Box");
  });

  it("validates maxOrderQty >= minOrderQty", () => {
    const invalid = validateReorderPolicy({
      reorderLevel: "50",
      minOrderQty: "100",
      maxOrderQty: "40",
    });
    expect(invalid.valid).toBe(false);
    expect(invalid.errors.reorderMaxOrderQty).toBeDefined();
  });
});

describe("Opening Stock Alternate-Unit Math & Rule A/B/C Reconciliation", () => {
  it("supports Rule A rollup with mixed base/alt units and weighted average rate", () => {
    const unitRes = validateImportedItemUnits({
      isService: false,
      baseUnitSymbol: "NOS",
      inlineConversions: [
        { altUnitSymbol: "BOX", factor: "12", role: "Purchase only" },
        { altUnitSymbol: "PKT", factor: "6", role: "Sales only" },
      ],
      defaultPurchaseUnit: "BOX",
      defaultSalesUnit: "PKT",
    });
    expect(unitRes.ok).toBe(true);

    const rec = reconcileItemOpeningStock({
      isService: false,
      baseUnitSymbol: "NOS",
      summaryQty: "0",
      summaryRate: "0",
      allocations: [
        {
          itemKey: "Bearing",
          godownName: "Delhi",
          batchName: "B-1",
          quantity: "2",
          unitSymbol: "BOX",
          rate: "1200.00",
        },
        {
          itemKey: "Bearing",
          godownName: "Mumbai",
          batchName: "B-2",
          quantity: "6",
          unitSymbol: "NOS",
          rate: "120.00",
        },
      ],
      unitFactorsBySymbol: unitRes.unitFactorsBySymbol,
      batchTracking: true,
      expiryTracking: false,
    });
    expect(rec.status).toBe("rolled_up");
    expect(rec.errors).toEqual([]);
    expect(rec.effectiveQty).toBe("30.0000"); // 2*12 + 6
    expect(rec.effectiveValue).toBe("3120.00"); // 2400 + 720
    expect(rec.effectiveRate).toBe("104.00"); // 3120 / 30
  });

  it("flags Rule C mismatch, duplicate (godown, batch), expired non-blocking warning, and supports 1-click merge", () => {
    const unitMap = new Map([
      ["NOS", "1"],
      ["BOX", "12.000000"],
    ]);
    const rec = reconcileItemOpeningStock({
      isService: false,
      baseUnitSymbol: "NOS",
      summaryQty: "50",
      summaryRate: "100",
      allocations: [
        {
          itemKey: "Bearing",
          godownName: "Delhi",
          batchName: "B1",
          expiryDate: "2020-01-01",
          quantity: "1",
          unitSymbol: "BOX",
          rate: "1200",
        },
        {
          itemKey: "Bearing",
          godownName: "Delhi",
          batchName: "B1",
          quantity: "12",
          unitSymbol: "NOS",
          rate: "110",
        },
      ],
      unitFactorsBySymbol: unitMap,
      batchTracking: true,
      expiryTracking: false,
      todayIso: "2026-11-28",
    });
    expect(rec.status).toBe("mismatch");
    expect(rec.duplicatePairs).toEqual(["Delhi / B1"]);
    expect(rec.errors.join(" ")).toMatch(/Duplicate Opening Stock/i);
    expect(rec.errors.join(" ")).toMatch(/Opening quantity mismatch/i);
    expect(rec.warnings.join(" ")).toMatch(/already expired/i);

    const merged = mergeDuplicateWorkbookAllocations(
      [
        {
          itemKey: "Bearing",
          godownName: "Delhi",
          batchName: "B1",
          quantity: "1",
          unitSymbol: "BOX",
          rate: "1200",
        },
        {
          itemKey: "Bearing",
          godownName: "Delhi",
          batchName: "B1",
          quantity: "12",
          unitSymbol: "NOS",
          rate: "110",
        },
      ],
      "NOS",
      unitMap,
    );
    expect(merged).toHaveLength(1);
    expect(merged[0]?.quantity).toBe("24.0000");
    expect(merged[0]?.rate).toBe("105.00"); // (1200 + 1320) / 24

    const orphans = findOrphanOpeningAllocations(new Set(["bearing"]), [
      {
        itemKey: "Missing Item",
        godownName: "Delhi",
        quantity: "5",
        rate: "10",
      },
      { itemKey: "Bearing", godownName: "Delhi", quantity: "5", rate: "10" },
    ]);
    expect(orphans).toHaveLength(1);
    expect(orphans[0]?.itemKey).toBe("Missing Item");
  });
});
