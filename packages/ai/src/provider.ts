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
  fastModel?: string;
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
              contents: [{ role: "user", parts: [{ text: request.question }] }],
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

export type GeminiBootVerification = {
  ok: boolean;
  verifiedModels: string[];
  missingModels: string[];
  error?: string;
};

/**
 * D1 Boot Model Verification: calls Gemini's list-models endpoint when a key is
 * configured, verifies that GEMINI_MODEL, GEMINI_FAST_MODEL, and
 * GEMINI_EMBEDDING_MODEL exist, and logs model names only (never the API key).
 */
export async function verifyGeminiModelsAtBoot(config: {
  apiKey?: string;
  model?: string;
  fastModel?: string;
  embeddingModel?: string;
  fetchImpl?: typeof fetch;
}): Promise<GeminiBootVerification> {
  const answerModel = config.model ?? "gemini-2.5-flash";
  const fastModel = config.fastModel ?? "gemini-2.5-flash-lite";
  const embeddingModel = config.embeddingModel ?? "text-embedding-004";
  const wanted = [answerModel, fastModel, embeddingModel];

  if (!config.apiKey) {
    return {
      ok: true,
      verifiedModels: [],
      missingModels: [],
    };
  }

  const send = config.fetchImpl ?? fetch;
  try {
    const res = await send(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(config.apiKey)}`,
    );
    if (!res.ok) {
      return {
        ok: false,
        verifiedModels: [],
        missingModels: wanted,
        error: `Gemini list-models failed with HTTP ${res.status}`,
      };
    }
    const body = (await res.json()) as {
      models?: { name?: string }[];
    };
    const available = new Set(
      (body.models ?? [])
        .map((m) => (m.name ?? "").replace(/^models\//, ""))
        .filter(Boolean),
    );
    const verifiedModels = wanted.filter((id) => available.has(id));
    const missingModels = wanted.filter((id) => !available.has(id));

    if (missingModels.length > 0) {
      return {
        ok: false,
        verifiedModels,
        missingModels,
        error: `Configured Gemini models not found in provider list: ${missingModels.join(", ")}`,
      };
    }
    return {
      ok: true,
      verifiedModels,
      missingModels: [],
    };
  } catch (err) {
    return {
      ok: false,
      verifiedModels: [],
      missingModels: wanted,
      error:
        err instanceof Error ? err.message : "Gemini model verification failed",
    };
  }
}

export type ExtractedBillDraft = {
  supplierName: string;
  invoiceNumber?: string;
  invoiceDate?: string;
  totalAmount: string;
};

/**
 * D6 Vision Bill Reader: extracts supplier, invoice number, date, and amount
 * from an image or PDF using Gemini multimodal generateContent (always draft-only).
 */
export async function extractBillDraft(config: {
  apiKey: string;
  model?: string;
  base64Data: string;
  mimeType: string;
  fetchImpl?: typeof fetch;
}): Promise<ExtractedBillDraft | null> {
  const send = config.fetchImpl ?? fetch;
  const model = config.model ?? "gemini-2.0-flash";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(config.apiKey)}`;
  try {
    const res = await send(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [
              {
                text: 'Extract purchase bill fields as JSON: {"supplierName":string,"invoiceNumber":string,"invoiceDate":"YYYY-MM-DD","totalAmount":"0.00"}',
              },
              {
                inlineData: {
                  mimeType: config.mimeType,
                  data: config.base64Data,
                },
              },
            ],
          },
        ],
        generationConfig: {
          responseMimeType: "application/json",
          temperature: 0,
        },
      }),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    };
    const text = body.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) return null;
    const parsed = JSON.parse(text) as Partial<ExtractedBillDraft>;
    if (!parsed.supplierName || !parsed.totalAmount) return null;
    return {
      supplierName: String(parsed.supplierName).slice(0, 120),
      invoiceNumber: parsed.invoiceNumber
        ? String(parsed.invoiceNumber).slice(0, 40)
        : undefined,
      invoiceDate: parsed.invoiceDate
        ? String(parsed.invoiceDate).slice(0, 10)
        : undefined,
      totalAmount: String(parsed.totalAmount).replace(/[^0-9.]/g, "") || "0.00",
    };
  } catch {
    return null;
  }
}
