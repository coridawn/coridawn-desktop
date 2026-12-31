import { sql } from "drizzle-orm";
import Decimal from "decimal.js";
import {
  convertUnitRatio,
  D,
  ensureMoneyDecimalConfig,
  formatFixed,
  formatMoney,
  formatQty,
  round2,
  round4,
} from "@coridawn/contracts/money";
import { createDb, createSql, withTenantTx } from "@coridawn/db";
import {
  classifyStockStatus,
  computeReorderSuggestion,
  type IsoDate,
  type Money,
  type Quantity,
  type ReportScope,
  type StockLevel,
} from "@coridawn/contracts";
import type { UnitConversionInputRow } from "../inventory/unit-conversion";
import { loadConversionsByItemMapInTx } from "./unit-snapshot";

ensureMoneyDecimalConfig();

const pgClient = createSql();

type Tx = ReturnType<typeof createDb>;

/** Quantities are numeric(18,4/6) and values numeric(18,2); both stay strings. */
function asMoney(value: Decimal): Money {
  return formatMoney(value) as Money;
}

function asQuantity(value: Decimal): Quantity {
  return formatQty(value) as Quantity;
}

export type NegativeStockPolicy = "block" | "warn" | "allow";
export type InventoryAccountingMode = "perpetual" | "periodic";

export interface StockConfig {
  inventoryEnabled: boolean;
  inventoryAccountingMode: InventoryAccountingMode;
  negativeStock: NegativeStockPolicy;
  /** Null until the first stock posting provisions the ledger. */
  stockAccountId: string | null;
  cogsAccountId: string | null;
  openingAccountId: string | null;
  differenceAccountId: string | null;
  ppvAccountId: string | null;
  grirAccountId: string | null;
}

export interface MovementRow {
  id: string;
  stockItemId: string;
  stockItemName: string;
  godownId: string | null;
  godownName: string | null;
  direction: "in" | "out";
  kind: "document" | "opening" | "transfer" | "count";
  quantity: Quantity;
  enteredQty?: string | null;
  enteredUnitId?: string | null;
  enteredUnitSymbol?: string | null;
  baseUnitSymbol?: string | null;
  conversionFactor?: string | null;
  baseQty?: string | null;
  ratePerEnteredUnit?: string | null;
  rate: string;
  value: Money;
  occurredOn: IsoDate;
  voucherId: string | null;
  voucherNumber?: string | null;
  purchaseOrderId?: string | null;
  poNumber?: string | null;
  grnId?: string | null;
  grnNumber?: string | null;
  batchName?: string | null;
  expiryDate?: string | null;
  serialNumber?: string | null;
  referenceNote?: string | null;
  displayLabel?: string;
}

export interface BatchExpiryRow {
  stockItemId: string;
  stockItemName: string;
  unitSymbol: string | null;
  branchLabel: string | null;
  godownId: string | null;
  godownName: string | null;
  batchName: string | null;
  manufacturingDate: string | null;
  expiryDate: string | null;
  expiryAlertDays: number;
  quantity: Quantity;
  value: Money;
  daysToExpiry: number | null;
  status: "expired" | "expiring_soon" | "active" | "no_expiry";
}

export interface StockAgingRow {
  stockItemId: string;
  stockItemName: string;
  unitSymbol: string | null;
  godownId: string | null;
  godownName: string | null;
  totalQuantity: Quantity;
  totalValue: Money;
  bucket0To30Qty: Quantity;
  bucket0To30Val: Money;
  bucket31To60Qty: Quantity;
  bucket31To60Val: Money;
  bucket61To90Qty: Quantity;
  bucket61To90Val: Money;
  bucketOver90Qty: Quantity;
  bucketOver90Val: Money;
}

export interface ItemMovementRow extends MovementRow {
  unitSymbol: string | null;
  runningQuantity: Quantity;
  runningValue: Money;
}

export interface StockValueRow {
  stockItemId: string;
  stockItemName: string;
  unitSymbol: string | null;
  conversions?: UnitConversionInputRow[];
  quantity: Quantity;
  /** Weighted-average rate: value over quantity, zero when there is none. */
  valuationRate: Money;
  value: Money;
  reorderLevel: Quantity | null;
  reorderMinOrderQty: Quantity | null;
  reorderMaxOrderQty: Quantity | null;
  suggestedOrderQty: Quantity;
  shortfallQty: Quantity;
  capExceeded: boolean;
  preferredSupplierId: string | null;
  altUnitHint: string | null;
  isLowStock: boolean;
  isOutOfStock: boolean;
}

export interface StockLedgerReconcileLine {
  accountId: string;
  accountName: string;
  subledger: Money;
  gl: Money;
  diff: Money;
  isBalanced: boolean;
}

export interface StockReconcile {
  asOf: IsoDate;
  stockValue: Money;
  ledgerBalance: Money;
  difference: Money;
  isBalanced: boolean;
  perLedger?: StockLedgerReconcileLine[];
}

export interface StockValuation {
  /** Weighted-average levels, always computed per item per godown (D2). */
  getLevels(
    scope: ReportScope,
    options?: {
      asOf?: IsoDate;
      stockItemIds?: string[];
      godownId?: string | null;
      /** Keep one row per godown instead of folding them into the item. */
      splitByGodown?: boolean;
      /** Include godowns marked include_in_stock_reports = false (e.g. third-party stock). */
      includeExcludedGodowns?: boolean;
      /** Restrict to godowns marked include_in_available_stock = true (excludes quarantine/third-party). */
      availableOnly?: boolean;
    },
  ): Promise<StockLevel[]>;
  /** One row per item for the overview screen, including items at zero. */
  listStockValues(
    scope: ReportScope,
    options?: {
      asOf?: IsoDate;
      includeExcludedGodowns?: boolean;
      availableOnly?: boolean;
    },
  ): Promise<StockValueRow[]>;
  /** Items at or below their reorder level. */
  getLowStock(
    scope: ReportScope,
    options?: { asOf?: IsoDate; includeExcludedGodowns?: boolean },
  ): Promise<StockValueRow[]>;
  /** Movement history for one item with running quantity and value. */
  getItemMovements(
    scope: ReportScope,
    stockItemId: string,
    options?: { from?: IsoDate; to?: IsoDate },
  ): Promise<ItemMovementRow[]>;
  listStockMovements(
    scope: ReportScope,
    options?: {
      from?: IsoDate;
      to?: IsoDate;
      stockItemId?: string;
      godownId?: string | null;
      includeExcludedGodowns?: boolean;
      limit?: number;
    },
  ): Promise<MovementRow[]>;
  listBatchExpirySummary(
    scope: ReportScope,
    options?: {
      asOf?: IsoDate;
      stockItemId?: string;
      godownId?: string | null;
      expiringWithinDays?: number;
      includeExcludedGodowns?: boolean;
    },
  ): Promise<BatchExpiryRow[]>;
  listStockAging(
    scope: ReportScope,
    options?: {
      asOf?: IsoDate;
      godownId?: string | null;
      splitByGodown?: boolean;
      includeExcludedGodowns?: boolean;
    },
  ): Promise<StockAgingRow[]>;
  /** Stock value against the stock-in-hand ledger balance at the same date. */
  reconcile(
    scope: ReportScope,
    options?: { asOf?: IsoDate; includeExcludedGodowns?: boolean },
  ): Promise<StockReconcile>;
  getConfig(scope: ReportScope): Promise<StockConfig>;
  setNegativeStockPolicy(
    scope: ReportScope,
    policy: NegativeStockPolicy,
  ): Promise<StockConfig>;
  setInventoryAccountingMode(
    scope: ReportScope,
    mode: InventoryAccountingMode,
  ): Promise<StockConfig>;
}

