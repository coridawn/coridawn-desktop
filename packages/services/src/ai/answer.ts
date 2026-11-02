import Decimal from "decimal.js";
import type { ReportScope } from "@indisoftpro/contracts";
import {
  MAX_TOOL_CALLS,
  TOOL_HINTS,
  TOOL_TEMPLATES,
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
import {
  matchQuestion,
  DEVANAGARI_REGEX,
  DEVANAGARI_MESSAGE,
} from "@indisoftpro/ai";
import { createAiExecutor, emptyResult, type AiToolResult } from "./executor";
import { listUserCompanies, type AiCompany } from "./companies";

const executor = createAiExecutor();

export type AiScopeMode = "company" | "all";

export type AskInput = {
  scope: ReportScope;
  /** The signed-in user; in "all" scope only this user's companies are read. */
  userId: string;
  question: string;
  today?: string;
  scopeMode?: AiScopeMode;
  /** Omitted means NO-MODEL MODE: the rules answer instantly, on this server. */
  provider?: AiProvider;
  timeoutMs?: number;
};

export type AskResult = {
  envelope: AnswerEnvelope;
  runs: Array<{
    tool: string;
    input: Record<string, unknown>;
    status: "ok" | "failed" | "refused";
    output: { facts: Fact[]; blocks: InsightBlock[]; sources: Source[] } | null;
    error: string | null;
  }>;
  /** Set when the question produced a draft entry; it has not been posted. */
  draft?: { voucherId: string };
  companies?: AiCompany[];
};

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("The books took too long to answer.")),
          ms,
        );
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
        const total = new Decimal(existing.value || 0)
          .plus(entry.value || 0)
          .toFixed(2);
        merged.set(entry.key, {
          ...existing,
          value: entry.kind === "count" ? String(Number(total)) : total,
        });
      } else if (!existing.value.split(", ").includes(entry.value)) {
        merged.set(entry.key, {
          ...existing,
          value: `${existing.value}, ${entry.value}`,
        });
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
 */
async function runAcrossCompanies(
  userId: string,
  scope: ReportScope,
  plan: ToolPlan,
  timeoutMs: number,
): Promise<{ result: AiToolResult; companies: AiCompany[] }> {
  if (plan.tool === "portfolio_summary" || plan.tool === "draft_entry") {
    const result = await withTimeout(executor.run(scope, plan), timeoutMs);
    return { result, companies: [] };
  }
  const companies = await listUserCompanies(userId);
  if (companies.length === 0) {
    return {
      result: emptyResult("You are not a member of any company yet."),
      companies,
    };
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
      result: emptyResult(
        "None of your companies could answer that from its books.",
      ),
      companies,
    };
  }
  const facts = mergeFacts(results);
  const headings = perCompany[0]?.facts.slice(0, 3) ?? [];
  const blocks: InsightBlock[] = headings.length
    ? [
        tableBlock(
          "Company by company",
          ["Company", ...headings.map((entry) => entry.label)],
          perCompany.map((company) => [
            {
              key: "company",
              label: "Company",
              value: company.name,
              kind: "text" as const,
            },
            ...headings.map((heading) => {
              const found = company.facts.find(
                (entry) => entry.key === heading.key,
              );
              return (
                found ?? {
                  key: heading.key,
                  label: heading.label,
                  value: "—",
                  kind: "text" as const,
                }
              );
            }),
          ]),
        ),
      ]
    : [];
  const sources = dedupeSources(
    results.flatMap((result) => result.sources),
  ).map((source) => ({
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
          label: scopeMode === "all" ? "All my companies" : "This company",
          value: scopeMode,
        },
      ]
    : [];
}

function skeletonsFor(plans: ToolPlan[]): string {
  return plans
    .map((plan) => TOOL_TEMPLATES[plan.tool] ?? "")
    .filter(Boolean)
    .join(" ");
}

export async function ask(input: AskInput): Promise<AskResult> {
  const today = input.today ?? todayIso();
  const scopeMode = input.scopeMode ?? "company";
  const timeoutMs = input.timeoutMs ?? 8_000;
  const provider = input.provider ?? ruleProvider();

  if (DEVANAGARI_REGEX.test(input.question)) {
    return {
      envelope: refusedEnvelope(DEVANAGARI_MESSAGE, []),
      runs: [],
    };
  }

  let plans: ToolPlan[] | null;
  let outcome: AnswerEnvelope["outcome"] = "exact";
  try {
    plans = await withTimeout(
      provider.plan({
        question: input.question,
        context: { today },
        scope: scopeMode,
      }),
      timeoutMs,
    );
  } catch {
    plans = null;
  }
  if (!plans) {
    const fallback = matchQuestion(
      input.question,
      { today },
      { scope: scopeMode },
    );
    plans = fallback?.plans ?? null;
    if (provider.id !== "rule") outcome = "template";
  }
  const chips = chipsFor(input.question, today, plans ?? [], scopeMode);
  if (!plans || plans.length === 0) {
    return {
      envelope: refusedEnvelope(
        "I can only answer from your books. Try asking about sales, who owes you, stock, or a party.",
        chips,
      ),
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
    try {
      const run =
        scopeMode === "all"
          ? await runAcrossCompanies(input.userId, input.scope, plan, timeoutMs)
          : {
              result: await withTimeout(
                executor.run(input.scope, plan),
                timeoutMs,
              ),
              companies: undefined,
            };
      if (run.companies && run.companies.length > 0) companies = run.companies;
      const result = run.result;
      if (result.refusal) {
        refusal = refusal ?? result.refusal;
        runs.push({
          tool: plan.tool,
          input: plan.input,
          status: "refused",
          output: null,
          error: result.refusal,
        });
        continue;
      }
      results.push(result);
      runs.push({
        tool: plan.tool,
        input: plan.input,
        status: "ok",
        output: {
          facts: result.facts,
          blocks: result.blocks,
          sources: result.sources,
        },
        error: null,
      });
      if (result.draft) draft = result.draft;
    } catch (error) {
      runs.push({
        tool: plan.tool,
        input: plan.input,
        status: "failed",
        output: null,
        error: error instanceof Error ? error.message : "The tool failed.",
      });
    }
  }

  if (results.length === 0) {
    return {
      envelope: refusedEnvelope(
        refusal ?? "I could not answer that from your books.",
        chips,
      ),
      runs,
      ...(companies ? { companies } : {}),
    };
  }

  const facts = mergeFacts(results);
  const blocks = results.flatMap((result) => result.blocks).slice(0, 6);
  const envelope: AnswerEnvelope = {
    mode: provider.id,
    outcome,
    skeleton: skeletonsFor(capped),
    facts,
    blocks,
    sources: dedupeSources(results.flatMap((result) => result.sources)),
    chips,
    ...(draft ? { draft } : {}),
  };
  return {
    envelope: {
      ...envelope,
      skeleton: renderAnswer(envelope.skeleton, facts),
    },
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
  if (!Array.isArray(candidate.facts) || !Array.isArray(candidate.blocks))
    return null;
  return candidate;
}
