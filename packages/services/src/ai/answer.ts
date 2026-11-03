import Decimal from "decimal.js";
import type { ReportScope } from "@indisoftpro/contracts";
import {
  MAX_TOOL_CALLS,
  TOOL_HINTS,
  TOOL_TEMPLATES,
  actionCardBlock,
  guardAnswerDigits,
  looksLikeInstruction,
  refusedEnvelope,
  renderAnswer,
  ruleProvider,
  tableBlock,
  type AiProvider,
  type AnswerEnvelope,
  type Chip,
  type Fact,
  type InsightBlock,
  type Source,
  type ToolPlan,
} from "@indisoftpro/ai";
import { matchQuestion, DEVANAGARI_REGEX, DEVANAGARI_MESSAGE } from "@indisoftpro/ai";
import { createAiExecutor, emptyResult, type AiToolResult } from "./executor";
import { listUserCompanies, type AiCompany } from "./companies";
import { detectProposedNote } from "./learning";

const executor = createAiExecutor();

export type AiScopeMode = "company" | "all";
export type AiUserRole = "owner" | "accountant" | "staff" | "viewer";

export type AiStreamStepEvent = {
  tool: string;
  label: string;
  status: "running" | "done" | "failed";
  elapsedMs?: number;
};

export type AskInput = {
  scope: ReportScope;
  /** The signed-in user; in "all" scope only this user's companies are read. */
  userId: string;
  question: string;
  today?: string;
  scopeMode?: AiScopeMode;
  role?: AiUserRole;
  /** Omitted means NO-MODEL MODE: the rules answer instantly, on this server. */
  provider?: AiProvider;
  timeoutMs?: number;
  onStep?: (step: AiStreamStepEvent) => void;
};

export type AskResult = {
  envelope: AnswerEnvelope;
  runs: Array<{
    tool: string;
    input: Record<string, unknown>;
    status: "ok" | "failed" | "refused";
    output: { facts: Fact[]; blocks: InsightBlock[]; sources: Source[] } | null;
    error: string | null;
    elapsedMs?: number;
  }>;
  /** Set when the question produced a draft entry; it has not been posted. */
  draft?: { voucherId: string };
  companies?: AiCompany[];
};

const DRAFT_TOOLS = new Set(["draft_entry", "create_draft_entry", "prepare_reminder_draft"]);

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("The books took too long to answer.")), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function mergeFacts(results: AiToolResult[]): Fact[] {
  const merged = new Map<string, Fact>();
  for (const result of results) {
    for (const entry of result.facts) {
      const existing = merged.get(entry.key);
      if (!existing) {
        merged.set(entry.key, entry);
        continue;
      }
      if (entry.kind === "money" || entry.kind === "count") {
        const total = new Decimal(existing.value || 0).plus(entry.value || 0).toFixed(2);
        merged.set(entry.key, {
          ...existing,
          value: entry.kind === "count" ? String(Number(total)) : total,
        });
      } else if (!existing.value.split(", ").includes(entry.value)) {
        merged.set(entry.key, { ...existing, value: `${existing.value}, ${entry.value}` });
      }
    }
  }
  return [...merged.values()];
}

function dedupeSources(sources: Source[]): Source[] {
  const seen = new Map<string, Source>();
  for (const source of sources) {
    seen.set(`${source.report}|${source.from}|${source.to}`, source);
  }
  return [...seen.values()];
}

/**
 * One plan across every company the user owns. Each company's tools run in
 * their own tenant transaction; only the typed results meet here, in code.
 * Drafts are only ever created in the current business (D2).
 */
