import { REPORTING_DATASETS, type ReportingDatasetKey } from "./studio-types";

export interface SqlKeywordEntry {
  keyword: string;
  description: string;
}

export interface SqlFunctionEntry {
  name: string;
  signature: string;
  description: string;
  example: string;
}

export interface ReportingColumnSchema {
  key: string;
  label: string;
  type: "text" | "date" | "numeric" | "boolean";
  displayHint: "currency" | "date" | "percent" | "integer" | "text" | "boolean";
  description: string;
  nullable: boolean;
  enumValues?: string[];
}

export interface ReportingViewSchema {
  key: ReportingDatasetKey;
  viewName: string;
  shortName: string;
  label: string;
  description: string;
  dateField: string | null;
  joinKeys: string[];
  columns: ReportingColumnSchema[];
}

export interface SqlSnippetEntry {
  id: string;
  label: string;
  description: string;
  sql: string;
}

export interface ReportingSchemaPayload {
  views: ReportingViewSchema[];
  functions: SqlFunctionEntry[];
  keywords: SqlKeywordEntry[];
  snippets: SqlSnippetEntry[];
  limits: {
    maxQueryLength: number;
    maxRows: number;
    timeoutMs: number;
    previewMaxRows: number;
    previewTimeoutMs: number;
  };
}

export const SQL_KEYWORDS_CATALOG: SqlKeywordEntry[] = [
  { keyword: "SELECT", description: "Choose columns or expressions to return" },
  { keyword: "FROM", description: "Specify the reporting view to query" },
  { keyword: "WHERE", description: "Filter rows matching a condition" },
  {
    keyword: "GROUP BY",
    description: "Aggregate rows by shared column values",
  },
  { keyword: "HAVING", description: "Filter grouped aggregate rows" },
  {
    keyword: "ORDER BY",
    description: "Sort output rows by one or more columns",
  },
  { keyword: "ASC", description: "Sort a given column in ascending order" },
  { keyword: "DESC", description: "Sort a given column in descending order" },
  { keyword: "LIMIT", description: "Cap the maximum number of returned rows" },
  {
    keyword: "OFFSET",
    description: "Skip leading rows before returning results",
  },
  { keyword: "WITH", description: "Define a reusable CTE subquery" },
  { keyword: "AS", description: "Assign a column or table alias" },
  { keyword: "JOIN", description: "Combine rows across two reporting views" },
  {
    keyword: "LEFT JOIN",
    description: "Keep all left rows and matching right rows",
  },
  {
    keyword: "INNER JOIN",
    description: "Return only rows matching both views",
  },
  { keyword: "ON", description: "Specify join key condition between views" },
  { keyword: "AND", description: "Combine conditions that must both be true" },
  { keyword: "OR", description: "Combine conditions where either may be true" },
  { keyword: "NOT", description: "Negate a boolean condition" },
  { keyword: "IN", description: "Match column against a list of values" },
  { keyword: "BETWEEN", description: "Match values within an inclusive range" },
  { keyword: "LIKE", description: "Case-sensitive pattern match using %" },
  { keyword: "ILIKE", description: "Case-insensitive pattern match using %" },
  { keyword: "IS NULL", description: "Match missing or empty values" },
  { keyword: "IS NOT NULL", description: "Match non-empty populated values" },
  { keyword: "DISTINCT", description: "Return unique combinations only" },
  { keyword: "CASE", description: "Conditional IF/THEN expression" },
  { keyword: "WHEN", description: "Branch condition inside CASE" },
  { keyword: "THEN", description: "Result value when CASE condition matches" },
  { keyword: "ELSE", description: "Fallback value inside CASE" },
  { keyword: "END", description: "Close a CASE expression" },
  {
    keyword: "NULLS FIRST",
    description: "Place NULL values first when sorting",
  },
  { keyword: "NULLS LAST", description: "Place NULL values last when sorting" },
  { keyword: "OVER", description: "Define a window frame for analytics" },
  {
    keyword: "PARTITION BY",
    description: "Split rows into groups for window functions",
  },
];

