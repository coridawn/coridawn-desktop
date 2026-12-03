import {
  and,
  asc,
  desc,
  eq,
  inArray,
  ne,
  sql as drizzleSql,
} from "drizzle-orm";
import { createSql, schema, withTenantTx } from "@indisoftpro/db";
import { isBridgeWritebackEnabled } from "../tally/xml-export";
import type { AiBatchAuditResult } from "./ai-auditor";
import { listBridgeDevices, type BridgeDeviceSummary } from "./devices";
import type { BatchReconciliationReport } from "./integrity-guard";
import {
  getOrCreateBridgeSettings,
  type BridgeCompanySettingsView,
} from "./jobs";
import {
  listBridgeWritebackItems,
  type BridgeWritebackItemView,
} from "./writeback";

type DbSql = ReturnType<typeof createSql>;

export interface BridgeBatchItemView {
  id: string;
  entityType: string;
  tallyGuid: string;
  tallyAlterId: number | null;
  sourceName: string;
  operation: string;
  validationStatus: string;
  reasonCode: string | null;
  reasonDetail: string | null;
  resolution: string;
  amount: string;
  stagedPayload: Record<string, unknown>;
}

export interface BridgeBatchView {
  id: string;
  jobId: string;
  status: string;
  approvalModeApplied: string;
  totalItems: number;
  validItems: number;
  quarantinedItems: number;
  noopItems: number;
  conflictItems: number;
  totalVoucherValue: string;
  openingDifference: string;
  rawPurgedAt: string | null;
  approvedAt: string | null;
  undoneAt: string | null;
  createdAt: string;
  integrityReport: BatchReconciliationReport | null;
  aiAudit: AiBatchAuditResult | null;
  items: BridgeBatchItemView[];
}

export interface BridgeStatusSnapshot {
  devices: BridgeDeviceSummary[];
  settings: BridgeCompanySettingsView;
  batches: BridgeBatchView[];
  counts: {
    onlineDevices: number;
    offlineDevices: number;
    wrongCompanyDevices: number;
    pendingBatches: number;
    quarantinedItems: number;
  };
  lastSeenAt: string | null;
  lastSyncedAt: string | null;
  writebackFeatureEnabled: boolean;
  writebackItems: BridgeWritebackItemView[];
}

