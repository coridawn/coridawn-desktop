import { and, eq, or } from "drizzle-orm";
import {
  createSql,
  recordAuditLogInTx,
  schema,
  withTenantTx,
} from "@indisoftpro/db";
import { assertAuthorized } from "../security/rbac";
import {
  buildBatchValidationContextInTx,
  recomputeAndUpdateBatchInTx,
} from "./batch-validation-ctx";
import {
  BRIDGE_SKIPPED_REASON_CODE,
  isBridgeItemSkipped,
} from "./integrity-guard";
import { validateBridgeStageItem } from "./validator";

type DbSql = ReturnType<typeof createSql>;

export class BridgeSkipDependencyError extends Error {
  readonly code = "DEPENDENT_VOUCHERS_FOUND";
  readonly dependentVoucherIds: string[];
  readonly dependentVoucherNames: string[];

  constructor(voucherIds: string[], voucherNames: string[]) {
    super(
      `Skipping affects ${voucherIds.length} dependent voucher(s): ${voucherNames.slice(0, 5).join(", ")}${voucherNames.length > 5 ? "..." : ""}. Confirm with skipDependentVouchers=true to exclude them too.`,
    );
    this.dependentVoucherIds = voucherIds;
    this.dependentVoucherNames = voucherNames;
  }
}

function norm(v: unknown): string {
  return typeof v === "string"
    ? v.trim().replace(/\s+/g, " ").toLowerCase()
    : "";
}

function normalizeEntityTypeAlias(raw: string): string {
  const s = raw.trim().toLowerCase();
  if (s === "stock_items" || s === "stock_item" || s === "items")
    return "stock_item";
  if (s === "vouchers" || s === "voucher") return "voucher";
  if (s === "ledgers" || s === "accounts" || s === "account") return "account";
  if (s === "account_groups" || s === "account_group" || s === "groups") {
    return "account_group";
  }
  return s;
}

export interface SkipBridgeItemsResult {
  ok: true;
  batchId: string;
  skippedCount: number;
  restoredCount: number;
  dependentVouchersSkipped: number;
  dependentVoucherNames: string[];
  batchStatus: "needs_fixes" | "ready_for_approval";
  validItems: number;
  quarantinedItems: number;
  conflictItems: number;
  noopItems: number;
  skippedItems: number;
  warningItems: number;
}

/**
 * Skips (excludes) or restores staged `bridge_sync_item` rows in a batch without altering DB enums.
 * Protects voucher referential integrity when ledgers, groups, or stock items are excluded.
 */
