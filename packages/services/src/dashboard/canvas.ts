import Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import { createSql, withTenantTx } from "@coridawn/db";
import type { ReportScope } from "@coridawn/contracts";
import { recordStudioAudit } from "../reports/studio";
import { activePostedVoucherSql } from "../reports/active-voucher-filter";
import {
  buildPresetLayout,
  clampCardPlacement,
  type CanvasCardPlacement,
  type CanvasPresetKey,
  type CustomCardAggregation,
  type CustomCardChartType,
  type CustomCardComparisonMode,
  type CustomCardGroupBy,
  type CustomCardMetricKey,
  type CustomCardRecord,
  type CustomCardSeriesRow,
  type HomeCanvasState,
  type InventoryAlertCardRow,
  type PendingApprovalCardRow,
} from "./types";

export * from "./types";

const pgClient = createSql();

function defaultPresetForRole(role: string): CanvasPresetKey {
  if (role === "accountant" || role === "ca_auditor") return "accountant";
  if (role === "staff") return "sales_ops";
  if (role === "viewer") return "minimal";
  return "owner";
}

function shiftPeriodOneWindowBack(
  from: string,
  to: string,
): {
  from: string;
  to: string;
} {
  const startMs = Date.parse(`${from}T00:00:00.000Z`);
  const endMs = Date.parse(`${to}T00:00:00.000Z`);
  const spanDays = Math.max(1, Math.round((endMs - startMs) / 86_400_000) + 1);
  const prevEnd = new Date(startMs - 86_400_000);
  const prevStart = new Date(prevEnd.getTime() - (spanDays - 1) * 86_400_000);
  return {
    from: prevStart.toISOString().slice(0, 10),
    to: prevEnd.toISOString().slice(0, 10),
  };
}

async function evaluateCustomCard(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  tx: any,
  companyId: string,
  spec: {
    metricKey: CustomCardMetricKey;
    aggregation: CustomCardAggregation;
    groupBy: CustomCardGroupBy;
    comparisonMode: CustomCardComparisonMode;
    from: string;
    to: string;
  },
): Promise<{
  totalValue: string;
  priorTotalValue: string | null;
  series: CustomCardSeriesRow[];
}> {
  const voucherTypeFilter =
    spec.metricKey === "sales_total"
      ? sql`AND v.voucher_type = 'sales'`
      : spec.metricKey === "purchase_total"
        ? sql`AND v.voucher_type = 'purchase'`
        : spec.metricKey === "receipt_total"
          ? sql`AND v.voucher_type = 'receipt'`
          : spec.metricKey === "payment_total"
            ? sql`AND v.voucher_type = 'payment'`
            : spec.metricKey === "expense_total"
              ? sql`AND ag.nature = 'expense'`
              : spec.metricKey === "gst_output"
                ? sql`AND (ag.reserved_key = 'duties_taxes' OR vl.tax_amount IS NOT NULL)`
                : sql``;

  const metricExpr =
    spec.metricKey === "expense_total"
      ? sql`GREATEST(vl.debit - vl.credit, 0)`
      : spec.metricKey === "gst_output"
        ? sql`COALESCE(vl.tax_amount, GREATEST(vl.credit - vl.debit, 0))`
        : sql`v.total_amount`;

  const usesLines =
    spec.metricKey === "expense_total" ||
    spec.metricKey === "gst_output" ||
    spec.groupBy === "account_group";

  const labelExpr =
    spec.groupBy === "party"
      ? sql`COALESCE(NULLIF(v.party_name, ''), 'Walk-in / General')`
      : spec.groupBy === "voucher_type"
        ? sql`INITCAP(REPLACE(v.voucher_type, '_', ' '))`
        : spec.groupBy === "account_group"
          ? sql`COALESCE(ag.name, 'Uncategorised')`
          : sql`TO_CHAR(v.date, 'Mon YY')`;

  const orderByMonth = spec.groupBy === "month";

  const runWindow = async (fromDate: string, toDate: string) => {
    const rawRows = (await tx.execute(sql`
      SELECT
        ${labelExpr} AS grp_label,
        ${orderByMonth ? sql`MIN(DATE_TRUNC('month', v.date))` : sql`SUM(${metricExpr})`} AS sort_key,
        SUM(${metricExpr})::numeric AS sum_val,
        COUNT(DISTINCT v.id)::int AS cnt_val,
        AVG(${metricExpr})::numeric AS avg_val
      FROM voucher v
      ${
        usesLines
          ? sql`JOIN voucher_line vl ON vl.voucher_id = v.id
                JOIN account a ON a.id = vl.account_id
                JOIN account_group ag ON ag.id = a.account_group_id`
          : sql``
      }
      WHERE v.company_id = ${companyId}::uuid
        AND ${activePostedVoucherSql("v")}
        AND v.date >= ${fromDate}::date
        AND v.date <= ${toDate}::date
        ${voucherTypeFilter}
      GROUP BY 1
      ORDER BY ${orderByMonth ? sql`sort_key ASC` : sql`sum_val DESC`}
      LIMIT 12
    `)) as Array<{
      grp_label: string;
      sum_val: string | null;
      cnt_val: number;
      avg_val: string | null;
    }>;

    const pickVal = (r: (typeof rawRows)[number]) => {
      if (spec.aggregation === "count") return String(Number(r.cnt_val ?? 0));
      if (spec.aggregation === "avg")
        return new Decimal(r.avg_val ?? 0).toFixed(2);
      return new Decimal(r.sum_val ?? 0).toFixed(2);
    };

    const series = rawRows.map((r) => ({
      label: r.grp_label,
      value: pickVal(r),
    }));

    const total =
      spec.aggregation === "count"
        ? String(rawRows.reduce((s, r) => s + Number(r.cnt_val ?? 0), 0))
        : spec.aggregation === "avg"
          ? rawRows.length > 0
            ? rawRows
                .reduce(
                  (s, r) => s.plus(new Decimal(r.avg_val ?? 0)),
                  new Decimal(0),
                )
                .div(rawRows.length)
                .toFixed(2)
            : "0.00"
          : rawRows
              .reduce(
                (s, r) => s.plus(new Decimal(r.sum_val ?? 0)),
                new Decimal(0),
              )
              .toFixed(2);

    return { series, total };
  };

  const current = await runWindow(spec.from, spec.to);
  if (spec.comparisonMode !== "prior_period") {
    return {
      totalValue: current.total,
      priorTotalValue: null,
      series: current.series,
    };
  }

  const prevWin = shiftPeriodOneWindowBack(spec.from, spec.to);
  const prior = await runWindow(prevWin.from, prevWin.to);
  const priorMap = new Map(prior.series.map((s) => [s.label, s.value]));

  return {
    totalValue: current.total,
    priorTotalValue: prior.total,
    series: current.series.map((row) => ({
      ...row,
      priorValue: priorMap.get(row.label) ?? "0.00",
    })),
  };
}

