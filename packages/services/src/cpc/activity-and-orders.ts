import { sql } from "drizzle-orm";
import Decimal from "decimal.js";
import {
  D,
  ensureMoneyDecimalConfig,
  formatFixed,
} from "@coridawn/contracts/money";
import { createSql, withTenantTx } from "@coridawn/db";
import type { IsoDate, Money, ReportScope } from "@coridawn/contracts";
import { paiseToMoney, splitAmountPaise } from "./split-rounding";
import { assertCpcPermission } from "./masters";
import { getCpcSchemaCapsInTx } from "./schema-compat";
import { CAUSAL_EVENT_SEQ, recordCpcTimelineEventInTx } from "./timeline";
import { CpcValidationError } from "./types";

ensureMoneyDecimalConfig();

type Sql = ReturnType<typeof createSql>;
const pgClient = createSql();

function toInt(val: string | number | null | undefined): number {
  if (typeof val === "number") return Number.isFinite(val) ? val : 0;
  if (val === null || val === undefined || val === "") return 0;
  return parseInt(String(val), 10) || 0;
}

/**
 * Module 5.2: Activity Types & Rate Calculation (CMA / ABC Costing)
 */
export async function createActivityType(
  scope: ReportScope,
  input: {
    costCentreId: string;
    code: string;
    name: string;
    uom: string;
    plannedRate: Money;
  },
  customClient?: Sql,
): Promise<{ id: string }> {
  const client = customClient ?? pgClient;
  const plannedRatePaise = parseInt(
    D(input.plannedRate || "0")
      .times(100)
      .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
      .toString(),
    10,
  );
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    await assertCpcPermission(tx, scope, "cc.manage");
    const [row] = await tx.execute<{ id: string }>(sql`
      INSERT INTO cpc_activity_type (
        company_id, cost_centre_id, code, name, uom, planned_rate_paise
      ) VALUES (
        ${scope.companyId}::uuid, ${input.costCentreId}::uuid,
        ${input.code.trim().toUpperCase()}, ${input.name.trim()},
        ${input.uom.trim() || "Hours"}, ${plannedRatePaise}
      )
      RETURNING id::text
    `);
    return { id: row!.id };
  });
}

export async function recordActivityOutput(
  scope: ReportScope,
  input: {
    activityTypeId: string;
    periodMonth: string; // YYYY-MM
    plannedQty: string;
    actualQty: string;
  },
  customClient?: Sql,
): Promise<{ id: string }> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    await assertCpcPermission(tx, scope, "allocation.run");
    const [row] = await tx.execute<{ id: string }>(sql`
      INSERT INTO cpc_activity_output (
        company_id, activity_type_id, period_month, planned_qty, actual_qty
      ) VALUES (
        ${scope.companyId}::uuid, ${input.activityTypeId}::uuid,
        ${input.periodMonth}, ${formatFixed(D(input.plannedQty || "0"), 4)},
        ${formatFixed(D(input.actualQty || "0"), 4)}
      )
      ON CONFLICT (company_id, activity_type_id, period_month)
      DO UPDATE SET
        planned_qty = EXCLUDED.planned_qty,
        actual_qty = EXCLUDED.actual_qty
      RETURNING id::text
    `);
    return { id: row!.id };
  });
}

export interface ActivityRateVarianceRow {
  activityTypeId: string;
  code: string;
  name: string;
  uom: string;
  actualCost: Money;
  plannedQty: string;
  actualQty: string;
  plannedRate: Money;
  actualRate: Money;
  rateVariance: Money;
  capacityVariance: Money;
}

