import { sql } from "drizzle-orm";
import Decimal from "decimal.js";
import {
  D,
  ensureMoneyDecimalConfig,
  formatFixed,
  formatMoney,
  formatQty,
} from "@coridawn/contracts/money";
import { createSql, withTenantTx } from "@coridawn/db";
import type {
  IsoDate,
  Money,
  Quantity,
  ReportScope,
} from "@coridawn/contracts";

ensureMoneyDecimalConfig();

const pgClient = createSql();
const dec = (v: string | number | null | undefined) => D(v ?? 0);
const moneyStr = (d: Decimal): Money => formatMoney(d) as Money;
const qtyStr = (d: Decimal): Quantity => formatQty(d) as Quantity;

export interface PendingPoReportRow {
  poId: string;
  poNumber: string;
  poDate: IsoDate;
  expectedDeliveryDate: IsoDate | null;
  supplierName: string;
  status: string;
  orderedQty: Quantity;
  receivedQty: Quantity;
  pendingQty: Quantity;
  billedQty: Quantity;
  totalAmount: Money;
  pendingValue: Money;
}

export interface PendingGrnReportRow {
  grnId: string;
  grnNumber: string;
  grnDate: IsoDate;
  poNumber: string | null;
  supplierChallanNo: string | null;
  supplierName: string;
  status: string;
  acceptedQty: Quantity;
  billedQty: Quantity;
  unbilledQty: Quantity;
  unbilledValue: Money;
}

export interface ThreeWayVarianceReportRow {
  matchId: string;
  voucherId: string;
  voucherNumber: string;
  billDate: IsoDate;
  poNumber: string | null;
  grnNumber: string | null;
  itemName: string;
  orderedQty: Quantity;
  receivedQty: Quantity;
  billedQty: Quantity;
  poRate: Money;
  billedRate: Money;
  qtyVariance: Quantity;
  rateVariance: Money;
  matchStatus: string;
  overrideReason: string | null;
}

export interface SupplierDeliveryPerformanceRow {
  supplierAccountId: string;
  supplierName: string;
  poCount: number;
  grnCount: number;
  onTimeCount: number;
  lateCount: number;
  avgDelayDays: string;
  receivedQty: Quantity;
  acceptedQty: Quantity;
  rejectedQty: Quantity;
  rejectionRatePct: string;
}

export async function getPendingPurchaseOrdersReport(
  scope: ReportScope,
  options?: { asOf?: IsoDate },
): Promise<PendingPoReportRow[]> {
  const asOf = options?.asOf ?? scope.period.to;
  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const rows = await tx.execute<{
      po_id: string;
      po_number: string;
      po_date: string;
      expected_delivery_date: string | null;
      supplier_name: string;
      status: string;
      ordered_qty: string;
      received_qty: string;
      billed_qty: string;
      total_amount: string;
      pending_value: string;
    }>(sql`
      SELECT po.id::text AS po_id,
             po.po_number,
             po.po_date::text,
             po.expected_delivery_date::text,
             po.supplier_name,
             po.status,
             COALESCE(SUM(l.ordered_qty), 0)::text AS ordered_qty,
             COALESCE(SUM(l.received_qty), 0)::text AS received_qty,
             COALESCE(SUM(l.billed_qty), 0)::text AS billed_qty,
             po.total_amount::text,
             COALESCE(SUM(GREATEST(0, l.ordered_qty - l.received_qty) * l.rate), 0)::text AS pending_value
      FROM purchase_order po
      JOIN purchase_order_line l ON l.purchase_order_id = po.id
      WHERE po.company_id = ${scope.companyId}::uuid
        AND po.po_date <= ${asOf}::date
        AND po.status IN ('pending_approval', 'approved', 'partially_received')
      GROUP BY po.id
      HAVING SUM(GREATEST(0, l.ordered_qty - l.received_qty)) > 0
      ORDER BY po.expected_delivery_date ASC NULLS LAST, po.po_date ASC
      LIMIT 500
    `);

    return rows.map((r) => {
      const ord = dec(r.ordered_qty);
      const rec = dec(r.received_qty);
      return {
        poId: r.po_id,
        poNumber: r.po_number,
        poDate: r.po_date as IsoDate,
        expectedDeliveryDate: r.expected_delivery_date as IsoDate | null,
        supplierName: r.supplier_name,
        status: r.status,
        orderedQty: qtyStr(ord),
        receivedQty: qtyStr(rec),
        pendingQty: qtyStr(Decimal.max(new Decimal(0), ord.minus(rec))),
        billedQty: qtyStr(dec(r.billed_qty)),
        totalAmount: moneyStr(dec(r.total_amount)),
        pendingValue: moneyStr(dec(r.pending_value)),
      };
    });
  });
}

