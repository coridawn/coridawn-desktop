import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import type { ReportScope } from "@coridawn/contracts";
import {
  createSql,
  seedCompanyMasters,
  validateDbTarget,
  withTenantTx,
} from "@coridawn/db";
import {
  DAILY_WORK_XP_CAP,
  TeamPulseDisabledError,
  WORK_BADGE_CATALOG,
  awardVerifiedXp,
  computeIstStreakFromDates,
  evaluateEarnedBadgeKeys,
  getCompanyBusinessScore,
  getTeamPulseBoard,
  getWorkScorePayload,
  progressForWorkXp,
  updateWorkScorePref,
} from "../index";
import { createWorkTask, updateWorkTask } from "../../work-hub";

const url = process.env.DATABASE_URL;
const owner = createSql(url);
function appRoleUrl(): string {
  validateDbTarget(url);
  const { hostname, port, pathname } = new URL(url!);
  return `postgres://app:app@${hostname}:${port}${pathname}`;
}
const appRole = createSql(appRoleUrl());

const stamp = Date.now();
const ownerA = `ws-owner-a-${stamp}`;
const staffA = `ws-staff-a-${stamp}`;
const ownerB = `ws-owner-b-${stamp}`;
const period = {
  key: "this_month" as const,
  from: "2026-11-01",
  to: "2026-11-30",
};

let companyA = "";
let companyB = "";
let scopeAOwner: ReportScope;
let scopeAStaff: ReportScope;
let scopeBOwner: ReportScope;

