import Decimal from "decimal.js";
import {
  D,
  ensureMoneyDecimalConfig,
  formatMoney,
  formatQty,
  formatRate6,
  round2,
} from "@coridawn/contracts/money";
import type {
  IsoDate,
  Money,
  ReportScope,
  TaxResult,
} from "@coridawn/contracts";
import {
  createSql,
  ensureCompanyMasters,
  schema,
  withTenantTx,
} from "@coridawn/db";
import { createAndPostVoucher, type VoucherLineInput } from "@coridawn/kernel";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { allocateOnPostInTx } from "../billwise/engine";
import { checkCustomerCreditControl } from "../billwise/reports";
import { decimalToPaise, paiseToDecimalString } from "../billwise/types";
import { requireFeature } from "../billing/entitlements";
import { recordGstDocument } from "../gst/documents";
import { recordStockMovementInTx } from "../stock/postings";
import { resolveBatchLineConversionSnapshotsInTx } from "../stock/unit-snapshot";
import {
  rescaleCostCentreAllocations,
  type PickupAllocationDraft,
} from "../cpc/reference-pickup";
import { getCpcSchemaCapsInTx } from "../cpc/schema-compat";
import { moneyToPaise } from "../cpc/split-rounding";

ensureMoneyDecimalConfig();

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
  stockItem,
  stockReservation,
  voucherLine,
} = schema;

function computeLineTotal(
  qty: string | number,
  rate: string | number,
  discountPct = "0",
  gstRate = "0",
): string {
  const q = D(qty || 0);
  const r = D(rate || 0);
  const disc = D(discountPct || 0).div(100);
  const tax = D(gstRate || 0).div(100);
  const taxable = round2(q.times(r).times(D(1).minus(disc)));
  return formatMoney(taxable.plus(round2(taxable.times(tax))));
}

async function nextSequenceNoInTx(
  tx: DbTx,
  table: "sales_quotation" | "sales_order" | "delivery_note",
  prefix: string,
  companyId: string,
  docDate: string,
): Promise<string> {
  await tx.execute(
    sql`SELECT pg_advisory_xact_lock(hashtext(${companyId} || ':' || ${table}))`,
  );

  const fyRows = await tx.execute<{ id: string }>(sql`
    SELECT id::text
    FROM fiscal_year
    WHERE company_id = ${companyId}::uuid
      AND start_date <= ${docDate}::date
      AND end_date >= ${docDate}::date
    LIMIT 1
  `);
  const fyId = fyRows[0]?.id ?? null;

  const seqRows = fyId
    ? await tx.execute<{
        id: string;
        prefix: string;
        current_value: number;
        padding: number;
      }>(sql`
        SELECT id::text, prefix, current_value, padding
        FROM numbering_sequence
        WHERE company_id = ${companyId}::uuid
          AND voucher_type = ${table}
          AND fiscal_year_id = ${fyId}::uuid
        FOR UPDATE
        LIMIT 1
      `)
    : await tx.execute<{
        id: string;
        prefix: string;
        current_value: number;
        padding: number;
      }>(sql`
        SELECT id::text, prefix, current_value, padding
        FROM numbering_sequence
        WHERE company_id = ${companyId}::uuid
          AND voucher_type = ${table}
          AND fiscal_year_id IS NULL
        ORDER BY id ASC
        FOR UPDATE
        LIMIT 1
      `);

  const seqPrefix = seqRows[0]?.prefix || `${prefix}-`;
  const seqPadding = seqRows[0]?.padding || 4;
  let nextVal = (seqRows[0]?.current_value ?? 0) + 1;
  let seqId = seqRows[0]?.id ?? null;

  if (!seqId) {
    const [existingMaxRow] =
      table === "sales_quotation"
        ? await tx.execute<{ cnt: number }>(
            sql`SELECT COUNT(*)::int AS cnt FROM sales_quotation WHERE company_id = ${companyId}::uuid`,
          )
        : table === "sales_order"
          ? await tx.execute<{ cnt: number }>(
              sql`SELECT COUNT(*)::int AS cnt FROM sales_order WHERE company_id = ${companyId}::uuid`,
            )
          : await tx.execute<{ cnt: number }>(
              sql`SELECT COUNT(*)::int AS cnt FROM delivery_note WHERE company_id = ${companyId}::uuid`,
            );
    nextVal = Math.max(
      nextVal,
      parseInt(String(existingMaxRow?.cnt ?? 0), 10) + 1,
    );
    const inserted = await tx.execute<{ id: string }>(sql`
      INSERT INTO numbering_sequence (company_id, fiscal_year_id, voucher_type, prefix, current_value, padding)
      VALUES (${companyId}::uuid, ${fyId ? sql`${fyId}::uuid` : sql`NULL`}, ${table}, ${seqPrefix}, ${nextVal}, ${seqPadding})
      RETURNING id::text
    `);
    seqId = inserted[0]?.id ?? null;
  }

  for (let attempt = 0; attempt < 100; attempt++) {
    const candidateVal = nextVal + attempt;
    const candidate = `${seqPrefix}${String(candidateVal).padStart(seqPadding, "0")}`;
    const clash =
      table === "sales_quotation"
        ? await tx.execute<{ id: string }>(
            sql`SELECT id::text FROM sales_quotation WHERE company_id = ${companyId}::uuid AND quotation_number = ${candidate} AND status <> 'cancelled' LIMIT 1`,
          )
        : table === "sales_order"
          ? await tx.execute<{ id: string }>(
              sql`SELECT id::text FROM sales_order WHERE company_id = ${companyId}::uuid AND order_number = ${candidate} AND status <> 'cancelled' LIMIT 1`,
            )
          : await tx.execute<{ id: string }>(
              sql`SELECT id::text FROM delivery_note WHERE company_id = ${companyId}::uuid AND delivery_number = ${candidate} AND status <> 'cancelled' LIMIT 1`,
            );
    if (!clash[0]) {
      if (seqId) {
        await tx.execute(sql`
          UPDATE numbering_sequence
          SET current_value = ${candidateVal}, updated_at = NOW()
          WHERE id = ${seqId}::uuid
        `);
      }
      return candidate;
    }
  }
  throw new Error(`Unable to allocate unique sequence number for ${table}.`);
}

export interface SalesLineInput {
  stockItemId: string;
  description?: string | null;
  hsnCode?: string | null;
  quantity: string;
  unitName?: string | null;
  enteredUnitId?: string | null;
  enteredUnitSymbol?: string | null;
  conversionFactor?: string | null;
  ratePerEnteredUnit?: string | null;
  rate: string;
  discountPct?: string;
  gstRate?: string;
  deliveryDate?: string | null;
  godownId?: string | null;
  profitCentreId?: string | null;
  costCentreId?: string | null;
  allocationsJson?: PickupAllocationDraft[] | null;
  internalOrderId?: string | null;
}

