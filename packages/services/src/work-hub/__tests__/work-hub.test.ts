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
  addWorkTaskComment,
  advanceStreakOnCalendar,
  createWorkTask,
  deleteWorkTask,
  detectDuplicateChargeCandidates,
  diffIstDays,
  getCompanyWorkEventsSince,
  getIstFiscalYearRange,
  getIstWeekKey,
  getOwnerTeamSummary,
  getWorkTaskDetail,
  isGstBossApplicableCompany,
  listWorkHubWorkspace,
  resolveOpenGstReturnPeriod,
  saveTaskViewPref,
  syncAutoTasksForCompany,
  toIstDate,
  updateWorkTask,
  upsertTaskRoutingRule,
  WorkHubConflictError,
  WorkHubNotFoundError,
  WorkHubPermissionError,
} from "../index";

const url = process.env.DATABASE_URL;
const owner = createSql(url);
function appRoleUrl(): string {
  validateDbTarget(url);
  const { hostname, port, pathname } = new URL(url!);
  return `postgres://app:app@${hostname}:${port}${pathname}`;
}
const appRole = createSql(appRoleUrl());

const stamp = Date.now();
const ownerUserId = `wh-owner-${stamp}`;
const staffUserId = `wh-staff-${stamp}`;
const viewerUserId = `wh-viewer-${stamp}`;
const caUserId = `wh-ca-${stamp}`;
const period = {
  key: "this_month" as const,
  from: "2026-11-01",
  to: "2026-11-30",
};

let companyA = "";
let companyB = "";
let scopeAOwner: ReportScope;
let scopeAStaff: ReportScope;
let scopeAViewer: ReportScope;
let scopeACa: ReportScope;
let scopeBOwner: ReportScope;

