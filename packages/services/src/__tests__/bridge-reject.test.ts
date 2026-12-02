import { generateKeyPairSync, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import {
  createSql,
  schema,
  seedCompanyMasters,
  validateDbTarget,
  withTenantTx,
} from "@indisoftpro/db";
import {
  BridgeBatchConflictError,
  approveBridgeBatch,
  claimBridgePairSession,
  claimNextBridgeSyncJob,
  completeBridgeSyncJob,
  createBridgePairSession,
  enqueueBridgeSyncJob,
  failBridgeSyncJob,
  getBridgeStatusSnapshot,
  rejectBridgeBatch,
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

const MINIMAL_LEDGERS_XML = `<ENVELOPE><BODY><DATA><COLLECTION>
<LEDGER NAME="Synthetic Buyer Ltd"><NAME>Synthetic Buyer Ltd</NAME><GUID>guid-rej-ledger-1</GUID><PARENT>Sundry Debtors</PARENT><OPENINGBALANCE>0.00</OPENINGBALANCE><ALTERID>50</ALTERID></LEDGER>
</COLLECTION></DATA></BODY></ENVELOPE>`;

describe("Bridge v2 Staged Batch Reject / Discard", () => {
  let companyId = "";
  let userId = "";
  let deviceId = "";

  beforeAll(async () => {
    userId = `rej_user_${randomUUID().slice(0, 8)}`;
    const [co] = await ownerSql<{ id: string }[]>`
      INSERT INTO company (legal_name, owner_user_id, state_code, books_begin_date, created_at, updated_at)
      VALUES (${`Synthetic Reject Co ${randomUUID().slice(0, 6)}`}, ${userId}, '27', '2026-04-01', NOW(), NOW())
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
      companyName: "Synthetic Reject Co",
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
        deviceName: "Reject Test PC",
        os: "windows",
        publicKey: pubB64,
      },
      ownerSql,
    );
    if (!claimed.ok) throw new Error(claimed.error);
    deviceId = claimed.deviceId;
  });

  afterAll(async () => {
    if (companyId) {
      await ownerSql`DELETE FROM company WHERE id = ${companyId}::uuid`;
    }
  });

  it("discards a staged batch, purges bridge_sync_artifact, removes from Approval Inbox, and blocks rejecting committed batches", async () => {
    // 1. Stage a batch with an uploaded raw XML artifact
    const enq = await enqueueBridgeSyncJob({
      companyId,
      userId,
      role: "owner",
      kind: "initial",
      sql: appSql,
    });
    await claimNextBridgeSyncJob(
      {
        deviceId,
        companyId,
        userId,
        deviceName: "Reject Test PC",
        tallyPort: 9000,
        status: "online",
      },
      appSql,
    );
    await uploadBridgeChunk({
      companyId,
      userId,
      jobId: enq.jobId,
      entity: "account",
      chunkIndex: 0,
      rawXmlText: MINIMAL_LEDGERS_XML,
      sql: appSql,
    });
    const completed = await completeBridgeSyncJob({
      companyId,
      userId,
      jobId: enq.jobId,
      cursorAfter: 50,
      sql: appSql,
    });

    const beforeSnap = await getBridgeStatusSnapshot(companyId, userId, appSql);
    expect(beforeSnap.counts.pendingBatches).toBe(1);
    expect(beforeSnap.batches.some((b) => b.id === completed.batchId)).toBe(
      true,
    );

    // 2. Reject / discard the staged batch under app role (FORCE RLS)
    const rejected = await rejectBridgeBatch({
      companyId,
      userId,
      role: "owner",
      batchId: completed.batchId,
      reason: "Incomplete sync discard test",
      sql: appSql,
    });
    expect(rejected.status).toBe("rejected");
    expect(rejected.purgedArtifacts).toBe(1);

    // 3. Verify artifacts purged, event logged, and removed from Approval Inbox snapshot
    await withTenantTx(appSql, companyId, userId, async (tx) => {
      const remainingArtifacts = await tx
        .select({ id: schema.bridgeSyncArtifact.id })
        .from(schema.bridgeSyncArtifact)
        .where(
          and(
            eq(schema.bridgeSyncArtifact.companyId, companyId),
            eq(schema.bridgeSyncArtifact.jobId, enq.jobId),
          ),
        );
      expect(remainingArtifacts.length).toBe(0);

      const events = await tx
        .select({ eventType: schema.bridgeEventLog.eventType })
        .from(schema.bridgeEventLog)
        .where(eq(schema.bridgeEventLog.companyId, companyId));
      expect(events.some((e) => e.eventType === "batch_rejected")).toBe(true);
    });

    const afterSnap = await getBridgeStatusSnapshot(companyId, userId, appSql);
    expect(afterSnap.counts.pendingBatches).toBe(0);
    expect(afterSnap.batches.some((b) => b.id === completed.batchId)).toBe(
      false,
    );

    // 4. Re-rejecting already discarded batch -> conflict
    await expect(
      rejectBridgeBatch({
        companyId,
        userId,
        role: "owner",
        batchId: completed.batchId,
        sql: appSql,
      }),
    ).rejects.toBeInstanceOf(BridgeBatchConflictError);

    // 5. Rejecting a committed batch -> 409 conflict
    const enq2 = await enqueueBridgeSyncJob({
      companyId,
      userId,
      role: "owner",
      kind: "initial",
      sql: appSql,
    });
    const completed2 = await completeBridgeSyncJob({
      companyId,
      userId,
      jobId: enq2.jobId,
      cursorAfter: 51,
      xmlBlobs: [{ entity: "account", xml: MINIMAL_LEDGERS_XML }],
      sql: appSql,
    });
    await approveBridgeBatch({
      companyId,
      userId,
      role: "owner",
      batchId: completed2.batchId,
      sql: appSql,
    });
    await expect(
      rejectBridgeBatch({
        companyId,
        userId,
        role: "owner",
        batchId: completed2.batchId,
        sql: appSql,
      }),
    ).rejects.toBeInstanceOf(BridgeBatchConflictError);

    // 6. Fail-fast mid-sync job abort purges uploaded chunks and records job_failed
    const enq3 = await enqueueBridgeSyncJob({
      companyId,
      userId,
      role: "owner",
      kind: "initial",
      sql: appSql,
    });
    await uploadBridgeChunk({
      companyId,
      userId,
      jobId: enq3.jobId,
      entity: "account",
      chunkIndex: 0,
      rawXmlText: MINIMAL_LEDGERS_XML,
      sql: appSql,
    });
    const failed = await failBridgeSyncJob({
      companyId,
      userId,
      deviceId,
      jobId: enq3.jobId,
      errorMessage: "TallyPrime connection dropped mid-voucher export",
      sql: appSql,
    });
    expect(failed.ok).toBe(true);
    expect(failed.purgedArtifacts).toBe(1);
  });
});
