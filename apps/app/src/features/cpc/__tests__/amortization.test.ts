import { describe, expect, it } from "vitest";
import { buildAmortizationSchedule } from "../amortization";

describe("buildAmortizationSchedule", () => {
  it("amortizes prepaid expense straight-line with exact rounding tie-out in final period", () => {
    const res = buildAmortizationSchedule({
      scheduleId: "prep-1",
      label: "Annual Fire Insurance",
      kind: "prepaid_expense",
      method: "straight_line_monthly",
      totalAmount: "10000.00",
      startDate: "2026-04-01",
      periods: 3,
      deferralAccountId: "acct-prepaid-ins",
      pnlAccountId: "acct-ins-exp",
    });

    expect(res.lines).toHaveLength(3);
    expect(res.lines[0]?.amount).toBe("3333.33");
    expect(res.lines[1]?.amount).toBe("3333.33");
    expect(res.lines[2]?.amount).toBe("3333.34");
    expect(res.lines[2]?.closingBalance).toBe("0.00");
    expect(res.totalScheduled).toBe("10000.00");
    expect(res.isExactTieOut).toBe(true);
    expect(res.lines[0]?.journalDraft.status).toBe("draft");
    expect(res.lines[0]?.journalDraft.lines[0]?.side).toBe("dr");
    expect(res.lines[0]?.journalDraft.lines[0]?.accountId).toBe("acct-ins-exp");
  });

  it("recognizes deferred revenue by daily prorata across months", () => {
    const res = buildAmortizationSchedule({
      scheduleId: "def-1",
      label: "Annual SaaS Plan",
      kind: "deferred_revenue",
      method: "daily_prorata",
      totalAmount: "12000.00",
      startDate: "2026-04-01",
      periods: 2, // Apr (30d) + May (31d)
      deferralAccountId: "acct-def-rev",
      pnlAccountId: "acct-saas-rev",
    });

    expect(res.isExactTieOut).toBe(true);
    expect(res.lines[0]?.journalDraft.lines[0]?.accountId).toBe("acct-def-rev");
    expect(res.lines[0]?.journalDraft.lines[0]?.side).toBe("dr");
    expect(res.lines[1]?.closingBalance).toBe("0.00");
  });
});
