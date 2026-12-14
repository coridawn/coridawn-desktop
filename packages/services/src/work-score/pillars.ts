import Decimal from "decimal.js";
import type { HealthScorePillarResult } from "@coridawn/contracts";
import { HEALTH_SCORE_CONFIG_V1, type HealthScoreConfigV1 } from "./config";

export interface CollectionsInputs {
  /** Posted credit sales invoices in trailing 90 days (cash/counter excluded). */
  creditInvoices90dCount: number;
  /** Ending credit AR decimal string (disputed & written-off excluded). */
  endingCreditArDecimal: string;
  /** Credit sales revenue trailing 90 days decimal string. */
  creditSales90dDecimal: string;
  /** Weighted average credit terms in days (party terms -> invoice dueDate-date -> fallback 30). */
  weightedAvgCreditTermsDays: number | null;
  /** Non-disputed, non-written-off AR overdue > 30 days decimal string. */
  overdueOver30dArDecimal: string;
}

export interface BooksCleanlinessInputs {
  /** Bank statement rows older than 3 IST days in trailing 90 days. */
  bankRowsOlderThan3d90dTotal: number;
  /** Subset matched to posted, non-cancelled vouchers (GCAS-005). */
  bankRowsOlderThan3d90dMatchedPosted: number;
  /** Total posted vouchers in trailing 90 days. */
  postedVouchers90dCount: number;
  /** Draft vouchers older than 3 days within trailing 30 days. */
  agedDraftsOlderThan3d30dCount: number;
  /** Posted + draft vouchers within trailing 30 days. */
  vouchersDraftAndPosted30dCount: number;
  /** Whether company actively uses Cost/Profit Centres (if false, allocation term is dropped). */
  usesCpc: boolean;
  /** Allocatable posted/receipt items within trailing 30 days. */
  allocatableItems30dCount: number;
  /** Unallocated CPC/receipt items within trailing 30 days. */
  unallocatedItems30dCount: number;
}

export interface GstRecordedPeriodSignal {
  returnPeriod: string;
  returnType: "GSTR-1" | "GSTR-3B";
  onTime: boolean;
  gstr2bCleanBeforeFiling: boolean;
  source: "self_recorded" | "gsp_verified";
}

export interface GstRecordInputs {
  isGstRegistered: boolean;
  /** Up to last 12 due periods WITH a recorded filing. Unrecorded periods are unknown != late. */
  recordedFilings: readonly GstRecordedPeriodSignal[];
  /** Informational count of past due periods with no filing recorded in Coridawn. */
  unrecordedDuePeriodsCount: number;
}

