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
  href?: string;
  subLabel?: string;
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
  | "draft_entry"
  | "list_parties"
  | "get_party_statement"
  | "list_items"
  | "get_stock_position"
  | "search_entries"
  | "get_entry"
  | "get_report"
  | "get_dashboard_kpis"
  | "top_n"
  | "find_anomalies"
  | "create_draft_entry"
  | "prepare_reminder_draft"
  | "explain_figure"
  | "run_query"
  | "get_gst_summary"
  | "query_metrics"
  | "find_entities"
  | "get_record"
  | "list_records"
  | "draft_voucher"
  | "draft_item"
  | "draft_party"
  | "get_business_snapshot"
  | "generate_financial_report"
  | "search_accounting_records"
  | "navigate_to_page"
  | "list_procurement"
  | "draft_purchase_order"
  | "cpc_summary"
  | "cpc_pnl_comparison"
  | "cpc_budget_variance"
  | "cpc_needs_allocation"
  | "cpc_suggest_reclass";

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
  "list_parties",
  "get_party_statement",
  "list_items",
  "get_stock_position",
  "search_entries",
  "get_entry",
  "get_report",
  "get_dashboard_kpis",
  "top_n",
  "find_anomalies",
  "create_draft_entry",
  "prepare_reminder_draft",
  "explain_figure",
  "run_query",
  "get_gst_summary",
  "query_metrics",
  "find_entities",
  "get_record",
  "list_records",
  "draft_voucher",
  "draft_item",
  "draft_party",
  "get_business_snapshot",
  "generate_financial_report",
  "search_accounting_records",
  "navigate_to_page",
  "list_procurement",
  "draft_purchase_order",
  "cpc_summary",
  "cpc_pnl_comparison",
  "cpc_budget_variance",
  "cpc_needs_allocation",
  "cpc_suggest_reclass",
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

export type ChartSeriesPoint = {
  label: string;
  value: string;
  secondaryValue?: string;
};

export type PlanStep = {
  id: string;
  label: string;
  status: "pending" | "in_progress" | "done";
  subSteps?: Array<{
    id: string;
    label: string;
    status: "pending" | "in_progress" | "done";
  }>;
};

/** A table, figure, chart, KPI, plan, or draft returned by a tool or agent. */
export type InsightBlock =
  | {
      kind: "table";
      caption: string;
      columns: string[];
      rows: { cells: Fact[]; href?: string }[];
      reportHref?: string;
    }
  | { kind: "figures"; caption: string; facts: Fact[] }
  | {
      kind: "chart";
      chartType: "bar" | "line" | "area" | "donut";
      caption: string;
      unit: "money" | "quantity" | "count";
      points: ChartSeriesPoint[];
    }
  | {
      kind: "kpi";
      label: string;
      value: string;
      change?: string;
      period?: string;
      sparkline?: number[];
    }
  | {
      kind: "plan";
      title: string;
      currentStep: number;
      totalSteps: number;
      steps: PlanStep[];
    }
  | {
      kind: "draft_card";
      entity: "voucher" | "item" | "party";
      data: Record<string, unknown>;
      reviewUrl: string;
      actions: Array<"approve" | "edit" | "discard">;
    }
  | {
      kind: "report";
      title: string;
      summary: string;
      periodLabel?: string;
      totals: Fact[];
      link: string;
      columns?: string[];
      rows?: Array<Record<string, string>>;
      chart?: {
        type: "bar" | "area";
        title: string;
        points: ChartSeriesPoint[];
      };
    }
  | {
      kind: "action";
      variant?: "navigation" | "action";
      title: string;
      description?: string;
      actionLabel: string;
      href?: string;
      moduleLabel?: string;
      actionPayload?: Record<string, unknown>;
    };

export type ProposedNote = {
  text: string;
  category: "payment_habit" | "unit_preference" | "naming" | "general";
};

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
  draft?: {
    voucherId: string;
    kind?: "sale" | "purchase" | "reminder";
    partyName?: string;
    amount?: string;
    summary?: string;
  };
  /** Optional proposed note ("Remember this?" chip) confirmed only by the user. */
  proposedNote?: ProposedNote;
  /** Optional model reasoning trace ("Thought >" collapsible row) */
  thought?: string;
  /** Optional multi-step execution checklist ("Planning (k/n)") */
  planning?: { total: number; completed: number; steps: string[] };
  /** Set when digit guard rewrote or blocked an unverified model number. */
  digitGuardNote?: string;
  /** Safe model/speed indicator for header badge (never leaks secrets). */
  modelMeta?: { speedLabel: string; isCloud: boolean };
  /** Set when the answer was refused, so the UI can explain why. */
  reason?: string;
};

export const MAX_TOOL_CALLS = 3;
