import { and, eq, or, sql as drizzleSql } from "drizzle-orm";
import {
  createSql,
  recordAuditLogInTx,
  schema,
  withTenantTx,
} from "@indisoftpro/db";
import {
  parkOpeningDifferenceInSuspense,
  reverseVoucher,
  runImport,
} from "@indisoftpro/kernel";
import { assertAuthorized } from "../security/rbac";
import type { AiBatchAuditResult } from "./ai-auditor";
import {
  buildBatchValidationContextInTx,
  evaluateQuickFixPatchOnItem,
  recomputeAndUpdateBatchInTx,
  type QuickFixPatch,
} from "./batch-validation-ctx";
import {
  BRIDGE_SKIPPED_REASON_CODE,
  computeBatchReadinessFromRows,
  isBridgeItemSkipped,
} from "./integrity-guard";
import { purgeBridgeRawArtifactsInTx } from "./jobs";
import type { ValidationContext } from "./validator";

type DbSql = ReturnType<typeof createSql>;

export interface ApproveBridgeBatchResult {
  ok: true;
  batchId: string;
  alreadyCommitted: boolean;
  committedCount: number;
  quarantinedCount: number;
  rawPurged: boolean;
}

/**
 * Atomically approves and commits a staged `bridge_sync_batch` through `@indisoftpro/kernel`,
 * updates `bridge_entity_map` with GUID/AlterID mappings, and IMMEDIATELY purges raw XML artifacts.
 * Idempotent on double-approve. NEVER silently plugs opening balance differences (`OQ-06`).
 */
