import Decimal from "decimal.js";
import type { IsoDate, Money, ReportScope } from "@indisoftpro/contracts";
import { createSql, schema, withTenantTx } from "@indisoftpro/db";
import { createAndPostVoucher } from "@indisoftpro/kernel";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { allocateOnPostInTx } from "../billwise/engine";
import { checkCustomerCreditControl } from "../billwise/reports";
import { decimalToPaise, paiseToDecimalString } from "../billwise/types";
import { requireFeature } from "../billing/entitlements";
import { recordStockMovementInTx } from "../stock/postings";

type Sql = ReturnType<typeof createSql>;
type DbTx = Parameters<Parameters<typeof withTenantTx>[3]>[0];

const {
  account,
  deliveryNote,
  deliveryNoteLine,
  documentLinks,
  salesOrder,
  salesOrderApproval,
  salesOrderLine,
  salesQuotation,
  salesQuotationLine,
  stockReservation,
  voucherLine,
} = schema;

function computeLineTotal(
  qty: string | number,
  rate: string | number,
  discountPct = "0",
  gstRate = "0",
): string {
  const q = new Decimal(String(qty || 0));
  const r = new Decimal(String(rate || 0));
  const disc = new Decimal(String(discountPct || 0)).div(100);
  const tax = new Decimal(String(gstRate || 0)).div(100);
  const base = q.times(r).times(new Decimal(1).minus(disc));
  return base.times(new Decimal(1).plus(tax)).toFixed(2);
}

async function nextSequenceNoInTx(
  tx: DbTx,
  table: "sales_quotation" | "sales_order" | "delivery_note",
  prefix: string,
  companyId: string,
): Promise<string> {
  const [cntRow] = await tx.execute<{ cnt: string | number }>(
    sql.raw(
      `SELECT COUNT(*)::int AS cnt FROM ${table} WHERE company_id = '${companyId}'::uuid`,
    ),
  );
  const next = Number(cntRow?.cnt ?? 0) + 1;
  return `${prefix}-${String(next).padStart(4, "0")}`;
}

export interface SalesLineInput {
  stockItemId: string;
  description?: string | null;
  hsnCode?: string | null;
  quantity: string;
  unitName?: string | null;
  rate: string;
  discountPct?: string;
  gstRate?: string;
  deliveryDate?: string | null;
  godownId?: string | null;
  profitCentreId?: string | null;
  costCentreId?: string | null;
}

export async function createSalesQuotation(
  scope: Pick<ReportScope, "companyId" | "userId">,
  input: {
    customerAccountId: string;
    quoteDate: string;
    validUntil: string;
    placeOfSupply?: string | null;
    notes?: string | null;
    lines: SalesLineInput[];
  },
  customClient?: Sql,
) {
  await requireFeature(scope.companyId, "sales_quotations");
  const client = customClient ?? createSql();
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const qNo = await nextSequenceNoInTx(
      tx,
      "sales_quotation",
      "QT",
      scope.companyId,
    );
    let total = new Decimal(0);
    const computedLines = input.lines.map((l, idx) => {
      const lt = computeLineTotal(
        l.quantity,
        l.rate,
        l.discountPct ?? "0",
        l.gstRate ?? "0",
      );
      total = total.plus(lt);
      return { ...l, lineNo: idx + 1, lineTotal: lt };
    });

    const [created] = await tx
      .insert(salesQuotation)
      .values({
        companyId: scope.companyId,
        quotationNumber: qNo,
        customerAccountId: input.customerAccountId,
        quoteDate: input.quoteDate,
        validUntil: input.validUntil,
        status: "draft",
        placeOfSupply: input.placeOfSupply ?? null,
        notes: input.notes ?? null,
        totalAmount: total.toFixed(2),
        createdBy: scope.userId,
      })
      .returning();

    if (computedLines.length > 0 && created) {
      await tx.insert(salesQuotationLine).values(
        computedLines.map((l) => ({
          companyId: scope.companyId,
          quotationId: created.id,
          lineNo: l.lineNo,
          stockItemId: l.stockItemId,
          description: l.description ?? null,
          hsnCode: l.hsnCode ?? null,
          quantity: l.quantity,
          unitName: l.unitName ?? null,
          rate: l.rate,
          discountPct: l.discountPct ?? "0.00",
          gstRate: l.gstRate ?? "0.00",
          lineTotal: l.lineTotal,
          godownId: l.godownId ?? null,
        })),
      );
    }

    return created!;
  });
}