export async function getPendingGrnsReport(
  scope: ReportScope,
  options?: { asOf?: IsoDate },
): Promise<PendingGrnReportRow[]> {
  const asOf = options?.asOf ?? scope.period.to;
  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const rows = await tx.execute<{
      grn_id: string;
      grn_number: string;
      grn_date: string;
      po_number: string | null;
      supplier_challan_no: string | null;
      supplier_name: string;
      status: string;
      accepted_qty: string;
      billed_qty: string;
      unbilled_value: string;
    }>(sql`
      SELECT g.id::text AS grn_id,
             g.grn_number,
             g.grn_date::text,
             po.po_number,
             g.supplier_challan_no,
             g.supplier_name,
             g.status,
             COALESCE(SUM(gl.accepted_qty), 0)::text AS accepted_qty,
             COALESCE(SUM(gl.billed_qty), 0)::text AS billed_qty,
             COALESCE(SUM(GREATEST(0, gl.accepted_qty - gl.billed_qty) * gl.rate), 0)::text AS unbilled_value
      FROM goods_receipt_note g
      JOIN grn_line gl ON gl.grn_id = g.id
      LEFT JOIN purchase_order po ON po.id = g.purchase_order_id
      WHERE g.company_id = ${scope.companyId}::uuid
        AND g.grn_date <= ${asOf}::date
        AND g.status IN ('posted', 'partially_billed')
      GROUP BY g.id, po.po_number
      HAVING SUM(GREATEST(0, gl.accepted_qty - gl.billed_qty)) > 0
      ORDER BY g.grn_date ASC
      LIMIT 500
    `);

    return rows.map((r) => {
      const acc = dec(r.accepted_qty);
      const billed = dec(r.billed_qty);
      return {
        grnId: r.grn_id,
        grnNumber: r.grn_number,
        grnDate: r.grn_date as IsoDate,
        poNumber: r.po_number,
        supplierChallanNo: r.supplier_challan_no,
        supplierName: r.supplier_name,
        status: r.status,
        acceptedQty: qtyStr(acc),
        billedQty: qtyStr(billed),
        unbilledQty: qtyStr(Decimal.max(new Decimal(0), acc.minus(billed))),
        unbilledValue: moneyStr(dec(r.unbilled_value)),
      };
    });
  });
}

export async function getThreeWayMatchVarianceReport(
  scope: ReportScope,
  options?: { from?: IsoDate; to?: IsoDate },
): Promise<ThreeWayVarianceReportRow[]> {
  const from = options?.from ?? scope.period.from;
  const to = options?.to ?? scope.period.to;
  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const rows = await tx.execute<{
      match_id: string;
      voucher_id: string;
      voucher_number: string;
      bill_date: string;
      po_number: string | null;
      grn_number: string | null;
      item_name: string;
      ordered_qty: string;
      received_qty: string;
      billed_qty: string;
      po_rate: string;
      billed_rate: string;
      qty_variance: string;
      rate_variance: string;
      match_status: string;
      override_reason: string | null;
    }>(sql`
      SELECT m.id::text AS match_id,
             v.id::text AS voucher_id,
             v.voucher_number,
             v.date::text AS bill_date,
             po.po_number,
             g.grn_number,
             COALESCE(si.name, 'Line item') AS item_name,
             m.ordered_qty::text,
             m.received_qty::text,
             m.billed_qty::text,
             m.po_rate::text,
             m.billed_rate::text,
             m.qty_variance::text,
             m.rate_variance::text,
             m.match_status,
             m.override_reason
      FROM purchase_bill_match m
      JOIN voucher v ON v.id = m.purchase_voucher_id
      LEFT JOIN purchase_order po ON po.id = m.purchase_order_id
      LEFT JOIN goods_receipt_note g ON g.id = m.grn_id
      LEFT JOIN stock_item si ON si.id = m.stock_item_id
      WHERE m.company_id = ${scope.companyId}::uuid
        AND COALESCE(m.is_reversed, false) = false
        AND v.is_cancelled = false
        AND v.date >= ${from}::date
        AND v.date <= ${to}::date
      ORDER BY v.date DESC, m.created_at DESC
      LIMIT 500
    `);

    return rows.map((r) => ({
      matchId: r.match_id,
      voucherId: r.voucher_id,
      voucherNumber: r.voucher_number,
      billDate: r.bill_date as IsoDate,
      poNumber: r.po_number,
      grnNumber: r.grn_number,
      itemName: r.item_name,
      orderedQty: qtyStr(dec(r.ordered_qty)),
      receivedQty: qtyStr(dec(r.received_qty)),
      billedQty: qtyStr(dec(r.billed_qty)),
      poRate: moneyStr(dec(r.po_rate)),
      billedRate: moneyStr(dec(r.billed_rate)),
      qtyVariance: qtyStr(dec(r.qty_variance)),
      rateVariance: moneyStr(dec(r.rate_variance)),
      matchStatus: r.match_status,
      overrideReason: r.override_reason,
    }));
  });
}

