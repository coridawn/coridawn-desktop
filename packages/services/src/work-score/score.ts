import { createHash } from "node:crypto";
import type {
  HealthScoreOpportunity,
  HealthScorePillarKey,
  HealthScorePillarResult,
  HealthScoreSnapshotDto,
} from "@indisoftpro/contracts";
import {
  HEALTH_SCORE_CONFIG_V1,
  HEALTH_SCORE_EXPLAINER,
  resolveHealthScoreBand,
  type HealthScoreConfigV1,
} from "./config";
import {
  evaluateBooksCleanlinessPillar,
  evaluateCollectionsPillar,
  evaluateExpenseDisciplinePillar,
  evaluateGstRecordPillar,
  type BooksCleanlinessInputs,
  type CollectionsInputs,
  type ExpenseDisciplineInputs,
  type GstRecordInputs,
} from "./pillars";

export interface HealthScoreCompanyInputs {
  snapshotIstDate: string;
  historyDays: number;
  postedFinancialEventsCount: number;
  isGstRegistered: boolean;
  collections: CollectionsInputs;
  booksCleanliness: BooksCleanlinessInputs;
  gstRecord: GstRecordInputs;
  expenseDiscipline: ExpenseDisciplineInputs;
}

function getBaseWeights(
  isGstRegistered: boolean,
  cfg: HealthScoreConfigV1,
): Record<HealthScorePillarKey, number> {
  if (isGstRegistered) {
    return { ...cfg.weights.gstRegistered };
  }
  return {
    gst_record: 0,
    collections: cfg.weights.nonGst.collections,
    books_cleanliness: cfg.weights.nonGst.books_cleanliness,
    expense_discipline: cfg.weights.nonGst.expense_discipline,
  };
}

function stableHashInputs(inputs: HealthScoreCompanyInputs): string {
  const payload = JSON.stringify({
    snapshotIstDate: inputs.snapshotIstDate,
    historyDays: inputs.historyDays,
    postedFinancialEventsCount: inputs.postedFinancialEventsCount,
    isGstRegistered: inputs.isGstRegistered,
    collections: inputs.collections,
    booksCleanliness: inputs.booksCleanliness,
    gstRecord: inputs.gstRecord,
    expenseDiscipline: inputs.expenseDiscipline,
  });
  return createHash("sha256").update(payload).digest("hex").slice(0, 32);
}

/**
 * Pure core evaluation without what-if generation (used by both live evaluation & what-if simulations).
 */
export function computeHealthScoreCore(
  inputs: HealthScoreCompanyInputs,
  cfg: HealthScoreConfigV1 = HEALTH_SCORE_CONFIG_V1,
): Omit<HealthScoreSnapshotDto, "opportunities" | "computedAt"> {
  const baseWeights = getBaseWeights(inputs.isGstRegistered, cfg);

  const rawPillars: Record<
    HealthScorePillarKey,
    Omit<HealthScorePillarResult, "effectiveWeight" | "weightedContribution">
  > = {
    gst_record: evaluateGstRecordPillar(
      { ...inputs.gstRecord, isGstRegistered: inputs.isGstRegistered },
      baseWeights.gst_record,
      cfg,
    ),
    collections: evaluateCollectionsPillar(
      inputs.collections,
      baseWeights.collections,
      cfg,
    ),
    books_cleanliness: evaluateBooksCleanlinessPillar(
      inputs.booksCleanliness,
      baseWeights.books_cleanliness,
      cfg,
    ),
    expense_discipline: evaluateExpenseDisciplinePillar(
      inputs.expenseDiscipline,
      baseWeights.expense_discipline,
      cfg,
    ),
  };

  const applicableKeys = (
    Object.keys(rawPillars) as HealthScorePillarKey[]
  ).filter((k) => rawPillars[k].status !== "not_applicable");

  const activeKeys = applicableKeys.filter(
    (k) =>
      rawPillars[k].status === "ok" && rawPillars[k].score0to100 !== null,
  );

  const historyTooShort =
    inputs.historyDays < cfg.minHistoryDays ||
    inputs.postedFinancialEventsCount < cfg.minPostedEventsCount;

  const activeWeightSum = activeKeys.reduce(
    (sum, k) => sum + rawPillars[k].baseWeight,
    0,
  );

  const isBuildingHistory =
    historyTooShort || activeKeys.length === 0 || activeWeightSum <= 0;

  const pillars = {} as Record<HealthScorePillarKey, HealthScorePillarResult>;
  const weightsUsed: Record<HealthScorePillarKey, number> = {
    gst_record: 0,
    collections: 0,
    books_cleanliness: 0,
    expense_discipline: 0,
  };

  let weightedTotal = 0;

  for (const key of Object.keys(rawPillars) as HealthScorePillarKey[]) {
    const p = rawPillars[key];
    if (
      isBuildingHistory ||
      p.status !== "ok" ||
      p.score0to100 === null ||
      activeWeightSum <= 0
    ) {
      pillars[key] = {
        ...p,
        effectiveWeight: 0,
        weightedContribution: null,
      };
      weightsUsed[key] = 0;
    } else {
      const effectiveWeight = p.baseWeight / activeWeightSum;
      const weightedContribution =
        p.score0to100 * effectiveWeight * cfg.scoreScale;
      weightedTotal += weightedContribution;
      weightsUsed[key] = Number((effectiveWeight * 100).toFixed(2));
      pillars[key] = {
        ...p,
        effectiveWeight,
        weightedContribution: Number(weightedContribution.toFixed(1)),
      };
    }
  }

  const finalScore = isBuildingHistory
    ? null
    : Math.min(cfg.maxScore, Math.max(cfg.minScore, Math.round(weightedTotal)));

  return {
    formulaVersion: cfg.formulaVersion,
    snapshotIstDate: inputs.snapshotIstDate,
    score: finalScore,
    band: resolveHealthScoreBand(finalScore, isBuildingHistory, cfg),
    isBuildingHistory,
    isGstRegistered: inputs.isGstRegistered,
    activeAreasCount: activeKeys.length,
    applicableAreasCount: applicableKeys.length,
    pillars,
    weightsUsed,
    explainer: HEALTH_SCORE_EXPLAINER,
    inputsHash: stableHashInputs(inputs),
  };
}

