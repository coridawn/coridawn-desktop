import {
  categorizeAiError,
  extractRetryAfterMs,
} from "../env-sanitize";
import type { AiSdkThinkingLevel } from "../thinking-level";
import {
  extractHttpStatusFromError,
  isCodeBugError,
  isCircuitOpen,
  markModelCooldown,
  recordProviderFailure,
  recordProviderSuccess,
  SHORT_MODEL_COOLDOWN_MS,
} from "./circuit-breaker";
import {
  assertAllowedModel,
  isGeminiHydrogenModel,
  type ResolvedModelTarget,
} from "./provider";

export interface StepUsageDelta {
  modelId: string;
  provider: "vertex" | "nvidia";
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  reasoningTokens: number;
  totalTokens: number;
}

export interface ResilientModelSnapshot {
  requestedModelId: string;
  activeModelId: string;
  activeProvider: "vertex" | "nvidia";
  activeThinkingLevel?: AiSdkThinkingLevel;
  usedFallback: boolean;
  fallbackAttempts: number;
  lastStatusCode: number | null;
  accumulatedUsage: {
    inputTokens: number;
    cachedInputTokens: number;
    outputTokens: number;
    reasoningTokens: number;
    totalTokens: number;
  };
}

export interface ResilientLanguageModelOptions {
  requestId?: string;
  startedAt?: number;
  totalBudgetMs?: number;
  env?: NodeJS.ProcessEnv;
  requestSignal?: AbortSignal;
  maxRetriesPerCandidate?: number;
  cooldownMs?: number;
  randomFn?: () => number;
  onRetry?: (info: {
    provider: "vertex" | "nvidia";
    modelId: string;
    attempt: number;
    delayMs: number;
    status: number | null;
  }) => void;
  onFailover?: (info: {
    fromModelId: string;
    toModelId: string;
    toProvider: "vertex" | "nvidia";
    status: number | null;
    fallbackAttempts: number;
  }) => void;
  onStepUsage?: (delta: StepUsageDelta) => void;
}

/**
 * Short jittered backoff for per-step mid-stream retries:
 * - Attempt 0: ~300ms (jittered 220ms–380ms)
 * - Attempt 1: ~800ms (jittered 620ms–980ms)
 * Returns `null` when remaining turn budget is too tight to wait.
 */
export function computeStepBackoffMs(
  attempt: number,
  retryAfterMs: number | null,
  remainingBudgetMs: number,
  randomFn: () => number = Math.random,
): number | null {
  if (remainingBudgetMs < 2_000) return null;
  const [minMs, maxMs] = attempt <= 0 ? [220, 380] : [620, 980];
  const r = Math.min(1, Math.max(0, randomFn()));
  const jittered = Math.round(minMs + r * (maxMs - minMs));
  const boundedRetryAfter =
    retryAfterMs !== null && retryAfterMs > 0
      ? Math.min(retryAfterMs, 1_500)
      : 0;
  const target = Math.max(jittered, boundedRetryAfter);
  const maxAllowed = Math.max(150, remainingBudgetMs - 1_500);
  if (target > maxAllowed) {
    return maxAllowed >= 150 ? maxAllowed : null;
  }
  return target;
}

function isToolFollowUpPrompt(prompt: unknown): boolean {
  if (!Array.isArray(prompt) || prompt.length === 0) return false;
  const last = prompt[prompt.length - 1] as
    | { role?: unknown; content?: unknown }
    | undefined;
  if (!last) return false;
  if (last.role === "tool") return true;
  if (Array.isArray(last.content)) {
    return last.content.some(
      (part) =>
        part &&
        typeof part === "object" &&
        (part as { type?: unknown }).type === "tool-result",
    );
  }
  return false;
}

function cloneThinkingConfigForLevel(
  baseProviderOptions: Record<string, Record<string, unknown>> | undefined,
  level: AiSdkThinkingLevel,
): Record<string, Record<string, unknown>> | undefined {
  if (!baseProviderOptions) return undefined;
  const next: Record<string, Record<string, unknown>> = {};
  for (const [providerKey, value] of Object.entries(baseProviderOptions)) {
    if (!value || typeof value !== "object") continue;
    const rawThinking = value.thinkingConfig;
    if (rawThinking && typeof rawThinking === "object") {
      next[providerKey] = {
        ...value,
        thinkingConfig: {
          ...(rawThinking as Record<string, unknown>),
          thinkingLevel: level,
          includeThoughts: level !== "low" && level !== "minimal",
        },
      };
    } else {
      next[providerKey] = { ...value };
    }
  }
  return next;
}

