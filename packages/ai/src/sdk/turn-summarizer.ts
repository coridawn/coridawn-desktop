import { generateText, type UIMessage } from "ai";
import { resolveScoutModel } from "./provider";
import { acquireAiLane } from "./model-router";

const MAX_RECENT_TURNS_KEPT = 6;
const SUMMARIZE_THRESHOLD_MESSAGES = 10;

function summarizeToolOutputCompactly(
  toolName: string,
  output: unknown,
): string {
  if (!output || typeof output !== "object") {
    return `[Tool ${toolName}: ${String(output ?? "ok").slice(0, 80)}]`;
  }
  const rec = output as Record<string, unknown>;
  if (rec.kind === "staged_workspace_change") {
    return `[Staged ${String(rec.entityType ?? "item")} ${String(rec.stagedId ?? "")}: "${String(rec.label ?? "")}" (${String(rec.status ?? "ready")})]`;
  }
  if (rec.kind === "staged_workspace_update") {
    return `[Updated staged ${String(rec.stagedId ?? "")}: ${String(rec.summary ?? "fields updated")}]`;
  }
  if (rec.kind === "todo_plan") {
    const count = Array.isArray(rec.items) ? rec.items.length : 0;
    return `[To-dos "${String(rec.title ?? "Plan")}": ${count} items]`;
  }
  if (typeof rec.error === "string") {
    return `[Tool ${toolName} error: ${rec.error.slice(0, 100)}]`;
  }
  if (Array.isArray(rec.facts) && rec.facts.length > 0) {
    const topFacts = rec.facts
      .slice(0, 3)
      .map((f) => {
        const fact = f as { label?: string; value?: unknown };
        return fact.label ? `${fact.label}=${String(fact.value ?? "")}` : "";
      })
      .filter(Boolean)
      .join(", ");
    return `[Tool ${toolName}: ${topFacts || "ok"}]`;
  }
  if (Array.isArray(rec.groups)) {
    return `[Tool ${toolName}: ${rec.groups.length} groups]`;
  }
  if (Array.isArray(rec.suggestions)) {
    const top = rec.suggestions[0] as
      { code?: string; gstRate?: string } | undefined;
    return `[Tool ${toolName}: ${top ? `${top.code ?? ""} @ ${top.gstRate ?? ""}` : "ok"}]`;
  }
  return `[Tool ${toolName}: completed]`;
}

/**
 * Strips raw tool-call JSON payloads and old reasoning parts from completed earlier turns
 * before `convertToModelMessages`, preventing multi-kilobyte tool outputs from re-multiplying
 * across follow-up turns while preserving concise staged IDs and outcomes.
 */
export function pruneCompletedToolPayloads(
  uiMessages: UIMessage[],
): UIMessage[] {
  if (uiMessages.length <= 1) return uiMessages;

  // Keep only the very last message untouched if it's an active assistant approval/continuation turn
  const lastIdx = uiMessages.length - 1;
  return uiMessages.map((msg, idx) => {
    if (msg.role !== "assistant") return msg;
    const isLastAssistantContinuation = idx === lastIdx;
    const parts = msg.parts ?? [];
    let mutated = false;
    const nextParts: NonNullable<UIMessage["parts"]> = [];

    for (const part of parts) {
      const p = part as Record<string, unknown>;
      const typeStr = typeof p.type === "string" ? p.type : "";
      const isToolPart =
        typeStr.startsWith("tool-") || typeStr === "dynamic-tool";

      if (isToolPart) {
        const state = typeof p.state === "string" ? p.state : "";
        // Never strip in-flight tool approvals on the active trailing message
        if (
          isLastAssistantContinuation &&
          (state === "approval-requested" || state === "approval-responded")
        ) {
          nextParts.push(part);
          continue;
        }
        mutated = true;
        const toolName =
          typeof p.toolName === "string"
            ? p.toolName
            : typeStr.startsWith("tool-")
              ? typeStr.slice(5)
              : "tool";
        if (state === "output-available") {
          nextParts.push({
            type: "text",
            text: summarizeToolOutputCompactly(toolName, p.output),
          });
        } else if (state === "output-error") {
          nextParts.push({
            type: "text",
            text: `[Tool ${toolName} failed: ${String(p.errorText ?? "error").slice(0, 80)}]`,
          });
        }
        continue;
      }

      if (typeStr === "reasoning" && !isLastAssistantContinuation) {
        mutated = true;
        continue;
      }

      nextParts.push(part);
    }

    if (!mutated) return msg;
    if (nextParts.length === 0) {
      nextParts.push({ type: "text", text: "[Completed previous step]" });
    }
    return { ...msg, parts: nextParts };
  });
}

