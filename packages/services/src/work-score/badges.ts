import type {
  HealthScoreSnapshotDto,
  WorkBadgeDto,
  WorkBadgeKey,
} from "@indisoftpro/contracts";

export interface WorkBadgeDefinition {
  key: WorkBadgeKey;
  title: string;
  description: string;
}

export const WORK_BADGE_CATALOG: readonly WorkBadgeDefinition[] = [
  {
    key: "first_task_done",
    title: "First Step",
    description: "Complete your first task in Work Hub.",
  },
  {
    key: "ten_tasks_done",
    title: "Steady Finisher",
    description: "Complete 10 verified tasks.",
  },
  {
    key: "fifty_tasks_done",
    title: "Operations Anchor",
    description: "Complete 50 verified tasks.",
  },
  {
    key: "inbox_zero",
    title: "Clear Desk",
    description: "Close all open assigned tasks for the day.",
  },
  {
    key: "streak_7d",
    title: "7-Day Rhythm",
    description: "Maintain verified daily progress for 7 IST days.",
  },
  {
    key: "streak_30d",
    title: "30-Day Consistency",
    description: "Maintain verified daily progress for 30 IST days.",
  },
  {
    key: "duplicate_slayer",
    title: "Clean Masters",
    description: "Resolve duplicate master or ledger records.",
  },
  {
    key: "clean_importer",
    title: "Zero-Friction Import",
    description: "Commit a validated workbook import batch.",
  },
  {
    key: "bank_matcher",
    title: "Statement Matcher",
    description: "Match bank statement lines to posted vouchers.",
  },
  {
    key: "gst_on_time",
    title: "Timely Compliance",
    description: "Record an on-time GST filing period.",
  },
  {
    key: "score_steady",
    title: "Steady Books",
    description: "Reach a Business Score of 400 or higher.",
  },
  {
    key: "score_strong",
    title: "Strong Operations",
    description: "Reach a Business Score of 650 or higher.",
  },
] as const;

export interface BadgeEvaluationMetrics {
  completedTasksCount: number;
  openAssignedTasksCount: number;
  streakDays: number;
  sourceCounts: Record<string, number>;
  scoreSnapshot: Pick<HealthScoreSnapshotDto, "score" | "isBuildingHistory">;
}

/**
 * Pure badge evaluator for all 12 rule-based Work Hub badges.
 */
export function evaluateEarnedBadgeKeys(
  metrics: BadgeEvaluationMetrics,
): WorkBadgeKey[] {
  const earned: WorkBadgeKey[] = [];

  if (metrics.completedTasksCount >= 1) earned.push("first_task_done");
  if (metrics.completedTasksCount >= 10) earned.push("ten_tasks_done");
  if (metrics.completedTasksCount >= 50) earned.push("fifty_tasks_done");
  if (
    metrics.completedTasksCount >= 1 &&
    metrics.openAssignedTasksCount === 0
  ) {
    earned.push("inbox_zero");
  }
  if (metrics.streakDays >= 7) earned.push("streak_7d");
  if (metrics.streakDays >= 30) earned.push("streak_30d");
  if ((metrics.sourceCounts.duplicate_resolved ?? 0) >= 1) {
    earned.push("duplicate_slayer");
  }
  if ((metrics.sourceCounts.clean_import_committed ?? 0) >= 1) {
    earned.push("clean_importer");
  }
  if ((metrics.sourceCounts.bank_row_matched ?? 0) >= 1) {
    earned.push("bank_matcher");
  }
  if ((metrics.sourceCounts.gst_filing_recorded ?? 0) >= 1) {
    earned.push("gst_on_time");
  }
  if (
    !metrics.scoreSnapshot.isBuildingHistory &&
    metrics.scoreSnapshot.score !== null
  ) {
    if (metrics.scoreSnapshot.score >= 400) earned.push("score_steady");
    if (metrics.scoreSnapshot.score >= 650) earned.push("score_strong");
  }

  return earned;
}

export function buildWorkBadgeDtos(
  unlockedRows: ReadonlyArray<{ badgeKey: string; unlockedAt: Date | string }>,
): WorkBadgeDto[] {
  const unlockedMap = new Map<string, string>();
  for (const r of unlockedRows) {
    unlockedMap.set(
      r.badgeKey,
      r.unlockedAt instanceof Date ? r.unlockedAt.toISOString() : r.unlockedAt,
    );
  }
  return WORK_BADGE_CATALOG.map((def) => {
    const unlockedAt = unlockedMap.get(def.key) ?? null;
    return {
      key: def.key,
      title: def.title,
      description: def.description,
      unlocked: unlockedAt !== null,
      unlockedAt,
    };
  });
}
