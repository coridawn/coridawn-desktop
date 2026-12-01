import { generateKeyPairSync, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import {
  createSql,
  schema,
  seedCompanyMasters,
  validateDbTarget,
  withTenantTx,
} from "@indisoftpro/db";
import { createAndPostVoucher } from "@indisoftpro/kernel";
import {
  acknowledgeBridgeWritebackItem,
  claimBridgePairSession,
  claimNextBridgeWritebackItems,
  completeBridgeSyncJob,
  createBridgePairSession,
  enqueueBridgeSyncJob,
  enqueueBridgeWritebackItem,
  updateBridgeSettings,
} from "../bridge/index";
import {
  buildLedgerWritebackXml,
  buildVoucherWritebackXml,
  isBridgeWritebackEnabled,
} from "../tally/xml-export";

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

describe("Bridge v2 Phase B6 — Flagged Write-Back, ISP_ Guard & Loop-Prevention", () => {
  let companyId = "";
  let userId = "";
  let deviceId = "";
  let cashAccountId = "";
  let salesAccountId = "";

  beforeAll(async () => {
    userId = `b6_user_${randomUUID().slice(0, 8)}`;
    const [co] = await ownerSql<{ id: string }[]>`
      INSERT INTO company (legal_name, owner_user_id, state_code, books_begin_date, created_at, updated_at)
      VALUES (${`ISP_B6_Test_${randomUUID().slice(0, 6)}`}, ${userId}, '27', '2026-04-01', NOW(), NOW())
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

      const accounts = await tx
        .select({ id: schema.account.id, name: schema.account.name })
        .from(schema.account)
        .where(eq(schema.account.companyId, companyId));
      cashAccountId = accounts.find((a) => /cash/i.test(a.name))!.id;
      salesAccountId = accounts.find((a) => /sales/i.test(a.name))!.id;
    });

    const pair = await createBridgePairSession({
      companyId,
      companyName: "ISP_NavBharat_Test",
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
        deviceName: "B6 Simulator PC",
        os: "windows",
        arch: "amd64",
        agentVersion: "2.0.0",
        publicKey: pubB64,
        tallyPort: 9000,
      },
      appSql,
    );
    deviceId = claimed.deviceId;
  });

  afterAll(async () => {
    delete process.env.BRIDGE_WRITEBACK_ENABLED;
    if (companyId) {
      await ownerSql`DELETE FROM company WHERE id = ${companyId}::uuid`;
    }
    await appSql.end({ timeout: 5 });
    await ownerSql.end({ timeout: 5 });
  });

  it("enforces ISP_ safety guard and default-off BRIDGE_WRITEBACK_ENABLED flag", async () => {
    delete process.env.BRIDGE_WRITEBACK_ENABLED;
    expect(isBridgeWritebackEnabled()).toBe(false);

    // Enabling write-back in settings MUST fail while env flag is off
    await expect(
      updateBridgeSettings({
        companyId,
        userId,
        role: "owner",
        patch: { writebackEnabled: true },
        sql: appSql,
      }),
    ).rejects.toThrow(/BRIDGE_WRITEBACK_DISABLED/);

    // Outbound XML builders MUST reject real/non-ISP_ company names
    expect(() =>
      buildLedgerWritebackXml({
        targetCompanyName: "Real Production Traders",
        coridawnId: randomUUID(),
        action: "Create",
        name: "Test Ledger",
        parentGroup: "Indirect Expenses",
      }),
    ).toThrow(/ISP_/);

    expect(() =>
      buildVoucherWritebackXml({
        targetCompanyName: "Real Production Traders",
        coridawnId: randomUUID(),
        action: "Create",
        date: "2026-04-16",
        voucherTypeName: "Sales",
        voucherNumber: "SLS-001",
        ledgerEntries: [
          { ledgerName: "Cash", debit: "100.00", credit: "0.00" },
          { ledgerName: "Sales Account", debit: "0.00", credit: "100.00" },
        ],
      }),
    ).toThrow(/ISP_/);
  });

  it("round-trips Sales voucher writeback with CORIDAWN_REF loop prevention yielding noop on subsequent pull", async () => {
    process.env.BRIDGE_WRITEBACK_ENABLED = "true";
    expect(isBridgeWritebackEnabled()).toBe(true);

    // Opt-in company setting
    const settings = await updateBridgeSettings({
      companyId,
      userId,
      role: "owner",
      patch: { writebackEnabled: true },
      sql: appSql,
    });
    expect(settings.writebackEnabled).toBe(true);

    // 1. Create & post a real Sales voucher in Coridawn kernel
    const posted = await withTenantTx(appSql, companyId, userId, async (tx) => {
      return createAndPostVoucher(tx, {
        companyId,
        userId,
        voucherType: "sales",
        date: "2026-04-18",
        narration: "Synthetic B6 Outbound Sale",
        lines: [
          { accountId: cashAccountId, debit: "750.00", credit: "0.00" },
          { accountId: salesAccountId, debit: "0.00", credit: "750.00" },
        ],
      });
    });

    // 2. Enqueue outbound writeback (ISP_NavBharat_Test)
    const wb = await enqueueBridgeWritebackItem({
      companyId,
      userId,
      role: "owner",
      entityType: "voucher",
      coridawnId: posted.id,
      action: "Create",
      targetCompanyName: "ISP_NavBharat_Test",
      sql: appSql,
    });
    expect(wb.status).toBe("queued");
    expect(wb.remoteId).toBe(`CORIDAWN_REF:${posted.id}`);

    // 3. Agent claims queued writeback item under app role (FOR UPDATE SKIP LOCKED)
    const claimed = await claimNextBridgeWritebackItems({
      companyId,
      userId,
      deviceId,
      sql: appSql,
    });
    expect(claimed.length).toBe(1);
    expect(claimed[0]!.xmlPayload).toContain(
      `<REMOTEID>CORIDAWN_REF:${posted.id}</REMOTEID>`,
    );

    // 4. Acknowledge simulated Tally execution with GUID + AlterID -> populates bridge_entity_map
    const simGuid = `sim-b6-v-${randomUUID().slice(0, 6)}`;
    const acked = await acknowledgeBridgeWritebackItem({
      companyId,
      userId,
      deviceId,
      itemId: claimed[0]!.id,
      success: true,
      tallyGuid: simGuid,
      tallyAlterId: 2050,
      sql: appSql,
    });
    expect(acked.status).toBe("succeeded");
    expect(acked.tallyGuid).toBe(simGuid);

    // 5. Subsequent incremental pull echoes back the same REMOTEID & AlterID -> MUST classify as noop (0 duplicates)
    const pullJob = await enqueueBridgeSyncJob({
      companyId,
      userId,
      role: "owner",
      kind: "incremental",
      sql: appSql,
    });
    const echoXml = `<?xml version="1.0" encoding="utf-8"?>
<ENVELOPE><BODY><DATA><TALLYMESSAGE>
  <VOUCHER REMOTEID="${wb.remoteId}" VCHTYPE="Sales" ACTION="Create">
    <GUID>${simGuid}</GUID>
    <ALTERID>2050</ALTERID>
    <REMOTEID>${wb.remoteId}</REMOTEID>
    <DATE>20260418</DATE>
    <VOUCHERTYPENAME>Sales</VOUCHERTYPENAME>
    <VOUCHERNUMBER>${posted.voucherNumber}</VOUCHERNUMBER>
    <ALLLEDGERENTRIES.LIST><LEDGERNAME>Cash</LEDGERNAME><ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE><AMOUNT>-750.00</AMOUNT></ALLLEDGERENTRIES.LIST>
    <ALLLEDGERENTRIES.LIST><LEDGERNAME>Sales Account</LEDGERNAME><ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE><AMOUNT>750.00</AMOUNT></ALLLEDGERENTRIES.LIST>
  </VOUCHER>
</TALLYMESSAGE></DATA></BODY></ENVELOPE>`;

    const summary = await completeBridgeSyncJob({
      companyId,
      userId,
      jobId: pullJob.jobId,
      xmlBlobs: [{ entity: "voucher", xml: echoXml }],
      cursorAfter: 2050,
      sql: appSql,
    });
    expect(summary.totalItems).toBe(1);
    expect(summary.noopItems).toBe(1);
    expect(summary.validItems).toBe(0);
    expect(summary.conflictItems).toBe(0);
  });
});
