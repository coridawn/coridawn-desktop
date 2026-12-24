import {
  assertAllowedModel,
  resolveScoutModel,
  type ScoutModelTier,
  type ScoutWorkloadKind,
  type ResolvedModelTarget,
} from "./provider";
import type { AiSdkThinkingLevel, ScoutThinkingLevel } from "../thinking-level";

export type AiTrafficPriority = "interactive" | "background";

const MAX_INTERACTIVE_CONCURRENCY_PER_TENANT = 3;
const MAX_BACKGROUND_CONCURRENCY_PER_TENANT = 1;

const activeInteractiveByTenant = new Map<string, number>();
const activeBackgroundByTenant = new Map<string, number>();
const inflightBackgroundCoalesce = new Map<string, Promise<unknown>>();

export interface AiLaneLease {
  acquired: boolean;
  priority: AiTrafficPriority;
  release: () => void;
}

/**
 * Per-tenant traffic shaping & priority lane isolation.
 * Interactive chat requests get up to 3 concurrent slots; background tasks
 * (auto-titling, home suggestions, rolling summarization) yield immediately
 * whenever interactive traffic is active or a background task is already running.
 */
export function acquireAiLane(
  companyId: string,
  priority: AiTrafficPriority,
): AiLaneLease {
  const interactiveCount = activeInteractiveByTenant.get(companyId) ?? 0;
  const backgroundCount = activeBackgroundByTenant.get(companyId) ?? 0;

  if (priority === "background") {
    if (
      interactiveCount > 0 ||
      backgroundCount >= MAX_BACKGROUND_CONCURRENCY_PER_TENANT
    ) {
      return { acquired: false, priority, release: () => {} };
    }
    activeBackgroundByTenant.set(companyId, backgroundCount + 1);
    let released = false;
    return {
      acquired: true,
      priority,
      release: () => {
        if (released) return;
        released = true;
        const cur = activeBackgroundByTenant.get(companyId) ?? 1;
        if (cur <= 1) activeBackgroundByTenant.delete(companyId);
        else activeBackgroundByTenant.set(companyId, cur - 1);
      },
    };
  }

  if (interactiveCount >= MAX_INTERACTIVE_CONCURRENCY_PER_TENANT) {
    return { acquired: false, priority, release: () => {} };
  }
  activeInteractiveByTenant.set(companyId, interactiveCount + 1);
  let released = false;
  return {
    acquired: true,
    priority,
    release: () => {
      if (released) return;
      released = true;
      const cur = activeInteractiveByTenant.get(companyId) ?? 1;
      if (cur <= 1) activeInteractiveByTenant.delete(companyId);
      else activeInteractiveByTenant.set(companyId, cur - 1);
    },
  };
}

/**
 * Coalesces identical in-flight background AI requests (e.g. thread titling,
 * cached home suggestions) so bursts never issue duplicate LLM calls.
 */
export async function coalesceBackgroundTask<T>(
  key: string,
  fn: () => Promise<T>,
): Promise<T> {
  const existing = inflightBackgroundCoalesce.get(key);
  if (existing) {
    return existing as Promise<T>;
  }
  const promise = fn().finally(() => {
    inflightBackgroundCoalesce.delete(key);
  });
  inflightBackgroundCoalesce.set(key, promise);
  return promise;
}

export function resetAiTrafficShapingForTests(): void {
  activeInteractiveByTenant.clear();
  activeBackgroundByTenant.clear();
  inflightBackgroundCoalesce.clear();
}

/**
 * Computes truncated exponential backoff with full jitter:
 * - Attempt 0: jittered in [400ms, 1200ms]
 * - Attempt 1: jittered in [1200ms, 2800ms]
 * Honors `retryAfterMs` when present, bounded by `remainingBudgetMs` so UX never hangs.
 * Returns `null` when remaining budget is below 2,500ms (skip retry and fail over at once).
 */
export function computeJitteredBackoffMs(
  attempt: number,
  retryAfterMs: number | null,
  remainingBudgetMs: number,
  randomFn: () => number = Math.random,
): number | null {
  if (remainingBudgetMs < 2_500) return null;

  const [minMs, maxMs] = attempt <= 0 ? [400, 1200] : [1200, 2800];
  const r = Math.min(1, Math.max(0, randomFn()));
  const jittered = Math.round(minMs + r * (maxMs - minMs));

  const target =
    retryAfterMs !== null && retryAfterMs > 0
      ? Math.max(jittered, Math.min(retryAfterMs, 4_000))
      : jittered;

  const maxAllowed = Math.max(200, remainingBudgetMs - 2_000);
  if (target > maxAllowed) {
    return maxAllowed >= 400 ? maxAllowed : null;
  }
  return target;
}