type RawLevel = {
  stock_item_id: string;
  stock_item_name: string;
  godown_id: string | null;
  godown_name: string | null;
  unit_symbol: string | null;
  reorder_level: string | null;
  reorder_min_order_qty: string | null;
  reorder_max_order_qty: string | null;
  minimum_order_qty: string | null;
  preferred_supplier_id: string | null;
  alt_unit_symbol: string | null;
  alt_factor: string | null;
  qty: string;
  val: string;
  opening_qty?: string;
  opening_val?: string;
  inward_qty?: string;
  inward_val?: string;
  outward_qty?: string;
  outward_val?: string;
};

function levelsAt(
  scope: ReportScope,
  asOf: IsoDate,
  options?: {
    stockItemIds?: string[];
    godownId?: string | null;
    includeExcludedGodowns?: boolean;
    availableOnly?: boolean;
  },
): Promise<RawLevel[]> {
  const from = scope.period.from;
  const itemFilter = options?.stockItemIds?.length
    ? sql`AND m.stock_item_id IN (${sql.join(
        options.stockItemIds.map((id) => sql`${id}::uuid`),
        sql`, `,
      )})`
    : sql``;
  const godownFilter =
    options?.godownId === undefined
      ? sql``
      : options.godownId === null
        ? sql`AND m.godown_id IS NULL`
        : sql`AND m.godown_id = ${options.godownId}::uuid`;
  // Respect godown visibility flags unless caller explicitly asks for excluded godowns or queries a specific godownId
  const reportVisibilityFilter =
    options?.includeExcludedGodowns || options?.godownId !== undefined
      ? sql``
      : sql`AND (m.godown_id IS NULL OR COALESCE(g.include_in_stock_reports, true) = true)`;
  const availabilityFilter = options?.availableOnly
    ? sql`AND (m.godown_id IS NULL OR COALESCE(g.include_in_available_stock, true) = true)`
    : sql``;
  return withTenantTx(pgClient, scope.companyId, scope.userId, (tx) =>
    tx.execute<RawLevel>(sql`
      SELECT m.stock_item_id,
             i.name AS stock_item_name,
             m.godown_id,
             g.name AS godown_name,
             u.symbol AS unit_symbol,
             i.reorder_level::text AS reorder_level,
             i.reorder_min_order_qty::text AS reorder_min_order_qty,
             i.reorder_max_order_qty::text AS reorder_max_order_qty,
             i.minimum_order_qty::text AS minimum_order_qty,
             i.preferred_supplier_id::text AS preferred_supplier_id,
             alt.alt_unit_symbol,
             alt.alt_factor,
             COALESCE(SUM(CASE WHEN m.direction = 'in'
                               THEN m.quantity ELSE -m.quantity END), 0)::text AS qty,
             COALESCE(SUM(CASE WHEN m.direction = 'in'
                               THEN m.value ELSE -m.value END), 0)::text AS val,
             COALESCE(SUM(CASE
               WHEN m.occurred_on < ${from} OR (m.kind = 'opening' AND m.occurred_on <= ${asOf})
               THEN (CASE WHEN m.direction = 'in' THEN m.quantity ELSE -m.quantity END)
               ELSE 0
             END), 0)::text AS opening_qty,
             COALESCE(SUM(CASE
               WHEN m.occurred_on < ${from} OR (m.kind = 'opening' AND m.occurred_on <= ${asOf})
               THEN (CASE WHEN m.direction = 'in' THEN m.value ELSE -m.value END)
               ELSE 0
             END), 0)::text AS opening_val,
             COALESCE(SUM(CASE
               WHEN m.occurred_on >= ${from} AND m.occurred_on <= ${asOf} AND m.kind <> 'opening' AND m.direction = 'in'
               THEN m.quantity ELSE 0
             END), 0)::text AS inward_qty,
             COALESCE(SUM(CASE
               WHEN m.occurred_on >= ${from} AND m.occurred_on <= ${asOf} AND m.kind <> 'opening' AND m.direction = 'in'
               THEN m.value ELSE 0
             END), 0)::text AS inward_val,
             COALESCE(SUM(CASE
               WHEN m.occurred_on >= ${from} AND m.occurred_on <= ${asOf} AND m.kind <> 'opening' AND m.direction = 'out'
               THEN m.quantity ELSE 0
             END), 0)::text AS outward_qty,
             COALESCE(SUM(CASE
               WHEN m.occurred_on >= ${from} AND m.occurred_on <= ${asOf} AND m.kind <> 'opening' AND m.direction = 'out'
               THEN m.value ELSE 0
             END), 0)::text AS outward_val
      FROM stock_movement m
        JOIN stock_item i ON i.id = m.stock_item_id
        LEFT JOIN godown g ON g.id = m.godown_id
        LEFT JOIN unit u ON u.id = i.unit_id
        LEFT JOIN LATERAL (
          SELECT COALESCE(au.symbol, au.name) AS alt_unit_symbol,
                 iuc.factor::text AS alt_factor
          FROM item_unit_conversion iuc
          JOIN unit au ON au.id = iuc.alt_unit_id AND au.company_id = iuc.company_id
          WHERE iuc.company_id = i.company_id AND iuc.item_id = i.id
          ORDER BY iuc.sort_order ASC
          LIMIT 1
        ) alt ON true
      WHERE m.company_id = ${scope.companyId}::uuid
        AND m.occurred_on <= ${asOf}
        ${itemFilter}
        ${godownFilter}
        ${reportVisibilityFilter}
        ${availabilityFilter}
      GROUP BY m.stock_item_id, i.name, m.godown_id, g.name, u.symbol,
               i.reorder_level, i.reorder_min_order_qty, i.reorder_max_order_qty,
               i.minimum_order_qty, i.preferred_supplier_id,
               alt.alt_unit_symbol, alt.alt_factor
      ORDER BY i.name, g.name NULLS FIRST
    `),
  );
}

/**
 * Folds the godown-level rows of one item into a single level. Value and
 * quantity add; the rate is re-derived, which is what a weighted average over
 * locations is.
 */