export async function calculateActivityRatesAndVariance(
  scope: ReportScope,
  input: { periodMonth: string; dryRun?: boolean },
  customClient?: Sql,
): Promise<ActivityRateVarianceRow[]> {
  const client = customClient ?? pgClient;
  const [yrStr, moStr] = input.periodMonth.split("-");
  const yr = parseInt(yrStr!, 10);
  const mo = parseInt(moStr!, 10);
  const startDate = `${yrStr}-${moStr}-01`;
  const lastDay = new Date(yr, mo, 0).getDate();
  const endDate = `${yrStr}-${moStr}-${String(lastDay).padStart(2, "0")}`;

  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const caps = await getCpcSchemaCapsInTx(tx);
    if (!caps.hasActivityTypeTable) {
      return [];
    }
    const rows = await tx.execute<{
      activity_type_id: string;
      cost_centre_id: string;
      code: string;
      name: string;
      uom: string;
      planned_rate_paise: number;
      planned_qty: string;
      actual_qty: string;
      actual_cost_paise: string;
    }>(sql`
      SELECT
        at.id::text AS activity_type_id,
        at.cost_centre_id::text,
        at.code,
        at.name,
        at.uom,
        at.planned_rate_paise::int,
        COALESCE(ao.planned_qty, 0)::text AS planned_qty,
        COALESCE(ao.actual_qty, 0)::text AS actual_qty,
        COALESCE((
          SELECT SUM(CASE WHEN vl.debit >= vl.credit THEN cca.amount_paise ELSE -cca.amount_paise END)
          FROM cost_centre_allocation cca
          JOIN voucher_line vl ON vl.id = cca.voucher_line_id AND vl.company_id = cca.company_id
          JOIN voucher v ON v.id = cca.voucher_id AND v.company_id = cca.company_id
          JOIN account a ON a.id = vl.account_id
          JOIN account_group g ON g.id = a.account_group_id
          WHERE cca.company_id = at.company_id
            AND cca.cost_centre_id = at.cost_centre_id
            AND cca.superseded_by IS NULL
            ${caps.allocPostingType ? sql`AND COALESCE(cca.posting_type, 'REAL') = 'REAL'` : sql``}
            AND g.nature = 'expense'
            AND v.status IN ('posted', 'reversed', 'amended')
            AND v.date >= ${startDate}::date
            AND v.date <= ${endDate}::date
        ), 0)::bigint::text AS actual_cost_paise
      FROM cpc_activity_type at
      LEFT JOIN cpc_activity_output ao
        ON ao.activity_type_id = at.id
       AND ao.company_id = at.company_id
       AND ao.period_month = ${input.periodMonth}
      WHERE at.company_id = ${scope.companyId}::uuid
        AND at.is_active = true
      ORDER BY at.code ASC
    `);

    const out: ActivityRateVarianceRow[] = [];
    for (const r of rows) {
      const actualCostPaise = toInt(r.actual_cost_paise);
      const actQty = D(r.actual_qty || "0");
      const planQty = D(r.planned_qty || "0");
      const plannedRatePaise = toInt(r.planned_rate_paise);
      const actualRatePaise = actQty.gt(0)
        ? parseInt(
            D(actualCostPaise)
              .div(actQty)
              .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
              .toString(),
            10,
          )
        : 0;

      const rateVarPaise = parseInt(
        D(actualRatePaise - plannedRatePaise)
          .times(actQty)
          .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
          .toString(),
        10,
      );
      const capVarPaise = parseInt(
        D(planQty.minus(actQty))
          .times(plannedRatePaise)
          .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
          .toString(),
        10,
      );

      if (!input.dryRun) {
        await tx.execute(sql`
          UPDATE cpc_activity_type
          SET actual_rate_paise = ${actualRatePaise}
          WHERE company_id = ${scope.companyId}::uuid
            AND id = ${r.activity_type_id}::uuid
        `);
      }

      out.push({
        activityTypeId: r.activity_type_id,
        code: r.code,
        name: r.name,
        uom: r.uom,
        actualCost: paiseToMoney(actualCostPaise),
        plannedQty: formatFixed(planQty, 2),
        actualQty: formatFixed(actQty, 2),
        plannedRate: paiseToMoney(plannedRatePaise),
        actualRate: paiseToMoney(actualRatePaise),
        rateVariance: paiseToMoney(rateVarPaise),
        capacityVariance: paiseToMoney(capVarPaise),
      });
    }
    return out;
  });
}

