import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import fc from "fast-check";
import { eq, sql as drizzleSql } from "drizzle-orm";
import {
  createSql,
  schema,
  seedCompanyMasters,
  validateDbTarget,
  withTenantTx,
} from "@indisoftpro/db";
import {
  approveBridgeBatch,
  completeBridgeSyncJob,
  enqueueBridgeSyncJob,
  evaluateAndMaybeAutoApproveBatch,
  evaluateBridgeAutoApprovalPolicy,
  purgeExpiredBridgeArtifacts,
  reconcileDeletedTallyEntities,
  resolveBridgeConflict,
  updateBridgeSettings,
  uploadBridgeChunk,
} from "../bridge/index";

function appRoleUrl(): string {
  const url = process.env.DATABASE_URL;
  validateDbTarget(url);
  const resolved = new URL(
    url ??
      "postgres://indisoftpro:indisoftpro@localhost:54330/indisoftpro_test",
  );
  return `postgres://app:app@${resolved.hostname}:${resolved.port}${resolved.pathname}`;
}

const ownerSql = createSql();
const appSql = createSql(appRoleUrl());

let companyId = "";
let userId = "";

describe("Bridge v2 Phase B4 — Incremental Conflict, ISCANCELLED Reversal, Delete Sweep, Auto-Valid Cap & 14d Purge", () => {
  beforeAll(async () => {
    userId = `b4_user_${randomUUID().slice(0, 8)}`;
    const [co] = await ownerSql<{ id: string }[]>`
      INSERT INTO company (legal_name, owner_user_id, state_code, books_begin_date, created_at, updated_at)
      VALUES (${`Synthetic Alpha B4 ${randomUUID().slice(0, 6)}`}, ${userId}, '27', '2026-04-01', NOW(), NOW())
      RETURNING id
    `;
    companyId = co!.id;
    await ownerSql`
      INSERT INTO membership (company_id, user_id, role, is_active, created_at, updated_at)
      VALUES (${companyId}::uuid, ${userId}, 'owner', true, NOW(), NOW())
    `;
    await withTenantTx(ownerSql, companyId, userId, async (tx) => {
      await seedCompanyMasters({ tx, companyId });
      const fy = await tx
        .select({ id: schema.fiscalYear.id })
        .from(schema.fiscalYear)
        .where(eq(schema.fiscalYear.companyId, companyId))
        .limit(1);
      if (fy.length === 0) {
        await tx.insert(schema.fiscalYear).values({
          companyId,
          name: "FY 2026-27",
          startDate: "2026-04-01",
          endDate: "2027-03-31",
          isClosed: false,
        });
      }
    });
  });

  afterAll(async () => {
    if (companyId) {
      await ownerSql`DELETE FROM company WHERE id = ${companyId}::uuid`;
    }
  });

  it("property tests: enforces OQ-05 ₹10L cap, manual default, and OQ-06 opening diff block on auto-approve", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 2_000_000 }), (rupees) => {
        const val = rupees.toFixed(2);
        const cap = "1000000.00";

        // Manual mode always blocks auto-approval
        expect(
          evaluateBridgeAutoApprovalPolicy(
            {
              approvalMode: "manual",
              autoApproveValueCap: cap,
              entityRules: {},
            },
            {
              status: "ready_for_approval",
              quarantinedItems: 0,
              conflictItems: 0,
              totalVoucherValue: val,
              openingDifference: "0.00",
            },
            [{ entityType: "voucher", validationStatus: "valid" }],
            true,
          ).eligible,
        ).toBe(false);

        // auto_valid allows strictly <= 10,00,000.00 when opening diff is 0.00
        const autoRes = evaluateBridgeAutoApprovalPolicy(
          {
            approvalMode: "auto_valid",
            autoApproveValueCap: cap,
            entityRules: {},
          },
          {
            status: "ready_for_approval",
            quarantinedItems: 0,
            conflictItems: 0,
            totalVoucherValue: val,
            openingDifference: "0.00",
          },
          [{ entityType: "voucher", validationStatus: "valid" }],
          true,
        );
        expect(autoRes.eligible).toBe(rupees <= 1_000_000);

        // OQ-06: Non-zero opening diff ALWAYS blocks auto-approve
        expect(
          evaluateBridgeAutoApprovalPolicy(
            {
              approvalMode: "auto_valid",
              autoApproveValueCap: cap,
              entityRules: {},
            },
            {
              status: "ready_for_approval",
              quarantinedItems: 0,
              conflictItems: 0,
              totalVoucherValue: "100.00",
              openingDifference: "50.00",
            },
            [{ entityType: "voucher", validationStatus: "valid" }],
            true,
          ).reason,
        ).toBe("OPENING_BALANCE_DIFFERENCE");
      }),
      { numRuns: 50 },
    );
  });

  it("handles noop skip, both_modified conflict resolution, ISCANCELLED reversal, delete sweep, auto_valid approval, and 14d artifact purge", async () => {
    // 1. Initial sync creates one expense ledger and one sales voucher
    const job1 = await enqueueBridgeSyncJob({
      companyId,
      userId,
      role: "owner",
      kind: "initial",
      sql: appSql,
    });
    const xml1 = `<?xml version="1.0" encoding="utf-8"?>
<ENVELOPE><BODY><DATA><TALLYMESSAGE>
  <LEDGER NAME="Synthetic Office Rent">
    <NAME>Synthetic Office Rent</NAME>
    <GUID>guid-b4-rent</GUID>
    <ALTERID>10</ALTERID>
    <PARENT>Indirect Expenses</PARENT>
    <OPENINGBALANCE>0.00</OPENINGBALANCE>
  </LEDGER>
  <VOUCHER REMOTEID="rem-b4-v1" VCHTYPE="Sales" ACTION="Create">
    <GUID>guid-b4-v1</GUID>
    <ALTERID>11</ALTERID>
    <DATE>20260412</DATE>
    <VOUCHERTYPENAME>Sales</VOUCHERTYPENAME>
    <VOUCHERNUMBER>SLS-B4-001</VOUCHERNUMBER>
    <ALLLEDGERENTRIES.LIST><LEDGERNAME>Cash</LEDGERNAME><ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE><AMOUNT>-250.00</AMOUNT></ALLLEDGERENTRIES.LIST>
    <ALLLEDGERENTRIES.LIST><LEDGERNAME>Sales Account</LEDGERNAME><ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE><AMOUNT>250.00</AMOUNT></ALLLEDGERENTRIES.LIST>
  </VOUCHER>
</TALLYMESSAGE></DATA></BODY></ENVELOPE>`;

    const s1 = await completeBridgeSyncJob({
      companyId,
      userId,
      jobId: job1.jobId,
      xmlBlobs: [{ entity: "bundle", xml: xml1 }],
      cursorAfter: 11,
      sql: appSql,
    });
    expect(s1.status).toBe("ready_for_approval");
    await approveBridgeBatch({
      companyId,
      userId,
      role: "owner",
      batchId: s1.batchId,
      sql: appSql,
    });

    // 2. Simulate Coridawn edit on "Synthetic Office Rent" AND Tally edit (`ALTERID=20`) -> both_modified conflict
    await withTenantTx(appSql, companyId, userId, async (tx) => {
      await tx.execute(drizzleSql`
        UPDATE account
        SET updated_at = NOW() + INTERVAL '1 minute'
        WHERE company_id = ${companyId}::uuid AND tally_guid = 'guid-b4-rent'
      `);
    });

    const job2 = await enqueueBridgeSyncJob({
      companyId,
      userId,
      role: "owner",
      kind: "incremental",
      sql: appSql,
    });
    const xml2 = `<?xml version="1.0" encoding="utf-8"?>
<ENVELOPE><BODY><DATA><TALLYMESSAGE>
  <LEDGER NAME="Synthetic Office Rent">
    <NAME>Synthetic Office Rent</NAME>
    <GUID>guid-b4-rent</GUID>
    <ALTERID>20</ALTERID>
    <PARENT>Indirect Expenses</PARENT>
    <ALIAS>Updated Alias In Tally</ALIAS>
    <OPENINGBALANCE>0.00</OPENINGBALANCE>
  </LEDGER>
  <VOUCHER REMOTEID="rem-b4-v1" VCHTYPE="Sales" ACTION="Cancel">
    <GUID>guid-b4-v1</GUID>
    <ALTERID>21</ALTERID>
    <DATE>20260412</DATE>
    <ISCANCELLED>Yes</ISCANCELLED>
    <VOUCHERTYPENAME>Sales</VOUCHERTYPENAME>
    <VOUCHERNUMBER>SLS-B4-001</VOUCHERNUMBER>
    <ALLLEDGERENTRIES.LIST><LEDGERNAME>Cash</LEDGERNAME><ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE><AMOUNT>-250.00</AMOUNT></ALLLEDGERENTRIES.LIST>
    <ALLLEDGERENTRIES.LIST><LEDGERNAME>Sales Account</LEDGERNAME><ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE><AMOUNT>250.00</AMOUNT></ALLLEDGERENTRIES.LIST>
  </VOUCHER>
</TALLYMESSAGE></DATA></BODY></ENVELOPE>`;

    const s2 = await completeBridgeSyncJob({
      companyId,
      userId,
      jobId: job2.jobId,
      xmlBlobs: [{ entity: "bundle", xml: xml2 }],
      cursorAfter: 21,
      sql: appSql,
    });
    expect(s2.status).toBe("needs_fixes");
    expect(s2.conflictItems).toBe(1);

    const s2Items = await withTenantTx(appSql, companyId, userId, async (tx) =>
      tx
        .select()
        .from(schema.bridgeSyncItem)
        .where(eq(schema.bridgeSyncItem.batchId, s2.batchId)),
    );
    const conflictItem = s2Items.find((i) => i.tallyGuid === "guid-b4-rent")!;
    expect(conflictItem.reasonCode).toBe("UNRESOLVED_CONFLICT");

    const resolved = await resolveBridgeConflict({
      companyId,
      userId,
      role: "owner",
      itemId: conflictItem.id,
      resolution: "keep_coridawn",
      sql: appSql,
    });
    expect(resolved.validationStatus).toBe("noop");
    expect(resolved.batchStatus).toBe("ready_for_approval");

    // 3. Approve s2 -> ISCANCELLED voucher reverses SLS-B4-001 -> Cash returns to 0.00
    await approveBridgeBatch({
      companyId,
      userId,
      role: "owner",
      batchId: s2.batchId,
      sql: appSql,
    });

    await withTenantTx(appSql, companyId, userId, async (tx) => {
      const cashBal = (await tx.execute(drizzleSql`
        SELECT ab.net_balance::text AS bal
        FROM account_balance ab
        JOIN account a ON a.id = ab.account_id
        WHERE ab.company_id = ${companyId}::uuid AND lower(a.name) = 'cash'
      `)) as Array<{ bal: string }>;
      expect(cashBal[0]!.bal).toBe("0.00");
    });

    // 4. Enable auto_valid with ₹10L cap -> new small voucher auto-approves on complete!
    await updateBridgeSettings({
      companyId,
      userId,
      role: "owner",
      patch: { approvalMode: "auto_valid", autoApproveValueCap: "1000000.00" },
      sql: appSql,
    });
    const job3 = await enqueueBridgeSyncJob({
      companyId,
      userId,
      role: "owner",
      kind: "incremental",
      sql: appSql,
    });
    const xml3 = `<?xml version="1.0" encoding="utf-8"?>
<ENVELOPE><BODY><DATA><TALLYMESSAGE>
  <VOUCHER REMOTEID="rem-b4-v2" VCHTYPE="Sales" ACTION="Create">
    <GUID>guid-b4-v2</GUID>
    <ALTERID>30</ALTERID>
    <DATE>20260415</DATE>
    <VOUCHERTYPENAME>Sales</VOUCHERTYPENAME>
    <VOUCHERNUMBER>SLS-B4-002</VOUCHERNUMBER>
    <ALLLEDGERENTRIES.LIST><LEDGERNAME>Cash</LEDGERNAME><ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE><AMOUNT>-125.00</AMOUNT></ALLLEDGERENTRIES.LIST>
    <ALLLEDGERENTRIES.LIST><LEDGERNAME>Sales Account</LEDGERNAME><ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE><AMOUNT>125.00</AMOUNT></ALLLEDGERENTRIES.LIST>
  </VOUCHER>
</TALLYMESSAGE></DATA></BODY></ENVELOPE>`;
    const s3 = await completeBridgeSyncJob({
      companyId,
      userId,
      jobId: job3.jobId,
      xmlBlobs: [{ entity: "bundle", xml: xml3 }],
      cursorAfter: 30,
      sql: appSql,
    });
    const autoEval = await evaluateAndMaybeAutoApproveBatch({
      companyId,
      userId,
      batchId: s3.batchId,
      sql: appSql,
    });
    expect(autoEval.autoApproved).toBe(true);

    // 5. Delete sweep flags missing GUIDs without deleting posted vouchers
    const delRes = await reconcileDeletedTallyEntities({
      companyId,
      userId,
      entityType: "voucher",
      activeTallyGuids: ["guid-b4-v1"], // guid-b4-v2 missing
      sql: appSql,
    });
    expect(delRes.missingGuids).toContain("guid-b4-v2");
    expect(delRes.batchId).not.toBeNull();

    // 6. 14-day artifact purge removes abandoned uncommitted chunks older than 14 days
    const jobAbandoned = await enqueueBridgeSyncJob({
      companyId,
      userId,
      role: "owner",
      kind: "incremental",
      sql: appSql,
    });
    await uploadBridgeChunk({
      companyId,
      userId,
      jobId: jobAbandoned.jobId,
      entity: "voucher",
      chunkIndex: 0,
      rawXmlText: "<ENVELOPE/>",
      sql: appSql,
    });
    const futureCutoff = new Date(
      Date.now() + 15 * 24 * 3600 * 1000,
    ).toISOString();
    const purged = await purgeExpiredBridgeArtifacts(
      { companyId, userId },
      { asOfIsoTimestamp: futureCutoff, maxAgeDays: 14, sqlClient: appSql },
    );
    expect(purged.purgedCount).toBe(1);
  });
});