export async function listSalesQuotations(
  scope: Pick<ReportScope, "companyId" | "userId">,
  customClient?: Sql,
) {
  const client = customClient ?? createSql();
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const rows = await tx.execute<{
      id: string;
      quotation_number: string;
      customer_account_id: string;
      customer_name: string;
      quote_date: string;
      valid_until: string;
      status: string;
      total_amount: string;
      converted_order_id: string | null;
    }>(sql`
      SELECT
        q.id::text AS id,
        q.quotation_number,
        q.customer_account_id::text AS customer_account_id,
        a.name AS customer_name,
        q.quote_date::text AS quote_date,
        q.valid_until::text AS valid_until,
        q.status,
        q.total_amount::text AS total_amount,
        q.converted_order_id::text AS converted_order_id
      FROM sales_quotation q
      JOIN account a ON a.id = q.customer_account_id
      WHERE q.company_id = ${scope.companyId}::uuid
      ORDER BY q.quote_date DESC, q.created_at DESC
    `);
    return rows;
  });
}

export async function convertQuotationToOrder(
  scope: Pick<ReportScope, "companyId" | "userId">,
  quotationId: string,
  options?: { deliveryGodownId?: string | null },
  customClient?: Sql,
) {
  await requireFeature(scope.companyId, "sales_orders");
  const client = customClient ?? createSql();
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const [q] = await tx
      .select()
      .from(salesQuotation)
      .where(
        and(
          eq(salesQuotation.id, quotationId),
          eq(salesQuotation.companyId, scope.companyId),
        ),
      )
      .limit(1);
    if (!q) throw new Error("Quotation not found.");
    if (q.status === "converted" && q.convertedOrderId) {
      throw new Error("Quotation has already been converted to a sales order.");
    }

    const qLines = await tx
      .select()
      .from(salesQuotationLine)
      .where(eq(salesQuotationLine.quotationId, quotationId))
      .orderBy(asc(salesQuotationLine.lineNo));

    const orderNo = await nextSequenceNoInTx(
      tx,
      "sales_order",
      "SO",
      scope.companyId,
    );

    const [so] = await tx
      .insert(salesOrder)
      .values({
        companyId: scope.companyId,
        orderNumber: orderNo,
        customerAccountId: q.customerAccountId,
        quotationId: q.id,
        orderDate: new Date().toISOString().slice(0, 10),
        placeOfSupply: q.placeOfSupply,
        deliveryGodownId: options?.deliveryGodownId ?? null,
        status: "draft",
        totalAmount: q.totalAmount,
        notes: q.notes,
        createdBy: scope.userId,
      })
      .returning();

    for (const ql of qLines) {
      const [sol] = await tx
        .insert(salesOrderLine)
        .values({
          companyId: scope.companyId,
          orderId: so!.id,
          lineNo: ql.lineNo,
          stockItemId: ql.stockItemId,
          description: ql.description,
          hsnCode: ql.hsnCode,
          orderedQty: ql.quantity,
          unitName: ql.unitName,
          rate: ql.rate,
          discountPct: ql.discountPct,
          gstRate: ql.gstRate,
          lineTotal: ql.lineTotal,
          godownId: ql.godownId ?? options?.deliveryGodownId ?? null,
        })
        .returning({ id: salesOrderLine.id });

      await tx.insert(documentLinks).values({
        companyId: scope.companyId,
        sourceType: "quotation",
        sourceId: q.id,
        sourceLineId: ql.id,
        targetType: "sales_order",
        targetId: so!.id,
        targetLineId: sol!.id,
        quantity: ql.quantity,
      });
    }

    await tx
      .update(salesQuotation)
      .set({
        status: "converted",
        convertedOrderId: so!.id,
        updatedAt: new Date(),
      })
      .where(eq(salesQuotation.id, q.id));

    return so!;
  });
}

