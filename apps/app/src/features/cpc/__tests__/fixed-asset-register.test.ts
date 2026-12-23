import { describe, expect, it } from "vitest";
import {
  calculateBookAssetDepreciation,
  calculateTaxBlockDepreciation,
} from "../fixed-asset-register";

describe("fixed asset register dual-method depreciation", () => {
  it("calculates SLM book depreciation and respects salvage floor", () => {
    const res = calculateBookAssetDepreciation({
      assetId: "a1",
      assetCode: "FA-001",
      assetName: "CNC Machine",
      method: "SLM",
      originalCost: "100000.00",
      salvageValue: "10000.00",
      openingWdv: "20000.00",
      usefulLifeYears: "5", // annual dep = 18000, remaining depreciable = 10000
      daysUsedInPeriod: 365,
      daysInFiscalYear: 365,
      depreciationExpenseAccountId: "acct-dep-exp",
      accumulatedDepreciationAccountId: "acct-accum-dep",
    });

    expect(res.depreciationAmount).toBe("10000.00");
    expect(res.closingWdv).toBe("10000.00");
    expect(res.salvageFloorApplied).toBe(true);
    expect(res.statutoryStatus).toBe("UNRESOLVED");
    expect(res.journalDraft.status).toBe("draft");
  });

  it("calculates WDV book depreciation with pro-rata days", () => {
    const res = calculateBookAssetDepreciation({
      assetId: "a2",
      assetCode: "FA-002",
      assetName: "Laptop Fleet",
      method: "WDV",
      originalCost: "200000.00",
      salvageValue: "10000.00",
      openingWdv: "200000.00",
      annualRatePct: "40",
      daysUsedInPeriod: 182,
      daysInFiscalYear: 365,
      depreciationExpenseAccountId: "acct-dep-exp",
      accumulatedDepreciationAccountId: "acct-accum-dep",
    });

    // 200000 * 40% * (182/365) = 39890.41
    expect(res.depreciationAmount).toBe("39890.41");
    expect(res.closingWdv).toBe("160109.59");
    expect(res.salvageFloorApplied).toBe(false);
  });

  it("calculates Income Tax block depreciation with full/half year split", () => {
    const res = calculateTaxBlockDepreciation({
      blockId: "blk-pm-15",
      blockName: "Plant & Machinery (15%)",
      blockRatePct: "15",
      openingWdv: "500000.00",
      additionsFullYear: "200000.00",
      additionsHalfYear: "100000.00",
      disposalProceeds: "50000.00",
    });

    // Net pool = 750000; half pool = 100000 @ 7.5% = 7500; full pool = 650000 @ 15% = 97500
    expect(res.netPoolValue).toBe("750000.00");
    expect(res.depreciationFullRatePool).toBe("97500.00");
    expect(res.depreciationHalfRatePool).toBe("7500.00");
    expect(res.totalDepreciation).toBe("105000.00");
    expect(res.closingWdv).toBe("645000.00");
    expect(res.shortTermCapitalGain).toBe("0.00");
    expect(res.statutoryStatus).toBe("UNRESOLVED");
  });

  it("computes STCG when disposal proceeds exceed tax block value", () => {
    const res = calculateTaxBlockDepreciation({
      blockId: "blk-comp-40",
      blockName: "Computers (40%)",
      blockRatePct: "40",
      openingWdv: "100000.00",
      additionsFullYear: "0.00",
      additionsHalfYear: "0.00",
      disposalProceeds: "135000.00",
    });

    expect(res.totalDepreciation).toBe("0.00");
    expect(res.closingWdv).toBe("0.00");
    expect(res.shortTermCapitalGain).toBe("35000.00");
  });
});
