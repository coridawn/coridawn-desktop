import {
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  generateText,
  stepCountIs,
  streamText,
  type ToolSet,
  type UIMessage,
  type UIMessageChunk,
} from "ai";
import { z } from "zod";
import {
  DEVANAGARI_REGEX,
  normalizeDictationOutput,
} from "../hinglish";
import type {
  VoiceCallTurnRecord,
  VoiceScriptPreference,
} from "../copilot-types";
import { sanitizeModelDisclosure } from "../assistant.identity";
import { sanitizeToolSlugLeakage, stripUuidsFromDelta } from "../sanitizer";
import {
  assertAllowedModel,
  FULL_STREAM_TIMEOUT_MS,
  resolveScoutModel,
  TTFT_FAILOVER_MS,
  warmVertexAuth,
  type ScoutEffortLevel,
} from "./provider";
import type { AiSdkThinkingLevel } from "../thinking-level";
import {
  categorizeAiError,
  extractRetryAfterMs,
  formatUserFacingAiError,
  sanitizeHttpHeaders,
  sanitizeHttpHeaderValue,
} from "../env-sanitize";
import {
  extractHttpStatusFromError,
  isCodeBugError,
  recordProviderFailure,
  recordProviderSuccess,
} from "./circuit-breaker";
import {
  buildFailoverChain,
  computeJitteredBackoffMs,
  estimateTurnCostInr,
  estimateTurnCostUsd,
} from "./model-router";
import { pruneCompletedToolPayloads } from "./turn-summarizer";

export interface ScoutSourceItem {
  id: string;
  title: string;
  heading: string;
  route: string;
}

export interface ScoutActionCardData {
  title: string;
  description: string;
  actionLabel: string;
  href: string;
}

export interface ScoutStreamTelemetry {
  ttftMs: number;
  totalMs: number;
  modelId: string;
  requestedModel?: string;
  provider: "vertex" | "nvidia" | "zero-llm";
  usedFallback: boolean;
  fallbackAttempts?: number;
  effortLevel?: ScoutEffortLevel;
  thinkingLevel?: AiSdkThinkingLevel;
  thinkingTokens?: number;
  totalTokens: number;
  totalSteps?: number;
  inputTokens?: number;
  cachedInputTokens?: number;
  cacheHitPct?: number;
  outputTokens?: number;
  toolPayloadChars?: number;
  backgroundCallsFired?: number;
  estimatedCostUsd?: number;
  estimatedCostInr?: number;
  sources: ScoutSourceItem[];
  actionCard?: ScoutActionCardData;
  suggestions: string[];
}

/**
 * Stateful streaming filter that removes any <think>...</think> / <reasoning>...</reasoning>
 * spans and sanitizes model disclosures while preserving leading/trailing whitespace on deltas.
 */
export function createSafeDeltaFilter() {
  let insideThink = false;
  let tagBuffer = "";

  return function push(delta: string): string {
    if (!delta) return "";
    let input = tagBuffer + delta;
    tagBuffer = "";
    let output = "";

    while (input.length > 0) {
      if (insideThink) {
        const closeMatch = /<\/\s*(?:think|thinking|reasoning)\s*>/i.exec(
          input,
        );
        if (!closeMatch) {
          // Keep tail in case closing tag spans chunk boundary
          if (input.length > 24) {
            tagBuffer = input.slice(-24);
          } else {
            tagBuffer = input;
          }
          break;
        }
        insideThink = false;
        input = input.slice(closeMatch.index + closeMatch[0].length);
      } else {
        const openMatch = /<\s*(?:think|thinking|reasoning)\s*>/i.exec(input);
        if (!openMatch) {
          // Hold potential partial '<th...' tag at end of chunk
          const lastLt = input.lastIndexOf("<");
          if (lastLt >= 0 && input.length - lastLt <= 16) {
            output += input.slice(0, lastLt);
            tagBuffer = input.slice(lastLt);
          } else {
            output += input;
          }
          break;
        }
        output += input.slice(0, openMatch.index);
        insideThink = true;
        input = input.slice(openMatch.index + openMatch[0].length);
      }
    }

    if (!output) return "";
    return sanitizeToolSlugLeakage(
      stripUuidsFromDelta(sanitizeModelDisclosure(output)),
    );
  };
}

export interface StreamScoutWithFailoverOptions {
  uiMessages: UIMessage[];
  system: string;
  tools: ToolSet;
  tier: "lite" | "fast" | "smart" | "audit";
  effortLevel?: ScoutEffortLevel;
  thinkingLevel?: AiSdkThinkingLevel;
  requestSignal?: AbortSignal;
  totalTimeoutMs?: number;
  chatTitle?: string;
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
  /** Initial count of background LLM calls already triggered for this turn (e.g. summarizer). */
  initialBackgroundCallsFired?: number;
  getBackgroundCallsFired?: () => number;
  metadataContext: {
    sources: ScoutSourceItem[];
    actionCard?: ScoutActionCardData;
    suggestions: string[];
  };
  onBeforeFinish?: (summary: {
    text: string;
    telemetry: ScoutStreamTelemetry;
  }) => Promise<void> | void;
  onComplete?: (summary: {
    text: string;
    telemetry: ScoutStreamTelemetry;
  }) => Promise<void> | void;
}

export type ScoutUiStreamWriter = Parameters<
  Parameters<typeof createUIMessageStream>[0]["execute"]
>[0]["writer"];

/**
 * Races a promise against a deadline without leaking hanging tool/DB calls.
 */
export async function withStepTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  timeoutMessage = "Operation timed out",
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(timeoutMessage)), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Streams a model turn with Vertex->fallback failover into an already-open UIMessageStream writer.
 * Allows `/api/assistant/chat` to flush headers immediately and recover seamlessly from ADK timeouts.
 */
const MAX_SCOUT_TOOL_STEPS = 6;
const MAX_SCOUT_INPUT_TOKENS_PER_TURN = 30_000;

