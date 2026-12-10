export type IndiThinkingLevel = "LOW" | "MEDIUM" | "HIGH" | "XHIGH";
export type AiSdkThinkingLevel = "low" | "medium" | "high" | "xhigh";
export type GenaiThinkingLevel = "LOW" | "MEDIUM" | "HIGH" | "XHIGH";

const AI_SDK_LEVEL_MAP: Record<string, AiSdkThinkingLevel> = {
  minimal: "low",
  low: "low",
  medium: "medium",
  high: "high",
  xhigh: "xhigh",
};

const GENAI_LEVEL_MAP: Record<string, GenaiThinkingLevel> = {
  minimal: "LOW",
  low: "LOW",
  medium: "MEDIUM",
  high: "HIGH",
  xhigh: "XHIGH",
};

/**
 * Converts any internal thinking level to the lowercase enum required by
 * Vercel AI SDK (`@ai-sdk/google-vertex` / `@ai-sdk/google`). Never emits `"minimal"`.
 */
export function toAiSdkThinkingLevel(
  level: string | IndiThinkingLevel | AiSdkThinkingLevel | undefined | null,
): AiSdkThinkingLevel {
  const key = String(level ?? "medium").trim().toLowerCase();
  return AI_SDK_LEVEL_MAP[key] ?? "medium";
}

/**
 * Converts any internal thinking level to the uppercase enum required by
 * Google GenAI / `@google/adk` / Vertex REST APIs. Never emits `"MINIMAL"`.
 */
export function toGenaiThinkingLevel(
  level: string | IndiThinkingLevel | AiSdkThinkingLevel | undefined | null,
): GenaiThinkingLevel {
  const key = String(level ?? "MEDIUM").trim().toLowerCase();
  return GENAI_LEVEL_MAP[key] ?? "MEDIUM";
}
