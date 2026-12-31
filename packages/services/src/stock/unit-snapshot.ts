import { sql } from "drizzle-orm";
import type { createDb } from "@coridawn/db";
import {
  resolveLineConversionSnapshot,
  type LineConversionSnapshot,
  type UnitConversionInputRow,
} from "../inventory/unit-conversion";

export type StockTx = ReturnType<typeof createDb>;

export interface LoadedItemConversionContext {
  id: string;
  itemType: string | null;
  unitId: string | null;
  baseUnit: string | null;
  unitSymbol: string | null;
  unitName: string | null;
  standardCost: string | null;
  standardSellingPrice: string | null;
  conversions: UnitConversionInputRow[];
}

export interface BatchSnapshotLineRequest {
  stockItemId?: string | null;
  enteredQty: string | null | undefined;
  enteredUnitId?: string | null;
  enteredUnitSymbol?: string | null;
  ratePerEnteredUnit?: string | null;
  explicitFactor?: string | null;
}

export interface ResolvedBatchLineSnapshot extends LineConversionSnapshot {
  itemType: string | null;
  baseUnitId: string | null;
  baseUnitSymbol: string | null;
}

/**
 * Loads item base-unit metadata and full alternate-unit conversions for a set
 * of stock items in a single transaction, or all active items if omitted.
 */
export async function loadItemConversionContextsInTx(
  tx: StockTx,
  companyId: string,
  stockItemIds?: ReadonlyArray<string>,
): Promise<Map<string, LoadedItemConversionContext>> {
  const uniqueIds = Array.from(
    new Set((stockItemIds ?? []).map((id) => id.trim()).filter(Boolean)),
  );
  if (stockItemIds !== undefined && uniqueIds.length === 0) {
    return new Map();
  }

  const itemFilter =
    stockItemIds !== undefined
      ? sql`AND i.id IN (${sql.join(
          uniqueIds.map((id) => sql`${id}::uuid`),
          sql`, `,
        )})`
      : sql``;
  const convItemFilter =
    stockItemIds !== undefined
      ? sql`AND c.item_id IN (${sql.join(
          uniqueIds.map((id) => sql`${id}::uuid`),
          sql`, `,
        )})`
      : sql``;

  const [itemRows, convRows] = await Promise.all([
    tx.execute<{
      id: string;
      item_type: string | null;
      unit_id: string | null;
      base_unit: string | null;
      unit_symbol: string | null;
      unit_name: string | null;
      standard_cost: string | null;
      standard_selling_price: string | null;
    }>(sql`
      SELECT i.id::text AS id,
             i.item_type,
             i.unit_id::text AS unit_id,
             i.base_unit,
             u.symbol AS unit_symbol,
             u.name AS unit_name,
             i.standard_cost::text AS standard_cost,
             i.standard_selling_price::text AS standard_selling_price
      FROM stock_item i
      LEFT JOIN unit u ON u.id = i.unit_id AND u.company_id = i.company_id
      WHERE i.company_id = ${companyId}::uuid
        ${itemFilter}
    `),
    tx.execute<{
      item_id: string;
      alt_unit_id: string;
      alt_unit_symbol: string | null;
      alt_unit_name: string | null;
      base_unit_id: string;
      parent_unit_id: string | null;
      parent_unit_symbol: string | null;
      parent_unit_name: string | null;
      parent_factor: string | null;
      purchase_rate: string | null;
      sales_rate: string | null;
      factor: string;
      role: string | null;
      sort_order: number | null;
    }>(sql`
      SELECT c.item_id::text AS item_id,
             c.alt_unit_id::text AS alt_unit_id,
             au.symbol AS alt_unit_symbol,
             au.name AS alt_unit_name,
             c.base_unit_id::text AS base_unit_id,
             c.parent_unit_id::text AS parent_unit_id,
             pu.symbol AS parent_unit_symbol,
             pu.name AS parent_unit_name,
             c.parent_factor::text AS parent_factor,
             c.purchase_rate::text AS purchase_rate,
             c.sales_rate::text AS sales_rate,
             c.factor::text AS factor,
             COALESCE(c.role, 'both') AS role,
             c.sort_order::int AS sort_order
      FROM item_unit_conversion c
      JOIN unit au ON au.id = c.alt_unit_id AND au.company_id = c.company_id
      LEFT JOIN unit pu ON pu.id = c.parent_unit_id AND pu.company_id = c.company_id
      WHERE c.company_id = ${companyId}::uuid
        ${convItemFilter}
      ORDER BY c.sort_order ASC, c.created_at ASC
    `),
  ]);

  const convsByItem = new Map<string, UnitConversionInputRow[]>();
  for (const c of convRows) {
    const entry: UnitConversionInputRow = {
      altUnitId: c.alt_unit_id,
      altUnitSymbol: c.alt_unit_symbol,
      altUnitName: c.alt_unit_name,
      baseUnitId: c.base_unit_id,
      parentUnitId: c.parent_unit_id,
      parentUnitSymbol: c.parent_unit_symbol,
      parentUnitName: c.parent_unit_name,
      parentFactor: c.parent_factor,
      purchaseRate: c.purchase_rate,
      salesRate: c.sales_rate,
      factor: c.factor,
      role: c.role,
      sortOrder: c.sort_order ?? 0,
    };
    const bucket = convsByItem.get(c.item_id);
    if (bucket) bucket.push(entry);
    else convsByItem.set(c.item_id, [entry]);
  }

  const out = new Map<string, LoadedItemConversionContext>();
  for (const r of itemRows) {
    out.set(r.id, {
      id: r.id,
      itemType: r.item_type,
      unitId: r.unit_id,
      baseUnit: r.base_unit,
      unitSymbol: r.unit_symbol,
      unitName: r.unit_name,
      standardCost: r.standard_cost,
      standardSellingPrice: r.standard_selling_price,
      conversions: convsByItem.get(r.id) ?? [],
    });
  }
  return out;
}