export async function createSalesOrder(
  scope: Pick<ReportScope, "companyId" | "userId">,
  input: {
    customerAccountId: string;
    orderDate: string;
    customerPoRef?: string | null;
    expectedDeliveryDate?: string | null;
    paymentTerms?: string | null;
    creditDays?: number | null;
    placeOfSupply?: string | null;
    salesperson?: string | null;
    deliveryGodownId?: string | null;
    profitCentreId?: string | null;
    costCentreId?: string | null;
    notes?: string | null;
    lines: SalesLineInput[];
  },
  customClient?: Sql,
) {
  await requireFeature(scope.companyId, "sales_orders");
  const client = customClient ?? createSql();
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const orderNo = await nextSequenceNoInTx(
      tx,
      "sales_order",
      "SO",
      scope.companyId,
    );
    let total = new Decimal(0);
    const computedLines = input.lines.map((l, idx) => {
      const lt = computeLineTotal(
        l.quantity,
        l.rate,
        l.discountPct ?? "0",
        l.gstRate ?? "0",
      );
      total = total.plus(lt);
      return { ...l, lineNo: idx + 1, lineTotal: lt };
    });

    const [so] = await tx
      .insert(salesOrder)
      .values({
        companyId: scope.companyId,
        orderNumber: orderNo,
        customerAccountId: input.customerAccountId,
        orderDate: input.orderDate,
        customerPoRef: input.customerPoRef ?? null,
        expectedDeliveryDate: input.expectedDeliveryDate ?? null,
        paymentTerms: input.paymentTerms ?? null,
        creditDays: input.creditDays ?? 30,
        placeOfSupply: input.placeOfSupply ?? null,
        salesperson: input.salesperson ?? null,
        deliveryGodownId: input.deliveryGodownId ?? null,
        profitCentreId: input.profitCentreId ?? null,
        costCentreId: input.costCentreId ?? null,
        status: "draft",
        totalAmount: total.toFixed(2),
        notes: input.notes ?? null,
        createdBy: scope.userId,
      })
      .returning();

    if (computedLines.length > 0 && so) {
      await tx.insert(salesOrderLine).values(
        computedLines.map((l) => ({
          companyId: scope.companyId,
          orderId: so.id,
          lineNo: l.lineNo,
          stockItemId: l.stockItemId,
          description: l.description ?? null,
          hsnCode: l.hsnCode ?? null,
          orderedQty: l.quantity,
          unitName: l.unitName ?? null,
          rate: l.rate,
          discountPct: l.discountPct ?? "0.00",
          gstRate: l.gstRate ?? "0.00",
          lineTotal: l.lineTotal,
          deliveryDate: l.deliveryDate ?? input.expectedDeliveryDate ?? null,
          godownId: l.godownId ?? input.deliveryGodownId ?? null,
          profitCentreId: l.profitCentreId ?? input.profitCentreId ?? null,
          costCentreId: l.costCentreId ?? input.costCentreId ?? null,
        })),
      );
    }

    return so!;
  });
}

async function reserveStockForOrderInTx(
  tx: DbTx,
  companyId: string,
  orderId: string,
) {
  const lines = await tx
    .select()
    .from(salesOrderLine)
    .where(eq(salesOrderLine.orderId, orderId));

  for (const l of lines) {
    const qtyNum = new Decimal(l.orderedQty).minus(l.deliveredQty);
    if (qtyNum.lte(0)) continue;

    await tx.insert(stockReservation).values({
      companyId,
      salesOrderId: orderId,
      salesOrderLineId: l.id,
      stockItemId: l.stockItemId,
      godownId: l.godownId ?? null,
      reservedQty: qtyNum.toFixed(4),
      releasedQty: "0.0000",
      status: "active",
    });

    await tx
      .update(salesOrderLine)
      .set({ reservedQty: qtyNum.toFixed(4) })
      .where(eq(salesOrderLine.id, l.id));
  }
}