export interface ExpenseDisciplineInputs {
  /** Company operating history days observed in posted vouchers. */
  historyDays: number;
  trailing30dExpenseDecimal: string;
  trailing30dRevenueDecimal: string;
  baselineSource: "same_month_last_year" | "trailing_3_months" | "none";
  baselineExpenseDecimal: string;
  baselineRevenueDecimal: string;
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function roundScore(val: number): number {
  return clamp(Math.round(val), 0, 100);
}

/**
 * 1. Collections pillar (own credit terms, credit sales only, posted only).
 */
export function evaluateCollectionsPillar(
  input: CollectionsInputs,
  baseWeight: number,
  cfg: HealthScoreConfigV1 = HEALTH_SCORE_CONFIG_V1,
): Omit<HealthScorePillarResult, "effectiveWeight" | "weightedContribution"> {
  const cCfg = cfg.collections;
  const endingAr = Decimal.max(
    0,
    new Decimal(input.endingCreditArDecimal || "0"),
  );
  const creditSales = Decimal.max(
    0,
    new Decimal(input.creditSales90dDecimal || "0"),
  );
  const overdueAr = Decimal.min(
    endingAr,
    Decimal.max(0, new Decimal(input.overdueOver30dArDecimal || "0")),
  );

  const termsDays = Math.max(
    1,
    Math.round(
      input.weightedAvgCreditTermsDays ?? cCfg.fallbackCreditTermsDays,
    ),
  );

  if (input.creditInvoices90dCount < cCfg.minCreditInvoices90d) {
    return {
      key: "collections",
      status: "building",
      score0to100: null,
      baseWeight,
      inputs: {
        creditInvoices90dCount: input.creditInvoices90dCount,
        minRequired: cCfg.minCreditInvoices90d,
        termsDays,
      },
      reasons: ["building_credit_history"],
    };
  }

  // Zero-credit-sales guard: no division by zero
  if (creditSales.lte(0)) {
    if (endingAr.gt(0)) {
      return {
        key: "collections",
        status: "building",
        score0to100: null,
        baseWeight,
        inputs: {
          creditInvoices90dCount: input.creditInvoices90dCount,
          endingCreditAr: endingAr.toFixed(2),
          creditSales90d: "0.00",
          termsDays,
        },
        reasons: ["zero_credit_sales_with_open_ar"],
      };
    }
    return {
      key: "collections",
      status: "ok",
      score0to100: 100,
      baseWeight,
      inputs: {
        dsoDays: 0,
        termsDays,
        overdueSharePct: 0,
        endingCreditAr: "0.00",
        creditSales90d: "0.00",
      },
      reasons: ["no_outstanding_receivables"],
    };
  }

  const dso = endingAr.div(creditSales).mul(cCfg.lookbackDays).toNumber();
  const dsoScore = clamp(
    100 * (1 - Math.max(0, dso - termsDays) / termsDays),
    0,
    100,
  );
  const overdueShare = endingAr.gt(0)
    ? clamp(overdueAr.div(endingAr).toNumber(), 0, 1)
    : 0;
  const overdueScore = 100 * (1 - overdueShare);
  const score0to100 = roundScore(
    cCfg.dsoWeight * dsoScore + cCfg.overdueWeight * overdueScore,
  );

  const reasons: string[] = [];
  if (dso > termsDays) reasons.push("dso_above_own_terms");
  if (overdueShare > 0) reasons.push("overdue_receivables_gt_30d");
  if (reasons.length === 0) reasons.push("collections_within_terms");

  return {
    key: "collections",
    status: "ok",
    score0to100,
    baseWeight,
    inputs: {
      dsoDays: Number(dso.toFixed(1)),
      termsDays,
      dsoScore: Math.round(dsoScore),
      overdueSharePct: Number((overdueShare * 100).toFixed(1)),
      overdueScore: Math.round(overdueScore),
      endingCreditAr: endingAr.toFixed(2),
      creditSales90d: creditSales.toFixed(2),
      overdueOver30dAr: overdueAr.toFixed(2),
      creditInvoices90dCount: input.creditInvoices90dCount,
    },
    reasons,
  };
}

/**
 * 2. Books cleanliness pillar (posted bank matches, aged drafts, optional CPC allocation).
 */
export function evaluateBooksCleanlinessPillar(
  input: BooksCleanlinessInputs,
  baseWeight: number,
  cfg: HealthScoreConfigV1 = HEALTH_SCORE_CONFIG_V1,
): Omit<HealthScorePillarResult, "effectiveWeight" | "weightedContribution"> {
  const bCfg = cfg.booksCleanliness;

  if (
    input.bankRowsOlderThan3d90dTotal < bCfg.minBankRows90d ||
    input.postedVouchers90dCount < bCfg.minVouchers90d
  ) {
    return {
      key: "books_cleanliness",
      status: "building",
      score0to100: null,
      baseWeight,
      inputs: {
        bankRowsOlderThan3d90dTotal: input.bankRowsOlderThan3d90dTotal,
        postedVouchers90dCount: input.postedVouchers90dCount,
        minBankRows: bCfg.minBankRows90d,
        minVouchers: bCfg.minVouchers90d,
      },
      reasons: ["building_bookkeeping_volume"],
    };
  }

  const matched = Math.min(
    input.bankRowsOlderThan3d90dTotal,
    Math.max(0, input.bankRowsOlderThan3d90dMatchedPosted),
  );
  const bankMatchScore =
    input.bankRowsOlderThan3d90dTotal > 0
      ? 100 * (matched / input.bankRowsOlderThan3d90dTotal)
      : 100;

  const totalRecentVouchers = Math.max(
    input.agedDraftsOlderThan3d30dCount,
    input.vouchersDraftAndPosted30dCount,
  );
  const draftRatio =
    totalRecentVouchers > 0
      ? input.agedDraftsOlderThan3d30dCount / totalRecentVouchers
      : 0;
  const draftScore = 100 * Math.max(0, 1 - draftRatio);

  const includeAllocation = input.usesCpc && input.allocatableItems30dCount > 0;
  const unalloc = Math.min(
    input.allocatableItems30dCount,
    Math.max(0, input.unallocatedItems30dCount),
  );
  const allocationScore = includeAllocation
    ? 100 * Math.max(0, 1 - unalloc / input.allocatableItems30dCount)
    : 100;

  const scoreRaw = includeAllocation
    ? bCfg.bankMatchWeight * bankMatchScore +
      bCfg.draftWeight * draftScore +
      bCfg.allocationWeight * allocationScore
    : (bCfg.bankMatchWeight / (bCfg.bankMatchWeight + bCfg.draftWeight)) *
        bankMatchScore +
      (bCfg.draftWeight / (bCfg.bankMatchWeight + bCfg.draftWeight)) *
        draftScore;

  const reasons: string[] = [];
  if (matched < input.bankRowsOlderThan3d90dTotal) {
    reasons.push("unmatched_bank_rows");
  }
  if (input.agedDraftsOlderThan3d30dCount > 0) {
    reasons.push("aged_drafts_pending");
  }
  if (includeAllocation && unalloc > 0) {
    reasons.push("unallocated_cpc_or_receipts");
  }
  if (reasons.length === 0) reasons.push("books_clean");

  return {
    key: "books_cleanliness",
    status: "ok",
    score0to100: roundScore(scoreRaw),
    baseWeight,
    inputs: {
      bankRowsTotal: input.bankRowsOlderThan3d90dTotal,
      bankRowsMatchedPosted: matched,
      bankMatchScore: Math.round(bankMatchScore),
      agedDraftsCount: input.agedDraftsOlderThan3d30dCount,
      vouchers30dCount: totalRecentVouchers,
      draftScore: Math.round(draftScore),
      usesCpc: includeAllocation,
      unallocatedCount: unalloc,
      allocatableCount: input.allocatableItems30dCount,
      allocationScore: includeAllocation ? Math.round(allocationScore) : null,
    },
    reasons,
  };
}

/**
 * 3. GST record pillar (GCAS-015: unrecorded periods are "unknown", never penalized).
 */
export function evaluateGstRecordPillar(
  input: GstRecordInputs,
  baseWeight: number,
  cfg: HealthScoreConfigV1 = HEALTH_SCORE_CONFIG_V1,
): Omit<HealthScorePillarResult, "effectiveWeight" | "weightedContribution"> {
  if (!input.isGstRegistered) {
    return {
      key: "gst_record",
      status: "not_applicable",
      score0to100: null,
      baseWeight: 0,
      inputs: { isGstRegistered: false },
      reasons: ["not_gst_registered"],
    };
  }

  const gCfg = cfg.gstRecord;
  const windowFilings = input.recordedFilings.slice(0, gCfg.maxPeriods);

  if (windowFilings.length < gCfg.minRecordedFilings) {
    return {
      key: "gst_record",
      status: "building",
      score0to100: null,
      baseWeight,
      inputs: {
        recordedCount: windowFilings.length,
        minRequired: gCfg.minRecordedFilings,
        unrecordedDuePeriodsCount: input.unrecordedDuePeriodsCount,
      },
      reasons: ["record_filings_to_unlock"],
    };
  }

  let timelinessSum = 0;
  let reconSum = 0;
  let selfRecordedCount = 0;
  for (const rec of windowFilings) {
    timelinessSum += rec.onTime ? gCfg.onTimeScore : gCfg.lateRecordedScore;
    reconSum += rec.gstr2bCleanBeforeFiling
      ? gCfg.reconCleanScore
      : gCfg.reconUncleanScore;
    if (rec.source === "self_recorded") {
      selfRecordedCount += 1;
    }
  }

  const avgTimeliness = timelinessSum / windowFilings.length;
  const avgRecon = reconSum / windowFilings.length;
  const score0to100 = roundScore(
    gCfg.timelinessWeight * avgTimeliness + gCfg.reconWeight * avgRecon,
  );

  const reasons: string[] = [];
  if (selfRecordedCount > 0) reasons.push("includes_self_recorded_filings");
  if (windowFilings.some((f) => !f.onTime))
    reasons.push("late_recorded_periods");
  if (windowFilings.some((f) => !f.gstr2bCleanBeforeFiling)) {
    reasons.push("filing_without_clean_2b");
  }
  if (reasons.length === 0) reasons.push("gst_filings_timely_and_reconciled");

  return {
    key: "gst_record",
    status: "ok",
    score0to100,
    baseWeight,
    inputs: {
      recordedCount: windowFilings.length,
      selfRecordedCount,
      gspVerifiedCount: windowFilings.length - selfRecordedCount,
      unrecordedDuePeriodsCount: input.unrecordedDuePeriodsCount,
      avgTimeliness: Math.round(avgTimeliness),
      avgRecon: Math.round(avgRecon),
      recordedPeriods: windowFilings.map((f) => ({
        returnPeriod: f.returnPeriod,
        returnType: f.returnType,
        onTime: f.onTime,
        gstr2bCleanBeforeFiling: f.gstr2bCleanBeforeFiling,
        source: f.source,
      })),
    },
    reasons,
  };
}

/**
 * 4. Expense discipline pillar (own pattern only, growth-neutral, seasonality tolerance).
 */
export function evaluateExpenseDisciplinePillar(
  input: ExpenseDisciplineInputs,
  baseWeight: number,
  cfg: HealthScoreConfigV1 = HEALTH_SCORE_CONFIG_V1,
): Omit<HealthScorePillarResult, "effectiveWeight" | "weightedContribution"> {
  const eCfg = cfg.expenseDiscipline;

  if (
    input.historyDays < eCfg.minHistoryDays ||
    input.baselineSource === "none"
  ) {
    return {
      key: "expense_discipline",
      status: "building",
      score0to100: null,
      baseWeight,
      inputs: {
        historyDays: input.historyDays,
        minHistoryDays: eCfg.minHistoryDays,
        baselineSource: input.baselineSource,
      },
      reasons: ["building_expense_baseline"],
    };
  }

  const curExp = Decimal.max(
    0,
    new Decimal(input.trailing30dExpenseDecimal || "0"),
  );
  const curRev = Decimal.max(
    0,
    new Decimal(input.trailing30dRevenueDecimal || "0"),
  );
  const baseExp = Decimal.max(
    0,
    new Decimal(input.baselineExpenseDecimal || "0"),
  );
  const baseRev = Decimal.max(
    0,
    new Decimal(input.baselineRevenueDecimal || "0"),
  );

  if (curRev.lte(0) || baseRev.lte(0) || baseExp.lte(0)) {
    return {
      key: "expense_discipline",
      status: "building",
      score0to100: null,
      baseWeight,
      inputs: {
        historyDays: input.historyDays,
        baselineSource: input.baselineSource,
        reason: "zero_revenue_or_expense_baseline",
      },
      reasons: ["insufficient_revenue_baseline"],
    };
  }

  const currentRatio = curExp.div(curRev);
  const baselineRatio = baseExp.div(baseRev);
  const tolerance =
    input.baselineSource === "same_month_last_year"
      ? eCfg.knownSeasonalityToleranceRatio
      : eCfg.unknownSeasonalityToleranceRatio;

  const allowedExpense = curRev.mul(baselineRatio).mul(tolerance);
  const excessExpenseRupees = curExp.minus(allowedExpense);

  let score0to100 = 100;
  const reasons: string[] = [];
  const ratioMultiple = currentRatio.div(baselineRatio).toNumber();

  if (
    ratioMultiple > tolerance &&
    excessExpenseRupees.gt(eCfg.materialityExcessRupees)
  ) {
    const excessRatio = ratioMultiple - tolerance;
    const penalty = Math.min(100, Math.max(0, excessRatio * eCfg.penaltySlope));
    score0to100 = roundScore(100 - penalty);
    reasons.push("expense_ratio_above_own_baseline");
  } else {
    reasons.push(
      input.baselineSource === "trailing_3_months"
        ? "within_seasonal_tolerance"
        : "within_own_baseline",
    );
  }

  return {
    key: "expense_discipline",
    status: "ok",
    score0to100,
    baseWeight,
    inputs: {
      baselineSource: input.baselineSource,
      toleranceMultiple: tolerance,
      currentRatioPct: Number(currentRatio.mul(100).toFixed(1)),
      baselineRatioPct: Number(baselineRatio.mul(100).toFixed(1)),
      ratioMultiple: Number(ratioMultiple.toFixed(3)),
      excessSpendRupees: Decimal.max(0, excessExpenseRupees).toFixed(2),
    },
    reasons,
  };
}