export async function streamScoutModelFailoverToWriter(
  writer: ScoutUiStreamWriter,
  options: StreamScoutWithFailoverOptions & {
    requestId?: string;
    startedAt?: number;
    headerAlreadyStarted?: boolean;
  },
): Promise<{
  text: string;
  telemetry: ScoutStreamTelemetry;
  succeeded: boolean;
}> {
  const startedAt = options.startedAt ?? Date.now();
  const requestId =
    options.requestId ??
    `req_${crypto.randomUUID().replace(/-/g, "").slice(0, 8)}`;
  const streamBudgetMs = Math.max(
    5_000,
    options.totalTimeoutMs ?? FULL_STREAM_TIMEOUT_MS,
  );

  const prunedUiMessages = pruneCompletedToolPayloads(options.uiMessages);
  const modelMessages = await convertToModelMessages(prunedUiMessages, {
    tools: options.tools,
  });

  const enableThoughts =
    options.effortLevel === "smart" ||
    options.tier === "smart" ||
    options.tier === "audit";
  const candidates = await buildFailoverChain(options.tier, {
    enableThoughts,
    thinkingLevel: options.thinkingLevel,
    env: options.env,
    fetchImpl: options.fetchImpl,
  });

  if (candidates.length === 0) {
    console.error(
      JSON.stringify({
        level: "ERROR",
        category: "not_configured",
        requestId,
        provider: null,
        model: null,
        status: null,
      }),
    );
    throw new Error(
      formatUserFacingAiError(new Error("No AI provider is configured."), {
        requestId,
      }),
    );
  }

  let ttftMs = -1;
  let totalTokens = 0;
  let totalSteps = 0;
  let inputTokens = 0;
  let cachedInputTokens = 0;
  let outputTokens = 0;
  let thinkingTokens = 0;
  let toolPayloadChars = 0;
  let repairCallsFired = 0;
  let cumulativeStepInputTokens = 0;
  let inputBudgetWarned = false;
  let fullText = "";
  const requestedModelId = candidates[0]!.modelId;
  let activeModelId = requestedModelId;
  let activeProvider: "vertex" | "nvidia" = candidates[0]!.providerLabel;
  let activeThinkingLevel: AiSdkThinkingLevel | undefined =
    candidates[0]?.thinkingLevel;
  let usedFallback = false;
  let fallbackAttempts = 0;
  let lastStatusCode: number | null = 200;

  if (!options.headerAlreadyStarted) {
    writer.write({ type: "start" });

    if (options.chatTitle) {
      writer.write({
        type: "data-scout-title",
        data: { title: options.chatTitle },
      });
    }

    for (const src of options.metadataContext.sources) {
      writer.write({
        type: "source-url",
        sourceId: src.id,
        url: src.route,
        title: `${src.title} · ${src.heading}`,
      });
    }

    if (options.metadataContext.actionCard) {
      writer.write({
        type: "data-scout-action",
        data: options.metadataContext.actionCard,
      });
    }
  }

  let succeeded = false;
  let lastError: unknown = null;

  for (let i = 0; i < candidates.length; i++) {
    const candidate = candidates[i]!;
    const isLast = i === candidates.length - 1;
    let transientRetryAttempt = 0;

    if (i > 0) {
      fallbackAttempts++;
      writer.write({
        type: "data-scout-progress",
        data: { label: "Switching to available AI capacity…" },
      });
    }

    attemptLoop: while (true) {
      const attemptAbort = new AbortController();
      const onExternalAbort = () => attemptAbort.abort();
      options.requestSignal?.addEventListener("abort", onExternalAbort);

      const attemptStartedAt = Date.now();
      const remainingBudgetMs = Math.max(
        2_000,
        streamBudgetMs - (attemptStartedAt - startedAt),
      );
      const totalTimer = setTimeout(
        () => attemptAbort.abort(),
        remainingBudgetMs,
      );

      let capturedStreamError: unknown = null;

      try {
        if (candidate.providerLabel === "vertex") {
          assertAllowedModel(candidate.modelId);
        }
        const result = streamText({
          model: candidate.model,
          system: options.system,
          messages: modelMessages,
          tools: options.tools,
          stopWhen: [
            stepCountIs(MAX_SCOUT_TOOL_STEPS),
            ({ steps }) => {
              const cumIn = steps.reduce(
                (acc, s) => acc + (s.usage?.inputTokens ?? 0),
                0,
              );
              return cumIn > MAX_SCOUT_INPUT_TOKENS_PER_TURN;
            },
          ],
          ...(candidate.omitSamplingOverrides ? {} : { temperature: 0.2 }),
          maxOutputTokens: candidate.maxOutputTokens,
          maxRetries: 0,
          abortSignal: attemptAbort.signal,
          providerOptions: candidate.providerOptions as never,
          onStepFinish: ({ usage: stepUsage, toolResults }) => {
            totalSteps++;
            if (Array.isArray(toolResults)) {
              for (const tr of toolResults) {
                try {
                  toolPayloadChars += JSON.stringify(
                    (tr as { output?: unknown }).output ?? "",
                  ).length;
                } catch {
                  // Ignore circular payloads
                }
              }
            }
            const stepIn = stepUsage?.inputTokens ?? 0;
            cumulativeStepInputTokens += stepIn;
            if (
              !inputBudgetWarned &&
              (cumulativeStepInputTokens > MAX_SCOUT_INPUT_TOKENS_PER_TURN ||
                totalSteps >= MAX_SCOUT_TOOL_STEPS)
            ) {
              inputBudgetWarned = true;
              console.warn(
                JSON.stringify({
                  level: "WARN",
                  event: "input_token_circuit_breaker",
                  requestId,
                  resolvedModel: candidate.modelId,
                  totalSteps,
                  cumulativeInputTokens: cumulativeStepInputTokens,
                  thresholdTokens: MAX_SCOUT_INPUT_TOKENS_PER_TURN,
                  maxSteps: MAX_SCOUT_TOOL_STEPS,
                }),
              );
            }
          },
          onError: ({ error }) => {
            capturedStreamError = error;
          },
          experimental_repairToolCall: async ({
            toolCall,
            inputSchema,
            error,
          }) => {
            const targetTool = options.tools[toolCall.toolName];
            if (!targetTool) return null;
            try {
              if (candidate.providerLabel === "vertex") {
                assertAllowedModel(candidate.modelId);
              }
              repairCallsFired++;
              const repaired = await generateText({
                model: candidate.model,
                maxOutputTokens: 512,
                providerOptions: candidate.providerOptions as never,
                system:
                  "Fix the JSON arguments for the tool call so it strictly satisfies the schema and validation error. Return ONLY valid JSON matching the schema.",
                prompt: `Tool: ${toolCall.toolName}\nInvalid input: ${toolCall.input}\nError: ${error.message}\nJSON Schema: ${JSON.stringify(inputSchema({ toolName: toolCall.toolName }))}`,
              });
              const cleanedJson = repaired.text
                .trim()
                .replace(/^```(?:json)?\s*/i, "")
                .replace(/\s*```$/i, "");
              JSON.parse(cleanedJson);
              return {
                type: "tool-call" as const,
                toolCallId: toolCall.toolCallId,
                toolName: toolCall.toolName,
                input: cleanedJson,
              };
            } catch {
              return null;
            }
          },
        });

        const rawStream = result.toUIMessageStream({
          sendReasoning: enableThoughts,
          sendSources: false,
        });
        const reader = rawStream.getReader();
        const sanitizeDelta = createSafeDeltaFilter();

        let hasEmittedModelContent = false;
        let failedBeforeContent = false;
        let shouldRetrySameCandidate = false;
        let abortFallbackOnCodeBug = false;
        const bufferedHeaderChunks: UIMessageChunk[] = [];

        const flushHeaders = () => {
          for (const header of bufferedHeaderChunks) {
            if (header.type === "start") {
              continue;
            }
            writer.write(header);
          }
          bufferedHeaderChunks.length = 0;
        };

        const handleChunk = (chunk: UIMessageChunk) => {
          if (chunk.type === "start") {
            return;
          }
          if (
            chunk.type === "reasoning-start" ||
            chunk.type === "reasoning-delta" ||
            chunk.type === "reasoning-end"
          ) {
            if (!enableThoughts) return;
            if (!hasEmittedModelContent) {
              hasEmittedModelContent = true;
              activeModelId = candidate.modelId;
              activeProvider = candidate.providerLabel;
              activeThinkingLevel = candidate.thinkingLevel;
              usedFallback = i > 0;
              flushHeaders();
            }
            if (ttftMs === -1) ttftMs = Date.now() - startedAt;
            if (chunk.type === "reasoning-delta") {
              const safeThought = stripUuidsFromDelta(
                sanitizeModelDisclosure(chunk.delta),
              );
              if (!safeThought) return;
              writer.write({ ...chunk, delta: safeThought });
            } else {
              writer.write(chunk);
            }
            return;
          }
          if (chunk.type === "finish") {
            return;
          }
          if (chunk.type === "error") {
            const rawErr =
              typeof (chunk as { errorText?: unknown }).errorText === "string"
                ? (chunk as { errorText: string }).errorText
                : "Model stream error";
            const actualErr = capturedStreamError ?? new Error(rawErr);
            lastError = actualErr;
            const status = extractHttpStatusFromError(actualErr);
            lastStatusCode = status;
            if (isCodeBugError(actualErr)) {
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
              abortFallbackOnCodeBug = true;
              failedBeforeContent = true;
              return;
            }
            const cat = categorizeAiError(actualErr, { requestId });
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
            if (!hasEmittedModelContent) {
              if (
                cb.retryableOnce &&
                transientRetryAttempt < 2 &&
                !options.requestSignal?.aborted
              ) {
                shouldRetrySameCandidate = true;
                failedBeforeContent = true;
                return;
              }
              if (!isLast) {
                failedBeforeContent = true;
                return;
              }
            }
            flushHeaders();
            writer.write({
              type: "error",
              errorText: formatUserFacingAiError(actualErr, { requestId }),
            });
            return;
          }

          const isRealContent =
            chunk.type === "text-delta" ||
            chunk.type === "tool-input-start" ||
            chunk.type === "tool-input-available" ||
            chunk.type === "tool-output-available";

          if (chunk.type === "text-delta") {
            const safe = sanitizeDelta(chunk.delta);
            if (!safe) return;
            if (!hasEmittedModelContent) {
              hasEmittedModelContent = true;
              activeModelId = candidate.modelId;
              activeProvider = candidate.providerLabel;
              activeThinkingLevel = candidate.thinkingLevel;
              usedFallback = i > 0;
              flushHeaders();
            }
            if (ttftMs === -1) ttftMs = Date.now() - startedAt;
            fullText += safe;
            writer.write({ ...chunk, delta: safe });
            return;
          }

          if (isRealContent) {
            if (!hasEmittedModelContent) {
              hasEmittedModelContent = true;
              activeModelId = candidate.modelId;
              activeProvider = candidate.providerLabel;
              activeThinkingLevel = candidate.thinkingLevel;
              usedFallback = i > 0;
              flushHeaders();
            }
            if (ttftMs === -1) ttftMs = Date.now() - startedAt;
            writer.write(chunk);

            if (chunk.type === "tool-output-available") {
              const payload = chunk.output as
                Record<string, unknown> | undefined;
              if (payload && typeof payload === "object") {
                if (payload.kind === "todo_plan") {
                  writer.write({ type: "data-scout-todo", data: payload });
                } else if (payload.kind === "clarifying_question") {
                  writer.write({
                    type: "data-scout-clarification",
                    data: payload,
                  });
                } else if (payload.kind === "staged_workspace_change") {
                  writer.write({
                    type: "data-scout-staged-change",
                    data: payload,
                  });
                } else if (payload.kind === "staged_workspace_update") {
                  writer.write({
                    type: "data-scout-staged-update",
                    data: payload,
                  });
                }
              }
            }
            return;
          }

          if (!hasEmittedModelContent) {
            bufferedHeaderChunks.push(chunk);
            return;
          }
          writer.write(chunk);
        };

        while (true) {
          const readNext =
            !hasEmittedModelContent && !isLast
              ? (() => {
                  const remainingFailoverMs = Math.max(
                    1,
                    TTFT_FAILOVER_MS - (Date.now() - attemptStartedAt),
                  );
                  return Promise.race([
                    reader.read(),
                    new Promise<{
                      value: undefined;
                      done: true;
                      timedOut: true;
                    }>((resolve) =>
                      setTimeout(
                        () =>
                          resolve({
                            value: undefined,
                            done: true,
                            timedOut: true,
                          }),
                        remainingFailoverMs,
                      ),
                    ),
                  ]);
                })()
              : reader.read();

          const next = await readNext;
          if ((next as { timedOut?: boolean }).timedOut) {
            failedBeforeContent = true;
            attemptAbort.abort();
            reader.releaseLock();
            break;
          }
          if (next.done) break;
          if (next.value) {
            handleChunk(next.value);
            if (failedBeforeContent) {
              attemptAbort.abort();
              reader.releaseLock();
              break;
            }
          }
        }

        if (abortFallbackOnCodeBug) {
          succeeded = false;
          break;
        }

        if (shouldRetrySameCandidate && !options.requestSignal?.aborted) {
          const delayMs = computeJitteredBackoffMs(
            transientRetryAttempt,
            extractRetryAfterMs(lastError),
            streamBudgetMs - (Date.now() - startedAt),
          );
          if (delayMs !== null) {
            transientRetryAttempt++;
            writer.write({
              type: "data-scout-progress",
              data: { label: "High demand — retrying seamlessly…" },
            });
            await new Promise((resolve) => setTimeout(resolve, delayMs));
            continue attemptLoop;
          }
        }

        if ((failedBeforeContent || !hasEmittedModelContent) && !isLast) {
          break attemptLoop;
        }

        try {
          const usage = (await result.totalUsage) as
            | {
                inputTokens?: number;
                outputTokens?: number;
                totalTokens?: number;
                cachedInputTokens?: number;
                reasoningTokens?: number;
                inputTokenDetails?: { cacheReadTokens?: number };
                outputTokenDetails?: { reasoningTokens?: number };
              }
            | undefined;
          inputTokens = usage?.inputTokens ?? 0;
          outputTokens = usage?.outputTokens ?? 0;
          totalTokens = usage?.totalTokens ?? inputTokens + outputTokens;
          cachedInputTokens =
            usage?.inputTokenDetails?.cacheReadTokens ??
            usage?.cachedInputTokens ??
            0;
          thinkingTokens =
            usage?.outputTokenDetails?.reasoningTokens ??
            usage?.reasoningTokens ??
            0;
          if (cachedInputTokens === 0 || thinkingTokens === 0) {
            try {
              const meta = (await result.providerMetadata) as
                | {
                    vertex?: {
                      cachedContentTokenCount?: number;
                      usageMetadata?: {
                        cachedContentTokenCount?: number;
                        thoughtsTokenCount?: number;
                      };
                    };
                    google?: {
                      cachedContentTokenCount?: number;
                      usageMetadata?: {
                        cachedContentTokenCount?: number;
                        thoughtsTokenCount?: number;
                      };
                    };
                  }
                | undefined;
              if (cachedInputTokens === 0) {
                cachedInputTokens =
                  meta?.vertex?.usageMetadata?.cachedContentTokenCount ??
                  meta?.vertex?.cachedContentTokenCount ??
                  meta?.google?.usageMetadata?.cachedContentTokenCount ??
                  meta?.google?.cachedContentTokenCount ??
                  0;
              }
              if (thinkingTokens === 0) {
                thinkingTokens =
                  meta?.vertex?.usageMetadata?.thoughtsTokenCount ??
                  meta?.google?.usageMetadata?.thoughtsTokenCount ??
                  0;
              }
            } catch {
              // Ignore metadata extraction failures
            }
          }
        } catch {
          totalTokens = 0;
        }

        succeeded = hasEmittedModelContent;
        if (succeeded) {
          lastStatusCode = 200;
          activeThinkingLevel = candidate.thinkingLevel;
          recordProviderSuccess(candidate.providerLabel, candidate.modelId);
        }
        break;
      } catch (err) {
        lastError = err;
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
          throw err;
        }
        const cb = recordProviderFailure(
          candidate.providerLabel,
          candidate.modelId,
          status,
          options.env,
        );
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
        if (
          cb.retryableOnce &&
          transientRetryAttempt < 2 &&
          !options.requestSignal?.aborted
        ) {
          const delayMs = computeJitteredBackoffMs(
            transientRetryAttempt,
            extractRetryAfterMs(err),
            streamBudgetMs - (Date.now() - startedAt),
          );
          if (delayMs !== null) {
            transientRetryAttempt++;
            writer.write({
              type: "data-scout-progress",
              data: { label: "High demand — retrying seamlessly…" },
            });
            await new Promise((resolve) => setTimeout(resolve, delayMs));
            continue attemptLoop;
          }
        }
        if (options.requestSignal?.aborted || isLast) {
          throw err;
        }
        break attemptLoop;
      } finally {
        clearTimeout(totalTimer);
        options.requestSignal?.removeEventListener("abort", onExternalAbort);
      }
    }
    if (succeeded || (lastError !== null && isCodeBugError(lastError))) {
      break;
    }
  }

  if (!succeeded) {
    const finalErr =
      lastError ??
      new Error("AI response timed out before any content was generated.");
    writer.write({
      type: "error",
      errorText: formatUserFacingAiError(finalErr, { requestId }),
    });
  }

  const totalMs = Date.now() - startedAt;
  if (ttftMs === -1) ttftMs = totalMs;
  const cacheHitPct =
    inputTokens > 0
      ? Math.round((cachedInputTokens / inputTokens) * 1000) / 10
      : 0;
  const estimatedCostUsd = estimateTurnCostUsd(activeModelId, {
    inputTokens,
    cachedInputTokens,
    outputTokens,
  });
  const estimatedCostInr = estimateTurnCostInr(estimatedCostUsd);

  const telemetry: ScoutStreamTelemetry = {
    ttftMs,
    totalMs,
    modelId: activeModelId,
    requestedModel: requestedModelId,
    provider: activeProvider,
    usedFallback,
    fallbackAttempts,
    effortLevel: options.effortLevel,
    thinkingLevel: activeThinkingLevel,
    thinkingTokens,
    totalTokens,
    totalSteps,
    inputTokens,
    cachedInputTokens,
    cacheHitPct,
    outputTokens,
    toolPayloadChars,
    backgroundCallsFired:
      (options.initialBackgroundCallsFired ?? 0) + repairCallsFired,
    estimatedCostUsd,
    estimatedCostInr,
    sources: options.metadataContext.sources,
    actionCard: options.metadataContext.actionCard,
    suggestions: options.metadataContext.suggestions,
  };

  await options.onBeforeFinish?.({ text: fullText, telemetry });

  const backgroundCallsFired =
    (options.getBackgroundCallsFired?.() ??
      options.initialBackgroundCallsFired ??
      0) + repairCallsFired;
  telemetry.backgroundCallsFired = backgroundCallsFired;

  console.info(
    JSON.stringify({
      level: "INFO",
      event: "scout_turn_complete",
      requestId,
      totalSteps,
      model: activeModelId,
      requestedModel: requestedModelId,
      resolvedModel: activeModelId,
      thinkingLevel: activeThinkingLevel ?? null,
      fallbackAttempts,
      statusCode: lastStatusCode,
      ttftMs,
      totalMs,
      inputTokens,
      cachedInputTokens,
      cacheHitPct,
      outputTokens,
      thinkingTokens,
      toolPayloadChars,
      backgroundCallsFired,
      estimatedCostUsd,
      estimatedCostInr,
    }),
  );

  if (process.env.NODE_ENV === "development") {
    console.table([
      {
        requestId,
        totalSteps,
        model: activeModelId,
        thinkingLevel: activeThinkingLevel ?? "default",
        inputTokens,
        cachedInputTokens,
        cacheHitPct,
        outputTokens,
        thinkingTokens,
        toolPayloadChars,
        backgroundCallsFired,
        estimatedCostInr,
      },
    ]);
  }

  writer.write({
    type: "finish",
    messageMetadata: telemetry,
  });

  await options.onComplete?.({ text: fullText, telemetry });

  return { text: fullText, telemetry, succeeded };
}

