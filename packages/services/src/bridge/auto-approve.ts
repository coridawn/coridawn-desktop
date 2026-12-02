import Decimal from "decimal.js";
import { and, eq } from "drizzle-orm";
import { createSql, schema, withTenantTx } from "@indisoftpro/db";
import { approveBridgeBatch } from "./commit";
import {
  getOrCreateBridgeSettings,
  type BridgeCompanySettingsView,
} from "./jobs";

type DbSql = ReturnType<typeof createSql>;

export interface AutoApproveDecision {
  eligible: boolean;
  reason:
    | "ELIGIBLE"
    | "FLAG_DISABLED"
    | "MANUAL_POLICY"
    | "UNRESOLVED_ITEMS"
    | "OPENING_BALANCE_DIFFERENCE"
    | "EXCEEDS_VALUE_CAP"
    | "ENTITY_NOT_ALLOWED";
}

/**
 * Pure policy evaluator enforcing `OQ-05` (`manual` default, `₹10,00,000` cap)
 * and `OQ-06` (zero auto-approval when opening difference != 0.00).
 */
export function evaluateBridgeAutoApprovalPolicy(
  settings: Pick<
    BridgeCompanySettingsView,
    "approvalMode" | "autoApproveValueCap" | "entityRules"
  >,
  batch: {
    status: string;
    quarantinedItems: number;
    conflictItems: number;
    totalVoucherValue: string;
    openingDifference: string;
    summary?: unknown;
  },
  items: Array<{ entityType: string; validationStatus: string }>,
  incrementalEnabled = process.env.BRIDGE_INCREMENTAL_ENABLED !== "false",
): AutoApproveDecision {
  if (!incrementalEnabled) {
    return { eligible: false, reason: "FLAG_DISABLED" };
  }
  if (settings.approvalMode === "manual") {
    return { eligible: false, reason: "MANUAL_POLICY" };
  }
  const summary =
    batch.summary && typeof batch.summary === "object"
      ? (batch.summary as {
          integrityReport?: { criticalFailures?: number };
          aiAudit?: { status?: string };
        })
      : null;
  if (
    batch.status !== "ready_for_approval" ||
    batch.quarantinedItems > 0 ||
    batch.conflictItems > 0 ||
    (summary?.integrityReport?.criticalFailures ?? 0) > 0 ||
    summary?.aiAudit?.status === "critical_anomalies"
  ) {
    return { eligible: false, reason: "UNRESOLVED_ITEMS" };
  }
  if (new Decimal(batch.openingDifference || "0").abs().gte("0.01")) {
    return { eligible: false, reason: "OPENING_BALANCE_DIFFERENCE" };
  }

  const cap = new Decimal(settings.autoApproveValueCap || "1000000.00");
  const batchValue = new Decimal(batch.totalVoucherValue || "0");
  if (batchValue.gt(cap)) {
    return { eligible: false, reason: "EXCEEDS_VALUE_CAP" };
  }

  if (settings.approvalMode === "auto_per_entity") {
    for (const item of items) {
      if (item.validationStatus !== "valid") continue;
      if (settings.entityRules[item.entityType] !== true) {
        return { eligible: false, reason: "ENTITY_NOT_ALLOWED" };
      }
    }
  }

  return { eligible: true, reason: "ELIGIBLE" };
}

export async function evaluateAndMaybeAutoApproveBatch(input: {
  companyId: string;
  userId: string;
  batchId: string;
  sql?: DbSql;
}): Promise<{
  decision: AutoApproveDecision;
  autoApproved: boolean;
}> {
  const sql = input.sql ?? createSql();
  const settings = await getOrCreateBridgeSettings(
    input.companyId,
    input.userId,
    sql,
  );

  const loaded = await withTenantTx(
    sql,
    input.companyId,
    input.userId,
    async (tx) => {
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
      if (!batch) throw new Error("Bridge sync batch not found.");
      const items = await tx
        .select({
          entityType: schema.bridgeSyncItem.entityType,
          validationStatus: schema.bridgeSyncItem.validationStatus,
        })
        .from(schema.bridgeSyncItem)
        .where(eq(schema.bridgeSyncItem.batchId, batch.id));
      return { batch, items };
    },
  );

  const decision = evaluateBridgeAutoApprovalPolicy(
    settings,
    loaded.batch,
    loaded.items,
  );
  if (!decision.eligible) {
    return { decision, autoApproved: false };
  }

  await approveBridgeBatch({
    companyId: input.companyId,
    userId: input.userId,
    role: "admin",
    batchId: input.batchId,
    sql,
  });

  await withTenantTx(sql, input.companyId, input.userId, async (tx) => {
    await tx
      .update(schema.bridgeSyncBatch)
      .set({ approvalModeApplied: settings.approvalMode })
      .where(eq(schema.bridgeSyncBatch.id, input.batchId));
  });

  return { decision, autoApproved: true };
}
