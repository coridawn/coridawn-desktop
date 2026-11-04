import Decimal from "decimal.js";
import type { ReportScope } from "@indisoftpro/contracts";
import {
  AiProviderRouter,
  getCurrentIstDate,
  resolveIndianPeriod,
  runAgentLoop,
  type CompanyContext,
  type AnswerEnvelope,
  type Chip,
  type Fact,
  type InsightBlock,
  type Source,
  type ToolName,
  type ToolPlan,
} from "@indisoftpro/ai";
import { createAiExecutor, emptyResult, type AiToolResult } from "./executor";
import { listUserCompanies, type AiCompany } from "./companies";
import { detectProposedNote } from "./learning";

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
  today?: string;
  scopeMode?: AiScopeMode;
  role?: AiUserRole;
  provider?: any;
  timeoutMs?: number;
  onStep?: (step: AiStreamStepEvent) => void;
  onTextDelta?: (delta: string) => void;
  onBlock?: (block: InsightBlock) => void;
  signal?: AbortSignal;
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
]);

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

export async function ask(input: AskInput): Promise<AskResult> {
  const today = input.today ?? getCurrentIstDate();
  const scopeMode = input.scopeMode ?? "company";
  const proposedNote = detectProposedNote(input.question);

  // Identify active model adapters in priority order for robust failover
  const adapters = router.getAdaptersInOrder();

  const companyContext = {
    companyId: input.scope.companyId,
    name: "This Business",
    currency: "INR (₹)",
    todayIso: today,
  };

  const agentResult = await runAgentLoop(input.question, [], {
    company: companyContext,
    adapters,
    executeTool: async (toolName: ToolName, toolInput: Record<string, unknown>) => {
      if (input.role === "viewer" && DRAFT_TOOLS.has(toolName)) {
        throw new Error("Viewers have read-only access and cannot create drafts.");
      }
      return executor.run(input.scope, { tool: toolName, input: toolInput });
    },
    callbacks: {
      onThinkingStatus(status, elapsedMs) {
        input.onStep?.({ tool: "thinking", label: status, status: "running", elapsedMs });
      },
      onToolStart(tool) {
        input.onStep?.({ tool: tool.tool, label: tool.label, status: "running" });
      },
      onToolEnd(tool) {
        input.onStep?.({
          tool: tool.tool,
          label: tool.tool,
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
  });

  const envelope: AnswerEnvelope = {
    ...agentResult.envelope,
    ...(proposedNote ? { proposedNote } : {}),
  };

  return {
    envelope,
    runs: agentResult.runs,
    draft: agentResult.draft,
  };
}

export function envelopeOf(stored: unknown): AnswerEnvelope | null {
  if (!stored || typeof stored !== "object") return null;
  const candidate = stored as AnswerEnvelope;
  if (!Array.isArray(candidate.facts) || !Array.isArray(candidate.blocks)) return null;
  return candidate;
}
