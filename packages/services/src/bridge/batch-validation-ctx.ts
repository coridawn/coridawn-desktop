import Decimal from "decimal.js";
import { eq, sql as drizzleSql } from "drizzle-orm";
import { schema, withTenantTx } from "@indisoftpro/db";
import {
  computeBatchReadinessFromRows,
  isBridgeItemSkipped,
} from "./integrity-guard";
import { validateBridgeStageItem, type ValidationContext } from "./validator";

export type BridgeTenantTx = Parameters<Parameters<typeof withTenantTx>[3]>[0];

export interface QuickFixPatch {
  groupId?: string;
  parent?: string;
  gstin?: string;
  stateCode?: string;
  hsnCode?: string;
  clearHsn?: boolean;
  gstRate?: string;
  taxability?: string;
  itemType?: "stock" | "service";
  baseUnit?: string;
  altUnit?: string;
  altUnitNumerator?: string;
  altUnitDenominator?: string;
  altConversion?: string;
  openingAlternateQty?: string;
  dropAltUnit?: boolean;
  openingQty?: string;
  openingRate?: string;
  openingValue?: string;
  recalcRateFromValue?: boolean;
  recalcValueFromQtyRate?: boolean;
  useBatchSum?: boolean;
  addRoundOff?: boolean;
  placeOfSupplyCode?: string;
  autoCreateMaster?: boolean;
}

function norm(v: unknown): string {
  return typeof v === "string"
    ? v.trim().replace(/\s+/g, " ").toLowerCase()
    : "";
}

function safeDec(v: unknown, fallback = "0"): Decimal | null {
  try {
    if (v === null || v === undefined || v === "") return new Decimal(fallback);
    const cleaned = String(v).replace(/,/g, "").trim();
    if (!cleaned) return new Decimal(fallback);
    return new Decimal(cleaned);
  } catch {
    return null;
  }
}

/** Checks whether primary vs alternate opening qty satisfies the forward or reverse ratio within tolerance. */
export function evaluateAltUnitMath(params: {
  primaryQty: Decimal;
  altQty: Decimal | null;
  numerator: Decimal | null;
  denominator: Decimal | null;
  altConversion: Decimal | null;
}): boolean {
  const { primaryQty, altQty, numerator, denominator, altConversion } = params;
  if (!altQty) return true;
  if (primaryQty.isZero() && altQty.isZero()) return true;

  const pAbs = primaryQty.abs();
  const aAbs = altQty.abs();
  const tol = Decimal.max(new Decimal("0.05"), pAbs.times("0.02"));

  if (numerator && numerator.gt(0) && denominator && denominator.gt(0)) {
    const ratio = numerator.div(denominator);
    const expectedForward = aAbs.times(ratio);
    const expectedReverse = ratio.gt(0) ? aAbs.div(ratio) : new Decimal(-1);
    return (
      pAbs.minus(expectedForward).abs().lte(tol) ||
      pAbs.minus(expectedReverse).abs().lte(tol)
    );
  }

  if (altConversion && altConversion.gt(0)) {
    const expectedForward = aAbs.times(altConversion);
    const expectedReverse = aAbs.div(altConversion);
    return (
      pAbs.minus(expectedForward).abs().lte(tol) ||
      pAbs.minus(expectedReverse).abs().lte(tol)
    );
  }

  return false;
}