async function runAcrossCompanies(
  userId: string,
  scope: ReportScope,
  plan: ToolPlan,
  timeoutMs: number,
): Promise<{ result: AiToolResult; companies: AiCompany[] }> {
  if (plan.tool === "portfolio_summary" || DRAFT_TOOLS.has(plan.tool)) {
    const companies = await listUserCompanies(userId);
    const result = await withTimeout(executor.run(scope, plan), timeoutMs);
    return { result, companies };
  }
  const companies = await listUserCompanies(userId);
  if (companies.length === 0) {
    return { result: emptyResult("You are not a member of any business yet."), companies };
  }
  const results: AiToolResult[] = [];
  const perCompany: Array<{ name: string; facts: Fact[] }> = [];
  for (const company of companies) {
    try {
      const result = await withTimeout(
        executor.run(
          {
            ...scope,
            companyId: company.companyId,
          },
          plan,
        ),
        timeoutMs,
      );
      if (result.refusal) continue;
      results.push(result);
      perCompany.push({ name: company.name, facts: result.facts });
    } catch {
      // A company whose books cannot answer does not sink the others.
    }
  }
  if (results.length === 0) {
    return {
      result: emptyResult("None of your businesses could answer that from its books."),
      companies,
    };
  }
  const facts = mergeFacts(results);
  const headings = perCompany[0]?.facts.slice(0, 3) ?? [];
  const blocks: InsightBlock[] = headings.length
    ? [
        tableBlock(
          "Business by business",
          ["Business", ...headings.map((entry) => entry.label)],
          perCompany.map((company) => [
            { key: "company", label: "Business", value: company.name, kind: "text" as const },
            ...headings.map((heading) => {
              const found = company.facts.find((entry) => entry.key === heading.key);
              return found ?? { key: heading.key, label: heading.label, value: "—", kind: "text" as const };
            }),
          ]),
        ),
      ]
    : [];
  const sources = dedupeSources(results.flatMap((result) => result.sources)).map((source) => ({
    ...source,
    companyIds: companies.map((company) => company.companyId),
  }));
  const entity = results.find((result) => result.entity)?.entity;
  return {
    result: {
      facts,
      blocks,
      sources,
      ...(entity ? { entity } : {}),
    },
    companies,
  };
}

function chipsFor(
  question: string,
  today: string,
  plans: ToolPlan[],
  scopeMode: AiScopeMode,
): Chip[] {
  const match = matchQuestion(question, { today }, { scope: scopeMode });
  if (match) return match.chips;
  const first = plans[0];
  return first
    ? [
        {
          kind: "intent",
          label: TOOL_HINTS[first.tool],
          value: first.tool,
        },
        {
          kind: "scope",
          label: scopeMode === "all" ? "All my businesses" : "This business",
          value: scopeMode,
        },
      ]
    : [];
}

function skeletonsFor(plans: ToolPlan[], facts: Fact[]): string {
  const factMap = new Map(facts.map((f) => [f.key, f.value]));
  return plans
    .map((plan) => {
      if (plan.tool === "get_low_stock") {
        const reorderStatus = factMap.get("f_reorder_status");
        if (reorderStatus && reorderStatus.includes("No reorder levels")) {
          return "No reorder levels are currently set in your catalogue. However, {f_out_of_stock} items currently have zero stock in hand. You can review them in the table below and configure reorder thresholds to receive automated alerts.";
        }
      }
      if (plan.tool === "get_sales") {
        return "Your total sales for this financial year stand at {f_sales} across {f_count} posted invoices. {f_top_party} is your largest customer with {f_top_amount} in billings.";
      }
      if (plan.tool === "get_receivables") {
        return "Customers currently owe you {f_total} in outstanding receivables, of which {f_overdue} is overdue. {f_top_party} has the largest balance at {f_top_amount}.";
      }
      if (
        plan.tool === "get_gst_summary" ||
        (plan.tool === "get_report" && plan.input?.report === "gst_summary")
      ) {
        return "Your estimated net GST liability for this period is {f_net_payable}. Total outward tax liability is {f_outward_tax} with eligible Input Tax Credit (ITC) of {f_itc}. Statutory filing deadlines: GSTR-1 by the 11th, GSTR-3B by the 20th.";
      }
      return TOOL_TEMPLATES[plan.tool] ?? "";
    })
    .filter(Boolean)
    .join(" ");
}

