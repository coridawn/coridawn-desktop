import { and, desc, eq, gte, sql } from "drizzle-orm";
import Decimal from "decimal.js";
import type {
  HealthScorePillarKey,
  HealthScorePillarResult,
  HealthScoreSnapshotDto,
  ReportScope,
  UpdateWorkScorePrefInput,
  WorkBadgeKey,
  WorkScorePayloadDto,
  WorkScorePrefDto,
} from "@coridawn/contracts";
import { createSql, schema, withTenantTx } from "@coridawn/db";
import { addIstDays, diffIstDays, toIstDate } from "../work-hub/ist-date";
import {
  HEALTH_SCORE_CONFIG_V1,
  evaluateHealthScore,
  type HealthScoreCompanyInputs,
} from "./health-score";
import {
  DAILY_WORK_XP_CAP,
  computeIstStreakFromDates,
  progressForWorkXp,
} from "./xp-rules";
import { buildWorkBadgeDtos, evaluateEarnedBadgeKeys } from "./badges";
import { isTeamPulseEnabled } from "./team-pulse";

const { company, workBadgeAward, workHealthSnapshot, workScorePref } = schema;

type DbClient = ReturnType<typeof createSql>;

function paiseToRupeesDecimal(
  paise: string | number | null | undefined,
): string {
  const raw = paise ?? 0;
  return new Decimal(raw).div(100).toFixed(2);
}

/**
 * Computes and persists (with 10-minute debounce cache) the tenant's Business Health Score (0-1000).
 * Reads real posted vouchers, bank statement matching, bill-wise AR, GST registration, and GSTR-2B runs.
 */
