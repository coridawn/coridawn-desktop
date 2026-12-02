import { generateKeyPairSync, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createSql,
  schema,
  seedCompanyMasters,
  validateDbTarget,
  withTenantTx,
} from "@indisoftpro/db";
import {
  approveBridgeBatch,
  claimBridgePairSession,
  claimNextBridgeSyncJob,
  completeBridgeSyncJob,
  createBridgePairSession,
  enqueueBridgeSyncJob,
  getBridgeStatusSnapshot,
  recordBridgeHeartbeat,
  rejectBridgeBatch,
} from "../bridge/index";
import type { AuthenticatedBridgeDevice } from "../bridge/index";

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

const CUSTOM_GROUPS_AND_ITEMS_BUNDLE = [
  {
    entity: "account_group",
    xml: `<ENVELOPE><BODY><DATA><COLLECTION>
      <GROUP NAME="Delhi NCR Dealers"><NAME>Delhi NCR Dealers</NAME><GUID>grp-base-2</GUID><PARENT>North Distributors</PARENT><ALTERID>11</ALTERID></GROUP>
      <GROUP NAME="North Distributors"><NAME>North Distributors</NAME><GUID>grp-base-1</GUID><PARENT>Sundry Debtors</PARENT><ALTERID>12</ALTERID></GROUP>
    </COLLECTION></DATA></BODY></ENVELOPE>`,
  },
  {
    entity: "account",
    xml: `<ENVELOPE><BODY><DATA><COLLECTION>
      <LEDGER NAME="Synthetic Dealer One"><NAME>Synthetic Dealer One</NAME><GUID>led-base-1</GUID><PARENT>Delhi NCR Dealers</PARENT><LEDSTATENAME>Delhi</LEDSTATENAME><ALTERID>13</ALTERID></LEDGER>
      <LEDGER NAME="Sales 18%"><NAME>Sales 18%</NAME><GUID>led-base-2</GUID><PARENT>Sales Accounts</PARENT><ALTERID>14</ALTERID></LEDGER>
      <LEDGER NAME="Output CGST"><NAME>Output CGST</NAME><GUID>led-base-3</GUID><PARENT>Duties &amp; Taxes</PARENT><ALTERID>15</ALTERID></LEDGER>
      <LEDGER NAME="Output SGST"><NAME>Output SGST</NAME><GUID>led-base-4</GUID><PARENT>Duties &amp; Taxes</PARENT><ALTERID>16</ALTERID></LEDGER>
      <LEDGER NAME="Round Off"><NAME>Round Off</NAME><GUID>led-base-5</GUID><PARENT>Indirect Expenses</PARENT><ALTERID>17</ALTERID></LEDGER>
    </COLLECTION></DATA></BODY></ENVELOPE>`,
  },
  {
    entity: "stock_item",
    xml: `<ENVELOPE><BODY><DATA><COLLECTION>
      <STOCKITEM NAME="Synthetic Bolt M10"><NAME>Synthetic Bolt M10</NAME><GUID>itm-base-1</GUID><HSNCODE>7318</HSNCODE><ALTERID>18</ALTERID></STOCKITEM>
    </COLLECTION></DATA></BODY></ENVELOPE>`,
  },
  {
    entity: "voucher",
    xml: `<ENVELOPE><BODY><DATA><COLLECTION>
      <VOUCHER VCHTYPE="Sales" OBJVIEW="Invoice Voucher View">
        <DATE>20260605</DATE>
        <GUID>vch-base-1</GUID>
        <ALTERID>19</ALTERID>
        <VOUCHERTYPENAME>Sales</VOUCHERTYPENAME>
        <VOUCHERNUMBER>SL/1001</VOUCHERNUMBER>
        <PLACEOFSUPPLY>Delhi</PLACEOFSUPPLY>
        <ISINVOICE>Yes</ISINVOICE>
        <ALLINVENTORYENTRIES.LIST>
          <STOCKITEMNAME>Synthetic Bolt M10</STOCKITEMNAME>
          <AMOUNT>1000.00</AMOUNT>
          <ACTUALQTY>10</ACTUALQTY>
          <BILLEDQTY>10</BILLEDQTY>
          <ACCOUNTINGALLOCATIONS.LIST>
            <LEDGERNAME>Sales 18%</LEDGERNAME>
            <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
            <AMOUNT>1000.00</AMOUNT>
          </ACCOUNTINGALLOCATIONS.LIST>
        </ALLINVENTORYENTRIES.LIST>
        <LEDGERENTRIES.LIST>
          <LEDGERNAME>Synthetic Dealer One</LEDGERNAME>
          <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
          <AMOUNT>-1179.60</AMOUNT>
        </LEDGERENTRIES.LIST>
        <LEDGERENTRIES.LIST>
          <LEDGERNAME>Output CGST</LEDGERNAME>
          <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
          <AMOUNT>90.00</AMOUNT>
        </LEDGERENTRIES.LIST>
        <LEDGERENTRIES.LIST>
          <LEDGERNAME>Output SGST</LEDGERNAME>
          <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
          <AMOUNT>90.00</AMOUNT>
        </LEDGERENTRIES.LIST>
        <LEDGERENTRIES.LIST>
          <LEDGERNAME>Round Off</LEDGERNAME>
          <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
          <AMOUNT>-0.40</AMOUNT>
        </LEDGERENTRIES.LIST>
        <ALLLEDGERENTRIES.LIST>
          <LEDGERNAME>Synthetic Dealer One</LEDGERNAME>
          <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
          <AMOUNT>-1179.60</AMOUNT>
        </ALLLEDGERENTRIES.LIST>
        <ALLLEDGERENTRIES.LIST>
          <LEDGERNAME>Sales 18%</LEDGERNAME>
          <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
          <AMOUNT>1000.00</AMOUNT>
        </ALLLEDGERENTRIES.LIST>
        <ALLLEDGERENTRIES.LIST>
          <LEDGERNAME>Output CGST</LEDGERNAME>
          <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
          <AMOUNT>90.00</AMOUNT>
        </ALLLEDGERENTRIES.LIST>
        <ALLLEDGERENTRIES.LIST>
          <LEDGERNAME>Output SGST</LEDGERNAME>
          <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
          <AMOUNT>90.00</AMOUNT>
        </ALLLEDGERENTRIES.LIST>
        <ALLLEDGERENTRIES.LIST>
          <LEDGERNAME>Round Off</LEDGERNAME>
          <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
          <AMOUNT>-0.40</AMOUNT>
        </ALLLEDGERENTRIES.LIST>
      </VOUCHER>
    </COLLECTION></DATA></BODY></ENVELOPE>`,
  },
];

