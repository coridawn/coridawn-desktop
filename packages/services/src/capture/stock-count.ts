import Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import type { IsoDate, Money, Quantity, ReportScope } from "@indisoftpro/contracts";
import { createSql, recordAuditLogInTx, withTenantTx } from "@indisoftpro/db";
import { currentIstIsoDate } from "@indisoftpro/kernel";
import { postStockCount } from "../stock/postings";
import { levelAtInTx } from "../stock/valuation";

const defaultSql = createSql();

export interface StockCountLineView {
  id: string;
  stockItemId: string;
  itemName: string;
  batchNumber: string | null;
  expectedQty: Quantity;
  countedQty: Quantity;
  unitRate: string;
  varianceQty: Quantity;
  varianceValue: Money;
}

export interface StockCountSessionView {
  id: string;
  godownId: string | null;
  status: "draft" | "posted" | "discarded";
  postedVoucherId: string | null;
  notes: string | null;
  lines: StockCountLineView[];
  totalVarianceValue: Money;
}

export async function createStockCountSession(
  scope: ReportScope,
  input?: { godownId?: string | null; notes?: string | null },
  sqlClient?: ReturnType<typeof createSql>,
): Promise<StockCountSessionView> {
  const client = sqlClient ?? defaultSql;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const rows = await tx.execute<{ id: string }>(sql`
      INSERT INTO public.capture_stock_count_sessions (
        company_id, godown_id, status, notes, created_by
      ) VALUES (
        ${scope.companyId}::uuid,
        ${input?.godownId ?? null}::uuid,
        'draft',
        ${input?.notes ?? null},
        ${scope.userId}
      )
      RETURNING id::text
    `);
    const id = rows[0]!.id;
    await recordAuditLogInTx(tx, {
      companyId: scope.companyId,
      userId: scope.userId,
      action: "capture.stock_count_created",
      entityType: "capture_stock_count_session",
      entityId: id,
      changes: { godownId: input?.godownId ?? null },
    });
    return {
      id,
      godownId: input?.godownId ?? null,
      status: "draft",
      postedVoucherId: null,
      notes: input?.notes ?? null,
      lines: [],
      totalVarianceValue: "0.00" as Money,
    };
  });
}

export async function recordStockCountScan(
  scope: ReportScope,
  sessionId: string,
  input: {
    stockItemId: string;
    batchNumber?: string | null;
    deltaQty?: string;
    absoluteCountedQty?: string;
    asOfDate?: IsoDate;
  },
  sqlClient?: ReturnType<typeof createSql>,
): Promise<StockCountSessionView> {
  const client = sqlClient ?? defaultSql;
  const asOf = input.asOfDate ?? currentIstIsoDate();

  await withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const sessRows = await tx.execute<{
      id: string;
      godown_id: string | null;
      status: string;
    }>(sql`
      SELECT id::text, godown_id::text, status
      FROM public.capture_stock_count_sessions
      WHERE id = ${sessionId}::uuid AND company_id = ${scope.companyId}::uuid
      LIMIT 1
    `);
    const sess = sessRows[0];
    if (!sess) throw new Error("Stock count session not found.");
    if (sess.status !== "draft") {
      throw new Error("Cannot scan into a finalized stock count session.");
    }

    const level = await levelAtInTx(
      tx,
      scope.companyId,
      input.stockItemId,
      sess.godown_id,
      asOf,
    );
    const expected = level.quantity;
    const itemRows = await tx.execute<{ standard_cost: string | null }>(sql`
      SELECT standard_cost::text
      FROM public.stock_item
      WHERE id = ${input.stockItemId}::uuid AND company_id = ${scope.companyId}::uuid
      LIMIT 1
    `);
    const rate = level.quantity.gt(0)
      ? level.value.div(level.quantity)
      : new Decimal(itemRows[0]?.standard_cost ?? "0");

    const batchKey = input.batchNumber?.trim() || null;
    const existingLine = await tx.execute<{
      id: string;
      counted_qty: string;
    }>(sql`
      SELECT id::text, counted_qty::text
      FROM public.capture_stock_count_lines
      WHERE session_id = ${sessionId}::uuid
        AND company_id = ${scope.companyId}::uuid
        AND stock_item_id = ${input.stockItemId}::uuid
        AND batch_number IS NOT DISTINCT FROM ${batchKey}
      LIMIT 1
    `);

    const prevCounted = existingLine[0]
      ? new Decimal(existingLine[0].counted_qty)
      : new Decimal(0);
    const nextCounted =
      input.absoluteCountedQty !== undefined
        ? new Decimal(input.absoluteCountedQty)
        : prevCounted.plus(new Decimal(input.deltaQty ?? "1"));
    if (nextCounted.lt(0)) {
      throw new Error("Counted quantity cannot be negative.");
    }

    const varianceQty = nextCounted.minus(expected);
    const varianceValue = varianceQty
      .times(rate)
      .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

    if (existingLine[0]) {
      await tx.execute(sql`
        UPDATE public.capture_stock_count_lines
        SET expected_qty = ${expected.toFixed(4)}::numeric,
            counted_qty = ${nextCounted.toFixed(4)}::numeric,
            unit_rate = ${rate.toFixed(4)}::numeric,
            variance_qty = ${varianceQty.toFixed(4)}::numeric,
            variance_value = ${varianceValue.toFixed(2)}::numeric,
            updated_at = NOW()
        WHERE id = ${existingLine[0].id}::uuid
          AND company_id = ${scope.companyId}::uuid
      `);
    } else {
      await tx.execute(sql`
        INSERT INTO public.capture_stock_count_lines (
          session_id, company_id, stock_item_id, batch_number,
          expected_qty, counted_qty, unit_rate, variance_qty, variance_value
        ) VALUES (
          ${sessionId}::uuid,
          ${scope.companyId}::uuid,
          ${input.stockItemId}::uuid,
          ${batchKey},
          ${expected.toFixed(4)}::numeric,
          ${nextCounted.toFixed(4)}::numeric,
          ${rate.toFixed(4)}::numeric,
          ${varianceQty.toFixed(4)}::numeric,
          ${varianceValue.toFixed(2)}::numeric
        )
      `);
    }
  });

  return getStockCountSession(scope, sessionId, client);
}

