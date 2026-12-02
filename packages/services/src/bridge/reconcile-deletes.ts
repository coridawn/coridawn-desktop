import { createHash } from "node:crypto";
import { and, eq, inArray, lte, or } from "drizzle-orm";
import type { ReportScope } from "@indisoftpro/contracts";
import {
  createSql,
  recordAuditLogInTx,
  schema,
  withTenantTx,
} from "@indisoftpro/db";

type DbSql = ReturnType<typeof createSql>;

export interface ReconcileDeletesInput {
  companyId: string;
  userId: string;
  entityType: string;
  activeTallyGuids: string[];
  sql?: DbSql;
}

export interface ReconcileDeletesResult {
  checkedCount: number;
  missingGuids: string[];
  batchId: string | null;
}

/**
 * Compares `bridge_entity_map` active mappings against the current Tally GUID set.
 * Missing GUIDs are marked `isDeletedInTally = true` and staged as review items
 * inside a `reconcile_deletes` batch so posted vouchers are never silently deleted.
 */
export async function reconcileDeletedTallyEntities(
  input: ReconcileDeletesInput,
): Promise<ReconcileDeletesResult> {
  const sql = input.sql ?? createSql();
  const activeSet = new Set(
    input.activeTallyGuids.map((g) => g.trim()).filter(Boolean),
  );

  return withTenantTx(sql, input.companyId, input.userId, async (tx) => {
    const mapped = await tx
      .select()
      .from(schema.bridgeEntityMap)
      .where(
        and(
          eq(schema.bridgeEntityMap.companyId, input.companyId),
          eq(schema.bridgeEntityMap.entityType, input.entityType),
          eq(schema.bridgeEntityMap.isDeletedInTally, false),
        ),
      );

    const missing = mapped.filter((m) => !activeSet.has(m.tallyGuid));
    if (missing.length === 0) {
      return {
        checkedCount: mapped.length,
        missingGuids: [],
        batchId: null,
      };
    }

    const now = new Date();
    const missingGuids = missing.map((m) => m.tallyGuid);
    await tx
      .update(schema.bridgeEntityMap)
      .set({ isDeletedInTally: true, updatedAt: now })
      .where(
        and(
          eq(schema.bridgeEntityMap.companyId, input.companyId),
          eq(schema.bridgeEntityMap.entityType, input.entityType),
          inArray(schema.bridgeEntityMap.tallyGuid, missingGuids),
        ),
      );

    const [job] = await tx
      .insert(schema.bridgeSyncJob)
      .values({
        companyId: input.companyId,
        kind: "reconcile_deletes",
        status: "staged",
        requestedBy: input.userId,
        completedAt: now,
      })
      .returning();

    const [batch] = await tx
      .insert(schema.bridgeSyncBatch)
      .values({
        companyId: input.companyId,
        jobId: job!.id,
        status: "needs_fixes",
        totalItems: missing.length,
        conflictItems: missing.length,
      })
      .returning();

    await tx.insert(schema.bridgeSyncItem).values(
      missing.map((m) => ({
        companyId: input.companyId,
        batchId: batch!.id,
        entityType: m.entityType,
        tallyGuid: m.tallyGuid,
        tallyAlterId: m.tallyAlterId,
        sourceName: `Deleted (${m.tallyGuid})`,
        operation: "delete",
        validationStatus: "conflict",
        reasonCode: "UNRESOLVED_CONFLICT",
        reasonDetail:
          "Record is no longer present in desktop books. Review whether to reverse or keep in Coridawn.",
        payloadHash: createHash("sha256").update(m.tallyGuid).digest("hex"),
        kernelEntityId: m.coridawnId,
      })),
    );

    await recordAuditLogInTx(tx, {
      companyId: input.companyId,
      userId: input.userId,
      action: "bridge_reconcile_deletes_flagged",
      entityType: "bridge_sync_batch",
      entityId: batch!.id,
      changes: { entityType: input.entityType, missingCount: missing.length },
      createdAt: now,
    });

    return {
      checkedCount: mapped.length,
      missingGuids,
      batchId: batch!.id,
    };
  });
}

/**
 * Scheduled 14-day safety-net purge invoked by `/api/internal/jobs/tick`
 * for any expired or abandoned uncommitted bridge chunk artifacts.
 */
export async function purgeExpiredBridgeArtifacts(
  scope: Pick<ReportScope, "companyId" | "userId">,
  options: {
    asOfIsoTimestamp?: string;
    maxAgeDays?: number;
    sqlClient?: DbSql;
  } = {},
): Promise<{ purgedCount: number }> {
  const sql = options.sqlClient ?? createSql();
  const asOf = options.asOfIsoTimestamp
    ? new Date(options.asOfIsoTimestamp)
    : new Date();
  const ageMs = (options.maxAgeDays ?? 14) * 24 * 3600 * 1000;
  const maxAgeCutoff = new Date(asOf.getTime() - ageMs);

  return withTenantTx(sql, scope.companyId, scope.userId, async (tx) => {
    const deleted = await tx
      .delete(schema.bridgeSyncArtifact)
      .where(
        and(
          eq(schema.bridgeSyncArtifact.companyId, scope.companyId),
          or(
            lte(schema.bridgeSyncArtifact.expiresAt, asOf),
            lte(schema.bridgeSyncArtifact.createdAt, maxAgeCutoff),
          ),
        ),
      )
      .returning({ id: schema.bridgeSyncArtifact.id });

    return { purgedCount: deleted.length };
  });
}