describe("Bridge v2 Baseline Tracking, Writeback Flag & In-Batch Multi-Level Groups", () => {
  let companyId = "";
  let userId = "";
  let device: AuthenticatedBridgeDevice;

  beforeAll(async () => {
    userId = `base_user_${randomUUID().slice(0, 8)}`;
    const [co] = await ownerSql<{ id: string }[]>`
      INSERT INTO company (legal_name, owner_user_id, state_code, books_begin_date, created_at, updated_at)
      VALUES (${`Synthetic Baseline Co ${randomUUID().slice(0, 6)}`}, ${userId}, '07', '2026-04-01', NOW(), NOW())
      RETURNING id
    `;
    companyId = co!.id;

    await ownerSql`
      INSERT INTO membership (company_id, user_id, role, is_active, created_at, updated_at)
      VALUES (${companyId}::uuid, ${userId}, 'owner', true, NOW(), NOW())
    `;

    await withTenantTx(ownerSql, companyId, userId, async (tx) => {
      await seedCompanyMasters({ tx, companyId });
      await tx.insert(schema.fiscalYear).values({
        companyId,
        name: "FY 2026-27",
        startDate: "2026-04-01",
        endDate: "2027-03-31",
        isClosed: false,
      });
    });

    const pair = await createBridgePairSession({
      companyId,
      companyName: "Synthetic Baseline Co",
      userId,
      role: "owner",
      sql: appSql,
    });
    const { publicKey } = generateKeyPairSync("ed25519");
    const pubB64 = Buffer.from(
      publicKey.export({ format: "der", type: "spki" }),
    )
      .subarray(-32)
      .toString("base64");
    const claimed = await claimBridgePairSession(
      {
        code: pair.formattedCode,
        deviceName: "Baseline Test PC",
        os: "windows",
        publicKey: pubB64,
      },
      ownerSql,
    );
    if (!claimed.ok) throw new Error(claimed.error);
    device = {
      deviceId: claimed.deviceId,
      companyId,
      userId,
      deviceName: "Baseline Test PC",
      expectedTallyCompany: null,
      tallyPort: 9000,
      status: "online",
    };
  });

  afterAll(async () => {
    if (companyId) {
      await ownerSql`DELETE FROM company WHERE id = ${companyId}::uuid`;
    }
  });

  it("forces full baseline until a batch is committed and validates multi-level in-batch debtor groups + invoice voucher", async () => {
    const hb1 = await recordBridgeHeartbeat(device, {
      tallyReachable: true,
      tallyCompanyName: "Synthetic Baseline Co",
      sql: appSql,
    });
    expect(hb1.writebackEnabled).toBe(false);
    expect(hb1.hasPostedBaseline).toBe(false);
    expect(hb1.syncMode).toBe("full");

    // Incremental request without a posted baseline promotes to initial/full
    const enq1 = await enqueueBridgeSyncJob({
      companyId,
      userId,
      role: "owner",
      kind: "incremental",
      sql: appSql,
    });
    const claimed1 = await claimNextBridgeSyncJob(device, appSql);
    expect(claimed1?.jobId).toBe(enq1.jobId);
    expect(claimed1?.kind).toBe("initial");
    expect(claimed1?.hasPostedBaseline).toBe(false);
    expect(claimed1?.syncMode).toBe("full");

    // Complete job with out-of-order nested custom sub-groups + item-invoice voucher
    const staged1 = await completeBridgeSyncJob({
      companyId,
      userId,
      jobId: enq1.jobId,
      cursorAfter: 19,
      xmlBlobs: CUSTOM_GROUPS_AND_ITEMS_BUNDLE,
      sql: appSql,
    });
    expect(staged1.quarantinedItems).toBe(0);
    expect(staged1.status).toBe("ready_for_approval");

    // Discarding staged batch leaves hasPostedBaseline=false
    await rejectBridgeBatch({
      companyId,
      userId,
      role: "owner",
      batchId: staged1.batchId,
      sql: appSql,
    });
    const hbAfterReject = await recordBridgeHeartbeat(device, {
      tallyReachable: true,
      sql: appSql,
    });
    expect(hbAfterReject.hasPostedBaseline).toBe(false);
    expect(hbAfterReject.syncMode).toBe("full");

    // Re-sync and Approve & Post -> now baseline becomes committed
    const enq2 = await enqueueBridgeSyncJob({
      companyId,
      userId,
      role: "owner",
      kind: "incremental",
      sql: appSql,
    });
    const claimed2 = await claimNextBridgeSyncJob(device, appSql);
    expect(claimed2?.kind).toBe("initial");
    const staged2 = await completeBridgeSyncJob({
      companyId,
      userId,
      jobId: enq2.jobId,
      cursorAfter: 19,
      xmlBlobs: CUSTOM_GROUPS_AND_ITEMS_BUNDLE,
      sql: appSql,
    });
    expect(staged2.quarantinedItems).toBe(0);

    await approveBridgeBatch({
      companyId,
      userId,
      role: "owner",
      batchId: staged2.batchId,
      sql: appSql,
    });

    const hbAfterCommit = await recordBridgeHeartbeat(device, {
      tallyReachable: true,
      sql: appSql,
    });
    expect(hbAfterCommit.hasPostedBaseline).toBe(true);
    expect(hbAfterCommit.syncMode).toBe("incremental");

    const enq3 = await enqueueBridgeSyncJob({
      companyId,
      userId,
      role: "owner",
      kind: "incremental",
      sql: appSql,
    });
    const claimed3 = await claimNextBridgeSyncJob(device, appSql);
    expect(claimed3?.jobId).toBe(enq3.jobId);
    expect(claimed3?.kind).toBe("incremental");
    expect(claimed3?.hasPostedBaseline).toBe(true);
    expect(claimed3?.syncMode).toBe("incremental");

    const snap = await getBridgeStatusSnapshot(companyId, userId, appSql);
    expect(snap.counts.pendingBatches).toBe(0);
  });
});
