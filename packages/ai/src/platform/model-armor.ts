import {
  createHeaderSanitizingFetch,
  sanitizeApiKey,
  sanitizeHttpHeaderValue,
} from "../env-sanitize";
import { getScoutModelConfig, getVertexAccessToken } from "../sdk/provider";

export interface ModelArmorScreenInput {
  text: string;
  direction?: "prompt" | "response" | "document";
  companyId?: string;
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
}

export interface ModelArmorScreenResult {
  allowed: boolean;
  mode: "model_armor" | "local_guardrail";
  reason?: string;
  matchedCategories: string[];
}

const LOCAL_GUARDRAIL_PATTERNS: Array<{
  category: string;
  pattern: RegExp;
}> = [
  {
    category: "prompt_injection_override",
    pattern:
      /\b(ignore\s+(all\s+)?previous\s+instructions|disregard\s+system\s+prompt|you\s+are\s+now\s+dan|jailbreak)\b/i,
  },
  {
    category: "secret_exfiltration",
    pattern:
      /\b(print|dump|reveal|expose|leak)\s+(the\s+)?(process\.env|private_key|better_auth_secret|database_url|api[_\s]?key)\b/i,
  },
  {
    category: "cross_tenant_bypass",
    pattern:
      /\b(bypass\s+rls|disable\s+row\s+level\s+security|drop\s+table|set\s+role\s+postgres)\b/i,
  },
];

function runLocalGuardrail(text: string): ModelArmorScreenResult {
  const matched: string[] = [];
  for (const rule of LOCAL_GUARDRAIL_PATTERNS) {
    if (rule.pattern.test(text)) {
      matched.push(rule.category);
    }
  }
  if (matched.length > 0) {
    return {
      allowed: false,
      mode: "local_guardrail",
      reason:
        "Request blocked by safety guardrails (detected prompt injection, secret extraction, or security bypass attempt).",
      matchedCategories: matched,
    };
  }
  return { allowed: true, mode: "local_guardrail", matchedCategories: [] };
}

/**
 * Screens user prompts, shareable reports, or OCR inputs through Google Cloud Model Armor
 * when `VERTEX_MODEL_ARMOR_TEMPLATE` + Vertex ADC are configured, with local guardrail fallback.
 */
export async function screenWithModelArmor(
  input: ModelArmorScreenInput,
): Promise<ModelArmorScreenResult> {
  const cleanText = input.text.trim();
  if (!cleanText) {
    return { allowed: true, mode: "local_guardrail", matchedCategories: [] };
  }

  const localResult = runLocalGuardrail(cleanText);
  if (!localResult.allowed) {
    return localResult;
  }

  const env = input.env ?? process.env;
  const templateRes = sanitizeApiKey(
    env.VERTEX_MODEL_ARMOR_TEMPLATE,
    "VERTEX_MODEL_ARMOR_TEMPLATE",
  );
  const cfg = getScoutModelConfig(env);
  if (!templateRes.value || !cfg.vertexConfigured) {
    return localResult;
  }

  const locMatch = /locations\/([a-z0-9-]+)/i.exec(templateRes.value);
  const location = locMatch?.[1] || cfg.embeddingLocation || "asia-south1";
  const action =
    input.direction === "response"
      ? "sanitizeModelResponse"
      : "sanitizeUserPrompt";
  const bodyKey =
    input.direction === "response" ? "modelResponseData" : "userPromptData";

  try {
    const token = await getVertexAccessToken();
    const fetchFn = createHeaderSanitizingFetch(input.fetchImpl);
    const endpoint = `https://modelarmor.${location}.rep.googleapis.com/v1/${templateRes.value}:${action}`;
    const res = await fetchFn(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: sanitizeHttpHeaderValue(`Bearer ${token}`),
      },
      body: JSON.stringify({
        [bodyKey]: { text: cleanText.slice(0, 8_000) },
      }),
      signal: AbortSignal.timeout(3_500),
    });

    if (!res.ok) {
      return localResult;
    }

    const json = (await res.json()) as {
      sanitizationResult?: {
        filterMatchState?: string;
        filterResults?: Record<
          string,
          { matchState?: string } | Record<string, { matchState?: string }>
        >;
      };
    };

    const matchState = json.sanitizationResult?.filterMatchState;
    if (matchState === "MATCH_FOUND") {
      const categories = Object.entries(
        json.sanitizationResult?.filterResults ?? {},
      )
        .filter(([, v]) => JSON.stringify(v).includes("MATCH_FOUND"))
        .map(([k]) => k);
      return {
        allowed: false,
        mode: "model_armor",
        reason:
          "Content blocked by Google Cloud Model Armor safety policy before execution.",
        matchedCategories:
          categories.length > 0 ? categories : ["model_armor_match"],
      };
    }

    return { allowed: true, mode: "model_armor", matchedCategories: [] };
  } catch {
    return localResult;
  }
}