const TIER_FAILOVER_LADDER: Record<
  Exclude<ScoutModelTier, "live" | "fallback">,
  ScoutModelTier[]
> = {
  lite: ["lite", "fast", "fallback"],
  fast: ["fast", "smart", "lite", "fallback"],
  smart: ["smart", "fast", "lite", "fallback"],
  audit: ["audit", "smart", "fast", "lite", "fallback"],
};

/**
 * Builds an ordered, deduplicated multi-tier failover chain keeping Vertex AI Global
 * primary tiers first and falling back to NVIDIA NIM if configured.
 */
export async function buildFailoverChain(
  tier: "lite" | "fast" | "smart" | "audit",
  options?: {
    enableThoughts?: boolean;
    thinkingLevel?: ScoutThinkingLevel | AiSdkThinkingLevel;
    workload?: ScoutWorkloadKind;
    env?: NodeJS.ProcessEnv;
    fetchImpl?: typeof fetch;
  },
): Promise<ResolvedModelTarget[]> {
  const ladder = TIER_FAILOVER_LADDER[tier] ?? TIER_FAILOVER_LADDER.fast;
  const resolved = await Promise.all(
    ladder.map((t, index) => {
      const explicitLevel =
        index === 0
          ? (options?.thinkingLevel ??
            (t === "smart" ? "medium" : t === "audit" ? "high" : undefined))
          : t === "smart"
            ? "medium"
            : t === "audit"
              ? "high"
              : t === "fast"
                ? "low"
                : t === "lite"
                  ? "minimal"
                  : undefined;
      return resolveScoutModel(t, undefined, {
        enableThoughts:
          index === 0
            ? options?.enableThoughts
            : t === "smart" || t === "audit",
        thinkingLevel: explicitLevel,
        workload: options?.workload,
        env: options?.env,
        fetchImpl: options?.fetchImpl,
      }).catch(() => null);
    }),
  );

  const deduped: ResolvedModelTarget[] = [];
  const seen = new Set<string>();
  for (const item of resolved) {
    if (!item) continue;
    const safeModelId = item.providerLabel.startsWith("vertex")
      ? assertAllowedModel(item.modelId)
      : item.modelId;
    const normalizedItem =
      safeModelId === item.modelId ? item : { ...item, modelId: safeModelId };
    const key = `${normalizedItem.providerLabel}:${normalizedItem.modelId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(normalizedItem);
  }
  return deduped;
}

interface ModelPricingPer1M {
  inputUsd: number;
  cachedInputUsd: number;
  outputUsd: number;
}

const MODEL_PRICING_PER_1M: Record<string, ModelPricingPer1M> = {
  "gemini-3.5-flash-lite": {
    inputUsd: 0.1,
    cachedInputUsd: 0.005, // 95% implicit cache discount
    outputUsd: 0.4,
  },
  "gemini-3.8-flash": {
    inputUsd: 0.3,
    cachedInputUsd: 0.015,
    outputUsd: 1.2,
  },
  "gemini-4-hydrogen": {
    inputUsd: 0.5,
    cachedInputUsd: 0.025,
    outputUsd: 2.0,
  },
};

/** Estimates per-turn USD cost accounting for 95% implicit prefix cache discount. */
export function estimateTurnCostUsd(
  modelId: string,
  usage: {
    inputTokens?: number;
    cachedInputTokens?: number;
    outputTokens?: number;
  },
): number {
  const cleanId = modelId.replace(/\/adk$/i, "").toLowerCase();
  const pricing =
    MODEL_PRICING_PER_1M[cleanId] ?? MODEL_PRICING_PER_1M["gemini-3.8-flash"]!;
  const totalIn = Math.max(0, usage.inputTokens ?? 0);
  const cachedIn = Math.min(totalIn, Math.max(0, usage.cachedInputTokens ?? 0));
  const uncachedIn = Math.max(0, totalIn - cachedIn);
  const out = Math.max(0, usage.outputTokens ?? 0);

  const cost =
    (uncachedIn / 1_000_000) * pricing.inputUsd +
    (cachedIn / 1_000_000) * pricing.cachedInputUsd +
    (out / 1_000_000) * pricing.outputUsd;

  return Math.round(cost * 1_000_000) / 1_000_000;
}

const USD_TO_INR_RATE = 86;

/** Converts estimated USD turn cost to INR for dev/observability reporting. */
export function estimateTurnCostInr(costUsd: number): number {
  return Math.round(Math.max(0, costUsd) * USD_TO_INR_RATE * 10_000) / 10_000;
}