export async function getBridgeStatusSnapshot(
  companyId: string,
  userId: string,
  sqlInstance?: DbSql,
): Promise<BridgeStatusSnapshot> {
  const sql = sqlInstance ?? createSql();
  const [devices, settings, writebackItems] = await Promise.all([
    listBridgeDevices(companyId, userId, sql),
    getOrCreateBridgeSettings(companyId, userId, sql),
    listBridgeWritebackItems(companyId, userId, sql),
  ]);

  const batches = await withTenantTx(sql, companyId, userId, async (tx) => {
    const batchRows = await tx
      .select()
      .from(schema.bridgeSyncBatch)
      .where(
        and(
          eq(schema.bridgeSyncBatch.companyId, companyId),
          ne(schema.bridgeSyncBatch.status, "rejected"),
        ),
      )
      .orderBy(desc(schema.bridgeSyncBatch.createdAt))
      .limit(15);

    const out: BridgeBatchView[] = [];
    const flaggedFirstOrder = drizzleSql`
      CASE
        WHEN ${schema.bridgeSyncItem.validationStatus} IN ('invalid', 'conflict') THEN 0
        WHEN ${schema.bridgeSyncItem.validationStatus} = 'valid' THEN 1
        ELSE 2
      END ASC
    `;
    for (const b of batchRows) {
      const fetchLimit = Math.max(
        200,
        Math.min(1000, b.quarantinedItems + b.conflictItems + 200),
      );
      const items = await tx
        .select()
        .from(schema.bridgeSyncItem)
        .where(eq(schema.bridgeSyncItem.batchId, b.id))
        .orderBy(
          flaggedFirstOrder,
          asc(schema.bridgeSyncItem.createdAt),
          asc(schema.bridgeSyncItem.id),
        )
        .limit(fetchLimit);

      const sumObj = (b.summary as Record<string, unknown>) ?? {};
      out.push({
        id: b.id,
        jobId: b.jobId,
        status: b.status,
        approvalModeApplied: b.approvalModeApplied,
        totalItems: b.totalItems,
        validItems: b.validItems,
        quarantinedItems: b.quarantinedItems,
        noopItems: b.noopItems,
        conflictItems: b.conflictItems,
        totalVoucherValue: b.totalVoucherValue,
        openingDifference: b.openingDifference,
        rawPurgedAt: b.rawPurgedAt ? b.rawPurgedAt.toISOString() : null,
        approvedAt: b.approvedAt ? b.approvedAt.toISOString() : null,
        undoneAt: b.undoneAt ? b.undoneAt.toISOString() : null,
        createdAt: b.createdAt.toISOString(),
        integrityReport:
          (sumObj.integrityReport as BatchReconciliationReport | undefined) ??
          null,
        aiAudit: (sumObj.aiAudit as AiBatchAuditResult | undefined) ?? null,
        items: items.map((i) => ({
          id: i.id,
          entityType: i.entityType,
          tallyGuid: i.tallyGuid,
          tallyAlterId: i.tallyAlterId,
          sourceName: i.sourceName,
          operation: i.operation,
          validationStatus: i.validationStatus,
          reasonCode: i.reasonCode,
          reasonDetail: i.reasonDetail,
          resolution: i.resolution,
          amount: i.amount,
          stagedPayload: (i.stagedPayload as Record<string, unknown>) ?? {},
        })),
      });
    }
    return out;
  });

  const activeDevices = devices.filter((d) => d.status !== "revoked");
  const onlineDevices = activeDevices.filter(
    (d) => d.status === "online",
  ).length;
  const offlineDevices = activeDevices.filter(
    (d) => d.status === "tally_offline" || d.status === "paired",
  ).length;
  const wrongCompanyDevices = activeDevices.filter(
    (d) => d.status === "wrong_company",
  ).length;
  const pendingBatchesList = batches.filter(
    (b) => b.status === "ready_for_approval" || b.status === "needs_fixes",
  );
  const quarantinedItems = pendingBatchesList.reduce(
    (sum, b) => sum + b.quarantinedItems + b.conflictItems,
    0,
  );
  const lastSeenAt =
    activeDevices.map((d) => d.lastSeenAt).find((v) => v !== null) ?? null;
  const lastSyncedAt =
    batches.find((b) => b.status === "committed")?.approvedAt ?? null;

  return {
    devices,
    settings,
    batches,
    counts: {
      onlineDevices,
      offlineDevices,
      wrongCompanyDevices,
      pendingBatches: pendingBatchesList.length,
      quarantinedItems,
    },
    lastSeenAt,
    lastSyncedAt,
    writebackFeatureEnabled: isBridgeWritebackEnabled(),
    writebackItems,
  };
}

export async function getBridgeDiagnostics(
  companyId: string,
  userId: string,
  sqlInstance?: DbSql,
) {
  const sql = sqlInstance ?? createSql();
  const snapshot = await getBridgeStatusSnapshot(companyId, userId, sql);
  const events = await withTenantTx(sql, companyId, userId, async (tx) => {
    return tx
      .select({
        id: schema.bridgeEventLog.id,
        deviceId: schema.bridgeEventLog.deviceId,
        eventType: schema.bridgeEventLog.eventType,
        severity: schema.bridgeEventLog.severity,
        detail: schema.bridgeEventLog.detail,
        createdAt: schema.bridgeEventLog.createdAt,
      })
      .from(schema.bridgeEventLog)
      .where(eq(schema.bridgeEventLog.companyId, companyId))
      .orderBy(desc(schema.bridgeEventLog.createdAt))
      .limit(30);
  });

  return {
    generatedAt: new Date().toISOString(),
    companyId,
    counts: snapshot.counts,
    settings: snapshot.settings,
    devices: snapshot.devices.map((d) => ({
      id: d.id,
      os: d.os,
      arch: d.arch,
      agentVersion: d.agentVersion,
      keyFingerprint: d.keyFingerprint,
      tallyPort: d.tallyPort,
      status: d.status,
      lastSeenAt: d.lastSeenAt,
      lastError: d.lastError,
      revokedAt: d.revokedAt,
    })),
    recentEvents: events.map((e) => ({
      ...e,
      createdAt: e.createdAt.toISOString(),
    })),
  };
}

