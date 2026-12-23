import { describe, expect, it } from "vitest";
import {
  calculateBudgetVarianceWaterfall,
  evaluatePoSpendGuardrail,
} from "../budget-waterfall";

describe("budget variance waterfall & PO spend guardrail", () => {
  it("computes waterfall steps and remaining available budget", () => {
    const res = calculateBudgetVarianceWaterfall({
      dimensionType: "cost_centre",
      dimensionId: "cc-mkt",
      dimensionName: "Marketing",
      budgetAmount: "500000.00",
      committedPoAmount: "150000.00",
      postedActualAmount: "200000.00",
    });

    expect(res.totalConsumedAmount).toBe("350000.00");
    expect(res.availableBalance).toBe("150000.00");
    expect(res.utilizationPct).toBe("70.0000");
    expect(res.isOverBudget).toBe(false);
    expect(res.waterfall).toHaveLength(4);
    expect(res.waterfall[1]?.runningTotal).toBe("350000.00");
    expect(res.waterfall[2]?.runningTotal).toBe("150000.00");
  });

  it("enforces soft warn and hard block modes on PO creation", () => {
    const warnRes = evaluatePoSpendGuardrail({
      mode: "warn",
      budgetAmount: "100000.00",
      committedPoAmount: "40000.00",
      postedActualAmount: "50000.00",
      proposedPoAmount: "25000.00",
    });
    expect(warnRes.allowed).toBe(true);
    expect(warnRes.action).toBe("warn");
    expect(warnRes.shortfallAmount).toBe("15000.00");

    const blockRes = evaluatePoSpendGuardrail({
      mode: "block",
      budgetAmount: "100000.00",
      committedPoAmount: "40000.00",
      postedActualAmount: "50000.00",
      proposedPoAmount: "25000.00",
    });
    expect(blockRes.allowed).toBe(false);
    expect(blockRes.action).toBe("block");
    expect(blockRes.requiresOverrideReason).toBe(true);

    const overrideRes = evaluatePoSpendGuardrail({
      mode: "block",
      budgetAmount: "100000.00",
      committedPoAmount: "40000.00",
      postedActualAmount: "50000.00",
      proposedPoAmount: "25000.00",
      overrideReason: "Emergency campaign approved by CFO",
    });
    expect(overrideRes.allowed).toBe(true);
    expect(overrideRes.action).toBe("warn");
  });
});
