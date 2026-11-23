import { sql } from "drizzle-orm";
import Decimal from "decimal.js";
import { createDb, createSql, withTenantTx } from "@indisoftpro/db";
import type {
  IsoDate,
  Money,
  Quantity,
  ReportScope,
  StockLevel,
} from "@indisoftpro/contracts";

const pgClient = createSql();

type Tx = ReturnType<typeof createDb>;

/** Quantities are numeric(18,4) and values numeric(18,2); both stay strings. */
function asMoney(value: Decimal): Money {
  return value.toFixed(2) as Money;
}

function asQuantity(value: Decimal): Quantity {
  return value.toFixed(4) as Quantity;
}

export type NegativeStockPolicy = "block" | "warn" | "allow";

export interface StockConfig {
  inventoryEnabled: boolean;
  negativeStock: NegativeStockPolicy;
  /** Null until the first stock posting provisions the ledger. */
  stockAccountId: string | null;
  cogsAccountId: string | null;
  openingAccountId: string | null;
  differenceAccountId: string | null;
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
  rate: string;
  value: Money;
  occurredOn: IsoDate;
  voucherId: string | null;
  voucherNumber?: string | null;
  purchaseOrderId?: string | null;
  poNumber?: string | null;
  grnId?: string | null;
  grnNumber?: string | null;
  referenceNote?: string | null;
  displayLabel?: string;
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
  quantity: Quantity;
  /** Weighted-average rate: value over quantity, zero when there is none. */
  valuationRate: Money;
  value: Money;
  reorderLevel: Quantity | null;
  isLowStock: boolean;
}

export interface StockReconcile {
  asOf: IsoDate;
  stockValue: Money;
  ledgerBalance: Money;
  difference: Money;
  isBalanced: boolean;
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
    },
  ): Promise<StockLevel[]>;
  /** One row per item for the overview screen, including items at zero. */
  listStockValues(
    scope: ReportScope,
    options?: { asOf?: IsoDate },
  ): Promise<StockValueRow[]>;
  /** Items at or below their reorder level. */
  getLowStock(
    scope: ReportScope,
    options?: { asOf?: IsoDate },
  ): Promise<StockValueRow[]>;
  /** Movement history for one item with running quantity and value. */
  getItemMovements(
    scope: ReportScope,
    stockItemId: string,
    options?: { from?: IsoDate; to?: IsoDate },
  ): Promise<ItemMovementRow[]>;
  /** Stock value against the stock-in-hand ledger balance at the same date. */
  reconcile(
    scope: ReportScope,
    options?: { asOf?: IsoDate },
  ): Promise<StockReconcile>;
  getConfig(scope: ReportScope): Promise<StockConfig>;
  setNegativeStockPolicy(
    scope: ReportScope,
    policy: NegativeStockPolicy,
  ): Promise<StockConfig>;
}

type RawLevel = {
  stock_item_id: string;
  stock_item_name: string;
  godown_id: string | null;
  godown_name: string | null;
  unit_symbol: string | null;
  reorder_level: string | null;
  qty: string;
  val: string;
};