export async function submitSalesOrder(
  scope: Pick<ReportScope, "companyId" | "userId">,
  orderId: string,
  options?: {
    requireApprovalAbovePaise?: number;
    overrideCreditReason?: string;
    reserveStock?: boolean;
  },
  customClient?: Sql,
) {
  const client = customClient ?? createSql();
  const [soHead] = await withTenantTx(
    client,
    scope.companyId,
    scope.userId,
    async (tx) =>
      tx
        .select()
        .from(salesOrder)
        .where(
          and(
            eq(salesOrder.id, orderId),
            eq(salesOrder.companyId, scope.companyId),
          ),
        )
        .limit(1),
  );
  if (!soHead) throw new Error("Sales order not found.");

  const orderPaise = decimalToPaise(soHead.totalAmount);
  const cc = await checkCustomerCreditControl(
    scope,
    {
      ledgerId: soHead.customerAccountId,
      additionalAmountPaise: orderPaise,
    },
    client,
  );
  if (
    cc.mode === "block" &&
    (cc.status === "over_limit" || cc.status === "overdue") &&
    !options?.overrideCreditReason?.trim()
  ) {
    throw new Error(`Credit control blocked: ${cc.message}`);
  }

  const thresholdPaise = options?.requireApprovalAbovePaise ?? 10_000_000; // ₹1,00,000
  const needsApproval =
    orderPaise >= thresholdPaise ||
    cc.status === "over_limit" ||
    cc.status === "overdue";

  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    if (needsApproval) {
      await tx.insert(salesOrderApproval).values({
        companyId: scope.companyId,
        orderId,
        stepNo: 1,
        approverRole: "admin",
        status: "pending",
      });

      const [updated] = await tx
        .update(salesOrder)
        .set({
          status: "pending_approval",
          approvalRequired: true,
          currentApprovalStep: 1,
          updatedAt: new Date(),
        })
        .where(eq(salesOrder.id, orderId))
        .returning();
      return { order: updated!, creditControl: cc };
    }

    const [updated] = await tx
      .update(salesOrder)
      .set({
        status: "confirmed",
        approvalRequired: false,
        updatedAt: new Date(),
      })
      .where(eq(salesOrder.id, orderId))
      .returning();

    if (options?.reserveStock !== false) {
      await reserveStockForOrderInTx(tx, scope.companyId, orderId);
    }

    return { order: updated!, creditControl: cc };
  });
}

export async function actOnSalesOrderApproval(
  scope: Pick<ReportScope, "companyId" | "userId">,
  input: {
    orderId: string;
    decision: "approve" | "reject";
    remarks?: string;
    reserveStock?: boolean;
  },
  customClient?: Sql,
) {
  await requireFeature(scope.companyId, "so_approvals");
  const client = customClient ?? createSql();
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const [so] = await tx
      .select()
      .from(salesOrder)
      .where(
        and(
          eq(salesOrder.id, input.orderId),
          eq(salesOrder.companyId, scope.companyId),
        ),
      )
      .limit(1);
    if (!so) throw new Error("Sales order not found.");
    if (so.status !== "pending_approval") {
      throw new Error("Sales order is not awaiting approval.");
    }

    await tx
      .update(salesOrderApproval)
      .set({
        status: input.decision === "approve" ? "approved" : "rejected",
        actedBy: scope.userId,
        actedAt: new Date(),
        remarks: input.remarks ?? null,
      })
      .where(
        and(
          eq(salesOrderApproval.orderId, input.orderId),
          eq(salesOrderApproval.stepNo, so.currentApprovalStep),
        ),
      );

    if (input.decision === "reject") {
      const [rej] = await tx
        .update(salesOrder)
        .set({
          status: "cancelled",
          cancelReason: input.remarks ?? "Rejected in approval",
          updatedAt: new Date(),
        })
        .where(eq(salesOrder.id, input.orderId))
        .returning();
      return rej!;
    }

    const [confirmed] = await tx
      .update(salesOrder)
      .set({ status: "confirmed", updatedAt: new Date() })
      .where(eq(salesOrder.id, input.orderId))
      .returning();

    if (input.reserveStock !== false) {
      await reserveStockForOrderInTx(tx, scope.companyId, input.orderId);
    }

    return confirmed!;
  });
}

export async function cancelSalesOrder(
  scope: Pick<ReportScope, "companyId" | "userId">,
  input: { orderId: string; reason: string },
  customClient?: Sql,
) {
  if (!input.reason.trim()) {
    throw new Error("Cancellation reason is mandatory.");
  }
  const client = customClient ?? createSql();
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    await tx
      .update(stockReservation)
      .set({ status: "released", updatedAt: new Date() })
      .where(
        and(
          eq(stockReservation.salesOrderId, input.orderId),
          eq(stockReservation.companyId, scope.companyId),
          eq(stockReservation.status, "active"),
        ),
      );

    await tx
      .update(salesOrderLine)
      .set({ reservedQty: "0.0000" })
      .where(eq(salesOrderLine.orderId, input.orderId));

    const [cancelled] = await tx
      .update(salesOrder)
      .set({
        status: "cancelled",
        cancelReason: input.reason.trim(),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(salesOrder.id, input.orderId),
          eq(salesOrder.companyId, scope.companyId),
        ),
      )
      .returning();

    return cancelled!;
  });
}

