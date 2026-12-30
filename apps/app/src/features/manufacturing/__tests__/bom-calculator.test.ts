import { describe, expect, it } from "vitest";
import {
  calculateBomManufacturingRun,
  type BomDefinition,
} from "../bom-calculator";

const sampleBom: BomDefinition = {
  bomId: "bom-widget-01",
  name: "Widget Assembly",
  finishedGoodItemId: "fg-widget",
  finishedGoodItemName: "Widget Pro",
  finishedGoodAccountId: "acct-fg",
  uom: "PCS",
  baseOutputQty: "10",
  standardYieldPct: "95",
  overheadPerUnit: "25.00",
  overheadAccountId: "acct-overhead",
  usageVarianceAccountId: "acct-mfg-variance",
  components: [
    {
      stockItemId: "rm-steel",
      itemName: "Steel Sheet",
      uom: "KG",
      standardQtyPerBatch: "20",
      scrapPct: "5",
      standardUnitRate: "100.00",
      rawMaterialAccountId: "acct-rm-steel",
    },
    {
      stockItemId: "rm-bolt",
      itemName: "Hex Bolt",
      uom: "PCS",
      standardQtyPerBatch: "40",
      scrapPct: "0",
      standardUnitRate: "2.50",
      rawMaterialAccountId: "acct-rm-bolt",
    },
  ],
  byProducts: [
    {
      stockItemId: "bp-scrap",
      itemName: "Steel Scrap",
      uom: "KG",
      expectedQtyPerBatch: "1",
      recoveryUnitRate: "30.00",
      recoveryAccountId: "acct-scrap-inv",
    },
  ],
};

describe("calculateBomManufacturingRun", () => {
  it("computes standard consumption with scrap allowance and balanced draft journal", () => {
    const result = calculateBomManufacturingRun({
      bom: sampleBom,
      runDate: "2026-04-15",
      batchReference: "MFG-001",
      plannedOutputQty: "20",
    });

    expect(result.batchMultiplier).toBe("2.000000");
    // Steel: 20 * 2 = 40 net, + 5% scrap = 2 -> 42 KG * 100 = 4200.00
    expect(result.components[0]?.standardRequiredQty).toBe("42.000000");
    expect(result.components[0]?.standardCost).toBe("4200.00");
    // Bolts: 40 * 2 = 80 PCS * 2.50 = 200.00
    expect(result.components[1]?.standardCost).toBe("200.00");
    // By-product scrap: 1 * 2 = 2 KG * 30 = 60.00
    expect(result.totalByProductRecovery).toBe("60.00");
    // Overhead: 20 * 25 = 500.00
    expect(result.overheadCost).toBe("500.00");
    // Net FG cost = 4200 + 200 + 500 - 60 = 4840.00
    expect(result.netFinishedGoodCost).toBe("4840.00");
    expect(result.effectiveUnitCost).toBe("242.000000");
    expect(result.actualYieldPct).toBe("100.0000");
    expect(result.yieldVariancePct).toBe("5.0000");

    expect(result.journalDraft.status).toBe("draft");
    expect(result.journalDraft.voucherType).toBe("stock_journal");
    expect(result.journalDraft.isBalanced).toBe(true);
    expect(result.journalDraft.totalDr).toBe(result.journalDraft.totalCr);
  });

  it("captures unfavorable material usage and rate variance into variance account", () => {
    const result = calculateBomManufacturingRun({
      bom: sampleBom,
      runDate: "2026-04-16",
      plannedOutputQty: "10",
      actualOutputQty: "9",
      actualConsumptions: [
        {
          stockItemId: "rm-steel",
          actualQty: "23", // std 21 -> +2 KG unfavorable * 100 = +200
          actualUnitRate: "110.00", // +10 * 23 = +230 rate variance
        },
        {
          stockItemId: "rm-bolt",
          actualQty: "38", // std 40 -> -2 PCS favorable * 2.50 = -5
        },
      ],
    });

    expect(result.actualYieldPct).toBe("90.0000");
    expect(result.yieldVariancePct).toBe("-5.0000");
    expect(result.totalMaterialUsageVariance).toBe("195.00");
    expect(result.totalMaterialRateVariance).toBe("230.00");
    expect(result.journalDraft.isBalanced).toBe(true);
    expect(
      result.journalDraft.lines.some(
        (l) =>
          l.accountId === "acct-mfg-variance" &&
          l.side === "dr" &&
          l.amount === "425.00",
      ),
    ).toBe(true);
  });

  it("absorbs variances into finished goods when no variance account is provided", () => {
    const bomNoVar: BomDefinition = {
      ...sampleBom,
      usageVarianceAccountId: undefined,
    };
    const result = calculateBomManufacturingRun({
      bom: bomNoVar,
      runDate: "2026-04-17",
      plannedOutputQty: "10",
      actualConsumptions: [
        { stockItemId: "rm-steel", actualQty: "25", actualUnitRate: "100.00" },
        { stockItemId: "rm-bolt", actualQty: "40", actualUnitRate: "2.50" },
      ],
    });

    // Actual raw = 2500 + 100 = 2600, overhead = 250, scrap = 30 -> net FG = 2820
    expect(result.netFinishedGoodCost).toBe("2820.00");
    expect(result.journalDraft.isBalanced).toBe(true);
  });

  it("rejects non-positive baseOutputQty or plannedOutputQty", () => {
    expect(() =>
      calculateBomManufacturingRun({
        bom: { ...sampleBom, baseOutputQty: "0" },
        runDate: "2026-04-15",
        plannedOutputQty: "10",
      }),
    ).toThrow(/baseOutputQty/);

    expect(() =>
      calculateBomManufacturingRun({
        bom: sampleBom,
        runDate: "2026-04-15",
        plannedOutputQty: "-5",
      }),
    ).toThrow(/plannedOutputQty/);
  });
});
