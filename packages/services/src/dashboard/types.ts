export const CANVAS_COLUMNS = 12;

export type BuiltinCardKey =
  | "kpi_sales"
  | "kpi_purchases"
  | "kpi_receivables"
  | "kpi_net_profit"
  | "cash_flow_trend"
  | "receivables_payables_mix"
  | "gst_liability_6m"
  | "profit_and_health"
  | "top_customers"
  | "expense_breakdown"
  | "recent_vouchers"
  | "overdue_invoices"
  | "top_profit_centres"
  | "top_cost_centres"
  | "pending_approvals"
  | "inventory_alerts";

export type CanvasPresetKey = "owner" | "accountant" | "sales_ops" | "minimal";

export type CustomCardMetricKey =
  | "sales_total"
  | "purchase_total"
  | "receipt_total"
  | "payment_total"
  | "expense_total"
  | "gst_output";

export type CustomCardAggregation = "sum" | "count" | "avg";

export type CustomCardGroupBy =
  "month" | "party" | "voucher_type" | "account_group";

export type CustomCardChartType = "kpi" | "bar" | "line" | "table";

export type CustomCardComparisonMode = "none" | "prior_period";

export interface BuiltinCardDefinition {
  key: BuiltinCardKey;
  title: string;
  description: string;
  category:
    "KPIs" | "Cash & Taxes" | "Receivables & Sales" | "Operations & CPC";
  defaultColSpan: 3 | 4 | 6 | 12;
  defaultRowSpan: 1 | 2;
  minColSpan: 3 | 4 | 6;
  maxColSpan: 6 | 12;
}

export const BUILTIN_CARD_CATALOG: BuiltinCardDefinition[] = [
  {
    key: "kpi_sales",
    title: "Sales recorded",
    description: "Total posted sales revenue for the active period.",
    category: "KPIs",
    defaultColSpan: 3,
    defaultRowSpan: 1,
    minColSpan: 3,
    maxColSpan: 6,
  },
  {
    key: "kpi_purchases",
    title: "Purchases & bills",
    description: "Total posted purchase expenses for the active period.",
    category: "KPIs",
    defaultColSpan: 3,
    defaultRowSpan: 1,
    minColSpan: 3,
    maxColSpan: 6,
  },
  {
    key: "kpi_receivables",
    title: "Receivables & overdue",
    description: "Open customer balances vs overdue invoices.",
    category: "KPIs",
    defaultColSpan: 3,
    defaultRowSpan: 1,
    minColSpan: 3,
    maxColSpan: 6,
  },
  {
    key: "kpi_net_profit",
    title: "Net profit / loss",
    description: "Net operating surplus reconciled to P&L.",
    category: "KPIs",
    defaultColSpan: 3,
    defaultRowSpan: 1,
    minColSpan: 3,
    maxColSpan: 6,
  },
  {
    key: "cash_flow_trend",
    title: "Cash flow trend",
    description: "Inflows vs outflows across weekly and monthly buckets.",
    category: "Cash & Taxes",
    defaultColSpan: 6,
    defaultRowSpan: 2,
    minColSpan: 4,
    maxColSpan: 12,
  },
  {
    key: "receivables_payables_mix",
    title: "Receivables vs Payables",
    description: "Outstanding ageing mix across 0–90+ day buckets.",
    category: "Receivables & Sales",
    defaultColSpan: 6,
    defaultRowSpan: 2,
    minColSpan: 4,
    maxColSpan: 12,
  },
  {
    key: "gst_liability_6m",
    title: "6-Month GST liability",
    description: "Output GST, eligible ITC, and net tax payable.",
    category: "Cash & Taxes",
    defaultColSpan: 6,
    defaultRowSpan: 2,
    minColSpan: 4,
    maxColSpan: 12,
  },
  {
    key: "profit_and_health",
    title: "Profit flow & ratios",
    description: "Gross-to-net margin waterfall and health meters.",
    category: "Cash & Taxes",
    defaultColSpan: 6,
    defaultRowSpan: 2,
    minColSpan: 4,
    maxColSpan: 12,
  },
  {
    key: "top_customers",
    title: "Top customers",
    description: "Highest billed customers ranked by revenue.",
    category: "Receivables & Sales",
    defaultColSpan: 6,
    defaultRowSpan: 2,
    minColSpan: 4,
    maxColSpan: 12,
  },
  {
    key: "expense_breakdown",
    title: "Expense structure",
    description: "Operating costs split across ledger groups.",
    category: "Cash & Taxes",
    defaultColSpan: 6,
    defaultRowSpan: 2,
    minColSpan: 4,
    maxColSpan: 12,
  },
  {
    key: "recent_vouchers",
    title: "Recent vouchers",
    description: "Latest posted and draft vouchers across books.",
    category: "Operations & CPC",
    defaultColSpan: 6,
    defaultRowSpan: 2,
    minColSpan: 6,
    maxColSpan: 12,
  },
  {
    key: "overdue_invoices",
    title: "Overdue invoices",
    description: "Past-due customer invoices ready for follow-up.",
    category: "Receivables & Sales",
    defaultColSpan: 6,
    defaultRowSpan: 2,
    minColSpan: 6,
    maxColSpan: 12,
  },
  {
    key: "top_profit_centres",
    title: "Top profit centres",
    description: "Branch-wise net profitability and margin share.",
    category: "Operations & CPC",
    defaultColSpan: 6,
    defaultRowSpan: 1,
    minColSpan: 4,
    maxColSpan: 12,
  },
  {
    key: "top_cost_centres",
    title: "Top cost centres",
    description: "Departmental cost share across posted vouchers.",
    category: "Operations & CPC",
    defaultColSpan: 6,
    defaultRowSpan: 1,
    minColSpan: 4,
    maxColSpan: 12,
  },
  {
    key: "pending_approvals",
    title: "Pending PO approvals",
    description: "Purchase orders awaiting release strategy sign-off.",
    category: "Operations & CPC",
    defaultColSpan: 6,
    defaultRowSpan: 1,
    minColSpan: 3,
    maxColSpan: 12,
  },
  {
    key: "inventory_alerts",
    title: "Low stock items",
    description: "Active SKUs at or below configured reorder level.",
    category: "Operations & CPC",
    defaultColSpan: 6,
    defaultRowSpan: 1,
    minColSpan: 3,
    maxColSpan: 12,
  },
];