async function recomputeOrderStatusInTx(tx: DbTx, orderId: string) {
  const lines = await tx
    .select()
    .from(salesOrderLine)
    .where(eq(salesOrderLine.orderId, orderId));

  let allDelivered = true;
  let anyDelivered = false;
  let allInvoiced = true;
  let anyInvoiced = false;

  for (const l of lines) {
    const ord = new Decimal(l.orderedQty);
    const del = new Decimal(l.deliveredQty);
    const inv = new Decimal(l.invoicedQty);
    if (del.gt(0)) anyDelivered = true;
    if (del.lt(ord)) allDelivered = false;
    if (inv.gt(0)) anyInvoiced = true;
    if (inv.lt(ord)) allInvoiced = false;
  }

  let status = "confirmed";
  if (allInvoiced && allDelivered) status = "fulfilled";
  else if (allInvoiced && !anyDelivered) status = "fulfilled";
  else if (anyInvoiced) status = "partially_invoiced";
  else if (anyDelivered) status = "partially_delivered";

  await tx
    .update(salesOrder)
    .set({ status, updatedAt: new Date() })
    .where(eq(salesOrder.id, orderId));
}

export async function createDeliveryNote(
  scope: Pick<ReportScope, "companyId" | "userId">,
  input: {
    customerAccountId: string;
    deliveryDate: string;
    godownId?: string | null;
    transporterName?: string | null;
    vehicleNo?: string | null;
    ewayBillNo?: string | null;
    notes?: string | null;
    lines: Array<{
      salesOrderId: string;
      salesOrderLineId: string;
      quantity: string;
      godownId?: string | null;
      batchName?: string | null;
      serialNumber?: string | null;
    }>;
  },
  customClient?: Sql,
) {
  await requireFeature(scope.companyId, "delivery_notes");
  const client = customClient ?? createSql();
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const dnNo = await nextSequenceNoInTx(
      tx,
      "delivery_note",
      "DN",
      scope.companyId,
    );

    const [dn] = await tx
      .insert(deliveryNote)
      .values({
        companyId: scope.companyId,
        deliveryNumber: dnNo,
        customerAccountId: input.customerAccountId,
        deliveryDate: input.deliveryDate,
        godownId: input.godownId ?? null,
        transporterName: input.transporterName ?? null,
        vehicleNo: input.vehicleNo ?? null,
        ewayBillNo: input.ewayBillNo ?? null,
        notes: input.notes ?? null,
        status: "posted",
        createdBy: scope.userId,
      })
      .returning();

    const touchedOrders = new Set<string>();

    for (const reqLine of input.lines) {
      const [sol] = await tx
        .select()
        .from(salesOrderLine)
        .where(
          and(
            eq(salesOrderLine.id, reqLine.salesOrderLineId),
            eq(salesOrderLine.companyId, scope.companyId),
          ),
        )
        .limit(1);
      if (!sol) throw new Error("Sales order line not found.");

      const qtyDec = new Decimal(reqLine.quantity);
      const remaining = new Decimal(sol.orderedQty).minus(sol.deliveredQty);
      if (qtyDec.lte(0) || qtyDec.gt(remaining)) {
        throw new Error(
          `Delivery quantity (${reqLine.quantity}) exceeds remaining open quantity (${remaining.toString()}).`,
        );
      }

      const [dnl] = await tx
        .insert(deliveryNoteLine)
        .values({
          companyId: scope.companyId,
          deliveryNoteId: dn!.id,
          salesOrderId: reqLine.salesOrderId,
          salesOrderLineId: reqLine.salesOrderLineId,
          stockItemId: sol.stockItemId,
          godownId: reqLine.godownId ?? sol.godownId ?? input.godownId ?? null,
          quantity: qtyDec.toFixed(4),
          rate: sol.rate,
          batchName: reqLine.batchName ?? null,
          serialNumber: reqLine.serialNumber ?? null,
        })
        .returning({ id: deliveryNoteLine.id });

      const nextDelivered = new Decimal(sol.deliveredQty).plus(qtyDec);
      const nextReserved = Decimal.max(
        0,
        new Decimal(sol.reservedQty).minus(qtyDec),
      );
      await tx
        .update(salesOrderLine)
        .set({
          deliveredQty: nextDelivered.toFixed(4),
          reservedQty: nextReserved.toFixed(4),
        })
        .where(eq(salesOrderLine.id, sol.id));

      await tx
        .update(stockReservation)
        .set({
          reservedQty: nextReserved.toFixed(4),
          releasedQty: sql`${stockReservation.releasedQty} + ${qtyDec.toFixed(4)}::numeric`,
          status: nextReserved.lte(0) ? "fulfilled" : "active",
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(stockReservation.salesOrderLineId, sol.id),
            eq(stockReservation.status, "active"),
          ),
        );

      if (sol.stockItemId) {
        await recordStockMovementInTx(
          tx,
          {
            companyId: scope.companyId,
            userId: scope.userId,
            period: {
              key: "custom",
              from: input.deliveryDate as IsoDate,
              to: input.deliveryDate as IsoDate,
            },
          },
          {
            companyId: scope.companyId,
            stockItemId: sol.stockItemId,
            godownId:
              reqLine.godownId ?? sol.godownId ?? input.godownId ?? null,
            voucherId: "",
            voucherLineId: null,
            direction: "out",
            quantity: qtyDec.toFixed(4),
            rate: sol.rate,
            amount: qtyDec.times(sol.rate).toFixed(2) as Money,
            date: input.deliveryDate as IsoDate,
            idempotencyKey: `dn:${dn!.id}:${sol.id}`,
          },
          { confirmNegativeStock: true },
        );
      }

      await tx.insert(documentLinks).values({
        companyId: scope.companyId,
        sourceType: "sales_order",
        sourceId: reqLine.salesOrderId,
        sourceLineId: sol.id,
        targetType: "delivery_note",
        targetId: dn!.id,
        targetLineId: dnl!.id,
        quantity: qtyDec.toFixed(4),
      });

      touchedOrders.add(reqLine.salesOrderId);
    }

    for (const oid of touchedOrders) {
      await recomputeOrderStatusInTx(tx, oid);
    }

    return dn!;
  });
}

