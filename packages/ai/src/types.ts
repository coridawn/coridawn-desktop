/**
 * The shapes the assistant moves around in.
 *
 * The model never produces numbers. It picks a tool and fills its arguments;
 * the server runs the tool and returns typed facts; the formatter puts those
 * facts into a sentence skeleton. A `Fact` is therefore always a string the
 * books already decided, tagged with how it should be read.
 */

export type FactKind = "money" | "count" | "quantity" | "date" | "text";

export type Fact = {
  key: string;
  label: string;
  value: string;
  kind: FactKind;
};

/** Where a fact came from, so every answer can show its sources. */
export type Source = {
  report: string;
  from: string;
  to: string;
  companyIds?: string[];
};

export type ToolName =
  | "get_summary"
  | "get_receivables"
  | "get_payables"
  | "get_sales"
  | "get_expenses"
  | "get_profit_and_loss"
  | "get_balance_sheet"
  | "get_ledger"
  | "get_stock_levels"
  | "get_low_stock"
  | "find_party"
  | "find_item"
  | "list_overdue"
  | "compare_periods"
  | "portfolio_summary"
  | "draft_entry";

export const TOOL_NAMES: ToolName[] = [
  "get_summary",
  "get_receivables",
  "get_payables",
  "get_sales",
  "get_expenses",
  "get_profit_and_loss",
  "get_balance_sheet",
  "get_ledger",
  "get_stock_levels",
  "get_low_stock",
  "find_party",
  "find_item",
  "list_overdue",
  "compare_periods",
  "portfolio_summary",
  "draft_entry",
];

/** A tool call the model (or the rule engine) asked for, arguments included. */
export type ToolPlan = {
  tool: ToolName;
  input: Record<string, unknown>;
};

/** What the user's words were taken to mean — always shown, always editable. */
export type Chip = {
  kind: "intent" | "scope" | "period";
  label: string;
  value: string;
};

/** A table or figure returned by a tool, rendered as an inline insight card. */
export type InsightBlock =
  | {
      kind: "table";
      caption: string;
      columns: string[];
      rows: { cells: Fact[] }[];
    }
  | { kind: "figures"; caption: string; facts: Fact[] };

export type AnswerEnvelope = {
  mode: "rule" | "local" | "hosted";
  outcome: "exact" | "template" | "refused";
  /** Sentence with `{f1}`-style slots. Never contains a figure itself. */
  skeleton: string;
  facts: Fact[];
  blocks: InsightBlock[];
  sources: Source[];
  chips: Chip[];
  /** Set when the answer produced a draft entry; it has never been posted. */
  draft?: { voucherId: string };
  /** Set when the answer was refused, so the UI can explain why. */
  reason?: string;
};

export const MAX_TOOL_CALLS = 3;