/**
 * Executes a streaming AI SDK UIMessage turn with 4s TTFT failover from Vertex AI
 * to NVIDIA NIM, strict suppression of reasoning leakage, and 45s full-answer budget.
 */
export function createScoutFailoverUiStream(
  options: StreamScoutWithFailoverOptions,
) {
  void warmVertexAuth();
  const startedAt = Date.now();
  const requestId = `req_${crypto.randomUUID().replace(/-/g, "").slice(0, 8)}`;

  return createUIMessageStream({
    originalMessages: options.uiMessages,
    onError: (err) => formatUserFacingAiError(err, { requestId }),
    execute: async ({ writer }) => {
      await streamScoutModelFailoverToWriter(writer, {
        ...options,
        requestId,
        startedAt,
      });
    },
  });
}

export const SCOUT_TRANSCRIPTION_SYSTEM_PROMPT = `
You are an ultra-accurate speech-to-text transcriber and prompt formatter for Coridawn, an Indian accounting, GST, and ERP desktop app.

STRICT RULES:
1. Script policy (CRITICAL):
   - If the user speaks English, output clean, natural English.
   - If the user speaks Hindi or a Hindi-English mix (Hinglish), ALWAYS output clean, natural **Hinglish in Roman (Latin) script** (e.g., "Is mahine ka net GST payable aur GSTR-2B ITC summary dikhao"). NEVER output Devanagari script unless explicitScript === "devanagari".
   - Preserve Indian business/accounting vocabulary accurately: GST, GSTR-1, GSTR-2B, GSTR-3B, ITC, HSN, SAC, CGST, SGST, IGST, TDS, TCS, P&L, COGS, Cost Centre, Profit Centre, ledger, voucher, party, godown, challan, e-Invoice, e-Way Bill, lakh, crore, ₹.
2. Sentence formation & prompt structuring:
   - Fix punctuation, capitalization, and run-on speech into clear, concise, actionable prompt sentences.
   - Remove spoken fillers ("umm", "uh", "actually", "matlab", "haan toh") and repeated false starts/stutters (e.g. "Can you help me with that? Can you help me with new item creation" -> "Can you help me create a new item?").
   - Preserve exact numbers, dates, party names, invoice numbers, and SKUs verbatim — NEVER invent or alter figures or facts.
3. Return strict JSON matching { "transcript": string, "detectedLanguage": string, "confidence": number, "hadDevanagariConverted": boolean }.
`.trim();

