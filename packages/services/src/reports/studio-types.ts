export type ReportingDatasetKey =
  | "vouchers"
  | "ledger_entries"
  | "invoices"
  | "bills"
  | "parties"
  | "items_stock"
  | "cost_centres"
  | "budgets";

export type VisualMeasureFn = "sum" | "count" | "avg" | "min" | "max";

export interface ReportingFieldCatalogItem {
  key: string;
  label: string;
  type: "text" | "date" | "numeric" | "boolean";
  canGroupBy: boolean;
  canMeasure: boolean;
}

export interface ReportingDatasetDefinition {
  key: ReportingDatasetKey;
  viewName: string;
  label: string;
  description: string;
  dateField: string | null;
  defaultDimension: string;
  defaultMeasureField: string;
  defaultMeasureFn: VisualMeasureFn;
  fields: ReportingFieldCatalogItem[];
}

export const REPORTING_DATASETS: ReportingDatasetDefinition[] = [
  {
    key: "vouchers",
    viewName: "reporting.rpt_vouchers",
    label: "Vouchers & Entries",
    description:
      "Sales, purchase, receipt, payment and journal voucher headers.",
    dateField: "voucher_date",
    defaultDimension: "voucher_type",
    defaultMeasureField: "total_amount",
    defaultMeasureFn: "sum",
    fields: [
      {
        key: "voucher_type",
        label: "Voucher Type",
        type: "text",
        canGroupBy: true,
        canMeasure: false,
      },
      {
        key: "status",
        label: "Status",
        type: "text",
        canGroupBy: true,
        canMeasure: false,
      },
      {
        key: "party_name",
        label: "Party Name",
        type: "text",
        canGroupBy: true,
        canMeasure: false,
      },
      {
        key: "place_of_supply",
        label: "Place of Supply",
        type: "text",
        canGroupBy: true,
        canMeasure: false,
      },
      {
        key: "voucher_date",
        label: "Voucher Date",
        type: "date",
        canGroupBy: true,
        canMeasure: false,
      },
      {
        key: "total_amount",
        label: "Total Amount (INR)",
        type: "numeric",
        canGroupBy: false,
        canMeasure: true,
      },
      {
        key: "id",
        label: "Voucher Count",
        type: "text",
        canGroupBy: false,
        canMeasure: true,
      },
    ],
  },
  {
    key: "ledger_entries",
    viewName: "reporting.rpt_ledger_entries",
    label: "Posted Ledger Lines",
    description:
      "Account-level debits and credits reconciled to posted vouchers.",
    dateField: "voucher_date",
    defaultDimension: "group_name",
    defaultMeasureField: "debit",
    defaultMeasureFn: "sum",
    fields: [
      {
        key: "group_name",
        label: "Account Group",
        type: "text",
        canGroupBy: true,
        canMeasure: false,
      },
      {
        key: "account_name",
        label: "Ledger Account",
        type: "text",
        canGroupBy: true,
        canMeasure: false,
      },
      {
        key: "nature",
        label: "Account Nature",
        type: "text",
        canGroupBy: true,
        canMeasure: false,
      },
      {
        key: "voucher_type",
        label: "Voucher Type",
        type: "text",
        canGroupBy: true,
        canMeasure: false,
      },
      {
        key: "voucher_date",
        label: "Posting Date",
        type: "date",
        canGroupBy: true,
        canMeasure: false,
      },
      {
        key: "debit",
        label: "Debit (INR)",
        type: "numeric",
        canGroupBy: false,
        canMeasure: true,
      },
      {
        key: "credit",
        label: "Credit (INR)",
        type: "numeric",
        canGroupBy: false,
        canMeasure: true,
      },
    ],
  },
  {
    key: "invoices",
    viewName: "reporting.rpt_invoices",
    label: "Sales Invoices",
    description: "Posted sales invoices by customer and place of supply.",
    dateField: "invoice_date",
    defaultDimension: "party_name",
    defaultMeasureField: "total_amount",
    defaultMeasureFn: "sum",
    fields: [
      {
        key: "party_name",
        label: "Customer",
        type: "text",
        canGroupBy: true,
        canMeasure: false,
      },
      {
        key: "place_of_supply",
        label: "Place of Supply",
        type: "text",
        canGroupBy: true,
        canMeasure: false,
      },
      {
        key: "invoice_date",
        label: "Invoice Date",
        type: "date",
        canGroupBy: true,
        canMeasure: false,
      },
      {
        key: "total_amount",
        label: "Invoice Value (INR)",
        type: "numeric",
        canGroupBy: false,
        canMeasure: true,
      },
      {
        key: "id",
        label: "Invoice Count",
        type: "text",
        canGroupBy: false,
        canMeasure: true,
      },
    ],
  },
  {
    key: "bills",
    viewName: "reporting.rpt_bills",
    label: "Purchase Bills",
    description: "Posted supplier purchase bills with PO/GRN references.",
    dateField: "bill_date",
    defaultDimension: "party_name",
    defaultMeasureField: "total_amount",
    defaultMeasureFn: "sum",
    fields: [
      {
        key: "party_name",
        label: "Supplier",
        type: "text",
        canGroupBy: true,
        canMeasure: false,
      },
      {
        key: "bill_date",
        label: "Bill Date",
        type: "date",
        canGroupBy: true,
        canMeasure: false,
      },
      {
        key: "total_amount",
        label: "Bill Total (INR)",
        type: "numeric",
        canGroupBy: false,
        canMeasure: true,
      },
      {
        key: "id",
        label: "Bill Count",
        type: "text",
        canGroupBy: false,
        canMeasure: true,
      },
    ],
  },
  {
    key: "parties",
    viewName: "reporting.rpt_parties",
    label: "Customers & Suppliers",
    description: "Party directory with state codes, GSTINs, and credit limits.",
    dateField: null,
    defaultDimension: "party_type",
    defaultMeasureField: "opening_balance",
    defaultMeasureFn: "sum",
    fields: [
      {
        key: "party_type",
        label: "Party Type",
        type: "text",
        canGroupBy: true,
        canMeasure: false,
      },
      {
        key: "state_code",
        label: "State Code",
        type: "text",
        canGroupBy: true,
        canMeasure: false,
      },
      {
        key: "opening_balance",
        label: "Opening Balance (INR)",
        type: "numeric",
        canGroupBy: false,
        canMeasure: true,
      },
      {
        key: "credit_limit",
        label: "Credit Limit (INR)",
        type: "numeric",
        canGroupBy: false,
        canMeasure: true,
      },
      {
        key: "id",
        label: "Party Count",
        type: "text",
        canGroupBy: false,
        canMeasure: true,
      },
    ],
  },
  {
    key: "items_stock",
    viewName: "reporting.rpt_items_stock",
    label: "Items & Stock",
    description:
      "Stock items, HSN/SAC taxability, standard cost and opening valuation.",
    dateField: null,
    defaultDimension: "gst_rate",
    defaultMeasureField: "opening_value",
    defaultMeasureFn: "sum",
    fields: [
      {
        key: "item_type",
        label: "Item Type",
        type: "text",
        canGroupBy: true,
        canMeasure: false,
      },
      {
        key: "taxability",
        label: "Taxability",
        type: "text",
        canGroupBy: true,
        canMeasure: false,
      },
      {
        key: "gst_rate",
        label: "GST Rate (%)",
        type: "numeric",
        canGroupBy: true,
        canMeasure: false,
      },
      {
        key: "opening_value",
        label: "Opening Value (INR)",
        type: "numeric",
        canGroupBy: false,
        canMeasure: true,
      },
      {
        key: "opening_quantity",
        label: "Opening Qty",
        type: "numeric",
        canGroupBy: false,
        canMeasure: true,
      },
      {
        key: "id",
        label: "SKU Count",
        type: "text",
        canGroupBy: false,
        canMeasure: true,
      },
    ],
  },
  {
    key: "cost_centres",
    viewName: "reporting.rpt_cost_centres",
    label: "Cost Centres",
    description:
      "Cost centre hierarchy, department type, and budget control modes.",
    dateField: null,
    defaultDimension: "type",
    defaultMeasureField: "id",
    defaultMeasureFn: "count",
    fields: [
      {
        key: "type",
        label: "Centre Type",
        type: "text",
        canGroupBy: true,
        canMeasure: false,
      },
      {
        key: "status",
        label: "Status",
        type: "text",
        canGroupBy: true,
        canMeasure: false,
      },
      {
        key: "budget_control_mode",
        label: "Budget Control",
        type: "text",
        canGroupBy: true,
        canMeasure: false,
      },
      {
        key: "id",
        label: "Centre Count",
        type: "text",
        canGroupBy: false,
        canMeasure: true,
      },
    ],
  },
  {
    key: "budgets",
    viewName: "reporting.rpt_budgets",
    label: "Annual Budgets",
    description:
      "Cost & profit centre annual budget lines across fiscal years.",
    dateField: null,
    defaultDimension: "budget_name",
    defaultMeasureField: "annual_budget_amount",
    defaultMeasureFn: "sum",
    fields: [
      {
        key: "fiscal_year_name",
        label: "Fiscal Year",
        type: "text",
        canGroupBy: true,
        canMeasure: false,
      },
      {
        key: "budget_name",
        label: "Budget Name",
        type: "text",
        canGroupBy: true,
        canMeasure: false,
      },
      {
        key: "dimension",
        label: "Dimension",
        type: "text",
        canGroupBy: true,
        canMeasure: false,
      },
      {
        key: "status",
        label: "Approval Status",
        type: "text",
        canGroupBy: true,
        canMeasure: false,
      },
      {
        key: "annual_budget_amount",
        label: "Annual Budget (INR)",
        type: "numeric",
        canGroupBy: false,
        canMeasure: true,
      },
    ],
  },
];

