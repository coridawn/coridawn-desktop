import { and, desc, eq, ne } from "drizzle-orm";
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
    for (const b of batchRows) {
      const items = await tx
        .select()
        .from(schema.bridgeSyncItem)
        .where(eq(schema.bridgeSyncItem.batchId, b.id))
        .limit(200);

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
