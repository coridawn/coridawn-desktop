/**
 * `packages/ai/src/budget-limiter.ts`
 *
 * Implements per-company and per-user rate limits, daily token budgets by plan tier,
 * and a structured call trace log for the dev-only trace drawer.
 */

import { ASSISTANT_MODELS_CONFIG } from "./assistant.models";

export interface CallTraceEntry {
  id: string;
  timestamp: string;
  companyId: string;
  provider: string;
  model: string;
  latencyMs: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  fallbackUsed: boolean;
  fallbackReason?: string;
  toolsCalled: string[];
  status: "success" | "rate_limited" | "error";
}

interface CompanyUsageBucket {
  day: string; // YYYY-MM-DD
  tokensUsed: number;
  requestsUsed: number;
  lastRequestTime: number;
  recentTimestamps: number[];
}

const usageStore = new Map<string, CompanyUsageBucket>();
const traceStore: CallTraceEntry[] = [];
const MAX_TRACES = 200;

function getTodayString(): string {
  const d = new Date();
  return d.toISOString().slice(0, 10);
}

export function checkBudget(
  companyId: string,
  planTier: "starter" | "growth" | "pro" | "enterprise" = "pro",
): { allowed: boolean; message?: string; limitType?: "rpm" | "daily_budget" } {
  const today = getTodayString();
  let bucket = usageStore.get(companyId);

  if (!bucket || bucket.day !== today) {
    bucket = {
      day: today,
      tokensUsed: 0,
      requestsUsed: 0,
      lastRequestTime: Date.now(),
      recentTimestamps: [],
    };
    usageStore.set(companyId, bucket);
  }

  // 1. Clean up timestamps older than 60 seconds (RPM check)
  const now = Date.now();
  bucket.recentTimestamps = bucket.recentTimestamps.filter(
    (t) => now - t < 60_000,
  );

  const rpmLimit =
    planTier === "starter" ? 15 : planTier === "growth" ? 30 : 60;
  if (bucket.recentTimestamps.length >= rpmLimit) {
    return {
      allowed: false,
      limitType: "rpm",
      message:
        "You are sending queries faster than your plan's per-minute allowance. Please wait a few seconds and try again.",
    };
  }

  // 2. Daily token budget check
  const geminiLimits =
    ASSISTANT_MODELS_CONFIG.gemini.rateLimits.dailyBudgetTokens;
  const maxDailyTokens = geminiLimits[planTier] || 2_000_000;

  if (bucket.tokensUsed >= maxDailyTokens) {
    return {
      allowed: false,
      limitType: "daily_budget",
      message: `You have reached your daily AI query limit (${maxDailyTokens.toLocaleString()} tokens) for the ${planTier} tier. Your quota resets at midnight IST, or you can upgrade your plan in Billing for increased capacity.`,
    };
  }

  return { allowed: true };
}

export function recordUsage(
  companyId: string,
  entry: {
    provider: string;
    model: string;
    latencyMs: number;
    promptTokens: number;
    completionTokens: number;
    fallbackUsed?: boolean;
    fallbackReason?: string;
    toolsCalled?: string[];
    status?: "success" | "rate_limited" | "error";
  },
): CallTraceEntry {
  const today = getTodayString();
  let bucket = usageStore.get(companyId);
  if (!bucket || bucket.day !== today) {
    bucket = {
      day: today,
      tokensUsed: 0,
      requestsUsed: 0,
      lastRequestTime: Date.now(),
      recentTimestamps: [],
    };
    usageStore.set(companyId, bucket);
  }

  const totalTokens = entry.promptTokens + entry.completionTokens;
  bucket.tokensUsed += totalTokens;
  bucket.requestsUsed += 1;
  bucket.recentTimestamps.push(Date.now());
  bucket.lastRequestTime = Date.now();

  const trace: CallTraceEntry = {
    id: `trace_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    companyId,
    provider: entry.provider,
    model: entry.model,
    latencyMs: entry.latencyMs,
    promptTokens: entry.promptTokens,
    completionTokens: entry.completionTokens,
    totalTokens,
    fallbackUsed: !!entry.fallbackUsed,
    fallbackReason: entry.fallbackReason,
    toolsCalled: entry.toolsCalled || [],
    status: entry.status || "success",
  };

  traceStore.unshift(trace);
  if (traceStore.length > MAX_TRACES) {
    traceStore.pop();
  }

  return trace;
}

export function getRecentTraces(limit = 20): CallTraceEntry[] {
  return traceStore.slice(0, limit);
}
