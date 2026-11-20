import type { Fact, InsightBlock, Source, ToolName } from "./types";

/**
 * The sentence every tool answers with when no model is involved. A skeleton
 * here only carries `{fN}`-style slots; the figures always come from the tool.
 */
export const TOOL_TEMPLATES: Record<ToolName, string> = {
  get_summary:
    "Sales of {f_sales}, expenses of {f_expenses} and a profit of {f_profit}. Customers owe you {f_receivable}; you owe {f_payable}.",
  get_receivables:
    "{f_top_party} owes you the most: {f_top_amount}. Everything outstanding comes to {f_total}.",
  get_payables:
    "You owe {f_top_party} the most: {f_top_amount}. Everything payable comes to {f_total}.",
  get_sales: "Sales in this period total {f_sales} across {f_count} entries.",
  get_expenses:
    "Spending in this period totals {f_expenses}; the largest head is {f_top_head} at {f_top_amount}.",
  get_profit_and_loss:
    "Income of {f_income} against spending of {f_expenses} leaves a profit of {f_profit}.",
  get_balance_sheet:
    "On this date the company owns {f_assets} and owes {f_liabilities}. The books are {f_balanced}.",
  get_ledger:
    "{f_party} has {f_entries} entries and closes at {f_closing} {f_side}.",
  get_stock_levels:
    "You are holding stock worth {f_value} across {f_items} items.",
  get_low_stock:
    "{f_count} items are at or below their reorder level: {f_names}.",
  find_party:
    "{f_name} has {f_outstanding} outstanding, of which {f_overdue} is overdue.",
  find_item:
    "{f_name} has {f_quantity} in stock at an average rate of {f_rate}, worth {f_value}.",
  list_overdue:
    "{f_count} bills past their due date come to {f_total}; the oldest is {f_oldest} days late.",
  compare_periods:
    "{f_metric} went from {f_previous} to {f_current}, a change of {f_change}.",
  portfolio_summary:
    "Across {f_companies} companies you made sales of {f_sales} and a profit of {f_profit}. Customers owe {f_receivable}; you owe {f_payable}.",
  draft_entry:
    "I prepared a draft {f_kind} for {f_party} of {f_amount}. Nothing is posted until you review it.",
  list_parties:
    "You have {f_count} matching parties with total outstanding of {f_total}. The largest is {f_top_party} at {f_top_amount}.",
  get_party_statement:
    "{f_party} has {f_entries} entries and closes at {f_closing} {f_side}.",
  list_items:
    "Found {f_count} items in your register. Total stock value across active items is {f_value}.",
  get_stock_position:
    "You are holding stock worth {f_value} across {f_items} items.",
  search_entries:
    "Found {f_count} entries totaling {f_total} in the selected window.",
  get_entry:
    "Entry {f_number} ({f_type}) for {f_party} on {f_date} totals {f_amount} ({f_status}).",
  get_report:
    "The {f_report} report for this period shows {f_primary_label} of {f_primary} and {f_secondary_label} of {f_secondary}.",
  get_dashboard_kpis:
    "Sales of {f_sales}, expenses of {f_expenses} and a profit of {f_profit}. Customers owe you {f_receivable}; you owe {f_payable}.",
  top_n:
    "Your top {f_dimension} is {f_top_name} at {f_top_value}. Total across the top {f_count} is {f_total}.",
  find_anomalies:
    "Scanned your books and found {f_count} anomalies: {f_summary}.",
  create_draft_entry:
    "I prepared a draft {f_kind} for {f_party} of {f_amount}. Nothing is posted until you review it.",
  prepare_reminder_draft:
    "I saved a payment reminder draft for {f_party} covering {f_amount} via {f_channel}. Nothing is sent until you approve it.",
  explain_figure:
    "{f_figure} of {f_total} is made up of {f_count} posted entries; the largest is {f_top_number} at {f_top_amount}.",
  run_query: "Query on {f_view} returned {f_count} records totaling {f_total}.",
  get_gst_summary:
    "Net GST payable for this period is {f_net_payable} (Output: {f_outward_tax}, ITC: {f_itc}). Net CGST: {f_cgst}, SGST: {f_sgst}, IGST: {f_igst}. Statutory filing deadlines: GSTR-1 by {f_gstr1_deadline}, GSTR-3B by {f_gstr3b_deadline}.",
  query_metrics:
    "{f_metric_label} totals {f_total} across {f_count} records. Top contribution: {f_top_label} at {f_top_amount}.",
  find_entities: "Found {f_count} matching {f_kind} records: {f_names}.",
  get_record: "Record {f_identifier} ({f_kind}) details: {f_summary}.",
  list_records: "Found {f_count} {f_kind} records totaling {f_total}.",
  draft_voucher:
    "Prepared a draft {f_kind} voucher for {f_party} of {f_amount}. Please review and confirm before posting.",
  draft_item:
    "Prepared a draft item master for {f_name} (HSN: {f_hsn}, Rate: {f_rate}%). Review to create.",
  draft_party:
    "Prepared a draft party master for {f_name} ({f_side}). Review to create.",
  get_business_snapshot:
    "Business snapshot — Sales: {f_sales}, Expenses: {f_expenses}, Net Profit: {f_profit}. Receivables: {f_receivable}, Payables: {f_payable}.",
  generate_financial_report:
    "Generated the {f_report} report from your company books.",
  search_accounting_records:
    "Found {f_matches} matching records for {f_query}.",
  navigate_to_page: "Open {f_route} ({f_path}) using the card below.",
  list_procurement:
    "Found {f_po_count} pending purchase order(s) and {f_grn_count} unbilled GRN(s).",
  draft_purchase_order:
    "Prepared draft Purchase Order {f_po_number} for {f_supplier} totaling {f_amount}. Review and submit before sending to the supplier.",
  cpc_summary:
    "Cost & Profit summary across {f_count} centres: total net P&L impact is {f_total}. Top performer: {f_top_name} ({f_top_value}).",
  cpc_pnl_comparison:
    "Compared {f_count} profit centres; highest net profit is {f_top_name} at {f_top_value}.",
  cpc_budget_variance:
    "Budget variance across {f_count} lines: Annual budget {f_budget}, Actual + Committed {f_actual}, remaining variance {f_variance}.",
  cpc_needs_allocation:
    "Found {f_count} P&L entries totaling {f_total} waiting for Cost or Profit Centre assignment.",
  cpc_suggest_reclass:
    "Prepared draft allocation suggestions for {f_count} unallocated entries based on ledger and recent history. Review Needs Allocation to apply.",
};

