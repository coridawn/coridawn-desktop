import Decimal from "decimal.js";
import { formatStatutoryDecimal } from "./tds-tcs";

export type MsmeCategory =
  "micro" | "small" | "medium" | string | null | undefined;

export interface MsmeBillInput {
  voucherId: string;
  voucherNumber: string;
  billDate: string; // YYYY-MM-DD
  supplierId: string;
  supplierName: string;
  msmeNumber: string | null | undefined;
  msmeCategory: MsmeCategory;
  creditPeriodDays?: number | null;
  hasWrittenAgreement?: boolean;
  billAmount: string;
  settledAmount: string;
}

export interface EvaluatedMsme43BhRow {
  voucherId: string;
  voucherNumber: string;
  billDate: string;
  supplierId: string;
  supplierName: string;
  msmeNumber: string;
  msmeCategory: "micro" | "small";
  billAmount: string;
  settledAmount: string;
  outstandingAmount: string;
  statutoryLimitDays: number;
  dueDate: string;
  ageDays: number;
  daysRemaining: number;
  status: "overdue_disallowed" | "due_soon" | "within_limit";
  disallowedAtYearEnd: string;
}

const MS_PER_DAY = 86400000;

export function parseUtcDayTimestamp(isoDate: string): number {
  const [yStr = "2026", mStr = "01", dStr = "01"] = isoDate
    .slice(0, 10)
    .split("-");
  return Date.UTC(
    Number.parseInt(yStr, 10),
    Number.parseInt(mStr, 10) - 1,
    Number.parseInt(dStr, 10),
  );
}

export function addUtcDays(isoDate: string, days: number): string {
  const ts = parseUtcDayTimestamp(isoDate) + days * MS_PER_DAY;
  return new Date(ts).toISOString().slice(0, 10);
}

export function diffUtcDays(laterIso: string, earlierIso: string): number {
  return Math.trunc(
    (parseUtcDayTimestamp(laterIso) - parseUtcDayTimestamp(earlierIso)) /
      MS_PER_DAY,
  );
}

/**
 * Pure Income-tax Act Sec. 43B(h) evaluator (DEC-11):
 * - ONLY `'micro'` and `'small'` enterprises qualify (`'medium'` or missing category excluded).
 * - Due within agreed credit period, capped at 45 days WITH a written agreement,
 *   and 15 days WITHOUT a written agreement.
 * - Any unpaid balance past due at as-of / FY-end date is flagged `overdue_disallowed`.
 */
export function evaluateMsme43BhBills(
  bills: readonly MsmeBillInput[],
  asOfDate: string,
): {
  asOfDate: string;
  totalTrackedPayables: string;
  overdueDisallowedAmount: string;
  dueSoonAmount: string;
  withinLimitAmount: string;
  overdueCount: number;
  dueSoonCount: number;
  rows: EvaluatedMsme43BhRow[];
} {
  let totalTracked = new Decimal(0);
  let overdueAmt = new Decimal(0);
  let dueSoonAmt = new Decimal(0);
  let withinAmt = new Decimal(0);
  let overdueCount = 0;
  let dueSoonCount = 0;
  const rows: EvaluatedMsme43BhRow[] = [];

  for (const b of bills) {
    const category = b.msmeCategory?.trim().toLowerCase();
    if (category !== "micro" && category !== "small") {
      continue;
    }

    const billAmt = new Decimal(b.billAmount || "0");
    const settled = new Decimal(b.settledAmount || "0");
    const outstanding = billAmt.minus(settled);
    if (outstanding.lte(0)) continue;

    // Sec. 15 MSMED Act: max 45 days with written agreement, 15 days without.
    const agreed =
      b.creditPeriodDays && b.creditPeriodDays > 0 ? b.creditPeriodDays : 15;
    const limitDays = b.hasWrittenAgreement
      ? Math.min(45, agreed)
      : Math.min(15, agreed);

    const ageDays = Math.max(0, diffUtcDays(asOfDate, b.billDate));
    const daysRemaining = limitDays - ageDays;
    const dueDate = addUtcDays(b.billDate, limitDays);

    let status: EvaluatedMsme43BhRow["status"] = "within_limit";
    if (daysRemaining < 0) {
      status = "overdue_disallowed";
      overdueAmt = overdueAmt.plus(outstanding);
      overdueCount += 1;
    } else if (daysRemaining <= 10) {
      status = "due_soon";
      dueSoonAmt = dueSoonAmt.plus(outstanding);
      dueSoonCount += 1;
    } else {
      withinAmt = withinAmt.plus(outstanding);
    }

    totalTracked = totalTracked.plus(outstanding);
    rows.push({
      voucherId: b.voucherId,
      voucherNumber: b.voucherNumber,
      billDate: b.billDate,
      supplierId: b.supplierId,
      supplierName: b.supplierName,
      msmeNumber: b.msmeNumber?.trim() || "UNSPECIFIED",
      msmeCategory: category,
      billAmount: formatStatutoryDecimal(billAmt),
      settledAmount: formatStatutoryDecimal(settled),
      outstandingAmount: formatStatutoryDecimal(outstanding),
      statutoryLimitDays: limitDays,
      dueDate,
      ageDays,
      daysRemaining,
      status,
      disallowedAtYearEnd:
        status === "overdue_disallowed"
          ? formatStatutoryDecimal(outstanding)
          : "0.00",
    });
  }

  return {
    asOfDate,
    totalTrackedPayables: formatStatutoryDecimal(totalTracked),
    overdueDisallowedAmount: formatStatutoryDecimal(overdueAmt),
    dueSoonAmount: formatStatutoryDecimal(dueSoonAmt),
    withinLimitAmount: formatStatutoryDecimal(withinAmt),
    overdueCount,
    dueSoonCount,
    rows,
  };
}
