import { describe, expect, it } from "vitest";
import Decimal from "decimal.js";
import {
  applyPackRoleChange,
  buildLiveCheck,
  compoundBreakdown,
  formatUnitLabel,
  resolvePackRows,
  wouldCreateCycle,
} from "../unit-ladder";

const BASE = "pcs";
const dozen = { altUnitId: "dozen", parentUnitId: BASE, parentFactor: "12" };
const carton = {
  altUnitId: "carton",
  parentUnitId: "dozen",
  parentFactor: "10",
};

describe("unit ladder", () => {
  it("1 Dozen = 12 Pcs, never 1", () => {
    const [r] = resolvePackRows(BASE, [dozen]);
    expect(r!.factorToBase!.toString()).toBe("12");
    const check = buildLiveCheck({
      baseLabel: "Pcs",
      packs: [{ label: "Dozen", factorToBase: r!.factorToBase! }],
    });
    expect(check.equations).toEqual(["1 Dozen = 12 Pcs"]);
    expect(check.example).toBe("2 Dozen = 24 Pcs");
    expect(check.example).not.toContain("6 Pcs = 6 Dozen");
    expect(
      compoundBreakdown(18, "Pcs", [
        { label: "Dozen", factorToBase: new Decimal(12) },
      ]),
    ).toBe("18 Pcs = 1 Dozen + 6 Pcs");
  });

  it("rejects empty / zero / NaN instead of falling back to 1", () => {
    for (const bad of ["", "0", "-3", "abc"]) {
      const [r] = resolvePackRows(BASE, [{ ...dozen, parentFactor: bad }]);
      expect(r!.factorToBase).toBeNull();
      expect(r!.error).toBeTruthy();
    }
  });

  it("resolves 3-level chains", () => {
    const rows = resolvePackRows(BASE, [dozen, carton]);
    expect(rows[1]!.factorToBase!.toString()).toBe("120");
    const check = buildLiveCheck({
      baseLabel: "Pcs",
      packs: [
        { label: "Dozen", factorToBase: rows[0]!.factorToBase! },
        {
          label: "Carton",
          factorToBase: rows[1]!.factorToBase!,
          parentLabel: "Dozen",
          parentFactor: new Decimal(10),
        },
      ],
    });
    expect(check.equations[1]).toBe("1 Carton = 10 Dozen = 120 Pcs");
    expect(check.example).toBe("150 Pcs = 1 Carton + 2 Dozen + 6 Pcs");
  });

  it("formats labels without duplicates", () => {
    expect(formatUnitLabel("Dozen", "Dozen")).toBe("Dozen");
    expect(formatUnitLabel("Pieces", "Pcs")).toBe("Pieces (Pcs)");
  });

  it("blocks circular references", () => {
    const rows = [dozen, carton];
    expect(wouldCreateCycle(rows, "dozen", "carton", BASE)).toBe(true);
    expect(wouldCreateCycle(rows, "dozen", "dozen", BASE)).toBe(true);
    expect(wouldCreateCycle(rows, "carton", "dozen", BASE)).toBe(false);
    const looped = resolvePackRows(BASE, [
      { altUnitId: "a", parentUnitId: "b", parentFactor: "2" },
      { altUnitId: "b", parentUnitId: "a", parentFactor: "2" },
    ]);
    expect(looped.every((r) => r.factorToBase === null)).toBe(true);
  });

  it("resets defaults when role no longer allows them", () => {
    const out = applyPackRoleChange({
      baseUnitId: BASE,
      altUnitId: "dozen",
      nextRole: "sales",
      defaultPurchaseUnitId: "dozen",
      defaultSalesUnitId: "dozen",
    });
    expect(out.defaultPurchaseUnitId).toBe(BASE);
    expect(out.defaultSalesUnitId).toBe("dozen");
    expect(out.resetPurchase).toBe(true);
  });

  it("handles fractional units without float drift", () => {
    const [r] = resolvePackRows("g", [
      { altUnitId: "kg", parentUnitId: "g", parentFactor: "1000" },
    ]);
    expect(r!.factorToBase!.mul("2.5").toString()).toBe("2500");
  });
});
