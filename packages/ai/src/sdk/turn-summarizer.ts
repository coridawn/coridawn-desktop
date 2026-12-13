import { generateText, type UIMessage } from "ai";
import { resolveIndiModel } from "./provider";
import { acquireAiLane } from "./model-router";

const MAX_RECENT_TURNS_KEPT = 6;
const SUMMARIZE_THRESHOLD_MESSAGES = 10;

function extractTextFromUiMessage(msg: UIMessage): string {
  const parts = msg.parts ?? [];
  const chunks: string[] = [];
  for (const p of parts) {
    if (p.type === "text" && typeof p.text === "string" && p.text.trim()) {
      chunks.push(p.text.trim());
    } else if (
      p.type === "data-indi-staged-change" &&
      "data" in p &&
      p.data &&
      typeof p.data === "object"
    ) {
      const rec = p.data as { stagedId?: string; label?: string; status?: string };
      if (rec.stagedId || rec.label) {
        chunks.push(
          `[Staged change ${rec.stagedId ?? ""}: ${rec.label ?? ""} (${rec.status ?? "ready"})]`,
        );
      }
    } else if (
      p.type === "data-indi-todo" &&
      "data" in p &&
      p.data &&
      typeof p.data === "object"
    ) {
      const rec = p.data as { title?: string; items?: Array<{ label?: string; status?: string }> };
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
    const prefix = msg.role === "user" ? "User" : "Indi";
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
  },
): Promise<UIMessage[]> {
  if (uiMessages.length <= SUMMARIZE_THRESHOLD_MESSAGES) {
    return uiMessages;
  }

  const splitIndex = Math.max(0, uiMessages.length - MAX_RECENT_TURNS_KEPT);
  const older = uiMessages.slice(0, splitIndex);
  const recent = uiMessages.slice(splitIndex);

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
        const lite = await resolveIndiModel("lite", undefined, {
          workload: "search",
          thinkingLevel: "LOW",
          enableThoughts: false,
          env: options.env,
          fetchImpl: options.fetchImpl,
        });
        if (lite) {
          const res = await generateText({
            model: lite.model,
            maxOutputTokens: 256,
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
