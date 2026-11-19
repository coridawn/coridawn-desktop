import { describe, expect, it } from "vitest";
import {
  addDaysIso,
  describeDueStatus,
  diffDaysIso,
  formatCreditDaysToTerms,
  parsePaymentTermsToDays,
  resolveCreditPeriodAndDueDate,
  type IsoDate,
} from "@indisoftpro/contracts";

describe("v11 Phase 4: Credit Period & Due Date Resolution (S11, S2, S8)", () => {
  it("parses payment terms strings and formats credit days cleanly", () => {
    expect(parsePaymentTermsToDays("Net 30 days")).toBe(30);
    expect(parsePaymentTermsToDays("Net 45")).toBe(45);
    expect(parsePaymentTermsToDays("Immediate")).toBe(0);
    expect(parsePaymentTermsToDays("Due on receipt")).toBe(0);
    expect(parsePaymentTermsToDays("")).toBeNull();

    expect(formatCreditDaysToTerms(0)).toBe("Immediate");
    expect(formatCreditDaysToTerms(30)).toBe("Net 30 days");
    expect(formatCreditDaysToTerms(45)).toBe("Net 45 days");
  });

  it("enforces resolution precedence: manualDueDate > billCreditDays > poCreditDays > partyCreditDays > 0", () => {
    const billDate = "2026-11-19" as IsoDate;

    // 1. Party master fallback (30 days)
    expect(
      resolveCreditPeriodAndDueDate({
        billDate,
        partyCreditDays: 30,
      }),
    ).toEqual({
      creditDays: 30,
      dueDate: "2026-12-19",
      source: "master",
    });

    // 2. PO overrides Party master (45 vs 30)
    expect(
      resolveCreditPeriodAndDueDate({
        billDate,
        poCreditDays: 45,
        partyCreditDays: 30,
      }),
    ).toEqual({
      creditDays: 45,
      dueDate: addDaysIso(billDate, 45),
      source: "po",
    });

    // 3. Bill credit days overrides PO (15 vs 45)
    expect(
      resolveCreditPeriodAndDueDate({
        billDate,
        billCreditDays: 15,
        poCreditDays: 45,
        partyCreditDays: 30,
      }),
    ).toEqual({
      creditDays: 15,
      dueDate: "2026-12-04",
      source: "bill",
    });

    // 4. Manual due date overrides everything and back-computes creditDays
    expect(
      resolveCreditPeriodAndDueDate({
        billDate,
        manualDueDate: "2026-12-09" as IsoDate,
        billCreditDays: 15,
        poCreditDays: 45,
        partyCreditDays: 30,
      }),
    ).toEqual({
      creditDays: 20,
      dueDate: "2026-12-09",
      source: "manual",
    });
  });

  it("describes due status accurately (Due in N days, Due today, Overdue by N days)", () => {
    expect(
      describeDueStatus("2026-12-19" as IsoDate, "2026-11-19" as IsoDate),
    ).toEqual({
      label: "Due in 30 days",
      variant: "info-light",
      daysDelta: 30,
    });
    expect(
      describeDueStatus("2026-11-19" as IsoDate, "2026-11-19" as IsoDate),
    ).toEqual({
      label: "Due today",
      variant: "warning-light",
      daysDelta: 0,
    });
    expect(
      describeDueStatus("2026-11-14" as IsoDate, "2026-11-19" as IsoDate),
    ).toEqual({
      label: "Overdue by 5 days",
      variant: "destructive-light",
      daysDelta: -5,
    });
    expect(diffDaysIso("2026-11-19" as IsoDate, "2026-12-19" as IsoDate)).toBe(
      30,
    );
  });
});