function foldByItem(rows: RawLevel[]): RawLevel[] {
  const byItem = new Map<string, RawLevel>();
  for (const row of rows) {
    const seen = byItem.get(row.stock_item_id);
    if (!seen) {
      byItem.set(row.stock_item_id, {
        ...row,
        godown_id: null,
        godown_name: null,
      });
      continue;
    }
    seen.qty = asQuantity(D(seen.qty).plus(row.qty));
    seen.val = asMoney(D(seen.val).plus(row.val));
    seen.opening_qty = asQuantity(
      D(seen.opening_qty ?? "0").plus(row.opening_qty ?? "0"),
    );
    seen.opening_val = asMoney(
      D(seen.opening_val ?? "0").plus(row.opening_val ?? "0"),
    );
    seen.inward_qty = asQuantity(
      D(seen.inward_qty ?? "0").plus(row.inward_qty ?? "0"),
    );
    seen.inward_val = asMoney(
      D(seen.inward_val ?? "0").plus(row.inward_val ?? "0"),
    );
    seen.outward_qty = asQuantity(
      D(seen.outward_qty ?? "0").plus(row.outward_qty ?? "0"),
    );
    seen.outward_val = asMoney(
      D(seen.outward_val ?? "0").plus(row.outward_val ?? "0"),
    );
  }
  return [...byItem.values()];
}

function rateOf(value: Decimal, qty: Decimal): Money {
  if (qty.lte(0)) return "0.00" as Money;
  const raw = round4(value.div(qty));
  const dp = Math.min(4, Math.max(2, raw.decimalPlaces()));
  return formatFixed(raw, dp) as Money;
}

function toValueRow(row: RawLevel): StockValueRow {
  const qty = new Decimal(row.qty);
  const val = new Decimal(row.val);
  const reorderLevel = row.reorder_level
    ? asQuantity(new Decimal(row.reorder_level))
    : null;
  const effectiveMinRaw = row.reorder_min_order_qty ?? row.minimum_order_qty;
  const reorderMinOrderQty = effectiveMinRaw
    ? asQuantity(new Decimal(effectiveMinRaw))
    : null;
  const reorderMaxOrderQty = row.reorder_max_order_qty
    ? asQuantity(new Decimal(row.reorder_max_order_qty))
    : null;
  const suggestion = computeReorderSuggestion({
    currentAvailableStock: asQuantity(qty),
    reorderLevel: row.reorder_level,
    minOrderQty: effectiveMinRaw,
    maxOrderQty: row.reorder_max_order_qty,
    baseUnitLabel: row.unit_symbol,
    primaryAltConversion:
      row.alt_unit_symbol && row.alt_factor
        ? {
            altUnitSymbol: row.alt_unit_symbol,
            baseUnitSymbol: row.unit_symbol,
            factor: row.alt_factor,
          }
        : null,
  });
  const status = classifyStockStatus({
    quantity: asQuantity(qty),
    reorderLevel,
  });
  return {
    stockItemId: row.stock_item_id,
    stockItemName: row.stock_item_name,
    unitSymbol: row.unit_symbol,
    quantity: asQuantity(qty),
    valuationRate: rateOf(val, qty),
    value: asMoney(val),
    reorderLevel,
    reorderMinOrderQty,
    reorderMaxOrderQty,
    suggestedOrderQty: suggestion.suggestedOrderQty as Quantity,
    shortfallQty: suggestion.shortfallQty as Quantity,
    capExceeded: suggestion.capExceeded,
    preferredSupplierId: row.preferred_supplier_id ?? null,
    altUnitHint: suggestion.altUnitHint,
    isLowStock: status.isLowStock,
    isOutOfStock: status.isOutOfStock,
  };
}

type RawMovement = {
  id: string;
  stock_item_id: string;
  stock_item_name: string;
  godown_id: string | null;
  godown_name: string | null;
  unit_symbol: string | null;
  direction: "in" | "out";
  kind: "document" | "opening" | "transfer" | "count";
  quantity: string;
  entered_qty?: string | null;
  entered_unit_id?: string | null;
  entered_unit_symbol?: string | null;
  conversion_factor?: string | null;
  base_qty?: string | null;
  rate_per_entered_unit?: string | null;
  rate: string;
  value: string;
  occurred_on: string;
  voucher_id: string | null;
  voucher_number: string | null;
  purchase_order_id: string | null;
  po_number: string | null;
  grn_id: string | null;
  grn_number: string | null;
  batch_name?: string | null;
  expiry_date?: string | null;
  serial_number?: string | null;
  reference_note: string | null;
};

type ConfigSqlRow = {
  inventory_enabled: boolean;
  inventory_accounting_mode?: string | null;
  negative_stock: NegativeStockPolicy;
  stock_account_id: string | null;
  cogs_account_id: string | null;
  opening_account_id: string | null;
  difference_account_id: string | null;
  ppv_account_id?: string | null;
  grir_account_id?: string | null;
};

