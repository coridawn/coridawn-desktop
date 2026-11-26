import { sql } from "drizzle-orm";
import type {
  ReportScope,
  TeamPulseMemberRowDto,
  TeamPulsePayloadDto,
} from "@indisoftpro/contracts";
import { createSql, withTenantTx } from "@indisoftpro/db";
import { addIstDays, toIstDate } from "../work-hub/ist-date";

type DbClient = ReturnType<typeof createSql>;

export class TeamPulseDisabledError extends Error {
  constructor() {
    super("Team Pulse is disabled.");
    this.name = "TeamPulseDisabledError";
  }
}

export function isTeamPulseEnabled(): boolean {
  return process.env.TEAM_PULSE_ENABLED === "true";
}

/**
 * Opt-in only team progress board (counts & verified XP only, zero financial amounts).
 * Throws `TeamPulseDisabledError` unless `TEAM_PULSE_ENABLED === "true"`.
 */
export async function getTeamPulseBoard(
  db: DbClient,
  scope: Pick<ReportScope, "companyId" | "userId">,
  now: Date = new Date(),
): Promise<TeamPulsePayloadDto> {
  if (!isTeamPulseEnabled()) {
    throw new TeamPulseDisabledError();
  }

  const todayIst = toIstDate(now);
  const start7d = addIstDays(todayIst, -6);
  const start30d = addIstDays(todayIst, -29);

  return withTenantTx(db, scope.companyId, scope.userId, async (tx) => {
    const rows = await tx.execute<{
      user_id: string;
      name: string | null;
      role: string;
      completed_7d: string | number;
      completed_30d: string | number;
      xp_7d: string | number;
      xp_total: string | number;
    }>(sql`
      SELECT
        m.user_id,
        COALESCE(NULLIF(TRIM(m.name), ''), m.user_id) AS name,
        m.role,
        (
          SELECT COUNT(*)::int
          FROM work_task t
          WHERE t.company_id = ${scope.companyId}::uuid
            AND t.deleted_at IS NULL
            AND t.status = 'done'
            AND t.completed_at IS NOT NULL
            AND (t.completed_at AT TIME ZONE 'Asia/Kolkata')::date >= ${start7d}::date
            AND (t.assignee_id = m.user_id OR t.created_by = m.user_id)
        ) AS completed_7d,
        (
          SELECT COUNT(*)::int
          FROM work_task t
          WHERE t.company_id = ${scope.companyId}::uuid
            AND t.deleted_at IS NULL
            AND t.status = 'done'
            AND t.completed_at IS NOT NULL
            AND (t.completed_at AT TIME ZONE 'Asia/Kolkata')::date >= ${start30d}::date
            AND (t.assignee_id = m.user_id OR t.created_by = m.user_id)
        ) AS completed_30d,
        (
          SELECT COALESCE(SUM(x.xp), 0)::int
          FROM work_xp_ledger x
          WHERE x.company_id = ${scope.companyId}::uuid
            AND x.user_id = m.user_id
            AND x.awarded_ist_date >= ${start7d}::date
        ) AS xp_7d,
        (
          SELECT COALESCE(SUM(x.xp), 0)::int
          FROM work_xp_ledger x
          WHERE x.company_id = ${scope.companyId}::uuid
            AND x.user_id = m.user_id
        ) AS xp_total
      FROM work_hub_company_members(${scope.companyId}::uuid) m
      INNER JOIN work_score_pref p
        ON p.company_id = ${scope.companyId}::uuid
       AND p.user_id = m.user_id
       AND p.pulse_opt_in = true
      ORDER BY xp_7d DESC, completed_7d DESC, name ASC
    `);

    const members: TeamPulseMemberRowDto[] = rows.map((r) => ({
      userId: r.user_id,
      name: r.name ?? r.user_id,
      role: r.role,
      completed7dCount: Number(r.completed_7d ?? 0),
      completed30dCount: Number(r.completed_30d ?? 0),
      xp7d: Number(r.xp_7d ?? 0),
      xpTotal: Number(r.xp_total ?? 0),
      isSelf: r.user_id === scope.userId,
    }));

    return {
      enabled: true,
      optedInCount: members.length,
      members,
    };
  });
}
