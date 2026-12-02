import { and, eq, sql as drizzleSql } from "drizzle-orm";
import {
  createSql,
  recordAuditLogInTx,
  schema,
  withTenantTx,
} from "@indisoftpro/db";
import { assertAuthorized } from "../security/rbac";
import { purgeBridgeRawArtifactsInTx } from "./jobs";

type DbSql = ReturnType<typeof createSql>;

export class BridgeBatchNotFoundError extends Error {
  constructor(message = "Bridge sync batch not found.") {
    super(message);
    this.name = "BridgeBatchNotFoundError";
  }
}

export class BridgeBatchConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BridgeBatchConflictError";
  }
}

export interface RejectBridgeBatchResult {
  ok: true;
  batchId: string;
  status: "rejected";
  purgedArtifacts: number;
}

const REJECTABLE_BATCH_STATUSES = new Set([
  "validating",
  "needs_fixes",
  "ready_for_approval",
  "failed",
]);

/**
 * Discards an unposted staged `bridge_sync_batch` atomically inside a tenant transaction:
 * - Refuses already posted (`committed` / `approving`) or already `rejected` batches (409 Conflict).
 * - Immediately purges transient `bridge_sync_artifact` / `import_artifact` raw XML payloads.
 * - Marks batch `rejected` and records audit + `bridge_event_log` entries.
 */
export async function rejectBridgeBatch(input: {
  companyId: string;
  userId: string;
  role: string;
  batchId: string;
  reason?: string;
  sql?: DbSql;
}): Promise<RejectBridgeBatchResult> {
  assertAuthorized(input.role, "voucher:post");
  const sql = input.sql ?? createSql();
  const reasonText = input.reason?.trim() || "Discarded from Approval Inbox";
  const now = new Date();

  return withTenantTx(sql, input.companyId, input.userId, async (tx) => {
    await tx.execute(
      drizzleSql`SELECT pg_advisory_xact_lock(hashtext(${input.batchId}))`,
    );

    const [batch] = await tx
      .select()
      .from(schema.bridgeSyncBatch)
      .where(
        and(
          eq(schema.bridgeSyncBatch.id, input.batchId),
          eq(schema.bridgeSyncBatch.companyId, input.companyId),
        ),
      )
      .for("update");

    if (!batch) {
      throw new BridgeBatchNotFoundError();
    }
    if (batch.status === "committed" || batch.status === "approving") {
      throw new BridgeBatchConflictError(
        "Posted sync batches cannot be discarded. Use Undo to reverse a posted batch.",
      );
    }
    if (batch.status === "rejected") {
      throw new BridgeBatchConflictError(
        "This staged sync batch has already been discarded.",
      );
    }
    if (!REJECTABLE_BATCH_STATUSES.has(batch.status)) {
      throw new BridgeBatchConflictError(
        `Sync batch cannot be discarded in status '${batch.status}'.`,
      );
    }

    const purged = await purgeBridgeRawArtifactsInTx(tx, {
      companyId: input.companyId,
      jobId: batch.jobId,
      importJobId: batch.importJobId,
      batchId: batch.id,
    });

    await tx
      .update(schema.bridgeSyncBatch)
      .set({
        status: "rejected",
        undoneBy: input.userId,
        undoneAt: now,
        undoReason: reasonText,
        updatedAt: now,
      })
      .where(
        and(
          eq(schema.bridgeSyncBatch.id, batch.id),
          eq(schema.bridgeSyncBatch.companyId, input.companyId),
        ),
      );

    await tx
      .update(schema.bridgeSyncJob)
      .set({
        status: "cancelled",
        lastError: reasonText,
        completedAt: now,
        updatedAt: now,
      })
      .where(
        and(
          eq(schema.bridgeSyncJob.id, batch.jobId),
          eq(schema.bridgeSyncJob.companyId, input.companyId),
        ),
      );

    await tx.insert(schema.bridgeEventLog).values({
      companyId: input.companyId,
      eventType: "batch_rejected",
      severity: "info",
      detail: {
        batchId: batch.id,
        jobId: batch.jobId,
        totalItems: batch.totalItems,
        purgedArtifacts: purged.purgedBridgeArtifacts,
        reason: reasonText,
      },
    });

    await recordAuditLogInTx(tx, {
      companyId: input.companyId,
      userId: input.userId,
      action: "bridge_batch_rejected",
      entityType: "bridge_sync_batch",
      entityId: batch.id,
      changes: {
        previousStatus: batch.status,
        status: "rejected",
        purgedArtifacts: purged.purgedBridgeArtifacts,
        reason: reasonText,
      },
    });

    return {
      ok: true,
      batchId: batch.id,
      status: "rejected",
      purgedArtifacts: purged.purgedBridgeArtifacts,
    };
  });
}
