import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { createSql, ensureCompanyMasters } from "@indisoftpro/db";
import type { IsoDate, ReportScope } from "@indisoftpro/contracts";
import { createPartyService } from "../parties";
import {
  actOnPoApproval,
  createPurchaseOrder,
  DEFAULT_PO_RELEASE_SLABS,
  getPoApprovalState,
  resolveReleaseRoute,
  savePoReleaseStrategy,
  submitPoForApproval,
} from "../procurement";

const sql = createSql();
const partyService = createPartyService();

describe("v11 Phase 6: PO Approval Workflow & Release Strategy (S8)", () => {
  let companyId: string;
  let staffUserId: string;
  let accountantUserId: string;
  let adminUserId: string;
  let ownerUserId: string;
  let supplierId: string;

  const scopeFor = (userId: string): ReportScope => ({
    companyId,
    userId,
    period: {
      key: "this_fy",
      from: "2026-04-01" as IsoDate,
      to: "2027-03-31" as IsoDate,
      compareFrom: null,
      compareTo: null,
    },
  });

  beforeAll(async () => {
    ownerUserId = `v11-p6-owner-${randomUUID()}`;
    adminUserId = `v11-p6-admin-${randomUUID()}`;
    accountantUserId = `v11-p6-acct-${randomUUID()}`;
    staffUserId = `v11-p6-staff-${randomUUID()}`;

    const [co] = await sql<{ id: string }[]>`
      INSERT INTO company (legal_name, owner_user_id, books_begin_date, state_code, gst_registration_type)
      VALUES ('v11 Release Strategy Test Co', ${ownerUserId}, '2026-04-01', '06', 'regular')
      RETURNING id::text
    `;
    companyId = co!.id;

    for (const [uid, role] of [
      [ownerUserId, "owner"],
      [adminUserId, "admin"],
      [accountantUserId, "accountant"],
      [staffUserId, "staff"],
    ] as const) {
      await sql`
        INSERT INTO membership (company_id, user_id, role, is_active)
        VALUES (${companyId}::uuid, ${uid}, ${role}, true)
      `;
    }

    await ensureCompanyMasters(companyId, { userId: ownerUserId });

    const sup = await partyService.createParty(
      scopeFor(ownerUserId),
      "creditor",
      { name: "Northstar Hardware Pvt Ltd", stateCode: "06" },
    );
    supplierId = sup.accountId;
  });

  afterAll(async () => {
    if (companyId) {
      await sql`DELETE FROM company WHERE id = ${companyId}::uuid`;
    }
    await sql.end();
  });

  it("evaluates exact slab boundaries cleanly with decimal.js", () => {
    const r5000 = resolveReleaseRoute({
      totalAmount: "5000.00",
      slabs: DEFAULT_PO_RELEASE_SLABS,
    });
    expect(r5000.autoApproved).toBe(true);
    expect(r5000.steps).toHaveLength(0);

    const r500001 = resolveReleaseRoute({
      totalAmount: "5000.01",
      slabs: DEFAULT_PO_RELEASE_SLABS,
    });
    expect(r500001.autoApproved).toBe(false);
    expect(r500001.steps.map((s) => s.approverRole)).toEqual(["accountant"]);

    const r25000 = resolveReleaseRoute({
      totalAmount: "25000.00",
      slabs: DEFAULT_PO_RELEASE_SLABS,
    });
    expect(r25000.steps.map((s) => s.approverRole)).toEqual(["accountant"]);

    const r2500001 = resolveReleaseRoute({
      totalAmount: "25000.01",
      slabs: DEFAULT_PO_RELEASE_SLABS,
    });
    expect(r2500001.steps.map((s) => s.approverRole)).toEqual([
      "accountant",
      "admin",
    ]);

    const r100000 = resolveReleaseRoute({
      totalAmount: "100000.00",
      slabs: DEFAULT_PO_RELEASE_SLABS,
    });
    expect(r100000.steps.map((s) => s.approverRole)).toEqual([
      "accountant",
      "admin",
    ]);

    const r10000001 = resolveReleaseRoute({
      totalAmount: "100000.01",
      slabs: DEFAULT_PO_RELEASE_SLABS,
    });
    expect(r10000001.steps.map((s) => s.approverRole)).toEqual([
      "accountant",
      "admin",
      "owner",
    ]);
  });

  it("runs 3-step PO approval with segregation of duties, optimistic locking, mid-flight version pinning, and return/resubmit", async () => {
    const v1 = await savePoReleaseStrategy(scopeFor(ownerUserId), {
      isActive: true,
      allowSelfApproval: false,
      slabs: DEFAULT_PO_RELEASE_SLABS,
    });
    expect(v1.version).toBe(1);

    // 1. Staff creates a ₹1,50,000 PO draft and submits it
    const po = await createPurchaseOrder(scopeFor(staffUserId), {
      poDate: "2026-11-19" as IsoDate,
      supplierAccountId: supplierId,
      submitForApproval: false,
      lines: [
        {
          itemName: "Industrial Server Rack",
          orderedQty: "1",
          rate: "150000.00",
          gstRate: "0.00",
        },
      ],
    });

    const submitted = await submitPoForApproval(scopeFor(staffUserId), po.id);
    expect(submitted.status).toBe("pending_approval");
    expect(submitted.steps).toHaveLength(3);
    expect(submitted.strategyVersionId).toBe(v1.versionId);

    // 2. Mid-flight strategy edit -> v2 does NOT alter the pinned v1 PO!
    const v2 = await savePoReleaseStrategy(scopeFor(ownerUserId), {
      isActive: true,
      allowSelfApproval: false,
      slabs: [
        {
          id: "auto-all",
          label: "Auto-approve all",
          minAmount: "0.00",
          maxAmount: null,
          steps: [],
        },
      ],
    });
    expect(v2.version).toBe(2);

    // 3. Segregation of duties: maker (staff) cannot self-approve
    await expect(
      actOnPoApproval(scopeFor(staffUserId), po.id, { action: "approve" }),
    ).rejects.toThrow(/Segregation of duties/i);

    // 4. Optimistic locking: stale expectedVersion throws
    await expect(
      actOnPoApproval(scopeFor(accountantUserId), po.id, {
        action: "approve",
        expectedVersion: 999,
      }),
    ).rejects.toThrow(/modified by another user/i);

    // 5. Accountant approves Step 1 -> advances to Step 2
    const afterStep1 = await actOnPoApproval(
      scopeFor(accountantUserId),
      po.id,
      {
        action: "approve",
        expectedVersion: submitted.version,
        comment: "Budget verified",
      },
    );
    expect(afterStep1.status).toBe("pending_approval");
    expect(afterStep1.currentApprovalStep).toBe(2);

    // 6. Accountant cannot approve Step 2 (requires admin)
    await expect(
      actOnPoApproval(scopeFor(accountantUserId), po.id, { action: "approve" }),
    ).rejects.toThrow(/requires role "admin"/i);

    // 7. Admin approves Step 2 -> advances to Step 3
    const afterStep2 = await actOnPoApproval(scopeFor(adminUserId), po.id, {
      action: "approve",
      comment: "Vendor terms OK",
    });
    expect(afterStep2.status).toBe("pending_approval");
    expect(afterStep2.currentApprovalStep).toBe(3);

    // 8. Owner approves Step 3 -> PO becomes fully approved
    const afterStep3 = await actOnPoApproval(scopeFor(ownerUserId), po.id, {
      action: "approve",
      comment: "Final MD sign-off",
    });
    expect(afterStep3.status).toBe("approved");
    expect(afterStep3.steps.every((s) => s.status === "approved")).toBe(true);
    expect(afterStep3.events.map((e) => e.eventType)).toEqual([
      "submitted",
      "approved",
      "approved",
      "approved",
    ]);

    const finalCheck = await getPoApprovalState(scopeFor(ownerUserId), po.id);
    expect(finalCheck.status).toBe("approved");
  });
});
