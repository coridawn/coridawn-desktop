import { matchQuestion, type IntentContext } from "./intent";
import { parsePlan } from "./tools";
import type { ToolPlan } from "./types";

export type PlanRequest = {
  question: string;
  context: IntentContext;
  scope: "company" | "all";
};

export type AiProvider = {
  id: "rule" | "local" | "hosted";
  /** `null` means "this provider has nothing to say", not "answer zero". */
  plan(request: PlanRequest): Promise<ToolPlan[] | null>;
};

/** NO-MODEL MODE: the default, instant, nothing to download. */
export function ruleProvider(): AiProvider {
  return {
    id: "rule",
    async plan(request) {
      const match = matchQuestion(request.question, request.context, {
        scope: request.scope,
      });
      return match ? match.plans : null;
    },
  };
}

/**
 * LOCAL MODEL. The engine runs on the user's own device and is handed to the
 * page, never to the server; the server only sees the JSON it produced, which
 * is validated here exactly like a hosted answer. Anything invalid is dropped.
 */
export function localProvider(
  complete: (prompt: string) => Promise<unknown>,
  buildPrompt: (request: PlanRequest) => string = (request) => request.question,
): AiProvider {
  return {
    id: "local",
    async plan(request) {
      try {
        const raw = await complete(buildPrompt(request));
        return plansFrom(raw);
      } catch {
        return null;
      }
    },
  };
}

export type HostedConfig = {
  apiKey: string;
  model: string;
  endpoint?: string;
  fetchImpl?: typeof fetch;
};

/**
 * HOSTED FALLBACK. Off unless a key is configured for that company; party names
 * are stripped from the prompt by the caller before it gets here.
 */
export function hostedProvider(config: HostedConfig): AiProvider {
  const send = config.fetchImpl ?? fetch;
  const url =
    config.endpoint ??
    `https://generativelanguage.googleapis.com/v1beta/models/${config.model}:generateContent`;
  return {
    id: "hosted",
    async plan(request) {
      try {
        const response = await send(
          `${url}?key=${encodeURIComponent(config.apiKey)}`,
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              contents: [
                { role: "user", parts: [{ text: request.question }] },
              ],
              generationConfig: {
                responseMimeType: "application/json",
                temperature: 0,
              },
            }),
          },
        );
        if (!response.ok) return null;
        const body = (await response.json()) as {
          candidates?: { content?: { parts?: { text?: string }[] } }[];
        };
        const text = body.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!text) return null;
        return plansFrom(JSON.parse(text));
      } catch {
        return null;
      }
    },
  };
}

/** Accepts one plan or a list of them; anything else fails to the rules. */
export function plansFrom(value: unknown): ToolPlan[] | null {
  if (Array.isArray(value)) {
    const plans = value
      .map((entry) => parsePlan(entry))
      .filter((plan): plan is NonNullable<typeof plan> => plan !== null);
    return plans.length > 0 ? plans.slice(0, 3) : null;
  }
  const single = parsePlan(value);
  return single ? [single] : null;
}