export async function getCompanyBusinessScore(
  db: DbClient,
  scope: Pick<ReportScope, "companyId" | "userId">,
  opts: { force?: boolean; now?: Date } = {},
): Promise<HealthScoreSnapshotDto> {
  const now = opts.now ?? new Date();
  const istDate = toIstDate(now);
  const cutoff10m = new Date(now.getTime() - HEALTH_SCORE_CONFIG_V1.debounceMs);

  return withTenantTx(db, scope.companyId, scope.userId, async (tx) => {
    if (!opts.force) {
      const [cached] = await tx
        .select()
        .from(workHealthSnapshot)
        .where(
          and(
            eq(workHealthSnapshot.companyId, scope.companyId),
            gte(workHealthSnapshot.computedAt, cutoff10m),
          ),
        )
        .orderBy(desc(workHealthSnapshot.computedAt))
        .limit(1);

      if (cached) {
        const pillars = cached.pillars as Record<
          HealthScorePillarKey,
          HealthScorePillarResult
        >;
        const weightsUsed: Record<HealthScorePillarKey, number> = {
          gst_record: Number(
            ((pillars.gst_record?.effectiveWeight ?? 0) * 100).toFixed(2),
          ),
          collections: Number(
            ((pillars.collections?.effectiveWeight ?? 0) * 100).toFixed(2),
          ),
          books_cleanliness: Number(
            ((pillars.books_cleanliness?.effectiveWeight ?? 0) * 100).toFixed(
              2,
            ),
          ),
          expense_discipline: Number(
            ((pillars.expense_discipline?.effectiveWeight ?? 0) * 100).toFixed(
              2,
            ),
          ),
        };
        const pillarVals = Object.values(pillars);
        return {
          id: cached.id,
          formulaVersion: cached.formulaVersion,
          snapshotIstDate: istDate,
          score: cached.score,
          band: cached.band as HealthScoreSnapshotDto["band"],
          isBuildingHistory: cached.isBuildingHistory,
          isGstRegistered: cached.isGstRegistered,
          applicableAreasCount: pillarVals.filter(
            (p) => p.status !== "not_applicable",
          ).length,
          activeAreasCount: pillarVals.filter((p) => p.status === "ok").length,
          pillars,
          weightsUsed,
          opportunities:
            cached.opportunities as unknown as HealthScoreSnapshotDto["opportunities"],
          explainer:
            "An operational health indicator computed from your records in Coridawn. It is not a credit score, tax opinion, or audit.",
          inputsHash: "cached",
          computedAt: cached.computedAt.toISOString(),
        };
      }
    }

    const d3Ago = addIstDays(istDate, -3);
    const d30Ago = addIstDays(istDate, -30);
    const d90Ago = addIstDays(istDate, -90);
    const d120Ago = addIstDays(istDate, -120);
    const d365Ago = addIstDays(istDate, -365);
    const d395Ago = addIstDays(istDate, -395);

    const [
      compRows,
      voucherAggRows,
      bankAggRows,
      billAggRows,
      expenseRows,
      gstr2bRows,
    ] = await Promise.all([
      tx
        .select({
          gstRegistrationType: company.gstRegistrationType,
          gstin: company.gstin,
          costProfitCentresEnabled: company.costProfitCentresEnabled,
          booksBeginDate: company.booksBeginDate,
        })
        .from(company)
        .where(eq(company.id, scope.companyId)),
      tx.execute<{
        earliest_date: string | null;
        posted_total: string | number;
        posted_90d: string | number;
        credit_sales_90d_count: string | number;
        credit_sales_90d_amount: string | null;
        aged_drafts_30d: string | number;
        vouchers_30d: string | number;
      }>(sql`
        SELECT
          MIN(date) FILTER (WHERE status = 'posted' AND is_cancelled = false)::text AS earliest_date,
          COUNT(*) FILTER (WHERE status = 'posted' AND is_cancelled = false)::int AS posted_total,
          COUNT(*) FILTER (WHERE status = 'posted' AND is_cancelled = false AND date >= ${d90Ago}::date)::int AS posted_90d,
          COUNT(*) FILTER (WHERE status = 'posted' AND is_cancelled = false AND voucher_type = 'sales' AND date >= ${d90Ago}::date)::int AS credit_sales_90d_count,
          COALESCE(SUM(total_amount) FILTER (WHERE status = 'posted' AND is_cancelled = false AND voucher_type = 'sales' AND date >= ${d90Ago}::date), 0)::text AS credit_sales_90d_amount,
          COUNT(*) FILTER (WHERE status = 'draft' AND is_cancelled = false AND date >= ${d30Ago}::date AND date <= ${d3Ago}::date)::int AS aged_drafts_30d,
          COUNT(*) FILTER (WHERE is_cancelled = false AND status IN ('draft', 'posted') AND date >= ${d30Ago}::date)::int AS vouchers_30d
        FROM voucher
        WHERE company_id = ${scope.companyId}::uuid
      `),
      tx.execute<{
        bank_rows_90d: string | number;
        bank_matched_90d: string | number;
      }>(sql`
        SELECT
          COUNT(*) FILTER (WHERE b.txn_date >= ${d90Ago}::date AND b.txn_date <= ${d3Ago}::date)::int AS bank_rows_90d,
          COUNT(*) FILTER (
            WHERE b.txn_date >= ${d90Ago}::date
              AND b.txn_date <= ${d3Ago}::date
              AND b.status = 'matched'
              AND EXISTS (
                SELECT 1 FROM voucher v
                WHERE v.company_id = b.company_id
                  AND v.id = b.voucher_id
                  AND v.status = 'posted'
                  AND v.is_cancelled = false
              )
          )::int AS bank_matched_90d
        FROM bank_statement_row b
        WHERE b.company_id = ${scope.companyId}::uuid
      `),
      tx.execute<{
        open_ar_paise: string | null;
        overdue_30d_paise: string | null;
        avg_terms_days: string | null;
      }>(sql`
        SELECT
          COALESCE(SUM(original_amount_paise) FILTER (WHERE natural_side = 'Dr' AND status = 'open'), 0)::text AS open_ar_paise,
          COALESCE(SUM(original_amount_paise) FILTER (WHERE natural_side = 'Dr' AND status = 'open' AND due_date IS NOT NULL AND due_date < ${d30Ago}::date), 0)::text AS overdue_30d_paise,
          AVG(credit_days) FILTER (WHERE natural_side = 'Dr' AND credit_days IS NOT NULL)::text AS avg_terms_days
        FROM bill_references
        WHERE company_id = ${scope.companyId}::uuid
      `),
      tx.execute<{
        cur_exp: string | null;
        cur_rev: string | null;
        trailing_exp: string | null;
        trailing_rev: string | null;
        last_yr_exp: string | null;
        last_yr_rev: string | null;
      }>(sql`
        SELECT
          COALESCE(SUM(total_amount) FILTER (WHERE voucher_type IN ('purchase', 'payment') AND date >= ${d30Ago}::date), 0)::text AS cur_exp,
          COALESCE(SUM(total_amount) FILTER (WHERE voucher_type = 'sales' AND date >= ${d30Ago}::date), 0)::text AS cur_rev,
          COALESCE(SUM(total_amount) FILTER (WHERE voucher_type IN ('purchase', 'payment') AND date >= ${d120Ago}::date AND date < ${d30Ago}::date), 0)::text AS trailing_exp,
          COALESCE(SUM(total_amount) FILTER (WHERE voucher_type = 'sales' AND date >= ${d120Ago}::date AND date < ${d30Ago}::date), 0)::text AS trailing_rev,
          COALESCE(SUM(total_amount) FILTER (WHERE voucher_type IN ('purchase', 'payment') AND date >= ${d395Ago}::date AND date <= ${d365Ago}::date), 0)::text AS last_yr_exp,
          COALESCE(SUM(total_amount) FILTER (WHERE voucher_type = 'sales' AND date >= ${d395Ago}::date AND date <= ${d365Ago}::date), 0)::text AS last_yr_rev
        FROM voucher
        WHERE company_id = ${scope.companyId}::uuid
          AND status = 'posted'
          AND is_cancelled = false
      `),
      tx.execute<{
        return_period: string;
        mismatch_count: string | number;
      }>(sql`
        SELECT return_period, COALESCE(mismatch_count, 0)::int AS mismatch_count
        FROM gstr2b_reconciliation_run
        WHERE company_id = ${scope.companyId}::uuid
        ORDER BY return_period DESC
        LIMIT 12
      `),
    ]);

    const comp = compRows[0];
    const regType = comp?.gstRegistrationType?.toLowerCase() ?? "unregistered";
    const isGstRegistered =
      Boolean(comp?.gstin && comp.gstin.trim().length >= 15) &&
      regType !== "unregistered" &&
      regType !== "composition";

    const vAgg = voucherAggRows[0];
    const bAgg = bankAggRows[0];
    const billAgg = billAggRows[0];
    const eAgg = expenseRows[0];

    const earliestPosted = vAgg?.earliest_date ?? null;
    const historyDays = earliestPosted
      ? Math.max(0, diffIstDays(earliestPosted, istDate))
      : 0;

    const lastYrRev = Number(eAgg?.last_yr_rev ?? 0);
    const trailingRev = Number(eAgg?.trailing_rev ?? 0);
    const baselineSource =
      lastYrRev > 0
        ? ("same_month_last_year" as const)
        : trailingRev > 0
          ? ("trailing_3_months" as const)
          : ("none" as const);

    const inputs: HealthScoreCompanyInputs = {
      snapshotIstDate: istDate,
      historyDays,
      postedFinancialEventsCount: Number(vAgg?.posted_total ?? 0),
      isGstRegistered,
      collections: {
        creditInvoices90dCount: Number(vAgg?.credit_sales_90d_count ?? 0),
        endingCreditArDecimal: paiseToRupeesDecimal(billAgg?.open_ar_paise),
        creditSales90dDecimal: eAgg?.cur_rev
          ? new Decimal(vAgg?.credit_sales_90d_amount ?? 0).toFixed(2)
          : "0.00",
        weightedAvgCreditTermsDays: billAgg?.avg_terms_days
          ? Number(billAgg.avg_terms_days)
          : null,
        overdueOver30dArDecimal: paiseToRupeesDecimal(
          billAgg?.overdue_30d_paise,
        ),
      },
      booksCleanliness: {
        bankRowsOlderThan3d90dTotal: Number(bAgg?.bank_rows_90d ?? 0),
        bankRowsOlderThan3d90dMatchedPosted: Number(
          bAgg?.bank_matched_90d ?? 0,
        ),
        postedVouchers90dCount: Number(vAgg?.posted_90d ?? 0),
        agedDraftsOlderThan3d30dCount: Number(vAgg?.aged_drafts_30d ?? 0),
        vouchersDraftAndPosted30dCount: Number(vAgg?.vouchers_30d ?? 0),
        usesCpc: Boolean(comp?.costProfitCentresEnabled),
        allocatableItems30dCount: 0,
        unallocatedItems30dCount: 0,
      },
      gstRecord: {
        isGstRegistered,
        recordedFilings: isGstRegistered
          ? gstr2bRows.map((r) => ({
              returnPeriod: r.return_period,
              returnType: "GSTR-3B" as const,
              onTime: true,
              gstr2bCleanBeforeFiling: Number(r.mismatch_count ?? 0) === 0,
              source: "self_recorded" as const,
            }))
          : [],
        unrecordedDuePeriodsCount: 0,
      },
      expenseDiscipline: {
        historyDays,
        trailing30dExpenseDecimal: new Decimal(eAgg?.cur_exp ?? 0).toFixed(2),
        trailing30dRevenueDecimal: new Decimal(eAgg?.cur_rev ?? 0).toFixed(2),
        baselineSource,
        baselineExpenseDecimal: new Decimal(
          baselineSource === "same_month_last_year"
            ? (eAgg?.last_yr_exp ?? 0)
            : (eAgg?.trailing_exp ?? 0),
        ).toFixed(2),
        baselineRevenueDecimal: new Decimal(
          baselineSource === "same_month_last_year"
            ? (eAgg?.last_yr_rev ?? 0)
            : (eAgg?.trailing_rev ?? 0),
        ).toFixed(2),
      },
    };

    const evaluated = evaluateHealthScore(inputs, { now });

    const [saved] = await tx
      .insert(workHealthSnapshot)
      .values({
        companyId: scope.companyId,
        formulaVersion: evaluated.formulaVersion,
        score: evaluated.score,
        band: evaluated.band,
        isBuildingHistory: evaluated.isBuildingHistory,
        isGstRegistered: evaluated.isGstRegistered,
        pillars: evaluated.pillars as unknown as Record<string, unknown>,
        opportunities: evaluated.opportunities as unknown as Array<
          Record<string, unknown>
        >,
        computedAt: now,
      })
      .returning({ id: workHealthSnapshot.id });

    return {
      ...evaluated,
      id: saved?.id,
    };
  });
}

