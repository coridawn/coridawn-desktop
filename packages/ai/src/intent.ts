import type { Chip, ToolPlan } from "./types";
import { normalizeHinglish, DEVANAGARI_REGEX } from "./hinglish";

/** ISO date arithmetic only; the caller supplies today. */
export type IntentContext = {
  today: string;
};

export type Period = { from: string; to: string; label: string };

export type IntentMatch = {
  plans: ToolPlan[];
  chips: Chip[];
};

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const DMY = /^\d{1,2}\/\d{1,2}\/\d{4}$/;

function iso(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function shift(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

/** Indian financial year: April to March. */
function fyWindow(day: Date): { from: Date; to: Date } {
  const year = day.getMonth() >= 3 ? day.getFullYear() : day.getFullYear() - 1;
  return { from: new Date(year, 3, 1), to: new Date(year + 1, 2, 31) };
}

function monthWindow(day: Date, back = 0): { from: Date; to: Date } {
  const from = new Date(day.getFullYear(), day.getMonth() - back, 1);
  const to = new Date(day.getFullYear(), day.getMonth() - back + 1, 0);
  return { from, to };
}

function quarterWindow(day: Date): { from: Date; to: Date } {
  const index = Math.floor(day.getMonth() / 3);
  return {
    from: new Date(day.getFullYear(), index * 3, 1),
    to: new Date(day.getFullYear(), index * 3 + 3, 0),
  };
}

function clean(text: string): string {
  return text.toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim();
}

function isoOrDash(value: string): string | null {
  if (ISO.test(value)) return value;
  if (DMY.test(value)) {
    const [day, month, year] = value.split("/") as string[];
    return `${year}-${month!.padStart(2, "0")}-${day!.padStart(2, "0")}`;
  }
  return null;
}

/**
 * Dates the no-model mode understands. Anything it cannot place is left as the
 * financial-year default, which is what the rest of the app opens on.
 */
export function resolvePeriod(text: string, ctx: IntentContext): Period {
  const q = clean(text);
  const today = new Date(`${ctx.today}T00:00:00`);

  const explicit = q.match(
    /(\d{1,2}\/\d{1,2}\/\d{4}|\d{4}-\d{2}-\d{2})\s*(?:to|-|–|up to|upto|through)\s*(\d{1,2}\/\d{1,2}\/\d{4}|\d{4}-\d{2}-\d{2})/,
  );
  if (explicit) {
    const from = isoOrDash(explicit[1] ?? "");
    const to = isoOrDash(explicit[2] ?? "");
    if (from && to && from <= to) return { from, to, label: "Chosen dates" };
  }

  if (/\btoday\b/.test(q)) {
    return { from: ctx.today, to: ctx.today, label: "Today" };
  }
  if (/\byesterday\b/.test(q)) {
    const day = iso(shift(today, -1));
    return { from: day, to: day, label: "Yesterday" };
  }
  if (/\bthis week\b|\bthis wk\b/.test(q)) {
    const start = shift(today, -((today.getDay() + 6) % 7));
    return { from: iso(start), to: ctx.today, label: "This week" };
  }
  if (/\blast week\b/.test(q)) {
    const to = shift(today, -((today.getDay() + 6) % 7) - 1);
    const from = shift(to, -6);
    return { from: iso(from), to: iso(to), label: "Last week" };
  }
  if (/\bthis month\b|\bcurrent month\b|\bmonth to date\b/.test(q)) {
    const { from } = monthWindow(today);
    return { from: iso(from), to: ctx.today, label: "This month" };
  }
  if (/\blast month\b|\bprevious month\b/.test(q)) {
    const { from, to } = monthWindow(today, 1);
    return { from: iso(from), to: iso(to), label: "Last month" };
  }
  if (/\bthis quarter\b|\bcurrent quarter\b/.test(q)) {
    const { from } = quarterWindow(today);
    return { from: iso(from), to: ctx.today, label: "This quarter" };
  }
  if (
    /\bthis year\b|\bthis financial year\b|\bthis fy\b|\bcurrent fy\b/.test(q)
  ) {
    const { from } = fyWindow(today);
    return { from: iso(from), to: ctx.today, label: "This financial year" };
  }
  if (
    /\blast year\b|\blast financial year\b|\bprevious fy\b|\blast fy\b/.test(q)
  ) {
    const { from, to } = fyWindow(
      shift(new Date(today.getFullYear() - 1, today.getMonth(), 1), 0),
    );
    return { from: iso(from), to: iso(to), label: "Last financial year" };
  }

  const { from } = fyWindow(today);
  return { from: iso(from), to: ctx.today, label: "This financial year" };
}

function asOf(text: string, ctx: IntentContext): string {
  const q = clean(text);
  const date = q.match(
    /\b(?:on|as at|as on|as of)\s+(\d{1,2}\/\d{1,2}\/\d{4}|\d{4}-\d{2}-\d{2})/,
  );
  if (date) return isoOrDash(date[1] ?? "") ?? ctx.today;
  if (/\btoday\b/.test(q)) return ctx.today;
  if (/\byesterday\b/.test(q))
    return iso(shift(new Date(`${ctx.today}T00:00:00`), -1));
  return ctx.today;
}

/** A proper name after a connector: "statement for Sharma Traders". */
function captureName(text: string): string | null {
  const match = text.match(
    /\b(?:for|of|to|against|from)\s+([A-Z][\w&.'-]*(?:\s+[A-Z][\w&.'-]*){0,4})\b/,
  );
  const name = match?.[1]?.trim();
  return name && name.length > 1 ? name : null;
}

function has(q: string, ...words: string[]): boolean {
  return words.some((word) => new RegExp(`\\b${word}\\b`).test(q));
}

function chips(plans: ToolPlan[], period: Period, scope: string): Chip[] {
  const first = plans[0];
  const rows: Chip[] = [
    {
      kind: "intent",
      label: labelFor(first?.tool),
      value: first?.tool ?? "get_summary",
    },
    {
      kind: "scope",
      label: scope,
      value: scope === "All my companies" ? "all" : "company",
    },
  ];
  if (needsPeriod(first?.tool)) {
    rows.push({
      kind: "period",
      label: period.label,
      value: `${period.from}..${period.to}`,
    });
  }
  return rows;
}

function needsPeriod(tool?: string): boolean {
  return (
    tool !== undefined &&
    tool !== "get_balance_sheet" &&
    tool !== "get_low_stock" &&
    tool !== "get_stock_levels" &&
    tool !== "find_party" &&
    tool !== "find_item" &&
    tool !== "portfolio_summary"
  );
}

function labelFor(tool?: string): string {
  switch (tool) {
    case "get_receivables":
      return "What customers owe you";
    case "get_payables":
      return "What you owe suppliers";
    case "list_overdue":
      return "Bills past their due date";
    case "get_sales":
      return "Sales";
    case "get_expenses":
      return "Expenses";
    case "get_profit_and_loss":
      return "Profit and loss";
    case "get_balance_sheet":
      return "What you own and owe";
    case "get_ledger":
      return "Account history";
    case "get_stock_levels":
      return "What is in stock";
    case "get_low_stock":
      return "Items to reorder";
    case "find_party":
      return "Look up a customer or supplier";
    case "find_item":
      return "Look up an item";
    case "compare_periods":
      return "Compare two periods";
    case "portfolio_summary":
      return "Every company you hold";
    case "draft_entry":
      return "A draft entry for you to review";
    default:
      return "Your numbers for the period";
  }
}

/** "top 10", "the biggest", "who owes most" — never more than 50 rows. */
function limitFor(text: string): number {
  const q = clean(text);
  const explicit = q.match(/\btop\s+(\d{1,2})\b/);
  if (explicit) return Math.min(Math.max(Number(explicit[1] ?? 5), 1), 50);
  if (has(q, "most", "biggest", "largest", "single")) return 1;
  return 5;
}

function metric(
  text: string,
): "sales" | "expenses" | "profit" | "receivables" | "payables" {
  const q = clean(text);
  if (has(q, "expense", "expenses", "spend", "spending", "cost"))
    return "expenses";
  if (has(q, "profit", "loss", "margin", "earnings")) return "profit";
  if (has(q, "owe", "receivable", "customer", "customers"))
    return "receivables";
  if (has(q, "payable", "supplier", "suppliers", "vendor")) return "payables";
  return "sales";
}

/**
 * Rule-based intent matching — NO-MODEL MODE. Keyword patterns plus the few
 * grammar shapes Indian bookkeeping questions actually use. Returns at most
 * three tool calls, and `null` when nothing matches so the caller can say it
 * can only answer from the books.
 */
export function matchQuestion(
  question: string,
  ctx: IntentContext,
  options?: { scope?: "company" | "all" },
): IntentMatch | null {
  if (DEVANAGARI_REGEX.test(question)) {
    return null;
  }
  const normalized = normalizeHinglish(question).normalized;
  const q = clean(normalized);
  if (q.length === 0) return null;
  const period = resolvePeriod(normalized, ctx);
  const plans: ToolPlan[] = [];
  const scopeLabel =
    options?.scope === "all" ? "All my companies" : "This company";

  if (
    has(
      q,
      "all my companies",
      "portfolio",
      "every company",
      "across companies",
      "group wise",
      "group-wise",
    ) ||
    /\bcompanies\b/.test(q)
  ) {
    plans.push({ tool: "portfolio_summary", input: {} });
    return { plans, chips: chips(plans, period, "All my companies") };
  }

  if (
    has(q, "debit note", "credit note") ||
    /debit\s*note|credit\s*note/i.test(question) ||
    ((has(q, "how to", "how 2") ||
      /how\s*(?:do|2|can)\s*(?:i|we)/i.test(question)) &&
      has(q, "voucher", "invoice", "entry", "bill", "return"))
  ) {
    return null;
  }

  const drafted = draftEntry(normalized, ctx);
  if (drafted) {
    plans.push(drafted);
    return { plans, chips: chips(plans, period, scopeLabel) };
  }

  // Reminder draft (D3: prepare_reminder_draft)
  if (has(q, "reminder", "remind")) {
    const party = captureName(normalized);
    if (party) {
      plans.push({
        tool: "prepare_reminder_draft",
        input: {
          party,
          channel: has(q, "email")
            ? "email"
            : has(q, "sms")
              ? "sms"
              : "whatsapp",
        },
      });
      return { plans, chips: chips(plans, period, scopeLabel) };
    }
  }

  // Anomalies scan (D3: find_anomalies)
  if (
    has(
      q,
      "anomalies",
      "anomaly",
      "duplicate",
      "duplicates",
      "unusual",
      "missing gstin",
      "negative stock",
    )
  ) {
    plans.push({
      tool: "find_anomalies",
      input: { from: period.from, to: period.to },
    });
    return { plans, chips: chips(plans, period, scopeLabel) };
  }

  // Explain figure (D3: explain_figure)
  if (
    has(q, "explain", "breakdown of", "entries behind", "how did you calculate")
  ) {
    const fig = has(q, "expense", "expenses")
      ? "expenses"
      : has(q, "receivable", "receivables", "owed")
        ? "receivables"
        : has(q, "payable", "payables")
          ? "payables"
          : has(q, "profit")
            ? "profit"
            : has(q, "stock")
              ? "stock"
              : "sales";
    plans.push({
      tool: "explain_figure",
      input: { figure: fig, from: period.from, to: period.to },
    });
    return { plans, chips: chips(plans, period, scopeLabel) };
  }

  // Top N items / expenses / suppliers (D3: top_n)
  if (
    has(q, "top") &&
    has(
      q,
      "items",
      "item",
      "selling",
      "performing",
      "expenses",
      "expense",
      "suppliers",
      "supplier",
    )
  ) {
    const dim = has(q, "expense", "expenses")
      ? "expenses"
      : has(q, "supplier", "suppliers")
        ? "suppliers"
        : "items";
    plans.push({
      tool: "top_n",
      input: {
        dimension: dim,
        limit: limitFor(normalized),
        from: period.from,
        to: period.to,
      },
    });
    return { plans, chips: chips(plans, period, scopeLabel) };
  }

  // Trial balance or day book (D3: get_report)
  if (has(q, "trial balance")) {
    plans.push({
      tool: "get_report",
      input: { report: "trial_balance", from: period.from, to: period.to },
    });
    return { plans, chips: chips(plans, period, scopeLabel) };
  }
  if (has(q, "day book", "daybook")) {
    plans.push({
      tool: "get_report",
      input: { report: "day_book", from: period.from, to: period.to },
    });
    return { plans, chips: chips(plans, period, scopeLabel) };
  }

  if (
    has(
      q,
      "balance sheet",
      "own and owe",
      "net worth",
      "what do we own",
      "financial position",
    )
  ) {
    plans.push({
      tool: "get_balance_sheet",
      input: { asOf: asOf(normalized, ctx) },
    });
    return { plans, chips: chips(plans, period, scopeLabel) };
  }

  if (
    has(q, "compare", "vs", "versus", "compared", "growth", "change") ||
    (has(q, "than", "more", "less", "higher", "lower") &&
      has(q, "month", "quarter", "year", "fy", "period"))
  ) {
    const current = resolvePeriod(normalized, ctx);
    const previous = previousWindow(current);
    plans.push({
      tool: "compare_periods",
      input: {
        metric: metric(normalized),
        currentFrom: current.from,
        currentTo: current.to,
        previousFrom: previous.from,
        previousTo: previous.to,
      },
    });
    return { plans, chips: chips(plans, period, scopeLabel) };
  }

  if (has(q, "overdue", "past due", "late", "defaulted", "cheque bounce")) {
    const side = has(q, "supplier", "suppliers", "we owe", "payable")
      ? "owed_by_us"
      : has(q, "both", "all overdue")
        ? "both"
        : "owed_to_us";
    plans.push({
      tool: "list_overdue",
      input: { side, asOf: asOf(normalized, ctx) },
    });
    return { plans, chips: chips(plans, period, scopeLabel) };
  }

  if (
    has(
      q,
      "statement",
      "ledger",
      "account detail",
      "account details of",
      "transactions of",
    )
  ) {
    const name = captureName(normalized);
    plans.push({
      tool: "get_ledger",
      input: name ? { ...period, party: name } : period,
    });
    return { plans, chips: chips(plans, period, scopeLabel) };
  }

  if (
    has(
      q,
      "gst liability",
      "tax liability",
      "gst return",
      "gstr-1",
      "gstr-3b",
      "itc",
      "input tax credit",
      "gst summary",
      "gst report",
    )
  ) {
    plans.push({
      tool: "get_gst_summary",
      input: { from: period.from, to: period.to },
    });
    return { plans, chips: chips(plans, period, scopeLabel) };
  }

  if (has(q, "gst", "tax")) {
    plans.push({
      tool: "get_summary",
      input: { from: period.from, to: period.to },
    });
    return { plans, chips: chips(plans, period, scopeLabel) };
  }

  if (
    has(
      q,
      "owe",
      "owes",
      "receivable",
      "outstanding",
      "to collect",
      "to receive",
      "due to us",
    ) ||
    (has(q, "customer", "customers") &&
      has(
        q,
        "balance",
        "balances",
        "due",
        "outstanding",
        "top",
        "who",
        "most",
        "biggest",
        "largest",
      ))
  ) {
    const ours = has(
      q,
      "we owe",
      "us owe",
      "payable",
      "supplier",
      "suppliers",
      "vendor",
      "payments to make",
    );
    plans.push({
      tool: ours ? "get_payables" : "get_receivables",
      input: { ...period, limit: limitFor(normalized) },
    });
    return { plans, chips: chips(plans, period, scopeLabel) };
  }

  if (
    has(
      q,
      "stock",
      "inventory",
      "reorder",
      "godown",
      "out of stock",
      "low on",
    ) ||
    (has(q, "items", "item") && has(q, "low", "short", "run out", "left"))
  ) {
    if (has(q, "low", "reorder", "run out", "out of stock", "short")) {
      plans.push({ tool: "get_low_stock", input: {} });
    } else {
      const name = captureName(normalized);
      plans.push({
        tool: "get_stock_levels",
        input: name ? { item: name } : {},
      });
    }
    return { plans, chips: chips(plans, period, scopeLabel) };
  }

  if (
    has(
      q,
      "profit",
      "loss",
      "p&l",
      "income and expenditure",
      "earning",
      "margin",
    )
  ) {
    plans.push({
      tool: "get_profit_and_loss",
      input: { from: period.from, to: period.to },
    });
    return { plans, chips: chips(plans, period, scopeLabel) };
  }

  if (has(q, "contact", "email", "phone", "gstin", "address", "bank detail")) {
    const name = captureName(normalized);
    if (name) {
      plans.push({ tool: "find_party", input: { name } });
      return { plans, chips: chips(plans, period, scopeLabel) };
    }
  }

  if (has(q, "hsn", "sac", "item code", "rate of item", "price of")) {
    const name =
      captureName(normalized) ??
      normalized.replace(/[^A-Za-z0-9 .-]/g, "").trim();
    if (name) {
      plans.push({ tool: "find_item", input: { name } });
      return { plans, chips: chips(plans, period, scopeLabel) };
    }
  }

  if (
    has(
      q,
      "sales",
      "sold",
      "revenue",
      "turnover",
      "billing",
      "invoiced",
      "money came",
      "money in",
      "paisa aaya",
    ) ||
    (has(q, "money") && has(q, "came", "received", "in"))
  ) {
    plans.push({
      tool: "get_sales",
      input: { from: period.from, to: period.to },
    });
    if (has(q, "expense", "profit")) {
      plans.push(
        has(q, "expense")
          ? {
              tool: "get_expenses",
              input: { from: period.from, to: period.to },
            }
          : {
              tool: "get_profit_and_loss",
              input: { from: period.from, to: period.to },
            },
      );
    }
    return { plans, chips: chips(plans, period, scopeLabel) };
  }

  if (
    has(
      q,
      "expense",
      "expenses",
      "spend",
      "spending",
      "purchase cost",
      "paid out",
    )
  ) {
    plans.push({
      tool: "get_expenses",
      input: { from: period.from, to: period.to },
    });
    return { plans, chips: chips(plans, period, scopeLabel) };
  }

  if (
    has(
      q,
      "gst liability",
      "tax liability",
      "gst return",
      "gstr-1",
      "gstr-3b",
      "itc",
      "input tax credit",
      "gst summary",
      "gst report",
    )
  ) {
    plans.push({
      tool: "get_gst_summary",
      input: { from: period.from, to: period.to },
    });
    return { plans, chips: chips(plans, period, scopeLabel) };
  }

  if (has(q, "gst", "tax")) {
    plans.push({
      tool: "get_summary",
      input: { from: period.from, to: period.to },
    });
    return { plans, chips: chips(plans, period, scopeLabel) };
  }

  if (
    has(
      q,
      "summary",
      "how",
      "going",
      "doing",
      "business",
      "position",
      "health",
      "cash",
      "entries",
      "transactions",
    ) &&
    !has(q, "who", "which", "much do i have")
  ) {
    plans.push({
      tool: "get_summary",
      input: { from: period.from, to: period.to },
    });
    return { plans, chips: chips(plans, period, scopeLabel) };
  }

  return null;
}

function previousWindow(period: Period): Period {
  const span =
    (new Date(`${period.to}T00:00:00`).getTime() -
      new Date(`${period.from}T00:00:00`).getTime()) /
    86_400_000;
  const from = shift(
    new Date(`${period.from}T00:00:00`),
    -Math.round(span) - 1,
  );
  const to = shift(new Date(`${period.from}T00:00:00`), -1);
  return { from: iso(from), to: iso(to), label: "Previous period" };
}

/**
 * "Draft a sale for Sharma Traders, 10 pieces of Bolt at 450" — words only; the
 * server resolves names against the books and the owner still has to post it.
 */
function draftEntry(text: string, ctx: IntentContext): ToolPlan | null {
  const q = clean(text);
  if (
    !has(
      q,
      "draft",
      "prepare",
      "make an entry",
      "create a bill",
      "raise a bill",
    )
  )
    return null;
  const kind = has(q, "purchase", "purchased", "bought") ? "purchase" : "sale";
  const complexAmount = text.match(
    /(\d+(?:\.\d{1,4})?)\s*(?:[A-Za-z]{1,6}\s+)?(?:of\s+)?([A-Za-z][\w-]*(?:\s+[A-Za-z][\w-]*){0,3})?\s*(?:at|@)\s*(\d+(?:\.\d{1,2})?)/,
  );
  const party = captureName(text);
  if (!party) return null;

  let quantity = "1";
  let rate: string;
  let item: string | undefined = undefined;

  if (complexAmount) {
    quantity = complexAmount[1] ?? "1";
    item = complexAmount[2]?.trim() || undefined;
    rate = complexAmount[3] ?? "0.00";
  } else {
    // Check for simple amount like "for Acme Corp 500" or "Acme Corp 500.00"
    const numbers = text.match(/\b\d+(?:\.\d{1,2})?\b/g);
    if (!numbers || numbers.length === 0) return null;
    rate = numbers[numbers.length - 1] ?? "0.00";
  }

  const date = resolvePeriod(text, ctx);
  return {
    tool: "draft_entry",
    input: {
      kind,
      party,
      item,
      quantity,
      rate,
      date: date.to,
    },
  };
}