const TRANSCRIPTION_JSON_SCHEMA = z.object({
  transcript: z.string(),
  detectedLanguage: z.string().default("en-IN"),
  confidence: z.number().min(0).max(1).default(0.9),
  hadDevanagariConverted: z.boolean().default(false),
});

export interface ScoutTranscribeResult {
  transcript: string;
  detectedLanguage: string;
  confidence: number;
  hadDevanagariConverted: boolean;
  modelId: string;
}

function parseJsonFromModelText<T>(
  raw: string,
  schema: z.ZodType<T>,
): T | null {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
  try {
    return schema.parse(JSON.parse(cleaned));
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start !== -1 && end > start) {
      try {
        return schema.parse(JSON.parse(cleaned.slice(start, end + 1)));
      } catch {
        return null;
      }
    }
    return null;
  }
}

/**
 * Cost-optimized, Hinglish-first speech transcriber & prompt structurer:
 * - Tries low-cost `lite` model (`gemini-3.5-flash-lite`) first with denoised audio + live interim hint
 * - Falls back to `fast` (`gemini-3.8-flash`) if needed
 * - Enforces Roman-script Hinglish by default for Hindi/Hinglish speech
 * - Safely falls back to deterministic `normalizeDictationOutput(interimHint)` on offline/provider gaps
 */