export async function createInvoiceFromSalesOrders(
  scope: Pick<ReportScope, "companyId" | "userId">,
  input: {
    customerAccountId: string;
    invoiceDate: string;
    salesAccountId: string;
    creditDays?: number;
    lines: Array<{
      salesOrderId: string;
      salesOrderLineId: string;
      quantity: string;
    }>;
  },
  customClient?: Sql,
) {
  const client = customClient ?? createSql();
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    let total = new Decimal(0);
    const touchedOrders = new Set<string>();
    const lineMeta: Array<{
      solId: string;
      orderId: string;
      qty: Decimal;
    }> = [];

    for (const l of input.lines) {
      const [sol] = await tx
        .select()
        .from(salesOrderLine)
        .where(
          and(
            eq(salesOrderLine.id, l.salesOrderLineId),
            eq(salesOrderLine.companyId, scope.companyId),
          ),
        )
        .limit(1);
      if (!sol) throw new Error("Sales order line not found.");

      const qtyDec = new Decimal(l.quantity);
      const remainingToInvoice = new Decimal(sol.orderedQty).minus(
        sol.invoicedQty,
      );
      if (qtyDec.lte(0) || qtyDec.gt(remainingToInvoice)) {
        throw new Error(
          `Invoice quantity (${l.quantity}) exceeds remaining open quantity (${remainingToInvoice.toString()}).`,
        );
      }

      const lt = computeLineTotal(
        qtyDec.toFixed(4),
        sol.rate,
        sol.discountPct,
        sol.gstRate,
      );
      total = total.plus(lt);
      lineMeta.push({ solId: sol.id, orderId: l.salesOrderId, qty: qtyDec });
      touchedOrders.add(l.salesOrderId);
    }

    const amtStr = total.toFixed(2);
    const v = await createAndPostVoucher(tx, {
      companyId: scope.companyId,
      userId: scope.userId,
      voucherType: "sales",
      date: input.invoiceDate,
      narration: `Sales invoice from SO`,
      lines: [
        { accountId: input.customerAccountId, debit: amtStr, credit: "0.00" },
        { accountId: input.salesAccountId, debit: "0.00", credit: amtStr },
      ],
    });

    const [custLine] = await tx
      .select()
      .from(voucherLine)
      .where(
        and(
          eq(voucherLine.voucherId, v.id),
          eq(voucherLine.accountId, input.customerAccountId),
        ),
      )
      .limit(1);

    const creditDays = input.creditDays ?? 30;
    const dueDt = new Date(Date.parse(`${input.invoiceDate}T00:00:00Z`));
    dueDt.setUTCDate(dueDt.getUTCDate() + creditDays);
    const dueDateIso = dueDt.toISOString().slice(0, 10);

    await allocateOnPostInTx(tx, scope.companyId, {
      voucherId: v.id,
      voucherLineId: custLine!.id,
      ledgerId: input.customerAccountId,
      lineSide: "Dr",
      lineAmountPaise: decimalToPaise(amtStr),
      allocDate: input.invoiceDate,
      actorUserId: scope.userId,
      allocations: [
        {
          billName: v.voucherNumber,
          allocType: "new_ref",
          amountPaise: decimalToPaise(amtStr),
          dueDate: dueDateIso,
          creditDays,
        },
      ],
    });

    for (const m of lineMeta) {
      await tx
        .update(salesOrderLine)
        .set({
          invoicedQty: sql`${salesOrderLine.invoicedQty} + ${m.qty.toFixed(4)}::numeric`,
        })
        .where(eq(salesOrderLine.id, m.solId));

      await tx.insert(documentLinks).values({
        companyId: scope.companyId,
        sourceType: "sales_order",
        sourceId: m.orderId,
        sourceLineId: m.solId,
        targetType: "sales_invoice",
        targetId: v.id,
        quantity: m.qty.toFixed(4),
      });
    }

    for (const oid of touchedOrders) {
      await recomputeOrderStatusInTx(tx, oid);
    }

    return v;
  });
}