/**
 * Module 5.3: Internal Orders / Temporary Cost Collectors & Settlement Rules
 */
export interface InternalOrderSettlementRule {
  targetType: "cost_centre" | "profit_centre" | "asset_account";
  targetId: string;
  percent: string;
}

export async function createInternalOrder(
  scope: ReportScope,
  input: {
    code: string;
    name: string;
    orderType: "expo" | "overhaul" | "project" | "cwip" | "other";
    validFrom?: IsoDate | null;
    validTo?: IsoDate | null;
    budgetAmount?: Money;
    settlementRules: InternalOrderSettlementRule[];
  },
  customClient?: Sql,
): Promise<{ id: string }> {
  const client = customClient ?? pgClient;
  const budgetPaise = parseInt(
    D(input.budgetAmount || "0")
      .times(100)
      .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
      .toString(),
    10,
  );
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    await assertCpcPermission(tx, scope, "cc.manage");
    const [row] = await tx.execute<{ id: string }>(sql`
      INSERT INTO cpc_internal_order (
        company_id, code, name, order_type, valid_from, valid_to,
        status, budget_paise, settlement_rules_json, created_by
      ) VALUES (
        ${scope.companyId}::uuid, ${input.code.trim().toUpperCase()},
        ${input.name.trim()}, ${input.orderType},
        ${input.validFrom ?? null}::date, ${input.validTo ?? null}::date,
        'ACTIVE', ${budgetPaise},
        ${JSON.stringify(input.settlementRules)}::jsonb, ${scope.userId}
      )
      RETURNING id::text
    `);
    return { id: row!.id };
  });
}

export async function accumulateInternalOrderCost(
  scope: ReportScope,
  orderId: string,
  amount: Money,
  customClient?: Sql,
): Promise<{ accumulatedCost: Money }> {
  const client = customClient ?? pgClient;
  const addPaise = parseInt(
    D(amount || "0")
      .times(100)
      .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
      .toString(),
    10,
  );
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const [row] = await tx.execute<{ accumulated_cost_paise: string }>(sql`
      UPDATE cpc_internal_order
      SET accumulated_cost_paise = accumulated_cost_paise + ${addPaise}
      WHERE company_id = ${scope.companyId}::uuid
        AND id = ${orderId}::uuid
        AND status = 'ACTIVE'
      RETURNING accumulated_cost_paise::text
    `);
    if (!row) {
      throw new CpcValidationError(
        "Internal order not found or not ACTIVE.",
        "INVALID_INTERNAL_ORDER",
      );
    }
    return { accumulatedCost: paiseToMoney(toInt(row.accumulated_cost_paise)) };
  });
}