export async function getHomeCanvasState(
  scope: ReportScope,
  role = "owner",
): Promise<HomeCanvasState> {
  const period = scope.period;

  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const [layoutRows, customRows, pendingPoRows, stockRows] =
      await Promise.all([
        tx.execute<{
          preset_key: CanvasPresetKey;
          cards_json: CanvasCardPlacement[];
        }>(sql`
          SELECT preset_key, cards_json
          FROM dashboard_layout
          WHERE company_id = ${scope.companyId}::uuid
            AND user_id = ${scope.userId}
          LIMIT 1
        `),
        tx.execute<{
          id: string;
          title: string;
          metric_key: CustomCardMetricKey;
          aggregation: CustomCardAggregation;
          group_by: CustomCardGroupBy;
          chart_type: CustomCardChartType;
          comparison_mode: CustomCardComparisonMode;
          col_span: number;
          row_span: number;
        }>(sql`
          SELECT
            id::text AS id,
            title,
            metric_key,
            aggregation,
            group_by,
            chart_type,
            comparison_mode,
            col_span,
            row_span
          FROM dashboard_custom_card
          WHERE company_id = ${scope.companyId}::uuid
          ORDER BY created_at ASC
          LIMIT 24
        `),
        tx.execute<{
          po_id: string;
          po_number: string;
          supplier_name: string;
          total_amount: string;
          step_label: string;
        }>(sql`
          SELECT
            po.id::text AS po_id,
            po.po_number,
            po.supplier_name,
            po.total_amount::text AS total_amount,
            COALESCE(poa.step_label, 'Release sign-off') AS step_label
          FROM purchase_order po
          LEFT JOIN purchase_order_approval poa
            ON poa.purchase_order_id = po.id
            AND poa.step_order = po.current_approval_step
          WHERE po.company_id = ${scope.companyId}::uuid
            AND po.status = 'pending_approval'
          ORDER BY po.created_at DESC
          LIMIT 5
        `),
        tx.execute<{
          item_id: string;
          item_name: string;
          reorder_level: string;
          current_qty: string;
        }>(sql`
          SELECT
            si.id::text AS item_id,
            si.name AS item_name,
            si.reorder_level::text AS reorder_level,
            COALESCE(si.opening_quantity, 0)::text AS current_qty
          FROM stock_item si
          WHERE si.company_id = ${scope.companyId}::uuid
            AND si.is_active = true
            AND si.reorder_level IS NOT NULL
            AND si.opening_quantity <= si.reorder_level
          ORDER BY si.opening_quantity ASC
          LIMIT 5
        `),
      ]);

    const presetKey = layoutRows[0]?.preset_key ?? defaultPresetForRole(role);
    const savedCards = Array.isArray(layoutRows[0]?.cards_json)
      ? layoutRows[0]!.cards_json.map(clampCardPlacement)
      : buildPresetLayout(presetKey);

    const customCards: CustomCardRecord[] = [];
    for (const c of customRows) {
      const evaluated = await evaluateCustomCard(tx, scope.companyId, {
        metricKey: c.metric_key,
        aggregation: c.aggregation,
        groupBy: c.group_by,
        comparisonMode: c.comparison_mode,
        from: period.from,
        to: period.to,
      });
      customCards.push({
        id: c.id,
        title: c.title,
        metricKey: c.metric_key,
        aggregation: c.aggregation,
        groupBy: c.group_by,
        chartType: c.chart_type,
        comparisonMode: c.comparison_mode,
        colSpan: c.col_span,
        rowSpan: c.row_span,
        totalValue: evaluated.totalValue,
        priorTotalValue: evaluated.priorTotalValue,
        series: evaluated.series,
      });
    }

    // Ensure saved custom cards not yet placed in user layout appear on the canvas
    const existingIds = new Set(savedCards.map((x) => x.cardKey));
    const cards = [...savedCards];
    for (const cc of customCards) {
      if (!existingIds.has(cc.id)) {
        const nextRow = cards.reduce(
          (max, item) => Math.max(max, item.row + item.rowSpan),
          1,
        );
        cards.push(
          clampCardPlacement({
            id: `custom-${cc.id}`,
            cardKey: cc.id,
            kind: "custom",
            col: 1,
            row: nextRow,
            colSpan: cc.colSpan,
            rowSpan: cc.rowSpan,
          }),
        );
      }
    }

    const pendingApprovals: PendingApprovalCardRow[] = pendingPoRows.map(
      (p) => ({
        poId: p.po_id,
        poNumber: p.po_number,
        supplierName: p.supplier_name,
        totalAmount: p.total_amount,
        stepLabel: p.step_label,
      }),
    );

    const inventoryAlerts: InventoryAlertCardRow[] = stockRows.map((s) => ({
      itemId: s.item_id,
      itemName: s.item_name,
      reorderLevel: s.reorder_level,
      currentQty: s.current_qty,
    }));

    return {
      presetKey,
      cards,
      customCards,
      pendingApprovals,
      inventoryAlerts,
    };
  });
}

