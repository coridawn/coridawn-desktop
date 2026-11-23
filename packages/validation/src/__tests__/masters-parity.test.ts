import { describe, expect, it } from "vitest";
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
} from "../masters";

describe("Wave 2: Shared Master Schemas Parity", () => {
  it("never defaults Party or Godown stateCode to '27' when company stateCode differs or is unset", () => {
    const partyHr = defaultPartyValues({ stateCode: "06" });
    expect(partyHr.stateCode).toBe("06");
    expect(partyHr.billWiseEnabled).toBe(true);

    const partyUnset = defaultPartyValues({ stateCode: null });
    expect(partyUnset.stateCode).toBeNull();

    const godownGj = defaultGodownValues({ stateCode: "24" });
    expect(godownGj.stateCode).toBe("24");
  });

  it("enforces UQC + compound fields in stockUnitFormSchema", () => {
    const simple = stockUnitFormSchema.parse({
      ...defaultStockUnitValues(),
      name: "Kilograms",
      symbol: "Kg",
      uqc: "kgs",
    });
    expect(simple.uqc).toBe("KGS");

    expect(() =>
      stockUnitFormSchema.parse({
        name: "Box of 12",
        isSimple: false,
      }),
    ).toThrow(/Compound units require/i);
  });

  it("uses company defaultUnitId in defaultStockItemValues and validates HSN vs SAC", () => {
    const unitId = "00000000-0000-4000-8000-000000000010";
    const defaults = defaultStockItemValues({
      defaultUnitId: unitId,
      defaultUnitSymbol: "Nos",
    });
    expect(defaults.unitId).toBe(unitId);
    expect(defaults.baseUnit).toBe("Nos");

    expect(() =>
      stockItemFormSchema.parse({
        ...defaults,
        itemType: "stock",
        name: "Pump",
        hsnSac: "9983",
      }),
    ).toThrow(/SAC/i);

    expect(() =>
      stockItemFormSchema.parse({
        ...defaults,
        itemType: "service",
        name: "Repair",
        hsnSac: "8413",
      }),
    ).toThrow(/starting with 99/i);
  });

  it("validates StockGroup, StockCategory, Godown & Party GSTIN", () => {
    expect(
      stockGroupFormSchema.parse({
        ...defaultStockGroupValues(),
        name: "Raw Material",
        alias: "RM",
      }).alias,
    ).toBe("RM");

    expect(
      stockCategoryFormSchema.parse({
        ...defaultStockCategoryValues(),
        name: "Grade A",
        parentName: "Metals",
      }).parentName,
    ).toBe("Metals");

    expect(
      godownFormSchema.parse({
        ...defaultGodownValues({ stateCode: "29" }),
        name: "Bengaluru Depot",
        code: "BLR-01",
      }).stateCode,
    ).toBe("29");

    expect(() =>
      partyFormSchema.parse({
        ...defaultPartyValues({ stateCode: "27" }),
        name: "Bad Gstin Co",
        gstin: "27AAPFU0939F1ZA",
      }),
    ).toThrow(/checksum/i);
  });
});