export function createStockValuation(): StockValuation {
  return {
    async getLevels(scope, options) {
      const asOf = options?.asOf ?? scope.period.to;
      const rows = await levelsAt(scope, asOf, options);
      const shown = options?.splitByGodown ? rows : foldByItem(rows);
      return shown.map((row) => {
        const qty = new Decimal(row.qty);
        const val = new Decimal(row.val);
        return {
          stockItemId: row.stock_item_id,
          stockItemName: row.stock_item_name,
          godownId: row.godown_id,
          godownName: row.godown_name,
          unitSymbol: row.unit_symbol,
          quantity: asQuantity(qty),
          valuationRate: rateOf(val, qty),
          value: asMoney(val),
          reorderLevel: row.reorder_level
            ? asQuantity(new Decimal(row.reorder_level))
            : null,
          openingQuantity: asQuantity(new Decimal(row.opening_qty ?? "0")),
          openingValue: asMoney(new Decimal(row.opening_val ?? "0")),
          inwardQuantity: asQuantity(new Decimal(row.inward_qty ?? "0")),
          inwardValue: asMoney(new Decimal(row.inward_val ?? "0")),
          outwardQuantity: asQuantity(new Decimal(row.outward_qty ?? "0")),
          outwardValue: asMoney(new Decimal(row.outward_val ?? "0")),
        } satisfies StockLevel;
      });
    },

    async listStockValues(scope, options) {
      const asOf = options?.asOf ?? scope.period.to;
      const rows = foldByItem(
        await levelsAt(scope, asOf, {
          includeExcludedGodowns: options?.includeExcludedGodowns,
          availableOnly: options?.availableOnly,
        }),
      );
      const itemsAndConvs = await withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
          const [itemList, convsMap] = await Promise.all([
            tx.execute<RawLevel>(sql`
              SELECT i.id AS stock_item_id,
                     i.name AS stock_item_name,
                     NULL::uuid AS godown_id,
                     NULL::text AS godown_name,
                     u.symbol AS unit_symbol,
                     i.reorder_level::text AS reorder_level,
                     i.reorder_min_order_qty::text AS reorder_min_order_qty,
                     i.reorder_max_order_qty::text AS reorder_max_order_qty,
                     i.minimum_order_qty::text AS minimum_order_qty,
                     i.preferred_supplier_id::text AS preferred_supplier_id,
                     alt.alt_unit_symbol,
                     alt.alt_factor,
                     '0.0000'::text AS qty,
                     '0.00'::text AS val
              FROM stock_item i
                LEFT JOIN unit u ON u.id = i.unit_id
                LEFT JOIN LATERAL (
                  SELECT COALESCE(au.symbol, au.name) AS alt_unit_symbol,
                         iuc.factor::text AS alt_factor
                  FROM item_unit_conversion iuc
                  JOIN unit au ON au.id = iuc.alt_unit_id AND au.company_id = iuc.company_id
                  WHERE iuc.company_id = i.company_id AND iuc.item_id = i.id
                  ORDER BY iuc.sort_order ASC
                  LIMIT 1
                ) alt ON true
              WHERE i.company_id = ${scope.companyId}::uuid
                AND i.is_active
                AND COALESCE(i.item_type, 'stock') <> 'service'
              ORDER BY i.name
            `),
            loadConversionsByItemMapInTx(tx, scope.companyId),
          ]);
          return { itemList, convsMap };
        },
      );
      const byItem = new Map(rows.map((row) => [row.stock_item_id, row]));
      for (const item of itemsAndConvs.itemList) {
        if (!byItem.has(item.stock_item_id))
          byItem.set(item.stock_item_id, item);
      }
      return [...byItem.values()].map((row) => ({
        ...toValueRow(row),
        conversions: itemsAndConvs.convsMap.get(row.stock_item_id) ?? [],
      }));
    },

    async getLowStock(scope, options) {
      const values = await this.listStockValues(scope, {
        asOf: options?.asOf,
        includeExcludedGodowns: options?.includeExcludedGodowns,
        availableOnly: !options?.includeExcludedGodowns,
      });
      return values.filter(
        (row) => row.reorderLevel !== null && row.isLowStock,
      );
    },

    async getItemMovements(scope, stockItemId, options) {
      const from = options?.from;
      const to = options?.to ?? scope.period.to;
      /** Movements before the window still move the running balance. */
      const opening = from
        ? await withTenantTx(pgClient, scope.companyId, scope.userId, (tx) =>
            tx.execute<{ qty: string; val: string }>(sql`
                SELECT COALESCE(SUM(CASE WHEN direction = 'in' THEN quantity
                                         ELSE -quantity END), 0)::text AS qty,
                       COALESCE(SUM(CASE WHEN direction = 'in' THEN value
                                         ELSE -value END), 0)::text AS val
                FROM stock_movement
                WHERE company_id = ${scope.companyId}::uuid
                  AND stock_item_id = ${stockItemId}::uuid
                  AND occurred_on < ${from}
              `),
          )
        : [];
      const rows = await withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        (tx) =>
          tx.execute<RawMovement>(sql`
            SELECT m.id, m.stock_item_id, i.name AS stock_item_name,
                   m.godown_id, g.name AS godown_name, u.symbol AS unit_symbol,
                   m.direction, m.kind, m.quantity::text,
                   m.entered_qty::text, m.entered_unit_id::text,
                   m.entered_unit_symbol, m.conversion_factor::text,
                   m.base_qty::text, m.rate_per_entered_unit::text,
                   m.rate::text,
                   m.value::text, m.occurred_on::text, m.voucher_id,
                   v.voucher_number,
                   m.purchase_order_id::text, po.po_number,
                   m.grn_id::text, grn.grn_number,
                   m.batch_name, m.expiry_date::text, m.serial_number,
                   m.reference_note
            FROM stock_movement m
              JOIN stock_item i ON i.id = m.stock_item_id
              LEFT JOIN godown g ON g.id = m.godown_id
              LEFT JOIN unit u ON u.id = i.unit_id
              LEFT JOIN voucher v ON v.id = m.voucher_id
              LEFT JOIN purchase_order po ON po.id = m.purchase_order_id
              LEFT JOIN goods_receipt_note grn ON grn.id = m.grn_id
            WHERE m.company_id = ${scope.companyId}::uuid
              AND m.stock_item_id = ${stockItemId}::uuid
              ${from ? sql`AND m.occurred_on >= ${from}` : sql``}
              AND m.occurred_on <= ${to}
            ORDER BY m.occurred_on, m.id
          `),
      );
      let qty = new Decimal(opening[0]?.qty ?? "0");
      let val = new Decimal(opening[0]?.val ?? "0");
      const history: ItemMovementRow[] = [];
      for (const row of rows) {
        const movementQty = new Decimal(row.quantity);
        const movementValue = new Decimal(row.value);
        if (row.direction === "in") {
          qty = qty.plus(movementQty);
          val = val.plus(movementValue);
        } else {
          qty = qty.minus(movementQty);
          val = val.minus(movementValue);
        }
        const sourceName =
          row.grn_number ??
          row.voucher_number ??
          row.po_number ??
          (row.kind === "opening"
            ? "Opening stock"
            : row.kind === "transfer"
              ? "Stock transfer"
              : row.kind === "count"
                ? "Stock adjustment"
                : "Stock entry");
        const dirTag = row.direction === "in" ? "IN" : "OUT";
        const displayLabel = [
          sourceName,
          `${dirTag} ${asQuantity(movementQty)}`,
          row.godown_name ?? null,
        ]
          .filter(Boolean)
          .join(" · ");

        history.push({
          id: row.id,
          stockItemId: row.stock_item_id,
          stockItemName: row.stock_item_name,
          godownId: row.godown_id,
          godownName: row.godown_name,
          direction: row.direction,
          kind: row.kind,
          quantity: asQuantity(movementQty),
          enteredQty: row.entered_qty ?? row.quantity,
          enteredUnitId: row.entered_unit_id ?? null,
          enteredUnitSymbol: row.entered_unit_symbol ?? row.unit_symbol,
          conversionFactor: row.conversion_factor ?? "1.000000",
          baseQty: row.base_qty ?? row.quantity,
          ratePerEnteredUnit: row.rate_per_entered_unit ?? row.rate,
          rate: row.rate,
          value: asMoney(movementValue),
          occurredOn: row.occurred_on as IsoDate,
          voucherId: row.voucher_id,
          voucherNumber: row.voucher_number,
          purchaseOrderId: row.purchase_order_id,
          poNumber: row.po_number,
          grnId: row.grn_id,
          grnNumber: row.grn_number,
          batchName: row.batch_name ?? null,
          expiryDate: row.expiry_date ?? null,
          serialNumber: row.serial_number ?? null,
          referenceNote: row.reference_note,
          displayLabel,
          unitSymbol: row.unit_symbol,
          runningQuantity: asQuantity(qty),
          runningValue: asMoney(val),
        });
      }
      return history;
    },

    async listStockMovements(scope, options) {
      const from = options?.from;
      const to = options?.to ?? scope.period.to;
      const limit = Math.min(Math.max(options?.limit ?? 500, 1), 2000);
      const itemFilter = options?.stockItemId
        ? sql`AND m.stock_item_id = ${options.stockItemId}::uuid`
        : sql``;
      const godownFilter =
        options?.godownId === undefined
          ? sql``
          : options.godownId === null
            ? sql`AND m.godown_id IS NULL`
            : sql`AND m.godown_id = ${options.godownId}::uuid`;
      const reportVisibilityFilter =
        options?.includeExcludedGodowns || options?.godownId !== undefined
          ? sql``
          : sql`AND (m.godown_id IS NULL OR COALESCE(g.include_in_stock_reports, true) = true)`;
      const rows = await withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        (tx) =>
          tx.execute<RawMovement & { unit_symbol: string | null }>(sql`
            SELECT m.id, m.stock_item_id, i.name AS stock_item_name,
                   m.godown_id, g.name AS godown_name, u.symbol AS unit_symbol,
                   m.direction, m.kind, m.quantity::text,
                   m.entered_qty::text, m.entered_unit_id::text,
                   m.entered_unit_symbol, m.conversion_factor::text,
                   m.base_qty::text, m.rate_per_entered_unit::text,
                   m.rate::text,
                   m.value::text, m.occurred_on::text, m.voucher_id,
                   v.voucher_number,
                   m.purchase_order_id::text, po.po_number,
                   m.grn_id::text, grn.grn_number,
                   m.batch_name, m.expiry_date::text, m.serial_number,
                   m.reference_note
            FROM stock_movement m
              JOIN stock_item i ON i.id = m.stock_item_id
              LEFT JOIN godown g ON g.id = m.godown_id
              LEFT JOIN unit u ON u.id = i.unit_id
              LEFT JOIN voucher v ON v.id = m.voucher_id
              LEFT JOIN purchase_order po ON po.id = m.purchase_order_id
              LEFT JOIN goods_receipt_note grn ON grn.id = m.grn_id
            WHERE m.company_id = ${scope.companyId}::uuid
              ${from ? sql`AND m.occurred_on >= ${from}` : sql``}
              AND m.occurred_on <= ${to}
              ${itemFilter}
              ${godownFilter}
              ${reportVisibilityFilter}
            ORDER BY m.occurred_on DESC, m.created_at DESC, m.id DESC
            LIMIT ${limit}
          `),
      );
      return rows.map((row) => ({
        id: row.id,
        stockItemId: row.stock_item_id,
        stockItemName: row.stock_item_name,
        godownId: row.godown_id,
        godownName: row.godown_name,
        direction: row.direction,
        kind: row.kind,
        quantity: asQuantity(new Decimal(row.quantity)),
        enteredQty: row.entered_qty ?? row.quantity,
        enteredUnitId: row.entered_unit_id ?? null,
        enteredUnitSymbol: row.entered_unit_symbol ?? row.unit_symbol,
        baseUnitSymbol: row.unit_symbol,
        conversionFactor: row.conversion_factor ?? "1.000000",
        baseQty: row.base_qty ?? row.quantity,
        ratePerEnteredUnit: row.rate_per_entered_unit ?? row.rate,
        rate: row.rate,
        value: asMoney(new Decimal(row.value)),
        occurredOn: row.occurred_on as IsoDate,
        voucherId: row.voucher_id,
        voucherNumber: row.voucher_number,
        purchaseOrderId: row.purchase_order_id,
        poNumber: row.po_number,
        grnId: row.grn_id,
        grnNumber: row.grn_number,
        batchName: row.batch_name ?? null,
        expiryDate: row.expiry_date ?? null,
        serialNumber: row.serial_number ?? null,
        referenceNote: row.reference_note,
      }));
    },

    async listBatchExpirySummary(scope, options) {
      const asOf = options?.asOf ?? scope.period.to;
      const defaultSoonDays = options?.expiringWithinDays ?? 30;
      const itemFilter = options?.stockItemId
        ? sql`AND m.stock_item_id = ${options.stockItemId}::uuid`
        : sql``;
      const godownFilter =
        options?.godownId === undefined
          ? sql``
          : options.godownId === null
            ? sql`AND m.godown_id IS NULL`
            : sql`AND m.godown_id = ${options.godownId}::uuid`;
      const reportVisibilityFilter =
        options?.includeExcludedGodowns || options?.godownId !== undefined
          ? sql``
          : sql`AND (m.godown_id IS NULL OR COALESCE(g.include_in_stock_reports, true) = true)`;
      const rows = await withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        (tx) =>
          tx.execute<{
            stock_item_id: string;
            stock_item_name: string;
            unit_symbol: string | null;
            branch_label: string | null;
            godown_id: string | null;
            godown_name: string | null;
            batch_name: string | null;
            manufacturing_date: string | null;
            expiry_date: string | null;
            expiry_alert_days: number;
            qty: string;
            val: string;
            days_to_expiry: number | null;
          }>(sql`
            SELECT m.stock_item_id,
                   i.name AS stock_item_name,
                   u.symbol AS unit_symbol,
                   COALESCE(so.branch_label, g.branch_gstin, pg.name, g.parent_name) AS branch_label,
                   m.godown_id,
                   g.name AS godown_name,
                   m.batch_name,
                   COALESCE(MIN(m.manufacturing_date), MIN(so.manufacturing_date))::text AS manufacturing_date,
                   m.expiry_date::text AS expiry_date,
                   COALESCE(i.expiry_alert_days, ${defaultSoonDays})::int AS expiry_alert_days,
                   SUM(CASE WHEN m.direction = 'in' THEN m.quantity ELSE -m.quantity END)::text AS qty,
                   SUM(CASE WHEN m.direction = 'in' THEN m.value ELSE -m.value END)::text AS val,
                   CASE
                     WHEN m.expiry_date IS NULL THEN NULL
                     ELSE (m.expiry_date - ${asOf}::date)::int
                   END AS days_to_expiry
            FROM stock_movement m
              JOIN stock_item i ON i.id = m.stock_item_id
              LEFT JOIN godown g ON g.id = m.godown_id
              LEFT JOIN godown pg ON pg.id = g.parent_id AND pg.company_id = g.company_id
              LEFT JOIN unit u ON u.id = i.unit_id
              LEFT JOIN LATERAL (
                SELECT so0.branch_label, so0.manufacturing_date
                FROM stock_opening so0
                WHERE so0.company_id = m.company_id
                  AND so0.stock_item_id = m.stock_item_id
                  AND so0.godown_id IS NOT DISTINCT FROM m.godown_id
                  AND so0.batch_name IS NOT DISTINCT FROM m.batch_name
                LIMIT 1
              ) so ON true
            WHERE m.company_id = ${scope.companyId}::uuid
              AND m.occurred_on <= ${asOf}::date
              AND (i.is_batch_wise = true OR i.track_expiry = true OR m.batch_name IS NOT NULL OR m.expiry_date IS NOT NULL)
              ${itemFilter}
              ${godownFilter}
              ${reportVisibilityFilter}
            GROUP BY m.stock_item_id, i.name, u.symbol,
                     COALESCE(so.branch_label, g.branch_gstin, pg.name, g.parent_name),
                     m.godown_id, g.name,
                     m.batch_name, m.expiry_date, i.expiry_alert_days
            HAVING SUM(CASE WHEN m.direction = 'in' THEN m.quantity ELSE -m.quantity END) <> 0
            ORDER BY m.expiry_date ASC NULLS LAST, i.name, m.batch_name NULLS LAST
          `),
      );
      return rows.map((row) => {
        const dte = row.days_to_expiry;
        const alertWindow =
          options?.expiringWithinDays ??
          (parseInt(String(row.expiry_alert_days ?? 30), 10) || 30);
        const status: BatchExpiryRow["status"] =
          dte === null
            ? "no_expiry"
            : dte < 0
              ? "expired"
              : dte <= alertWindow
                ? "expiring_soon"
                : "active";
        return {
          stockItemId: row.stock_item_id,
          stockItemName: row.stock_item_name,
          unitSymbol: row.unit_symbol,
          branchLabel: row.branch_label,
          godownId: row.godown_id,
          godownName: row.godown_name,
          batchName: row.batch_name,
          manufacturingDate: row.manufacturing_date,
          expiryDate: row.expiry_date,
          expiryAlertDays:
            parseInt(String(row.expiry_alert_days ?? 30), 10) || 30,
          quantity: asQuantity(new Decimal(row.qty)),
          value: asMoney(new Decimal(row.val)),
          daysToExpiry: dte,
          status,
        };
      });
    },

    async listStockAging(scope, options) {
      const asOf = options?.asOf ?? scope.period.to;
      const levels = await this.getLevels(scope, {
        asOf,
        godownId: options?.godownId,
        splitByGodown: options?.splitByGodown ?? false,
        includeExcludedGodowns: options?.includeExcludedGodowns,
      });
      const positiveLevels = levels.filter((lvl) =>
        new Decimal(lvl.quantity).gt(0),
      );
      if (positiveLevels.length === 0) return [];

      const godownFilter =
        options?.godownId === undefined
          ? sql``
          : options.godownId === null
            ? sql`AND m.godown_id IS NULL`
            : sql`AND m.godown_id = ${options.godownId}::uuid`;

      type InflowLayer = {
        stock_item_id: string;
        godown_id: string | null;
        quantity: string;
        value: string;
        age_days: number;
      };
      const inflows = await withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        (tx) =>
          tx.execute<InflowLayer>(sql`
            SELECT m.stock_item_id,
                   m.godown_id,
                   m.quantity::text,
                   m.value::text,
                   GREATEST(0, (${asOf}::date - m.occurred_on)::int) AS age_days
            FROM stock_movement m
            WHERE m.company_id = ${scope.companyId}::uuid
              AND m.direction = 'in'
              AND m.occurred_on <= ${asOf}::date
              ${godownFilter}
            ORDER BY m.occurred_on DESC, m.created_at DESC, m.id DESC
          `),
      );

      const splitByGodown = Boolean(options?.splitByGodown);
      const flowsByKey = new Map<string, InflowLayer[]>();
      for (const flow of inflows) {
        const key = splitByGodown
          ? `${flow.stock_item_id}::${flow.godown_id ?? ""}`
          : flow.stock_item_id;
        const list = flowsByKey.get(key) ?? [];
        list.push(flow);
        flowsByKey.set(key, list);
      }

      return positiveLevels.map((lvl) => {
        const key = splitByGodown
          ? `${lvl.stockItemId}::${lvl.godownId ?? ""}`
          : lvl.stockItemId;
        const layers = flowsByKey.get(key) ?? [];
        let remainingQty = new Decimal(lvl.quantity);
        let b0Qty = new Decimal(0);
        let b0Val = new Decimal(0);
        let b31Qty = new Decimal(0);
        let b31Val = new Decimal(0);
        let b61Qty = new Decimal(0);
        let b61Val = new Decimal(0);
        let b90Qty = new Decimal(0);
        let b90Val = new Decimal(0);

        for (const layer of layers) {
          if (remainingQty.lte(0)) break;
          const layerQty = new Decimal(layer.quantity);
          if (layerQty.lte(0)) continue;
          const takeQty = Decimal.min(remainingQty, layerQty);
          const layerVal = new Decimal(layer.value);
          const takeVal = layerQty.eq(takeQty)
            ? layerVal
            : layerVal.times(takeQty).div(layerQty);
          remainingQty = remainingQty.minus(takeQty);

          if (layer.age_days <= 30) {
            b0Qty = b0Qty.plus(takeQty);
            b0Val = b0Val.plus(takeVal);
          } else if (layer.age_days <= 60) {
            b31Qty = b31Qty.plus(takeQty);
            b31Val = b31Val.plus(takeVal);
          } else if (layer.age_days <= 90) {
            b61Qty = b61Qty.plus(takeQty);
            b61Val = b61Val.plus(takeVal);
          } else {
            b90Qty = b90Qty.plus(takeQty);
            b90Val = b90Val.plus(takeVal);
          }
        }

        if (remainingQty.gt(0)) {
          const avgRate = new Decimal(lvl.valuationRate);
          b90Qty = b90Qty.plus(remainingQty);
          b90Val = b90Val.plus(remainingQty.times(avgRate));
        }

        return {
          stockItemId: lvl.stockItemId,
          stockItemName: lvl.stockItemName,
          unitSymbol: lvl.unitSymbol,
          godownId: lvl.godownId,
          godownName: lvl.godownName,
          totalQuantity: lvl.quantity,
          totalValue: lvl.value,
          bucket0To30Qty: asQuantity(b0Qty),
          bucket0To30Val: asMoney(b0Val),
          bucket31To60Qty: asQuantity(b31Qty),
          bucket31To60Val: asMoney(b31Val),
          bucket61To90Qty: asQuantity(b61Qty),
          bucket61To90Val: asMoney(b61Val),
          bucketOver90Qty: asQuantity(b90Qty),
          bucketOver90Val: asMoney(b90Val),
        };
      });
    },

    async reconcile(scope, options) {
      const asOf = options?.asOf ?? scope.period.to;
      const config = await this.getConfig(scope);
      const rows = foldByItem(
        await levelsAt(scope, asOf, {
          includeExcludedGodowns: options?.includeExcludedGodowns,
        }),
      );
      const stockValue = rows.reduce(
        (sum, row) => sum.plus(row.val),
        new Decimal(0),
      );
      const reportVisibilityFilter = options?.includeExcludedGodowns
        ? sql``
        : sql`AND (m.godown_id IS NULL OR COALESCE(gd.include_in_stock_reports, true) = true)`;
      const reconRows = await withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        (tx) =>
          tx.execute<{
            account_id: string;
            account_name: string;
            subledger_value: string;
            gl_balance: string;
          }>(sql`
            WITH default_stock_ledger AS (
              SELECT DISTINCT ON (a.company_id)
                a.company_id,
                a.id AS account_id
              FROM account a
              LEFT JOIN account_group g
                ON g.id = a.account_group_id AND g.company_id = a.company_id
              WHERE a.company_id = ${scope.companyId}::uuid
                AND (g.reserved_key = 'stock_in_hand' OR LOWER(a.name) = 'stock-in-hand')
              ORDER BY a.company_id, (LOWER(a.name) = 'stock-in-hand') DESC, a.created_at ASC
            ),
            item_subledger AS (
              SELECT
                COALESCE(si.stock_account_id, si.asset_account_id, sg.stock_account_id, sc.stock_account_id, dsl.account_id) AS account_id,
                COALESCE(SUM(CASE WHEN m.direction = 'in' THEN m.value ELSE -m.value END), 0)::numeric(18, 2) AS subledger_value
              FROM stock_movement m
              JOIN stock_item si
                ON si.id = m.stock_item_id AND si.company_id = m.company_id
              LEFT JOIN stock_group sg
                ON sg.id = si.stock_group_id AND sg.company_id = si.company_id
              LEFT JOIN stock_config sc
                ON sc.company_id = m.company_id
              LEFT JOIN godown gd
                ON gd.id = m.godown_id AND gd.company_id = m.company_id
              LEFT JOIN default_stock_ledger dsl
                ON dsl.company_id = m.company_id
              WHERE m.company_id = ${scope.companyId}::uuid
                AND m.occurred_on <= ${asOf}
                ${reportVisibilityFilter}
              GROUP BY COALESCE(si.stock_account_id, si.asset_account_id, sg.stock_account_id, sc.stock_account_id, dsl.account_id)
            ),
            mapped_accounts AS (
              SELECT DISTINCT account_id FROM item_subledger WHERE account_id IS NOT NULL
              UNION
              SELECT sc.stock_account_id AS account_id
              FROM stock_config sc
              WHERE sc.company_id = ${scope.companyId}::uuid
                AND sc.stock_account_id IS NOT NULL
              UNION
              SELECT account_id FROM default_stock_ledger
            )
            SELECT
              ma.account_id::text AS account_id,
              a.name AS account_name,
              COALESCE(isub.subledger_value, 0)::text AS subledger_value,
              (
                (CASE WHEN a.opening_balance_type = 'Cr' THEN -COALESCE(a.opening_balance, 0) ELSE COALESCE(a.opening_balance, 0) END)
                + COALESCE((
                  SELECT SUM(vl.debit - vl.credit)
                  FROM voucher_line vl
                    JOIN voucher v ON v.id = vl.voucher_id AND v.company_id = vl.company_id
                  WHERE vl.account_id = a.id
                    AND vl.company_id = a.company_id
                    AND v.status IN ('posted', 'reversed', 'amended')
                    AND NOT COALESCE(v.is_cancelled, false)
                    AND NOT COALESCE(v.is_optional, false)
                    AND NOT COALESCE(v.is_post_dated, false)
                    AND v.voucher_type <> 'memorandum'
                    AND v.date <= ${asOf}
                ), 0)
              )::text AS gl_balance
            FROM mapped_accounts ma
            JOIN account a
              ON a.id = ma.account_id AND a.company_id = ${scope.companyId}::uuid
            LEFT JOIN item_subledger isub
              ON isub.account_id = ma.account_id
            ORDER BY a.name ASC
          `),
      );

      if (reconRows.length === 0) {
        if (!config.stockAccountId) {
          return {
            asOf,
            stockValue: asMoney(stockValue),
            ledgerBalance: "0.00" as Money,
            difference: asMoney(stockValue),
            isBalanced: stockValue.isZero(),
            perLedger: [],
          };
        }
        return {
          asOf,
          stockValue: asMoney(stockValue),
          ledgerBalance: "0.00" as Money,
          difference: asMoney(stockValue),
          isBalanced: stockValue.isZero(),
          perLedger: [],
        };
      }

      const perLedger: StockLedgerReconcileLine[] = reconRows.map((row) => {
        const sub = new Decimal(row.subledger_value || "0");
        const gl = new Decimal(row.gl_balance || "0");
        const diff = sub.minus(gl).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
        return {
          accountId: row.account_id,
          accountName: row.account_name,
          subledger: asMoney(sub),
          gl: asMoney(gl),
          diff: asMoney(diff),
          isBalanced: diff.isZero(),
        };
      });

      const balance = reconRows.reduce(
        (sum, r) => sum.plus(r.gl_balance || "0"),
        new Decimal(0),
      );
      const difference = stockValue
        .minus(balance)
        .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      return {
        asOf,
        stockValue: asMoney(stockValue),
        ledgerBalance: asMoney(balance),
        difference: asMoney(difference),
        isBalanced: difference.isZero(),
        perLedger,
      };
    },

    async getConfig(scope) {
      const rows = await withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        (tx) =>
          tx.execute<ConfigSqlRow>(sql`
            SELECT inventory_enabled,
                   COALESCE(inventory_accounting_mode, 'perpetual') AS inventory_accounting_mode,
                   negative_stock, stock_account_id,
                   cogs_account_id, opening_account_id, difference_account_id,
                   ppv_account_id, grir_account_id
            FROM stock_config
            WHERE company_id = ${scope.companyId}::uuid
            LIMIT 1
          `),
      );
      const row = rows[0];
      return {
        inventoryEnabled: row?.inventory_enabled ?? true,
        inventoryAccountingMode:
          row?.inventory_accounting_mode === "periodic"
            ? "periodic"
            : "perpetual",
        negativeStock: row?.negative_stock ?? "warn",
        stockAccountId: row?.stock_account_id ?? null,
        cogsAccountId: row?.cogs_account_id ?? null,
        openingAccountId: row?.opening_account_id ?? null,
        differenceAccountId: row?.difference_account_id ?? null,
        ppvAccountId: row?.ppv_account_id ?? null,
        grirAccountId: row?.grir_account_id ?? null,
      };
    },

    async setNegativeStockPolicy(scope, policy) {
      await withTenantTx(pgClient, scope.companyId, scope.userId, (tx) =>
        tx.execute(sql`
          INSERT INTO stock_config (company_id, negative_stock)
          VALUES (${scope.companyId}::uuid, ${policy})
          ON CONFLICT (company_id)
          DO UPDATE SET negative_stock = EXCLUDED.negative_stock,
                        updated_at = NOW()
        `),
      );
      return this.getConfig(scope);
    },

    async setInventoryAccountingMode(scope, mode) {
      await withTenantTx(pgClient, scope.companyId, scope.userId, (tx) =>
        tx.execute(sql`
          INSERT INTO stock_config (company_id, inventory_accounting_mode)
          VALUES (${scope.companyId}::uuid, ${mode})
          ON CONFLICT (company_id)
          DO UPDATE SET inventory_accounting_mode = EXCLUDED.inventory_accounting_mode,
                        updated_at = NOW()
        `),
      );
      return this.getConfig(scope);
    },
  };
}