export async function transcribeAudioWithScout(input: {
  audioBytes?: Uint8Array | null;
  mimeType?: string;
  language?: string;
  vocabularyHints?: string[];
  interimHint?: string;
  scriptPreference?: VoiceScriptPreference;
  pageContextTitle?: string;
}): Promise<ScoutTranscribeResult> {
  const scriptPreference: VoiceScriptPreference =
    input.scriptPreference ?? "hinglish";
  const interimClean = (input.interimHint ?? "").trim();

  const baseTerms = [
    "GST",
    "GSTR-1",
    "GSTR-2B",
    "GSTR-3B",
    "ITC",
    "HSN",
    "SAC",
    "CGST",
    "SGST",
    "IGST",
    "TDS",
    "TCS",
    "COGS",
    "P&L",
    "Cost Centre",
    "Profit Centre",
    "Tally",
    "godown",
    "sundries",
    "challan",
    "lakh",
    "crore",
  ];
  const mergedVocab = [...baseTerms, ...(input.vocabularyHints ?? [])]
    .slice(0, 35)
    .join(", ");

  const hasAudio = Boolean(input.audioBytes && input.audioBytes.byteLength > 200);
  const promptText = [
    `explicitScript: ${scriptPreference}`,
    input.language ? `browserLocale: ${input.language}` : null,
    input.pageContextTitle
      ? `activeScreen: ${input.pageContextTitle}`
      : null,
    interimClean ? `liveInterimDraft: ${JSON.stringify(interimClean)}` : null,
    `domainVocabulary: ${mergedVocab}`,
    hasAudio
      ? "Listen carefully to the audio (and compare with liveInterimDraft if present). Ignore fan/AC/traffic noise and return JSON."
      : "Clean and structure liveInterimDraft into JSON without inventing any new facts or numbers.",
  ]
    .filter(Boolean)
    .join("\n");

  const candidateTiers: Array<"lite" | "fast"> = ["lite", "fast"];
  for (const tier of candidateTiers) {
    const resolved = await resolveScoutModel(tier, undefined, {
      workload: "autofill",
    }).catch(() => null);
    if (!resolved) continue;

    // Only pass audio bytes when Vertex multimodal audio is supported; otherwise refine interim text on lite
    const canAttachAudio =
      hasAudio && resolved.providerLabel === "vertex" && input.audioBytes;
    if (!canAttachAudio && !interimClean) continue;

    try {
      const contentParts: Array<
        | { type: "text"; text: string }
        | { type: "file"; data: Uint8Array; mediaType: string }
      > = [{ type: "text", text: promptText }];
      if (canAttachAudio && input.audioBytes) {
        contentParts.push({
          type: "file",
          data: input.audioBytes,
          mediaType: input.mimeType || "audio/webm",
        });
      }

      const res = await generateText({
        model: resolved.model,
        system: SCOUT_TRANSCRIPTION_SYSTEM_PROMPT,
        providerOptions: resolved.providerOptions as never,
        maxOutputTokens: 512,
        messages: [{ role: "user", content: contentParts }],
      });

      const parsed = parseJsonFromModelText(res.text, TRANSCRIPTION_JSON_SCHEMA);
      const candidateText = parsed?.transcript?.trim() || res.text.trim();
      if (candidateText) {
        const hadDevaBefore = DEVANAGARI_REGEX.test(candidateText);
        const normalized = normalizeDictationOutput(
          candidateText,
          scriptPreference,
        );
        return {
          transcript: normalized,
          detectedLanguage:
            parsed?.detectedLanguage ?? (input.language || "en-IN"),
          confidence: parsed?.confidence ?? 0.92,
          hadDevanagariConverted:
            Boolean(parsed?.hadDevanagariConverted) ||
            (scriptPreference !== "devanagari" && hadDevaBefore),
          modelId: resolved.modelId,
        };
      }
    } catch {
      // Fall through to next cost tier or deterministic normalizer
    }
  }

  const fallbackText = normalizeDictationOutput(interimClean, scriptPreference);
  return {
    transcript: fallbackText,
    detectedLanguage: input.language || "en-IN",
    confidence: fallbackText ? 0.72 : 0,
    hadDevanagariConverted:
      scriptPreference !== "devanagari" && DEVANAGARI_REGEX.test(interimClean),
    modelId: "local-dictation-normalizer",
  };
}

