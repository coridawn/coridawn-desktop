import { createHash } from "node:crypto";
import Decimal from "decimal.js";
import { and, eq, sql as drizzleSql } from "drizzle-orm";
import { createSql, schema, withTenantTx } from "@indisoftpro/db";
import { stageTallyBundle, stageTallyXml } from "@indisoftpro/kernel";
import { GST_POS_STATES } from "@indisoftpro/tax";
import { emitNotificationEventInTx } from "../notifications/events";
import { isDualModifiedConflict, loadCoridawnUpdatedAtMapInTx } from "./diff";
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
  const raw = payload.alterId ?? payload.alterid;
  if (typeof raw === "number" && Number.isFinite(raw)) return Math.trunc(raw);
  if (typeof raw === "string" && /^\d+$/.test(raw.trim())) {
    return Number.parseInt(raw.trim(), 10);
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
}

/**
 * Stages uploaded Tally XML chunks through `@indisoftpro/kernel`'s parser into
 * `import_staging`, diffs against `bridge_entity_map`, validates all 14 rules, and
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

  return withTenantTx(sql, input.companyId, input.userId, async (tx) => {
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
      .where(eq(schema.importStaging.jobId, impJob!.id));

    const existingMapRows = await tx
      .select()
      .from(schema.bridgeEntityMap)
      .where(eq(schema.bridgeEntityMap.companyId, input.companyId));
    const mapByEntityGuid = new Map(
      existingMapRows.map((m) => [`${m.entityType}:${m.tallyGuid}`, m]),
    );

    const knownGroupNames = new Set(dbGroups.map((g) => norm(g.name)));
    // Include predefined Tally primary group aliases recognized by kernel predefinedGroup()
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

    for (const r of stagedRows) {
      const payload = (r.payload ?? {}) as Record<string, unknown>;
      if (r.entity === "account_group") {
        knownGroupNames.add(norm(r.sourceName ?? payload.name));
        const parentNorm = norm(payload.parent);
        if (debtorGroupNames.has(parentNorm)) {
          debtorGroupNames.add(norm(r.sourceName ?? payload.name));
        }
        if (creditorGroupNames.has(parentNorm)) {
          creditorGroupNames.add(norm(r.sourceName ?? payload.name));
        }
      } else if (r.entity === "account") {
        knownLedgerNames.add(norm(r.sourceName ?? payload.name));
      } else if (r.entity === "stock_item") {
        knownStockItemNames.add(norm(r.sourceName ?? payload.name));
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
        jobId: input.jobId,
        importJobId: impJob!.id,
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

      const mapKey = `${r.entity}:${guid}`;
      const existing = mapByEntityGuid.get(mapKey);
      const hash = stableHash(payload);

      let operation: "create" | "update" | "cancel" | "delete" | "noop" =
        "create";
      if (payload.isCancelled === true) {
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

      itemsToInsert.push({
        companyId: input.companyId,
        batchId: batch!.id,
        entityType: r.entity,
        tallyGuid: guid,
        tallyAlterId: parseOptionalAlterId(payload),
        sourceName: sourceName || guid,
        operation,
        validationStatus: outcome.validationStatus,
        reasonCode: outcome.reasonCode,
        reasonDetail: outcome.reasonDetail,
        resolution:
          outcome.validationStatus === "noop" ? "approved" : "pending",
        amount: outcome.amount,
        payloadHash: hash,
        stagedPayload: payload,
      });
    }

    if (itemsToInsert.length > 0) {
      await tx.insert(schema.bridgeSyncItem).values(itemsToInsert);
    }

    const openingDifference = computeOpeningBalanceDifference(
      stagedLedgersForParity,
    );
    const batchStatus =
      quarantinedItems > 0 || conflictItems > 0
        ? "needs_fixes"
        : "ready_for_approval";

    await tx
      .update(schema.bridgeSyncBatch)
      .set({
        status: batchStatus,
        totalItems: itemsToInsert.length,
        validItems,
        quarantinedItems,
        noopItems,
        conflictItems,
        totalVoucherValue: totalVoucherValue.toFixed(2),
        openingDifference,
        summary: {
          byEntity: MASTER_ENTITY_ORDER.concat(["voucher" as never]).reduce<
            Record<string, number>
          >((acc, ent) => {
            const count = itemsToInsert.filter(
              (i) => i.entityType === ent,
            ).length;
            if (count > 0) acc[ent] = count;
            return acc;
          }, {}),
        },
        updatedAt: new Date(),
      })
      .where(eq(schema.bridgeSyncBatch.id, batch!.id));

    await tx
      .update(schema.bridgeSyncJob)
      .set({
        status: "staged",
        cursorAfter: input.cursorAfter ?? null,
        completedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(schema.bridgeSyncJob.id, input.jobId));

    await emitNotificationEventInTx(tx, {
      companyId: input.companyId,
      actorUserId: input.userId,
      eventType:
        batchStatus === "ready_for_approval"
          ? "bridge.batch.ready"
          : "bridge.batch.needs_fixes",
      category: batchStatus === "ready_for_approval" ? "approvals" : "system",
      severity: batchStatus === "ready_for_approval" ? "info" : "warning",
      title:
        batchStatus === "ready_for_approval"
          ? "Desktop Bridge sync ready for approval"
          : "Desktop Bridge sync needs review",
      body: `${itemsToInsert.length} staged record(s); ${quarantinedItems + conflictItems} need fixes before posting.`,
      link: "/settings/bridge",
      entityType: "bridge_sync_batch",
      entityId: batch!.id,
      dedupeKey: `bridge_batch_staged:${batch!.id}`,
      targetMinRole: "admin",
    });

    return {
      batchId: batch!.id,
      importJobId: impJob!.id,
      status: batchStatus,
      totalItems: itemsToInsert.length,
      validItems,
      quarantinedItems,
      noopItems,
      conflictItems,
      totalVoucherValue: totalVoucherValue.toFixed(2),
      openingDifference,
    };
  });
}