export async function settleInternalOrder(
  scope: ReportScope,
  input: { orderId: string; periodMonth: string },
  customClient?: Sql,
): Promise<{
  settlementId: string;
  totalSettled: Money;
  lines: Array<{ targetType: string; targetId: string; amount: Money }>;
}> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    await assertCpcPermission(tx, scope, "allocation.run");
    const [order] = await tx.execute<{
      id: string;
      name: string;
      status: string;
      accumulated_cost_paise: string;
      settlement_rules_json: InternalOrderSettlementRule[];
    }>(sql`
      SELECT id::text, name, status, accumulated_cost_paise::text, settlement_rules_json
      FROM cpc_internal_order
      WHERE company_id = ${scope.companyId}::uuid AND id = ${input.orderId}::uuid
      LIMIT 1
    `);
    if (!order) {
      throw new CpcValidationError("Internal order not found.", "NOT_FOUND");
    }
    const totalPaise = toInt(order.accumulated_cost_paise);
    if (totalPaise <= 0) {
      throw new CpcValidationError(
        "Internal order has zero accumulated cost to settle.",
        "ZERO_SETTLEMENT",
      );
    }
    const rules = Array.isArray(order.settlement_rules_json)
      ? order.settlement_rules_json
      : [];
    if (rules.length === 0) {
      throw new CpcValidationError(
        "Internal order has no settlement rules configured.",
        "NO_SETTLEMENT_RULES",
      );
    }

    const split = splitAmountPaise(
      totalPaise,
      rules.map((r, idx) => ({
        costCentreId: r.targetId,
        costCentreName: r.targetType,
        weight: r.percent,
        sortOrder: idx,
      })),
    );
    const lines = split.map((s, idx) => ({
      targetType: rules[idx]!.targetType,
      targetId: s.costCentreId,
      amountPaise: s.amountPaise,
      amount: s.amount,
    }));

    const [settlement] = await tx.execute<{ id: string }>(sql`
      INSERT INTO cpc_internal_order_settlement (
        company_id, order_id, period_month, total_settled_paise,
        status, settlement_lines_json, created_by
      ) VALUES (
        ${scope.companyId}::uuid, ${order.id}::uuid, ${input.periodMonth},
        ${totalPaise}, 'posted', ${JSON.stringify(lines)}::jsonb, ${scope.userId}
      )
      RETURNING id::text
    `);

    await tx.execute(sql`
      UPDATE cpc_internal_order
      SET status = 'SETTLED',
          accumulated_cost_paise = 0
      WHERE company_id = ${scope.companyId}::uuid AND id = ${order.id}::uuid
    `);

    await recordCpcTimelineEventInTx(tx, scope, {
      correlationId: `internal-order:${order.id}`,
      eventType: "INTERNAL_ORDER_SETTLED",
      causalSeq: CAUSAL_EVENT_SEQ.INTERNAL_ORDER_SETTLED,
      category: "allocation",
      summary: `Settled Internal Order "${order.name}" (₹${paiseToMoney(totalPaise)} for ${input.periodMonth})`,
      pnlImpactStatus: "INCLUDED_ALLOCATION",
      entityRefs: { orderName: order.name, periodMonth: input.periodMonth },
      actorType: "user",
    });

    return {
      settlementId: settlement!.id,
      totalSettled: paiseToMoney(totalPaise),
      lines: lines.map((l) => ({
        targetType: l.targetType,
        targetId: l.targetId,
        amount: l.amount,
      })),
    };
  });
}

export async function reverseInternalOrderSettlement(
  scope: ReportScope,
  settlementId: string,
  customClient?: Sql,
): Promise<{ ok: true }> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    await assertCpcPermission(tx, scope, "allocation.run");
    const [row] = await tx.execute<{
      id: string;
      order_id: string;
      total_settled_paise: string;
      status: string;
    }>(sql`
      SELECT id::text, order_id::text, total_settled_paise::text, status
      FROM cpc_internal_order_settlement
      WHERE company_id = ${scope.companyId}::uuid AND id = ${settlementId}::uuid
      LIMIT 1
    `);
    if (!row || row.status !== "posted") {
      throw new CpcValidationError(
        "Settlement not found or already reversed.",
        "INVALID_SETTLEMENT",
      );
    }

    const restorePaise = toInt(row.total_settled_paise);
    await tx.execute(sql`
      UPDATE cpc_internal_order_settlement
      SET status = 'reversed', reversed_at = now()
      WHERE company_id = ${scope.companyId}::uuid AND id = ${settlementId}::uuid
    `);
    await tx.execute(sql`
      UPDATE cpc_internal_order
      SET status = 'ACTIVE',
          accumulated_cost_paise = accumulated_cost_paise + ${restorePaise}
      WHERE company_id = ${scope.companyId}::uuid AND id = ${row.order_id}::uuid
    `);
    await recordCpcTimelineEventInTx(tx, scope, {
      correlationId: `internal-order:${row.order_id}`,
      eventType: "INTERNAL_ORDER_SETTLEMENT_REVERSED",
      causalSeq: CAUSAL_EVENT_SEQ.INTERNAL_ORDER_SETTLEMENT_REVERSED,
      category: "allocation",
      summary: `Reversed Internal Order settlement (₹${paiseToMoney(restorePaise)})`,
      pnlImpactStatus: "INCLUDED_ALLOCATION",
      actorType: "user",
    });
    return { ok: true as const };
  });
}
