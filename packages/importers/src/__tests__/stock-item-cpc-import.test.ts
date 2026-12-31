import { describe, expect, it } from "vitest";
import { csvItemSchema } from "../index";
import { FieldMappingEngine } from "../field-mapper";

describe("stock item Cost & Profit Centre spreadsheet import", () => {
  it("auto-maps UK/US spellings, codes, and abbreviations for Cost & Profit Centres", () => {
    const cases: Array<{ header: string; expected: string }> = [
      { header: "Cost Centre", expected: "defaultCostCentre" },
      { header: "Cost Center", expected: "defaultCostCentre" },
      { header: "Default Cost Centre", expected: "defaultCostCentre" },
      { header: "Cost Centre Code", expected: "defaultCostCentre" },
      { header: "Department", expected: "defaultCostCentre" },
      { header: "Profit Centre", expected: "defaultProfitCentre" },
      { header: "Profit Center", expected: "defaultProfitCentre" },
      { header: "Default Profit Centre", expected: "defaultProfitCentre" },
      { header: "Profit Centre Code", expected: "defaultProfitCentre" },
      { header: "Branch / Profit Centre", expected: "defaultProfitCentre" },
    ];

    for (const c of cases) {
      const result = FieldMappingEngine.autoMapColumns({
        entityType: "items",
        headers: ["Item Name", "Base Unit", c.header],
        sampleRows: [["Brass Diya", "Nos", "Jaipur Workshop"]],
      });
      expect(result.columnMap[c.expected]).toBe(2);
    }
  });

  it("retains defaultCostCentre and defaultProfitCentre through csvItemSchema Zod parse", () => {
    const parsed = csvItemSchema.parse({
      kind: "items",
      name: "Brass Diya",
      group: "Lighting",
      unit: "Nos",
      gstRate: "12",
      openingQty: "10",
      openingRate: "100",
      sellingPrice: "180",
      defaultCostCentre: "Jaipur Workshop",
      defaultProfitCentre: "PC-RETAIL-MH",
    });

    expect(parsed.defaultCostCentre).toBe("Jaipur Workshop");
    expect(parsed.defaultProfitCentre).toBe("PC-RETAIL-MH");
  });
});
