import Decimal from "decimal.js";
import type { ReportScope } from "@indisoftpro/contracts";
import {
  AiProviderRouter,
  formatToolLabel,
  getCurrentIstDate,
  runAgentLoop,
  tableBlock,
  type AiMessage,
  type CompanyContext,
  type AnswerEnvelope,
  type Fact,
  type InsightBlock,
  type PageContextSnapshot,
  type Source,
  type ToolName,
  type ToolPlan,
} from "@indisoftpro/ai";
import { createAiExecutor, emptyResult, type AiToolResult } from "./executor";
import { listUserCompanies, type AiCompany } from "./companies";
import { detectProposedNote } from "./learning";
import type { ToolRun } from "./chat";

const executor = createAiExecutor();
const router = new AiProviderRouter();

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
  companyName?: string;
  gstin?: string | null;
  history?: AiMessage[];
  pageContext?: PageContextSnapshot | null;
  includePageContext?: boolean;
  today?: string;
  scopeMode?: AiScopeMode;
  role?: AiUserRole;
  provider?: unknown;
  timeoutMs?: number;
  onStep?: (step: AiStreamStepEvent) => void;
  onTextDelta?: (delta: string) => void;
  onBlock?: (block: InsightBlock) => void;
  signal?: AbortSignal;
};

export type AskResult = {
  envelope: AnswerEnvelope;
  runs: ToolRun[];
  draft?: { voucherId: string };
  companies?: AiCompany[];
};

const DRAFT_TOOLS = new Set([
  "draft_entry",
  "create_draft_entry",
  "prepare_reminder_draft",
  "draft_voucher",
  "draft_item",
  "draft_party",
  "draft_purchase_order",
]);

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
  if (plan.tool === "portfolio_summary" || DRAFT_TOOLS.has(plan.tool)) {
    const [result, companies] = await Promise.all([
      withTimeout(executor.run(scope, plan), timeoutMs),
      plan.tool === "portfolio_summary"
        ? listUserCompanies(userId)
        : Promise.resolve([]),
    ]);
    return { result, companies };
  }
  const companies = await listUserCompanies(userId);
  if (companies.length === 0) {
    return {
      result: emptyResult("You are not a member of any company yet."),
      companies,
    };
  }
  const results: AiToolResult[] = [];
  const perCompany: Array<{
    companyId: string;
    name: string;
    facts: Fact[];
  }> = [];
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
      perCompany.push({
        companyId: company.companyId,
        name: company.name,
        facts: result.facts,
      });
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
    companyIds: perCompany.map((company) => company.companyId),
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
export async function ask(input: AskInput): Promise<AskResult> {
  const today = input.today ?? getCurrentIstDate();
  const scopeMode = input.scopeMode ?? "company";
  const proposedNote = detectProposedNote(input.question);

  // Identify active model adapters in priority order for robust failover
  const adapters = router.getAdaptersInOrder();

  const companyContext: CompanyContext = {
    companyId: input.scope.companyId,
    name:
      scopeMode === "all"
        ? "All my companies"
        : input.companyName || "This Business",
    gstin: input.gstin ?? undefined,
    currency: "INR (₹)",
    todayIso: today,
    pageContext: input.pageContext,
    includePageContext: input.includePageContext,
  };

  let answeredCompanies: AiCompany[] | undefined;
  const timeoutMs = input.timeoutMs ?? 35_000;
  const agentResult = await withTimeout(
    runAgentLoop(input.question, input.history ?? [], {
      company: companyContext,
      adapters,
      perProviderTimeoutMs: 8_000,
      onAdapterFailure(adapterId, error, is429) {
        router.recordFailure(adapterId as never, error, is429);
      },
      onAdapterSuccess(adapterId) {
        router.recordSuccess(adapterId as never);
      },
      executeTool: async (
        toolName: ToolName,
        toolInput: Record<string, unknown>,
      ) => {
        if (input.role === "viewer" && DRAFT_TOOLS.has(toolName)) {
          throw new Error(
            "Viewers have read-only access and cannot create drafts.",
          );
        }
        const plan: ToolPlan = { tool: toolName, input: toolInput };
        if (scopeMode === "all") {
          const run = await runAcrossCompanies(
            input.userId,
            input.scope,
            plan,
            timeoutMs,
          );
          answeredCompanies = run.companies;
          return run.result;
        }
        return withTimeout(
          executor.run(input.scope, { tool: toolName, input: toolInput }),
          timeoutMs,
        );
      },
      callbacks: {
        onThinkingStatus(status, elapsedMs) {
          input.onStep?.({
            tool: "thinking",
            label: status,
            status: "running",
            elapsedMs,
          });
        },
        onToolStart(tool) {
          input.onStep?.({
            tool: tool.tool,
            label: tool.label,
            status: "running",
          });
        },
        onToolEnd(tool) {
          input.onStep?.({
            tool: tool.tool,
            label: formatToolLabel(tool.tool),
            status: tool.summary?.includes("Error") ? "failed" : "done",
            elapsedMs: tool.elapsedMs,
          });
        },
        onTextDelta(delta) {
          input.onTextDelta?.(delta);
        },
        onBlock(block) {
          input.onBlock?.(block);
        },
      },
    }),
    timeoutMs,
  );

  const envelope: AnswerEnvelope = {
    ...agentResult.envelope,
    modelMeta: agentResult.envelope.modelMeta ?? router.getActiveModelMeta(),
    ...(proposedNote ? { proposedNote } : {}),
  };

  return {
    envelope,
    runs: agentResult.runs,
    draft: agentResult.draft,
    ...(answeredCompanies ? { companies: answeredCompanies } : {}),
  };
}

export function envelopeOf(stored: unknown): AnswerEnvelope | null {
  if (!stored || typeof stored !== "object") return null;
  const candidate = stored as AnswerEnvelope;
  if (!Array.isArray(candidate.facts) || !Array.isArray(candidate.blocks))
    return null;
  return candidate;
}
