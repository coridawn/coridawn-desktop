import { z } from "zod";

import { TOOL_NAMES, type ToolName, type ToolPlan } from "./types";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD");

const period = { from: date.optional(), to: date.optional() };

/**
 * One schema per tool. A plan that fails this check is thrown away and the
 * deterministic template answers instead, which is what keeps a wrong model
 * from becoming a wrong number.
 */
export const TOOL_INPUTS: Record<ToolName, z.ZodType<object>> = {
  get_summary: z.object(period),
  get_receivables: z.object({
    ...period,
    limit: z.number().int().min(1).max(50).optional(),
  }),
  get_payables: z.object({
    ...period,
    limit: z.number().int().min(1).max(50).optional(),
  }),
  get_sales: z.object(period),
  get_expenses: z.object(period),
  get_profit_and_loss: z.object(period),
  get_balance_sheet: z.object({ asOf: date }),
  get_ledger: z.object({
    ...period,
    party: z.string().min(1).max(120).optional(),
    account: z.string().min(1).max(120).optional(),
  }),
  get_stock_levels: z.object({ item: z.string().min(1).max(120).optional() }),
  get_low_stock: z.object({}),
  find_party: z.object({ name: z.string().min(1).max(120) }),
  find_item: z.object({ name: z.string().min(1).max(120) }),
  list_overdue: z.object({
    side: z.enum(["owed_to_us", "owed_by_us", "both"]).default("owed_to_us"),
    asOf: date.optional(),
  }),
  compare_periods: z.object({
    metric: z.enum(["sales", "expenses", "profit", "receivables", "payables"]),
    currentFrom: date,
    currentTo: date,
    previousFrom: date,
    previousTo: date,
  }),
  portfolio_summary: z.object({}),
  draft_entry: z.object({
    kind: z.enum(["sale", "purchase"]),
    party: z.string().min(1).max(120),
    item: z.string().min(1).max(120).optional(),
    quantity: z
      .string()
      .regex(/^\d{1,15}(\.\d{1,4})?$/, "Quantity must be plain digits"),
    rate: z
      .string()
      .regex(/^\d{1,15}(\.\d{1,2})?$/, "Rate must be plain digits"),
    date,
  }),
  list_parties: z.object({
    side: z.enum(["debtor", "creditor", "both"]).optional(),
    search: z.string().max(120).optional(),
    limit: z.number().int().min(1).max(50).optional(),
  }),
  get_party_statement: z.object({
    ...period,
    party: z.string().min(1).max(120),
  }),
  list_items: z.object({
    search: z.string().max(120).optional(),
    limit: z.number().int().min(1).max(50).optional(),
  }),
  get_stock_position: z.object({
    item: z.string().max(120).optional(),
    lowOnly: z.boolean().optional(),
  }),
  search_entries: z.object({
    from: date.optional(),
    to: date.optional(),
    query: z.string().max(120).optional(),
    voucherType: z.string().max(40).optional(),
    limit: z.number().int().min(1).max(50).optional(),
  }),
  get_entry: z.object({
    voucherNumber: z.string().max(80).optional(),
    voucherId: z.string().max(80).optional(),
  }),
  get_report: z.object({
    report: z.enum([
      "trial_balance",
      "profit_and_loss",
      "balance_sheet",
      "receivables",
      "payables",
      "day_book",
      "gst_summary",
      "stock_summary",
    ]),
    from: date.optional(),
    to: date.optional(),
  }),
  get_dashboard_kpis: z.object({
    from: date.optional(),
    to: date.optional(),
  }),
  top_n: z.object({
    dimension: z.enum(["customers", "items", "expenses", "suppliers"]),
    limit: z.number().int().min(1).max(20).optional(),
    from: date.optional(),
    to: date.optional(),
  }),
  find_anomalies: z.object({
    from: date.optional(),
    to: date.optional(),
  }),
  create_draft_entry: z.object({
    kind: z.enum(["sale", "purchase"]),
    party: z.string().min(1).max(120),
    item: z.string().min(1).max(120).optional(),
    quantity: z
      .string()
      .regex(/^\d{1,15}(\.\d{1,4})?$/, "Quantity must be plain digits"),
    rate: z
      .string()
      .regex(/^\d{1,15}(\.\d{1,2})?$/, "Rate must be plain digits"),
    date,
  }),
  prepare_reminder_draft: z.object({
    party: z.string().min(1).max(120),
    channel: z.enum(["whatsapp", "email", "sms"]).optional(),
  }),
  explain_figure: z.object({
    figure: z.enum([
      "sales",
      "expenses",
      "receivables",
      "payables",
      "profit",
      "stock",
    ]),
    from: date.optional(),
    to: date.optional(),
  }),
  run_query: z.object({
    view: z.enum([
      "v_sales_summary",
      "v_receivables_ageing",
      "v_stock_valuation",
      "v_ledger_balances",
    ]),
    parameters: z.record(z.string(), z.unknown()).optional(),
  }),
  get_gst_summary: z.object(period),
  query_metrics: z.object({
    metric: z.enum([
      "sales",
      "purchases",
      "receivables",
      "payables",
      "gross_margin",
      "gst_collected",
      "gst_payable",
      "stock_value",
      "expenses",
      "cash_bank_balance",
    ]),
    dimension: z
      .enum(["item", "party", "city", "state", "month", "godown", "none"])
      .optional(),
    from: date.optional(),
    to: date.optional(),
    limit: z.number().int().min(1).max(50).optional(),
  }),
  find_entities: z.object({
    query: z.string().min(1).max(120),
    entityType: z.enum(["all", "party", "item", "account"]).optional(),
    limit: z.number().int().min(1).max(20).optional(),
  }),
  get_record: z.object({
    recordType: z.enum(["voucher", "party", "item", "account"]),
    id: z.string().max(80).optional(),
    numberOrName: z.string().max(120).optional(),
  }),
  list_records: z.object({
    recordType: z.enum(["vouchers", "parties", "items", "accounts"]),
    filter: z.record(z.string(), z.unknown()).optional(),
    sortBy: z.string().max(60).optional(),
    sortOrder: z.enum(["asc", "desc"]).optional(),
    limit: z.number().int().min(1).max(50).optional(),
  }),
  draft_voucher: z.object({
    kind: z.enum(["sale", "purchase", "receipt", "payment"]),
    party: z.string().min(1).max(120),
    date,
    items: z
      .array(
        z.object({
          description: z.string().min(1).max(200),
          quantity: z.string().regex(/^\d+(\.\d+)?$/),
          rate: z.string().regex(/^\d+(\.\d+)?$/),
          hsn: z.string().optional(),
          gstRate: z.string().optional(),
        }),
      )
      .min(1),
    narration: z.string().max(500).optional(),
  }),
  draft_item: z.object({
    name: z.string().min(1).max(120),
    sku: z.string().max(60).optional(),
    hsnSac: z.string().max(20).optional(),
    igstRate: z.string().max(10).optional(),
    standardSellingPrice: z.string().optional(),
    standardCostPrice: z.string().optional(),
  }),
  draft_party: z.object({
    name: z.string().min(1).max(120),
    side: z.enum(["debtor", "creditor"]),
    gstin: z.string().max(20).optional(),
    stateCode: z.string().max(10).optional(),
    phone: z.string().max(30).optional(),
    email: z.string().max(120).optional(),
  }),
  get_business_snapshot: z.object(period),
  generate_financial_report: z.object({
    reportType: z.enum([
      "pnl",
      "balance_sheet",
      "trial_balance",
      "receivables_aging",
      "payables_aging",
      "gst_summary",
      "top_items_and_parties",
    ]),
    from: date.optional(),
    to: date.optional(),
    limit: z.number().int().min(1).max(25).optional(),
  }),
  search_accounting_records: z.object({
    query: z.string().min(1).max(120),
    category: z.enum(["all", "vouchers", "parties", "items"]).optional(),
    limit: z.number().int().min(1).max(25).optional(),
  }),
  navigate_to_page: z.object({
    targetRoute: z.string().min(1).max(120),
    label: z.string().min(1).max(80).optional(),
    reason: z.string().max(200).optional(),
  }),
  list_procurement: z.object({
    view: z
      .enum(["pending_pos", "pending_grns", "variance", "all"])
      .default("all"),
    supplier: z.string().max(120).optional(),
  }),
  draft_purchase_order: z.object({
    supplier: z.string().min(1).max(120),
    date,
    expectedDeliveryDate: date.optional(),
    items: z
      .array(
        z.object({
          itemName: z.string().min(1).max(200),
          quantity: z.string().regex(/^\d+(\.\d+)?$/),
          rate: z.string().regex(/^\d+(\.\d+)?$/),
          gstRate: z.string().optional(),
        }),
      )
      .min(1),
    notes: z.string().max(400).optional(),
  }),
  cpc_summary: z.object({
    dimension: z.enum(["cost_centre", "profit_centre"]).optional(),
    allocationMode: z.enum(["post_allocation", "pre_allocation"]).optional(),
    ...period,
  }),
  cpc_pnl_comparison: z.object({
    allocationMode: z.enum(["post_allocation", "pre_allocation"]).optional(),
    ...period,
  }),
  cpc_budget_variance: z.object({
    dimension: z.enum(["cost_centre", "profit_centre"]).optional(),
    fiscalYearName: z.string().max(40).optional(),
  }),
  cpc_needs_allocation: z.object({
    fromDate: date.optional(),
    toDate: date.optional(),
  }),
  cpc_suggest_reclass: z.object({}),
};