/**
 * The one read the posting path needs inside an open transaction: the level of
 * one item in one godown, so a cost of goods sold can be priced at the
 * weighted-average rate that exists at that moment.
 */
export async function levelAtInTx(
  tx: Tx,
  companyId: string,
  stockItemId: string,
  godownId: string | null,
  asOf: IsoDate,
): Promise<{ quantity: Decimal; value: Decimal }> {
  const godownClause =
    godownId === null
      ? sql`AND godown_id IS NULL`
      : sql`AND godown_id = ${godownId}::uuid`;
  const rows = await tx.execute<{ qty: string; val: string }>(sql`
    SELECT COALESCE(SUM(CASE WHEN direction = 'in' THEN quantity
                             ELSE -quantity END), 0)::text AS qty,
           COALESCE(SUM(CASE WHEN direction = 'in' THEN value
                             ELSE -value END), 0)::text AS val
    FROM stock_movement
    WHERE company_id = ${companyId}::uuid
      AND stock_item_id = ${stockItemId}::uuid
      AND occurred_on <= ${asOf}
      ${godownClause}
  `);
  return {
    quantity: D(rows[0]?.qty ?? "0"),
    value: D(rows[0]?.val ?? "0"),
  };
}

export interface ValuationMovementInput {
  direction: "in" | "out";
  quantity: Decimal.Value;
  /** Required for inbound movements (unless zero-value landed cost); optional for outbound. */
  value?: Decimal.Value;
  rate?: Decimal.Value;
  occurredOn?: string;
  expiryDate?: string | null;
}

