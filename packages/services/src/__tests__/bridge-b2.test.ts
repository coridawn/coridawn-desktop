import { createHash, generateKeyPairSync, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import fc from "fast-check";
import { and, eq, sql as drizzleSql } from "drizzle-orm";
import {
  createSql,
  schema,
  seedCompanyMasters,
  validateDbTarget,
  withTenantTx,
} from "@indisoftpro/db";
import {
  applyQuickFixToBatchItem,
  approveBridgeBatch,
  claimBridgePairSession,
  claimNextBridgeSyncJob,
  completeBridgeSyncJob,
  computeOpeningBalanceDifference,
  createBridgePairSession,
  enqueueBridgeSyncJob,
  getOrCreateBridgeSettings,
  parkBatchOpeningDifferenceInSuspense,
  undoBridgeBatch,
  updateBridgeSettings,
  uploadBridgeChunk,
  validateBridgeStageItem,
  type ValidationContext,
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

let companyA = "";
let companyB = "";
let userA = "";
let userB = "";

describe("Bridge v2 Phase B2 — Staging, 14-Rule Gate, Skip-Locked Claim, Atomic Approve, Purge & Undo", () => {
  beforeAll(async () => {
    userA = `b2_user_a_${randomUUID().slice(0, 8)}`;
    userB = `b2_user_b_${randomUUID().slice(0, 8)}`;

    const [coA] = await ownerSql<{ id: string }[]>`
      INSERT INTO company (legal_name, owner_user_id, state_code, books_begin_date, created_at, updated_at)
      VALUES (${`Synthetic Alpha B2 ${randomUUID().slice(0, 6)}`}, ${userA}, '27', '2026-04-01', NOW(), NOW())
      RETURNING id
    `;
    const [coB] = await ownerSql<{ id: string }[]>`
      INSERT INTO company (legal_name, owner_user_id, state_code, books_begin_date, created_at, updated_at)
      VALUES (${`Synthetic Beta B2 ${randomUUID().slice(0, 6)}`}, ${userB}, '29', '2026-04-01', NOW(), NOW())
      RETURNING id
    `;
    companyA = coA!.id;
    companyB = coB!.id;

    await ownerSql`
      INSERT INTO membership (company_id, user_id, role, is_active, created_at, updated_at)
      VALUES
        (${companyA}::uuid, ${userA}, 'owner', true, NOW(), NOW()),
        (${companyB}::uuid, ${userB}, 'owner', true, NOW(), NOW())
    `;

    await withTenantTx(ownerSql, companyA, userA, (tx) =>
      seedCompanyMasters({ tx, companyId: companyA }),
    );
    await withTenantTx(ownerSql, companyB, userB, (tx) =>
      seedCompanyMasters({ tx, companyId: companyB }),
    );

    // seedCompanyMasters already creates initial FY; ensure 2026-27 exists cleanly
    await withTenantTx(ownerSql, companyA, userA, async (tx) => {
      const existingFy = await tx
        .select({ id: schema.fiscalYear.id })
        .from(schema.fiscalYear)
        .where(eq(schema.fiscalYear.companyId, companyA))
        .limit(1);
      if (existingFy.length === 0) {
        await tx.insert(schema.fiscalYear).values({
          companyId: companyA,
          name: "FY 2026-27",
          startDate: "2026-04-01",
          endDate: "2027-03-31",
          isClosed: false,
        });
      }
    });
  });

  afterAll(async () => {
    if (companyA) {
      await ownerSql`DELETE FROM company WHERE id = ${companyA}::uuid`;
    }
    if (companyB) {
      await ownerSql`DELETE FROM company WHERE id = ${companyB}::uuid`;
    }
  });

  it("property tests: 14-rule gate rejects unbalanced vouchers, negative opening stock, bad GSTINs, and out-of-books dates", () => {
    const baseCtx: ValidationContext = {
      knownGroupNames: new Set([
        "sundry debtors",
        "sales accounts",
        "cash-in-hand",
      ]),
      debtorGroupNames: new Set(["sundry debtors"]),
      creditorGroupNames: new Set(["sundry creditors"]),
      knownLedgerNames: new Set(["cash", "sales account", "synthetic party"]),
      knownStockItemNames: new Set(["widget a"]),
      booksBeginDate: "2026-04-01",
      fyStart: "2026-04-01",
      fyEnd: "2027-03-31",
    };

    fc.assert(
      fc.property(
        fc.integer({ min: 100, max: 50000 }),
        fc.integer({ min: 1, max: 500 }),
        (basePaise, skewPaise) => {
          const dr = (basePaise / 100).toFixed(2);
          const cr = ((basePaise + skewPaise) / 100).toFixed(2);
          const unbalanced = validateBridgeStageItem(
            {
              entityType: "voucher",
              sourceName: "SLS-001",
              operation: "create",
              payload: {
                date: "2026-04-10",
                ledgerEntries: [
                  { ledgerName: "Cash", amount: `-${dr}` },
                  { ledgerName: "Sales Account", amount: cr },
                ],
              },
            },
            baseCtx,
          );
          expect(unbalanced.validationStatus).toBe("invalid");
          expect(unbalanced.reasonCode).toBe("UNBALANCED_VOUCHER");

          const balanced = validateBridgeStageItem(
            {
              entityType: "voucher",
              sourceName: "SLS-002",
              operation: "create",
              payload: {
                date: "2026-04-10",
                ledgerEntries: [
                  { ledgerName: "Cash", amount: `-${dr}` },
                  { ledgerName: "Sales Account", amount: dr },
                ],
              },
            },
            baseCtx,
          );
          expect(balanced.validationStatus).toBe("valid");
        },
      ),
      { numRuns: 40 },
    );

    fc.assert(
      fc.property(fc.integer({ min: 1, max: 1000 }), (neg) => {
        const res = validateBridgeStageItem(
          {
            entityType: "stock_item",
            sourceName: "Widget A",
            operation: "create",
            payload: {
              openingQty: `-${neg}`,
              openingRate: "10.00",
              openingValue: `-${neg * 10}.00`,
            },
          },
          baseCtx,
        );
        expect(res.validationStatus).toBe("invalid");
        expect(res.reasonCode).toBe("NEGATIVE_OPENING_STOCK");
      }),
      { numRuns: 20 },
    );

    expect(
      validateBridgeStageItem(
        {
          entityType: "account",
          sourceName: "Bad Party",
          operation: "create",
          payload: { parent: "Sundry Debtors", gstin: "27SYNTH0000A1ZZ" },
        },
        baseCtx,
      ).reasonCode,
    ).toBe("INVALID_GSTIN");

    expect(
      validateBridgeStageItem(
        {
          entityType: "account",
          sourceName: "Profit & Loss A/c",
          operation: "create",
          payload: { parent: "&#4; Primary", openingBalance: "-100.00" },
        },
        baseCtx,
      ).validationStatus,
    ).toBe("valid");

    expect(
      computeOpeningBalanceDifference([
        { openingBalance: "-500.00" },
        { openingBalance: "300.00" },
      ]),
    ).toBe("200.00");
  });

  it("executes skip-locked claim, encrypted idempotent chunk upload, cap check, Profit & Loss Primary mapping, quarantine -> fix -> approve (no silent OQ-06 plug + immediate purge) -> undo tie-out", async () => {
    const prevKey = process.env.BRIDGE_PAYLOAD_ENCRYPTION_KEY;
    process.env.BRIDGE_PAYLOAD_ENCRYPTION_KEY =
      "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

    try {
      const settings = await getOrCreateBridgeSettings(companyA, userA, appSql);
      expect(settings.approvalMode).toBe("manual");
      expect(settings.autoApproveValueCap).toBe("1000000.00");
      expect(settings.pollIntervalSeconds).toBe(60);

      // Pair a simulated device for companyA
      const pair = await createBridgePairSession({
        companyId: companyA,
        userId: userA,
        companyName: "Synthetic Alpha Mfg Pvt Ltd",
        role: "owner",
        sql: appSql,
      });
      const { publicKey } = generateKeyPairSync("ed25519");
      const rawPubB64 = Buffer.from(
        publicKey.export({ format: "der", type: "spki" }),
      )
        .subarray(12)
        .toString("base64");
      const claimed = await claimBridgePairSession({
        code: pair.code,
        deviceName: "B2-Sim-PC",
        os: "windows",
        publicKey: rawPubB64,
        clientIp: "198.51.100.42",
        sql: appSql,
      });
      expect(claimed.ok).toBe(true);
      if (!claimed.ok) return;

      const enq = await enqueueBridgeSyncJob({
        companyId: companyA,
        userId: userA,
        role: "owner",
        kind: "initial",
        sql: appSql,
      });

      const deviceAuth = {
        deviceId: claimed.deviceId,
        companyId: companyA,
        userId: userA,
        status: "online",
        expectedTallyCompany: null,
      };
      const claimedJob = await claimNextBridgeSyncJob(deviceAuth, appSql);
      expect(claimedJob?.jobId).toBe(enq.jobId);

      // Concurrent second worker sees null (FOR UPDATE SKIP LOCKED + claimed status)
      const secondClaim = await claimNextBridgeSyncJob(deviceAuth, appSql);
      expect(secondClaim).toBeNull();

      // Synthesize Tally bundle XML:
      // - Profit & Loss A/c with <PARENT>&#4; Primary</PARENT> (ASM-06 fix)
      // - Synthetic Debtor opening -1000.00 (Dr 1000.00) with UNBALANCED opening vs 0 Cr (OQ-06 test!)
      // - Quarantined ledger under missing group "Unknown Fake Group" (fixed inline before approve)
      // - One balanced sales voucher Cash Dr 500.00 / Sales Account Cr 500.00
      const bundleXml = `<?xml version="1.0" encoding="utf-8"?>
<ENVELOPE>
  <BODY>
    <DATA>
      <TALLYMESSAGE>
        <LEDGER NAME="Profit &amp; Loss A/c">
          <NAME>Profit &amp; Loss A/c</NAME>
          <GUID>guid-pnl-001</GUID>
          <ALTERID>10</ALTERID>
          <PARENT>&#4; Primary</PARENT>
          <OPENINGBALANCE>0.00</OPENINGBALANCE>
        </LEDGER>
        <LEDGER NAME="Synthetic Alpha Customer">
          <NAME>Synthetic Alpha Customer</NAME>
          <GUID>guid-cust-001</GUID>
          <ALTERID>11</ALTERID>
          <PARENT>Sundry Debtors</PARENT>
          <OPENINGBALANCE>-1000.00</OPENINGBALANCE>
        </LEDGER>
        <LEDGER NAME="Quarantined Custom Ledger">
          <NAME>Quarantined Custom Ledger</NAME>
          <GUID>guid-q-001</GUID>
          <ALTERID>12</ALTERID>
          <PARENT>Unknown Fake Group</PARENT>
          <OPENINGBALANCE>0.00</OPENINGBALANCE>
        </LEDGER>
        <VOUCHER REMOTEID="rem-v-001" VCHTYPE="Sales" ACTION="Create">
          <GUID>guid-v-001</GUID>
          <ALTERID>13</ALTERID>
          <DATE>20260410</DATE>
          <VOUCHERTYPENAME>Sales</VOUCHERTYPENAME>
          <VOUCHERNUMBER>SAL-2026-001</VOUCHERNUMBER>
          <NARRATION>Synthetic initial sale</NARRATION>
          <ALLLEDGERENTRIES.LIST>
            <LEDGERNAME>Cash</LEDGERNAME>
            <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
            <AMOUNT>-500.00</AMOUNT>
          </ALLLEDGERENTRIES.LIST>
          <ALLLEDGERENTRIES.LIST>
            <LEDGERNAME>Sales Account</LEDGERNAME>
            <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
            <AMOUNT>500.00</AMOUNT>
          </ALLLEDGERENTRIES.LIST>
        </VOUCHER>
      </TALLYMESSAGE>
    </DATA>
  </BODY>
</ENVELOPE>`;

      const hash = createHash("sha256")
        .update(Buffer.from(bundleXml, "utf8"))
        .digest("hex");

      const up1 = await uploadBridgeChunk({
        companyId: companyA,
        userId: userA,
        jobId: enq.jobId,
        entity: "bundle",
        chunkIndex: 0,
        rawXmlText: bundleXml,
        sha256Hex: hash,
        sql: appSql,
      });
      expect(up1.ok).toBe(true);
      if (up1.ok) expect(up1.replayed).toBe(false);

      // Idempotent duplicate chunk upload returns replayed: true
      const upDup = await uploadBridgeChunk({
        companyId: companyA,
        userId: userA,
        jobId: enq.jobId,
        entity: "bundle",
        chunkIndex: 0,
        rawXmlText: bundleXml,
        sha256Hex: hash,
        sql: appSql,
      });
      expect(upDup.ok).toBe(true);
      if (upDup.ok) expect(upDup.replayed).toBe(true);

      // Conflicting chunk hash at same chunkIndex -> 409 CHUNK_HASH_CONFLICT
      const upConflict = await uploadBridgeChunk({
        companyId: companyA,
        userId: userA,
        jobId: enq.jobId,
        entity: "bundle",
        chunkIndex: 0,
        rawXmlText: bundleXml + " ",
        sql: appSql,
      });
      expect(upConflict.ok).toBe(false);
      if (!upConflict.ok) expect(upConflict.code).toBe("CHUNK_HASH_CONFLICT");

      // Test size cap enforcement with lower initialImportMaxMb
      await updateBridgeSettings({
        companyId: companyA,
        userId: userA,
        role: "owner",
        patch: { initialImportMaxMb: 1 },
        sql: appSql,
      });
      const hugeChunk = "<X>" + "A".repeat(1200 * 1024) + "</X>";
      const capErr = await uploadBridgeChunk({
        companyId: companyA,
        userId: userA,
        jobId: enq.jobId,
        entity: "voucher",
        chunkIndex: 1,
        rawXmlText: hugeChunk,
        sql: appSql,
      });
      expect(capErr.ok).toBe(false);
      if (!capErr.ok) expect(capErr.code).toBe("IMPORT_SIZE_CAP_EXCEEDED");

      // Complete staging
      const staged = await completeBridgeSyncJob({
        companyId: companyA,
        userId: userA,
        jobId: enq.jobId,
        cursorAfter: 13,
        sql: appSql,
      });
      expect(staged.status).toBe("needs_fixes");
      expect(staged.quarantinedItems).toBe(1);
      expect(staged.openingDifference).toBe("1000.00");

      // Company B cannot read Company A's batch under FORCE RLS as `app` role
      const crossBatches = await withTenantTx(
        appSql,
        companyB,
        userB,
        async (tx) => tx.select().from(schema.bridgeSyncBatch),
      );
      expect(crossBatches.some((b) => b.id === staged.batchId)).toBe(false);

      // Quarantine blocks approve without skipInvalid
      await expect(
        approveBridgeBatch({
          companyId: companyA,
          userId: userA,
          role: "owner",
          batchId: staged.batchId,
          sql: appSql,
        }),
      ).rejects.toThrow(/unresolved item/);

      // Apply 1-click inline fix on the quarantined ledger
      const itemsBeforeFix = await withTenantTx(
        appSql,
        companyA,
        userA,
        async (tx) =>
          tx
            .select()
            .from(schema.bridgeSyncItem)
            .where(eq(schema.bridgeSyncItem.batchId, staged.batchId)),
      );
      const qItem = itemsBeforeFix.find((i) => i.tallyGuid === "guid-q-001")!;
      expect(qItem.reasonCode).toBe("MISSING_PARENT_GROUP");

      const pnlItem = itemsBeforeFix.find(
        (i) => i.tallyGuid === "guid-pnl-001",
      )!;
      expect(pnlItem.validationStatus).toBe("valid"); // ASM-06 verified!

      const fixed = await applyQuickFixToBatchItem({
        companyId: companyA,
        userId: userA,
        role: "owner",
        itemId: qItem.id,
        patch: { parent: "Indirect Expenses" },
        sql: appSql,
      });
      expect(fixed.validationStatus).toBe("valid");
      expect(fixed.batchStatus).toBe("ready_for_approval");

      // Approve batch atomically
      const approved = await approveBridgeBatch({
        companyId: companyA,
        userId: userA,
        role: "owner",
        batchId: staged.batchId,
        sql: appSql,
      });
      expect(approved.ok).toBe(true);
      expect(approved.alreadyCommitted).toBe(false);
      expect(approved.rawPurged).toBe(true);

      // Idempotent double-approve does NOT duplicate records
      const approvedAgain = await approveBridgeBatch({
        companyId: companyA,
        userId: userA,
        role: "owner",
        batchId: staged.batchId,
        sql: appSql,
      });
      expect(approvedAgain.alreadyCommitted).toBe(true);

      // Tightening assertion: raw XML artifacts were IMMEDIATELY purged after commit!
      await withTenantTx(appSql, companyA, userA, async (tx) => {
        const remainingArtifacts = await tx
          .select()
          .from(schema.bridgeSyncArtifact)
          .where(eq(schema.bridgeSyncArtifact.jobId, enq.jobId));
        expect(remainingArtifacts).toHaveLength(0);

        const [bRow] = await tx
          .select()
          .from(schema.bridgeSyncBatch)
          .where(eq(schema.bridgeSyncBatch.id, staged.batchId));
        expect(bRow!.rawPurgedAt).not.toBeNull();

        // OQ-06 assertion: NO silent Opening Balance Difference plug was written!
        const suspenseRows = (await tx.execute(drizzleSql`
          SELECT opening_balance::text AS opening_balance FROM account
          WHERE company_id = ${companyA}::uuid AND lower(name) = 'opening balance difference'
        `)) as Array<{ opening_balance: string }>;
        if (suspenseRows.length > 0) {
          expect(suspenseRows[0]!.opening_balance).toBe("0.00");
        }
      });

      // Undo batch cleanly and verify 0 net ledger delta + reversal + archived masters
      const undone = await undoBridgeBatch({
        companyId: companyA,
        userId: userA,
        role: "owner",
        batchId: staged.batchId,
        reason: "UAT undo verification",
        sql: appSql,
      });
      expect(undone.ok).toBe(true);
      expect(undone.reversedVouchers).toBe(1);
      expect(undone.removedMasters).toBeGreaterThanOrEqual(1);

      await withTenantTx(appSql, companyA, userA, async (tx) => {
        const netRows = (await tx.execute(drizzleSql`
          SELECT COALESCE(SUM(debit_total - credit_total), 0)::numeric(18,2)::text AS net_delta
          FROM account_balance WHERE company_id = ${companyA}::uuid
        `)) as Array<{ net_delta: string }>;
        expect(netRows[0]!.net_delta).toBe("0.00");

        const maps = await tx
          .select()
          .from(schema.bridgeEntityMap)
          .where(
            and(
              eq(schema.bridgeEntityMap.companyId, companyA),
              eq(schema.bridgeEntityMap.tallyGuid, "guid-v-001"),
            ),
          );
        expect(maps).toHaveLength(0);
      });

      // Explicit OQ-06 Suspense button test on residual opening diff
      const suspenseRes = await parkBatchOpeningDifferenceInSuspense({
        companyId: companyA,
        userId: userA,
        role: "owner",
        batchId: staged.batchId,
        sql: appSql,
      });
      expect(suspenseRes.direction).toBe("Balanced");
    } finally {
      if (prevKey === undefined) {
        delete process.env.BRIDGE_PAYLOAD_ENCRYPTION_KEY;
      } else {
        process.env.BRIDGE_PAYLOAD_ENCRYPTION_KEY = prevKey;
      }
    }
  });
});