const toolName = z.enum(TOOL_NAMES as [ToolName, ...ToolName[]]);

export const planSchema = z.object({
  tool: toolName,
  input: z.record(z.string(), z.unknown()),
});

export const plansSchema = z.array(planSchema).min(1).max(3);

export type ParsedPlan = { tool: ToolName; input: Record<string, unknown> };

/**
 * Validates a model plan against the tool's own schema. Returns `null` on any
 * problem: unknown tool, arguments that fail the schema, or a plan that only
 * repeats the question.
 */
export function parsePlan(value: unknown): ParsedPlan | null {
  const single = planSchema.safeParse(value);
  if (single.success) {
    return validate(single.data.tool, single.data.input);
  }
  const many = plansSchema.safeParse(value);
  if (many.success) {
    const first = many.data[0];
    if (!first) return null;
    return validate(first.tool, first.input);
  }
  return null;
}

function validate(
  tool: ToolName,
  input: Record<string, unknown>,
): ParsedPlan | null {
  const schema = TOOL_INPUTS[tool];
  const parsed = schema.safeParse(input);
  if (!parsed.success) return null;
  return { tool, input: parsed.data as Record<string, unknown> };
}

export function toolPlan(
  tool: ToolName,
  input: Record<string, unknown>,
): ToolPlan {
  return { tool, input };
}

