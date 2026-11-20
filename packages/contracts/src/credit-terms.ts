import type { IsoDate } from "./common";

export type DueDateSource = "master" | "po" | "bill" | "manual" | "migrated";

export const PAYMENT_TERM_PRESETS = [
  { value: "0", label: "Immediate (0 days)", days: 0 },
  { value: "7", label: "Net 7 days", days: 7 },
  { value: "15", label: "Net 15 days", days: 15 },
  { value: "30", label: "Net 30 days", days: 30 },
  { value: "45", label: "Net 45 days", days: 45 },
  { value: "60", label: "Net 60 days", days: 60 },
  { value: "custom", label: "Custom days", days: null },
] as const;

export function parsePaymentTermsToDays(
  terms: string | null | undefined,
): number | null {
  const clean = (terms ?? "").trim().toLowerCase();
  if (!clean) return null;
  if (
    clean.includes("immediate") ||
    clean.includes("due on receipt") ||
    clean === "cod" ||
    clean === "cash"
  ) {
    return 0;
  }
  const match = clean.match(/(\d{1,4})/);
  if (!match) return null;
  const parsed = Number.parseInt(match[1]!, 10);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 3650) return null;
  return parsed;
}

export function formatCreditDaysToTerms(
  days: number | null | undefined,
): string {
  if (days === null || days === undefined || !Number.isFinite(days)) {
    return "Immediate";
  }
  const n = Math.max(0, Math.round(days));
  return n === 0 ? "Immediate" : `Net ${n} days`;
}

export function addDaysIso(baseIso: IsoDate, days: number): IsoDate {
  const [y, m, d] = baseIso.split("-").map((p) => Number.parseInt(p, 10));
  const dt = new Date(Date.UTC(y!, m! - 1, d! + Math.round(days)));
  return dt.toISOString().slice(0, 10) as IsoDate;
}

export function diffDaysIso(fromIso: IsoDate, toIso: IsoDate): number {
  const [y1, m1, d1] = fromIso.split("-").map((p) => Number.parseInt(p, 10));
  const [y2, m2, d2] = toIso.split("-").map((p) => Number.parseInt(p, 10));
  const t1 = Date.UTC(y1!, m1! - 1, d1!);
  const t2 = Date.UTC(y2!, m2! - 1, d2!);
  return Math.round((t2 - t1) / 86_400_000);
}

export interface CreditPeriodResolutionInput {
  billDate: IsoDate;
  /** Explicit due date edited by the user on the bill (highest precedence). */
  manualDueDate?: IsoDate | null;
  /** Explicit credit days entered on the bill. */
  billCreditDays?: number | null;
  /** Credit days inherited from a linked Purchase Order / Sales Order. */
  poCreditDays?: number | null;
  /** Default credit period configured on the Supplier / Customer master. */
  partyCreditDays?: number | null;
}

export interface CreditPeriodResolutionResult {
  creditDays: number;
  dueDate: IsoDate;
  source: DueDateSource;
}

/**
 * Single source of truth for Credit Period & Due Date resolution.
 * Precedence: manual due date > bill credit days > PO credit days > Party master > 0 days.
 */
export function resolveCreditPeriodAndDueDate(
  input: CreditPeriodResolutionInput,
): CreditPeriodResolutionResult {
  if (input.manualDueDate) {
    const computedDays = Math.max(
      0,
      diffDaysIso(input.billDate, input.manualDueDate),
    );
    return {
      creditDays: computedDays,
      dueDate: input.manualDueDate,
      source: "manual",
    };
  }
  if (
    typeof input.billCreditDays === "number" &&
    Number.isFinite(input.billCreditDays) &&
    input.billCreditDays >= 0
  ) {
    const days = Math.round(input.billCreditDays);
    return {
      creditDays: days,
      dueDate: addDaysIso(input.billDate, days),
      source: "bill",
    };
  }
  if (
    typeof input.poCreditDays === "number" &&
    Number.isFinite(input.poCreditDays) &&
    input.poCreditDays >= 0
  ) {
    const days = Math.round(input.poCreditDays);
    return {
      creditDays: days,
      dueDate: addDaysIso(input.billDate, days),
      source: "po",
    };
  }
  if (
    typeof input.partyCreditDays === "number" &&
    Number.isFinite(input.partyCreditDays) &&
    input.partyCreditDays >= 0
  ) {
    const days = Math.round(input.partyCreditDays);
    return {
      creditDays: days,
      dueDate: addDaysIso(input.billDate, days),
      source: "master",
    };
  }
  return {
    creditDays: 0,
    dueDate: input.billDate,
    source: "master",
  };
}

export interface DueStatusDescriptor {
  label: string;
  variant: "info-light" | "warning-light" | "destructive-light";
  daysDelta: number;
}

export function describeDueStatus(
  dueDate: IsoDate,
  asOfDate: IsoDate,
): DueStatusDescriptor {
  const delta = diffDaysIso(asOfDate, dueDate);
  if (delta < 0) {
    const overdue = Math.abs(delta);
    return {
      label: `Overdue by ${overdue} ${overdue === 1 ? "day" : "days"}`,
      variant: "destructive-light",
      daysDelta: delta,
    };
  }
  if (delta === 0) {
    return {
      label: "Due today",
      variant: "warning-light",
      daysDelta: 0,
    };
  }
  return {
    label: `Due in ${delta} ${delta === 1 ? "day" : "days"}`,
    variant: delta <= 5 ? "warning-light" : "info-light",
    daysDelta: delta,
  };
}
