import { describe, expect, it } from "vitest";
import {
  HIERARCHY_PATH_SEPARATOR,
  assertNoHierarchyCycleAndDepth,
  buildFullHierarchyPath,
  buildFullPathMap,
  convertAltToBaseQty,
  convertBaseToAltQty,
  parseHierarchyPathSegments,
  resolveInheritedGroupCpcDefaults,
  validateDefaultTransactionUnits,
  validateItemUnitConversions,
} from "../index";

describe("M3 pure hierarchy depth, full_path, and alternate-unit conversion math", () => {
  it("supports unlimited hierarchy depth while rejecting self/descendant cycles", () => {
    const chain = [
      { id: "1", name: "Electrical", parentId: null },
      { id: "2", name: "Switchgear", parentId: "1" },
      { id: "3", name: "MCB", parentId: "2" },
      { id: "4", name: "Three Pole", parentId: "3" },
      { id: "5", name: "32A", parentId: "4" },
      { id: "6", name: "Curve C", parentId: "5" },
      { id: "7", name: "Industrial", parentId: "6" },
    ];

    const res = assertNoHierarchyCycleAndDepth(chain, "8", "7");
    expect(res.depth).toBe(8);
    expect(res.hierarchyPath).toBe("1/2/3/4/5/6/7/8");

    expect(() => assertNoHierarchyCycleAndDepth(chain, "2", "2")).toThrow(
      /own parent/i,
    );
    expect(() => assertNoHierarchyCycleAndDepth(chain, "2", "6")).toThrow(
      /circular/i,
    );

    const pathMap = buildFullPathMap(chain);
    expect(HIERARCHY_PATH_SEPARATOR).toBe(" > ");
    expect(pathMap.get("4")).toBe("Electrical > Switchgear > MCB > Three Pole");
    expect(buildFullHierarchyPath(chain, "7")).toBe(
      "Electrical > Switchgear > MCB > Three Pole > 32A > Curve C > Industrial",
    );
    expect(parseHierarchyPathSegments("Electrical > Switchgear > MCB")).toEqual([
      "Electrical",
      "Switchgear",
      "MCB",
    ]);
  });

  it("validates alternate unit conversion factors (1 alt = factor × base) and edge cases", () => {
    const valid = validateItemUnitConversions("pcs-id", [
      { altUnitId: "box-id", factor: "12.5" },
      { altUnitId: "carton-id", factor: "0.000001" },
    ]);
    expect(valid).toEqual([
      {
        altUnitId: "box-id",
        baseUnitId: "pcs-id",
        factor: "12.500000",
        role: "both",
        sortOrder: 0,
      },
      {
        altUnitId: "carton-id",
        baseUnitId: "pcs-id",
        factor: "0.000001",
        role: "both",
        sortOrder: 1,
      },
    ]);

    expect(convertAltToBaseQty("3", "12.500000", 4)).toBe("37.5000");
    expect(convertBaseToAltQty("25", "12.500000", 4)).toBe("2.0000");

    expect(() =>
      validateItemUnitConversions("pcs-id", [
        { altUnitId: "pcs-id", factor: "12" },
      ]),
    ).toThrow(/cannot be the same/i);

    expect(() =>
      validateItemUnitConversions("pcs-id", [
        { altUnitId: "box-id", factor: "0" },
      ]),
    ).toThrow(/positive number/i);

    expect(() =>
      validateItemUnitConversions("pcs-id", [
        { altUnitId: "box-id", factor: "-5" },
      ]),
    ).toThrow(/positive number/i);

    expect(() =>
      validateItemUnitConversions("pcs-id", [
        { altUnitId: "box-id", factor: "1.1234567" },
      ]),
    ).toThrow(/6 decimal places/i);

    expect(() =>
      validateItemUnitConversions("pcs-id", [
        { altUnitId: "box-id", factor: "12" },
        { altUnitId: "box-id", factor: "24" },
      ]),
    ).toThrow(/only once/i);

    expect(() =>
      validateItemUnitConversions("pcs-id", [
        { altUnitId: "box-id", baseUnitId: "ctn-id", factor: "12" },
        { altUnitId: "ctn-id", baseUnitId: "box-id", factor: "0.083333" },
      ]),
    ).toThrow(/circular/i);
  });

  it("validates alternate unit roles and default purchase/sales unit compatibility", () => {
    const normalized = validateItemUnitConversions("pcs-id", [
      { altUnitId: "ctn-id", factor: "24", role: "Purchase only" },
      { altUnitId: "box-id", factor: "6", role: "Sales only" },
      { altUnitId: "pal-id", factor: "240", role: "Packaging" },
    ]);
    expect(normalized.map((r) => r.role)).toEqual([
      "purchase",
      "sales",
      "packaging",
    ]);

    expect(
      validateDefaultTransactionUnits({
        baseUnitId: "pcs-id",
        conversions: normalized,
        defaultPurchaseUnitId: "ctn-id",
        defaultSalesUnitId: "box-id",
      }),
    ).toEqual({ valid: true, errors: {} });

    const invalidDefaults = validateDefaultTransactionUnits({
      baseUnitId: "pcs-id",
      conversions: normalized,
      defaultPurchaseUnitId: "box-id",
      defaultSalesUnitId: "pal-id",
    });
    expect(invalidDefaults.valid).toBe(false);
    expect(invalidDefaults.errors.defaultPurchaseUnitId).toMatch(/restricted/i);
    expect(invalidDefaults.errors.defaultSalesUnitId).toMatch(/restricted/i);
  });

  it("walks stock group parent chain to inherit Profit Centre and Cost Centre defaults without cycling", () => {
    const groups = [
      {
        id: "root",
        name: "Office & Packaging",
        parentId: null,
        defaultProfitCentreId: "pc-office",
        defaultCostCentreId: null,
      },
      {
        id: "child",
        name: "Stationery",
        parentId: "root",
        defaultProfitCentreId: null,
        defaultCostCentreId: "cc-admin",
      },
      {
        id: "leaf",
        name: "Copier Paper",
        parentId: "child",
        defaultProfitCentreId: null,
        defaultCostCentreId: null,
      },
    ];

    expect(resolveInheritedGroupCpcDefaults(groups, "leaf")).toEqual({
      defaultProfitCentreId: "pc-office",
      profitCentreSourceGroupName: "Office & Packaging",
      defaultCostCentreId: "cc-admin",
      costCentreSourceGroupName: "Stationery",
    });

    // Cycle protection
    const cyclic = [
      {
        id: "a",
        name: "A",
        parentId: "b",
        defaultProfitCentreId: null,
        defaultCostCentreId: null,
      },
      {
        id: "b",
        name: "B",
        parentId: "a",
        defaultProfitCentreId: "pc-b",
        defaultCostCentreId: null,
      },
    ];
    expect(resolveInheritedGroupCpcDefaults(cyclic, "a")).toEqual({
      defaultProfitCentreId: "pc-b",
      profitCentreSourceGroupName: "B",
      defaultCostCentreId: null,
      costCentreSourceGroupName: null,
    });
  });
});