/**
 * Plain-language description of each tool. Used in the model prompt, the
 * slash-command menu and the "I understood this as" chip row.
 */
export const TOOL_HINTS: Record<ToolName, string> = {
  get_summary: "sales, expenses, profit, what is owed to and by this company",
  get_receivables: "who owes money, biggest first, with ageing",
  get_payables: "who we owe, biggest first, with ageing",
  get_sales: "sales totals for a period",
  get_expenses: "expense totals for a period",
  get_profit_and_loss: "income and spending summary for a period",
  get_balance_sheet: "what the company owns and owes on a date",
  get_ledger: "the account history of one customer, supplier or account",
  get_stock_levels: "what is in stock, by item and godown",
  get_low_stock: "items at or below their reorder level",
  find_party: "look up a customer or supplier by name",
  find_item: "look up an item by name",
  list_overdue: "bills past their due date",
  compare_periods: "one measure across two periods",
  portfolio_summary: "key numbers for every company this user owns",
  draft_entry: "prepare a draft sale or purchase for the owner to review",
  list_parties: "list customers and suppliers with balances",
  get_party_statement:
    "full account statement and running balance for one party",
  list_items: "list stock and service items with HSN and rates",
  get_stock_position: "current stock quantities, valuation and reorder status",
  search_entries: "search posted or draft entries by number, party or date",
  get_entry: "inspect a single entry's lines and tax breakdown",
  get_report:
    "run trial balance, P&L, balance sheet, receivables, payables, day book, GST or stock summary",
  get_dashboard_kpis: "sales, expenses, profit, receivables and payables KPIs",
  top_n: "top customers, items, suppliers or expense heads ranked with chart",
  find_anomalies:
    "scan for duplicate invoice numbers, negative stock, missing GSTINs or unusual amounts",
  create_draft_entry:
    "create a draft sale or purchase entry for review (never posted automatically)",
  prepare_reminder_draft:
    "prepare a payment reminder draft for a customer (never sent automatically)",
  explain_figure: "show the exact posted entries that make up a report total",
  run_query:
    "safe parameterized ledger and balance query against accounting views",
  get_gst_summary:
    "GST liability, outward tax, input tax credit (ITC), and return deadlines",
  query_metrics:
    "aggregate sales, purchases, dues, margin, GST or cash by item, party, month or location",
  find_entities: "fuzzy search across parties, stock items and ledger accounts",
  get_record:
    "fetch complete detail of a specific voucher, party, item or account",
  list_records:
    "list vouchers, parties, items or accounts with filters and sorting",
  draft_voucher:
    "prepare a draft invoice, bill, receipt or payment for review (never posted automatically)",
  draft_item: "prepare a new stock or service item master draft for review",
  draft_party:
    "prepare a new customer or supplier contact master draft for review",
  get_business_snapshot:
    "live KPI snapshot covering sales, expenses, profit, receivables, payables, GST, and low-stock count",
  generate_financial_report:
    "generate structured P&L, balance sheet, trial balance, aging, GST summary, or top items/parties report with KPIs and chart",
  search_accounting_records:
    "search vouchers, customers, suppliers, or stock items by name, invoice number, or GSTIN",
  navigate_to_page:
    "provide an interactive navigation card to open any verified Indisoftpro screen",
  list_procurement:
    "inspect pending purchase orders, unbilled GRNs, and 3-way match variances",
  draft_purchase_order:
    "create a draft purchase order for review (never submitted or approved automatically)",
  cpc_summary:
    "cost centre or profit centre summary spend, revenue, and net profit",
  cpc_pnl_comparison:
    "side-by-side profit centre P&L comparison across branches or segments",
  cpc_budget_variance:
    "budget vs actual utilization, open PO commitments, and overspend variance",
  cpc_needs_allocation:
    "unallocated P&L entries missing a cost centre or profit centre",
  cpc_suggest_reclass:
    "draft suggestions for assigning unallocated entries based on past history",
};

