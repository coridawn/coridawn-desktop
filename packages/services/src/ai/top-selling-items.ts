import { sql } from "drizzle-orm";
import Decimal from "decimal.js";
import type { ReportScope } from "@coridawn/contracts";
import { createDb, createSql, withTenantTx } from "@coridawn/db";
import { activePostedVoucherSql } from "../reports/active-voucher-filter";

export interface TopSellingItemRow {
  stockItemId: string | null;
  stockItemName: string;
  quantitySold: string;
  unitSymbol: string | null;
  netSalesAmount: string;
  invoiceCount: number;
}

type RawTopItemRow = {
  stock_item_id: string | null;
  stock_item_name: string;
  quantity_sold: string | null;
  unit_symbol: string | null;
  net_sales_amount: string | null;
  invoice_count: number | string | null;
};

const pgClient = createSql();
type Tx = ReturnType<typeof createDb>;

/**
 * Real tenant-scoped SQL aggregation of top-selling products/items from posted
 * sales vouchers (netting credit notes as returns). Zero fabricated values.
 */
export async function queryTopSellingItems(
  scope: ReportScope,
  limit = 10,
): Promise<TopSellingItemRow[]> {
  const safeLimit = Math.max(1, Math.min(50, Math.floor(limit)));
  return withTenantTx(
    pgClient,
    scope.companyId,
    scope.userId,
    async (tx: Tx) => {
      const rows = await tx.execute<RawTopItemRow>(sql`
        SELECT
          vsl.stock_item_id,
          COALESCE(NULLIF(TRIM(vsl.stock_item_name), ''), 'Unnamed Item') AS stock_item_name,
          SUM(
            CASE WHEN v.voucher_type = 'credit_note'
              THEN -vsl.quantity
              ELSE vsl.quantity
            END
          ) AS quantity_sold,
          MAX(vsl.unit_symbol) AS unit_symbol,
          SUM(
            CASE WHEN v.voucher_type = 'credit_note'
              THEN -(vsl.amount - COALESCE(vsl.discount, 0))
              ELSE (vsl.amount - COALESCE(vsl.discount, 0))
            END
          ) AS net_sales_amount,
          COUNT(DISTINCT v.id)::int AS invoice_count
        FROM voucher_stock_line vsl
        JOIN voucher v ON v.id = vsl.voucher_id
        WHERE v.company_id = ${scope.companyId}
          AND vsl.company_id = ${scope.companyId}
          AND ${activePostedVoucherSql("v")}
          AND v.voucher_type IN ('sales', 'credit_note')
          AND v.date BETWEEN ${scope.period.from} AND ${scope.period.to}
        GROUP BY vsl.stock_item_id, COALESCE(NULLIF(TRIM(vsl.stock_item_name), ''), 'Unnamed Item')
        HAVING SUM(
          CASE WHEN v.voucher_type = 'credit_note'
            THEN -(vsl.amount - COALESCE(vsl.discount, 0))
            ELSE (vsl.amount - COALESCE(vsl.discount, 0))
          END
        ) > 0
        ORDER BY net_sales_amount DESC
        LIMIT ${safeLimit}
      `);

      return (rows as RawTopItemRow[]).map((r) => ({
        stockItemId: r.stock_item_id,
        stockItemName: r.stock_item_name,
        quantitySold: new Decimal(r.quantity_sold ?? "0").toFixed(2),
        unitSymbol: r.unit_symbol,
        netSalesAmount: new Decimal(r.net_sales_amount ?? "0").toFixed(2),
        invoiceCount: Number(r.invoice_count ?? 0),
      }));
    },
  );
}