export async function saveHomeCanvasLayout(
  scope: Pick<ReportScope, "companyId" | "userId">,
  input: {
    presetKey: CanvasPresetKey;
    cards: CanvasCardPlacement[];
  },
): Promise<{ savedCount: number }> {
  const normalized = input.cards.map(clampCardPlacement);
  await withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    await tx.execute(sql`
      INSERT INTO dashboard_layout (
        company_id, user_id, preset_key, cards_json, updated_at
      )
      VALUES (
        ${scope.companyId}::uuid,
        ${scope.userId},
        ${input.presetKey},
        ${JSON.stringify(normalized)}::jsonb,
        NOW()
      )
      ON CONFLICT (company_id, user_id)
      DO UPDATE SET
        preset_key = EXCLUDED.preset_key,
        cards_json = EXCLUDED.cards_json,
        updated_at = NOW()
    `);
  });

  return { savedCount: normalized.length };
}

export async function createCustomDashboardCard(
  scope: ReportScope,
  input: {
    title: string;
    metricKey: CustomCardMetricKey;
    aggregation: CustomCardAggregation;
    groupBy: CustomCardGroupBy;
    chartType: CustomCardChartType;
    comparisonMode: CustomCardComparisonMode;
    colSpan?: number;
    rowSpan?: number;
  },
): Promise<{ cardId: string }> {
  const title = input.title.trim();
  if (!title) throw new Error("Card title is required.");
  const colSpan = [3, 4, 6, 12].includes(input.colSpan ?? 6)
    ? (input.colSpan ?? 6)
    : 6;
  const rowSpan = input.rowSpan === 2 ? 2 : 1;

  const start = Date.now();
  const createdId = await withTenantTx(
    pgClient,
    scope.companyId,
    scope.userId,
    async (tx) => {
      const [row] = await tx.execute<{ id: string }>(sql`
        INSERT INTO dashboard_custom_card (
          company_id, created_by_user_id, title, metric_key, aggregation,
          group_by, chart_type, comparison_mode, col_span, row_span
        )
        VALUES (
          ${scope.companyId}::uuid,
          ${scope.userId},
          ${title},
          ${input.metricKey},
          ${input.aggregation},
          ${input.groupBy},
          ${input.chartType},
          ${input.comparisonMode},
          ${colSpan},
          ${rowSpan}
        )
        RETURNING id::text AS id
      `);
      return row!.id;
    },
  );

  await recordStudioAudit(scope, {
    mode: "custom_card",
    queryText: `${input.metricKey}:${input.aggregation}:${input.groupBy}`,
    rowCount: 1,
    durationMs: Date.now() - start,
    status: "ok",
  });

  return { cardId: createdId };
}

export async function deleteCustomDashboardCard(
  scope: Pick<ReportScope, "companyId" | "userId">,
  cardId: string,
): Promise<void> {
  await withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    await tx.execute(sql`
      DELETE FROM dashboard_custom_card
      WHERE company_id = ${scope.companyId}::uuid
        AND id = ${cardId}::uuid
    `);
  });
}