/** Creates an instant (<10ms) AI SDK UIMessage Response for zero-LLM intent hits. */
export function createZeroLlmScoutResponse(input: {
  uiMessages: UIMessage[];
  text: string;
  actionCard?: ScoutActionCardData;
  suggestions: string[];
  elapsedMs: number;
  chatId?: string;
  chatTitle?: string;
  onComplete?: () => Promise<void> | void;
}): Response {
  const t0 = Date.now();
  const stream = createUIMessageStream({
    originalMessages: input.uiMessages,
    execute: async ({ writer }) => {
      const partId = "zero-llm-text";
      if (input.actionCard) {
        writer.write({
          type: "data-scout-action",
          data: input.actionCard,
        });
      }
      writer.write({ type: "text-start", id: partId });
      writer.write({ type: "text-delta", id: partId, delta: input.text });
      writer.write({ type: "text-end", id: partId });

      const totalMs = Math.max(
        1,
        Date.now() - t0 + Math.round(input.elapsedMs),
      );
      const telemetry: ScoutStreamTelemetry = {
        ttftMs: totalMs,
        totalMs,
        modelId: "zero-llm-router",
        provider: "zero-llm",
        usedFallback: false,
        totalTokens: 0,
        sources: [],
        actionCard: input.actionCard,
        suggestions: input.suggestions,
      };
      writer.write({ type: "finish", messageMetadata: telemetry });
      await input.onComplete?.();
    },
  });

  const safeChatId = input.chatId ? sanitizeHttpHeaderValue(input.chatId) : "";
  const safeChatTitle = input.chatTitle
    ? sanitizeHttpHeaderValue(input.chatTitle)
    : "";

  return createUIMessageStreamResponse({
    stream,
    headers: sanitizeHttpHeaders({
      "Cache-Control": "no-cache, no-transform",
      ...(safeChatId ? { "X-Scout-Chat-Id": safeChatId } : {}),
      ...(safeChatTitle ? { "X-Scout-Chat-Title": safeChatTitle } : {}),
    }),
  });
}

