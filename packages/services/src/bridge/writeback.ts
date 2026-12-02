import { createHash } from "node:crypto";
import { and, desc, eq, inArray, sql as drizzleSql } from "drizzle-orm";
import {
  createSql,
  recordAuditLogInTx,
  schema,
  withTenantTx,
} from "@indisoftpro/db";
import { authorize } from "../security/rbac";
import {
  buildLedgerWritebackXml,
  buildStockItemWritebackXml,
  buildVoucherWritebackXml,
  isBridgeWritebackEnabled,
  type TallyWritebackAction,
} from "../tally/xml-export";
import { assertOutboundWritebackPayloadSafe } from "./integrity-guard";
import { getOrCreateBridgeSettings } from "./jobs";

type DbSql = ReturnType<typeof createSql>;

export type WritebackEntityType = "account" | "stock_item" | "voucher";

export interface BridgeWritebackItemView {
  id: string;
  entityType: string;
  coridawnId: string;
  remoteId: string;
  action: string;
  targetCompanyName: string;
  status: string;
  attempts: number;
  tallyGuid: string | null;
  tallyAlterId: number | null;
  lastError: string | null;
  createdAt: string;
  acknowledgedAt: string | null;
}

export interface ClaimedWritebackItem {
  id: string;
  entityType: string;
  coridawnId: string;
  remoteId: string;
  action: string;
  targetCompanyName: string;
  xmlPayload: string;
  attempts: number;
}

function sha256Hex(raw: string): string {
  return createHash("sha256").update(raw, "utf8").digest("hex");
}

function toView(
  r: typeof schema.bridgeWritebackItem.$inferSelect,
): BridgeWritebackItemView {
  return {
    id: r.id,
    entityType: r.entityType,
    coridawnId: r.coridawnId,
    remoteId: r.remoteId,
    action: r.action,
    targetCompanyName: r.targetCompanyName,
    status: r.status,
    attempts: r.attempts,
    tallyGuid: r.tallyGuid ?? null,
    tallyAlterId: r.tallyAlterId ?? null,
    lastError: r.lastError ?? null,
    createdAt: r.createdAt.toISOString(),
    acknowledgedAt: r.acknowledgedAt ? r.acknowledgedAt.toISOString() : null,
  };
}

/**
 * Enqueues a Coridawn -> Desktop write-back XML payload (`ACTION="Create|Alter|Cancel"`)
 * with `<REMOTEID>CORIDAWN_REF:<uuid></REMOTEID>` and strict `ISP_` safety checks.
 */
