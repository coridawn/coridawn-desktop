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
): InsightBlock {
  return {
    kind: "table",
    caption,
    columns,
    rows: rows.map((cells) => ({ cells })),
  };
}

export function figuresBlock(caption: string, facts: Fact[]): InsightBlock {
  return { kind: "figures", caption, facts };
}

export function sourceFor(
  report: string,
  from: string,
  to: string,
  companyIds?: string[],
): Source {
  return companyIds
    ? { report, from, to, companyIds }
    : { report, from, to };
}