function extractTextFromUiMessage(msg: UIMessage): string {
  const parts = msg.parts ?? [];
  const chunks: string[] = [];
  for (const p of parts) {
    if (p.type === "text" && typeof p.text === "string" && p.text.trim()) {
      chunks.push(p.text.trim());
    } else if (
      p.type === "data-scout-staged-change" &&
      "data" in p &&
      p.data &&
      typeof p.data === "object"
    ) {
      const rec = p.data as {
        stagedId?: string;
        label?: string;
        status?: string;
      };
      if (rec.stagedId || rec.label) {
        chunks.push(
          `[Staged change ${rec.stagedId ?? ""}: ${rec.label ?? ""} (${rec.status ?? "ready"})]`,
        );
      }
    } else if (
      p.type === "data-scout-todo" &&
      "data" in p &&
      p.data &&
      typeof p.data === "object"
    ) {
      const rec = p.data as {
        title?: string;
        items?: Array<{ label?: string; status?: string }>;
      };
      const done = (rec.items ?? []).filter((i) => i.status === "done").length;
      const total = (rec.items ?? []).length;
      chunks.push(`[To-dos "${rec.title ?? "Plan"}": ${done}/${total} done]`);
    }
  }
  return chunks.join(" ").trim();
}

function buildDeterministicTurnSummary(olderMessages: UIMessage[]): string {
  const lines: string[] = [];
  for (const msg of olderMessages.slice(-12)) {
    const text = extractTextFromUiMessage(msg);
    if (!text) continue;
    const prefix = msg.role === "user" ? "User" : "Scout";
    lines.push(`- ${prefix}: ${text.slice(0, 180)}`);
  }
  return lines.length > 0
    ? `EARLIER CONVERSATION SUMMARY:\n${lines.join("\n")}`
    : "";
}

/**
 * Compresses turns older than the most recent 6 messages using Tier 0 (`lite` / `gemini-3.5-flash-lite`)
 * in the low-priority background lane, preserving staged IDs, confirmed assumptions, and active To-do state.
 */
export async function summarizeOlderTurnsIfNeeded(
  uiMessages: UIMessage[],
  options: {
    companyId: string;
    env?: NodeJS.ProcessEnv;
    fetchImpl?: typeof fetch;
    useLlm?: boolean;
    onBackgroundCall?: () => void;
  },
): Promise<UIMessage[]> {
  const prunedAll = pruneCompletedToolPayloads(uiMessages);
  if (prunedAll.length <= SUMMARIZE_THRESHOLD_MESSAGES) {
    return prunedAll;
  }

  const splitIndex = Math.max(0, prunedAll.length - MAX_RECENT_TURNS_KEPT);
  const older = prunedAll.slice(0, splitIndex);
  const recent = prunedAll.slice(splitIndex);

  const transcript = older
    .map((m) => {
      const txt = extractTextFromUiMessage(m);
      return txt ? `${m.role.toUpperCase()}: ${txt.slice(0, 400)}` : "";
    })
    .filter(Boolean)
    .join("\n");

  if (!transcript) return recent;

  let summaryText = "";
  if (options.useLlm !== false) {
    const lease = acquireAiLane(options.companyId, "background");
    if (lease.acquired) {
      try {
        const lite = await resolveScoutModel("lite", undefined, {
          workload: "search",
          thinkingLevel: "MINIMAL",
          enableThoughts: false,
          env: options.env,
          fetchImpl: options.fetchImpl,
        });
        if (lite) {
          options.onBackgroundCall?.();
          const res = await generateText({
            model: lite.model,
            maxOutputTokens: 256,
            providerOptions: lite.providerOptions as never,
            abortSignal: AbortSignal.timeout(2_200),
            system:
              "Summarize earlier accounting chat turns into <=5 crisp bullet points. Preserve any staged change IDs, entity names, confirmed defaults/assumptions, and To-do plan progress. Return plain bullets only.",
            prompt: transcript.slice(-4000),
          });
          summaryText = res.text.trim();
        }
      } catch {
        // Fall back to deterministic summary
      } finally {
        lease.release();
      }
    }
  }

  if (!summaryText) {
    summaryText = buildDeterministicTurnSummary(older);
  } else {
    summaryText = `EARLIER CONVERSATION SUMMARY:\n${summaryText}`;
  }

  if (!summaryText) return recent;

  const summaryMessage: UIMessage = {
    id: `summary-${older.length}`,
    role: "assistant",
    parts: [{ type: "text", text: summaryText }],
  };

  return [summaryMessage, ...recent];
}