function handleGeneralOrGreeting(
  question: string,
  mode: AnswerEnvelope["mode"],
  proposedNote?: AnswerEnvelope["proposedNote"],
): AnswerEnvelope {
  const q = question.toLowerCase().trim();
  const defaultChips: Chip[] = [
    { kind: "intent", label: "Show my sales for this FY", value: "Show my sales for this FY" },
    { kind: "intent", label: "Which items are low in stock?", value: "Which items are low in stock?" },
    { kind: "intent", label: "Who owes me money?", value: "Who owes me money?" },
  ];

  if (
    /how\s*(?:do\s*i|to)\s*create\s*(?:a\s*)?debit\s*note/i.test(q) ||
    (q.includes("debit note") &&
      (q.includes("how") ||
        q.includes("create") ||
        q.includes("make") ||
        q.includes("kaise")))
  ) {
    return {
      mode,
      outcome: "exact",
      skeleton:
        "To create a Debit Note (Purchase Return / Supplier Adjustment) in Indisoftpro:\n\n1. Go to **Vouchers** and click **New Voucher** (or use the button below).\n2. Select **Debit Note** as the voucher type.\n3. Choose the **Supplier** and reference the original purchase invoice number and date.\n4. Enter the line items being returned with their corresponding GST tax rates.\n5. Click **Save and Post** to adjust your supplier ledger balance and reflect ITC reversal.",
      facts: [],
      blocks: [
        actionCardBlock(
          "Create Debit Note",
          "Record a purchase return against a supplier bill with automatic GST ITC adjustment.",
          "New Debit Note",
          "/vouchers/new?type=debit_note",
        ),
      ],
      sources: [],
      chips: [
        {
          kind: "intent",
          label: "Who are my top suppliers?",
          value: "Who are my top suppliers?",
        },
        {
          kind: "intent",
          label: "Show my purchases this month",
          value: "Show my purchases this month",
        },
      ],
      ...(proposedNote ? { proposedNote } : {}),
    };
  }

  if (
    /how\s*(?:do\s*i|to)\s*create\s*(?:a\s*)?credit\s*note/i.test(q) ||
    (q.includes("credit note") &&
      (q.includes("how") ||
        q.includes("create") ||
        q.includes("make") ||
        q.includes("kaise")))
  ) {
    return {
      mode,
      outcome: "exact",
      skeleton:
        "To create a Credit Note (Sales Return / Discount) in Indisoftpro:\n\n1. Go to **Vouchers** and click **New Voucher**.\n2. Select **Credit Note** as the voucher type.\n3. Select the **Customer** and reference the original sales tax invoice.\n4. Specify items returned or allowance amount with applicable GST.\n5. Click **Save and Post** to credit customer's account and adjust outward tax liability.",
      facts: [],
      blocks: [
        actionCardBlock(
          "Create Credit Note",
          "Issue a sales return credit note against an invoice.",
          "New Credit Note",
          "/vouchers/new?type=credit_note",
        ),
      ],
      sources: [],
      chips: defaultChips,
      ...(proposedNote ? { proposedNote } : {}),
    };
  }

  if (
    /^(hi|hello|hey|namaste|good\s*(morning|afternoon|evening)|howdy)\b/i.test(q) ||
    /what\s*can\s*you\s*do|help\b/i.test(q)
  ) {
    return {
      mode,
      outcome: "exact",
      skeleton:
        "Hello! I am your Indisoftpro accounting assistant. I can analyze your sales trends, track unpaid invoices and receivables, monitor low stock items, explain ledger figures, and prepare draft vouchers for your review.\n\nHere are three things you can ask right now:",
      facts: [],
      blocks: [],
      sources: [],
      chips: defaultChips,
      ...(proposedNote ? { proposedNote } : {}),
    };
  }

  if (/^(thanks|thank\s*you|shukriya|dhanyawad)\b/i.test(q)) {
    return {
      mode,
      outcome: "exact",
      skeleton:
        "You're very welcome! Let me know if you would like to inspect anything else from your books.",
      facts: [],
      blocks: [],
      sources: [],
      chips: defaultChips,
      ...(proposedNote ? { proposedNote } : {}),
    };
  }

  return {
    mode,
    outcome: "exact",
    skeleton:
      "I specialize in your business's accounting, GST, stock, and ledger records. While I cannot answer general trivia, I can quickly pull up your financial reports, sales summaries, and catalogue details. Try asking one of these:",
    facts: [],
    blocks: [],
    sources: [],
    chips: defaultChips,
    ...(proposedNote ? { proposedNote } : {}),
  };
}

