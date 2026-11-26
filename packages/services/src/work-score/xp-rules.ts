import { and, eq, sql } from "drizzle-orm";
import type {
  WorkXpSourceType,
} from "@indisoftpro/contracts";
import { createSql, schema, withTenantTx } from "@indisoftpro/db";
import { diffIstDays, toIstDate } from "../work-hub/ist-date";

const { workXpLedger } = schema;

type DbClient = ReturnType<typeof createSql>;

export const DAILY_WORK_XP_CAP = 300;
export const MAX_WORK_LEVEL = 50;
export const WORK_LEVEL_BASE = 100;
export const WORK_LEVEL_EXPONENT = 1.5;

export const VERIFIED_XP_CATALOG: Record<WorkXpSourceType, number> = {
  task_completed: 15,
  auto_task_resolved: 25,
  bank_row_matched: 10,
  clean_import_committed: 30,
  duplicate_resolved: 15,
  gst_filing_recorded: 50,
};

export function cumulativeWorkXpForLevel(level: number): number {
  const clamped = Math.max(1, Math.min(MAX_WORK_LEVEL, Math.floor(level)));
  if (clamped <= 1) return 0;
  return Math.round(
    WORK_LEVEL_BASE * Math.pow(clamped - 1, WORK_LEVEL_EXPONENT),
  );
}

export function workLevelForTotalXp(totalXp: number): number {
  const safeXp = Math.max(0, Math.floor(totalXp));
  let level = 1;
  for (let candidate = 2; candidate <= MAX_WORK_LEVEL; candidate++) {
    if (safeXp >= cumulativeWorkXpForLevel(candidate)) {
      level = candidate;
    } else {
      break;
    }
  }
  return level;
}

export interface WorkLevelProgressSnapshot {
  totalXp: number;
  level: number;
  xpIntoLevel: number;
  xpForNextLevel: number;
}

export function progressForWorkXp(totalXp: number): WorkLevelProgressSnapshot {
  const safeXp = Math.max(0, Math.floor(totalXp));
  const level = workLevelForTotalXp(safeXp);
  const currentFloor = cumulativeWorkXpForLevel(level);
  const nextFloor =
    level >= MAX_WORK_LEVEL
      ? currentFloor
      : cumulativeWorkXpForLevel(level + 1);
  return {
    totalXp: safeXp,
    level,
    xpIntoLevel: safeXp - currentFloor,
    xpForNextLevel: Math.max(0, nextFloor - currentFloor),
  };
}

/**
 * Pure helper computing consecutive active IST days ending on `todayIst` (or yesterday).
 */
export function computeIstStreakFromDates(
  distinctIstDatesDesc: readonly string[],
  todayIst: string,
): number {
  if (distinctIstDatesDesc.length === 0) return 0;
  const sorted = [...new Set(distinctIstDatesDesc)].sort((a, b) =>
    b.localeCompare(a),
  );
  const firstGap = diffIstDays(sorted[0]!, todayIst);
  if (firstGap > 1) return 0;

  let streak = 1;
  for (let i = 1; i < sorted.length; i++) {
    const gap = diffIstDays(sorted[i]!, sorted[i - 1]!);
    if (gap === 1) {
      streak += 1;
    } else {
      break;
    }
  }
  return streak;
}

/**
 * Awards verified-only XP inside `withTenantTx` (idempotent on `eventKey`,
 * strictly capped at 300 XP per user per IST calendar day).
 */
export async function awardVerifiedXp(
  db: DbClient,
  params: {
    companyId: string;
    userId: string;
    eventKey: string;
    sourceType: WorkXpSourceType;
    sourceRef: string;
    now?: Date;
  },
): Promise<{
  awardedXp: number;
  duplicateEvent: boolean;
  cappedToday: boolean;
}> {
  const baseXp = VERIFIED_XP_CATALOG[params.sourceType];
  if (!baseXp || baseXp <= 0) {
    return { awardedXp: 0, duplicateEvent: false, cappedToday: false };
  }

  const istDate = toIstDate(params.now ?? new Date());

  return withTenantTx(db, params.companyId, params.userId, async (tx) => {
    const [existing] = await tx
      .select({ id: workXpLedger.id })
      .from(workXpLedger)
      .where(
        and(
          eq(workXpLedger.companyId, params.companyId),
          eq(workXpLedger.userId, params.userId),
          eq(workXpLedger.eventKey, params.eventKey),
        ),
      );
    if (existing) {
      return { awardedXp: 0, duplicateEvent: true, cappedToday: false };
    }

    const todayRows = await tx.execute<{ total: string | number }>(sql`
      SELECT COALESCE(SUM(xp), 0)::int AS total
      FROM work_xp_ledger
      WHERE company_id = ${params.companyId}::uuid
        AND user_id = ${params.userId}
        AND awarded_ist_date = ${istDate}::date
    `);
    const usedToday = Number(todayRows[0]?.total ?? 0);
    const remaining = Math.max(0, DAILY_WORK_XP_CAP - usedToday);
    if (remaining <= 0) {
      return { awardedXp: 0, duplicateEvent: false, cappedToday: true };
    }

    const finalXp = Math.min(baseXp, remaining);
    const inserted = await tx
      .insert(workXpLedger)
      .values({
        companyId: params.companyId,
        userId: params.userId,
        eventKey: params.eventKey,
        sourceType: params.sourceType,
        sourceRef: params.sourceRef,
        xp: finalXp,
        awardedIstDate: istDate,
      })
      .onConflictDoNothing({
        target: [
          workXpLedger.companyId,
          workXpLedger.userId,
          workXpLedger.eventKey,
        ],
      })
      .returning({ xp: workXpLedger.xp });

    if (inserted.length === 0) {
      return { awardedXp: 0, duplicateEvent: true, cappedToday: false };
    }

    return {
      awardedXp: inserted[0]!.xp,
      duplicateEvent: false,
      cappedToday: finalXp < baseXp,
    };
  });
}