/**
 * Deterministic 0-LLM-token What-If recommender:
 * Re-runs `computeHealthScoreCore` over concrete remediation scenarios and ranks
 * opportunities by marginal gain relative to user effort.
 */
export function computeWhatIfOpportunities(
  inputs: HealthScoreCompanyInputs,
  baselineScore: number | null,
  cfg: HealthScoreConfigV1 = HEALTH_SCORE_CONFIG_V1,
): HealthScoreOpportunity[] {
  if (baselineScore === null) {
    return [];
  }

  const candidates: Array<{
    key: HealthScoreOpportunity["key"];
    pillar: HealthScorePillarKey;
    actionCount: number;
    effortWeight: number;
    mutate: (src: HealthScoreCompanyInputs) => HealthScoreCompanyInputs;
  }> = [];

  // 1. Match unmatched bank rows (>3d old)
  const unmatchedBank = Math.max(
    0,
    inputs.booksCleanliness.bankRowsOlderThan3d90dTotal -
      inputs.booksCleanliness.bankRowsOlderThan3d90dMatchedPosted,
  );
  if (unmatchedBank > 0) {
    candidates.push({
      key: "match_bank_rows",
      pillar: "books_cleanliness",
      actionCount: unmatchedBank,
      effortWeight: Math.max(1, unmatchedBank * 0.4),
      mutate: (src) => ({
        ...src,
        booksCleanliness: {
          ...src.booksCleanliness,
          bankRowsOlderThan3d90dMatchedPosted:
            src.booksCleanliness.bankRowsOlderThan3d90dTotal,
        },
      }),
    });
  }

  // 2. Approve / clear aged drafts (>3d old)
  const agedDrafts = Math.max(
    0,
    inputs.booksCleanliness.agedDraftsOlderThan3d30dCount,
  );
  if (agedDrafts > 0) {
    candidates.push({
      key: "clear_aged_drafts",
      pillar: "books_cleanliness",
      actionCount: agedDrafts,
      effortWeight: Math.max(1, agedDrafts * 0.5),
      mutate: (src) => ({
        ...src,
        booksCleanliness: {
          ...src.booksCleanliness,
          agedDraftsOlderThan3d30dCount: 0,
        },
      }),
    });
  }

  // 3. Allocate CPC / receipt items
  const unalloc = Math.max(0, inputs.booksCleanliness.unallocatedItems30dCount);
  if (
    inputs.booksCleanliness.usesCpc &&
    inputs.booksCleanliness.allocatableItems30dCount > 0 &&
    unalloc > 0
  ) {
    candidates.push({
      key: "allocate_cpc_receipts",
      pillar: "books_cleanliness",
      actionCount: unalloc,
      effortWeight: Math.max(1, unalloc * 0.35),
      mutate: (src) => ({
        ...src,
        booksCleanliness: {
          ...src.booksCleanliness,
          unallocatedItems30dCount: 0,
        },
      }),
    });
  }

  // 4. Collect overdue receivables (>30d)
  const overdueNum = Number(inputs.collections.overdueOver30dArDecimal || "0");
  if (overdueNum > 0) {
    candidates.push({
      key: "collect_overdue_receivables",
      pillar: "collections",
      actionCount: 1,
      effortWeight: 1.5,
      mutate: (src) => {
        const curAr = Math.max(
          0,
          Number(src.collections.endingCreditArDecimal || "0"),
        );
        const nextAr = Math.max(0, curAr - overdueNum);
        return {
          ...src,
          collections: {
            ...src.collections,
            endingCreditArDecimal: nextAr.toFixed(2),
            overdueOver30dArDecimal: "0.00",
          },
        };
      },
    });
  }

  // 5. Unlock or clean GST record (never creates false gain if unrecorded > 0 stays unknown)
  if (
    inputs.isGstRegistered &&
    inputs.gstRecord.recordedFilings.some((f) => !f.gstr2bCleanBeforeFiling)
  ) {
    const uncleanCount = inputs.gstRecord.recordedFilings.filter(
      (f) => !f.gstr2bCleanBeforeFiling,
    ).length;
    candidates.push({
      key: "reconcile_gstr2b",
      pillar: "gst_record",
      actionCount: uncleanCount,
      effortWeight: 2,
      mutate: (src) => ({
        ...src,
        gstRecord: {
          ...src.gstRecord,
          recordedFilings: src.gstRecord.recordedFilings.map((f) => ({
            ...f,
            gstr2bCleanBeforeFiling: true,
          })),
        },
      }),
    });
  } else if (
    inputs.isGstRegistered &&
    inputs.gstRecord.recordedFilings.length < cfg.gstRecord.minRecordedFilings &&
    inputs.gstRecord.unrecordedDuePeriodsCount > 0
  ) {
    const needed =
      cfg.gstRecord.minRecordedFilings -
      inputs.gstRecord.recordedFilings.length;
    candidates.push({
      key: "unlock_gst_record",
      pillar: "gst_record",
      actionCount: needed,
      effortWeight: 1.2,
      mutate: (src) => ({
        ...src,
        gstRecord: {
          ...src.gstRecord,
          recordedFilings: [
            ...src.gstRecord.recordedFilings,
            ...Array.from({ length: needed }).map((_, i) => ({
              returnPeriod: `sim-${i + 1}`,
              returnType: "GSTR-3B" as const,
              onTime: true,
              gstr2bCleanBeforeFiling: true,
              source: "self_recorded" as const,
            })),
          ],
        },
      }),
    });
  }

  const opportunities: HealthScoreOpportunity[] = [];
  for (const cand of candidates) {
    const simulated = computeHealthScoreCore(cand.mutate(inputs), cfg);
    if (simulated.score === null) continue;
    const delta = Math.max(0, simulated.score - baselineScore);
    if (delta > 0) {
      opportunities.push({
        key: cand.key,
        pillar: cand.pillar,
        actionCount: cand.actionCount,
        effortWeight: cand.effortWeight,
        estimatedDeltaPoints: delta,
      });
    }
  }

  opportunities.sort((a, b) => {
    const scoreA = a.estimatedDeltaPoints / a.effortWeight;
    const scoreB = b.estimatedDeltaPoints / b.effortWeight;
    if (Math.abs(scoreB - scoreA) > 0.01) {
      return scoreB - scoreA;
    }
    return b.estimatedDeltaPoints - a.estimatedDeltaPoints;
  });

  return opportunities;
}

/**
 * Full deterministic Health Score + what-if computation (0 DB, 0 LLM tokens).
 */
export function evaluateHealthScore(
  inputs: HealthScoreCompanyInputs,
  options: { now?: Date; config?: HealthScoreConfigV1 } = {},
): HealthScoreSnapshotDto {
  const cfg = options.config ?? HEALTH_SCORE_CONFIG_V1;
  const core = computeHealthScoreCore(inputs, cfg);
  const opportunities = computeWhatIfOpportunities(inputs, core.score, cfg);

  return {
    ...core,
    opportunities,
    computedAt: (options.now ?? new Date()).toISOString(),
  };
}