export async function getSupplierDeliveryPerformanceReport(
  scope: ReportScope,
  options?: { from?: IsoDate; to?: IsoDate },
): Promise<SupplierDeliveryPerformanceRow[]> {
  const from = options?.from ?? scope.period.from;
  const to = options?.to ?? scope.period.to;
  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const rows = await tx.execute<{
      supplier_account_id: string;
      supplier_name: string;
      po_count: number;
      grn_count: number;
      on_time_count: number;
      late_count: number;
      avg_delay_days: string | null;
      received_qty: string;
      accepted_qty: string;
      rejected_qty: string;
    }>(sql`
      SELECT g.supplier_account_id::text,
             MAX(g.supplier_name) AS supplier_name,
             COUNT(DISTINCT po.id)::int AS po_count,
             COUNT(DISTINCT g.id)::int AS grn_count,
             COUNT(DISTINCT g.id) FILTER (
               WHERE po.expected_delivery_date IS NOT NULL
                 AND g.grn_date <= po.expected_delivery_date
             )::int AS on_time_count,
             COUNT(DISTINCT g.id) FILTER (
               WHERE po.expected_delivery_date IS NOT NULL
                 AND g.grn_date > po.expected_delivery_date
             )::int AS late_count,
             AVG(
               CASE
                 WHEN po.expected_delivery_date IS NOT NULL
                 THEN GREATEST(0, g.grn_date - po.expected_delivery_date)
                 ELSE NULL
               END
             )::numeric(10, 2)::text AS avg_delay_days,
             COALESCE(SUM(gl.received_qty), 0)::text AS received_qty,
             COALESCE(SUM(gl.accepted_qty), 0)::text AS accepted_qty,
             COALESCE(SUM(gl.rejected_qty), 0)::text AS rejected_qty
      FROM goods_receipt_note g
      JOIN grn_line gl ON gl.grn_id = g.id
      LEFT JOIN purchase_order po ON po.id = g.purchase_order_id
      WHERE g.company_id = ${scope.companyId}::uuid
        AND g.status <> 'cancelled'
        AND g.grn_date >= ${from}::date
        AND g.grn_date <= ${to}::date
      GROUP BY g.supplier_account_id
      ORDER BY grn_count DESC, supplier_name ASC
      LIMIT 200
    `);

    return rows.map((r) => {
      const rec = dec(r.received_qty);
      const rej = dec(r.rejected_qty);
      const rejPct = rec.gt(0) ? formatMoney(rej.div(rec).times(100)) : "0.00";
      return {
        supplierAccountId: r.supplier_account_id,
        supplierName: r.supplier_name,
        poCount: r.po_count,
        grnCount: r.grn_count,
        onTimeCount: r.on_time_count,
        lateCount: r.late_count,
        avgDelayDays: formatFixed(dec(r.avg_delay_days ?? "0"), 1),
        receivedQty: qtyStr(rec),
        acceptedQty: qtyStr(dec(r.accepted_qty)),
        rejectedQty: qtyStr(rej),
        rejectionRatePct: rejPct,
      };
    });
  });
}