export const SQL_FUNCTIONS_CATALOG: SqlFunctionEntry[] = [
  {
    name: "SUM",
    signature: "SUM(numeric_expr)",
    description: "Total sum across grouped rows",
    example: "SUM(total_amount)",
  },
  {
    name: "COUNT",
    signature: "COUNT(* | expr)",
    description: "Count matching rows or non-null values",
    example: "COUNT(*)",
  },
  {
    name: "AVG",
    signature: "AVG(numeric_expr)",
    description: "Arithmetic average across grouped rows",
    example: "AVG(total_amount)",
  },
  {
    name: "MIN",
    signature: "MIN(expr)",
    description: "Smallest value in group",
    example: "MIN(invoice_date)",
  },
  {
    name: "MAX",
    signature: "MAX(expr)",
    description: "Largest value in group",
    example: "MAX(total_amount)",
  },
  {
    name: "COALESCE",
    signature: "COALESCE(expr, fallback)",
    description: "Return first non-null value",
    example: "COALESCE(party_name, 'Direct')",
  },
  {
    name: "NULLIF",
    signature: "NULLIF(a, b)",
    description: "Return NULL if a equals b (avoids zero division)",
    example: "SUM(debit) / NULLIF(SUM(credit), 0)",
  },
  {
    name: "ROUND",
    signature: "ROUND(numeric_expr, digits)",
    description: "Round numeric amount to decimal places",
    example: "ROUND(SUM(total_amount), 2)",
  },
  {
    name: "ABS",
    signature: "ABS(numeric_expr)",
    description: "Absolute positive numeric value",
    example: "ABS(debit - credit)",
  },
  {
    name: "DATE_TRUNC",
    signature: "DATE_TRUNC('month' | 'week' | 'year', date_col)",
    description: "Bucket timestamps/dates by calendar period",
    example: "DATE_TRUNC('month', invoice_date)",
  },
  {
    name: "EXTRACT",
    signature: "EXTRACT(YEAR | MONTH FROM date_col)",
    description: "Pull year, quarter, or month part from a date",
    example: "EXTRACT(MONTH FROM voucher_date)",
  },
  {
    name: "TO_CHAR",
    signature: "TO_CHAR(date_col, 'YYYY-MM')",
    description: "Format dates cleanly for display",
    example: "TO_CHAR(invoice_date, 'YYYY-MM')",
  },
  {
    name: "LOWER",
    signature: "LOWER(text_expr)",
    description: "Convert text to lowercase",
    example: "LOWER(status)",
  },
  {
    name: "UPPER",
    signature: "UPPER(text_expr)",
    description: "Convert text to uppercase",
    example: "UPPER(voucher_type)",
  },
  {
    name: "TRIM",
    signature: "TRIM(text_expr)",
    description: "Strip leading and trailing whitespace",
    example: "TRIM(party_name)",
  },
  {
    name: "STRING_AGG",
    signature: "STRING_AGG(text_expr, ', ')",
    description: "Concatenate grouped text labels",
    example: "STRING_AGG(DISTINCT voucher_type, ', ')",
  },
  {
    name: "ROW_NUMBER",
    signature: "ROW_NUMBER() OVER (ORDER BY expr DESC)",
    description: "Sequential rank without ties",
    example: "ROW_NUMBER() OVER (ORDER BY total_amount DESC)",
  },
  {
    name: "RANK",
    signature: "RANK() OVER (ORDER BY expr DESC)",
    description: "Rank rows with standard competition gaps",
    example: "RANK() OVER (ORDER BY SUM(total_amount) DESC)",
  },
];