export async function receiveAdvanceForSalesOrder(
  scope: Pick<ReportScope, "companyId" | "userId">,
  input: {
    orderId: string;
    cashOrBankAccountId: string;
    amountPaise: number;
    date: string;
  },
  customClient?: Sql,
) {
  const client = customClient ?? createSql();
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const [so] = await tx
      .select()
      .from(salesOrder)
      .where(
        and(
          eq(salesOrder.id, input.orderId),
          eq(salesOrder.companyId, scope.companyId),
        ),
      )
      .limit(1);
    if (!so) throw new Error("Sales order not found.");

    const amtStr = paiseToDecimalString(input.amountPaise);
    const v = await createAndPostVoucher(tx, {
      companyId: scope.companyId,
      userId: scope.userId,
      voucherType: "receipt",
      date: input.date,
      narration: `Advance received against ${so.orderNumber}`,
      lines: [
        { accountId: input.cashOrBankAccountId, debit: amtStr, credit: "0.00" },
        { accountId: so.customerAccountId, debit: "0.00", credit: amtStr },
      ],
    });

    const [custLine] = await tx
      .select()
      .from(voucherLine)
      .where(
        and(
          eq(voucherLine.voucherId, v.id),
          eq(voucherLine.accountId, so.customerAccountId),
        ),
      )
      .limit(1);

    await allocateOnPostInTx(tx, scope.companyId, {
      voucherId: v.id,
      voucherLineId: custLine!.id,
      ledgerId: so.customerAccountId,
      lineSide: "Cr",
      lineAmountPaise: input.amountPaise,
      allocDate: input.date,
      actorUserId: scope.userId,
      allocations: [
        {
          billName: so.orderNumber,
          allocType: "advance",
          amountPaise: input.amountPaise,
        },
      ],
    });

    await tx.insert(documentLinks).values({
      companyId: scope.companyId,
      sourceType: "sales_order",
      sourceId: so.id,
      targetType: "receipt",
      targetId: v.id,
    });

    return v;
  });
}