export interface BridgeBatchItemsPage {
  batchId: string;
  status: "all" | "invalid" | "valid" | "noop";
  totalInFilter: number;
  hasMore: boolean;
  nextOffset: number;
  counts: {
    valid: number;
    invalid: number;
    conflict: number;
    noop: number;
    total: number;
  };
  items: BridgeBatchItemView[];
}

/**
 * Fetches a paginated, filter-aware slice of staged items for a `bridge_sync_batch`
 * so large batches (>200 rows) can always inspect every `needs_fix`, `valid`, or `all` row.
 */
export async function listBridgeBatchItems(input: {
  companyId: string;
  userId: string;
  batchId: string;
  status?: "all" | "invalid" | "valid" | "noop";
  limit?: number;
  offset?: number;
  sql?: DbSql;
}): Promise<BridgeBatchItemsPage> {
  const sql = input.sql ?? createSql();
  const statusFilter = input.status ?? "all";
  const limit = Math.max(1, Math.min(500, input.limit ?? 100));
  const offset = Math.max(0, input.offset ?? 0);

  return withTenantTx(sql, input.companyId, input.userId, async (tx) => {
    const [batch] = await tx
      .select()
      .from(schema.bridgeSyncBatch)
      .where(
        and(
          eq(schema.bridgeSyncBatch.id, input.batchId),
          eq(schema.bridgeSyncBatch.companyId, input.companyId),
        ),
      )
      .limit(1);
    if (!batch) {
      throw new Error("Bridge batch not found.");
    }

    const whereCond =
      statusFilter === "invalid"
        ? and(
            eq(schema.bridgeSyncItem.batchId, batch.id),
            inArray(schema.bridgeSyncItem.validationStatus, [
              "invalid",
              "conflict",
            ]),
          )
        : statusFilter === "valid"
          ? and(
              eq(schema.bridgeSyncItem.batchId, batch.id),
              eq(schema.bridgeSyncItem.validationStatus, "valid"),
            )
          : statusFilter === "noop"
            ? and(
                eq(schema.bridgeSyncItem.batchId, batch.id),
                eq(schema.bridgeSyncItem.validationStatus, "noop"),
              )
            : eq(schema.bridgeSyncItem.batchId, batch.id);

    const flaggedFirstOrder = drizzleSql`
      CASE
        WHEN ${schema.bridgeSyncItem.validationStatus} IN ('invalid', 'conflict') THEN 0
        WHEN ${schema.bridgeSyncItem.validationStatus} = 'valid' THEN 1
        ELSE 2
      END ASC
    `;

    const rows = await tx
      .select()
      .from(schema.bridgeSyncItem)
      .where(whereCond)
      .orderBy(
        flaggedFirstOrder,
        asc(schema.bridgeSyncItem.createdAt),
        asc(schema.bridgeSyncItem.id),
      )
      .limit(limit + 1)
      .offset(offset);

    const hasMore = rows.length > limit;
    const sliced = hasMore ? rows.slice(0, limit) : rows;

    const invalidAndConflict = batch.quarantinedItems + batch.conflictItems;
    const totalInFilter =
      statusFilter === "invalid"
        ? invalidAndConflict
        : statusFilter === "valid"
          ? batch.validItems
          : statusFilter === "noop"
            ? batch.noopItems
            : batch.totalItems;

    return {
      batchId: batch.id,
      status: statusFilter,
      totalInFilter,
      hasMore,
      nextOffset: offset + sliced.length,
      counts: {
        valid: batch.validItems,
        invalid: batch.quarantinedItems,
        conflict: batch.conflictItems,
        noop: batch.noopItems,
        total: batch.totalItems,
      },
      items: sliced.map((i) => ({
        id: i.id,
        entityType: i.entityType,
        tallyGuid: i.tallyGuid,
        tallyAlterId: i.tallyAlterId,
        sourceName: i.sourceName,
        operation: i.operation,
        validationStatus: i.validationStatus,
        reasonCode: i.reasonCode,
        reasonDetail: i.reasonDetail,
        resolution: i.resolution,
        amount: i.amount,
        stagedPayload: (i.stagedPayload as Record<string, unknown>) ?? {},
      })),
    };
  });
}