/** Builds a tenant ValidationContext combining committed DB masters and non-skipped batch masters. */
export async function buildBatchValidationContextInTx(
  tx: BridgeTenantTx,
  companyId: string,
  allBatchItems: ReadonlyArray<{
    entityType: string;
    sourceName: string;
    validationStatus?: string | null;
    reasonCode?: string | null;
    diffSummary?: unknown;
    stagedPayload: unknown;
  }>,
): Promise<ValidationContext> {
  const dbGroups = (await tx.execute(drizzleSql`
    SELECT name FROM account_group WHERE company_id = ${companyId} AND archived_at IS NULL
  `)) as Array<{ name: string }>;
  const dbLedgers = (await tx.execute(drizzleSql`
    SELECT name FROM account WHERE company_id = ${companyId} AND is_archived = false
  `)) as Array<{ name: string }>;
  const dbStock = (await tx.execute(drizzleSql`
    SELECT name FROM stock_item WHERE company_id = ${companyId} AND is_active = true
  `)) as Array<{ name: string }>;
  const companyRows = (await tx.execute(drizzleSql`
    SELECT books_begin_date FROM company WHERE id = ${companyId} LIMIT 1
  `)) as Array<{ books_begin_date: string | Date | null }>;

  const knownGroupNames = new Set(dbGroups.map((g) => norm(g.name)));
  const debtorGroupNames = new Set(["sundry debtors"]);
  const creditorGroupNames = new Set(["sundry creditors"]);
  const knownLedgerNames = new Set(dbLedgers.map((l) => norm(l.name)));
  const knownStockItemNames = new Set(dbStock.map((s) => norm(s.name)));

  const stagedGroups: Array<{ name: string; parent: string }> = [];
  for (const r of allBatchItems) {
    if (isBridgeItemSkipped(r)) continue;
    const p =
      r.stagedPayload && typeof r.stagedPayload === "object"
        ? (r.stagedPayload as Record<string, unknown>)
        : {};
    const nameKey = norm(r.sourceName || p.name);
    if (!nameKey) continue;
    if (r.entityType === "account_group") {
      knownGroupNames.add(nameKey);
      stagedGroups.push({ name: nameKey, parent: norm(p.parent) });
    } else if (r.entityType === "account") {
      knownLedgerNames.add(nameKey);
    } else if (r.entityType === "stock_item") {
      knownStockItemNames.add(nameKey);
    }
  }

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

  const rawBooksBegin = companyRows[0]?.books_begin_date;
  const booksBeginDate = rawBooksBegin
    ? String(rawBooksBegin).slice(0, 10)
    : null;

  return {
    knownGroupNames,
    debtorGroupNames,
    creditorGroupNames,
    knownLedgerNames,
    knownStockItemNames,
    booksBeginDate,
  };
}

const STANDARD_ROUND_OFF_LEDGER_NAMES = [
  "round off",
  "round-off",
  "rounding off",
  "round off a/c",
];