function extractV4Usage(rawUsage: unknown): {
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  reasoningTokens: number;
  totalTokens: number;
} {
  if (!rawUsage || typeof rawUsage !== "object") {
    return {
      inputTokens: 0,
      cachedInputTokens: 0,
      outputTokens: 0,
      reasoningTokens: 0,
      totalTokens: 0,
    };
  }
  const u = rawUsage as {
    inputTokens?: number | { total?: number; cacheRead?: number };
    outputTokens?: number | { total?: number; reasoning?: number };
    cachedInputTokens?: number;
    reasoningTokens?: number;
    totalTokens?: number;
  };
  const inputTokens =
    typeof u.inputTokens === "number"
      ? u.inputTokens
      : (u.inputTokens?.total ?? 0);
  const cachedInputTokens =
    typeof u.inputTokens === "object" && u.inputTokens !== null
      ? (u.inputTokens.cacheRead ?? 0)
      : (u.cachedInputTokens ?? 0);
  const outputTokens =
    typeof u.outputTokens === "number"
      ? u.outputTokens
      : (u.outputTokens?.total ?? 0);
  const reasoningTokens =
    typeof u.outputTokens === "object" && u.outputTokens !== null
      ? (u.outputTokens.reasoning ?? 0)
      : (u.reasoningTokens ?? 0);
  const totalTokens =
    typeof u.totalTokens === "number"
      ? u.totalTokens
      : inputTokens + outputTokens;

  return {
    inputTokens,
    cachedInputTokens,
    outputTokens,
    reasoningTokens,
    totalTokens,
  };
}

function isSubstantiveStreamPart(part: unknown): boolean {
  if (!part || typeof part !== "object") return false;
  const type = (part as { type?: unknown }).type;
  return (
    type !== "stream-start" &&
    type !== "response-metadata" &&
    type !== "ping" &&
    type !== "error"
  );
}

type V4LikeModel = {
  readonly specificationVersion: "v4";
  readonly provider: string;
  readonly modelId: string;
  supportedUrls:
    | PromiseLike<Record<string, RegExp[]>>
    | Record<string, RegExp[]>;
  doGenerate: (options: Record<string, unknown>) => PromiseLike<unknown>;
  doStream: (options: Record<string, unknown>) => PromiseLike<{
    stream: ReadableStream<Record<string, unknown>>;
    request?: unknown;
    response?: unknown;
  }>;
};

/**
 * Wraps an ordered, deduplicated failover chain as a single AI SDK `LanguageModelV4`
 * so EVERY step inside a multi-step `streamText` / `generateText` turn gets:
 * - independent 429/503 retry with short jittered backoff (`300ms`, `800ms`)
 * - transparent per-step downward failover (`hydrogen` -> `3.8-flash` -> `3.5-flash-lite`)
 * - automatic circuit-breaker cooldown so Step `k+1` skips rate-limited models immediately
 * - automatic `thinkingLevel: "medium" -> "low"` downgrade on Hydrogen tool-result follow-up steps
 * - accurate step-by-step usage accumulation even if a later step fails
 */
