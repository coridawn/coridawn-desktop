import { generateText } from "ai";
import { generateConversationTitle } from "../title-generator";
import { acquireAiLane, coalesceBackgroundTask } from "./model-router";
import { resolveIndiModel } from "./provider";

/**
 * Generates a concise 3-6 word Sidekick-grade thread title via Tier 0 (`gemini-3.5-flash-lite`)
 * on the background lane (with deterministic fallback so titling never blocks or starves interactive chat).
 */
export async function generateAiConversationTitle(
  question: string,
  assistantPreview: string,
  options: {
    companyId: string;
    chatId?: string;
    env?: NodeJS.ProcessEnv;
    fetchImpl?: typeof fetch;
  },
): Promise<string> {
  const deterministic = generateConversationTitle(question);
  const cleanQuestion = question.trim();
  if (!cleanQuestion) return deterministic;

  const coalesceKey = `title:${options.companyId}:${options.chatId ?? cleanQuestion.slice(0, 48)}`;

  return coalesceBackgroundTask(coalesceKey, async () => {
    const lease = acquireAiLane(options.companyId, "background");
    if (!lease.acquired) {
      return deterministic;
    }
    try {
      const lite = await resolveIndiModel("lite", undefined, {
        workload: "search",
        thinkingLevel: "MINIMAL",
        enableThoughts: false,
        env: options.env,
        fetchImpl: options.fetchImpl,
      });
      if (!lite) return deterministic;

      const res = await generateText({
        model: lite.model,
        maxOutputTokens: 24,
        providerOptions: lite.providerOptions as never,
        abortSignal: AbortSignal.timeout(2_800),
        system:
          "Return ONLY a concise 3-6 word title in Title Case for this Indian accounting chat. No quotes, no trailing punctuation, no markdown.",
        prompt: `User: ${cleanQuestion.slice(0, 240)}\nAssistant: ${assistantPreview.slice(0, 240)}`,
      });
      const candidate = res.text
        .trim()
        .replace(/^["'`]+|["'`.,!?:;]+$/g, "")
        .replace(/\s+/g, " ")
        .slice(0, 60);
      return candidate.length >= 3 ? candidate : deterministic;
    } catch {
      return deterministic;
    } finally {
      lease.release();
    }
  });
}
