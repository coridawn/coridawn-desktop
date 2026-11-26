import type {
  HealthScoreBand,
  HealthScorePillarKey,
} from "@indisoftpro/contracts";

export const HEALTH_SCORE_FORMULA_VERSION = "v1" as const;

export const HEALTH_SCORE_EXPLAINER =
  "An operational health indicator computed from your records in Indisoftpro. It is not a credit score, tax opinion, or audit.";

export interface HealthScoreConfigV1 {
  readonly formulaVersion: "v1";
  readonly minScore: 0;
  readonly maxScore: 1000;
  readonly scoreScale: 10;
  readonly minHistoryDays: number;
  readonly minPostedEventsCount: number;
  readonly weights: {
    readonly gstRegistered: Record<HealthScorePillarKey, number>;
    readonly nonGst: Record<
      Exclude<HealthScorePillarKey, "gst_record">,
      number
    >;
  };
  readonly collections: {
    readonly minCreditInvoices90d: number;
    readonly fallbackCreditTermsDays: number;
    readonly lookbackDays: number;
    readonly overdueThresholdDays: number;
    readonly dsoWeight: number;
    readonly overdueWeight: number;
  };
  readonly booksCleanliness: {
    readonly minBankRows90d: number;
    readonly minVouchers90d: number;
    readonly agedThresholdDays: number;
    readonly draftWindowDays: number;
    readonly bankLookbackDays: number;
    readonly bankMatchWeight: number;
    readonly draftWeight: number;
    readonly allocationWeight: number;
  };
  readonly gstRecord: {
    readonly maxPeriods: number;
    readonly minRecordedFilings: number;
    readonly onTimeScore: number;
    readonly lateRecordedScore: number;
    readonly reconCleanScore: number;
    readonly reconUncleanScore: number;
    readonly timelinessWeight: number;
    readonly reconWeight: number;
  };
  readonly expenseDiscipline: {
    readonly minHistoryDays: number;
    readonly lookbackDays: number;
    readonly knownSeasonalityMonths: number;
    readonly fallbackBaselineMonths: number;
    readonly knownSeasonalityToleranceRatio: number;
    readonly unknownSeasonalityToleranceRatio: number;
    readonly penaltySlope: number;
    readonly materialityExcessRupees: number;
  };
  readonly bands: readonly {
    readonly band: Exclude<HealthScoreBand, "building">;
    readonly min: number;
    readonly max: number;
  }[];
  readonly debounceMs: number;
}

export const HEALTH_SCORE_CONFIG_V1: HealthScoreConfigV1 = {
  formulaVersion: "v1",
  minScore: 0,
  maxScore: 1000,
  scoreScale: 10,
  minHistoryDays: 30,
  minPostedEventsCount: 3,
  weights: {
    gstRegistered: {
      gst_record: 30,
      collections: 25,
      books_cleanliness: 25,
      expense_discipline: 20,
    },
    nonGst: {
      collections: 36,
      books_cleanliness: 36,
      expense_discipline: 28,
    },
  },
  collections: {
    minCreditInvoices90d: 5,
    fallbackCreditTermsDays: 30,
    lookbackDays: 90,
    overdueThresholdDays: 30,
    dsoWeight: 0.6,
    overdueWeight: 0.4,
  },
  booksCleanliness: {
    minBankRows90d: 10,
    minVouchers90d: 10,
    agedThresholdDays: 3,
    draftWindowDays: 30,
    bankLookbackDays: 90,
    bankMatchWeight: 0.5,
    draftWeight: 0.3,
    allocationWeight: 0.2,
  },
  gstRecord: {
    maxPeriods: 12,
    minRecordedFilings: 3,
    onTimeScore: 100,
    lateRecordedScore: 40,
    reconCleanScore: 100,
    reconUncleanScore: 50,
    timelinessWeight: 0.7,
    reconWeight: 0.3,
  },
  expenseDiscipline: {
    minHistoryDays: 60,
    lookbackDays: 30,
    knownSeasonalityMonths: 12,
    fallbackBaselineMonths: 3,
    knownSeasonalityToleranceRatio: 1.15,
    unknownSeasonalityToleranceRatio: 1.25,
    penaltySlope: 200,
    materialityExcessRupees: 10_000,
  },
  bands: [
    { band: "getting_started", min: 0, max: 399 },
    { band: "steady", min: 400, max: 649 },
    { band: "strong", min: 650, max: 849 },
    { band: "excellent", min: 850, max: 1000 },
  ],
  debounceMs: 10 * 60 * 1000,
};

export function resolveHealthScoreBand(
  score: number | null,
  isBuildingHistory: boolean,
  cfg: HealthScoreConfigV1 = HEALTH_SCORE_CONFIG_V1,
): HealthScoreBand {
  if (isBuildingHistory || score === null) {
    return "building";
  }
  for (const tier of cfg.bands) {
    if (score >= tier.min && score <= tier.max) {
      return tier.band;
    }
  }
  return score >= cfg.maxScore ? "excellent" : "getting_started";
}