export async function skipBridgeSyncItems(input: {
  companyId: string;
  userId: string;
  role: string;
  batchId?: string;
  itemIds?: string[];
  mode: "selected" | "needs_fix" | "entity_type" | "restore";
  entityType?: string;
  reason?: string;
  skipDependentVouchers?: boolean;
  sql?: DbSql;
}): Promise<SkipBridgeItemsResult> {
  assertAuthorized(input.role, "voucher:post");
  const sql = input.sql ?? createSql();

  return withTenantTx(sql, input.companyId, input.userId, async (tx) => {
    let resolvedBatchId = input.batchId;
    if (!resolvedBatchId && input.itemIds && input.itemIds.length > 0) {
      const [firstItem] = await tx
        .select({ batchId: schema.bridgeSyncItem.batchId })
        .from(schema.bridgeSyncItem)
        .where(
          and(
            eq(schema.bridgeSyncItem.id, input.itemIds[0]!),
            eq(schema.bridgeSyncItem.companyId, input.companyId),
          ),
        )
        .limit(1);
      if (!firstItem) throw new Error("Bridge sync item not found.");
      resolvedBatchId = firstItem.batchId;
    }

    if (!resolvedBatchId) {
      throw new Error("Batch id or item ids required.");
    }

    const [batch] = await tx
      .select()
      .from(schema.bridgeSyncBatch)
      .where(
        and(
          eq(schema.bridgeSyncBatch.id, resolvedBatchId),
          eq(schema.bridgeSyncBatch.companyId, input.companyId),
        ),
      )
      .for("update");

    if (!batch) throw new Error("Bridge sync batch not found.");
    if (batch.status === "committed" || batch.status === "undone") {
      throw new Error("Batch is no longer editable.");
    }

    const allItems = await tx
      .select()
      .from(schema.bridgeSyncItem)
      .where(eq(schema.bridgeSyncItem.batchId, batch.id));

    const itemIdSet = new Set(input.itemIds ?? []);
    const now = new Date();

    if (input.mode === "restore") {
      const toRestore = allItems.filter(
        (i) =>
          isBridgeItemSkipped(i) &&
          (itemIdSet.size === 0 || itemIdSet.has(i.id)),
      );
      if (toRestore.length === 0) {
        const current = await recomputeAndUpdateBatchInTx(tx, batch, now);
        return {
          ok: true,
          batchId: batch.id,
          skippedCount: 0,
          restoredCount: 0,
          dependentVouchersSkipped: 0,
          dependentVoucherNames: [],
          batchStatus: current.nextBatchStatus,
          validItems: current.validItems,
          quarantinedItems: current.quarantinedItems,
          conflictItems: current.conflictItems,
          noopItems: current.noopItems,
          skippedItems: current.skippedItems,
          warningItems: current.warningItems,
        };
      }

      const restoreIds = new Set(toRestore.map((i) => i.id));
      const effectiveBatchForCtx = allItems.map((i) =>
        restoreIds.has(i.id)
          ? {
              ...i,
              validationStatus: "valid",
              reasonCode: null,
              diffSummary: {},
            }
          : i,
      );
      const ctx = await buildBatchValidationContextInTx(
        tx,
        input.companyId,
        effectiveBatchForCtx,
      );

      for (const item of toRestore) {
        const diffObj =
          item.diffSummary && typeof item.diffSummary === "object"
            ? { ...(item.diffSummary as Record<string, unknown>) }
            : {};
        const prevResolution =
          typeof diffObj.previousResolution === "string"
            ? diffObj.previousResolution
            : "pending";
        delete diffObj.skipped;
        delete diffObj.skipReason;
        delete diffObj.skippedAt;
        delete diffObj.skippedBy;
        delete diffObj.previousValidationStatus;
        delete diffObj.previousReasonCode;
        delete diffObj.previousReasonDetail;
        delete diffObj.previousResolution;

        const payload =
          item.stagedPayload && typeof item.stagedPayload === "object"
            ? (item.stagedPayload as Record<string, unknown>)
            : {};
        const outcome = validateBridgeStageItem(
          {
            entityType: item.entityType,
            sourceName: item.sourceName,
            operation: item.operation as
              "create" | "update" | "cancel" | "delete" | "noop",
            payload,
          },
          ctx,
        );

        await tx
          .update(schema.bridgeSyncItem)
          .set({
            validationStatus: outcome.validationStatus,
            reasonCode: outcome.reasonCode,
            reasonDetail: outcome.reasonDetail,
            resolution:
              prevResolution === "approved" || prevResolution === "undone"
                ? "pending"
                : prevResolution,
            amount: outcome.amount,
            diffSummary: diffObj,
            updatedAt: now,
          })
          .where(eq(schema.bridgeSyncItem.id, item.id));

        if (batch.importJobId) {
          await tx
            .update(schema.importStaging)
            .set({
              status:
                outcome.validationStatus === "noop" ? "committed" : "staged",
              reasonCode: null,
              reasonDetail: null,
              updatedAt: now,
            })
            .where(
              and(
                eq(schema.importStaging.jobId, batch.importJobId),
                eq(schema.importStaging.entity, item.entityType),
                or(
                  eq(schema.importStaging.sourceGuid, item.tallyGuid),
                  eq(schema.importStaging.sourceKey, item.tallyGuid),
                ),
              ),
            );
        }
      }

      const readiness = await recomputeAndUpdateBatchInTx(tx, batch, now);

      await recordAuditLogInTx(tx, {
        companyId: input.companyId,
        userId: input.userId,
        action: "bridge_items_restored",
        entityType: "bridge_sync_batch",
        entityId: batch.id,
        changes: {
          restoredCount: toRestore.length,
          batchStatus: readiness.nextBatchStatus,
        },
        createdAt: now,
      });

      return {
        ok: true,
        batchId: batch.id,
        skippedCount: 0,
        restoredCount: toRestore.length,
        dependentVouchersSkipped: 0,
        dependentVoucherNames: [],
        batchStatus: readiness.nextBatchStatus,
        validItems: readiness.validItems,
        quarantinedItems: readiness.quarantinedItems,
        conflictItems: readiness.conflictItems,
        noopItems: readiness.noopItems,
        skippedItems: readiness.skippedItems,
        warningItems: readiness.warningItems,
      };
    }

    // Determine initial target items to skip
    let targets: Array<typeof schema.bridgeSyncItem.$inferSelect> = [];
    if (input.mode === "selected") {
      targets = allItems.filter(
        (i) => itemIdSet.has(i.id) && !isBridgeItemSkipped(i),
      );
    } else if (input.mode === "needs_fix") {
      targets = allItems.filter(
        (i) =>
          (i.validationStatus === "invalid" ||
            i.validationStatus === "conflict") &&
          !isBridgeItemSkipped(i),
      );
    } else if (input.mode === "entity_type") {
      const normalizedEntity = normalizeEntityTypeAlias(input.entityType ?? "");
      if (!normalizedEntity) {
        throw new Error("entityType is required when mode is 'entity_type'.");
      }
      targets = allItems.filter(
        (i) =>
          i.entityType === normalizedEntity &&
          !isBridgeItemSkipped(i) &&
          i.validationStatus !== "noop",
      );
    }

    if (targets.length === 0) {
      const current = await recomputeAndUpdateBatchInTx(tx, batch, now);
      return {
        ok: true,
        batchId: batch.id,
        skippedCount: 0,
        restoredCount: 0,
        dependentVouchersSkipped: 0,
        dependentVoucherNames: [],
        batchStatus: current.nextBatchStatus,
        validItems: current.validItems,
        quarantinedItems: current.quarantinedItems,
        conflictItems: current.conflictItems,
        noopItems: current.noopItems,
        skippedItems: current.skippedItems,
        warningItems: current.warningItems,
      };
    }

    const targetIds = new Set(targets.map((t) => t.id));
    const skippedGroupNames = new Set<string>();
    const skippedLedgerNames = new Set<string>();
    const skippedStockNames = new Set<string>();

    for (const t of targets) {
      const p = (t.stagedPayload ?? {}) as Record<string, unknown>;
      const k = norm(t.sourceName || p.name);
      if (!k) continue;
      if (t.entityType === "account_group") skippedGroupNames.add(k);
      else if (t.entityType === "account") skippedLedgerNames.add(k);
      else if (t.entityType === "stock_item") skippedStockNames.add(k);
    }

    // If a skipped group owns non-skipped ledgers in the same batch, check existing DB ledgers first:
    // any active voucher referencing a skipped ledger OR skipped stock item in the same batch must be handled.
    const dependentVouchers: Array<typeof schema.bridgeSyncItem.$inferSelect> =
      [];
    if (
      skippedGroupNames.size > 0 ||
      skippedLedgerNames.size > 0 ||
      skippedStockNames.size > 0
    ) {
      // Check if skipped ledgers/stock already exist in Coridawn DB (safe if updating existing committed masters)
      const [dbLedgers, dbStock] = await Promise.all([
        skippedLedgerNames.size > 0
          ? tx
              .select({ name: schema.account.name })
              .from(schema.account)
              .where(
                and(
                  eq(schema.account.companyId, input.companyId),
                  eq(schema.account.isArchived, false),
                ),
              )
          : Promise.resolve([]),
        skippedStockNames.size > 0
          ? tx
              .select({ name: schema.stockItem.name })
              .from(schema.stockItem)
              .where(
                and(
                  eq(schema.stockItem.companyId, input.companyId),
                  eq(schema.stockItem.isActive, true),
                ),
              )
          : Promise.resolve([]),
      ]);
      const dbLedgerSet = new Set(dbLedgers.map((l) => norm(l.name)));
      const dbStockSet = new Set(dbStock.map((s) => norm(s.name)));

      const unbackedSkippedLedgers = new Set(
        Array.from(skippedLedgerNames).filter((n) => !dbLedgerSet.has(n)),
      );
      const unbackedSkippedStock = new Set(
        Array.from(skippedStockNames).filter((n) => !dbStockSet.has(n)),
      );

      for (const item of allItems) {
        if (item.entityType !== "voucher") continue;
        if (targetIds.has(item.id) || isBridgeItemSkipped(item)) continue;
        if (item.validationStatus === "noop") continue;

        const p = (item.stagedPayload ?? {}) as Record<string, unknown>;
        const ledgerEntries = Array.isArray(p.ledgerEntries)
          ? (p.ledgerEntries as Array<Record<string, unknown>>)
          : [];
        const rawInv = p.stockEntries ?? p.inventoryEntries;
        const stockEntries = Array.isArray(rawInv)
          ? (rawInv as Array<Record<string, unknown>>)
          : [];

        const hitsSkippedLedger = ledgerEntries.some((l) =>
          unbackedSkippedLedgers.has(norm(l.ledger ?? l.ledgerName)),
        );
        const hitsSkippedStock = stockEntries.some((s) =>
          unbackedSkippedStock.has(norm(s.item ?? s.stockItemName)),
        );
        if (hitsSkippedLedger || hitsSkippedStock) {
          dependentVouchers.push(item);
        }
      }
    }

    if (dependentVouchers.length > 0 && !input.skipDependentVouchers) {
      throw new BridgeSkipDependencyError(
        dependentVouchers.map((v) => v.id),
        dependentVouchers.map((v) => v.sourceName),
      );
    }

    const depVoucherIds = new Set(dependentVouchers.map((v) => v.id));
    const allSkipped = [...targets, ...dependentVouchers];
    const baseReason = input.reason?.trim();

    for (const item of allSkipped) {
      const isCascade = depVoucherIds.has(item.id);
      const detail = isCascade
        ? "Auto-skipped because a referenced ledger or stock item in this batch was excluded."
        : baseReason
          ? `Skipped by user: ${baseReason}`
          : "Excluded from this batch by operator.";

      const prevDiff =
        item.diffSummary && typeof item.diffSummary === "object"
          ? { ...(item.diffSummary as Record<string, unknown>) }
          : {};

      const nextDiff = {
        ...prevDiff,
        skipped: true,
        skipReason: isCascade
          ? "dependent_master_skipped"
          : baseReason || "user_excluded",
        skippedAt: now.toISOString(),
        skippedBy: input.userId,
        previousValidationStatus: item.validationStatus,
        previousReasonCode: item.reasonCode,
        previousReasonDetail: item.reasonDetail,
        previousResolution: item.resolution,
      };

      await tx
        .update(schema.bridgeSyncItem)
        .set({
          validationStatus: "noop",
          resolution: "manual_override",
          reasonCode: BRIDGE_SKIPPED_REASON_CODE,
          reasonDetail: detail,
          diffSummary: nextDiff,
          updatedAt: now,
        })
        .where(eq(schema.bridgeSyncItem.id, item.id));

      if (batch.importJobId) {
        await tx
          .update(schema.importStaging)
          .set({
            status: "quarantined",
            reasonCode: BRIDGE_SKIPPED_REASON_CODE,
            reasonDetail: detail,
            updatedAt: now,
          })
          .where(
            and(
              eq(schema.importStaging.jobId, batch.importJobId),
              eq(schema.importStaging.entity, item.entityType),
              or(
                eq(schema.importStaging.sourceGuid, item.tallyGuid),
                eq(schema.importStaging.sourceKey, item.tallyGuid),
              ),
            ),
          );
      }
    }

    const readiness = await recomputeAndUpdateBatchInTx(tx, batch, now);

    await recordAuditLogInTx(tx, {
      companyId: input.companyId,
      userId: input.userId,
      action: "bridge_items_skipped",
      entityType: "bridge_sync_batch",
      entityId: batch.id,
      changes: {
        mode: input.mode,
        skippedCount: allSkipped.length,
        dependentVouchersSkipped: dependentVouchers.length,
        batchStatus: readiness.nextBatchStatus,
      },
      createdAt: now,
    });

    return {
      ok: true,
      batchId: batch.id,
      skippedCount: allSkipped.length,
      restoredCount: 0,
      dependentVouchersSkipped: dependentVouchers.length,
      dependentVoucherNames: dependentVouchers.map((v) => v.sourceName),
      batchStatus: readiness.nextBatchStatus,
      validItems: readiness.validItems,
      quarantinedItems: readiness.quarantinedItems,
      conflictItems: readiness.conflictItems,
      noopItems: readiness.noopItems,
      skippedItems: readiness.skippedItems,
      warningItems: readiness.warningItems,
    };
  });
}