export async function enqueueBridgeWritebackItem(input: {
  companyId: string;
  userId: string;
  role: string;
  entityType: WritebackEntityType;
  coridawnId: string;
  action?: TallyWritebackAction;
  targetCompanyName: string;
  sql?: DbSql;
}): Promise<BridgeWritebackItemView> {
  if (!isBridgeWritebackEnabled()) {
    throw new Error(
      "BRIDGE_WRITEBACK_DISABLED: Two-way write-back is disabled by platform configuration.",
    );
  }

  const requiredPerm =
    input.entityType === "voucher" ? "voucher:post" : "master:write";
  const authz = authorize(input.role, requiredPerm);
  if (!authz.allowed) {
    throw new Error(authz.reason ?? "Insufficient role for bridge write-back.");
  }

  const sql = input.sql ?? createSql();
  const settings = await getOrCreateBridgeSettings(
    input.companyId,
    input.userId,
    sql,
  );
  if (!settings.writebackEnabled) {
    throw new Error(
      "BRIDGE_WRITEBACK_OPT_IN_REQUIRED: Enable Two-way write-back in Bridge Settings before queuing outbound writes.",
    );
  }

  const action: TallyWritebackAction = input.action ?? "Create";

  return withTenantTx(sql, input.companyId, input.userId, async (tx) => {
    let built: { remoteId: string; xml: string };
    let sourceLabel: string;

    if (input.entityType === "account") {
      const [acc] = await tx
        .select()
        .from(schema.account)
        .where(
          and(
            eq(schema.account.id, input.coridawnId),
            eq(schema.account.companyId, input.companyId),
          ),
        )
        .limit(1);
      if (!acc) throw new Error("Account not found for write-back.");

      const [grp] = await tx
        .select({ name: schema.accountGroup.name })
        .from(schema.accountGroup)
        .where(eq(schema.accountGroup.id, acc.accountGroupId))
        .limit(1);

      sourceLabel = acc.name;
      assertOutboundWritebackPayloadSafe({
        entityType: "account",
        name: acc.name,
        action,
        payload: {
          name: acc.name,
          parentGroup: grp?.name ?? "Sundry Debtors",
          gstin: acc.gstin,
          stateName: acc.stateCode,
          openingBalance: acc.openingBalance,
        },
      });
      built = buildLedgerWritebackXml({
        targetCompanyName: input.targetCompanyName,
        coridawnId: acc.id,
        action,
        name: acc.name,
        parentGroup: grp?.name ?? "Sundry Debtors",
        gstin: acc.gstin,
        stateName: acc.stateCode,
        openingBalance: acc.openingBalance,
        openingBalanceType: acc.openingBalanceType === "Cr" ? "Cr" : "Dr",
      });
    } else if (input.entityType === "stock_item") {
      const [item] = await tx
        .select()
        .from(schema.stockItem)
        .where(
          and(
            eq(schema.stockItem.id, input.coridawnId),
            eq(schema.stockItem.companyId, input.companyId),
          ),
        )
        .limit(1);
      if (!item) throw new Error("Stock item not found for write-back.");

      const unitRows = item.unitId
        ? await tx
            .select({ symbol: schema.unit.symbol })
            .from(schema.unit)
            .where(eq(schema.unit.id, item.unitId))
            .limit(1)
        : [];
      const unitRow = unitRows[0];
      const altUnitRows = item.alternateUnitId
        ? await tx
            .select({ symbol: schema.unit.symbol })
            .from(schema.unit)
            .where(eq(schema.unit.id, item.alternateUnitId))
            .limit(1)
        : [];
      const altUnitSymbol = altUnitRows[0]?.symbol ?? item.altUnit ?? null;
      const resolvedBaseUnit = unitRow?.symbol ?? item.baseUnit ?? "Nos";

      let parentGroupName = item.stockGroupName ?? null;
      if (!parentGroupName && item.stockGroupId) {
        const [sg] = await tx
          .select({ name: schema.stockGroup.name })
          .from(schema.stockGroup)
          .where(eq(schema.stockGroup.id, item.stockGroupId))
          .limit(1);
        parentGroupName = sg?.name ?? null;
      }

      const openQtyNum = Number(item.openingQuantity ?? 0);
      const convNum = Number(item.altConversion ?? 0);
      const denomNum = Number(item.altUnitDenominator ?? 0);
      const numerNum = Number(item.altUnitNumerator ?? 0);
      let openingAltQuantity: string | null = null;
      if (openQtyNum > 0 && altUnitSymbol) {
        if (numerNum > 0 && denomNum > 0) {
          openingAltQuantity = String(
            Number(((openQtyNum * denomNum) / numerNum).toFixed(4)),
          );
        } else if (convNum > 0) {
          openingAltQuantity = String(
            Number((openQtyNum / convNum).toFixed(4)),
          );
        }
      }

      sourceLabel = item.name;
      assertOutboundWritebackPayloadSafe({
        entityType: "stock_item",
        name: item.name,
        action,
        payload: {
          name: item.name,
          baseUnit: resolvedBaseUnit,
          altUnit: altUnitSymbol,
          altConversion: item.altConversion,
          altUnitNumerator: item.altUnitNumerator,
          altUnitDenominator: item.altUnitDenominator,
          hsnSac: item.hsnSac,
          gstRate: item.gstRate,
          gstSupplyType: item.gstSupplyType,
          itemType: item.itemType,
          openingQuantity: item.openingQuantity,
          openingRate: item.openingRate,
          openingValue: item.openingValue,
        },
      });
      built = buildStockItemWritebackXml({
        targetCompanyName: input.targetCompanyName,
        coridawnId: item.id,
        action,
        name: item.name,
        baseUnit: resolvedBaseUnit,
        parentGroup: parentGroupName,
        hsnCode: item.hsnSac,
        hsnDescription: item.hsnDescription,
        altUnit: altUnitSymbol,
        altConversion: item.altConversion,
        altUnitDenominator: item.altUnitDenominator,
        gstRate: item.gstRate,
        taxability: item.taxability,
        gstSupplyType: item.gstSupplyType,
        valuationMethod: item.valuationMethod,
        openingQuantity: item.openingQuantity,
        openingAltQuantity,
        openingRate: item.openingRate,
        openingValue: item.openingValue,
      });
    } else {
      const [v] = await tx
        .select()
        .from(schema.voucher)
        .where(
          and(
            eq(schema.voucher.id, input.coridawnId),
            eq(schema.voucher.companyId, input.companyId),
          ),
        )
        .limit(1);
      if (!v) throw new Error("Voucher not found for write-back.");

      const lines = await tx
        .select({
          ledgerName: schema.voucherLine.ledgerName,
          accountName: schema.account.name,
          debit: schema.voucherLine.debit,
          credit: schema.voucherLine.credit,
        })
        .from(schema.voucherLine)
        .innerJoin(
          schema.account,
          eq(schema.voucherLine.accountId, schema.account.id),
        )
        .where(eq(schema.voucherLine.voucherId, v.id));

      const stockLines = await tx
        .select({
          itemName: schema.voucherStockLine.stockItemName,
          quantity: schema.voucherStockLine.quantity,
          billedQuantity: schema.voucherStockLine.billedQuantity,
          unitSymbol: schema.voucherStockLine.unitSymbol,
          rate: schema.voucherStockLine.rate,
          amount: schema.voucherStockLine.amount,
          godownName: schema.voucherStockLine.godownName,
          batchName: schema.voucherStockLine.batchName,
          hsnCode: schema.voucherStockLine.hsnSac,
          gstRate: schema.voucherStockLine.gstRate,
          isDeemedPositive: schema.voucherStockLine.isDeemedPositive,
        })
        .from(schema.voucherStockLine)
        .where(eq(schema.voucherStockLine.voucherId, v.id));

      const ledgerEntries = lines.map((l) => ({
        ledgerName: l.ledgerName ?? l.accountName,
        debit: String(l.debit),
        credit: String(l.credit),
      }));
      const stockEntries = stockLines.map((s) => ({
        itemName: s.itemName,
        quantity: String(s.quantity),
        billedQuantity: String(s.billedQuantity),
        unitSymbol: s.unitSymbol ?? "Nos",
        rate: String(s.rate),
        amount: String(s.amount),
        godownName: s.godownName,
        batchName: s.batchName,
        hsnCode: s.hsnCode,
        gstRate: s.gstRate ? String(s.gstRate) : null,
        isDeemedPositive: s.isDeemedPositive,
      }));

      sourceLabel = v.voucherNumber;
      assertOutboundWritebackPayloadSafe({
        entityType: "voucher",
        name: v.voucherNumber,
        action,
        payload: {
          voucherType: v.voucherTypeName ?? v.voucherType,
          voucherNumber: v.voucherNumber,
          ledgerEntries,
          stockEntries,
        },
      });
      built = buildVoucherWritebackXml({
        targetCompanyName: input.targetCompanyName,
        coridawnId: v.id,
        tallyGuid: v.sourceGuid,
        action,
        date: String(v.date),
        voucherTypeName: v.voucherTypeName ?? v.voucherType,
        voucherNumber: v.voucherNumber,
        partyLedgerName: v.partyName,
        narration: v.narration,
        ledgerEntries,
        stockEntries,
      });
    }

    const payloadHash = sha256Hex(built.xml);
    const [inserted] = await tx
      .insert(schema.bridgeWritebackItem)
      .values({
        companyId: input.companyId,
        entityType: input.entityType,
        coridawnId: input.coridawnId,
        remoteId: built.remoteId,
        action,
        targetCompanyName: input.targetCompanyName.trim(),
        payloadHash,
        xmlPayload: built.xml,
        status: "queued",
        requestedBy: input.userId,
      })
      .returning();

    await recordAuditLogInTx(tx, {
      companyId: input.companyId,
      userId: input.userId,
      action: "bridge_writeback_enqueued",
      entityType: "bridge_writeback_item",
      entityId: inserted!.id,
      changes: {
        targetEntityType: input.entityType,
        coridawnId: input.coridawnId,
        action,
        remoteId: built.remoteId,
        sourceLabel,
      },
    });

    return toView(inserted!);
  });
}