export interface VisualReportSpec {
  datasetKey: ReportingDatasetKey;
  dimension: string;
  measureField: string;
  measureFn: VisualMeasureFn;
  chartType: "bar" | "line" | "table";
  fromDate?: string | null;
  toDate?: string | null;
  limit?: number;
}

export interface StudioQueryResult {
  columns: string[];
  rows: Array<Record<string, unknown>>;
  rowCount: number;
  durationMs: number;
  estimatedCost?: number;
}

export interface SavedReportRow {
  id: string;
  name: string;
  description: string | null;
  mode: "visual" | "sql";
  datasetKey: ReportingDatasetKey | null;
  specJson: VisualReportSpec | Record<string, unknown>;
  sqlQuery: string | null;
  isShared: boolean;
  updatedAt: string;
}

export const SQL_STARTER_EXAMPLES: Array<{
  id: string;
  title: string;
  sql: string;
}> = [
  {
    id: "sales-by-party",
    title: "Top customers by posted sales",
    sql: `SELECT party_name, COUNT(*) AS invoice_count, SUM(total_amount) AS sales_total
FROM reporting.rpt_invoices
GROUP BY party_name
ORDER BY sales_total DESC
LIMIT 20`,
  },
  {
    id: "ledger-nature-summary",
    title: "Ledger debits & credits by nature",
    sql: `SELECT nature, group_name, SUM(debit) AS total_debit, SUM(credit) AS total_credit
FROM reporting.rpt_ledger_entries
GROUP BY nature, group_name
ORDER BY nature ASC, total_debit DESC`,
  },
  {
    id: "budget-allocation",
    title: "Approved annual budgets overview",
    sql: `SELECT fiscal_year_name, dimension, budget_name, status, SUM(annual_budget_amount) AS total_budget
FROM reporting.rpt_budgets
GROUP BY fiscal_year_name, dimension, budget_name, status
ORDER BY total_budget DESC`,
  },
];
