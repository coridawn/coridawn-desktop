import { describe, expect, it } from "vitest";
import {
  FIELD_REGISTRY,
  createDefaultItemFormData,
  itemFormSchema,
  mapFormDataToItemSavePayload,
  mapStockItemRecordToFormData,
  type CanonicalStockItemRecord,
  type FieldEntity,
} from "@coridawn/contracts";
import {
  defaultGodownValues,
  defaultPartyValues,
  defaultStockCategoryValues,
  defaultStockGroupValues,
  defaultStockItemValues,
  defaultStockUnitValues,
  godownFormSchema,
  partyFormSchema,
  stockCategoryFormSchema,
  stockGroupFormSchema,
  stockItemFormSchema,
  stockUnitFormSchema,
} from "@coridawn/validation/masters";
import {
  REQUIRED_PARITY_ENTITIES,
  verifyFullParity,
  verifyParityRegistry,
} from "../parity";
import { buildValidEntityFixture, compareRoundTripRecord } from "../round-trip";

describe("p1-4 persistence parity registry & round-trip harness", () => {
  it("registers all required entities without missing or unregistered DB columns", () => {
    const basic = verifyParityRegistry();
    expect(basic.ok).toBe(true);
    expect(basic.missingEntities).toEqual([]);
    expect(basic.invalidSpecs).toEqual([]);

    const full = verifyFullParity({ strict: false });
    expect(full.duplicateKeys).toEqual([]);
    expect(full.missingDbColumns).toEqual([]);
    expect(full.unregisteredDbColumns).toEqual([]);
    expect(full.unmappedInventoryFields).toEqual([]);
    expect(full.brokenInventoryMappings).toEqual([]);
    expect(full.openManifestNoColumn).toEqual([]);
  });

  it("generates deterministic privacy-safe round-trip fixtures for every parity entity", () => {
    for (const entity of REQUIRED_PARITY_ENTITIES as readonly FieldEntity[]) {
      const { specs, payload } = buildValidEntityFixture(entity, 1);
      expect(specs.length).toBeGreaterThan(0);

      const cmp = compareRoundTripRecord(specs, payload, { ...payload });
      expect(cmp.ok).toBe(true);
      expect(cmp.checked).toBe(specs.length);
      expect(cmp.mismatches).toEqual([]);
    }
  });

  it("honors exact vs normalized roundTrip comparison semantics", () => {
    const itemSpecs = FIELD_REGISTRY.filter(
      (s) => s.entity === "stock_item" && s.persistence === "stored",
    );
    const rateSpec = itemSpecs.find((s) => s.key === "standardSellingPrice");
    const gstSpec = itemSpecs.find((s) => s.key === "gstRate");
    const nameSpec = itemSpecs.find((s) => s.key === "name");
    expect(rateSpec).toBeDefined();
    expect(gstSpec).toBeDefined();
    expect(nameSpec).toBeDefined();

    const normRes = compareRoundTripRecord(
      [rateSpec!, gstSpec!],
      { standardSellingPrice: "1500.5", gstRate: "18" },
      { standardSellingPrice: "1500.50", gstRate: "18.00" },
    );
    expect(normRes.ok).toBe(true);

    const exactFail = compareRoundTripRecord(
      [nameSpec!],
      { name: "Widget Pro" },
      { name: "widget pro" },
    );
    expect(exactFail.ok).toBe(false);
    expect(exactFail.mismatches[0]?.key).toBe("name");
  });

  it("round-trips CanonicalItemFormData through itemFormSchema -> save payload -> record hydrator", () => {
    const groupId = "00000000-0000-4000-8000-000000000101";
    const unitId = "00000000-0000-4000-8000-000000000102";
    const godownId = "00000000-0000-4000-8000-000000000103";
    const accountId = "00000000-0000-4000-8000-000000000104";

    const defaults = createDefaultItemFormData({
      initialType: "stock",
      defaultGroupId: groupId,
      defaultUnitId: unitId,
      defaultGodownId: godownId,
      booksBeginDate: "2026-04-01",
    });

    const input = {
      ...defaults,
      name: "Industrial Bearing 6205",
      sku: "BRG-6205",
      alias: "6205ZZ",
      description: "Deep groove ball bearing",
      hsnSac: "84821011",
      gstRate: "18.00",
      sellingPrice: "420.00",
      buyingPrice: "310.00",
      mrp: "499.00",
      eanUpc: "8901234567890",
      asin: "B0TEST0001",
      customsTariffDuty: "7.50",
      eInvoiceApplicable: false,
      eWayBillThresholdOverride: "50000.00",
      mrpBasedTax: true,
      abatementRate: "10.00",
      isBomActive: true,
      productionUnit: "1 Box",
      byProducts: "Scrap Steel",
      stockAccountId: accountId,
      cogsAccountId: accountId,
      adjustmentAccountId: accountId,
      ppvAccountId: accountId,
      grirAccountId: accountId,
      altRatioNumerator: 12,
      altRatioDenominator: 1,
    };

    const parsed = itemFormSchema.parse(input);
    const savePayload = mapFormDataToItemSavePayload(parsed);

    const mockDbRecord: CanonicalStockItemRecord = {
      id: "00000000-0000-4000-8000-000000000199",
      version: savePayload.version,
      name: savePayload.name,
      sku: savePayload.sku,
      alias: savePayload.alias,
      description: savePayload.description,
      stockGroupId: savePayload.stockGroupId,
      stockCategoryId: savePayload.stockCategoryId,
      defaultGodownId: savePayload.defaultGodownId,
      unitId: savePayload.unitId,
      alternateUnitId: savePayload.alternateUnitId,
      altConversion: savePayload.altConversion,
      altRatioNumerator: savePayload.altRatioNumerator,
      altRatioDenominator: savePayload.altRatioDenominator,
      hsnSac: savePayload.hsnSac,
      hsnDescription: savePayload.hsnDescription,
      taxCalculationType: savePayload.taxCalculationType,
      sellingPrice: savePayload.sellingPrice,
      buyingPrice: savePayload.buyingPrice,
      mrp: savePayload.mrp,
      taxInclusive: savePayload.taxInclusive,
      isTaxInclusivePurchase: savePayload.isTaxInclusivePurchase,
      gstRate: savePayload.gstRate,
      gstSupplyType: savePayload.gstSupplyType,
      taxability: savePayload.taxability,
      reverseCharge: savePayload.reverseCharge,
      itcEligibility: savePayload.itcEligibility,
      cessRate: savePayload.cessRate,
      cessPerUnitPaise: savePayload.cessPerUnitPaise,
      status: savePayload.status,
      itemType: savePayload.itemType,
      eanUpc: savePayload.eanUpc,
      asin: savePayload.asin,
      customsTariffDuty: savePayload.customsTariffDuty,
      eInvoiceApplicable: savePayload.eInvoiceApplicable,
      eWayBillThresholdOverride: savePayload.eWayBillThresholdOverride,
      mrpBasedTax: savePayload.mrpBasedTax,
      abatementRate: savePayload.abatementRate,
      isBomActive: savePayload.isBomActive,
      productionUnit: savePayload.productionUnit,
      byProducts: savePayload.byProducts,
      stockAccountId: savePayload.stockAccountId,
      cogsAccountId: savePayload.cogsAccountId,
      adjustmentAccountId: savePayload.adjustmentAccountId,
      ppvAccountId: savePayload.ppvAccountId,
      grirAccountId: savePayload.grirAccountId,
      valuationMethod: savePayload.valuationMethod,
      allowNegativeStock: savePayload.allowNegativeStock,
      sellOutOfStock: savePayload.sellOutOfStock,
      isBatchWise: savePayload.isBatchWise,
      trackExpiry: savePayload.trackExpiry,
      shelfLifeDays: savePayload.shelfLifeDays,
      expiryAlertDays: savePayload.expiryAlertDays,
      isSerialWise: savePayload.isSerialWise,
    };

    const hydrated = mapStockItemRecordToFormData(mockDbRecord);

    const checkedKeys = [
      "name",
      "sku",
      "alias",
      "description",
      "hsnSac",
      "gstRate",
      "standardSellingPrice",
      "mrp",
      "eanUpc",
      "asin",
      "customsTariffDuty",
      "eInvoiceApplicable",
      "eWayBillThresholdOverride",
      "mrpBasedTax",
      "abatementRate",
      "isBomActive",
      "productionUnit",
      "byProducts",
      "stockAccountId",
      "cogsAccountId",
      "adjustmentAccountId",
      "ppvAccountId",
      "grirAccountId",
      "altRatioNumerator",
      "altRatioDenominator",
    ];
    const specs = FIELD_REGISTRY.filter(
      (s) => s.entity === "stock_item" && checkedKeys.includes(s.key),
    );
    const cmp = compareRoundTripRecord(
      specs,
      {
        ...(input as unknown as Record<string, unknown>),
        standardSellingPrice: input.sellingPrice,
      },
      {
        ...(hydrated as unknown as Record<string, unknown>),
        standardSellingPrice: hydrated.sellingPrice,
      },
    );
    expect(cmp.mismatches).toEqual([]);
    expect(cmp.ok).toBe(true);
  });

  it("validates master default hydrators against their Zod form schemas", () => {
    expect(
      godownFormSchema.safeParse({
        ...defaultGodownValues(),
        name: "West Depot",
      }).success,
    ).toBe(true);
    expect(
      stockGroupFormSchema.safeParse({
        ...defaultStockGroupValues(),
        name: "Electronics",
      }).success,
    ).toBe(true);
    expect(
      stockCategoryFormSchema.safeParse({
        ...defaultStockCategoryValues(),
        name: "Raw Material",
      }).success,
    ).toBe(true);
    expect(
      stockUnitFormSchema.safeParse({
        ...defaultStockUnitValues(),
        name: "Pieces",
        symbol: "PCS",
      }).success,
    ).toBe(true);
    expect(
      partyFormSchema.safeParse({
        ...defaultPartyValues(),
        name: "Synth Traders",
        stateCode: "27",
      }).success,
    ).toBe(true);
    expect(
      stockItemFormSchema.safeParse({
        ...defaultStockItemValues(),
        name: "Copper Coil",
        baseUnit: "PCS",
      }).success,
    ).toBe(true);
  });
});
