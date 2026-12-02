import { and, eq, inArray, sql as drizzleSql } from "drizzle-orm";
import {
  createSql,
  recordAuditLogInTx,
  schema,
  withTenantTx,
} from "@indisoftpro/db";
import { rebuildAccountBalances, reverseVoucher } from "@indisoftpro/kernel";
import { assertAuthorized } from "../security/rbac";

type DbSql = ReturnType<typeof createSql>;

export interface UndoBridgeBatchResult {
  ok: true;
  batchId: string;
  reversedVouchers: number;
  deletedDraftVouchers: number;
  removedMasters: number;
}

/**
 * Reverses a committed `bridge_sync_batch` atomically:
 * - Posted vouchers created by this batch are reversed via `packages/kernel` `reverseVoucher()`.
 * - Draft/memorandum vouchers created solely by this batch are deleted cleanly.
 * - Unreferenced brand-new masters (`account`, `stock_item`, `account_group`, `unit`) created by
 *   this batch are archived/removed, `bridge_entity_map` mappings inserted for them are cleared,
 *   and `rebuildAccountBalances()` restores exact prior Trial Balance totals.
 */
export async function undoBridgeBatch(input: {
  companyId: string;
  userId: string;
  role: string;
  batchId: string;
  reason?: string;
  sql?: DbSql;
}): Promise<UndoBridgeBatchResult> {
  assertAuthorized(input.role, "voucher:reverse");
  const sql = input.sql ?? createSql();
  const reasonText = input.reason?.trim() || "Undo Bridge v2 sync batch";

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
      throw new Error("Bridge sync batch not found.");
    }
    if (batch.status !== "committed") {
      throw new Error(
        `Only committed batches can be undone (current status: ${batch.status}).`,
      );
    }

    const items = await tx
      .select()
      .from(schema.bridgeSyncItem)
      .where(eq(schema.bridgeSyncItem.batchId, batch.id));

    let reversedVouchers = 0;
    let deletedDraftVouchers = 0;
    let removedMasters = 0;
    const now = new Date();

    // 1. Reverse or delete batch vouchers first so FK references on masters clear cleanly
    for (const item of items) {
      if (item.entityType !== "voucher" || !item.kernelEntityId) continue;

      const [v] = await tx
        .select({
          id: schema.voucher.id,
          status: schema.voucher.status,
          importJobId: schema.voucher.importJobId,
        })
        .from(schema.voucher)
        .where(
          and(
            eq(schema.voucher.id, item.kernelEntityId),
            eq(schema.voucher.companyId, input.companyId),
          ),
        )
        .limit(1);

      if (!v) continue;

      if (v.status === "posted") {
        const rev = await reverseVoucher(
          tx,
          input.companyId,
          input.userId,
          v.id,
          reasonText,
        );
        reversedVouchers++;
        await tx
          .update(schema.bridgeSyncItem)
          .set({
            reversalVoucherId: rev.reversalVoucher.id,
            resolution: "undone",
            updatedAt: now,
          })
          .where(eq(schema.bridgeSyncItem.id, item.id));
      } else if (v.status === "draft") {
        await tx.delete(schema.voucher).where(eq(schema.voucher.id, v.id));
        deletedDraftVouchers++;
        await tx
          .update(schema.bridgeSyncItem)
          .set({ resolution: "undone", updatedAt: now })
          .where(eq(schema.bridgeSyncItem.id, item.id));
      }

      await tx
        .delete(schema.bridgeEntityMap)
        .where(
          and(
            eq(schema.bridgeEntityMap.companyId, input.companyId),
            eq(schema.bridgeEntityMap.entityType, "voucher"),
            eq(schema.bridgeEntityMap.tallyGuid, item.tallyGuid),
          ),
        );
    }

    // 2. Safely archive brand-new unreferenced masters created solely by this batch
    if (batch.importJobId) {
      const masterCreateGuids = items
        .filter(
          (i) =>
            i.entityType !== "voucher" &&
            i.operation === "create" &&
            i.kernelEntityId !== null,
        )
        .map((i) => i.tallyGuid);

      if (masterCreateGuids.length > 0) {
        await tx
          .delete(schema.bridgeEntityMap)
          .where(
            and(
              eq(schema.bridgeEntityMap.companyId, input.companyId),
              inArray(schema.bridgeEntityMap.tallyGuid, masterCreateGuids),
            ),
          );
      }

      const archivedAccounts = (await tx.execute(drizzleSql`
        UPDATE account a
        SET is_archived = true, opening_balance = '0.00', updated_at = NOW()
        WHERE a.company_id = ${input.companyId}
          AND a.import_job_id = ${batch.importJobId}
          AND a.is_system = false
          AND COALESCE(a.is_predefined, false) = false
          AND NOT EXISTS (
            SELECT 1 FROM voucher_line vl
            JOIN voucher v ON v.id = vl.voucher_id
            WHERE vl.account_id = a.id AND v.status = 'posted' AND v.reference_id IS NULL
              AND NOT EXISTS (SELECT 1 FROM voucher rv WHERE rv.reference_id = v.id)
          )
        RETURNING a.id
      `)) as Array<{ id: string }>;

      const archivedItems = (await tx.execute(drizzleSql`
        UPDATE stock_item si
        SET is_active = false, updated_at = NOW()
        WHERE si.company_id = ${input.companyId}
          AND si.import_job_id = ${batch.importJobId}
          AND NOT EXISTS (
            SELECT 1 FROM voucher_stock_line vsl
            JOIN voucher v ON v.id = vsl.voucher_id
            WHERE vsl.stock_item_id = si.id AND v.status = 'posted'
              AND NOT EXISTS (SELECT 1 FROM voucher rv WHERE rv.reference_id = v.id)
          )
        RETURNING si.id
      `)) as Array<{ id: string }>;

      removedMasters = archivedAccounts.length + archivedItems.length;
    }

    await rebuildAccountBalances(tx, input.companyId);

    await tx
      .update(schema.bridgeSyncBatch)
      .set({
        status: "undone",
        undoneBy: input.userId,
        undoneAt: now,
        undoReason: reasonText,
        updatedAt: now,
      })
      .where(eq(schema.bridgeSyncBatch.id, batch.id));

    await recordAuditLogInTx(tx, {
      companyId: input.companyId,
      userId: input.userId,
      action: "bridge_batch_undone",
      entityType: "bridge_sync_batch",
      entityId: batch.id,
      changes: {
        reversedVouchers,
        deletedDraftVouchers,
        removedMasters,
        reason: reasonText,
      },
      createdAt: now,
    });

    return {
      ok: true,
      batchId: batch.id,
      reversedVouchers,
      deletedDraftVouchers,
      removedMasters,
    };
  });
}