export function toScoutUiMessageResponse(
  stream: ReadableStream<UIMessageChunk>,
  options?: { chatId?: string; chatTitle?: string },
): Response {
  const safeChatId = options?.chatId
    ? sanitizeHttpHeaderValue(options.chatId)
    : "";
  const safeChatTitle = options?.chatTitle
    ? sanitizeHttpHeaderValue(options.chatTitle)
    : "";

  return createUIMessageStreamResponse({
    stream,
    headers: sanitizeHttpHeaders({
      "Cache-Control": "no-cache, no-transform",
      ...(safeChatId ? { "X-Scout-Chat-Id": safeChatId } : {}),
      ...(safeChatTitle ? { "X-Scout-Chat-Title": safeChatTitle } : {}),
    }),
  });
}

export interface ScoutVoiceCallTurnInput {
  userText: string;
  history?: VoiceCallTurnRecord[];
  tools: ToolSet;
  pageContextSummary?: string;
  scriptPreference?: VoiceScriptPreference;
  detectedLanguage?: string;
}

export interface ScoutVoiceCallTurnResult {
  assistantSpokenText: string;
  captionText: string;
  navigateTo: string | null;
  toolsUsed: string[];
  hadWriteRequest: boolean;
  modelId: string;
  totalTokens: number;
}

const VOICE_WRITE_INTENT_RE =
  /\b(create|make|add|post|edit|update|delete|remove|banao|bana\s*do|daal\s*do|record)\b.*\b(invoice|bill|voucher|receipt|payment|journal|credit\s*note|debit\s*note|item|product|party|customer|supplier|vendor|ledger)\b/i;

/**
 * Cost-efficient conversational Voice Call turn engine (strictly read-only + navigation).
 * Runs fast/lite Gemini tier with tight output cap for brisk spoken answers.
 */