export const SQL_SNIPPETS_CATALOG: SqlSnippetEntry[] = [
  {
    id: "top-n-customers",
    label: "Top N by revenue",
    description: "Top customers ranked by invoiced sales",
    sql: `SELECT party_name, COUNT(*) AS invoice_count, SUM(total_amount) AS sales_total
FROM reporting.rpt_invoices
GROUP BY party_name
ORDER BY sales_total DESC
LIMIT 10`,
  },
  {
    id: "monthly-trend",
    label: "Monthly trend",
    description: "Monthly sales and voucher volume over time",
    sql: `SELECT DATE_TRUNC('month', invoice_date)::date AS month, COUNT(*) AS invoices, SUM(total_amount) AS revenue
FROM reporting.rpt_invoices
GROUP BY 1
ORDER BY 1 ASC`,
  },
  {
    id: "aging-buckets",
    label: "Aging / voucher buckets",
    description: "Group posted invoices by age bucket from due date",
    sql: `SELECT
  CASE
    WHEN CURRENT_DATE - invoice_date <= 30 THEN '0-30 days'
    WHEN CURRENT_DATE - invoice_date <= 60 THEN '31-60 days'
    ELSE '60+ days'
  END AS age_bucket,
  COUNT(*) AS count,
  SUM(total_amount) AS amount
FROM reporting.rpt_invoices
GROUP BY 1
ORDER BY 3 DESC`,
  },
  {
    id: "sales-by-cost-centre",
    label: "Sales & spend by cost centre",
    description: "Cost and profit centres ranked by budget & spend",
    sql: `SELECT category_name, centre_name, centre_code, status
FROM reporting.rpt_cost_centres
ORDER BY category_name ASC, centre_name ASC`,
  },
];

const STATIC_COLUMN_ENUMS: Record<string, string[]> = {
  voucher_type: [
    "sales",
    "purchase",
    "receipt",
    "payment",
    "journal",
    "contra",
    "credit_note",
    "debit_note",
  ],
  status: ["posted", "draft", "reversed", "amended", "approved", "active"],
  nature: ["asset", "liability", "income", "expense", "equity"],
  party_type: ["customer", "supplier", "both"],
  dimension: ["cost_centre", "profit_centre"],
};

const DISPLAY_HINTS: Record<string, ReportingColumnSchema["displayHint"]> = {
  total_amount: "currency",
  debit: "currency",
  credit: "currency",
  annual_budget_amount: "currency",
  opening_balance: "currency",
  closing_value: "currency",
  credit_limit: "currency",
  voucher_date: "date",
  invoice_date: "date",
  bill_date: "date",
  quantity_on_hand: "integer",
  reorder_level: "integer",
  id: "integer",
};

const JOIN_KEYS_BY_VIEW: Record<ReportingDatasetKey, string[]> = {
  vouchers: ["id", "party_name", "voucher_date"],
  ledger_entries: ["voucher_id", "account_name", "voucher_date"],
  invoices: ["id", "party_name", "invoice_date"],
  bills: ["id", "party_name", "bill_date"],
  parties: ["party_name", "gstin", "state_code"],
  items_stock: ["sku", "item_name", "godown_name"],
  cost_centres: ["centre_code", "centre_name"],
  budgets: ["fiscal_year_name", "budget_name"],
};

export const REPORTING_SCHEMA_VIEWS: ReportingViewSchema[] =
  REPORTING_DATASETS.map((ds) => ({
    key: ds.key,
    viewName: ds.viewName,
    shortName: ds.viewName.replace(/^reporting\./, ""),
    label: ds.label,
    description: ds.description,
    dateField: ds.dateField,
    joinKeys: JOIN_KEYS_BY_VIEW[ds.key] ?? [],
    columns: ds.fields.map((f) => ({
      key: f.key,
      label: f.label,
      type: f.type,
      displayHint:
        DISPLAY_HINTS[f.key] ??
        (f.type === "numeric"
          ? "currency"
          : f.type === "date"
            ? "date"
            : f.type === "boolean"
              ? "boolean"
              : "text"),
      description: `${f.label} (${f.type})`,
      nullable: f.key === "place_of_supply" || f.key === "party_name",
      enumValues: STATIC_COLUMN_ENUMS[f.key],
    })),
  }));