/**
 * Claims queued outbound write-back items for an authenticated Bridge v2 device
 * using `FOR UPDATE SKIP LOCKED` so multi-pollers never double-dispatch.
 */
export async function claimNextBridgeWritebackItems(input: {
  companyId: string;
  userId: string;
  deviceId: string;
  limit?: number;
  sql?: DbSql;
}): Promise<ClaimedWritebackItem[]> {
  if (!isBridgeWritebackEnabled()) {
    return [];
  }

  const sql = input.sql ?? createSql();
  const maxItems = Math.min(Math.max(input.limit ?? 10, 1), 50);

  return withTenantTx(sql, input.companyId, input.userId, async (tx) => {
    const [settings] = await tx
      .select({
        writebackEnabled: schema.bridgeCompanySettings.writebackEnabled,
      })
      .from(schema.bridgeCompanySettings)
      .where(eq(schema.bridgeCompanySettings.companyId, input.companyId))
      .limit(1);

    if (!settings?.writebackEnabled) {
      return [];
    }

    const candidates = (await tx.execute(drizzleSql`
      SELECT id::text AS id
      FROM bridge_writeback_item
      WHERE company_id = ${input.companyId}::uuid
        AND status = 'queued'
      ORDER BY created_at ASC
      LIMIT ${maxItems}
      FOR UPDATE SKIP LOCKED
    `)) as Array<{ id: string }>;

    if (candidates.length === 0) return [];

    const now = new Date();
    const claimed = await tx
      .update(schema.bridgeWritebackItem)
      .set({
        status: "claimed",
        deviceId: input.deviceId,
        claimedAt: now,
        attempts: drizzleSql`${schema.bridgeWritebackItem.attempts} + 1`,
        updatedAt: now,
      })
      .where(
        inArray(
          schema.bridgeWritebackItem.id,
          candidates.map((c) => c.id),
        ),
      )
      .returning();

    return claimed.map((c) => ({
      id: c.id,
      entityType: c.entityType,
      coridawnId: c.coridawnId,
      remoteId: c.remoteId,
      action: c.action,
      targetCompanyName: c.targetCompanyName,
      xmlPayload: c.xmlPayload,
      attempts: c.attempts,
    }));
  });
}