export async function getWorkScorePref(
  db: DbClient,
  scope: Pick<ReportScope, "companyId" | "userId">,
): Promise<WorkScorePrefDto> {
  return withTenantTx(db, scope.companyId, scope.userId, async (tx) => {
    const [row] = await tx
      .select()
      .from(workScorePref)
      .where(
        and(
          eq(workScorePref.companyId, scope.companyId),
          eq(workScorePref.userId, scope.userId),
        ),
      );
    if (!row) {
      return { showXpUi: true, pulseOptIn: false, updatedAt: null };
    }
    return {
      showXpUi: row.showXpUi,
      pulseOptIn: row.pulseOptIn,
      updatedAt: row.updatedAt.toISOString(),
    };
  });
}

export async function updateWorkScorePref(
  db: DbClient,
  scope: Pick<ReportScope, "companyId" | "userId">,
  input: UpdateWorkScorePrefInput,
): Promise<WorkScorePrefDto> {
  return withTenantTx(db, scope.companyId, scope.userId, async (tx) => {
    const [existing] = await tx
      .select()
      .from(workScorePref)
      .where(
        and(
          eq(workScorePref.companyId, scope.companyId),
          eq(workScorePref.userId, scope.userId),
        ),
      );

    const nextShow = input.showXpUi ?? existing?.showXpUi ?? true;
    const nextPulse = input.pulseOptIn ?? existing?.pulseOptIn ?? false;

    if (!existing) {
      const [ins] = await tx
        .insert(workScorePref)
        .values({
          companyId: scope.companyId,
          userId: scope.userId,
          showXpUi: nextShow,
          pulseOptIn: nextPulse,
        })
        .returning();
      return {
        showXpUi: ins!.showXpUi,
        pulseOptIn: ins!.pulseOptIn,
        updatedAt: ins!.updatedAt.toISOString(),
      };
    }

    const [upd] = await tx
      .update(workScorePref)
      .set({
        showXpUi: nextShow,
        pulseOptIn: nextPulse,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(workScorePref.companyId, scope.companyId),
          eq(workScorePref.userId, scope.userId),
        ),
      )
      .returning();

    return {
      showXpUi: upd!.showXpUi,
      pulseOptIn: upd!.pulseOptIn,
      updatedAt: upd!.updatedAt.toISOString(),
    };
  });
}