export async function runScoutVoiceCallTurn(
  input: ScoutVoiceCallTurnInput,
): Promise<ScoutVoiceCallTurnResult> {
  const scriptPref: VoiceScriptPreference =
    input.scriptPreference ?? "hinglish";
  const hadWriteRequest = VOICE_WRITE_INTENT_RE.test(input.userText);

  const systemPrompt = [
    "You are Coridawn Scout in real-time Voice Call mode for an Indian small-business accounting app.",
    "STRICT SCOPE RULE: Voice Call mode is ONLY for live books summaries, ledger/GST/stock lookups, Cost & Profit Centre analysis, and screen navigation.",
    "You MUST NEVER claim to create, edit, or post vouchers, items, parties, or ledger entries in Voice Call mode.",
    "If the user asks to create, edit, stage, or post something, respond warmly in their spoken language: tell them that creating or editing entries isn't available in Voice Call mode, and guide them to switch to text chat where Scout prepares safe drafts.",
    "CONVERSATIONAL STYLE (CRITICAL):",
    "- Speak in concise, natural sentences (2 to 4 short sentences max) suitable for listening aloud.",
    "- Never speak markdown tables, bullet asterisks, backticks, code fences, or raw UUIDs aloud.",
    "- Match the user's language naturally (English for English, Hindi/Hinglish for Hindi/Hinglish, or Indian regional language if spoken).",
    scriptPref === "devanagari"
      ? "- For Hindi replies, you may use Devanagari script."
      : "- SCRIPT RULE: When replying in Hindi or Hinglish, ALWAYS write captions in natural Roman-script Hinglish (never Devanagari).",
    input.pageContextSummary
      ? `Current workspace screen: ${input.pageContextSummary}`
      : null,
  ]
    .filter(Boolean)
    .join("\n");

  const historyMessages = (input.history ?? []).slice(-8).map((turn) => ({
    role: turn.role,
    content: turn.text,
  }));

  const target =
    (await resolveScoutModel("fast", undefined, {
      thinkingLevel: "LOW",
      enableThoughts: false,
      workload: "copilot",
    }).catch(() => null)) ??
    (await resolveScoutModel("lite", undefined, {
      thinkingLevel: "MINIMAL",
      enableThoughts: false,
      workload: "autofill",
    }).catch(() => null));

  if (!target) {
    const fallbackReply = hadWriteRequest
      ? "Voice mode mein naya voucher ya master banana available nahi hai. Kripya text chat par switch karein taaki main safe draft bana sakun."
      : "Abhi AI voice service temporarily connect nahi ho pa rahi hai. Kripya ek moment baad phir try karein.";
    return {
      assistantSpokenText: fallbackReply,
      captionText: normalizeDictationOutput(fallbackReply, scriptPref),
      navigateTo: null,
      toolsUsed: [],
      hadWriteRequest,
      modelId: "local-voice-fallback",
      totalTokens: 0,
    };
  }

  const res = await generateText({
    model: target.model,
    system: systemPrompt,
    tools: input.tools,
    stopWhen: stepCountIs(4),
    providerOptions: target.providerOptions as never,
    maxOutputTokens: 450,
    messages: [...historyMessages, { role: "user", content: input.userText }],
  });

  const toolsUsed: string[] = [];
  let navigateTo: string | null = null;
  for (const step of res.steps ?? []) {
    for (const tc of step.toolCalls ?? []) {
      toolsUsed.push(tc.toolName);
    }
    for (const tr of step.toolResults ?? []) {
      const out = tr.output as Record<string, unknown> | undefined;
      if (
        out &&
        typeof out === "object" &&
        out.kind === "navigation_action" &&
        typeof out.href === "string"
      ) {
        navigateTo = out.href;
      }
    }
  }

  const cleanedSpoken = sanitizeModelDisclosure(
    stripUuidsFromDelta(sanitizeToolSlugLeakage(res.text || "")),
  )
    .replace(/[*_`#]+/g, "")
    .replace(/\s+/g, " ")
    .trim();

  const finalSpoken =
    cleanedSpoken ||
    "Main aapki books check kar raha tha, kya aap apna sawaal dobara bol sakte hain?";
  const captionText =
    scriptPref === "devanagari"
      ? finalSpoken
      : normalizeDictationOutput(finalSpoken, scriptPref);

  return {
    assistantSpokenText: captionText,
    captionText,
    navigateTo,
    toolsUsed: Array.from(new Set(toolsUsed)),
    hadWriteRequest,
    modelId: target.modelId,
    totalTokens: res.usage?.totalTokens ?? 0,
  };
}

const VOICE_SUMMARY_SCHEMA = z.object({
  title: z.string(),
  summary: z.string(),
  topics: z.array(z.string()).default([]),
});

/**
 * Summarizes a completed Scout Voice Call via ultra-low-cost `lite` model into a
 * concise Roman-Hinglish/English thread card saved to chat history.
 */
export async function summarizeScoutVoiceCall(input: {
  turns: VoiceCallTurnRecord[];
  durationSec: number;
  scriptPreference?: VoiceScriptPreference;
}): Promise<{
  title: string;
  summary: string;
  topics: string[];
  hadWriteRequest: boolean;
  modelId: string;
}> {
  const scriptPref: VoiceScriptPreference =
    input.scriptPreference ?? "hinglish";
  const hadWriteRequest = input.turns.some(
    (t) => t.role === "user" && VOICE_WRITE_INTENT_RE.test(t.text),
  );

  if (input.turns.length === 0) {
    return {
      title: "Quick Voice Check-in",
      summary:
        "You started a Scout Voice Call. Use voice mode anytime for live summaries, ledger lookups, and navigation.",
      topics: ["Voice call"],
      hadWriteRequest: false,
      modelId: "local-voice-summary",
    };
  }

  const lite = await resolveScoutModel("lite", undefined, {
    thinkingLevel: "MINIMAL",
    enableThoughts: false,
    workload: "autofill",
  }).catch(() => null);

  if (lite) {
    try {
      const transcriptBlock = input.turns
        .slice(-16)
        .map((t) => `${t.role === "user" ? "User" : "Scout"}: ${t.text}`)
        .join("\n");

      const prompt = [
        "Summarize this finished Coridawn Scout Voice Call concisely for the user's chat thread.",
        "Return strict JSON: { \"title\": string (3-6 words), \"summary\": string (2-3 crisp sentences), \"topics\": string[] (1-4 short labels) }.",
        scriptPref === "devanagari"
          ? "Use clear English or Devanagari matching the call."
          : "CRITICAL: Write English or Roman-script Hinglish ONLY. Never output Devanagari script.",
        hadWriteRequest
          ? "Mention gently in 1 short clause that creating or editing entries isn't available in voice mode—switch to text chat to draft."
          : null,
        "Preserve every quoted figure and entity accurately; never invent figures.",
        "",
        transcriptBlock,
      ]
        .filter(Boolean)
        .join("\n");

      const res = await generateText({
        model: lite.model,
        providerOptions: lite.providerOptions as never,
        maxOutputTokens: 280,
        messages: [{ role: "user", content: prompt }],
      });

      const parsed = parseJsonFromModelText(res.text, VOICE_SUMMARY_SCHEMA);
      if (parsed?.summary?.trim()) {
        const cleanTitle = normalizeDictationOutput(parsed.title, scriptPref);
        const cleanSummary = normalizeDictationOutput(
          parsed.summary,
          scriptPref,
        );
        return {
          title: cleanTitle || "Scout Voice Call",
          summary: cleanSummary,
          topics: parsed.topics.slice(0, 4),
          hadWriteRequest,
          modelId: lite.modelId,
        };
      }
    } catch {
      // Deterministic fallback below
    }
  }

  const userTurns = input.turns
    .filter((t) => t.role === "user")
    .map((t) => t.text)
    .slice(0, 3);
  const baseSummary = hadWriteRequest
    ? `Checked your request (${userTurns.join("; ") || "accounting lookup"}). Creating or editing entries isn't available in voice mode; switch to text chat to prepare a draft.`
    : `Discussed ${userTurns.join("; ") || "your Coridawn books"} via hands-free Scout Voice Call.`;
  return {
    title: "Scout Voice Call",
    summary: normalizeDictationOutput(baseSummary, scriptPref),
    topics: ["Voice call"],
    hadWriteRequest,
    modelId: "local-voice-summary",
  };
}