export async function getStockCountSession(
  scope: ReportScope,
  sessionId: string,
  sqlClient?: ReturnType<typeof createSql>,
): Promise<StockCountSessionView> {
  const client = sqlClient ?? defaultSql;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const sessRows = await tx.execute<{
      id: string;
      godown_id: string | null;
      status: StockCountSessionView["status"];
      posted_voucher_id: string | null;
      notes: string | null;
    }>(sql`
      SELECT id::text, godown_id::text, status, posted_voucher_id::text, notes
      FROM public.capture_stock_count_sessions
      WHERE id = ${sessionId}::uuid AND company_id = ${scope.companyId}::uuid
      LIMIT 1
    `);
    const sess = sessRows[0];
    if (!sess) throw new Error("Stock count session not found.");

    const lines = await tx.execute<{
      id: string;
      stock_item_id: string;
      item_name: string;
      batch_number: string | null;
      expected_qty: string;
      counted_qty: string;
      unit_rate: string;
      variance_qty: string;
      variance_value: string;
    }>(sql`
      SELECT l.id::text,
             l.stock_item_id::text,
             si.name AS item_name,
             l.batch_number,
             l.expected_qty::text,
             l.counted_qty::text,
             l.unit_rate::text,
             l.variance_qty::text,
             l.variance_value::text
      FROM public.capture_stock_count_lines l
      JOIN public.stock_item si ON si.id = l.stock_item_id
      WHERE l.session_id = ${sessionId}::uuid
        AND l.company_id = ${scope.companyId}::uuid
      ORDER BY l.created_at ASC
    `);

    const totalVar = lines.reduce(
      (acc, l) => acc.plus(new Decimal(l.variance_value)),
      new Decimal(0),
    );

    return {
      id: sess.id,
      godownId: sess.godown_id,
      status: sess.status,
      postedVoucherId: sess.posted_voucher_id,
      notes: sess.notes,
      lines: lines.map((l) => ({
        id: l.id,
        stockItemId: l.stock_item_id,
        itemName: l.item_name,
        batchNumber: l.batch_number,
        expectedQty: l.expected_qty as Quantity,
        countedQty: l.counted_qty as Quantity,
        unitRate: l.unit_rate,
        varianceQty: l.variance_qty as Quantity,
        varianceValue: l.variance_value as Money,
      })),
      totalVarianceValue: totalVar.toFixed(2) as Money,
    };
  });
}

/**
 * R15: Variance posts ONLY after explicit owner confirmation, running through
 * `postStockCount` -> kernel `stock_journal`.
 */
export async function confirmStockCountSession(
  scope: ReportScope,
  sessionId: string,
  options?: { date?: IsoDate; sqlClient?: ReturnType<typeof createSql> },
): Promise<{
  session: StockCountSessionView;
  postedCount: number;
}> {
  const client = options?.sqlClient ?? defaultSql;
  const date = options?.date ?? currentIstIsoDate();
  const session = await getStockCountSession(scope, sessionId, client);
  if (session.status !== "draft") {
    throw new Error("Stock count session is already finalized.");
  }

  let postedCount = 0;
  for (const line of session.lines) {
    if (new Decimal(line.varianceQty).isZero()) continue;
    await postStockCount(scope, {
      stockItemId: line.stockItemId,
      godownId: session.godownId,
      countedQuantity: line.countedQty,
      date,
      itemLabel: line.itemName,
      referenceNote: `Scan stock count ${session.id}`,
    });
    postedCount += 1;
  }

  await withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    await tx.execute(sql`
      UPDATE public.capture_stock_count_sessions
      SET status = 'posted', updated_at = NOW()
      WHERE id = ${sessionId}::uuid AND company_id = ${scope.companyId}::uuid
    `);
    await recordAuditLogInTx(tx, {
      companyId: scope.companyId,
      userId: scope.userId,
      action: "capture.stock_count_confirmed",
      entityType: "capture_stock_count_session",
      entityId: sessionId,
      changes: {
        postedLines: postedCount,
        totalVarianceValue: session.totalVarianceValue,
      },
    });
  });

  const updated = await getStockCountSession(scope, sessionId, client);
  return { session: updated, postedCount };
}
