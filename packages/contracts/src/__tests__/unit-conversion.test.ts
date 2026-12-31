import { describe, expect, it } from "vitest";
import {
  computeBaseQuantity,
  computeBaseRateFromUnit,
  computeUnitRateFromBase,
  formatConversionRatioLabel,
  formatMultiUnitBreakdown,
  validateItemUnitConversions,
} from "../unit-conversion";

describe("unit-conversion (Decimal.js)", () => {
  it("converts PCS <-> BOX <-> CTN accurately with zero drift on repeated toggles", () => {
    const baseRate = "12.50"; // ₹12.50 per PCS
    const boxFactor = "12"; // 1 BOX = 12 PCS
    const ctnFactor = "144"; // 1 CTN = 144 PCS

    // Forward conversions from canonical base rate
    expect(computeUnitRateFromBase(baseRate, boxFactor).toFixed(2)).toBe(
      "150.00",
    );
    expect(computeUnitRateFromBase(baseRate, ctnFactor).toFixed(2)).toBe(
      "1800.00",
    );
    expect(computeUnitRateFromBase(baseRate, "1").toFixed(2)).toBe("12.50");

    // Repeated round-trip from canonical base rate is lossless
    expect(
      computeBaseRateFromUnit(
        computeUnitRateFromBase(baseRate, boxFactor).toFixed(2),
        boxFactor,
      ).toFixed(2),
    ).toBe("12.50");

    // Base quantity posting math
    expect(computeBaseQuantity("5", boxFactor).toString()).toBe("60");
    expect(computeBaseQuantity("2.5", ctnFactor).toString()).toBe("360");
  });

  it("supports 6-decimal precision conversion factors", () => {
    expect(computeBaseQuantity("100", "0.002525").toString()).toBe("0.2525");
    expect(computeBaseRateFromUnit("30", "12").toFixed(6)).toBe("2.500000");
    expect(computeBaseRateFromUnit("100", "3").toFixed(6)).toBe("33.333333");
  });

  it("rejects zero, negative, NaN, duplicate, self-conversion, and >6dp factors", () => {
    const res = validateItemUnitConversions("unit-pcs", [
      { altUnitId: "unit-pcs", factor: "12" },
      { altUnitId: "unit-box", factor: "12" },
      { altUnitId: "unit-box", factor: "24" },
      { altUnitId: "unit-ctn", factor: "0" },
      { altUnitId: "unit-bag", factor: "-5" },
      { altUnitId: "unit-pack", factor: "abc" },
      { altUnitId: "unit-tin", factor: "1.1234567" },
    ]);

    expect(res.valid).toBe(false);
    expect(res.errors.length).toBeGreaterThanOrEqual(6);
    expect(res.errors.some((e) => e.includes("same as the base unit"))).toBe(
      true,
    );
    expect(res.errors.some((e) => e.includes("duplicate"))).toBe(true);
    expect(res.errors.some((e) => e.includes("greater than zero"))).toBe(true);
    expect(res.errors.some((e) => e.includes("6 decimal places"))).toBe(true);
  });

  it("formats ratio labels as 1 ALT = factor BASE (never inverted) and multi-unit breakdowns", () => {
    expect(formatConversionRatioLabel("BOX", "12", "PCS")).toBe(
      "1 BOX = 12 PCS",
    );

    const breakdown = formatMultiUnitBreakdown("120", "PCS", [
      { unitSymbol: "CTN", factor: "24", role: "purchase" },
      { unitSymbol: "BOX", factor: "12", role: "sales" },
    ]);
    expect(breakdown.primary).toBe("120 PCS");
    expect(breakdown.equivalents).toEqual([
      { unitSymbol: "CTN", factor: "24", quantity: "5", role: "purchase" },
      { unitSymbol: "BOX", factor: "12", quantity: "10", role: "sales" },
    ]);
  });
});
