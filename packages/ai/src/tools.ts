import { z } from "zod";

import { TOOL_NAMES, type ToolName, type ToolPlan } from "./types";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD");

const period = { from: date, to: date };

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
};

/** Tool list for a model prompt: names plus what they answer. */
export function describeTools(): string {
  return TOOL_NAMES.map((name) => `${name} — ${TOOL_HINTS[name]}`).join("\n");
}