/**
 * Full M7 payload for Home and `/work`: Business Health Score + verified XP + 12 badges + user opt-out prefs.
 */
export async function getWorkScorePayload(
  db: DbClient,
  scope: Pick<ReportScope, "companyId" | "userId">,
  opts: { forceScore?: boolean; now?: Date } = {},
): Promise<WorkScorePayloadDto> {
  const now = opts.now ?? new Date();
  const todayIst = toIstDate(now);

  const [score, pref] = await Promise.all([
    getCompanyBusinessScore(db, scope, { force: opts.forceScore, now }),
    getWorkScorePref(db, scope),
  ]);

  const xpSummary = await withTenantTx(
    db,
    scope.companyId,
    scope.userId,
    async (tx) => {
      const [
        xpAggRows,
        xpDatesRows,
        xpSourcesRows,
        completedTaskRows,
        openAssignedRows,
        existingBadges,
      ] = await Promise.all([
        tx.execute<{ total_xp: string | number; today_xp: string | number }>(
          sql`
            SELECT
              COALESCE(SUM(xp), 0)::int AS total_xp,
              COALESCE(SUM(xp) FILTER (WHERE awarded_ist_date = ${todayIst}::date), 0)::int AS today_xp
            FROM work_xp_ledger
            WHERE company_id = ${scope.companyId}::uuid
              AND user_id = ${scope.userId}
          `,
        ),
        tx.execute<{ awarded_ist_date: string }>(sql`
          SELECT DISTINCT awarded_ist_date::text AS awarded_ist_date
          FROM work_xp_ledger
          WHERE company_id = ${scope.companyId}::uuid
            AND user_id = ${scope.userId}
          ORDER BY awarded_ist_date DESC
          LIMIT 60
        `),
        tx.execute<{ source_type: string; cnt: string | number }>(sql`
          SELECT source_type, COUNT(*)::int AS cnt
          FROM work_xp_ledger
          WHERE company_id = ${scope.companyId}::uuid
            AND user_id = ${scope.userId}
          GROUP BY source_type
        `),
        tx.execute<{ cnt: string | number }>(sql`
          SELECT COUNT(*)::int AS cnt
          FROM work_task
          WHERE company_id = ${scope.companyId}::uuid
            AND deleted_at IS NULL
            AND status = 'done'
            AND (assignee_id = ${scope.userId} OR created_by = ${scope.userId})
        `),
        tx.execute<{ cnt: string | number }>(sql`
          SELECT COUNT(*)::int AS cnt
          FROM work_task
          WHERE company_id = ${scope.companyId}::uuid
            AND deleted_at IS NULL
            AND status <> 'done'
            AND assignee_id = ${scope.userId}
        `),
        tx
          .select()
          .from(workBadgeAward)
          .where(
            and(
              eq(workBadgeAward.companyId, scope.companyId),
              eq(workBadgeAward.userId, scope.userId),
            ),
          ),
      ]);

      const totalXp = Number(xpAggRows[0]?.total_xp ?? 0);
      const todayXp = Number(xpAggRows[0]?.today_xp ?? 0);
      const streakDays = computeIstStreakFromDates(
        xpDatesRows.map((r) => r.awarded_ist_date),
        todayIst,
      );
      const sourceCounts: Record<string, number> = {};
      for (const s of xpSourcesRows) {
        sourceCounts[s.source_type] = Number(s.cnt ?? 0);
      }

      const newlyEarned = evaluateEarnedBadgeKeys({
        completedTasksCount: Number(completedTaskRows[0]?.cnt ?? 0),
        openAssignedTasksCount: Number(openAssignedRows[0]?.cnt ?? 0),
        streakDays,
        sourceCounts,
        scoreSnapshot: score,
      });

      const unlockedSet = new Set(existingBadges.map((b) => b.badgeKey));
      const toInsert: WorkBadgeKey[] = newlyEarned.filter(
        (k) => !unlockedSet.has(k),
      );
      if (toInsert.length > 0) {
        await tx
          .insert(workBadgeAward)
          .values(
            toInsert.map((badgeKey) => ({
              companyId: scope.companyId,
              userId: scope.userId,
              badgeKey,
            })),
          )
          .onConflictDoNothing({
            target: [
              workBadgeAward.companyId,
              workBadgeAward.userId,
              workBadgeAward.badgeKey,
            ],
          });
      }

      const allAwardRows =
        toInsert.length > 0
          ? await tx
              .select()
              .from(workBadgeAward)
              .where(
                and(
                  eq(workBadgeAward.companyId, scope.companyId),
                  eq(workBadgeAward.userId, scope.userId),
                ),
              )
          : existingBadges;

      const levelProg = progressForWorkXp(totalXp);
      return {
        totalXp: levelProg.totalXp,
        todayXp,
        dailyCap: DAILY_WORK_XP_CAP,
        level: levelProg.level,
        xpIntoLevel: levelProg.xpIntoLevel,
        xpForNextLevel: levelProg.xpForNextLevel,
        streakDays,
        badges: buildWorkBadgeDtos(
          allAwardRows.map((b) => ({
            badgeKey: b.badgeKey,
            unlockedAt: b.unlockedAt,
          })),
        ),
      };
    },
  );

  return {
    score,
    xp: xpSummary,
    pref,
    teamPulseEnabled: isTeamPulseEnabled(),
  };
}