export function createResilientLanguageModel(
  candidates: ResolvedModelTarget[],
  options: ResilientLanguageModelOptions = {},
): {
  model: V4LikeModel;
  getSnapshot: () => ResilientModelSnapshot;
} {
  if (candidates.length === 0) {
    throw new Error("createResilientLanguageModel requires at least one candidate.");
  }

  const primary = candidates[0]!;
  const requestedModelId = primary.modelId;
  const maxRetriesPerCandidate = options.maxRetriesPerCandidate ?? 2;
  const cooldownMs = options.cooldownMs ?? SHORT_MODEL_COOLDOWN_MS;
  const startedAt = options.startedAt ?? Date.now();
  const totalBudgetMs = options.totalBudgetMs ?? 45_000;
  const requestId = options.requestId ?? "resilient";
  const turnCooldownKeys = new Set<string>();

  let activeModelId = primary.modelId;
  let activeProvider: "vertex" | "nvidia" = primary.providerLabel;
  let activeThinkingLevel: AiSdkThinkingLevel | undefined =
    primary.thinkingLevel;
  let usedFallback = false;
  let fallbackAttempts = 0;
  let lastStatusCode: number | null = 200;

  const accumulatedUsage = {
    inputTokens: 0,
    cachedInputTokens: 0,
    outputTokens: 0,
    reasoningTokens: 0,
    totalTokens: 0,
  };

  function addUsage(
    candidate: ResolvedModelTarget,
    rawUsage: unknown,
  ): void {
    const delta = extractV4Usage(rawUsage);
    if (
      delta.inputTokens === 0 &&
      delta.outputTokens === 0 &&
      delta.totalTokens === 0 &&
      delta.cachedInputTokens === 0 &&
      delta.reasoningTokens === 0
    ) {
      return;
    }
    accumulatedUsage.inputTokens += delta.inputTokens;
    accumulatedUsage.cachedInputTokens += delta.cachedInputTokens;
    accumulatedUsage.outputTokens += delta.outputTokens;
    accumulatedUsage.reasoningTokens += delta.reasoningTokens;
    accumulatedUsage.totalTokens += delta.totalTokens;
    options.onStepUsage?.({
      modelId: candidate.modelId,
      provider: candidate.providerLabel,
      ...delta,
    });
  }

  function orderCandidatesForStep(): ResolvedModelTarget[] {
    const healthy: ResolvedModelTarget[] = [];
    const cooled: ResolvedModelTarget[] = [];
    for (const c of candidates) {
      const key = `${c.providerLabel}:${c.modelId}`;
      if (
        turnCooldownKeys.has(key) ||
        isCircuitOpen(c.providerLabel, c.modelId, options.env)
      ) {
        cooled.push(c);
      } else {
        healthy.push(c);
      }
    }
    // Prefer healthy candidates; only fall back to cooled candidates if everything is open
    return healthy.length > 0 ? healthy : cooled;
  }

  function buildStepCallOptions(
    baseOptions: Record<string, unknown>,
    candidate: ResolvedModelTarget,
  ): {
    stepOptions: Record<string, unknown>;
    effectiveThinkingLevel?: AiSdkThinkingLevel;
  } {
    const isFollowUp = isToolFollowUpPrompt(baseOptions.prompt);
    let effectiveThinkingLevel = candidate.thinkingLevel;
    let providerOptions = candidate.providerOptions;

    if (
      isFollowUp &&
      isGeminiHydrogenModel(candidate.modelId) &&
      candidate.thinkingLevel === "medium"
    ) {
      effectiveThinkingLevel = "low";
      providerOptions = cloneThinkingConfigForLevel(
        candidate.providerOptions,
        "low",
      );
    }

    const stepOptions: Record<string, unknown> = {
      ...baseOptions,
      providerOptions,
      maxOutputTokens:
        typeof baseOptions.maxOutputTokens === "number"
          ? Math.min(baseOptions.maxOutputTokens, candidate.maxOutputTokens)
          : candidate.maxOutputTokens,
    };

    if (candidate.omitSamplingOverrides) {
      delete stepOptions.temperature;
      delete stepOptions.topP;
      delete stepOptions.topK;
    } else if (stepOptions.temperature === undefined) {
      stepOptions.temperature = 0.2;
    }

    return { stepOptions, effectiveThinkingLevel };
  }

  function logAndRecordFailure(
    candidate: ResolvedModelTarget,
    err: unknown,
  ): {
    status: number | null;
    retryableOnce: boolean;
    codeBug: boolean;
  } {
    const status = extractHttpStatusFromError(err);
    lastStatusCode = status;
    if (isCodeBugError(err)) {
      console.error(
        JSON.stringify({
          level: "ERROR",
          category: "code_bug",
          requestId,
          provider: candidate.providerLabel,
          model: candidate.modelId,
          status,
        }),
      );
      return { status, retryableOnce: false, codeBug: true };
    }
    const cat = categorizeAiError(err, { requestId });
    console.error(
      JSON.stringify({
        level: "ERROR",
        category: cat.category,
        requestId,
        provider: candidate.providerLabel,
        model: candidate.modelId,
        status,
      }),
    );
    const cb = recordProviderFailure(
      candidate.providerLabel,
      candidate.modelId,
      status,
      options.env,
    );
    return { status, retryableOnce: cb.retryableOnce, codeBug: false };
  }

  const wrapped: V4LikeModel = {
    specificationVersion: "v4",
    provider: primary.providerLabel,
    modelId: primary.modelId,
    supportedUrls: (primary.model as unknown as V4LikeModel).supportedUrls ?? {},

    async doGenerate(baseOptions: Record<string, unknown>) {
      const ordered = orderCandidatesForStep();
      let lastError: unknown = null;

      for (let i = 0; i < ordered.length; i++) {
        const candidate = ordered[i]!;
        if (candidate.providerLabel === "vertex") {
          assertAllowedModel(candidate.modelId);
        }
        const isLast = i === ordered.length - 1;
        let retryAttempt = 0;

        if (i > 0 || candidate.modelId !== requestedModelId) {
          if (i > 0) {
            fallbackAttempts++;
            options.onFailover?.({
              fromModelId: ordered[i - 1]!.modelId,
              toModelId: candidate.modelId,
              toProvider: candidate.providerLabel,
              status: lastStatusCode,
              fallbackAttempts,
            });
          }
        }

        while (true) {
          const { stepOptions, effectiveThinkingLevel } = buildStepCallOptions(
            baseOptions,
            candidate,
          );
          try {
            const inner = candidate.model as unknown as V4LikeModel;
            const res = (await inner.doGenerate(stepOptions)) as {
              usage?: unknown;
            };
            activeModelId = candidate.modelId;
            activeProvider = candidate.providerLabel;
            activeThinkingLevel = effectiveThinkingLevel;
            usedFallback = candidate.modelId !== requestedModelId;
            lastStatusCode = 200;
            recordProviderSuccess(candidate.providerLabel, candidate.modelId);
            addUsage(candidate, res?.usage);
            return res;
          } catch (err) {
            lastError = err;
            const failure = logAndRecordFailure(candidate, err);
            if (failure.codeBug) throw err;

            const remainingMs = totalBudgetMs - (Date.now() - startedAt);
            if (
              failure.retryableOnce &&
              retryAttempt < maxRetriesPerCandidate &&
              !options.requestSignal?.aborted
            ) {
              const delayMs = computeStepBackoffMs(
                retryAttempt,
                extractRetryAfterMs(err),
                remainingMs,
                options.randomFn,
              );
              if (delayMs !== null) {
                retryAttempt++;
                options.onRetry?.({
                  provider: candidate.providerLabel,
                  modelId: candidate.modelId,
                  attempt: retryAttempt,
                  delayMs,
                  status: failure.status,
                });
                await new Promise((resolve) => setTimeout(resolve, delayMs));
                continue;
              }
            }

            if (failure.status === 429 || failure.status === 503) {
              turnCooldownKeys.add(
                `${candidate.providerLabel}:${candidate.modelId}`,
              );
              if (!isLast) {
                markModelCooldown(
                  candidate.providerLabel,
                  candidate.modelId,
                  cooldownMs,
                  failure.status,
                );
              }
            }

            if (options.requestSignal?.aborted || isLast) {
              throw err;
            }
            break;
          }
        }
      }

      throw lastError ?? new Error("All models failed for step.");
    },

    async doStream(baseOptions: Record<string, unknown>) {
      const ordered = orderCandidatesForStep();
      let lastError: unknown = null;

      for (let i = 0; i < ordered.length; i++) {
        const candidate = ordered[i]!;
        if (candidate.providerLabel === "vertex") {
          assertAllowedModel(candidate.modelId);
        }
        const isLast = i === ordered.length - 1;
        let retryAttempt = 0;

        if (i > 0) {
          fallbackAttempts++;
          options.onFailover?.({
            fromModelId: ordered[i - 1]!.modelId,
            toModelId: candidate.modelId,
            toProvider: candidate.providerLabel,
            status: lastStatusCode,
            fallbackAttempts,
          });
        }

        while (true) {
          const { stepOptions, effectiveThinkingLevel } = buildStepCallOptions(
            baseOptions,
            candidate,
          );
          try {
            const inner = candidate.model as unknown as V4LikeModel;
            const result = await inner.doStream(stepOptions);
            const reader = result.stream.getReader();
            const buffered: Array<Record<string, unknown>> = [];
            let stepError: unknown = null;
            let gotSubstantive = false;
            let doneBeforeContent = false;

            while (true) {
              const next = await reader.read();
              if (next.done) {
                doneBeforeContent = !gotSubstantive;
                break;
              }
              const part = next.value;
              if (part && part.type === "error") {
                stepError =
                  part.error instanceof Error
                    ? part.error
                    : new Error(String(part.error ?? "Model stream error"));
                break;
              }
              buffered.push(part);
              if (isSubstantiveStreamPart(part)) {
                gotSubstantive = true;
                break;
              }
            }

            if (stepError !== null) {
              await reader.cancel().catch(() => {});
              reader.releaseLock();
              throw stepError;
            }

            if (doneBeforeContent) {
              reader.releaseLock();
              throw new Error(
                `Model ${candidate.modelId} ended stream without content.`,
              );
            }

            // Commit to this candidate for the remainder of the current step
            activeModelId = candidate.modelId;
            activeProvider = candidate.providerLabel;
            activeThinkingLevel = effectiveThinkingLevel;
            usedFallback = candidate.modelId !== requestedModelId;
            lastStatusCode = 200;

            const pipedStream = new ReadableStream<Record<string, unknown>>({
              async start(controller) {
                for (const part of buffered) {
                  if (part.type === "finish") {
                    recordProviderSuccess(
                      candidate.providerLabel,
                      candidate.modelId,
                    );
                    addUsage(candidate, part.usage);
                  }
                  controller.enqueue(part);
                }
                try {
                  while (true) {
                    const next = await reader.read();
                    if (next.done) break;
                    const part = next.value;
                    if (part.type === "finish") {
                      recordProviderSuccess(
                        candidate.providerLabel,
                        candidate.modelId,
                      );
                      addUsage(candidate, part.usage);
                    } else if (part.type === "error") {
                      const errVal =
                        part.error instanceof Error
                          ? part.error
                          : new Error(String(part.error ?? "Stream error"));
                      logAndRecordFailure(candidate, errVal);
                    }
                    controller.enqueue(part);
                  }
                  controller.close();
                } catch (streamErr) {
                  logAndRecordFailure(candidate, streamErr);
                  controller.error(streamErr);
                } finally {
                  reader.releaseLock();
                }
              },
              cancel(reason) {
                return reader.cancel(reason);
              },
            });

            return {
              ...result,
              stream: pipedStream,
            };
          } catch (err) {
            lastError = err;
            const failure = logAndRecordFailure(candidate, err);
            if (failure.codeBug) throw err;

            const remainingMs = totalBudgetMs - (Date.now() - startedAt);
            if (
              failure.retryableOnce &&
              retryAttempt < maxRetriesPerCandidate &&
              !options.requestSignal?.aborted
            ) {
              const delayMs = computeStepBackoffMs(
                retryAttempt,
                extractRetryAfterMs(err),
                remainingMs,
                options.randomFn,
              );
              if (delayMs !== null) {
                retryAttempt++;
                options.onRetry?.({
                  provider: candidate.providerLabel,
                  modelId: candidate.modelId,
                  attempt: retryAttempt,
                  delayMs,
                  status: failure.status,
                });
                await new Promise((resolve) => setTimeout(resolve, delayMs));
                continue;
              }
            }

            if (failure.status === 429 || failure.status === 503) {
              turnCooldownKeys.add(
                `${candidate.providerLabel}:${candidate.modelId}`,
              );
              if (!isLast) {
                markModelCooldown(
                  candidate.providerLabel,
                  candidate.modelId,
                  cooldownMs,
                  failure.status,
                );
              }
            }

            if (options.requestSignal?.aborted || isLast) {
              throw err;
            }
            break;
          }
        }
      }

      throw lastError ?? new Error("All models failed for step.");
    },
  };

  return {
    model: wrapped,
    getSnapshot: () => ({
      requestedModelId,
      activeModelId,
      activeProvider,
      activeThinkingLevel,
      usedFallback,
      fallbackAttempts,
      lastStatusCode,
      accumulatedUsage: { ...accumulatedUsage },
    }),
  };
}