/** Facts are strings the books produced; `kind` is only for presentation. */
export function fact(
  key: string,
  label: string,
  value: string,
  kind: Fact["kind"] = "text",
): Fact {
  return { key, label, value, kind };
}

export function tableBlock(
  caption: string,
  columns: string[],
  rows: Fact[][],
  options?: { hrefs?: (string | undefined)[]; reportHref?: string },
): InsightBlock {
  return {
    kind: "table",
    caption,
    columns,
    rows: rows.map((cells, idx) => ({
      cells,
      ...(options?.hrefs?.[idx] ? { href: options.hrefs[idx] } : {}),
    })),
    ...(options?.reportHref ? { reportHref: options.reportHref } : {}),
  };
}

export function chartBlock(
  chartType: "bar" | "line" | "donut",
  caption: string,
  unit: "money" | "quantity" | "count",
  points: { label: string; value: string; secondaryValue?: string }[],
): InsightBlock {
  return {
    kind: "chart",
    chartType,
    caption,
    unit,
    points,
  };
}

export function figuresBlock(caption: string, facts: Fact[]): InsightBlock {
  return { kind: "figures", caption, facts };
}

export function actionCardBlock(
  title: string,
  description: string,
  actionLabel: string,
  href: string,
  actionPayload?: Record<string, unknown>,
): InsightBlock {
  return {
    kind: "action",
    title,
    description,
    actionLabel,
    href,
    actionPayload,
  };
}

export function kpiBlock(
  label: string,
  value: string,
  options?: { change?: string; period?: string; sparkline?: number[] },
): InsightBlock {
  return {
    kind: "kpi",
    label,
    value,
    change: options?.change,
    period: options?.period,
    sparkline: options?.sparkline,
  };
}

export function planBlock(
  title: string,
  currentStep: number,
  totalSteps: number,
  steps: import("./types").PlanStep[],
): InsightBlock {
  return {
    kind: "plan",
    title,
    currentStep,
    totalSteps,
    steps,
  };
}

export function draftCardBlock(
  entity: "voucher" | "item" | "party",
  data: Record<string, unknown>,
  reviewUrl: string,
  actions: Array<"approve" | "edit" | "discard"> = [
    "approve",
    "edit",
    "discard",
  ],
): InsightBlock {
  return {
    kind: "draft_card",
    entity,
    data,
    reviewUrl,
    actions,
  };
}

export function reportBlock(
  title: string,
  summary: string,
  totals: Fact[],
  link: string,
): InsightBlock {
  return {
    kind: "report",
    title,
    summary,
    totals,
    link,
  };
}

/** Formats ISO YYYY-MM-DD to Indian DD/MM/YYYY */
export function formatDdMmYyyy(isoDate: string): string {
  if (!isoDate || typeof isoDate !== "string") return isoDate;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate);
  if (match) {
    return `${match[3]}/${match[2]}/${match[1]}`;
  }
  return isoDate;
}

export function sourceFor(
  report: string,
  from: string,
  to: string,
  companyIds?: string[],
): Source {
  const formattedFrom = formatDdMmYyyy(from);
  const formattedTo = formatDdMmYyyy(to);
  return companyIds
    ? { report, from: formattedFrom, to: formattedTo, companyIds }
    : { report, from: formattedFrom, to: formattedTo };
}
