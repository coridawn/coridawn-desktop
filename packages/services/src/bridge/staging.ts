import { createHash } from "node:crypto";
import Decimal from "decimal.js";
import { and, eq, sql as drizzleSql } from "drizzle-orm";
import { createSql, schema, withTenantTx } from "@indisoftpro/db";
import { stageTallyBundle, stageTallyXml } from "@indisoftpro/kernel";
import { GST_POS_STATES } from "@indisoftpro/tax";
import { emitNotificationEventInTx } from "../notifications/events";
import {
  isAiAuditorConfigured,
  runAiBatchSanityAudit,
  type AiBatchAuditResult,
} from "./ai-auditor";
import { isDualModifiedConflict, loadCoridawnUpdatedAtMapInTx } from "./diff";
import {
  buildBatchReconciliationReport,
  type BatchReconciliationReport,
} from "./integrity-guard";
import { readJobArtifactsInTx } from "./jobs";
import {
  computeOpeningBalanceDifference,
  validateBridgeStageItem,
  type ValidationContext,
} from "./validator";

type DbSql = ReturnType<typeof createSql>;

const MASTER_ENTITY_ORDER = [
  "account_group",
  "account",
  "unit",
  "stock_group",
  "stock_category",
  "godown",
  "cost_centre",
  "currency",
  "voucher_type",
  "stock_item",
  "price_list",
] as const;

const STATE_NAME_TO_CODE = new Map(
  GST_POS_STATES.map((s) => [s.name.toLowerCase(), s.code]),
);

function norm(s: unknown): string {
  return typeof s === "string"
    ? s.trim().replace(/\s+/g, " ").toLowerCase()
    : "";
}

function stableHash(obj: unknown): string {
  return createHash("sha256").update(JSON.stringify(obj)).digest("hex");
}

function parseOptionalAlterId(payload: Record<string, unknown>): number | null {
  const rawObj =
    payload.raw && typeof payload.raw === "object"
      ? (payload.raw as Record<string, unknown>)
      : null;
  const raw = payload.alterId ?? payload.alterid ?? rawObj?.ALTERID;
  if (typeof raw === "number" && Number.isFinite(raw)) return Math.trunc(raw);
  if (typeof raw === "string" && /^\d+$/.test(raw.trim())) {
    return Number.parseInt(raw.trim(), 10);
  }
  return null;
}

function parseOptionalRemoteId(
  payload: Record<string, unknown>,
): string | null {
  const rawObj =
    payload.raw && typeof payload.raw === "object"
      ? (payload.raw as Record<string, unknown>)
      : null;
  const raw = payload.remoteId ?? rawObj?.REMOTEID;
  if (typeof raw === "string" && raw.trim().length > 0) {
    return raw.trim();
  }
  return null;
}

export interface CompleteBridgeSyncResult {
  batchId: string;
  importJobId: string;
  status: "ready_for_approval" | "needs_fixes";
  totalItems: number;
  validItems: number;
  quarantinedItems: number;
  noopItems: number;
  conflictItems: number;
  totalVoucherValue: string;
  openingDifference: string;
  integrityReport?: BatchReconciliationReport;
  aiAudit?: AiBatchAuditResult;
}

export function isBridgeV2UnifiedOnboardingEnabled(): boolean {
  const raw = process.env.BRIDGE_V2_UNIFIED_ONBOARDING?.trim().toLowerCase();
  return raw !== "false" && raw !== "0" && raw !== "off";
}

export interface CreateBridgeBatchFromStagedImportInput {
  companyId: string;
  userId: string;
  importJobId: string;
  bridgeJobId?: string;
  sourceKind?: "initial" | "incremental";
  cursorAfter?: number | null;
  committed?: boolean;
  emitNotification?: boolean;
}

export interface CreateBridgeBatchFromStagedImportResult extends CompleteBridgeSyncResult {
  bridgeJobId: string;
}

type DbTx = Parameters<Parameters<typeof withTenantTx>[3]>[0];