export interface WeightedAverageStepResult {
  movementQty: string;
  movementRate: string;
  movementValue: string;
  onHandQty: string;
  onHandValue: string;
  derivedRate: string;
}

/**
 * Pure value-authoritative moving weighted average folder:
 * - On receipt: `on_hand_value += value`, `on_hand_qty += qty`
 * - On issue:
 *   - Full exhaustion (`issue_qty == on_hand_qty`): `issue_value = on_hand_value` -> `on_hand_value === 0.00`
 *   - Partial issue: `issue_value = round2(issue_qty * on_hand_value / on_hand_qty)`
 *   - Derived average rate is computed on demand from `on_hand_value / on_hand_qty` (up to 4 dp).
 */
export function computeMovingWeightedAverageState(
  movements: readonly ValuationMovementInput[],
  fallbackRate: Decimal.Value = "0",
): {
  steps: WeightedAverageStepResult[];
  finalQty: string;
  finalValue: string;
  derivedRate: string;
} {
  ensureMoneyDecimalConfig();
  let onHandQty = D(0);
  let onHandValue = D(0);
  const steps: WeightedAverageStepResult[] = [];
  const fbRate = D(fallbackRate);

  for (const m of movements) {
    const qty = D(m.quantity);
    if (m.direction === "in") {
      const val =
        m.value !== undefined
          ? round2(m.value)
          : round2(qty.times(D(m.rate ?? fallbackRate)));
      onHandQty = onHandQty.plus(qty);
      onHandValue = round2(onHandValue.plus(val));
      const stepRate = qty.gt(0) ? rateOf(val, qty) : "0.00";
      steps.push({
        movementQty: formatQty(qty),
        movementRate: stepRate,
        movementValue: formatMoney(val),
        onHandQty: formatQty(onHandQty),
        onHandValue: formatMoney(onHandValue),
        derivedRate: rateOf(onHandValue, onHandQty),
      });
    } else {
      let issueVal: Decimal;
      if (qty.lte(0)) {
        issueVal = D(0);
      } else if (onHandQty.gt(0) && qty.equals(onHandQty)) {
        issueVal = round2(onHandValue);
      } else if (onHandQty.gt(0) && onHandValue.gte(0)) {
        issueVal = round2(onHandValue.times(qty).dividedBy(onHandQty));
      } else {
        issueVal = round2(qty.times(fbRate));
      }
      onHandQty = onHandQty.minus(qty);
      onHandValue = round2(onHandValue.minus(issueVal));
      if (onHandQty.isZero()) {
        onHandValue = D(0);
      }
      const stepRate = qty.gt(0) ? rateOf(issueVal, qty) : "0.00";
      steps.push({
        movementQty: formatQty(qty),
        movementRate: stepRate,
        movementValue: formatMoney(issueVal),
        onHandQty: formatQty(onHandQty),
        onHandValue: formatMoney(onHandValue),
        derivedRate: rateOf(onHandValue, onHandQty),
      });
    }
  }

  return {
    steps,
    finalQty: formatQty(onHandQty),
    finalValue: formatMoney(onHandValue),
    derivedRate: rateOf(onHandValue, onHandQty),
  };
}