function levelsAt(
  scope: ReportScope,
  asOf: IsoDate,
  options?: { stockItemIds?: string[]; godownId?: string | null },
): Promise<RawLevel[]> {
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
  return withTenantTx(pgClient, scope.companyId, scope.userId, (tx) =>
    tx.execute<RawLevel>(sql`
      SELECT m.stock_item_id,
             i.name AS stock_item_name,
             m.godown_id,
             g.name AS godown_name,
             u.symbol AS unit_symbol,
             i.reorder_level::text AS reorder_level,
             COALESCE(SUM(CASE WHEN m.direction = 'in'
                               THEN m.quantity ELSE -m.quantity END), 0)::text AS qty,
             COALESCE(SUM(CASE WHEN m.direction = 'in'
                               THEN m.value ELSE -m.value END), 0)::text AS val
      FROM stock_movement m
        JOIN stock_item i ON i.id = m.stock_item_id
        LEFT JOIN godown g ON g.id = m.godown_id
        LEFT JOIN unit u ON u.id = i.unit_id
      WHERE m.company_id = ${scope.companyId}::uuid
        AND m.occurred_on <= ${asOf}
        ${itemFilter}
        ${godownFilter}
      GROUP BY m.stock_item_id, i.name, m.godown_id, g.name, u.symbol,
               i.reorder_level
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
    seen.qty = new Decimal(seen.qty).plus(row.qty).toFixed(4);
    seen.val = new Decimal(seen.val).plus(row.val).toFixed(2);
  }
  return [...byItem.values()];
}

function rateOf(value: Decimal, qty: Decimal): Money {
  if (qty.lte(0)) return "0.00" as Money;
  return asMoney(value.div(qty));
}

function toValueRow(row: RawLevel): StockValueRow {
  const qty = new Decimal(row.qty);
  const val = new Decimal(row.val);
  const reorderLevel = row.reorder_level
    ? asQuantity(new Decimal(row.reorder_level))
    : null;
  return {
    stockItemId: row.stock_item_id,
    stockItemName: row.stock_item_name,
    unitSymbol: row.unit_symbol,
    quantity: asQuantity(qty),
    valuationRate: rateOf(val, qty),
    value: asMoney(val),
    reorderLevel,
    isLowStock:
      reorderLevel !== null && qty.lte(new Decimal(row.reorder_level ?? "0")),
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
  rate: string;
  value: string;
  occurred_on: string;
  voucher_id: string | null;
  voucher_number: string | null;
  purchase_order_id: string | null;
  po_number: string | null;
  grn_id: string | null;
  grn_number: string | null;
  reference_note: string | null;
};

type ConfigSqlRow = {
  inventory_enabled: boolean;
  negative_stock: NegativeStockPolicy;
  stock_account_id: string | null;
  cogs_account_id: string | null;
  opening_account_id: string | null;
  difference_account_id: string | null;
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
        } satisfies StockLevel;
      });
    },

    async listStockValues(scope, options) {
      const asOf = options?.asOf ?? scope.period.to;
      const rows = foldByItem(await levelsAt(scope, asOf));
      const items = await withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        (tx) =>
          tx.execute<RawLevel>(sql`
            SELECT i.id AS stock_item_id,
                   i.name AS stock_item_name,
                   NULL::uuid AS godown_id,
                   NULL::text AS godown_name,
                   u.symbol AS unit_symbol,
                   i.reorder_level::text AS reorder_level,
                   '0.0000'::text AS qty,
                   '0.00'::text AS val
            FROM stock_item i
              LEFT JOIN unit u ON u.id = i.unit_id
            WHERE i.company_id = ${scope.companyId}::uuid
              AND i.is_active
            ORDER BY i.name
          `),
      );
      const byItem = new Map(rows.map((row) => [row.stock_item_id, row]));
      for (const item of items) {
        if (!byItem.has(item.stock_item_id))
          byItem.set(item.stock_item_id, item);
      }
      return [...byItem.values()].map(toValueRow);
    },

    async getLowStock(scope, options) {
      const values = await this.listStockValues(scope, options);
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
                   m.direction, m.kind, m.quantity::text, m.rate::text,
                   m.value::text, m.occurred_on::text, m.voucher_id,
                   v.voucher_number,
                   m.purchase_order_id::text, po.po_number,
                   m.grn_id::text, grn.grn_number, m.reference_note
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
          rate: row.rate,
          value: asMoney(movementValue),
          occurredOn: row.occurred_on as IsoDate,
          voucherId: row.voucher_id,
          voucherNumber: row.voucher_number,
          purchaseOrderId: row.purchase_order_id,
          poNumber: row.po_number,
          grnId: row.grn_id,
          grnNumber: row.grn_number,
          referenceNote: row.reference_note,
          displayLabel,
          unitSymbol: row.unit_symbol,
          runningQuantity: asQuantity(qty),
          runningValue: asMoney(val),
        });
      }
      return history;
    },

    async reconcile(scope, options) {
      const asOf = options?.asOf ?? scope.period.to;
      const config = await this.getConfig(scope);
      const rows = foldByItem(await levelsAt(scope, asOf));
      const stockValue = rows.reduce(
        (sum, row) => sum.plus(row.val),
        new Decimal(0),
      );
      if (!config.stockAccountId) {
        return {
          asOf,
          stockValue: asMoney(stockValue),
          ledgerBalance: "0.00" as Money,
          difference: asMoney(stockValue),
          isBalanced: stockValue.isZero(),
        };
      }
      const ledger = await withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        (tx) =>
          tx.execute<{ balance: string }>(sql`
            SELECT ((CASE WHEN a.opening_balance_type = 'Cr' THEN -a.opening_balance ELSE a.opening_balance END)
                    + COALESCE((
                        SELECT SUM(vl.debit - vl.credit)
                        FROM voucher_line vl
                          JOIN voucher v ON v.id = vl.voucher_id
                        WHERE vl.account_id = a.id
                          AND vl.company_id = a.company_id
                          AND v.status IN ('posted', 'reversed', 'amended')
                          AND NOT v.is_cancelled
                          AND v.date <= ${asOf}
                      ), 0))::text AS balance
            FROM account a
            WHERE a.company_id = ${scope.companyId}::uuid
              AND a.id = ${config.stockAccountId}::uuid
          `),
      );
      const balance = new Decimal(ledger[0]?.balance ?? "0");
      const difference = stockValue.minus(balance);
      return {
        asOf,
        stockValue: asMoney(stockValue),
        ledgerBalance: asMoney(balance),
        difference: asMoney(difference),
        isBalanced: difference.isZero(),
      };
    },

    async getConfig(scope) {
      const rows = await withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        (tx) =>
          tx.execute<ConfigSqlRow>(sql`
            SELECT inventory_enabled, negative_stock, stock_account_id,
                   cogs_account_id, opening_account_id, difference_account_id
            FROM stock_config
            WHERE company_id = ${scope.companyId}::uuid
            LIMIT 1
          `),
      );
      const row = rows[0];
      return {
        inventoryEnabled: row?.inventory_enabled ?? true,
        negativeStock: row?.negative_stock ?? "warn",
        stockAccountId: row?.stock_account_id ?? null,
        cogsAccountId: row?.cogs_account_id ?? null,
        openingAccountId: row?.opening_account_id ?? null,
        differenceAccountId: row?.difference_account_id ?? null,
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
    quantity: new Decimal(rows[0]?.qty ?? "0"),
    value: new Decimal(rows[0]?.val ?? "0"),
  };
}
