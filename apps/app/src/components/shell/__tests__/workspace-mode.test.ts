import { describe, expect, it } from "vitest";
import {
  DEFAULT_WORKSPACE_MODE,
  TALLY_CA_PRO_SHORTCUTS,
  formatAccountingTerm,
  getRecommendedGridDensity,
  matchTallyShortcut,
  parseWorkspaceMode,
} from "../workspace-mode";

describe("workspace-mode (P3-01)", () => {
  it("defaults safely to founder mode for unknown values", () => {
    expect(DEFAULT_WORKSPACE_MODE).toBe("founder");
    expect(parseWorkspaceMode("ca_pro")).toBe("ca_pro");
    expect(parseWorkspaceMode("founder")).toBe("founder");
    expect(parseWorkspaceMode("invalid")).toBe("founder");
    expect(parseWorkspaceMode(null)).toBe("founder");
  });

  it("maps TallyPrime F4-F9 shortcuts to canonical voucher routes", () => {
    expect(TALLY_CA_PRO_SHORTCUTS.map((s) => s.key)).toEqual([
      "F4",
      "F5",
      "F6",
      "F7",
      "F8",
      "F9",
    ]);
    expect(matchTallyShortcut("f4")?.href).toBe("/vouchers/new?flow=contra");
    expect(matchTallyShortcut("F5")?.href).toBe("/vouchers/new?type=payment");
    expect(matchTallyShortcut("F6")?.href).toBe("/vouchers/new?type=receipt");
    expect(matchTallyShortcut("F7")?.href).toBe("/vouchers/new?flow=journal");
    expect(matchTallyShortcut("F8")?.href).toBe("/vouchers/new?type=sales");
    expect(matchTallyShortcut("F9")?.href).toBe("/vouchers/new?type=purchase");
    expect(matchTallyShortcut("F12")).toBeUndefined();
  });

  it("translates jargon in Founder Simple and preserves Dr/Cr precision in CA Pro", () => {
    expect(formatAccountingTerm("debit", "founder")).toBe("Money In / Expense");
    expect(formatAccountingTerm("debit", "ca_pro")).toBe("Debit (Dr)");
    expect(formatAccountingTerm("sundry_debtors", "founder")).toBe(
      "Customers who owe you",
    );
    expect(formatAccountingTerm("sundry_debtors", "ca_pro")).toBe(
      "Sundry Debtors",
    );
    expect(getRecommendedGridDensity("ca_pro")).toBe("compact");
    expect(getRecommendedGridDensity("founder")).toBe("default");
  });
});