/**
 * Resolves immutable conversion snapshots (`enteredQty`, `enteredUnitId`,
 * `conversionFactorToBase`, `baseQty`, `ratePerEnteredUnit`, `baseRate`)
 * for a batch of document lines in one DB round-trip.
 */
export async function resolveBatchLineConversionSnapshotsInTx(
  tx: StockTx,
  companyId: string,
  lines: ReadonlyArray<BatchSnapshotLineRequest>,
): Promise<ResolvedBatchLineSnapshot[]> {
  const itemIds = lines
    .map((l) => l.stockItemId)
    .filter((id): id is string => Boolean(id));
  const ctxMap = await loadItemConversionContextsInTx(tx, companyId, itemIds);

  return lines.map((line) => {
    const item = line.stockItemId
      ? (ctxMap.get(line.stockItemId) ?? null)
      : null;
    const snap = resolveLineConversionSnapshot({
      enteredQty: line.enteredQty,
      enteredUnitId: line.enteredUnitId,
      enteredUnitSymbol: line.enteredUnitSymbol,
      ratePerEnteredUnit: line.ratePerEnteredUnit,
      explicitFactor: line.explicitFactor,
      item,
    });
    return {
      ...snap,
      itemType: item?.itemType ?? null,
      baseUnitId: item?.unitId ?? null,
      baseUnitSymbol:
        item?.unitSymbol ?? item?.baseUnit ?? item?.unitName ?? null,
    };
  });
}

/**
 * Loads alternate unit conversion summaries grouped by stock item id.
 */
export async function loadConversionsByItemMapInTx(
  tx: StockTx,
  companyId: string,
  stockItemIds?: ReadonlyArray<string>,
): Promise<Map<string, UnitConversionInputRow[]>> {
  const ctxMap = await loadItemConversionContextsInTx(
    tx,
    companyId,
    stockItemIds,
  );
  const out = new Map<string, UnitConversionInputRow[]>();
  for (const [itemId, ctx] of ctxMap.entries()) {
    if (ctx.conversions.length > 0) {
      out.set(itemId, ctx.conversions);
    }
  }
  return out;
}