export async function listSalesOrders(
  scope: Pick<ReportScope, "companyId" | "userId">,
  customClient?: Sql,
) {
  const client = customClient ?? createSql();
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const rows = await tx.execute<{
      id: string;
      order_number: string;
      customer_account_id: string;
      customer_name: string;
      order_date: string;
      expected_delivery_date: string | null;
      status: string;
      total_amount: string;
    }>(sql`
      SELECT
        o.id::text AS id,
        o.order_number,
        o.customer_account_id::text AS customer_account_id,
        a.name AS customer_name,
        o.order_date::text AS order_date,
        o.expected_delivery_date::text AS expected_delivery_date,
        o.status,
        o.total_amount::text AS total_amount
      FROM sales_order o
      JOIN account a ON a.id = o.customer_account_id
      WHERE o.company_id = ${scope.companyId}::uuid
      ORDER BY o.order_date DESC, o.created_at DESC
    `);
    return rows;
  });
}

export async function getSalesOrderDetails(
  scope: Pick<ReportScope, "companyId" | "userId">,
  orderId: string,
  customClient?: Sql,
) {
  const client = customClient ?? createSql();
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const [order] = await tx
      .select()
      .from(salesOrder)
      .where(
        and(
          eq(salesOrder.id, orderId),
          eq(salesOrder.companyId, scope.companyId),
        ),
      )
      .limit(1);
    if (!order) throw new Error("Sales order not found.");

    const [customer] = await tx
      .select({ id: account.id, name: account.name })
      .from(account)
      .where(eq(account.id, order.customerAccountId))
      .limit(1);

    const lines = await tx
      .select()
      .from(salesOrderLine)
      .where(eq(salesOrderLine.orderId, orderId))
      .orderBy(asc(salesOrderLine.lineNo));

    const approvals = await tx
      .select()
      .from(salesOrderApproval)
      .where(eq(salesOrderApproval.orderId, orderId))
      .orderBy(asc(salesOrderApproval.stepNo));

    const reservations = await tx
      .select()
      .from(stockReservation)
      .where(eq(stockReservation.salesOrderId, orderId));

    const links = await tx
      .select()
      .from(documentLinks)
      .where(
        and(
          eq(documentLinks.companyId, scope.companyId),
          eq(documentLinks.sourceId, orderId),
        ),
      )
      .orderBy(desc(documentLinks.createdAt));

    return {
      order,
      customer: customer ?? { id: order.customerAccountId, name: "Customer" },
      lines,
      approvals,
      reservations,
      links,
    };
  });
}

export async function getPendingSalesOrdersReport(
  scope: Pick<ReportScope, "companyId" | "userId">,
  customClient?: Sql,
) {
  const client = customClient ?? createSql();
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const openOrders = await tx
      .select()
      .from(salesOrder)
      .where(
        and(
          eq(salesOrder.companyId, scope.companyId),
          inArray(salesOrder.status, [
            "confirmed",
            "partially_delivered",
            "partially_invoiced",
          ]),
        ),
      )
      .orderBy(asc(salesOrder.orderDate));

    const lineAgg = await tx.execute<{
      order_id: string;
      ordered_qty: string;
      delivered_qty: string;
      invoiced_qty: string;
      reserved_qty: string;
    }>(sql`
      SELECT
        order_id::text AS order_id,
        SUM(ordered_qty)::text AS ordered_qty,
        SUM(delivered_qty)::text AS delivered_qty,
        SUM(invoiced_qty)::text AS invoiced_qty,
        SUM(reserved_qty)::text AS reserved_qty
      FROM sales_order_line
      WHERE company_id = ${scope.companyId}::uuid
      GROUP BY order_id
    `);
    const aggMap = new Map(lineAgg.map((r) => [r.order_id, r]));

    return openOrders.map((o) => {
      const a = aggMap.get(o.id);
      const ordered = Number(a?.ordered_qty ?? 0);
      const delivered = Number(a?.delivered_qty ?? 0);
      const invoiced = Number(a?.invoiced_qty ?? 0);
      return {
        orderId: o.id,
        orderNumber: o.orderNumber,
        orderDate: o.orderDate,
        status: o.status,
        totalAmount: o.totalAmount,
        orderedQty: ordered,
        deliveredQty: delivered,
        invoicedQty: invoiced,
        openToDeliverQty: Math.max(0, ordered - delivered),
        openToInvoiceQty: Math.max(0, ordered - invoiced),
        reservedQty: Number(a?.reserved_qty ?? 0),
      };
    });
  });
}
