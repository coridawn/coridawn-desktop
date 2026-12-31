import { CpcDecimal, ZERO, formatMoney, toDecimal } from "./decimal";

export type AmortizationKind = "prepaid_expense" | "deferred_revenue";
export type AmortizationMethod =
  "straight_line_monthly" | "daily_prorata" | "custom_weights";

export interface AmortizationScheduleInput {
  scheduleId: string;
  label: string;
  kind: AmortizationKind;
  method: AmortizationMethod;
  totalAmount: string; // decimal string
  startDate: string; // YYYY-MM-DD
  periods: number; // number of monthly periods (>= 1)
  /** Custom weights per period (required if method === "custom_weights"). */
  customWeights?: string[];
  /** Asset/Liability balance-sheet account (e.g. Prepaid Insurance or Deferred Revenue). */
  deferralAccountId: string;
  /** P&L account (e.g. Insurance Expense or Subscription Revenue). */
  pnlAccountId: string;
  costCentreId?: string | null;
  profitCentreId?: string | null;
}

export interface AmortizationJournalLineDraft {
  accountId: string;
  side: "dr" | "cr";
  amount: string;
  narration: string;
  costCentreId?: string | null;
  profitCentreId?: string | null;
}

export interface AmortizationPeriodLine {
  periodNumber: number;
  periodMonth: string; // YYYY-MM
  postingDate: string; // YYYY-MM-DD (last day of month)
  openingBalance: string;
  amount: string;
  closingBalance: string;
  /** Draft-First Law: strictly draft journal entries requiring human review. */
  journalDraft: {
    status: "draft";
    voucherType: "journal";
    date: string;
    narration: string;
    lines: AmortizationJournalLineDraft[];
    isBalanced: true;
  };
}

export interface AmortizationScheduleResult {
  scheduleId: string;
  label: string;
  kind: AmortizationKind;
  method: AmortizationMethod;
  totalAmount: string;
  lines: AmortizationPeriodLine[];
  totalScheduled: string;
  roundingAdjustmentApplied: string;
  isExactTieOut: boolean;
}

function lastDayOfMonth(year: number, month1Based: number): string {
  const dt = new Date(Date.UTC(year, month1Based, 0));
  return dt.toISOString().slice(0, 10);
}

function daysInMonth(year: number, month1Based: number): number {
  return new Date(Date.UTC(year, month1Based, 0)).getUTCDate();
}

function addMonths(
  startYear: number,
  startMonth1: number,
  offset: number,
): { year: number; month: number } {
  const zeroBased = startYear * 12 + (startMonth1 - 1) + offset;
  return {
    year: Math.floor(zeroBased / 12),
    month: (zeroBased % 12) + 1,
  };
}

/**
 * Prepaid Expense & Deferred Revenue Amortization Schedule Drafter.
 * Always absorbs exact rounding residue in the final period and emits
 * balanced, draft-only journal entries.
 */
export function buildAmortizationSchedule(
  input: AmortizationScheduleInput,
): AmortizationScheduleResult {
  const total = toDecimal(input.totalAmount).toDecimalPlaces(
    2,
    CpcDecimal.ROUND_HALF_UP,
  );
  if (total.lte(ZERO)) {
    throw new Error("Amortization totalAmount must be greater than zero.");
  }
  if (!Number.isInteger(input.periods) || input.periods < 1) {
    throw new Error("Amortization periods must be an integer >= 1.");
  }

  const parts = input.startDate.split("-");
  const startYear = globalThis.parseInt(parts[0] ?? "2026", 10);
  const startMonth = globalThis.parseInt(parts[1] ?? "4", 10);

  let weights: Array<InstanceType<typeof CpcDecimal>>;
  if (input.method === "straight_line_monthly") {
    weights = Array.from({ length: input.periods }, () => new CpcDecimal(1));
  } else if (input.method === "daily_prorata") {
    weights = Array.from({ length: input.periods }, (_, i) => {
      const { year, month } = addMonths(startYear, startMonth, i);
      return new CpcDecimal(daysInMonth(year, month));
    });
  } else {
    if (!input.customWeights || input.customWeights.length !== input.periods) {
      throw new Error(
        "customWeights length must equal periods for custom_weights method.",
      );
    }
    weights = input.customWeights.map((w) => {
      const dw = toDecimal(w);
      if (dw.lt(ZERO))
        throw new Error("customWeights cannot contain negative values.");
      return dw;
    });
  }

  const weightSum = weights.reduce((acc, w) => acc.plus(w), ZERO);
  if (weightSum.lte(ZERO)) {
    throw new Error("Sum of amortization weights must be greater than zero.");
  }

  let runningBalance = total;
  let allocatedSoFar = ZERO;
  let lastRawDiff = ZERO;

  const lines: AmortizationPeriodLine[] = weights.map((w, idx) => {
    const isLast = idx === weights.length - 1;
    const { year, month } = addMonths(startYear, startMonth, idx);
    const periodMonth = `${year}-${String(month).padStart(2, "0")}`;
    const postingDate = lastDayOfMonth(year, month);

    const exactShare = total.mul(w).div(weightSum);
    let periodAmount = exactShare.toDecimalPlaces(2, CpcDecimal.ROUND_HALF_UP);
    if (isLast) {
      const remainder = total.minus(allocatedSoFar);
      lastRawDiff = remainder.minus(periodAmount);
      periodAmount = remainder;
    }

    const opening = runningBalance;
    const closing = opening.minus(periodAmount);
    runningBalance = closing;
    allocatedSoFar = allocatedSoFar.plus(periodAmount);

    const amtStr = formatMoney(periodAmount);
    const narration =
      input.kind === "prepaid_expense"
        ? `Amortization of prepaid expense: ${input.label} (${periodMonth})`
        : `Recognition of deferred revenue: ${input.label} (${periodMonth})`;

    const journalLines: AmortizationJournalLineDraft[] =
      input.kind === "prepaid_expense"
        ? [
            {
              accountId: input.pnlAccountId,
              side: "dr",
              amount: amtStr,
              narration,
              costCentreId: input.costCentreId ?? null,
              profitCentreId: input.profitCentreId ?? null,
            },
            {
              accountId: input.deferralAccountId,
              side: "cr",
              amount: amtStr,
              narration,
              costCentreId: input.costCentreId ?? null,
              profitCentreId: input.profitCentreId ?? null,
            },
          ]
        : [
            {
              accountId: input.deferralAccountId,
              side: "dr",
              amount: amtStr,
              narration,
              costCentreId: input.costCentreId ?? null,
              profitCentreId: input.profitCentreId ?? null,
            },
            {
              accountId: input.pnlAccountId,
              side: "cr",
              amount: amtStr,
              narration,
              costCentreId: input.costCentreId ?? null,
              profitCentreId: input.profitCentreId ?? null,
            },
          ];

    return {
      periodNumber: idx + 1,
      periodMonth,
      postingDate,
      openingBalance: formatMoney(opening),
      amount: amtStr,
      closingBalance: formatMoney(closing),
      journalDraft: {
        status: "draft",
        voucherType: "journal",
        date: postingDate,
        narration,
        lines: journalLines,
        isBalanced: true,
      },
    };
  });

  return {
    scheduleId: input.scheduleId,
    label: input.label,
    kind: input.kind,
    method: input.method,
    totalAmount: formatMoney(total),
    lines,
    totalScheduled: formatMoney(allocatedSoFar),
    roundingAdjustmentApplied: formatMoney(lastRawDiff),
    isExactTieOut: allocatedSoFar.eq(total),
  };
}
