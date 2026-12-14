export type ScoutThinkingLevel =
  | "MINIMAL"
  | "LOW"
  | "MEDIUM"
  | "HIGH"
  | "XHIGH";
export type IndiThinkingLevel = ScoutThinkingLevel;
export type AiSdkThinkingLevel =
  | "minimal"
  | "low"
  | "medium"
  | "high"
  | "xhigh";
export type GenaiThinkingLevel =
  | "MINIMAL"
  | "LOW"
  | "MEDIUM"
  | "HIGH"
  | "XHIGH";

const AI_SDK_LEVEL_MAP: Record<string, "low" | "medium" | "high" | "xhigh"> = {
  minimal: "low",
  low: "low",
  medium: "medium",
  high: "high",
  xhigh: "xhigh",
};

const GENAI_LEVEL_MAP: Record<string, "LOW" | "MEDIUM" | "HIGH" | "XHIGH"> = {
  minimal: "LOW",
  low: "LOW",
  medium: "MEDIUM",
  high: "HIGH",
  xhigh: "XHIGH",
};

/**
 * Converts any internal thinking level to the lowercase enum (`low|medium|high|xhigh`).
 */
export function toAiSdkThinkingLevel(
  level: string | ScoutThinkingLevel | AiSdkThinkingLevel | undefined | null,
): "low" | "medium" | "high" | "xhigh" {
  const key = String(level ?? "medium").trim().toLowerCase();
  return AI_SDK_LEVEL_MAP[key] ?? "medium";
}

/**
 * Converts any internal thinking level to the uppercase enum (`LOW|MEDIUM|HIGH|XHIGH`).
 */
export function toGenaiThinkingLevel(
  level: string | ScoutThinkingLevel | AiSdkThinkingLevel | undefined | null,
): "LOW" | "MEDIUM" | "HIGH" | "XHIGH" {
  const key = String(level ?? "MEDIUM").trim().toLowerCase();
  return GENAI_LEVEL_MAP[key] ?? "MEDIUM";
}

/**
 * Normalizes a requested thinking level to the nearest enum strictly supported by `modelId`:
 * - `gemini-3.5-flash-lite`: `minimal` | `low` | `medium` | `high` (`xhigh` -> `high`)
 * - `gemini-3.8-flash`: `low` | `medium` | `high` (`minimal` -> `low`, `xhigh` -> `high`)
 * - `gemini-4-hydrogen`: `low` | `medium` | `high` | `xhigh` (`minimal` -> `low`)
 */
export function normalizeThinkingLevel(
  modelId: string,
  requestedLevel:
    | string
    | ScoutThinkingLevel
    | AiSdkThinkingLevel
    | undefined
    | null,
): AiSdkThinkingLevel {
  const cleanModel = modelId.trim().toLowerCase();
  const raw = String(requestedLevel ?? "medium").trim().toLowerCase();

  if (cleanModel.includes("gemini-3.5-flash-lite")) {
    if (raw === "minimal") return "minimal";
    if (raw === "xhigh") return "high";
    if (raw === "low" || raw === "medium" || raw === "high") return raw;
    return "minimal";
  }

  if (cleanModel.includes("gemini-3.8-flash")) {
    if (raw === "minimal") return "low";
    if (raw === "xhigh") return "high";
    if (raw === "low" || raw === "medium" || raw === "high") return raw;
    return "low";
  }

  if (cleanModel.includes("gemini-4-hydrogen")) {
    if (raw === "minimal") return "low";
    if (raw === "low" || raw === "medium" || raw === "high" || raw === "xhigh") {
      return raw;
    }
    return "medium";
  }

  if (raw === "minimal" || raw === "low") return "low";
  if (raw === "xhigh" || raw === "high") return "high";
  return "medium";
}

export function normalizeGenaiThinkingLevel(
  modelId: string,
  requestedLevel:
    | string
    | ScoutThinkingLevel
    | AiSdkThinkingLevel
    | undefined
    | null,
): GenaiThinkingLevel {
  return normalizeThinkingLevel(
    modelId,
    requestedLevel,
  ).toUpperCase() as GenaiThinkingLevel;
}