/**
 * Records TallyPrime write-back execution outcome and upserts `bridge_entity_map`
 * with `tallyRemoteId = CORIDAWN_REF:<uuid>` so subsequent incremental pulls do not duplicate.
 */
export async function acknowledgeBridgeWritebackItem(input: {
  companyId: string;
  userId: string;
  deviceId: string;
  itemId: string;
  success: boolean;
  tallyGuid?: string | null;
  tallyAlterId?: number | null;
  errorMessage?: string | null;
  sql?: DbSql;
}): Promise<BridgeWritebackItemView> {
  const sql = input.sql ?? createSql();

  return withTenantTx(sql, input.companyId, input.userId, async (tx) => {
    const [existing] = await tx
      .select()
      .from(schema.bridgeWritebackItem)
      .where(
        and(
          eq(schema.bridgeWritebackItem.id, input.itemId),
          eq(schema.bridgeWritebackItem.companyId, input.companyId),
        ),
      )
      .for("update");

    if (!existing) {
      throw new Error("Write-back item not found.");
    }

    const now = new Date();
    const resolvedGuid = (input.tallyGuid ?? "").trim() || existing.remoteId;
    const resolvedAlterId =
      typeof input.tallyAlterId === "number" &&
      Number.isFinite(input.tallyAlterId)
        ? Math.trunc(input.tallyAlterId)
        : 0;

    const [updated] = await tx
      .update(schema.bridgeWritebackItem)
      .set({
        status: input.success ? "succeeded" : "failed",
        deviceId: input.deviceId,
        tallyGuid: input.success ? resolvedGuid : existing.tallyGuid,
        tallyAlterId: input.success ? resolvedAlterId : existing.tallyAlterId,
        lastError: input.success
          ? null
          : (input.errorMessage ?? "Write-back failed"),
        acknowledgedAt: now,
        updatedAt: now,
      })
      .where(eq(schema.bridgeWritebackItem.id, existing.id))
      .returning();

    if (input.success) {
      await tx
        .insert(schema.bridgeEntityMap)
        .values({
          companyId: input.companyId,
          entityType: existing.entityType,
          tallyGuid: resolvedGuid,
          tallyAlterId: resolvedAlterId,
          tallyRemoteId: existing.remoteId,
          coridawnId: existing.coridawnId,
          lastPayloadHash: existing.payloadHash,
          lastSyncedAt: now,
          isDeletedInTally: existing.action === "Cancel",
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [
            schema.bridgeEntityMap.companyId,
            schema.bridgeEntityMap.entityType,
            schema.bridgeEntityMap.tallyGuid,
          ],
          set: {
            tallyAlterId: resolvedAlterId,
            tallyRemoteId: existing.remoteId,
            coridawnId: existing.coridawnId,
            lastPayloadHash: existing.payloadHash,
            lastSyncedAt: now,
            isDeletedInTally: existing.action === "Cancel",
            updatedAt: now,
          },
        });
    }

    await recordAuditLogInTx(tx, {
      companyId: input.companyId,
      userId: input.userId,
      action: input.success
        ? "bridge_writeback_succeeded"
        : "bridge_writeback_failed",
      entityType: "bridge_writeback_item",
      entityId: existing.id,
      changes: {
        remoteId: existing.remoteId,
        tallyGuid: input.success ? resolvedGuid : null,
        tallyAlterId: input.success ? resolvedAlterId : null,
        error: input.success ? null : (input.errorMessage ?? null),
      },
    });

    return toView(updated!);
  });
}

export async function listBridgeWritebackItems(
  companyId: string,
  userId: string,
  sqlInstance?: DbSql,
): Promise<BridgeWritebackItemView[]> {
  const sql = sqlInstance ?? createSql();
  return withTenantTx(sql, companyId, userId, async (tx) => {
    const rows = await tx
      .select()
      .from(schema.bridgeWritebackItem)
      .where(eq(schema.bridgeWritebackItem.companyId, companyId))
      .orderBy(desc(schema.bridgeWritebackItem.createdAt))
      .limit(25);
    return rows.map(toView);
  });
}