/** Applies a QuickFixPatch to a staged item payload and re-runs Tier 1 validation deterministically. */
export function evaluateQuickFixPatchOnItem(
  item: {
    entityType: string;
    sourceName: string;
    operation: string;
    stagedPayload: unknown;
  },
  patch: QuickFixPatch,
  ctx: ValidationContext,
) {
  const basePayload =
    item.stagedPayload && typeof item.stagedPayload === "object"
      ? (item.stagedPayload as Record<string, unknown>)
      : {};
  const mergedPayload: Record<string, unknown> = { ...basePayload };

  const assignIfDefined = (key: string, val: unknown) => {
    if (val !== undefined) mergedPayload[key] = val;
  };
  assignIfDefined("groupId", patch.groupId);
  assignIfDefined("parent", patch.parent);
  assignIfDefined("gstin", patch.gstin);
  assignIfDefined("stateCode", patch.stateCode);
  assignIfDefined("placeOfSupplyCode", patch.placeOfSupplyCode);
  assignIfDefined("gstRate", patch.gstRate);
  assignIfDefined("taxability", patch.taxability);
  assignIfDefined("baseUnit", patch.baseUnit);

  if (patch.itemType !== undefined) {
    mergedPayload.itemType = patch.itemType;
    mergedPayload.gstSupplyType =
      patch.itemType === "service" ? "Services" : "Goods";
  }

  if (patch.clearHsn) {
    delete mergedPayload.hsnCode;
    delete mergedPayload.hsnSac;
    delete mergedPayload.hsnDescription;
  } else if (patch.hsnCode !== undefined) {
    const clean = patch.hsnCode.trim();
    mergedPayload.hsnCode = clean;
    mergedPayload.hsnSac = clean;
  }

  if (patch.useBatchSum && Array.isArray(mergedPayload.openings)) {
    let sumQty = new Decimal(0);
    let sumVal = new Decimal(0);
    for (const op of mergedPayload.openings as Array<Record<string, unknown>>) {
      const q = safeDec(op.quantity ?? op.openingQuantity, "0");
      const v = safeDec(op.amount ?? op.openingValue, "0");
      if (q) sumQty = sumQty.plus(q);
      if (v) sumVal = sumVal.plus(v);
    }
    mergedPayload.openingQuantity = sumQty.toFixed(4);
    mergedPayload.openingQty = sumQty.toFixed(4);
    mergedPayload.openingValue = sumVal.toFixed(2);
    mergedPayload.openingRate = !sumQty.isZero()
      ? sumVal.abs().div(sumQty.abs()).toFixed(2)
      : "0.00";
    mergedPayload.openingQuantityOverridden = true;
  }

  if (patch.openingQty !== undefined) {
    const pq = safeDec(patch.openingQty, "0") ?? new Decimal(0);
    mergedPayload.openingQty = pq.toFixed(4);
    mergedPayload.openingQuantity = pq.toFixed(4);
    mergedPayload.openingQuantityOverridden = true;
    if (pq.isZero()) {
      mergedPayload.openingRate = "0.00";
      if (patch.openingValue === undefined && !patch.recalcRateFromValue) {
        mergedPayload.openingValue = "0.00";
      }
    }
  }

  if (patch.openingRate !== undefined) {
    const pr = safeDec(patch.openingRate, "0") ?? new Decimal(0);
    mergedPayload.openingRate = pr.toFixed(2);
  }

  if (patch.openingValue !== undefined) {
    const pv = safeDec(patch.openingValue, "0") ?? new Decimal(0);
    mergedPayload.openingValue = pv.toFixed(2);
  }

  if (patch.recalcRateFromValue) {
    const q = safeDec(
      mergedPayload.openingQuantity ?? mergedPayload.openingQty,
      "0",
    );
    const v = safeDec(mergedPayload.openingValue, "0");
    if (q && v && !q.isZero()) {
      mergedPayload.openingRate = v.abs().div(q.abs()).toFixed(2);
    }
  } else if (patch.recalcValueFromQtyRate) {
    const q = safeDec(
      mergedPayload.openingQuantity ?? mergedPayload.openingQty,
      "0",
    );
    const r = safeDec(mergedPayload.openingRate, "0");
    if (q && r) {
      mergedPayload.openingValue = q.times(r).toDecimalPlaces(2).toFixed(2);
    }
  } else if (
    (patch.openingQty !== undefined || patch.openingRate !== undefined) &&
    patch.openingValue === undefined
  ) {
    const q = safeDec(
      mergedPayload.openingQuantity ?? mergedPayload.openingQty,
      "0",
    );
    const r = safeDec(mergedPayload.openingRate, "0");
    if (q && r && !q.isZero()) {
      mergedPayload.openingValue = q.times(r).toDecimalPlaces(2).toFixed(2);
    }
  }

  if (patch.dropAltUnit) {
    delete mergedPayload.altUnit;
    delete mergedPayload.altConversion;
    delete mergedPayload.altUnitNumerator;
    delete mergedPayload.altUnitDenominator;
    delete mergedPayload.openingAlternateQty;
    delete mergedPayload.altUnitMathValid;
  } else {
    if (patch.altUnit !== undefined) {
      mergedPayload.altUnit = patch.altUnit.trim();
    }
    if (patch.openingAlternateQty !== undefined) {
      const altDec = safeDec(patch.openingAlternateQty, "0");
      if (altDec) {
        mergedPayload.openingAlternateQty = altDec.toFixed(4);
      }
    }

    const altRatioTouched =
      patch.altUnitNumerator !== undefined ||
      patch.altUnitDenominator !== undefined ||
      patch.altConversion !== undefined ||
      patch.openingQty !== undefined ||
      patch.openingAlternateQty !== undefined;

    if (altRatioTouched && mergedPayload.altUnit) {
      const numDec = safeDec(
        patch.altUnitNumerator ??
          patch.altConversion ??
          mergedPayload.altUnitNumerator ??
          mergedPayload.altConversion,
      );
      const denDec = safeDec(
        patch.altUnitDenominator ?? mergedPayload.altUnitDenominator ?? "1",
        "1",
      );
      if (numDec && numDec.gt(0) && denDec && denDec.gt(0)) {
        mergedPayload.altUnitNumerator = numDec.toFixed(6);
        mergedPayload.altUnitDenominator = denDec.toFixed(6);
        mergedPayload.altConversion = numDec.div(denDec).toFixed(6);
      }
      const pQty =
        safeDec(
          mergedPayload.openingQuantity ?? mergedPayload.openingQty,
          "0",
        ) ?? new Decimal(0);
      const aQty = safeDec(mergedPayload.openingAlternateQty);
      const convDec = safeDec(mergedPayload.altConversion);
      mergedPayload.altUnitMathValid = evaluateAltUnitMath({
        primaryQty: pQty,
        altQty: aQty,
        numerator: numDec,
        denominator: denDec,
        altConversion: convDec,
      });
    }
  }

  let requiredRoundOffLedger: string | null = null;
  if (patch.addRoundOff && item.entityType === "voucher") {
    const rawEntries = Array.isArray(mergedPayload.ledgerEntries)
      ? [...(mergedPayload.ledgerEntries as Array<Record<string, unknown>>)]
      : [];
    let drSum = new Decimal(0);
    let crSum = new Decimal(0);
    let usesDebitCredit = false;
    for (const line of rawEntries) {
      if (line.debit !== undefined || line.credit !== undefined) {
        usesDebitCredit = true;
        drSum = drSum.plus((safeDec(line.debit, "0") ?? new Decimal(0)).abs());
        crSum = crSum.plus((safeDec(line.credit, "0") ?? new Decimal(0)).abs());
      } else {
        const amt = safeDec(line.amount, "0") ?? new Decimal(0);
        if (
          amt.isNegative() ||
          (amt.isPositive() && line.isDeemedPositive === true)
        ) {
          drSum = drSum.plus(amt.abs());
        } else {
          crSum = crSum.plus(amt.abs());
        }
      }
    }
    const diff = drSum.minus(crSum);
    if (diff.abs().gt("5.00")) {
      throw new Error(
        `Voucher imbalance ₹${diff.abs().toFixed(2)} exceeds ₹5.00 automatic Round-Off limit.`,
      );
    }
    if (diff.abs().gte("0.01")) {
      const roundOffName =
        STANDARD_ROUND_OFF_LEDGER_NAMES.find((n) =>
          ctx.knownLedgerNames.has(n),
        ) ?? "Round Off";
      const displayRoundOff =
        roundOffName === "round off" ? "Round Off" : roundOffName;
      requiredRoundOffLedger = displayRoundOff;
      const needDebit = diff.isNegative();
      const absDiff = diff.abs().toFixed(2);
      if (usesDebitCredit) {
        rawEntries.push({
          ledger: displayRoundOff,
          debit: needDebit ? absDiff : "0.00",
          credit: needDebit ? "0.00" : absDiff,
        });
      } else {
        rawEntries.push({
          ledger: displayRoundOff,
          amount: needDebit ? `-${absDiff}` : absDiff,
          isDeemedPositive: needDebit,
        });
      }
      mergedPayload.ledgerEntries = rawEntries;
    }
  }

  let effectiveCtx = ctx;
  if (
    patch.autoCreateMaster &&
    item.entityType === "account" &&
    mergedPayload.parent
  ) {
    const parentKey = norm(mergedPayload.parent);
    if (parentKey) {
      const knownGroupNames = new Set(ctx.knownGroupNames);
      knownGroupNames.add(parentKey);
      effectiveCtx = { ...ctx, knownGroupNames };
    }
  }
  if (
    requiredRoundOffLedger &&
    !ctx.knownLedgerNames.has(norm(requiredRoundOffLedger))
  ) {
    const knownLedgerNames = new Set(effectiveCtx.knownLedgerNames);
    knownLedgerNames.add(norm(requiredRoundOffLedger));
    effectiveCtx = { ...effectiveCtx, knownLedgerNames };
  }

  const outcome = validateBridgeStageItem(
    {
      entityType: item.entityType,
      sourceName: item.sourceName,
      operation: item.operation as
        "create" | "update" | "cancel" | "delete" | "noop",
      payload: mergedPayload,
    },
    effectiveCtx,
  );

  return {
    mergedPayload,
    outcome,
    requiredRoundOffLedger,
  };
}

/** Recomputes batch item counters + Tier 1 summary and persists `bridge_sync_batch`. */
export async function recomputeAndUpdateBatchInTx(
  tx: BridgeTenantTx,
  batch: {
    id: string;
    openingDifference: string | null;
    summary: unknown;
  },
  now: Date,
) {
  const allItems = await tx
    .select()
    .from(schema.bridgeSyncItem)
    .where(eq(schema.bridgeSyncItem.batchId, batch.id));

  const readiness = computeBatchReadinessFromRows(
    allItems,
    String(batch.openingDifference ?? "0.00"),
    batch.summary,
  );

  await tx
    .update(schema.bridgeSyncBatch)
    .set({
      validItems: readiness.validItems,
      quarantinedItems: readiness.quarantinedItems,
      conflictItems: readiness.conflictItems,
      noopItems: readiness.noopItems,
      status: readiness.nextBatchStatus,
      summary: readiness.summary,
      updatedAt: now,
    })
    .where(eq(schema.bridgeSyncBatch.id, batch.id));

  return readiness;
}