/**
 * Pure per-item layer consumption for `fifo`, `fefo`, or `weighted_average`.
 */
export function computeLayerIssueCost(
  priorReceipts: ReadonlyArray<{
    quantity: Decimal.Value;
    value: Decimal.Value;
    occurredOn: string;
    expiryDate?: string | null;
  }>,
  issueQty: Decimal.Value,
  method: "weighted_average" | "fifo" | "fefo",
  fallbackRate: Decimal.Value = "0",
): { issueValue: Money; effectiveRate: string } {
  ensureMoneyDecimalConfig();
  const reqQty = D(issueQty);
  if (reqQty.lte(0)) {
    return { issueValue: "0.00" as Money, effectiveRate: "0.00" };
  }
  if (method === "weighted_average") {
    const res = computeMovingWeightedAverageState(
      [
        ...priorReceipts.map((r) => ({
          direction: "in" as const,
          quantity: r.quantity,
          value: r.value,
        })),
        { direction: "out" as const, quantity: reqQty },
      ],
      fallbackRate,
    );
    const lastStep = res.steps[res.steps.length - 1]!;
    return {
      issueValue: lastStep.movementValue as Money,
      effectiveRate: lastStep.movementRate,
    };
  }

  const indexed = priorReceipts.map((r, seq) => ({
    qty: D(r.quantity),
    val: round2(r.value),
    occurredOn: r.occurredOn,
    expiryDate: r.expiryDate ?? null,
    seq,
  }));
  indexed.sort((a, b) => {
    if (method === "fefo") {
      const ea = a.expiryDate ?? "\uffff";
      const eb = b.expiryDate ?? "\uffff";
      if (ea !== eb) return ea.localeCompare(eb);
    }
    const dc = a.occurredOn.localeCompare(b.occurredOn);
    return dc !== 0 ? dc : a.seq - b.seq;
  });

  let rem = reqQty;
  let totalVal = D(0);
  for (const layer of indexed) {
    if (rem.lte(0)) break;
    if (layer.qty.lte(0)) continue;
    const take = Decimal.min(rem, layer.qty);
    const takeVal = take.equals(layer.qty)
      ? layer.val
      : round2(layer.val.times(take).dividedBy(layer.qty));
    totalVal = totalVal.plus(takeVal);
    rem = rem.minus(take);
  }
  if (rem.gt(0)) {
    totalVal = totalVal.plus(round2(rem.times(D(fallbackRate))));
  }
  const roundedVal = round2(totalVal);
  return {
    issueValue: formatMoney(roundedVal) as Money,
    effectiveRate: rateOf(roundedVal, reqQty),
  };
}

/** Exact rational unit conversion helper (I13 / D5). */
export function convertStockQty(
  qty: Decimal.Value,
  numerator: Decimal.Value | bigint,
  denominator: Decimal.Value | bigint,
) {
  return convertUnitRatio(qty, numerator, denominator);
}