export async function createSalesQuotation(
  scope: Pick<ReportScope, "companyId" | "userId">,
  input: {
    customerAccountId: string;
    quoteDate: string;
    validUntil: string;
    placeOfSupply?: string | null;
    salesperson?: string | null;
    deliveryGodownId?: string | null;
    costCentreId?: string | null;
    profitCentreId?: string | null;
    internalOrderId?: string | null;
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
      input.quoteDate,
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
        salesperson: input.salesperson ?? null,
        deliveryGodownId: input.deliveryGodownId ?? null,
        costCentreId: input.costCentreId ?? null,
        profitCentreId: input.profitCentreId ?? null,
        internalOrderId: input.internalOrderId ?? null,
        notes: input.notes ?? null,
        totalAmount: formatMoney(total),
        createdBy: scope.userId,
      })
      .returning();

    if (computedLines.length > 0 && created) {
      const qtSnapshots = await resolveBatchLineConversionSnapshotsInTx(
        tx,
        scope.companyId,
        computedLines.map((l) => ({
          stockItemId: l.stockItemId,
          enteredQty: l.quantity,
          enteredUnitId: l.enteredUnitId ?? null,
          enteredUnitSymbol: l.enteredUnitSymbol ?? l.unitName ?? null,
          ratePerEnteredUnit: l.ratePerEnteredUnit ?? l.rate,
          explicitFactor: l.conversionFactor ?? null,
        })),
      );
      await tx.insert(salesQuotationLine).values(
        computedLines.map((l, idx) => {
          const snap = qtSnapshots[idx]!;
          const lineTaxable = round2(
            D(l.quantity)
              .times(l.rate)
              .times(D(1).minus(D(l.discountPct ?? "0").div(100))),
          );
          const scaledAllocs =
            Array.isArray(l.allocationsJson) && l.allocationsJson.length > 0
              ? rescaleCostCentreAllocations({
                  allocations: l.allocationsJson,
                  targetAmountPaise: moneyToPaise(formatMoney(lineTaxable)),
                  fallbackCostCentreId:
                    l.costCentreId ?? input.costCentreId ?? null,
                })
              : null;
          return {
            companyId: scope.companyId,
            quotationId: created.id,
            lineNo: l.lineNo,
            stockItemId: l.stockItemId,
            description: l.description ?? null,
            hsnCode: l.hsnCode ?? null,
            quantity: l.quantity,
            unitName: l.unitName ?? snap.enteredUnitSymbol ?? null,
            enteredQty: snap.enteredQty,
            enteredUnitId: snap.enteredUnitId,
            enteredUnitSymbol: snap.enteredUnitSymbol,
            conversionFactor: snap.conversionFactorToBase,
            baseQty: snap.baseQty,
            ratePerEnteredUnit: snap.ratePerEnteredUnit,
            rate: l.rate,
            discountPct: l.discountPct ?? "0.00",
            gstRate: l.gstRate ?? "0.00",
            lineTotal: l.lineTotal,
            godownId: l.godownId ?? input.deliveryGodownId ?? null,
            costCentreId:
              l.costCentreId ??
              scaledAllocs?.[0]?.costCentreId ??
              input.costCentreId ??
              null,
            profitCentreId: l.profitCentreId ?? input.profitCentreId ?? null,
            allocationsJson: scaledAllocs ?? l.allocationsJson ?? null,
            internalOrderId: l.internalOrderId ?? input.internalOrderId ?? null,
          };
        }),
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
      new Date().toISOString().slice(0, 10),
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
        salesperson: q.salesperson ?? null,
        deliveryGodownId:
          options?.deliveryGodownId ?? q.deliveryGodownId ?? null,
        costCentreId: q.costCentreId ?? null,
        profitCentreId: q.profitCentreId ?? null,
        internalOrderId: q.internalOrderId ?? null,
        status: "draft",
        totalAmount: q.totalAmount,
        notes: q.notes,
        createdBy: scope.userId,
      })
      .returning();

    const createdSoLines: Array<typeof salesOrderLine.$inferSelect> = [];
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
          unitName: ql.unitName ?? ql.enteredUnitSymbol ?? null,
          enteredQty: ql.enteredQty ?? ql.quantity,
          enteredUnitId: ql.enteredUnitId ?? null,
          enteredUnitSymbol: ql.enteredUnitSymbol ?? ql.unitName ?? null,
          conversionFactor: ql.conversionFactor ?? "1.000000",
          baseQty: ql.baseQty ?? ql.quantity,
          ratePerEnteredUnit: ql.ratePerEnteredUnit ?? ql.rate,
          rate: ql.rate,
          discountPct: ql.discountPct,
          gstRate: ql.gstRate,
          lineTotal: ql.lineTotal,
          godownId:
            ql.godownId ??
            options?.deliveryGodownId ??
            q.deliveryGodownId ??
            null,
          costCentreId:
            ql.costCentreId ??
            (Array.isArray(ql.allocationsJson) && ql.allocationsJson.length > 0
              ? (ql.allocationsJson as PickupAllocationDraft[])[0]?.costCentreId
              : undefined) ??
            q.costCentreId ??
            null,
          profitCentreId: ql.profitCentreId ?? q.profitCentreId ?? null,
          allocationsJson: ql.allocationsJson ?? null,
          internalOrderId: ql.internalOrderId ?? q.internalOrderId ?? null,
        })
        .returning();
      if (sol) createdSoLines.push(sol);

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

    return { ...so!, lines: createdSoLines };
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
    internalOrderId?: string | null;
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
      new Date().toISOString().slice(0, 10),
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
        internalOrderId: input.internalOrderId ?? null,
        status: "draft",
        totalAmount: formatMoney(total),
        notes: input.notes ?? null,
        createdBy: scope.userId,
      })
      .returning();

    if (computedLines.length > 0 && so) {
      const soSnapshots = await resolveBatchLineConversionSnapshotsInTx(
        tx,
        scope.companyId,
        computedLines.map((l) => ({
          stockItemId: l.stockItemId,
          enteredQty: l.quantity,
          enteredUnitId: l.enteredUnitId ?? null,
          enteredUnitSymbol: l.enteredUnitSymbol ?? l.unitName ?? null,
          ratePerEnteredUnit: l.ratePerEnteredUnit ?? l.rate,
          explicitFactor: l.conversionFactor ?? null,
        })),
      );
      await tx.insert(salesOrderLine).values(
        computedLines.map((l, idx) => {
          const snap = soSnapshots[idx]!;
          const lineTaxable = round2(
            D(l.quantity)
              .times(l.rate)
              .times(D(1).minus(D(l.discountPct ?? "0").div(100))),
          );
          const scaledAllocs =
            Array.isArray(l.allocationsJson) && l.allocationsJson.length > 0
              ? rescaleCostCentreAllocations({
                  allocations: l.allocationsJson,
                  targetAmountPaise: moneyToPaise(formatMoney(lineTaxable)),
                  fallbackCostCentreId:
                    l.costCentreId ?? input.costCentreId ?? null,
                })
              : null;
          return {
            companyId: scope.companyId,
            orderId: so.id,
            lineNo: l.lineNo,
            stockItemId: l.stockItemId,
            description: l.description ?? null,
            hsnCode: l.hsnCode ?? null,
            orderedQty: l.quantity,
            unitName: l.unitName ?? snap.enteredUnitSymbol ?? null,
            enteredQty: snap.enteredQty,
            enteredUnitId: snap.enteredUnitId,
            enteredUnitSymbol: snap.enteredUnitSymbol,
            conversionFactor: snap.conversionFactorToBase,
            baseQty: snap.baseQty,
            ratePerEnteredUnit: snap.ratePerEnteredUnit,
            rate: l.rate,
            discountPct: l.discountPct ?? "0.00",
            gstRate: l.gstRate ?? "0.00",
            lineTotal: l.lineTotal,
            deliveryDate: l.deliveryDate ?? input.expectedDeliveryDate ?? null,
            godownId: l.godownId ?? input.deliveryGodownId ?? null,
            profitCentreId: l.profitCentreId ?? input.profitCentreId ?? null,
            costCentreId:
              l.costCentreId ??
              scaledAllocs?.[0]?.costCentreId ??
              input.costCentreId ??
              null,
            allocationsJson: scaledAllocs ?? l.allocationsJson ?? null,
            internalOrderId: l.internalOrderId ?? input.internalOrderId ?? null,
          };
        }),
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
      reservedQty: formatQty(qtyNum),
      releasedQty: "0.0000",
      status: "active",
    });

    await tx
      .update(salesOrderLine)
      .set({ reservedQty: formatQty(qtyNum) })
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
    const [existingSo] = await tx
      .select()
      .from(salesOrder)
      .where(
        and(
          eq(salesOrder.id, input.orderId),
          eq(salesOrder.companyId, scope.companyId),
        ),
      )
      .for("update");
    if (!existingSo) throw new Error("Sales order not found.");
    if (existingSo.status === "cancelled") {
      throw new Error("Sales order is already cancelled.");
    }
    if (existingSo.status === "fulfilled" || existingSo.status === "closed") {
      throw new Error(
        `Cannot cancel a sales order in status '${existingSo.status}'.`,
      );
    }

    const orderLines = await tx
      .select()
      .from(salesOrderLine)
      .where(
        and(
          eq(salesOrderLine.orderId, input.orderId),
          eq(salesOrderLine.companyId, scope.companyId),
        ),
      )
      .for("update");

    for (const line of orderLines) {
      if (
        new Decimal(line.deliveredQty).gt(0) ||
        new Decimal(line.invoicedQty).gt(0)
      ) {
        throw new Error(
          "Cannot cancel a sales order that already has deliveries or invoices.",
        );
      }
    }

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
    confirmNegativeStock?: boolean;
    lines: Array<{
      salesOrderId: string;
      salesOrderLineId: string;
      quantity: string;
      godownId?: string | null;
      costCentreId?: string | null;
      profitCentreId?: string | null;
      internalOrderId?: string | null;
      allocationsJson?: PickupAllocationDraft[] | null;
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
      input.deliveryDate,
    );

    const uniqueOrderIds = [...new Set(input.lines.map((l) => l.salesOrderId))];
    const soHeaderMap = new Map<
      string,
      {
        costCentreId: string | null;
        profitCentreId: string | null;
        internalOrderId: string | null;
        salesperson: string | null;
        deliveryGodownId: string | null;
      }
    >();
    for (const orderId of uniqueOrderIds) {
      const [so] = await tx
        .select()
        .from(salesOrder)
        .where(
          and(
            eq(salesOrder.id, orderId),
            eq(salesOrder.companyId, scope.companyId),
          ),
        )
        .for("update");
      if (!so) throw new Error("Sales order not found.");
      if (so.customerAccountId !== input.customerAccountId) {
        throw new Error(
          `Sales order ${so.orderNumber} belongs to a different customer.`,
        );
      }
      if (
        so.status !== "confirmed" &&
        so.status !== "partially_delivered" &&
        so.status !== "partially_invoiced"
      ) {
        throw new Error(
          `Sales order ${so.orderNumber} is not eligible for delivery (status: ${so.status}).`,
        );
      }
      soHeaderMap.set(so.id, {
        costCentreId: so.costCentreId ?? null,
        profitCentreId: so.profitCentreId ?? null,
        internalOrderId: so.internalOrderId ?? null,
        salesperson: so.salesperson ?? null,
        deliveryGodownId: so.deliveryGodownId ?? null,
      });
    }

    const firstSoHeader = soHeaderMap.get(input.lines[0]?.salesOrderId ?? "");
    const [dn] = await tx
      .insert(deliveryNote)
      .values({
        companyId: scope.companyId,
        deliveryNumber: dnNo,
        customerAccountId: input.customerAccountId,
        deliveryDate: input.deliveryDate,
        godownId: input.godownId ?? firstSoHeader?.deliveryGodownId ?? null,
        transporterName: input.transporterName ?? null,
        vehicleNo: input.vehicleNo ?? null,
        ewayBillNo: input.ewayBillNo ?? null,
        notes: input.notes ?? null,
        status: "posted",
        costCentreId: firstSoHeader?.costCentreId ?? null,
        profitCentreId: firstSoHeader?.profitCentreId ?? null,
        internalOrderId: firstSoHeader?.internalOrderId ?? null,
        salesperson: firstSoHeader?.salesperson ?? null,
        createdBy: scope.userId,
      })
      .returning();

    const touchedOrders = new Set<string>();
    const createdDnLines: Array<typeof deliveryNoteLine.$inferSelect> = [];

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
        .for("update");
      if (!sol) throw new Error("Sales order line not found.");
      if (sol.orderId !== reqLine.salesOrderId) {
        throw new Error(
          "Sales order line does not belong to specified sales order.",
        );
      }

      const qtyDec = new Decimal(reqLine.quantity);
      const remaining = new Decimal(sol.orderedQty).minus(sol.deliveredQty);
      if (qtyDec.lte(0) || qtyDec.gt(remaining)) {
        throw new Error(
          `Delivery quantity (${reqLine.quantity}) exceeds remaining open quantity (${remaining.toString()}).`,
        );
      }

      const soHeader = soHeaderMap.get(reqLine.salesOrderId);
      const lineCostCentreId =
        reqLine.costCentreId ??
        sol.costCentreId ??
        soHeader?.costCentreId ??
        null;
      const lineProfitCentreId =
        reqLine.profitCentreId ??
        sol.profitCentreId ??
        soHeader?.profitCentreId ??
        null;
      const lineInternalOrderId =
        reqLine.internalOrderId ??
        sol.internalOrderId ??
        soHeader?.internalOrderId ??
        null;

      const solOrderedQty = D(sol.orderedQty || "0");
      const solRateDec = D(sol.rate || "0");
      const solDiscPct = D(sol.discountPct || "0").div(100);
      const solNetTotal = round2(
        solOrderedQty.times(solRateDec).times(D(1).minus(solDiscPct)),
      );
      const dnNetTotal = round2(
        qtyDec.times(solRateDec).times(D(1).minus(solDiscPct)),
      );
      const rawAllocs: PickupAllocationDraft[] =
        Array.isArray(reqLine.allocationsJson) &&
        reqLine.allocationsJson.length > 0
          ? reqLine.allocationsJson
          : Array.isArray(sol.allocationsJson) && sol.allocationsJson.length > 0
            ? (sol.allocationsJson as PickupAllocationDraft[])
            : lineCostCentreId
              ? [
                  {
                    costCentreId: lineCostCentreId,
                    amount: formatMoney(solNetTotal),
                    percent: "100",
                  },
                ]
              : [];
      const scaledAllocs = rescaleCostCentreAllocations({
        allocations: rawAllocs,
        targetAmountPaise: moneyToPaise(formatMoney(dnNetTotal)),
      });

      const solFactor =
        sol.conversionFactor && D(sol.conversionFactor).gt(0)
          ? D(sol.conversionFactor)
          : D(1);
      const dnBaseQty = qtyDec
        .times(solFactor)
        .toDecimalPlaces(6, Decimal.ROUND_HALF_UP);
      const dnBaseRate = solRateDec
        .div(solFactor)
        .toDecimalPlaces(6, Decimal.ROUND_HALF_UP);
      const dnUnitSym = sol.enteredUnitSymbol ?? sol.unitName ?? null;

      const [dnl] = await tx
        .insert(deliveryNoteLine)
        .values({
          companyId: scope.companyId,
          deliveryNoteId: dn!.id,
          salesOrderId: reqLine.salesOrderId,
          salesOrderLineId: reqLine.salesOrderLineId,
          stockItemId: sol.stockItemId,
          godownId:
            reqLine.godownId ??
            sol.godownId ??
            input.godownId ??
            soHeader?.deliveryGodownId ??
            null,
          unitSymbol: dnUnitSym,
          enteredQty: formatQty(qtyDec),
          enteredUnitId: sol.enteredUnitId ?? null,
          enteredUnitSymbol: dnUnitSym,
          conversionFactor: formatRate6(solFactor),
          baseQty: formatRate6(dnBaseQty),
          ratePerEnteredUnit: formatRate6(solRateDec),
          quantity: formatQty(qtyDec),
          rate: sol.rate,
          costCentreId:
            scaledAllocs[0]?.costCentreId ?? lineCostCentreId ?? null,
          profitCentreId: lineProfitCentreId,
          internalOrderId: lineInternalOrderId,
          allocationsJson: scaledAllocs,
          batchName: reqLine.batchName ?? null,
          serialNumber: reqLine.serialNumber ?? null,
        })
        .returning();
      if (dnl) createdDnLines.push(dnl);

      const nextDelivered = D(sol.deliveredQty).plus(qtyDec);
      const nextReserved = Decimal.max(0, D(sol.reservedQty).minus(qtyDec));
      await tx
        .update(salesOrderLine)
        .set({
          deliveredQty: formatQty(nextDelivered),
          reservedQty: formatQty(nextReserved),
        })
        .where(eq(salesOrderLine.id, sol.id));

      await tx
        .update(stockReservation)
        .set({
          reservedQty: formatQty(nextReserved),
          releasedQty: sql`${stockReservation.releasedQty} + ${formatQty(qtyDec)}::numeric`,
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
        const dnItemMeta = await tx
          .select({ itemType: stockItem.itemType })
          .from(stockItem)
          .where(
            and(
              eq(stockItem.companyId, scope.companyId),
              eq(stockItem.id, sol.stockItemId),
            ),
          )
          .limit(1);
        const dnItemType =
          dnItemMeta[0]?.itemType?.trim().toLowerCase() ?? "stock";
        if (dnItemType === "stock") {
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
              voucherId: null,
              voucherLineId: null,
              deliveryNoteId: dn!.id,
              batchName: reqLine.batchName ?? null,
              serialNumber: reqLine.serialNumber ?? null,
              direction: "out",
              quantity: formatQty(dnBaseQty),
              enteredQty: formatQty(qtyDec),
              enteredUnitId: sol.enteredUnitId ?? null,
              enteredUnitSymbol: dnUnitSym,
              conversionFactor: formatRate6(solFactor),
              baseQty: formatRate6(dnBaseQty),
              ratePerEnteredUnit: formatRate6(solRateDec),
              rate: formatRate6(dnBaseRate),
              amount: formatMoney(qtyDec.times(sol.rate)) as Money,
              date: input.deliveryDate as IsoDate,
              idempotencyKey: `dn:${dn!.id}:${sol.id}`,
            },
            {
              confirmNegativeStock: input.confirmNegativeStock ?? false,
              cogsAnalysis:
                lineProfitCentreId || scaledAllocs.length > 0
                  ? {
                      profitCentreId: lineProfitCentreId,
                      profitCentreSource: "rule",
                      internalOrderId: lineInternalOrderId,
                      costCentreAllocations: scaledAllocs.map((a) => ({
                        costCategoryId: a.costCategoryId ?? null,
                        costCentreId: a.costCentreId,
                        costCentreName: a.costCentreName || "Cost Centre",
                        sharePercent: a.percent ?? null,
                        amount: a.amount,
                        source: "rule" as const,
                      })),
                    }
                  : undefined,
            },
          );
        }
      }

      await tx.insert(documentLinks).values({
        companyId: scope.companyId,
        sourceType: "sales_order",
        sourceId: reqLine.salesOrderId,
        sourceLineId: sol.id,
        targetType: "delivery_note",
        targetId: dn!.id,
        targetLineId: dnl!.id,
        quantity: formatQty(qtyDec),
      });

      touchedOrders.add(reqLine.salesOrderId);
    }

    for (const oid of touchedOrders) {
      await recomputeOrderStatusInTx(tx, oid);
    }

    return { ...dn!, lines: createdDnLines };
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
    const [custRow] = await tx
      .select({
        gstin: account.gstin,
        stateCode: account.stateCode,
      })
      .from(account)
      .where(
        and(
          eq(account.id, input.customerAccountId),
          eq(account.companyId, scope.companyId),
        ),
      )
      .limit(1);
    if (!custRow) throw new Error("Customer account not found.");

    const companyRows = await tx.execute<{
      state_code: string | null;
      gstin: string | null;
    }>(sql`
      SELECT state_code, gstin FROM company WHERE id = ${scope.companyId}::uuid LIMIT 1
    `);
    const companyState =
      companyRows[0]?.state_code ?? companyRows[0]?.gstin?.slice(0, 2) ?? null;

    const uniqueOrderIds = [...new Set(input.lines.map((l) => l.salesOrderId))];
    const orderById = new Map<
      string,
      {
        id: string;
        orderNumber: string;
        customerAccountId: string;
        placeOfSupply: string | null;
        deliveryGodownId: string | null;
        creditDays: number | null;
        costCentreId: string | null;
        profitCentreId: string | null;
        internalOrderId: string | null;
        salesperson: string | null;
        status: string;
      }
    >();
    for (const orderId of uniqueOrderIds) {
      const [so] = await tx
        .select({
          id: salesOrder.id,
          orderNumber: salesOrder.orderNumber,
          customerAccountId: salesOrder.customerAccountId,
          placeOfSupply: salesOrder.placeOfSupply,
          deliveryGodownId: salesOrder.deliveryGodownId,
          creditDays: salesOrder.creditDays,
          costCentreId: salesOrder.costCentreId,
          profitCentreId: salesOrder.profitCentreId,
          internalOrderId: salesOrder.internalOrderId,
          salesperson: salesOrder.salesperson,
          status: salesOrder.status,
        })
        .from(salesOrder)
        .where(
          and(
            eq(salesOrder.id, orderId),
            eq(salesOrder.companyId, scope.companyId),
          ),
        )
        .for("update");
      if (!so) throw new Error("Sales order not found.");
      if (so.customerAccountId !== input.customerAccountId) {
        throw new Error(
          `Sales order ${so.orderNumber} belongs to a different customer.`,
        );
      }
      if (
        so.status === "draft" ||
        so.status === "pending_approval" ||
        so.status === "cancelled"
      ) {
        throw new Error(
          `Sales order ${so.orderNumber} cannot be invoiced in status '${so.status}'.`,
        );
      }
      orderById.set(so.id, so);
    }

    const firstOrder = orderById.get(input.lines[0]?.salesOrderId ?? "");
    const posCodeMatch = firstOrder?.placeOfSupply?.match(/\b(\d{2})\b/)?.[1];
    const partyState =
      posCodeMatch ?? custRow.stateCode ?? custRow.gstin?.slice(0, 2) ?? null;
    const isInterState = Boolean(
      companyState && partyState && companyState !== partyState,
    );

    let totalTaxable = new Decimal(0);
    let totalCgst = new Decimal(0);
    let totalSgst = new Decimal(0);
    let totalIgst = new Decimal(0);
    const touchedOrders = new Set<string>();
    const taxResultLines: TaxResult["lines"] = [];
    const gstItems: Array<{
      key: string;
      stockItemId: string | null;
      quantity: string;
      hsnSac?: string | null;
    }> = [];
    const stockLinesPayload: Array<{
      stockItemId: string;
      stockItemName: string;
      godownId: string | null;
      quantity: string;
      billedQuantity: string;
      unitSymbol: string | null;
      enteredQty?: string | null;
      enteredUnitId?: string | null;
      enteredUnitSymbol?: string | null;
      conversionFactor?: string | null;
      baseQty?: string | null;
      ratePerEnteredUnit?: string | null;
      rate: string;
      amount: string;
      discount: string;
      hsnSac: string | null;
      gstRate: string;
      isDeemedPositive: boolean;
      accountId: string;
      profitCentreId: string | null;
      costCentreId: string | null;
      internalOrderId: string | null;
      discountPercent: string | null;
      sourceOrderLineId: string;
      sourceChallanLineId: string | null;
    }> = [];
    const lineMeta: Array<{
      solId: string;
      orderId: string;
      stockItemId: string;
      itemName: string;
      itemType: string;
      godownId: string | null;
      rate: string;
      qty: Decimal;
      stockOutQty: Decimal;
      curReserved: Decimal;
      taxableStr: string;
      discountAmtStr: string | null;
      discountPctStr: string | null;
      profitCentreId: string | null;
      internalOrderId: string | null;
      costCentreAllocations: Array<{
        costCategoryId?: string | null;
        costCentreId: string;
        costCentreName: string;
        amountPaise: number;
        amount: string;
        percent?: string;
        profitCentreId?: string | null;
        source?: "user" | "rule" | "default" | "suggestion";
      }>;
    }> = [];
    const pickupCaps = await getCpcSchemaCapsInTx(tx);
    const absorbedDeliveryNoteIds = new Set<string>();

    for (const [idx, l] of input.lines.entries()) {
      const [sol] = await tx
        .select()
        .from(salesOrderLine)
        .where(
          and(
            eq(salesOrderLine.id, l.salesOrderLineId),
            eq(salesOrderLine.companyId, scope.companyId),
          ),
        )
        .for("update");
      if (!sol) throw new Error("Sales order line not found.");
      if (sol.orderId !== l.salesOrderId) {
        throw new Error(
          "Sales order line does not belong to specified sales order.",
        );
      }

      const [itemMeta] = await tx
        .select({
          name: stockItem.name,
          itemType: stockItem.itemType,
          baseUnit: stockItem.baseUnit,
          hsnSac: stockItem.hsnSac,
          gstRate: stockItem.gstRate,
          isNonGst: stockItem.isNonGst,
          isNilRated: stockItem.isNilRated,
          isExempt: stockItem.isExempt,
        })
        .from(stockItem)
        .where(
          and(
            eq(stockItem.id, sol.stockItemId),
            eq(stockItem.companyId, scope.companyId),
          ),
        )
        .limit(1);

      const qtyDec = new Decimal(l.quantity);
      const remainingToInvoice = new Decimal(sol.orderedQty).minus(
        sol.invoicedQty,
      );
      if (qtyDec.lte(0) || qtyDec.gt(remainingToInvoice)) {
        throw new Error(
          `Invoice quantity (${l.quantity}) exceeds remaining open quantity (${remainingToInvoice.toString()}).`,
        );
      }

      const rateDec = new Decimal(sol.rate || "0");
      const gross = qtyDec.times(rateDec);
      const discPct = new Decimal(sol.discountPct || "0").div(100);
      const discAmt = round2(gross.times(discPct));
      const taxable = round2(gross.times(D(1).minus(discPct)));

      const isTaxFree =
        itemMeta?.isNonGst || itemMeta?.isNilRated || itemMeta?.isExempt;
      const effGstRate = isTaxFree
        ? D(0)
        : D(sol.gstRate || itemMeta?.gstRate || "0");

      let cgst = D(0);
      let sgst = D(0);
      let igst = D(0);
      if (effGstRate.gt(0) && taxable.gt(0)) {
        if (isInterState) {
          igst = round2(taxable.times(effGstRate.div(100)));
        } else {
          const halfTax = round2(taxable.times(effGstRate.div(200)));
          cgst = halfTax;
          sgst = halfTax;
        }
      }

      const lineTotal = taxable.plus(cgst).plus(sgst).plus(igst);
      totalTaxable = totalTaxable.plus(taxable);
      totalCgst = totalCgst.plus(cgst);
      totalSgst = totalSgst.plus(sgst);
      totalIgst = totalIgst.plus(igst);

      const lineKey = sol.id ?? `line-${idx}`;
      taxResultLines.push({
        lineId: lineKey,
        taxRateId: null,
        ratePercent: formatMoney(effGstRate),
        rateVerified: true,
        taxableValue: formatMoney(taxable) as Money,
        cgst: formatMoney(cgst) as Money,
        sgst: formatMoney(sgst) as Money,
        igst: formatMoney(igst) as Money,
        cess: "0.00" as Money,
        total: formatMoney(lineTotal) as Money,
      });
      gstItems.push({
        key: lineKey,
        stockItemId: sol.stockItemId,
        quantity: formatQty(qtyDec),
        hsnSac: sol.hsnCode ?? itemMeta?.hsnSac ?? null,
      });

      // Reconcile against delivered-but-uninvoiced delivery_note_line rows so already-dispatched
      // quantities are not deducted from stock a second time.
      let remainingUndelivered = qtyDec;
      let firstAbsorbedLineId: string | null = null;
      let firstAbsorbedDnLine: {
        godown_id: string | null;
        cost_centre_id: string | null;
        profit_centre_id: string | null;
        internal_order_id: string | null;
        allocations_json: unknown;
      } | null = null;
      const dnLines = await tx.execute<{
        id: string;
        quantity: string;
        invoiced_qty: string;
        godown_id: string | null;
        cost_centre_id: string | null;
        profit_centre_id: string | null;
        internal_order_id: string | null;
        allocations_json: unknown;
      }>(sql`
        SELECT
          dnl.id::text,
          dnl.quantity::text,
          dnl.invoiced_qty::text,
          dnl.godown_id::text,
          ${pickupCaps.hasPickupHydrationCols ? sql`dnl.cost_centre_id::text` : sql`NULL::text`} AS cost_centre_id,
          ${pickupCaps.hasPickupHydrationCols ? sql`dnl.profit_centre_id::text` : sql`NULL::text`} AS profit_centre_id,
          ${pickupCaps.hasPickupHydrationCols ? sql`dnl.internal_order_id::text` : sql`NULL::text`} AS internal_order_id,
          ${pickupCaps.hasPickupHydrationCols ? sql`dnl.allocations_json` : sql`NULL::jsonb`} AS allocations_json
        FROM delivery_note_line dnl
        JOIN delivery_note dn ON dn.id = dnl.delivery_note_id
        WHERE dnl.company_id = ${scope.companyId}::uuid
          AND dnl.sales_order_line_id = ${sol.id}::uuid
          AND dn.status <> 'cancelled'
          AND dnl.quantity > dnl.invoiced_qty
        ORDER BY dn.delivery_date ASC, dn.created_at ASC, dnl.id ASC
        FOR UPDATE OF dnl
      `);
      for (const dnl of dnLines) {
        if (remainingUndelivered.lte(0)) break;
        const openDnQty = new Decimal(dnl.quantity).minus(dnl.invoiced_qty);
        const absorb = Decimal.min(remainingUndelivered, openDnQty);
        if (absorb.gt(0)) {
          await tx
            .update(deliveryNoteLine)
            .set({
              invoicedQty: sql`${deliveryNoteLine.invoicedQty} + ${formatQty(absorb)}::numeric`,
            })
            .where(eq(deliveryNoteLine.id, dnl.id));
          remainingUndelivered = remainingUndelivered.minus(absorb);
          absorbedDeliveryNoteIds.add(dnl.id);
          if (!firstAbsorbedLineId) {
            firstAbsorbedLineId = dnl.id;
            firstAbsorbedDnLine = dnl;
          }
        }
      }

      const resolvedGodownId =
        firstAbsorbedDnLine?.godown_id ??
        sol.godownId ??
        orderById.get(l.salesOrderId)?.deliveryGodownId ??
        null;
      const lineCostCentreId =
        firstAbsorbedDnLine?.cost_centre_id ??
        sol.costCentreId ??
        orderById.get(l.salesOrderId)?.costCentreId ??
        null;
      const lineProfitCentreId =
        firstAbsorbedDnLine?.profit_centre_id ??
        sol.profitCentreId ??
        orderById.get(l.salesOrderId)?.profitCentreId ??
        null;
      const lineInternalOrderId =
        firstAbsorbedDnLine?.internal_order_id ??
        sol.internalOrderId ??
        orderById.get(l.salesOrderId)?.internalOrderId ??
        null;

      const taxableStr = formatMoney(taxable);
      const rawLineAllocs: PickupAllocationDraft[] =
        firstAbsorbedDnLine &&
        Array.isArray(firstAbsorbedDnLine.allocations_json) &&
        firstAbsorbedDnLine.allocations_json.length > 0
          ? (firstAbsorbedDnLine.allocations_json as PickupAllocationDraft[])
          : Array.isArray(sol.allocationsJson) && sol.allocationsJson.length > 0
            ? (sol.allocationsJson as PickupAllocationDraft[])
            : lineCostCentreId
              ? [
                  {
                    costCentreId: lineCostCentreId,
                    amount: taxableStr,
                    percent: "100",
                  },
                ]
              : [];
      const scaledLineAllocs = rescaleCostCentreAllocations({
        allocations: rawLineAllocs,
        targetAmountPaise: moneyToPaise(taxableStr),
      });

      const solInvFactor =
        sol.conversionFactor && D(sol.conversionFactor).gt(0)
          ? D(sol.conversionFactor)
          : D(1);
      const solInvUnitSym =
        sol.enteredUnitSymbol ?? sol.unitName ?? itemMeta?.baseUnit ?? null;
      const solInvBaseQty = qtyDec
        .times(solInvFactor)
        .toDecimalPlaces(6, Decimal.ROUND_HALF_UP);

      stockLinesPayload.push({
        stockItemId: sol.stockItemId,
        stockItemName: sol.description?.trim() || itemMeta?.name || "Item",
        godownId: resolvedGodownId,
        quantity: formatQty(qtyDec),
        billedQuantity: formatQty(qtyDec),
        unitSymbol: solInvUnitSym,
        enteredQty: formatQty(qtyDec),
        enteredUnitId: sol.enteredUnitId ?? null,
        enteredUnitSymbol: solInvUnitSym,
        conversionFactor: formatRate6(solInvFactor),
        baseQty: formatRate6(solInvBaseQty),
        ratePerEnteredUnit: formatRate6(rateDec),
        rate: formatRate6(rateDec),
        amount: formatMoney(taxable),
        discount: formatMoney(discAmt),
        hsnSac: sol.hsnCode ?? itemMeta?.hsnSac ?? null,
        gstRate: formatMoney(effGstRate),
        isDeemedPositive: false,
        accountId: input.salesAccountId,
        profitCentreId: lineProfitCentreId,
        costCentreId:
          scaledLineAllocs[0]?.costCentreId ?? lineCostCentreId ?? null,
        internalOrderId: lineInternalOrderId,
        discountPercent: sol.discountPct ?? null,
        sourceOrderLineId: sol.id,
        sourceChallanLineId: firstAbsorbedLineId,
      });

      lineMeta.push({
        solId: sol.id,
        orderId: l.salesOrderId,
        stockItemId: sol.stockItemId,
        itemName: itemMeta?.name ?? sol.description ?? "Item",
        itemType: itemMeta?.itemType ?? "stock",
        godownId: resolvedGodownId,
        rate: formatRate6(rateDec),
        qty: qtyDec,
        stockOutQty: remainingUndelivered,
        curReserved: D(sol.reservedQty || "0"),
        taxableStr,
        discountAmtStr: discAmt.gt(0) ? formatMoney(discAmt) : null,
        discountPctStr: sol.discountPct ?? null,
        profitCentreId: lineProfitCentreId,
        internalOrderId: lineInternalOrderId,
        costCentreAllocations: scaledLineAllocs.map((a) => ({
          costCategoryId: a.costCategoryId ?? null,
          costCentreId: a.costCentreId,
          costCentreName: a.costCentreName || "",
          amountPaise: moneyToPaise(a.amount),
          amount: a.amount,
          percent: a.percent,
          profitCentreId: lineProfitCentreId,
          source: "rule" as const,
        })),
      });
      touchedOrders.add(l.salesOrderId);
    }

    const grandTotal = totalTaxable
      .plus(totalCgst)
      .plus(totalSgst)
      .plus(totalIgst);
    const amtStr = formatMoney(grandTotal);
    const revenueLines: VoucherLineInput[] = lineMeta.map((m) => ({
      accountId: input.salesAccountId,
      debit: "0.00",
      credit: m.taxableStr,
      godownId: m.godownId,
      internalOrderId: m.internalOrderId,
      discountAmount: m.discountAmtStr,
      discountPercent: m.discountPctStr,
      profitCentreId: m.profitCentreId,
      profitCentreSource: m.profitCentreId ? ("rule" as const) : null,
      ...(m.costCentreAllocations.length > 0
        ? { costCentreAllocations: m.costCentreAllocations }
        : {}),
    }));
    const voucherLines: VoucherLineInput[] = [
      {
        accountId: input.customerAccountId,
        debit: amtStr,
        credit: "0.00",
        isParty: true,
        profitCentreId:
          lineMeta.length === 1 ? (lineMeta[0]?.profitCentreId ?? null) : null,
      },
      ...revenueLines,
    ];

    if (totalCgst.gt(0) || totalSgst.gt(0) || totalIgst.gt(0)) {
      const loadTaxAccounts = async () =>
        tx
          .select({ id: account.id, name: account.name })
          .from(account)
          .where(
            and(
              eq(account.companyId, scope.companyId),
              eq(account.isArchived, false),
            ),
          );
      let accList = await loadTaxAccounts();
      const findTaxAccId = (name: string) =>
        accList.find((a) => a.name.trim().toLowerCase() === name.toLowerCase())
          ?.id;

      if (
        (totalCgst.gt(0) && !findTaxAccId("Output CGST")) ||
        (totalSgst.gt(0) && !findTaxAccId("Output SGST")) ||
        (totalIgst.gt(0) && !findTaxAccId("Output IGST"))
      ) {
        await ensureCompanyMasters({
          tx,
          companyId: scope.companyId,
          userId: scope.userId,
        });
        accList = await loadTaxAccounts();
      }

      if (totalCgst.gt(0)) {
        const cgstAccId = findTaxAccId("Output CGST");
        if (!cgstAccId) throw new Error("Output CGST ledger not found.");
        voucherLines.push({
          accountId: cgstAccId,
          debit: "0.00",
          credit: formatMoney(totalCgst),
          ledgerName: "Output CGST",
        });
      }
      if (totalSgst.gt(0)) {
        const sgstAccId = findTaxAccId("Output SGST");
        if (!sgstAccId) throw new Error("Output SGST ledger not found.");
        voucherLines.push({
          accountId: sgstAccId,
          debit: "0.00",
          credit: formatMoney(totalSgst),
          ledgerName: "Output SGST",
        });
      }
      if (totalIgst.gt(0)) {
        const igstAccId = findTaxAccId("Output IGST");
        if (!igstAccId) throw new Error("Output IGST ledger not found.");
        voucherLines.push({
          accountId: igstAccId,
          debit: "0.00",
          credit: formatMoney(totalIgst),
          ledgerName: "Output IGST",
        });
      }
    }

    const v = await createAndPostVoucher(tx, {
      companyId: scope.companyId,
      userId: scope.userId,
      voucherType: "sales",
      date: input.invoiceDate,
      isInvoice: true,
      placeOfSupply: firstOrder?.placeOfSupply ?? null,
      narration: `Sales invoice from SO`,
      lines: voucherLines,
      stockLines: stockLinesPayload,
    });

    if (pickupCaps.hasPickupHydrationCols) {
      let dnHeaderId: string | null = null;
      const firstAbsorbedDnlId = absorbedDeliveryNoteIds.values().next().value;
      if (firstAbsorbedDnlId) {
        const dnHeaderRows = await tx.execute<{ delivery_note_id: string }>(sql`
          SELECT delivery_note_id::text FROM delivery_note_line
          WHERE id = ${firstAbsorbedDnlId}::uuid AND company_id = ${scope.companyId}::uuid
          LIMIT 1
        `);
        dnHeaderId = dnHeaderRows[0]?.delivery_note_id ?? null;
      }
      const distinctLineIos = Array.from(
        new Set(
          lineMeta
            .map((m) => m.internalOrderId)
            .filter((x): x is string => Boolean(x)),
        ),
      );
      const headerIoId =
        distinctLineIos.length === 1
          ? distinctLineIos[0]!
          : distinctLineIos.length === 0
            ? (firstOrder?.internalOrderId ?? null)
            : null;
      await tx.execute(sql`
        UPDATE voucher
        SET sales_order_id = ${firstOrder?.id ?? null}::uuid,
            delivery_note_id = ${dnHeaderId}::uuid,
            salesperson = ${firstOrder?.salesperson ?? null},
            internal_order_id = ${headerIoId}::uuid
        WHERE id = ${v.id}::uuid AND company_id = ${scope.companyId}::uuid
      `);
    }

    if (
      totalCgst.gt(0) ||
      totalSgst.gt(0) ||
      totalIgst.gt(0) ||
      Boolean(companyRows[0]?.gstin)
    ) {
      await recordGstDocument(
        tx,
        {
          companyId: scope.companyId,
          userId: scope.userId,
          period: {
            key: "custom",
            from: input.invoiceDate as IsoDate,
            to: input.invoiceDate as IsoDate,
          },
        },
        {
          voucherId: v.id,
          documentType: "sales",
          date: input.invoiceDate,
          partyAccountId: input.customerAccountId,
          isTaxInclusive: false,
          isInterState,
          placeOfSupplyStateCode: partyState,
          items: gstItems,
          tax: {
            lines: taxResultLines,
            taxableValue: formatMoney(totalTaxable) as Money,
            cgst: formatMoney(totalCgst) as Money,
            sgst: formatMoney(totalSgst) as Money,
            igst: formatMoney(totalIgst) as Money,
            cess: "0.00" as Money,
            roundOff: "0.00" as Money,
            grandTotal: amtStr as Money,
            hasUnverifiedRates: false,
            unresolved: [],
            isInterState,
          },
        },
      );
    }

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

    const creditDays = input.creditDays ?? firstOrder?.creditDays ?? 30;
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
      const releasedRes = Decimal.min(m.curReserved, m.stockOutQty);
      const nextReserved = Decimal.max(0, m.curReserved.minus(releasedRes));
      await tx
        .update(salesOrderLine)
        .set({
          invoicedQty: sql`${salesOrderLine.invoicedQty} + ${formatQty(m.qty)}::numeric`,
          ...(releasedRes.gt(0)
            ? { reservedQty: formatQty(nextReserved) }
            : {}),
        })
        .where(eq(salesOrderLine.id, m.solId));

      if (releasedRes.gt(0)) {
        await tx
          .update(stockReservation)
          .set({
            reservedQty: formatQty(nextReserved),
            releasedQty: sql`${stockReservation.releasedQty} + ${formatQty(releasedRes)}::numeric`,
            status: nextReserved.lte(0) ? "fulfilled" : "active",
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(stockReservation.salesOrderLineId, m.solId),
              eq(stockReservation.status, "active"),
            ),
          );
      }

      if (
        m.stockOutQty.gt(0) &&
        (m.itemType?.trim().toLowerCase() ?? "stock") === "stock"
      ) {
        const outLine = stockLinesPayload.find(
          (sl) => sl.sourceOrderLineId === m.solId,
        );
        const outFactor =
          outLine?.conversionFactor && D(outLine.conversionFactor).gt(0)
            ? D(outLine.conversionFactor)
            : D(1);
        const outBaseQty = m.stockOutQty
          .times(outFactor)
          .toDecimalPlaces(6, Decimal.ROUND_HALF_UP);
        const outBaseRate = D(m.rate)
          .div(outFactor)
          .toDecimalPlaces(6, Decimal.ROUND_HALF_UP);
        await recordStockMovementInTx(
          tx,
          {
            companyId: scope.companyId,
            userId: scope.userId,
            period: {
              key: "custom",
              from: input.invoiceDate as IsoDate,
              to: input.invoiceDate as IsoDate,
            },
          },
          {
            companyId: scope.companyId,
            stockItemId: m.stockItemId,
            godownId: m.godownId,
            voucherId: v.id,
            voucherLineId: custLine?.id ?? null,
            direction: "out",
            quantity: formatQty(outBaseQty),
            enteredQty: formatQty(m.stockOutQty),
            enteredUnitId: outLine?.enteredUnitId ?? null,
            enteredUnitSymbol:
              outLine?.enteredUnitSymbol ?? outLine?.unitSymbol ?? null,
            conversionFactor: formatRate6(outFactor),
            baseQty: formatRate6(outBaseQty),
            ratePerEnteredUnit: m.rate,
            rate: formatRate6(outBaseRate),
            amount: formatMoney(m.stockOutQty.times(m.rate)) as Money,
            date: input.invoiceDate as IsoDate,
            idempotencyKey: `so-inv:${v.id}:${m.solId}`,
          },
          {
            itemLabel: m.itemName,
            cogsAnalysis:
              m.profitCentreId || m.costCentreAllocations.length > 0
                ? {
                    profitCentreId: m.profitCentreId,
                    profitCentreSource: "rule",
                    internalOrderId: m.internalOrderId,
                    costCentreAllocations: m.costCentreAllocations.map((a) => ({
                      costCategoryId: a.costCategoryId ?? null,
                      costCentreId: a.costCentreId,
                      costCentreName: a.costCentreName || "Cost Centre",
                      sharePercent: a.percent ?? null,
                      amount: a.amount,
                      source: "rule" as const,
                    })),
                  }
                : undefined,
          },
        );
      }

      await tx.insert(documentLinks).values({
        companyId: scope.companyId,
        sourceType: "sales_order",
        sourceId: m.orderId,
        sourceLineId: m.solId,
        targetType: "sales_invoice",
        targetId: v.id,
        quantity: formatQty(m.qty),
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

    const rawLines = await tx
      .select()
      .from(salesOrderLine)
      .where(eq(salesOrderLine.orderId, orderId))
      .orderBy(asc(salesOrderLine.lineNo));

    const itemIds = Array.from(
      new Set(rawLines.map((l) => l.stockItemId).filter(Boolean)),
    );
    const itemUnitById = new Map<string, string>();
    if (itemIds.length > 0) {
      const unitRows = await tx.execute<{
        item_id: string;
        base_unit: string | null;
        unit_symbol: string | null;
      }>(sql`
        SELECT i.id::text AS item_id, i.base_unit, u.symbol AS unit_symbol
        FROM stock_item i
        LEFT JOIN unit u ON u.id = i.unit_id AND u.company_id = i.company_id
        WHERE i.company_id = ${scope.companyId}::uuid
          AND i.id IN (${sql.join(
            itemIds.map((id) => sql`${id}::uuid`),
            sql`, `,
          )})
      `);
      for (const ur of unitRows) {
        itemUnitById.set(ur.item_id, ur.unit_symbol ?? ur.base_unit ?? "Nos");
      }
    }
    const lines = rawLines.map((l) => ({
      ...l,
      baseUnit: itemUnitById.get(l.stockItemId) ?? l.unitName ?? "Nos",
    }));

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
      const orderedDec = new Decimal(a?.ordered_qty ?? "0");
      const deliveredDec = new Decimal(a?.delivered_qty ?? "0");
      const invoicedDec = new Decimal(a?.invoiced_qty ?? "0");
      const reservedDec = new Decimal(a?.reserved_qty ?? "0");
      return {
        orderId: o.id,
        orderNumber: o.orderNumber,
        orderDate: o.orderDate,
        status: o.status,
        totalAmount: o.totalAmount,
        orderedQty: orderedDec.toDecimalPlaces(4).toNumber(),
        deliveredQty: deliveredDec.toDecimalPlaces(4).toNumber(),
        invoicedQty: invoicedDec.toDecimalPlaces(4).toNumber(),
        openToDeliverQty: Decimal.max(0, orderedDec.minus(deliveredDec))
          .toDecimalPlaces(4)
          .toNumber(),
        openToInvoiceQty: Decimal.max(0, orderedDec.minus(invoicedDec))
          .toDecimalPlaces(4)
          .toNumber(),
        reservedQty: reservedDec.toDecimalPlaces(4).toNumber(),
      };
    });
  });
}