export async function approveBridgeBatch(input: {
  companyId: string;
  userId: string;
  role: string;
  batchId: string;
  skipInvalid?: boolean;
  sql?: DbSql;
}): Promise<ApproveBridgeBatchResult> {
  assertAuthorized(input.role, "voucher:post");
  const sql = input.sql ?? createSql();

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

    if (batch.status === "committed") {
      return {
        ok: true,
        batchId: batch.id,
        alreadyCommitted: true,
        committedCount: batch.validItems,
        quarantinedCount: batch.quarantinedItems,
        rawPurged: batch.rawPurgedAt !== null,
      };
    }

    if (batch.status === "undone") {
      throw new Error("Cannot approve a batch that has already been undone.");
    }

    const summaryObj = (batch.summary ?? {}) as Record<string, unknown>;
    const existingAiAudit = summaryObj.aiAudit as
      AiBatchAuditResult | undefined;

    if (!batch.importJobId) {
      throw new Error("Batch is missing backing import_job_id.");
    }

    const preBatchItems = await tx
      .select()
      .from(schema.bridgeSyncItem)
      .where(eq(schema.bridgeSyncItem.batchId, batch.id));

    const liveReadiness = computeBatchReadinessFromRows(
      preBatchItems,
      String(batch.openingDifference ?? "0.00"),
      batch.summary,
    );

    if (!input.skipInvalid) {
      if (
        liveReadiness.quarantinedItems > 0 ||
        liveReadiness.conflictItems > 0
      ) {
        throw new Error(
          `Batch has ${liveReadiness.quarantinedItems + liveReadiness.conflictItems} unresolved item(s). Fix or skip them before approving.`,
        );
      }
      if (liveReadiness.integrityReport.criticalFailures > 0) {
        throw new Error(
          `Batch has ${liveReadiness.integrityReport.criticalFailures} critical integrity failure(s). Resolve or skip them before approving.`,
        );
      }
      if (existingAiAudit?.status === "critical_anomalies") {
        throw new Error(
          `AI sanity auditor flagged critical anomalies (${existingAiAudit.summary}). Review them before approving or pass skipInvalid=true.`,
        );
      }
    }

    const preNow = new Date();
    for (const item of preBatchItems) {
      if (isBridgeItemSkipped(item)) {
        await tx
          .update(schema.importStaging)
          .set({
            status: "quarantined",
            reasonCode: BRIDGE_SKIPPED_REASON_CODE,
            reasonDetail: item.reasonDetail ?? "Excluded from batch",
            updatedAt: preNow,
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
        continue;
      }

      if (
        input.skipInvalid &&
        (item.validationStatus === "invalid" ||
          item.validationStatus === "conflict")
      ) {
        await tx
          .update(schema.importStaging)
          .set({
            status: "quarantined",
            reasonCode: item.reasonCode ?? "SKIPPED_INVALID",
            reasonDetail:
              item.reasonDetail ?? "Skipped during partial batch approve",
            updatedAt: preNow,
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
        continue;
      }

      if (item.resolution === "keep_coridawn") {
        await tx
          .update(schema.importStaging)
          .set({ status: "committed", updatedAt: preNow })
          .where(
            and(
              eq(schema.importStaging.jobId, batch.importJobId),
              eq(schema.importStaging.entity, item.entityType),
              eq(schema.importStaging.sourceGuid, item.tallyGuid),
            ),
          );
        continue;
      }

      if (
        item.operation === "cancel" &&
        item.entityType === "voucher" &&
        item.validationStatus === "valid"
      ) {
        const [mapped] = await tx
          .select()
          .from(schema.bridgeEntityMap)
          .where(
            and(
              eq(schema.bridgeEntityMap.companyId, input.companyId),
              eq(schema.bridgeEntityMap.entityType, "voucher"),
              eq(schema.bridgeEntityMap.tallyGuid, item.tallyGuid),
            ),
          )
          .limit(1);

        if (mapped) {
          await tx
            .update(schema.importStaging)
            .set({
              status: "committed",
              canonicalId: mapped.coridawnId,
              updatedAt: preNow,
            })
            .where(
              and(
                eq(schema.importStaging.jobId, batch.importJobId),
                eq(schema.importStaging.entity, "voucher"),
                eq(schema.importStaging.sourceGuid, item.tallyGuid),
              ),
            );

          const [existingV] = await tx
            .select({
              id: schema.voucher.id,
              status: schema.voucher.status,
            })
            .from(schema.voucher)
            .where(
              and(
                eq(schema.voucher.id, mapped.coridawnId),
                eq(schema.voucher.companyId, input.companyId),
              ),
            )
            .limit(1);

          if (existingV?.status === "posted") {
            const existingRev = await tx
              .select({ id: schema.voucher.id })
              .from(schema.voucher)
              .where(
                and(
                  eq(schema.voucher.companyId, input.companyId),
                  eq(schema.voucher.referenceId, existingV.id),
                ),
              )
              .limit(1);

            if (existingRev.length === 0) {
              const rev = await reverseVoucher(
                tx,
                input.companyId,
                input.userId,
                existingV.id,
                "Cancelled in desktop accounting software",
              );
              await tx
                .update(schema.bridgeSyncItem)
                .set({
                  kernelEntityId: existingV.id,
                  reversalVoucherId: rev.reversalVoucher.id,
                  updatedAt: preNow,
                })
                .where(eq(schema.bridgeSyncItem.id, item.id));
            }
          }
        }
      }
    }

    // Kernel commit WITHOUT silent autoBalanceOpening (OQ-06)
    const runResult = await runImport(tx, {
      jobId: batch.importJobId,
      userId: input.userId,
      companyId: input.companyId,
    });

    const stagedCommitted = await tx
      .select()
      .from(schema.importStaging)
      .where(eq(schema.importStaging.jobId, batch.importJobId));

    const canonicalByEntityGuid = new Map<string, string>();
    for (const s of stagedCommitted) {
      if (s.status === "committed" && s.canonicalId) {
        const key = `${s.entity}:${(s.sourceGuid ?? s.sourceKey).trim()}`;
        canonicalByEntityGuid.set(key, s.canonicalId);
      }
    }

    const batchItems = await tx
      .select()
      .from(schema.bridgeSyncItem)
      .where(eq(schema.bridgeSyncItem.batchId, batch.id));

    let committedCount = 0;
    const now = new Date();

    for (const item of batchItems) {
      if (
        isBridgeItemSkipped(item) ||
        item.validationStatus === "invalid" ||
        item.validationStatus === "conflict"
      ) {
        continue;
      }
      const canonicalId =
        canonicalByEntityGuid.get(`${item.entityType}:${item.tallyGuid}`) ??
        item.kernelEntityId;

      if (canonicalId) {
        await tx
          .update(schema.bridgeSyncItem)
          .set({
            kernelEntityId: canonicalId,
            resolution: "approved",
            updatedAt: now,
          })
          .where(eq(schema.bridgeSyncItem.id, item.id));

        await tx
          .insert(schema.bridgeEntityMap)
          .values({
            companyId: input.companyId,
            entityType: item.entityType,
            tallyGuid: item.tallyGuid,
            tallyAlterId: item.tallyAlterId ?? 0,
            coridawnId: canonicalId,
            lastPayloadHash: item.payloadHash,
            lastSyncedAt: now,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: [
              schema.bridgeEntityMap.companyId,
              schema.bridgeEntityMap.entityType,
              schema.bridgeEntityMap.tallyGuid,
            ],
            set: {
              tallyAlterId: item.tallyAlterId ?? 0,
              coridawnId: canonicalId,
              lastPayloadHash: item.payloadHash,
              lastSyncedAt: now,
              isDeletedInTally: item.operation === "delete",
              updatedAt: now,
            },
          });

        if (item.validationStatus === "valid") {
          committedCount++;
        }
      }
    }

    // Tightening: purge raw XML artifacts immediately after successful commit
    await purgeBridgeRawArtifactsInTx(tx, {
      companyId: input.companyId,
      jobId: batch.jobId,
      importJobId: batch.importJobId,
      batchId: batch.id,
    });

    await tx
      .update(schema.bridgeSyncBatch)
      .set({
        status: "committed",
        approvedBy: input.userId,
        approvedAt: now,
        updatedAt: now,
      })
      .where(eq(schema.bridgeSyncBatch.id, batch.id));

    await tx
      .update(schema.bridgeSyncJob)
      .set({ status: "committed", updatedAt: now })
      .where(eq(schema.bridgeSyncJob.id, batch.jobId));

    await recordAuditLogInTx(tx, {
      companyId: input.companyId,
      userId: input.userId,
      action: "bridge_batch_approved",
      entityType: "bridge_sync_batch",
      entityId: batch.id,
      changes: {
        committedCount,
        quarantined: runResult.quarantined,
        openingDifference: batch.openingDifference,
      },
      createdAt: now,
    });

    return {
      ok: true,
      batchId: batch.id,
      alreadyCommitted: false,
      committedCount,
      quarantinedCount: runResult.quarantined,
      rawPurged: true,
    };
  });
}

/**
 * Explicit user-triggered Suspense action (`OQ-06` / `UR-006`) after review of
 * Trial Balance opening balance difference.
 */
export async function parkBatchOpeningDifferenceInSuspense(input: {
  companyId: string;
  userId: string;
  role: string;
  batchId?: string;
  sql?: DbSql;
}) {
  assertAuthorized(input.role, "voucher:post");
  const sql = input.sql ?? createSql();

  return withTenantTx(sql, input.companyId, input.userId, async (tx) => {
    let importJobId: string | null = null;
    if (input.batchId) {
      const [b] = await tx
        .select({ importJobId: schema.bridgeSyncBatch.importJobId })
        .from(schema.bridgeSyncBatch)
        .where(eq(schema.bridgeSyncBatch.id, input.batchId))
        .limit(1);
      importJobId = b?.importJobId ?? null;
    }

    const res = await parkOpeningDifferenceInSuspense(tx, {
      companyId: input.companyId,
      userId: input.userId,
      jobId: importJobId,
    });

    await recordAuditLogInTx(tx, {
      companyId: input.companyId,
      userId: input.userId,
      action: "bridge_opening_diff_parked_suspense",
      entityType: "bridge_sync_batch",
      entityId: input.batchId ?? input.companyId,
      changes: res,
    });

    return res;
  });
}

/**
 * Core transactional quick-fix helper shared by single-item quick fix and bulk AI apply.
 */
export async function applyQuickFixPatchInTx(
  tx: Parameters<Parameters<typeof withTenantTx>[3]>[0],
  input: {
    companyId: string;
    userId: string;
    item: typeof schema.bridgeSyncItem.$inferSelect;
    batch: typeof schema.bridgeSyncBatch.$inferSelect;
    patch: QuickFixPatch;
    ctx?: ValidationContext;
    allBatchItems?: Array<typeof schema.bridgeSyncItem.$inferSelect>;
  },
): Promise<{
  itemId: string;
  validationStatus: "valid" | "invalid" | "conflict" | "noop";
  reasonCode: string | null;
  reasonDetail: string | null;
  mergedPayload: Record<string, unknown>;
}> {
  const { item, batch, patch } = input;
  const allItems =
    input.allBatchItems ??
    (await tx
      .select()
      .from(schema.bridgeSyncItem)
      .where(eq(schema.bridgeSyncItem.batchId, batch.id)));
  const ctx =
    input.ctx ??
    (await buildBatchValidationContextInTx(tx, input.companyId, allItems));

  const { mergedPayload, outcome, requiredRoundOffLedger } =
    evaluateQuickFixPatchOnItem(item, patch, ctx);
  const now = new Date();

  const addedGroups = new Set<string>();
  const addedLedgers = new Set<string>();

  const ensureSyntheticMaster = async (
    entityType: "account_group" | "account",
    name: string,
    parentName: string,
  ) => {
    const cleanKey = name.trim().toLowerCase();
    if (
      entityType === "account_group" &&
      (ctx.knownGroupNames.has(cleanKey) || addedGroups.has(cleanKey))
    ) {
      return;
    }
    if (
      entityType === "account" &&
      (ctx.knownLedgerNames.has(cleanKey) || addedLedgers.has(cleanKey))
    ) {
      return;
    }
    const guid = `coridawn-autofix-${entityType}-${cleanKey.replace(/[^a-z0-9]+/g, "-")}`;
    const payload =
      entityType === "account_group"
        ? { name, parent: parentName, isGroup: true }
        : { name, parent: parentName, openingBalance: "0.00" };
    await tx.insert(schema.bridgeSyncItem).values({
      companyId: input.companyId,
      batchId: batch.id,
      entityType,
      tallyGuid: guid,
      tallyAlterId: 0,
      sourceName: name,
      operation: "create",
      validationStatus: "valid",
      resolution: "manual_override",
      amount: "0.00",
      payloadHash: `autofix:${guid}`,
      stagedPayload: payload,
      createdAt: now,
      updatedAt: now,
    });
    if (batch.importJobId) {
      await tx.insert(schema.importStaging).values({
        jobId: batch.importJobId,
        userId: input.userId,
        companyId: input.companyId,
        entity: entityType,
        sourceKey: guid,
        sourceGuid: guid,
        sourceName: name,
        payload,
        payloadHash: `autofix:${guid}`,
        status: "staged",
      });
    }
    if (entityType === "account_group") addedGroups.add(cleanKey);
    else addedLedgers.add(cleanKey);
  };

  if (
    patch.autoCreateMaster &&
    item.entityType === "account" &&
    typeof mergedPayload.parent === "string" &&
    mergedPayload.parent.trim()
  ) {
    const parentGroup = mergedPayload.parent.trim();
    const partyParent =
      String(mergedPayload.partyType ?? "").toLowerCase() === "debtor"
        ? "Sundry Debtors"
        : String(mergedPayload.partyType ?? "").toLowerCase() === "creditor"
          ? "Sundry Creditors"
          : "Primary";
    await ensureSyntheticMaster("account_group", parentGroup, partyParent);
  }

  if (requiredRoundOffLedger) {
    await ensureSyntheticMaster(
      "account",
      requiredRoundOffLedger,
      "Indirect Expenses",
    );
  }

  const prevDiff =
    item.diffSummary && typeof item.diffSummary === "object"
      ? { ...(item.diffSummary as Record<string, unknown>) }
      : {};
  delete prevDiff.skipped;
  delete prevDiff.skipReason;

  await tx
    .update(schema.bridgeSyncItem)
    .set({
      stagedPayload: mergedPayload,
      validationStatus: outcome.validationStatus,
      reasonCode: outcome.reasonCode,
      reasonDetail: outcome.reasonDetail,
      resolution: "manual_override",
      amount: outcome.amount,
      diffSummary: prevDiff,
      updatedAt: now,
    })
    .where(eq(schema.bridgeSyncItem.id, item.id));

  if (batch.importJobId) {
    await tx
      .update(schema.importStaging)
      .set({
        payload: mergedPayload,
        status: "staged",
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

  return {
    itemId: item.id,
    validationStatus: outcome.validationStatus,
    reasonCode: outcome.reasonCode,
    reasonDetail: outcome.reasonDetail,
    mergedPayload,
  };
}

/**
 * Applies a 1-click inline fix to a staged `bridge_sync_item` (and backing `import_staging` row)
 * and re-evaluates batch readiness.
 */
export async function applyQuickFixToBatchItem(input: {
  companyId: string;
  userId: string;
  role: string;
  itemId: string;
  patch: QuickFixPatch;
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
    if (!item) throw new Error("Batch item not found.");

    const [batch] = await tx
      .select()
      .from(schema.bridgeSyncBatch)
      .where(eq(schema.bridgeSyncBatch.id, item.batchId))
      .for("update");
    if (!batch || batch.status === "committed" || batch.status === "undone") {
      throw new Error("Batch is no longer editable.");
    }

    const res = await applyQuickFixPatchInTx(tx, {
      companyId: input.companyId,
      userId: input.userId,
      item,
      batch,
      patch: input.patch,
    });

    const readiness = await recomputeAndUpdateBatchInTx(tx, batch, new Date());

    return {
      itemId: res.itemId,
      validationStatus: res.validationStatus,
      batchStatus: readiness.nextBatchStatus,
    };
  });
}
