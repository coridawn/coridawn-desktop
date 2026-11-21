import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import type { Period, ReportScope } from "@indisoftpro/contracts";
import {
  createSql,
  seedCompanyMasters,
  validateDbTarget,
  withTenantTx,
} from "@indisoftpro/db";
import {
  archiveNotification,
  emitNotificationEvent,
  getNotificationCounts,
  getNotificationPreferences,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  resolveInlineNotificationApproval,
  updateNotificationPreference,
} from "../index";
import {
  DEFAULT_PO_RELEASE_SLABS,
  savePoReleaseStrategy,
  submitPoForApproval,
} from "../../procurement/release-strategy";

const dbUrl = process.env.DATABASE_URL;
const ownerSql = createSql(dbUrl);
const appRoleSql = createSql(buildAppRoleUrl());
const stamp = Date.now();
const period: Period = { key: "custom", from: "2026-04-01", to: "2026-04-30" };

function buildAppRoleUrl(): string {
  validateDbTarget(dbUrl);
  const { hostname, port, pathname } = new URL(dbUrl!);
  return `postgres://app:app@${hostname}:${port}${pathname}`;
}

const ownerUserId = `notif-owner-${stamp}`;
const accountantUserId = `notif-acc-${stamp}`;
const staffUserId = `notif-staff-${stamp}`;
const otherCompanyUserId = `notif-other-${stamp}`;

let companyAId: string;
let companyBId: string;
let poId: string;

function scopeFor(companyId: string, userId: string): ReportScope {
  return { companyId, userId, period };
}