/**
 * Shared BridgeSyncEngine core: reads `import_staging` rows for `importJobId`,
 * runs all 14 validation rules + `bridge_entity_map` diff, and writes the
 * canonical `bridge_sync_batch` and `bridge_sync_item` records.
 */
export async function createBridgeBatchFromStagedImportInTx(
  tx: DbTx,
  input: CreateBridgeBatchFromStagedImportInput,
): Promise<CreateBridgeBatchFromStagedImportResult> {
  const now = new Date();
  let bridgeJobId = input.bridgeJobId;
  if (!bridgeJobId) {
    const [createdJob] = await tx
      .insert(schema.bridgeSyncJob)
      .values({
        companyId: input.companyId,
        kind: input.sourceKind ?? "initial",
        status: input.committed ? "committed" : "staged",
        requestedBy: input.userId,
        cursorAfter: input.cursorAfter ?? null,
        completedAt: now,
      })
      .returning({ id: schema.bridgeSyncJob.id });
    bridgeJobId = createdJob!.id;
  }

  // Build company validation context combining existing DB rows + incoming staged masters
  const [companyRow] = await tx
    .select({ booksBeginDate: schema.company.booksBeginDate })
    .from(schema.company)
    .where(eq(schema.company.id, input.companyId))
    .limit(1);

  const dbGroups = (await tx.execute(drizzleSql`
    SELECT id::text, name, parent_id::text AS "parentId", reserved_key AS "reservedKey"
    FROM account_group WHERE company_id = ${input.companyId} AND archived_at IS NULL
  `)) as Array<{
    id: string;
    name: string;
    parentId: string | null;
    reservedKey: string | null;
  }>;

  const dbLedgers = (await tx.execute(drizzleSql`
    SELECT name, opening_balance::text AS "openingBalance", opening_balance_type AS "openingBalanceType"
    FROM account WHERE company_id = ${input.companyId} AND is_archived = false
  `)) as Array<{
    name: string;
    openingBalance: string;
    openingBalanceType: "Dr" | "Cr" | null;
  }>;

  const dbStockItems = (await tx.execute(drizzleSql`
    SELECT name FROM stock_item WHERE company_id = ${input.companyId} AND is_active = true
  `)) as Array<{ name: string }>;

  const stagedRows = await tx
    .select()
    .from(schema.importStaging)
    .where(eq(schema.importStaging.jobId, input.importJobId));

  const existingMapRows = await tx
    .select()
    .from(schema.bridgeEntityMap)
    .where(eq(schema.bridgeEntityMap.companyId, input.companyId));
  const mapByEntityGuid = new Map(
    existingMapRows.map((m) => [`${m.entityType}:${m.tallyGuid}`, m]),
  );
  const mapByRemoteId = new Map(
    existingMapRows
      .filter((m) => Boolean(m.tallyRemoteId))
      .map((m) => [`${m.entityType}:${m.tallyRemoteId}`, m]),
  );

  const knownGroupNames = new Set(dbGroups.map((g) => norm(g.name)));
  for (const g of [
    "branch/divisions",
    "capital account",
    "current assets",
    "current liabilities",
    "direct expenses",
    "direct incomes",
    "fixed assets",
    "indirect expenses",
    "indirect incomes",
    "investments",
    "loans (liability)",
    "misc. expenses (asset)",
    "purchase accounts",
    "sales accounts",
    "suspense a/c",
    "bank accounts",
    "bank od a/c",
    "cash-in-hand",
    "deposits (asset)",
    "duties & taxes",
    "loans & advances (asset)",
    "provisions",
    "reserves & surplus",
    "secured loans",
    "stock-in-hand",
    "sundry creditors",
    "sundry debtors",
    "unsecured loans",
  ]) {
    knownGroupNames.add(g);
  }

  const debtorGroupNames = new Set<string>(["sundry debtors"]);
  const creditorGroupNames = new Set<string>(["sundry creditors"]);
  const groupById = new Map(dbGroups.map((g) => [g.id, g]));
  for (const g of dbGroups) {
    let cur: (typeof dbGroups)[number] | undefined = g;
    const seen = new Set<string>();
    while (cur && !seen.has(cur.id)) {
      seen.add(cur.id);
      if (cur.reservedKey === "sundry_debtors") {
        debtorGroupNames.add(norm(g.name));
      }
      if (cur.reservedKey === "sundry_creditors") {
        creditorGroupNames.add(norm(g.name));
      }
      cur = cur.parentId ? groupById.get(cur.parentId) : undefined;
    }
  }

  const knownLedgerNames = new Set(dbLedgers.map((l) => norm(l.name)));
  const knownStockItemNames = new Set(dbStockItems.map((s) => norm(s.name)));

  const stagedGroups: Array<{ name: string; parent: string }> = [];
  for (const r of stagedRows) {
    const payload = (r.payload ?? {}) as Record<string, unknown>;
    if (r.entity === "account_group") {
      const grpName = norm(r.sourceName ?? payload.name);
      if (grpName) {
        knownGroupNames.add(grpName);
        stagedGroups.push({
          name: grpName,
          parent: norm(payload.parent),
        });
      }
    } else if (r.entity === "account") {
      knownLedgerNames.add(norm(r.sourceName ?? payload.name));
    } else if (r.entity === "stock_item") {
      knownStockItemNames.add(norm(r.sourceName ?? payload.name));
    }
  }

  // Propagate Sundry Debtors / Creditors hierarchy across multi-level in-batch
  // custom groups regardless of XML element order.
  let changed = true;
  while (changed) {
    changed = false;
    for (const g of stagedGroups) {
      if (debtorGroupNames.has(g.parent) && !debtorGroupNames.has(g.name)) {
        debtorGroupNames.add(g.name);
        changed = true;
      }
      if (creditorGroupNames.has(g.parent) && !creditorGroupNames.has(g.name)) {
        creditorGroupNames.add(g.name);
        changed = true;
      }
    }
  }

  const ctx: ValidationContext = {
    knownGroupNames,
    debtorGroupNames,
    creditorGroupNames,
    knownLedgerNames,
    knownStockItemNames,
    booksBeginDate: companyRow?.booksBeginDate
      ? String(companyRow.booksBeginDate).slice(0, 10)
      : null,
  };

  const orderIdx = new Map<string, number>(
    MASTER_ENTITY_ORDER.map((e, i) => [e, i]),
  );
  const orderedStaged = [...stagedRows].sort(
    (a, b) => (orderIdx.get(a.entity) ?? 99) - (orderIdx.get(b.entity) ?? 99),
  );

  const [batch] = await tx
    .insert(schema.bridgeSyncBatch)
    .values({
      companyId: input.companyId,
      jobId: bridgeJobId,
      importJobId: input.importJobId,
      status: "validating",
    })
    .returning();

  let validItems = 0;
  let quarantinedItems = 0;
  let noopItems = 0;
  let conflictItems = 0;
  let totalVoucherValue = new Decimal("0");

  const stagedLedgersForParity: Array<{
    openingBalance?: string | null;
    openingBalanceType?: "Dr" | "Cr" | null;
  }> = [...dbLedgers];

  const itemsToInsert: Array<typeof schema.bridgeSyncItem.$inferInsert> = [];
  const entityMapUpserts: Array<{
    entityType: string;
    tallyGuid: string;
    tallyAlterId: number;
    coridawnId: string;
    payloadHash: string;
  }> = [];

  const coridawnUpdatedMap = await loadCoridawnUpdatedAtMapInTx(
    tx,
    input.companyId,
    existingMapRows,
  );

  for (const r of orderedStaged) {
    const payload = (r.payload ?? {}) as Record<string, unknown>;
    const guid = (r.sourceGuid ?? r.sourceKey).trim();
    const sourceName = (
      r.sourceName ??
      (typeof payload.name === "string" ? payload.name : "") ??
      r.sourceKey
    ).trim();

    const remoteId = parseOptionalRemoteId(payload);
    const alterId = parseOptionalAlterId(payload);
    const mapKey = `${r.entity}:${guid}`;
    const existing =
      mapByEntityGuid.get(mapKey) ??
      (remoteId ? mapByRemoteId.get(`${r.entity}:${remoteId}`) : undefined);
    const hash = stableHash(payload);

    // Loop prevention (B6): records pushed from Coridawn carry REMOTEID="CORIDAWN_REF:<uuid>".
    // When Tally echoes them back with no newer external AlterID, classify as noop (0 duplicates).
    const isEchoedWriteback =
      Boolean(remoteId?.startsWith("CORIDAWN_REF:")) &&
      Boolean(existing) &&
      (alterId === null ||
        existing!.tallyAlterId === 0 ||
        alterId <= existing!.tallyAlterId);

    let operation: "create" | "update" | "cancel" | "delete" | "noop" =
      "create";
    if (isEchoedWriteback) {
      operation = "noop";
    } else if (payload.isCancelled === true) {
      operation = "cancel";
    } else if (existing) {
      operation = existing.lastPayloadHash === hash ? "noop" : "update";
    }

    if (r.entity === "account") {
      const stName = norm(payload.stateName);
      if (stName && !payload.stateCode && STATE_NAME_TO_CODE.has(stName)) {
        payload.stateCode = STATE_NAME_TO_CODE.get(stName);
      }
      if (
        payload.openingBalance !== undefined &&
        payload.openingBalance !== null
      ) {
        stagedLedgersForParity.push({
          openingBalance: String(payload.openingBalance),
        });
      }
    }

    const conflict = existing
      ? isDualModifiedConflict({
          mapEntry: existing,
          incomingPayloadHash: hash,
          coridawnUpdatedAt:
            coridawnUpdatedMap.get(
              `${existing.entityType}:${existing.coridawnId}`,
            ) ?? null,
        })
      : false;

    const outcome = validateBridgeStageItem(
      {
        entityType: r.entity,
        sourceName,
        operation,
        conflict,
        payload,
      },
      ctx,
    );

    if (outcome.validationStatus === "noop") noopItems++;
    else if (outcome.validationStatus === "conflict") conflictItems++;
    else if (outcome.validationStatus === "invalid") quarantinedItems++;
    else validItems++;

    if (r.entity === "voucher" && outcome.validationStatus !== "noop") {
      totalVoucherValue = totalVoucherValue.plus(new Decimal(outcome.amount));
    }

    const canonicalId =
      input.committed && r.status === "committed" ? r.canonicalId : null;

    itemsToInsert.push({
      companyId: input.companyId,
      batchId: batch!.id,
      entityType: r.entity,
      tallyGuid: guid,
      tallyAlterId: alterId,
      sourceName: sourceName || guid,
      operation,
      validationStatus: outcome.validationStatus,
      reasonCode: outcome.reasonCode,
      reasonDetail: outcome.reasonDetail,
      resolution:
        outcome.validationStatus === "noop" || canonicalId
          ? "approved"
          : "pending",
      kernelEntityId: canonicalId,
      amount: outcome.amount,
      payloadHash: hash,
      stagedPayload: payload,
    });

    if (canonicalId) {
      entityMapUpserts.push({
        entityType: r.entity,
        tallyGuid: guid,
        tallyAlterId: alterId ?? 0,
        coridawnId: canonicalId,
        payloadHash: hash,
      });
    }
  }

  if (itemsToInsert.length > 0) {
    await tx.insert(schema.bridgeSyncItem).values(itemsToInsert);
  }

  for (const m of entityMapUpserts) {
    await tx
      .insert(schema.bridgeEntityMap)
      .values({
        companyId: input.companyId,
        entityType: m.entityType,
        tallyGuid: m.tallyGuid,
        tallyAlterId: m.tallyAlterId,
        coridawnId: m.coridawnId,
        lastPayloadHash: m.payloadHash,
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
          tallyAlterId: m.tallyAlterId,
          coridawnId: m.coridawnId,
          lastPayloadHash: m.payloadHash,
          lastSyncedAt: now,
          updatedAt: now,
        },
      });
  }

  const openingDifference = computeOpeningBalanceDifference(
    stagedLedgersForParity,
  );
  const integrityReport = buildBatchReconciliationReport(
    itemsToInsert,
    openingDifference,
  );
  const aiAudit: AiBatchAuditResult = {
    status: "skipped_unconfigured",
    confidence: 0,
    summary: isAiAuditorConfigured()
      ? "AI sanity audit queued."
      : "AI sanity auditor skipped (no AI provider key configured); Tier 1 deterministic guardrails enforced.",
    findings: [],
  };
  const reviewStatus: "ready_for_approval" | "needs_fixes" =
    quarantinedItems > 0 ||
    conflictItems > 0 ||
    integrityReport.criticalFailures > 0
      ? "needs_fixes"
      : "ready_for_approval";
  const persistedBatchStatus = input.committed ? "committed" : reviewStatus;

  const summaryPayload = {
    byEntity: MASTER_ENTITY_ORDER.concat(["voucher" as never]).reduce<
      Record<string, number>
    >((acc, ent) => {
      const count = itemsToInsert.filter((i) => i.entityType === ent).length;
      if (count > 0) acc[ent] = count;
      return acc;
    }, {}),
    integrityReport,
    aiAudit,
  };

  await tx
    .update(schema.bridgeSyncBatch)
    .set({
      status: persistedBatchStatus,
      totalItems: itemsToInsert.length,
      validItems,
      quarantinedItems,
      noopItems,
      conflictItems,
      totalVoucherValue: totalVoucherValue.toFixed(2),
      openingDifference,
      approvedBy: input.committed ? input.userId : null,
      approvedAt: input.committed ? now : null,
      summary: summaryPayload,
      updatedAt: now,
    })
    .where(eq(schema.bridgeSyncBatch.id, batch!.id));

  if (input.bridgeJobId) {
    await tx
      .update(schema.bridgeSyncJob)
      .set({
        status: input.committed ? "committed" : "staged",
        cursorAfter: input.cursorAfter ?? null,
        completedAt: now,
        updatedAt: now,
      })
      .where(eq(schema.bridgeSyncJob.id, input.bridgeJobId));
  }

  if (input.emitNotification !== false && !input.committed) {
    await emitNotificationEventInTx(tx, {
      companyId: input.companyId,
      actorUserId: input.userId,
      eventType:
        reviewStatus === "ready_for_approval"
          ? "bridge.batch.ready"
          : "bridge.batch.needs_fixes",
      category: reviewStatus === "ready_for_approval" ? "approvals" : "system",
      severity: reviewStatus === "ready_for_approval" ? "info" : "warning",
      title:
        reviewStatus === "ready_for_approval"
          ? "Desktop Bridge sync ready for approval"
          : "Desktop Bridge sync needs review",
      body: `${itemsToInsert.length} staged record(s); ${quarantinedItems + conflictItems} need fixes before posting.`,
      link: "/settings/bridge",
      entityType: "bridge_sync_batch",
      entityId: batch!.id,
      dedupeKey: `bridge_batch_staged:${batch!.id}`,
      targetMinRole: "admin",
    });
  }

  return {
    bridgeJobId,
    batchId: batch!.id,
    importJobId: input.importJobId,
    status: reviewStatus,
    totalItems: itemsToInsert.length,
    validItems,
    quarantinedItems,
    noopItems,
    conflictItems,
    totalVoucherValue: totalVoucherValue.toFixed(2),
    openingDifference,
    integrityReport,
    aiAudit,
  };
}