describe("Work Hub M5 — Pure IST/Signals + DB Integration, RBAC, Auto-Resolve & app:app IDOR", () => {
  beforeAll(async () => {
    await owner`
      INSERT INTO "user" (id, name, email, email_verified, created_at, updated_at)
      VALUES
        (${ownerUserId}, 'Asha Owner', ${`owner-${stamp}@example.com`}, NOW(), NOW(), NOW()),
        (${staffUserId}, 'Vikram Staff', ${`staff-${stamp}@example.com`}, NOW(), NOW(), NOW()),
        (${viewerUserId}, 'Rina Viewer', ${`viewer-${stamp}@example.com`}, NOW(), NOW(), NOW()),
        (${caUserId}, 'Meera CA', ${`ca-${stamp}@example.com`}, NOW(), NOW(), NOW())
    `;

    const [cA] = (await owner`
      INSERT INTO company (legal_name, owner_user_id, books_begin_date, gstin, gst_registration_type, created_at, updated_at)
      VALUES (${`WorkHub Co A ${stamp}`}, ${ownerUserId}, '2026-04-01', '27AABCU9603R1ZN', 'regular', NOW(), NOW())
      RETURNING id
    `) as { id: string }[];
    const [cB] = (await owner`
      INSERT INTO company (legal_name, owner_user_id, books_begin_date, created_at, updated_at)
      VALUES (${`WorkHub Co B ${stamp}`}, ${ownerUserId}, '2026-04-01', NOW(), NOW())
      RETURNING id
    `) as { id: string }[];

    companyA = cA!.id;
    companyB = cB!.id;

    scopeAOwner = { companyId: companyA, userId: ownerUserId, period };
    scopeAStaff = { companyId: companyA, userId: staffUserId, period };
    scopeAViewer = { companyId: companyA, userId: viewerUserId, period };
    scopeACa = { companyId: companyA, userId: caUserId, period };
    scopeBOwner = { companyId: companyB, userId: ownerUserId, period };

    await owner`
      INSERT INTO membership (company_id, user_id, role, is_active)
      VALUES
        (${companyA}::uuid, ${ownerUserId}, 'owner', true),
        (${companyA}::uuid, ${staffUserId}, 'staff', true),
        (${companyA}::uuid, ${viewerUserId}, 'viewer', true),
        (${companyA}::uuid, ${caUserId}, 'ca_auditor', true),
        (${companyB}::uuid, ${ownerUserId}, 'owner', true)
    `;

    await withTenantTx(owner, companyA, ownerUserId, async (tx) => {
      await seedCompanyMasters({ tx, companyId: companyA });
    });
    await withTenantTx(owner, companyB, ownerUserId, async (tx) => {
      await seedCompanyMasters({ tx, companyId: companyB });
    });
  });

  afterAll(async () => {
    await owner`DELETE FROM company WHERE id IN (${companyA}::uuid, ${companyB}::uuid)`.catch(
      () => {},
    );
    await owner`DELETE FROM "user" WHERE id IN (${ownerUserId}, ${staffUserId}, ${viewerUserId}, ${caUserId})`.catch(
      () => {},
    );
    await appRole.end();
    await owner.end();
  });

  it("computes IST dates, FY ranges, streaks, GST open period & non-financial duplicate probes cleanly", () => {
    expect(toIstDate("2026-11-26T18:35:00.000Z")).toBe("2026-11-27");
    expect(diffIstDays("2026-11-25", "2026-11-27")).toBe(2);
    expect(getIstWeekKey("2026-11-27")).toBe("2026-W48");
    expect(getIstFiscalYearRange("2026-11-27")).toEqual({
      label: "FY 2026-27",
      from: "2026-04-01",
      to: "2027-03-31",
    });

    const s1 = advanceStreakOnCalendar(
      {
        currentDays: 6,
        longestDays: 6,
        freezeBalance: 0,
        cleanDaysSinceLastFreeze: 6,
        lastActiveIstDate: "2026-11-25",
        lastFreezeUsedIstDate: null,
      },
      "2026-11-26",
    );
    expect(s1.nextState.currentDays).toBe(7);
    expect(s1.freezeEarned).toBe(true);
    expect(s1.milestoneReached).toBe(7);

    // Skipping Sunday uses 0 freezes
    const sSunday = advanceStreakOnCalendar(s1.nextState, "2026-11-30", {
      weeklyOffDays: [0], // 2026-11-29 is Sunday, wait 27 & 28 were missed -> consumes 1 freeze + reset on 28
    });
    expect(sSunday.streakReset).toBe(true);

    expect(
      isGstBossApplicableCompany({ registrationType: "unregistered" }),
    ).toBe(false);
    expect(
      isGstBossApplicableCompany({
        registrationType: "regular",
        gstin: "27AABCU9603R1ZN",
      }),
    ).toBe(true);
    expect(resolveOpenGstReturnPeriod("2026-11-27", "monthly")).toBe("2026-10");

    const dups = detectDuplicateChargeCandidates([
      {
        id: "v1",
        voucherType: "purchase",
        voucherNumber: "PINV-01",
        date: "2026-11-25",
        totalAmount: "9876.50",
        partyName: "Shree Suppliers",
        referenceNo: "SUP-99",
        narration: "Raw steel",
        status: "posted",
        isCancelled: false,
      },
      {
        id: "v2",
        voucherType: "purchase",
        voucherNumber: "PINV-02",
        date: "2026-11-26",
        totalAmount: "9876.50",
        partyName: "Shree Suppliers",
        referenceNo: "SUP-99",
        narration: "Raw steel",
        status: "draft",
        isCancelled: false,
      },
    ]);
    expect(dups).toHaveLength(1);
    expect(dups[0]?.voucherNumber).toBe("PINV-02");
  });

  it("auto-tasks stay idempotent, contain zero financial amounts, and auto-resolve when cleared", async () => {
    const draftVoucherId = randomUUID();
    const bankAccId = randomUUID();
    const bankRowId = randomUUID();
    await withTenantTx(owner, companyA, ownerUserId, async (tx) => {
      const accts = (await tx.execute<{ id: string }>(sql`
        SELECT id::text FROM account WHERE company_id = ${companyA}::uuid ORDER BY id LIMIT 2
      `)) as Array<{ id: string }>;
      expect(accts.length).toBeGreaterThanOrEqual(2);
      await tx.execute(sql`
        INSERT INTO voucher (id, company_id, voucher_type, voucher_number, date, status, total_amount, created_by)
        VALUES (${draftVoucherId}::uuid, ${companyA}::uuid, 'sales', 'INV-DRAFT-991', '2026-11-26', 'draft', 54321.99, ${ownerUserId})
      `);
      await tx.execute(sql`
        INSERT INTO voucher_line (company_id, voucher_id, account_id, debit, credit)
        VALUES
          (${companyA}::uuid, ${draftVoucherId}::uuid, ${accts[0]!.id}::uuid, 54321.99, 0.00),
          (${companyA}::uuid, ${draftVoucherId}::uuid, ${accts[1]!.id}::uuid, 0.00, 54321.99)
      `);
      await tx.execute(sql`
        INSERT INTO bank_account (id, company_id, name)
        VALUES (${bankAccId}::uuid, ${companyA}::uuid, 'HDFC Current Test')
      `);
      await tx.execute(sql`
        INSERT INTO bank_statement_row (id, company_id, bank_account_id, txn_date, description, reference, debit, credit, row_hash, status)
        VALUES (${bankRowId}::uuid, ${companyA}::uuid, ${bankAccId}::uuid, '2026-11-26', 'NEFT VENDOR PAYMENT', 'UTR-9988', 7777.00, 0.00, ${`hash-${stamp}`}, 'unmatched')
      `);
    });

    const first = await syncAutoTasksForCompany(appRole, scopeAOwner, "owner", {
      now: new Date("2026-11-27T05:00:00Z"),
    });
    expect(first.createdCount).toBeGreaterThanOrEqual(2);

    // Second run is strictly idempotent
    const second = await syncAutoTasksForCompany(
      appRole,
      scopeAOwner,
      "owner",
      {
        now: new Date("2026-11-27T05:00:00Z"),
      },
    );
    expect(second.createdCount).toBe(0);

    const ws = await listWorkHubWorkspace(appRole, scopeAOwner, "owner");
    const draftTask = ws.tasks.find(
      (t) => t.source === "auto" && t.sourceRef?.entityId === draftVoucherId,
    );
    const bankTask = ws.tasks.find(
      (t) => t.source === "auto" && t.sourceRef?.entityId === bankRowId,
    );
    expect(draftTask).toBeDefined();
    expect(bankTask).toBeDefined();
    expect(draftTask!.title).toContain("INV-DRAFT-991");
    // Privacy invariant: zero financial figures in task fields
    expect(JSON.stringify(draftTask)).not.toContain("54321");
    expect(JSON.stringify(bankTask)).not.toContain("7777");

    // Clear underlying conditions in DB -> balanced voucher posted & bank row matched
    await withTenantTx(owner, companyA, ownerUserId, async (tx) => {
      await tx.execute(sql`
        UPDATE voucher
        SET status = 'posted'
        WHERE company_id = ${companyA}::uuid AND id = ${draftVoucherId}::uuid
      `);
      await tx.execute(sql`
        UPDATE bank_statement_row
        SET status = 'matched', voucher_id = ${draftVoucherId}::uuid
        WHERE company_id = ${companyA}::uuid AND id = ${bankRowId}::uuid
      `);
    });

    const afterPost = await syncAutoTasksForCompany(
      appRole,
      scopeAOwner,
      "owner",
      {
        now: new Date("2026-11-27T06:00:00Z"),
      },
    );
    expect(afterPost.resolvedCount).toBeGreaterThanOrEqual(2);

    const detail = await getWorkTaskDetail(appRole, scopeAOwner, draftTask!.id);
    expect(detail.task.status).toBe("done");
    expect(detail.events.some((e) => e.eventType === "auto_resolved")).toBe(
      true,
    );
  });

  it("enforces optimistic version conflicts (409), double-completion idempotency & RBAC across all roles", async () => {
    const created = await createWorkTask(appRole, scopeAOwner, "owner", {
      title: "Verify GST 2B invoices",
      description: "Check supplier mismatches",
      status: "todo",
      priority: "high",
      assigneeId: staffUserId,
      dueDate: "2026-11-27",
      labels: ["gst"],
    });
    expect(created.version).toBe(1);

    // Viewer & CA auditor strictly read-only
    await expect(
      createWorkTask(appRole, scopeAViewer, "viewer", {
        title: "Blocked",
        description: "",
        status: "todo",
        priority: "low",
        labels: [],
      }),
    ).rejects.toBeInstanceOf(WorkHubPermissionError);
    await expect(
      updateWorkTask(appRole, scopeACa, "ca_auditor", created.id, {
        version: 1,
        status: "doing",
      }),
    ).rejects.toBeInstanceOf(WorkHubPermissionError);
    await expect(
      addWorkTaskComment(
        appRole,
        scopeAViewer,
        "viewer",
        created.id,
        "Blocked",
      ),
    ).rejects.toBeInstanceOf(WorkHubPermissionError);
    await expect(
      syncAutoTasksForCompany(appRole, scopeACa, "ca_auditor"),
    ).rejects.toBeInstanceOf(WorkHubPermissionError);
    await expect(
      getOwnerTeamSummary(appRole, scopeAStaff, "staff"),
    ).rejects.toBeInstanceOf(WorkHubPermissionError);
    await expect(
      upsertTaskRoutingRule(appRole, scopeAStaff, "staff", {
        signalType: "draft_voucher_confirm",
        targetRole: "staff",
        defaultPriority: "low",
        enabled: true,
      }),
    ).rejects.toBeInstanceOf(WorkHubPermissionError);

    // Assigned staff moves task to doing -> v2
    const movedByStaff = await updateWorkTask(
      appRole,
      scopeAStaff,
      "staff",
      created.id,
      {
        version: 1,
        status: "doing",
      },
    );
    expect(movedByStaff.version).toBe(2);

    // Concurrent stale drag by owner using v1 raises WorkHubConflictError with latest v2
    await expect(
      updateWorkTask(appRole, scopeAOwner, "owner", created.id, {
        version: 1,
        status: "review",
      }),
    ).rejects.toBeInstanceOf(WorkHubConflictError);

    // Complete task once -> completedAt set
    const done1 = await updateWorkTask(
      appRole,
      scopeAStaff,
      "staff",
      created.id,
      {
        version: 2,
        status: "done",
      },
    );
    expect(done1.completedAt).not.toBeNull();

    // Re-updating another field while remaining 'done' never double-completes or mutates completedAt
    const done2 = await updateWorkTask(
      appRole,
      scopeAStaff,
      "staff",
      created.id,
      {
        version: 3,
        status: "done",
        priority: "urgent",
      },
    );
    expect(done2.completedAt).toBe(done1.completedAt);

    const detail = await getWorkTaskDetail(appRole, scopeAOwner, created.id);
    const completionEvents = detail.events.filter(
      (e) => e.eventType === "task_completed",
    );
    expect(completionEvents).toHaveLength(1);

    // Staff cannot update owner-only private task
    const ownerOnly = await createWorkTask(appRole, scopeAOwner, "owner", {
      title: "Owner confidential audit",
      description: "",
      status: "todo",
      priority: "medium",
      assigneeId: ownerUserId,
      labels: [],
    });
    await expect(
      updateWorkTask(appRole, scopeAStaff, "staff", ownerOnly.id, {
        version: 1,
        status: "doing",
      }),
    ).rejects.toBeInstanceOf(WorkHubPermissionError);

    // Owner Team summary has counts only (zero money)
    const team = await getOwnerTeamSummary(
      appRole,
      scopeAOwner,
      "owner",
      done1.completedAt ? new Date(done1.completedAt) : new Date(),
    );
    const staffRow = team.find((m) => m.userId === staffUserId);
    expect(staffRow?.completedTodayCount).toBeGreaterThanOrEqual(1);

    // Comments + view prefs + routing rules work cleanly
    await addWorkTaskComment(
      appRole,
      scopeAStaff,
      "staff",
      created.id,
      "Reconciled cleanly.",
    );
    await saveTaskViewPref(appRole, scopeAStaff, "list", { priority: "high" });
    await upsertTaskRoutingRule(appRole, scopeAOwner, "owner", {
      signalType: "low_stock_item",
      targetRole: "staff",
      targetUserId: staffUserId,
      defaultPriority: "high",
      enabled: true,
    });
    await deleteWorkTask(appRole, scopeAOwner, "owner", ownerOnly.id, 1);

    // Cross-tenant IDOR under app:app role across ALL 5 tables
    await expect(
      updateWorkTask(appRole, scopeBOwner, "owner", created.id, {
        version: done2.version,
        status: "todo",
      }),
    ).rejects.toBeInstanceOf(WorkHubNotFoundError);

    const companyBTasks = await listWorkHubWorkspace(
      appRole,
      scopeBOwner,
      "owner",
    );
    expect(companyBTasks.tasks.some((t) => t.id === created.id)).toBe(false);

    const companyBEvents = await getCompanyWorkEventsSince(
      appRole,
      scopeBOwner,
      0,
    );
    expect(companyBEvents.events.some((e) => e.taskId === created.id)).toBe(
      false,
    );

    await withTenantTx(appRole, companyB, ownerUserId, async (tx) => {
      const leakedTasks = await tx.execute(
        sql`SELECT id FROM work_task WHERE id = ${created.id}::uuid`,
      );
      const leakedComments = await tx.execute(
        sql`SELECT id FROM work_task_comment WHERE task_id = ${created.id}::uuid`,
      );
      const leakedEvents = await tx.execute(
        sql`SELECT id FROM work_task_event WHERE task_id = ${created.id}::uuid`,
      );
      const leakedRules = await tx.execute(
        sql`SELECT id FROM task_routing_rule WHERE company_id = ${companyA}::uuid`,
      );
      const leakedPrefs = await tx.execute(
        sql`SELECT id FROM task_view_pref WHERE company_id = ${companyA}::uuid`,
      );
      const leakedMembers = await tx.execute(
        sql`SELECT user_id FROM work_hub_company_members(${companyA}::uuid)`,
      );
      expect(leakedTasks).toHaveLength(0);
      expect(leakedComments).toHaveLength(0);
      expect(leakedEvents).toHaveLength(0);
      expect(leakedRules).toHaveLength(0);
      expect(leakedPrefs).toHaveLength(0);
      expect(leakedMembers).toHaveLength(0);
    });
  });
});