describe("Notification Pipeline, Preferences & Inline PO Approvals", () => {
  beforeAll(async () => {
    const [coA] = (await ownerSql`
      INSERT INTO company (legal_name, owner_user_id, books_begin_date, created_at, updated_at)
      VALUES (${`Notif Co A ${stamp}`}, ${ownerUserId}, '2026-04-01', NOW(), NOW())
      RETURNING id::text AS id
    `) as Array<{ id: string }>;
    companyAId = coA!.id;

    const [coB] = (await ownerSql`
      INSERT INTO company (legal_name, owner_user_id, books_begin_date, created_at, updated_at)
      VALUES (${`Notif Co B ${stamp}`}, ${otherCompanyUserId}, '2026-04-01', NOW(), NOW())
      RETURNING id::text AS id
    `) as Array<{ id: string }>;
    companyBId = coB!.id;

    await withTenantTx(ownerSql, companyAId, ownerUserId, (tx) =>
      seedCompanyMasters({ tx, companyId: companyAId }),
    );
    await withTenantTx(ownerSql, companyBId, otherCompanyUserId, (tx) =>
      seedCompanyMasters({ tx, companyId: companyBId }),
    );

    // Seed memberships in Company A
    await withTenantTx(ownerSql, companyAId, ownerUserId, async (tx) => {
      await tx.execute(sql`
        INSERT INTO membership (company_id, user_id, role, is_active)
        VALUES
          (${companyAId}::uuid, ${ownerUserId}, 'owner', true),
          (${companyAId}::uuid, ${accountantUserId}, 'accountant', true),
          (${companyAId}::uuid, ${staffUserId}, 'staff', true)
      `);
    });

    await savePoReleaseStrategy(scopeFor(companyAId, ownerUserId), {
      name: "Standard SME Strategy",
      isActive: true,
      allowSelfApproval: false,
      slabs: DEFAULT_PO_RELEASE_SLABS,
    });

    // Seed supplier + PO created by staffUserId needing Step 1 (accountant) approval
    const [supplier] = (await withTenantTx(
      ownerSql,
      companyAId,
      staffUserId,
      async (tx) =>
        tx.execute<{ id: string; name: string }>(sql`
          SELECT a.id::text AS id, a.name
          FROM account a
          WHERE a.company_id = ${companyAId}::uuid
          ORDER BY a.created_at ASC
          LIMIT 1
        `),
    )) as Array<{ id: string; name: string }>;

    const [poRow] = (await withTenantTx(
      ownerSql,
      companyAId,
      staffUserId,
      async (tx) =>
        tx.execute<{ id: string }>(sql`
          INSERT INTO purchase_order (
            company_id, supplier_account_id, supplier_name, po_number, po_date, status,
            subtotal, tax_total, total_amount, created_by
          )
          VALUES (
            ${companyAId}::uuid,
            ${supplier!.id}::uuid,
            ${supplier!.name},
            ${`PO-${stamp}`},
            DATE '2026-04-12',
            'draft',
            10000.00,
            1800.00,
            11800.00,
            ${staffUserId}
          )
          RETURNING id::text AS id
        `),
    )) as Array<{ id: string }>;
    poId = poRow!.id;
  });

  afterAll(async () => {
    await ownerSql`DELETE FROM company WHERE id IN (${companyAId}::uuid, ${companyBId}::uuid)`;
  });

  it("emits idempotent events, respects user preferences, and isolates tenants under app RLS role", async () => {
    const staffScope = scopeFor(companyAId, staffUserId);
    const accScope = scopeFor(companyAId, accountantUserId);
    const otherScope = scopeFor(companyBId, otherCompanyUserId);

    // Accountant disables billing in-app notifications
    await updateNotificationPreference(accScope, {
      category: "billing",
      inAppEnabled: false,
      emailMode: "daily_digest",
    });

    const prefs = await getNotificationPreferences(accScope);
    const billingPref = prefs.find((p) => p.category === "billing");
    expect(billingPref?.inAppEnabled).toBe(false);
    expect(billingPref?.emailMode).toBe("daily_digest");

    // Emit duplicate-keyed billing notification twice -> only 1 event created
    const firstEmit = await emitNotificationEvent(staffScope, {
      eventType: "billing_grace",
      category: "billing",
      severity: "warning",
      title: "Billing renewal due",
      body: "Renew within 7 days.",
      dedupeKey: `billing-test-${stamp}`,
      targetMinRole: "accountant",
    });
    const secondEmit = await emitNotificationEvent(staffScope, {
      eventType: "billing_grace",
      category: "billing",
      severity: "warning",
      title: "Billing renewal due",
      body: "Renew within 7 days.",
      dedupeKey: `billing-test-${stamp}`,
      targetMinRole: "accountant",
    });

    expect(firstEmit.eventId).not.toBeNull();
    expect(secondEmit.eventId).toBeNull();
    expect(secondEmit.createdCount).toBe(0);

    // Owner (inAppEnabled=true) received it; Accountant (inAppEnabled=false) skipped it
    const ownerFeed = await listNotifications(
      scopeFor(companyAId, ownerUserId),
    );
    expect(ownerFeed.some((n) => n.title === "Billing renewal due")).toBe(true);
    const accFeedBeforePo = await listNotifications(accScope);
    expect(accFeedBeforePo.some((n) => n.title === "Billing renewal due")).toBe(
      false,
    );

    // RLS check as non-superuser `app` role for Company B trying to read Company A rows
    const companyARowsVisibleFromB = await withTenantTx(
      appRoleSql,
      otherScope.companyId,
      otherScope.userId,
      async (tx) =>
        tx.execute<{ n: string }>(sql`
          SELECT COUNT(*)::text AS n
          FROM notification_event
          WHERE company_id = ${companyAId}::uuid
        `),
    );
    expect(Number(companyARowsVisibleFromB[0]?.n ?? 0)).toBe(0);
  });

  it("produces actionable PO approval notifications and resolves them inline cleanly", async () => {
    const staffScope = scopeFor(companyAId, staffUserId);
    const accScope = scopeFor(companyAId, accountantUserId);
    const ownerScope = scopeFor(companyAId, ownerUserId);

    const submitted = await submitPoForApproval(staffScope, poId);
    expect(submitted.status).toBe("pending_approval");
    expect(submitted.currentApprovalStep).toBe(1);

    // Staff (creator) should NOT see an actionable approval request
    const staffApprovals = await listNotifications(staffScope, {
      filter: "approvals",
    });
    expect(staffApprovals).toHaveLength(0);

    // Accountant (Step 1 role) MUST see the actionable approval item
    const accApprovals = await listNotifications(accScope, {
      filter: "approvals",
    });
    expect(accApprovals).toHaveLength(1);
    const approvalNotice = accApprovals[0]!;
    expect(approvalNotice.actionType).toBe("po_approval");
    expect(approvalNotice.entityId).toBe(poId);
    expect(approvalNotice.actionResolvedAt).toBeNull();

    const accCounts = await getNotificationCounts(accScope);
    expect(accCounts.pendingApprovals).toBe(1);

    const ownerApprovalsBefore = await listNotifications(ownerScope, {
      filter: "approvals",
    });
    expect(ownerApprovalsBefore).toHaveLength(1);
    const ownerApprovalNotice = ownerApprovalsBefore[0]!;

    // Resolve inline as Accountant -> approves Step 1 -> moves PO to approved (₹11,800 has 1 step)
    const resolved = await resolveInlineNotificationApproval(accScope, {
      notificationId: approvalNotice.id,
      action: "approve",
      comment: "Approved from inbox",
    });
    expect(resolved.resolution).toBe("approved");
    expect(resolved.approvalState.status).toBe("approved");

    // Owner cannot resolve Owner's now-sibling-resolved notification, nor Accountant's private row
    await expect(
      resolveInlineNotificationApproval(ownerScope, {
        notificationId: ownerApprovalNotice.id,
        action: "approve",
      }),
    ).rejects.toThrow(/already been resolved/i);

    await expect(
      resolveInlineNotificationApproval(accScope, {
        notificationId: approvalNotice.id,
        action: "approve",
      }),
    ).rejects.toThrow(/already been resolved/i);

    // Pending approval count for Owner is also cleared because sibling notifications were resolved
    const ownerCounts = await getNotificationCounts(ownerScope);
    expect(ownerCounts.pendingApprovals).toBe(0);

    // Creator received PO Approved confirmation notice
    const staffFeed = await listNotifications(staffScope);
    const approvedNotice = staffFeed.find((n) => n.kind === "po_approved");
    expect(approvedNotice).toBeDefined();

    // Mark read & archive workflow
    await markNotificationRead(staffScope, approvedNotice!.id);
    await archiveNotification(staffScope, approvedNotice!.id);
    const archivedFeed = await listNotifications(staffScope, {
      filter: "archived",
    });
    expect(archivedFeed.some((n) => n.id === approvedNotice!.id)).toBe(true);

    await markAllNotificationsRead(ownerScope);
    const finalOwnerCounts = await getNotificationCounts(ownerScope);
    expect(finalOwnerCounts.unread).toBe(0);
  });
});
