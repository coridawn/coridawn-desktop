import { and, eq } from "drizzle-orm";
import {
  createSql,
  recordAuditLogInTx,
  schema,
  withTenantTx,
} from "@indisoftpro/db";
import { assertAuthorized } from "../security/rbac";

type DbSql = ReturnType<typeof createSql>;

export async function resolveBridgeConflict(input: {
  companyId: string;
  userId: string;
  role: string;
  itemId: string;
  resolution: "use_tally" | "keep_coridawn";
  sql?: DbSql;
}): Promise<{ itemId: string; validationStatus: string; batchStatus: string }> {
  assertAuthorized(input.role, "voucher:post");
  const sql = input.sql ?? createSql();

  return withTenantTx(sql, input.companyId, input.userId, async (tx) => {
    const [item] = await tx
      .select()
      .from(schema.bridgeSyncItem)
      .where(
        and(
          eq(schema.bridgeSyncItem.id, input.itemId),
          eq(schema.bridgeSyncItem.companyId, input.companyId),
        ),
      )
      .for("update");
    if (!item) throw new Error("Bridge sync item not found.");

    const [batch] = await tx
      .select()
      .from(schema.bridgeSyncBatch)
      .where(eq(schema.bridgeSyncBatch.id, item.batchId))
      .for("update");
    if (!batch || batch.status === "committed" || batch.status === "undone") {
      throw new Error("Batch is no longer editable.");
    }

    const nextValidationStatus =
      input.resolution === "use_tally" ? "valid" : "noop";
    const now = new Date();

    await tx
      .update(schema.bridgeSyncItem)
      .set({
        validationStatus: nextValidationStatus,
        reasonCode: null,
        reasonDetail: null,
        resolution: input.resolution,
        updatedAt: now,
      })
      .where(eq(schema.bridgeSyncItem.id, item.id));

    const allItems = await tx
      .select()
      .from(schema.bridgeSyncItem)
      .where(eq(schema.bridgeSyncItem.batchId, batch.id));

    const validItems = allItems.filter(
      (i) => i.validationStatus === "valid",
    ).length;
    const quarantinedItems = allItems.filter(
      (i) => i.validationStatus === "invalid",
    ).length;
    const conflictItems = allItems.filter(
      (i) => i.validationStatus === "conflict",
    ).length;
    const noopItems = allItems.filter(
      (i) => i.validationStatus === "noop",
    ).length;
    const nextBatchStatus =
      quarantinedItems > 0 || conflictItems > 0
        ? "needs_fixes"
        : "ready_for_approval";

    await tx
      .update(schema.bridgeSyncBatch)
      .set({
        validItems,
        quarantinedItems,
        conflictItems,
        noopItems,
        status: nextBatchStatus,
        updatedAt: now,
      })
      .where(eq(schema.bridgeSyncBatch.id, batch.id));

    await recordAuditLogInTx(tx, {
      companyId: input.companyId,
      userId: input.userId,
      action: "bridge_conflict_resolved",
      entityType: "bridge_sync_item",
      entityId: item.id,
      changes: {
        resolution: input.resolution,
        batchStatus: nextBatchStatus,
      },
      createdAt: now,
    });

    return {
      itemId: item.id,
      validationStatus: nextValidationStatus,
      batchStatus: nextBatchStatus,
    };
  });
}