/** Tool list for a model prompt: names plus what they answer. */
export function describeTools(): string {
  return TOOL_NAMES.map((name) => `${name} — ${TOOL_HINTS[name]}`).join("\n");
}

const PERIOD_PROPERTIES = {
  from: { type: "string", description: "Start date YYYY-MM-DD (optional)" },
  to: { type: "string", description: "End date YYYY-MM-DD (optional)" },
};

const TOOL_JSON_SCHEMAS: Partial<
  Record<
    ToolName,
    {
      properties: Record<string, unknown>;
      required?: string[];
    }
  >
> = {
  get_business_snapshot: {
    properties: { ...PERIOD_PROPERTIES },
  },
  generate_financial_report: {
    properties: {
      reportType: {
        type: "string",
        enum: [
          "pnl",
          "balance_sheet",
          "trial_balance",
          "receivables_aging",
          "payables_aging",
          "gst_summary",
          "top_items_and_parties",
        ],
        description: "Financial report template to generate",
      },
      ...PERIOD_PROPERTIES,
      limit: { type: "integer", description: "Row limit (1-25)" },
    },
    required: ["reportType"],
  },
  search_accounting_records: {
    properties: {
      query: {
        type: "string",
        description:
          "Search keyword, party name, invoice number, item or GSTIN",
      },
      category: {
        type: "string",
        enum: ["all", "vouchers", "parties", "items"],
        description: "Record category filter",
      },
      limit: { type: "integer", description: "Max rows to return (1-25)" },
    },
    required: ["query"],
  },
  navigate_to_page: {
    properties: {
      targetRoute: {
        type: "string",
        description:
          "Target verified app route or screen name (e.g. /reports, /vouchers?type=sales, /vouchers/new, /gst)",
      },
      label: {
        type: "string",
        description: "Button CTA label shown to the user",
      },
      reason: {
        type: "string",
        description: "Brief one-line explanation of why to open this page",
      },
    },
    required: ["targetRoute"],
  },
  get_sales: { properties: { ...PERIOD_PROPERTIES } },
  get_expenses: { properties: { ...PERIOD_PROPERTIES } },
  get_receivables: {
    properties: {
      ...PERIOD_PROPERTIES,
      limit: { type: "integer", description: "Max parties" },
    },
  },
  get_payables: {
    properties: {
      ...PERIOD_PROPERTIES,
      limit: { type: "integer", description: "Max parties" },
    },
  },
  get_gst_summary: { properties: { ...PERIOD_PROPERTIES } },
  get_stock_position: {
    properties: {
      item: { type: "string", description: "Optional item filter" },
      lowOnly: {
        type: "boolean",
        description: "Only return low/out-of-stock items",
      },
    },
  },
  query_metrics: {
    properties: {
      metric: {
        type: "string",
        enum: [
          "sales",
          "purchases",
          "receivables",
          "payables",
          "gross_margin",
          "gst_collected",
          "gst_payable",
          "stock_value",
          "expenses",
          "cash_bank_balance",
        ],
      },
      dimension: {
        type: "string",
        enum: ["item", "party", "city", "state", "month", "godown", "none"],
      },
      ...PERIOD_PROPERTIES,
      limit: { type: "integer" },
    },
    required: ["metric"],
  },
  get_profit_and_loss: { properties: { ...PERIOD_PROPERTIES } },
  get_balance_sheet: {
    properties: {
      asOf: {
        type: "string",
        description: "Balance sheet as-on date YYYY-MM-DD",
      },
    },
    required: ["asOf"],
  },
  draft_entry: {
    properties: {
      kind: { type: "string", enum: ["sale", "purchase"] },
      party: { type: "string" },
      item: { type: "string" },
      quantity: { type: "string" },
      rate: { type: "string" },
      date: { type: "string" },
    },
    required: ["kind", "party", "quantity", "rate", "date"],
  },
};

export function getToolJsonSchema(name: ToolName): {
  type: "object";
  properties: Record<string, unknown>;
  required?: string[];
} {
  const custom = TOOL_JSON_SCHEMAS[name];
  if (custom) {
    return {
      type: "object",
      properties: custom.properties,
      ...(custom.required ? { required: custom.required } : {}),
    };
  }
  return {
    type: "object",
    properties: { ...PERIOD_PROPERTIES },
  };
}