export interface CanvasCardPlacement {
  id: string;
  cardKey: string;
  kind: "builtin" | "custom";
  col: number;
  row: number;
  colSpan: number;
  rowSpan: number;
  hidden?: boolean;
}

export interface CustomCardSeriesRow {
  label: string;
  value: string;
  priorValue?: string | null;
}

export interface CustomCardRecord {
  id: string;
  title: string;
  metricKey: CustomCardMetricKey;
  aggregation: CustomCardAggregation;
  groupBy: CustomCardGroupBy;
  chartType: CustomCardChartType;
  comparisonMode: CustomCardComparisonMode;
  colSpan: number;
  rowSpan: number;
  totalValue: string;
  priorTotalValue: string | null;
  series: CustomCardSeriesRow[];
}

export interface PendingApprovalCardRow {
  poId: string;
  poNumber: string;
  supplierName: string;
  totalAmount: string;
  stepLabel: string;
}

export interface InventoryAlertCardRow {
  itemId: string;
  itemName: string;
  reorderLevel: string;
  currentQty: string;
}

export interface HomeCanvasState {
  presetKey: CanvasPresetKey;
  cards: CanvasCardPlacement[];
  customCards: CustomCardRecord[];
  pendingApprovals: PendingApprovalCardRow[];
  inventoryAlerts: InventoryAlertCardRow[];
}

export const ROLE_CANVAS_PRESET_LABELS: Record<CanvasPresetKey, string> = {
  owner: "Owner Executive",
  accountant: "Accountant & GST",
  sales_ops: "Sales & Operations",
  minimal: "Minimal Focus",
};

export function buildPresetLayout(
  preset: CanvasPresetKey,
): CanvasCardPlacement[] {
  const specs: Record<CanvasPresetKey, BuiltinCardKey[]> = {
    owner: [
      "kpi_sales",
      "kpi_purchases",
      "kpi_receivables",
      "kpi_net_profit",
      "cash_flow_trend",
      "receivables_payables_mix",
      "gst_liability_6m",
      "profit_and_health",
      "top_profit_centres",
      "top_cost_centres",
      "pending_approvals",
      "inventory_alerts",
      "recent_vouchers",
      "overdue_invoices",
    ],
    accountant: [
      "kpi_net_profit",
      "kpi_receivables",
      "kpi_purchases",
      "kpi_sales",
      "gst_liability_6m",
      "profit_and_health",
      "expense_breakdown",
      "top_cost_centres",
      "pending_approvals",
      "recent_vouchers",
    ],
    sales_ops: [
      "kpi_sales",
      "kpi_receivables",
      "top_customers",
      "overdue_invoices",
      "cash_flow_trend",
      "inventory_alerts",
      "pending_approvals",
    ],
    minimal: [
      "kpi_sales",
      "kpi_receivables",
      "kpi_net_profit",
      "kpi_purchases",
      "recent_vouchers",
    ],
  };

  const keys = specs[preset] ?? specs.owner;
  const byKey = new Map(BUILTIN_CARD_CATALOG.map((c) => [c.key, c]));
  let colCursor = 1;
  let rowCursor = 1;
  const result: CanvasCardPlacement[] = [];

  for (const key of keys) {
    const def = byKey.get(key);
    if (!def) continue;
    if (colCursor + def.defaultColSpan - 1 > CANVAS_COLUMNS) {
      colCursor = 1;
      rowCursor += 1;
    }
    result.push({
      id: `builtin-${key}`,
      cardKey: key,
      kind: "builtin",
      col: colCursor,
      row: rowCursor,
      colSpan: def.defaultColSpan,
      rowSpan: def.defaultRowSpan,
    });
    colCursor += def.defaultColSpan;
    if (colCursor > CANVAS_COLUMNS) {
      colCursor = 1;
      rowCursor += def.defaultRowSpan;
    }
  }

  return result;
}

export function clampCardPlacement(
  card: CanvasCardPlacement,
): CanvasCardPlacement {
  const colSpan = Math.min(
    CANVAS_COLUMNS,
    Math.max(3, Math.round(card.colSpan)),
  );
  const rowSpan = Math.min(2, Math.max(1, Math.round(card.rowSpan)));
  const maxCol = CANVAS_COLUMNS - colSpan + 1;
  const col = Math.min(maxCol, Math.max(1, Math.round(card.col)));
  const row = Math.max(1, Math.round(card.row));
  return {
    ...card,
    col,
    row,
    colSpan,
    rowSpan,
  };
}