/**
 * Stages uploaded Tally XML chunks through `@indisoftpro/kernel`'s parser into
 * `import_staging`, diffs against `bridge_entity_map`, validates all rules, and
 * emits a previewable `bridge_sync_batch` + `bridge_sync_item` set.
 * ZERO accounting tables (`account`, `voucher`, `stock_item`) are touched here.
 */
export async function completeBridgeSyncJob(input: {
  companyId: string;
  userId: string;
  jobId: string;
  cursorAfter?: number | null;
  xmlBlobs?: Array<{ entity?: string; xml: string }>;
  sql?: DbSql;
}): Promise<CompleteBridgeSyncResult> {
  const sql = input.sql ?? createSql();

  const txResult = await withTenantTx(
    sql,
    input.companyId,
    input.userId,
    async (tx) => {
      const [job] = await tx
        .select()
        .from(schema.bridgeSyncJob)
        .where(
          and(
            eq(schema.bridgeSyncJob.id, input.jobId),
            eq(schema.bridgeSyncJob.companyId, input.companyId),
          ),
        )
        .for("update");

      if (!job) {
        throw new Error("Bridge sync job not found.");
      }

      const artifacts = input.xmlBlobs?.length
        ? input.xmlBlobs.map((b, idx) => ({
            entity: b.entity ?? "bundle",
            chunkIndex: idx,
            content: b.xml,
          }))
        : await readJobArtifactsInTx(tx, input.companyId, input.jobId);

      const expiresAt = new Date(Date.now() + 7 * 24 * 3600 * 1000);
      const [impJob] = await tx
        .insert(schema.importJob)
        .values({
          userId: input.userId,
          companyId: input.companyId,
          sourceType: "tally_bridge",
          status: "pending",
          stage: "staging",
          expiresAt,
        })
        .returning({ id: schema.importJob.id });

      // Sort masters before vouchers before parsing so stageTallyXml dependencies order cleanly
      const sorted = [...artifacts].sort((a, b) => {
        const aV = a.entity === "voucher" ? 1 : 0;
        const bV = b.entity === "voucher" ? 1 : 0;
        return aV - bV || a.chunkIndex - b.chunkIndex;
      });

      for (const part of sorted) {
        if (part.entity === "bundle") {
          await stageTallyBundle(tx, {
            jobId: impJob!.id,
            userId: input.userId,
            companyId: input.companyId,
            xml: part.content,
            sequence: part.chunkIndex,
          });
        } else {
          await stageTallyXml(tx, {
            jobId: impJob!.id,
            userId: input.userId,
            companyId: input.companyId,
            entityHint: part.entity,
            xml: part.content,
            sequence: part.chunkIndex,
          });
        }
      }

      const res = await createBridgeBatchFromStagedImportInTx(tx, {
        companyId: input.companyId,
        userId: input.userId,
        importJobId: impJob!.id,
        bridgeJobId: input.jobId,
        cursorAfter: input.cursorAfter ?? null,
        committed: false,
        emitNotification: true,
      });

      const stagedItems = isAiAuditorConfigured()
        ? await tx
            .select({
              entityType: schema.bridgeSyncItem.entityType,
              stagedPayload: schema.bridgeSyncItem.stagedPayload,
            })
            .from(schema.bridgeSyncItem)
            .where(eq(schema.bridgeSyncItem.batchId, res.batchId))
        : [];

      return { res, stagedItems };
    },
  );

  if (isAiAuditorConfigured() && txResult.res.integrityReport) {
    const aiAudit = await runAiBatchSanityAudit({
      report: txResult.res.integrityReport,
      items: txResult.stagedItems.map((i) => ({
        entityType: i.entityType,
        stagedPayload: (i.stagedPayload as Record<string, unknown>) ?? {},
      })),
    });

    await withTenantTx(sql, input.companyId, input.userId, async (tx) => {
      const [row] = await tx
        .select({
          summary: schema.bridgeSyncBatch.summary,
          status: schema.bridgeSyncBatch.status,
        })
        .from(schema.bridgeSyncBatch)
        .where(eq(schema.bridgeSyncBatch.id, txResult.res.batchId))
        .limit(1);
      const curSummary = (row?.summary as Record<string, unknown>) ?? {};
      const nextStatus =
        aiAudit.status === "critical_anomalies" &&
        row?.status === "ready_for_approval"
          ? "needs_fixes"
          : (row?.status ?? txResult.res.status);
      await tx
        .update(schema.bridgeSyncBatch)
        .set({
          status: nextStatus,
          summary: { ...curSummary, aiAudit },
          updatedAt: new Date(),
        })
        .where(eq(schema.bridgeSyncBatch.id, txResult.res.batchId));
    });

    return {
      ...txResult.res,
      status:
        aiAudit.status === "critical_anomalies"
          ? "needs_fixes"
          : txResult.res.status,
      aiAudit,
    };
  }

  return txResult.res;
}