export async function ask(input: AskInput): Promise<AskResult> {
  const today = input.today ?? todayIso();
  const scopeMode = input.scopeMode ?? "company";
  const timeoutMs = input.timeoutMs ?? 8_000;
  const provider = input.provider ?? ruleProvider();
  const proposedNote = detectProposedNote(input.question);

  if (DEVANAGARI_REGEX.test(input.question)) {
    return {
      envelope: refusedEnvelope(DEVANAGARI_MESSAGE, []),
      runs: [],
    };
  }

  if (looksLikeInstruction(input.question)) {
    return {
      envelope: refusedEnvelope("I can only answer from your books.", []),
      runs: [],
    };
  }

  let plans: ToolPlan[] | null;
  let outcome: AnswerEnvelope["outcome"] = "exact";
  try {
    plans = await withTimeout(
      provider.plan({ question: input.question, context: { today }, scope: scopeMode }),
      timeoutMs,
    );
  } catch {
    plans = null;
  }
  if (!plans) {
    const fallback = matchQuestion(input.question, { today }, { scope: scopeMode });
    plans = fallback?.plans ?? null;
    if (provider.id !== "rule") outcome = "template";
  }
  const chips = chipsFor(input.question, today, plans ?? [], scopeMode);
  if (!plans || plans.length === 0) {
    const generalAnswer = handleGeneralOrGreeting(input.question, provider.id, proposedNote);
    return {
      envelope: generalAnswer,
      runs: [],
    };
  }

  const capped = plans.slice(0, MAX_TOOL_CALLS);
  const runs: AskResult["runs"] = [];
  const results: AiToolResult[] = [];
  let companies: AiCompany[] | undefined;
  let draft: { voucherId: string } | undefined;
  let refusal: string | null = null;

  for (const plan of capped) {
    if (input.role === "viewer" && DRAFT_TOOLS.has(plan.tool)) {
      const viewerMsg = "Viewers have read-only access and cannot create draft entries or reminders.";
      refusal = refusal ?? viewerMsg;
      runs.push({
        tool: plan.tool,
        input: plan.input,
        status: "refused",
        output: null,
        error: viewerMsg,
      });
      continue;
    }

    const stepLabel = TOOL_HINTS[plan.tool] ?? plan.tool;
    const t0 = Date.now();
    input.onStep?.({ tool: plan.tool, label: stepLabel, status: "running" });

    try {
      const run =
        scopeMode === "all"
          ? await runAcrossCompanies(input.userId, input.scope, plan, timeoutMs)
          : {
              result: await withTimeout(executor.run(input.scope, plan), timeoutMs),
              companies: undefined,
            };
      const elapsedMs = Date.now() - t0;
      if (run.companies && run.companies.length > 0) companies = run.companies;
      const result = run.result;
      if (result.refusal) {
        refusal = refusal ?? result.refusal;
        input.onStep?.({ tool: plan.tool, label: stepLabel, status: "failed", elapsedMs });
        runs.push({
          tool: plan.tool,
          input: plan.input,
          status: "refused",
          output: null,
          error: result.refusal,
          elapsedMs,
        });
        continue;
      }
      input.onStep?.({ tool: plan.tool, label: stepLabel, status: "done", elapsedMs });
      results.push(result);
      runs.push({
        tool: plan.tool,
        input: plan.input,
        status: "ok",
        output: { facts: result.facts, blocks: result.blocks, sources: result.sources },
        error: null,
        elapsedMs,
      });
      if (result.draft) draft = result.draft;
    } catch (error) {
      const elapsedMs = Date.now() - t0;
      input.onStep?.({ tool: plan.tool, label: stepLabel, status: "failed", elapsedMs });
      runs.push({
        tool: plan.tool,
        input: plan.input,
        status: "failed",
        output: null,
        error: error instanceof Error ? error.message : "The tool failed.",
        elapsedMs,
      });
    }
  }

  if (results.length === 0) {
    const env = refusedEnvelope(
      refusal ?? "I could not answer that from your books.",
      chips,
    );
    return {
      envelope: proposedNote ? { ...env, proposedNote } : env,
      runs,
      ...(companies ? { companies } : {}),
    };
  }

  const facts = mergeFacts(results);
  const blocks = results.flatMap((result) => result.blocks).slice(0, 6);
  const rawSkeleton = skeletonsFor(capped, facts);
  const renderedSkeleton = renderAnswer(rawSkeleton, facts);
  const guarded = guardAnswerDigits({
    candidateText: renderedSkeleton,
    fallbackText: renderedSkeleton,
    facts,
    userQuestion: input.question,
  });

  const envelope: AnswerEnvelope = {
    mode: provider.id,
    outcome,
    skeleton: guarded.text,
    facts,
    blocks,
    sources: dedupeSources(results.flatMap((result) => result.sources)),
    chips,
    ...(draft ? { draft } : {}),
    ...(proposedNote ? { proposedNote } : {}),
    ...(guarded.blocked && guarded.note ? { digitGuardNote: guarded.note } : {}),
  };
  return {
    envelope,
    runs,
    ...(draft ? { draft } : {}),
    ...(companies ? { companies } : {}),
  };
}

/**
 * Turns a saved conversation back into an envelope. Chats store the envelope
 * itself, so re-opening one never re-runs a tool or shows a different number.
 */
export function envelopeOf(stored: unknown): AnswerEnvelope | null {
  if (!stored || typeof stored !== "object") return null;
  const candidate = stored as AnswerEnvelope;
  if (!Array.isArray(candidate.facts) || !Array.isArray(candidate.blocks)) return null;
  return candidate;
}