describe("M7 Business Score, Verified XP Cap, 12 Badges, Team Pulse & app:app IDOR", () => {
  beforeAll(async () => {
    await owner`
      INSERT INTO "user" (id, name, email, email_verified, created_at, updated_at)
      VALUES
        (${ownerA}, 'Asha Score', ${`ws-oa-${stamp}@example.com`}, NOW(), NOW(), NOW()),
        (${staffA}, 'Vikram Score', ${`ws-sa-${stamp}@example.com`}, NOW(), NOW(), NOW()),
        (${ownerB}, 'Rohan Other', ${`ws-ob-${stamp}@example.com`}, NOW(), NOW(), NOW())
    `;

    // Company A unregistered (GST excluded), Company B registered
    const [cA] = (await owner`
      INSERT INTO company (legal_name, owner_user_id, books_begin_date, gst_registration_type, created_at, updated_at)
      VALUES (${`Score Co A ${stamp}`}, ${ownerA}, '2025-04-01', 'unregistered', NOW(), NOW())
      RETURNING id
    `) as { id: string }[];
    const [cB] = (await owner`
      INSERT INTO company (legal_name, owner_user_id, books_begin_date, gstin, gst_registration_type, created_at, updated_at)
      VALUES (${`Score Co B ${stamp}`}, ${ownerB}, '2025-04-01', '27AABCU9603R1ZN', 'regular', NOW(), NOW())
      RETURNING id
    `) as { id: string }[];

    companyA = cA!.id;
    companyB = cB!.id;
    scopeAOwner = { companyId: companyA, userId: ownerA, period };
    scopeAStaff = { companyId: companyA, userId: staffA, period };
    scopeBOwner = { companyId: companyB, userId: ownerB, period };

    await owner`
      INSERT INTO membership (company_id, user_id, role, is_active)
      VALUES
        (${companyA}::uuid, ${ownerA}, 'owner', true),
        (${companyA}::uuid, ${staffA}, 'staff', true),
        (${companyB}::uuid, ${ownerB}, 'owner', true)
    `;
    await withTenantTx(owner, companyA, ownerA, async (tx) => {
      await seedCompanyMasters({ tx, companyId: companyA });
    });
    await withTenantTx(owner, companyB, ownerB, async (tx) => {
      await seedCompanyMasters({ tx, companyId: companyB });
    });
  });

  afterAll(async () => {
    delete process.env.TEAM_PULSE_ENABLED;
    await owner`DELETE FROM company WHERE id IN (${companyA}::uuid, ${companyB}::uuid)`.catch(
      () => {},
    );
    await owner`DELETE FROM "user" WHERE id IN (${ownerA}, ${staffA}, ${ownerB})`.catch(
      () => {},
    );
    await appRole.end();
    await owner.end();
  });

  it("evaluates level curve, IST consecutive streak, and all 12 concrete badge rules", () => {
    expect(WORK_BADGE_CATALOG).toHaveLength(12);
    expect(progressForWorkXp(0)).toEqual({
      totalXp: 0,
      level: 1,
      xpIntoLevel: 0,
      xpForNextLevel: 100,
    });
    expect(progressForWorkXp(100).level).toBe(2);

    const streak = computeIstStreakFromDates(
      ["2026-11-27", "2026-11-26", "2026-11-25", "2026-11-22"],
      "2026-11-27",
    );
    expect(streak).toBe(3);

    const allEarned = evaluateEarnedBadgeKeys({
      completedTasksCount: 50,
      openAssignedTasksCount: 0,
      streakDays: 30,
      sourceCounts: {
        duplicate_resolved: 1,
        clean_import_committed: 1,
        bank_row_matched: 2,
        gst_filing_recorded: 1,
      },
      scoreSnapshot: { score: 710, isBuildingHistory: false },
    });
    expect(allEarned).toHaveLength(12);
  });

  it("enforces idempotent verified XP + 300/day IST cap & awards XP on Work Hub completion", async () => {
    const fixedNow = new Date("2026-11-27T06:00:00Z"); // 2026-11-27 IST

    // Task completion via Work Hub triggers idempotent XP automatically
    const t1 = await createWorkTask(appRole, scopeAOwner, "owner", {
      title: "Reconcile M7 Bank Lines",
      description: "",
      status: "todo",
      priority: "high",
      assigneeId: ownerA,
      labels: [],
    });
    await updateWorkTask(appRole, scopeAOwner, "owner", t1.id, {
      version: 1,
      status: "done",
    });

    // Re-triggering same eventKey must NOT double-award XP
    const dupAttempt = await awardVerifiedXp(appRole, {
      companyId: companyA,
      userId: ownerA,
      eventKey: `task_done:${t1.id}`,
      sourceType: "task_completed",
      sourceRef: t1.id,
      now: fixedNow,
    });
    expect(dupAttempt.duplicateEvent).toBe(true);
    expect(dupAttempt.awardedXp).toBe(0);

    // Fill up to 300 XP daily IST cap on staffA
    let totalAwarded = 0;
    for (let i = 0; i < 8; i++) {
      const r = await awardVerifiedXp(appRole, {
        companyId: companyA,
        userId: staffA,
        eventKey: `gst_cap_${i}`,
        sourceType: "gst_filing_recorded", // 50 XP each -> 6 * 50 = 300
        sourceRef: `p-${i}`,
        now: fixedNow,
      });
      totalAwarded += r.awardedXp;
    }
    expect(totalAwarded).toBe(DAILY_WORK_XP_CAP);

    const overCap = await awardVerifiedXp(appRole, {
      companyId: companyA,
      userId: staffA,
      eventKey: "over_cap_event",
      sourceType: "task_completed",
      sourceRef: "x",
      now: fixedNow,
    });
    expect(overCap.awardedXp).toBe(0);
    expect(overCap.cappedToday).toBe(true);
  });

  it("computes real tenant Business Score (GST excluded when unregistered, building history guard) & gates Team Pulse behind TEAM_PULSE_ENABLED + app:app IDOR", async () => {
    // New company with < 30 days history starts cleanly in Building History mode and GST not_applicable
    const scoreA = await getCompanyBusinessScore(appRole, scopeAOwner, {
      force: true,
    });
    expect(scoreA.isBuildingHistory).toBe(true);
    expect(scoreA.score).toBeNull();
    expect(scoreA.isGstRegistered).toBe(false);
    expect(scoreA.pillars.gst_record.status).toBe("not_applicable");
    expect(scoreA.explainer).toContain("not a credit score");

    // Seed >=35d posted vouchers + clean history in Company B (GST registered) -> real non-null score
    await withTenantTx(owner, companyB, ownerB, async (tx) => {
      const accts = (await tx.execute<{ id: string }>(sql`
        SELECT id::text FROM account WHERE company_id = ${companyB}::uuid ORDER BY id LIMIT 2
      `)) as Array<{ id: string }>;
      const bankAccId = randomUUID();
      await tx.execute(sql`
        INSERT INTO bank_account (id, company_id, name)
        VALUES (${bankAccId}::uuid, ${companyB}::uuid, 'SBI Current')
      `);

      // Seed 12 posted sales & purchase vouchers spread across 130 days
      for (let i = 0; i < 12; i++) {
        const vid = randomUUID();
        const daysBack = i === 0 ? 120 : 40 + i;
        const vDate = new Date(Date.UTC(2026, 10, 27 - daysBack))
          .toISOString()
          .slice(0, 10);
        const vType = i % 3 === 0 ? "purchase" : "sales";
        await tx.execute(sql`
          INSERT INTO voucher (id, company_id, voucher_type, voucher_number, date, status, total_amount, created_by)
          VALUES (${vid}::uuid, ${companyB}::uuid, ${vType}, ${`M7-V-${i}`}, ${vDate}::date, 'draft', 10000.00, ${ownerB})
        `);
        await tx.execute(sql`
          INSERT INTO voucher_line (company_id, voucher_id, account_id, debit, credit)
          VALUES
            (${companyB}::uuid, ${vid}::uuid, ${accts[0]!.id}::uuid, 10000.00, 0.00),
            (${companyB}::uuid, ${vid}::uuid, ${accts[1]!.id}::uuid, 0.00, 10000.00)
        `);
        await tx.execute(sql`
          UPDATE voucher SET status = 'posted' WHERE company_id = ${companyB}::uuid AND id = ${vid}::uuid
        `);
      }

      // Seed 10 bank statement rows matched cleanly
      for (let i = 0; i < 10; i++) {
        const brId = randomUUID();
        const bDate = new Date(Date.UTC(2026, 10, 10 + (i % 5)))
          .toISOString()
          .slice(0, 10);
        await tx.execute(sql`
          INSERT INTO bank_statement_row (id, company_id, bank_account_id, txn_date, description, reference, debit, credit, row_hash, status)
          VALUES (${brId}::uuid, ${companyB}::uuid, ${bankAccId}::uuid, ${bDate}::date, 'NEFT MATCH', ${`R-${i}`}, 0.00, 1000.00, ${`h-${stamp}-${i}`}, 'unmatched')
        `);
      }
    });

    const scoreB = await getCompanyBusinessScore(appRole, scopeBOwner, {
      force: true,
    });
    expect(scoreB.isGstRegistered).toBe(true);
    expect(scoreB.isBuildingHistory).toBe(false);
    expect(scoreB.score).not.toBeNull();
    expect(scoreB.score!).toBeGreaterThanOrEqual(0);
    expect(scoreB.score!).toBeLessThanOrEqual(1000);

    // Payload bundles XP & badges cleanly
    const payloadA = await getWorkScorePayload(appRole, scopeAOwner);
    expect(payloadA.teamPulseEnabled).toBe(false);
    expect(payloadA.xp.totalXp).toBeGreaterThanOrEqual(15);
    expect(
      payloadA.xp.badges.find((b) => b.key === "first_task_done")?.unlocked,
    ).toBe(true);

    // Team Pulse flag OFF throws TeamPulseDisabledError
    delete process.env.TEAM_PULSE_ENABLED;
    await expect(
      getTeamPulseBoard(appRole, scopeAOwner),
    ).rejects.toBeInstanceOf(TeamPulseDisabledError);

    // Team Pulse flag ON returns opted-in members ONLY (zero financial amounts)
    process.env.TEAM_PULSE_ENABLED = "true";
    await updateWorkScorePref(appRole, scopeAOwner, { pulseOptIn: true });
    await updateWorkScorePref(appRole, scopeAStaff, { pulseOptIn: false });
    const pulse = await getTeamPulseBoard(appRole, scopeAOwner);
    expect(pulse.optedInCount).toBe(1);
    expect(pulse.members.map((m) => m.userId)).toEqual([ownerA]);

    // app:app cross-tenant IDOR blocked across all 4 new M7 tables
    const leakXp =
      await appRole`SELECT id FROM work_xp_ledger WHERE company_id = ${companyA}::uuid`.catch(
        () => [],
      );
    const leakBadge =
      await appRole`SELECT id FROM work_badge_award WHERE company_id = ${companyA}::uuid`.catch(
        () => [],
      );
    const leakSnap =
      await appRole`SELECT id FROM work_health_snapshot WHERE company_id = ${companyB}::uuid`.catch(
        () => [],
      );
    const leakPref =
      await appRole`SELECT id FROM work_score_pref WHERE company_id = ${companyA}::uuid`.catch(
        () => [],
      );
    expect(leakXp).toHaveLength(0);
    expect(leakBadge).toHaveLength(0);
    expect(leakSnap).toHaveLength(0);
    expect(leakPref).toHaveLength(0);
  });
});
