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
  warmVertexAuth,
  type ScoutEffortLevel,
} from "./provider";
import type { AiSdkThinkingLevel } from "../thinking-level";
import {
  categorizeAiError,
  formatUserFacingAiError,
  sanitizeHttpHeaders,
  sanitizeHttpHeaderValue,
} from "../env-sanitize";
import {
  extractHttpStatusFromError,
  isCodeBugError,
} from "./circuit-breaker";
import {
  buildFailoverChain,
  estimateTurnCostInr,
  estimateTurnCostUsd,
} from "./model-router";
import { createResilientLanguageModel } from "./resilient-model";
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
  let totalTokens: number;
  let totalSteps = 0;
  let inputTokens: number;
  let cachedInputTokens: number;
  let outputTokens: number;
  let thinkingTokens: number;
  let toolPayloadChars = 0;
  let repairCallsFired = 0;
  let cumulativeStepInputTokens = 0;
  let inputBudgetWarned = false;
  let fullText = "";
  const requestedModelId = candidates[0]!.modelId;
  let activeModelId: string;
  let activeProvider: "vertex" | "nvidia";
  let activeThinkingLevel: AiSdkThinkingLevel | undefined;
  let usedFallback: boolean;
  let fallbackAttempts: number;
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

  const resilient = createResilientLanguageModel(candidates, {
    requestId,
    startedAt,
    totalBudgetMs: streamBudgetMs,
    env: options.env,
    requestSignal: options.requestSignal,
    onRetry: () => {
      writer.write({
        type: "data-scout-progress",
        data: { label: "High demand — retrying seamlessly…" },
      });
    },
    onFailover: () => {
      writer.write({
        type: "data-scout-progress",
        data: { label: "Switching to available AI capacity…" },
      });
    },
  });

  const attemptAbort = new AbortController();
  const onExternalAbort = () => attemptAbort.abort();
  options.requestSignal?.addEventListener("abort", onExternalAbort);
  const totalTimer = setTimeout(() => attemptAbort.abort(), streamBudgetMs);
  let capturedStreamError: unknown = null;

  try {
    const primaryCandidate = candidates[0]!;
    if (primaryCandidate.providerLabel === "vertex") {
      assertAllowedModel(primaryCandidate.modelId);
    }

    const result = streamText({
      model: resilient.model as never,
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
      ...(primaryCandidate.omitSamplingOverrides ? {} : { temperature: 0.2 }),
      maxOutputTokens: primaryCandidate.maxOutputTokens,
      maxRetries: 0,
      abortSignal: attemptAbort.signal,
      providerOptions: primaryCandidate.providerOptions as never,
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
              resolvedModel: resilient.getSnapshot().activeModelId,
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
          repairCallsFired++;
          const repaired = await generateText({
            model: resilient.model as never,
            maxOutputTokens: 512,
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
    const bufferedHeaderChunks: UIMessageChunk[] = [];

    const flushHeaders = () => {
      for (const header of bufferedHeaderChunks) {
        if (header.type === "start") continue;
        writer.write(header);
      }
      bufferedHeaderChunks.length = 0;
    };

    const handleChunk = (chunk: UIMessageChunk) => {
      if (chunk.type === "start" || chunk.type === "finish") {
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
      if (chunk.type === "error") {
        const rawErr =
          typeof (chunk as { errorText?: unknown }).errorText === "string"
            ? (chunk as { errorText: string }).errorText
            : "Model stream error";
        const actualErr = capturedStreamError ?? new Error(rawErr);
        lastError = actualErr;
        const status = extractHttpStatusFromError(actualErr);
        lastStatusCode = status;
        const cat = categorizeAiError(actualErr, { requestId });
        const snap = resilient.getSnapshot();
        console.error(
          JSON.stringify({
            level: "ERROR",
            category: isCodeBugError(actualErr) ? "code_bug" : cat.category,
            requestId,
            provider: snap.activeProvider,
            model: snap.activeModelId,
            status,
          }),
        );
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
          flushHeaders();
        }
        if (ttftMs === -1) ttftMs = Date.now() - startedAt;
        writer.write(chunk);

        if (chunk.type === "tool-output-available") {
          const payload = chunk.output as Record<string, unknown> | undefined;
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
      const next = await reader.read();
      if (next.done) break;
      if (next.value) {
        handleChunk(next.value);
      }
    }

    const snap = resilient.getSnapshot();
    activeModelId = snap.activeModelId;
    activeProvider = snap.activeProvider;
    activeThinkingLevel = snap.activeThinkingLevel;
    usedFallback = snap.usedFallback;
    fallbackAttempts = snap.fallbackAttempts;
    if (lastError === null) {
      lastStatusCode = snap.lastStatusCode;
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
      inputTokens =
        usage?.inputTokens ?? snap.accumulatedUsage.inputTokens ?? 0;
      outputTokens =
        usage?.outputTokens ?? snap.accumulatedUsage.outputTokens ?? 0;
      totalTokens =
        usage?.totalTokens ??
        (inputTokens + outputTokens || snap.accumulatedUsage.totalTokens);
      cachedInputTokens =
        usage?.inputTokenDetails?.cacheReadTokens ??
        usage?.cachedInputTokens ??
        snap.accumulatedUsage.cachedInputTokens ??
        0;
      thinkingTokens =
        usage?.outputTokenDetails?.reasoningTokens ??
        usage?.reasoningTokens ??
        snap.accumulatedUsage.reasoningTokens ??
        0;
    } catch {
      inputTokens = snap.accumulatedUsage.inputTokens;
      outputTokens = snap.accumulatedUsage.outputTokens;
      cachedInputTokens = snap.accumulatedUsage.cachedInputTokens;
      thinkingTokens = snap.accumulatedUsage.reasoningTokens;
      totalTokens = snap.accumulatedUsage.totalTokens;
    }

    // If AI SDK returned 0s after a mid-turn abort, fall back to step-accumulated usage
    if (totalTokens === 0 && snap.accumulatedUsage.totalTokens > 0) {
      inputTokens = snap.accumulatedUsage.inputTokens;
      outputTokens = snap.accumulatedUsage.outputTokens;
      cachedInputTokens = snap.accumulatedUsage.cachedInputTokens;
      thinkingTokens = snap.accumulatedUsage.reasoningTokens;
      totalTokens = snap.accumulatedUsage.totalTokens;
    }

    succeeded = hasEmittedModelContent && lastError === null;
  } catch (err) {
    lastError = err;
    const snap = resilient.getSnapshot();
    activeModelId = snap.activeModelId;
    activeProvider = snap.activeProvider;
    activeThinkingLevel = snap.activeThinkingLevel;
    usedFallback = snap.usedFallback;
    fallbackAttempts = snap.fallbackAttempts;
    lastStatusCode = extractHttpStatusFromError(err) ?? snap.lastStatusCode;
    inputTokens = snap.accumulatedUsage.inputTokens;
    outputTokens = snap.accumulatedUsage.outputTokens;
    cachedInputTokens = snap.accumulatedUsage.cachedInputTokens;
    thinkingTokens = snap.accumulatedUsage.reasoningTokens;
    totalTokens = snap.accumulatedUsage.totalTokens;
    if (isCodeBugError(err)) {
      throw err;
    }
  } finally {
    clearTimeout(totalTimer);
    options.requestSignal?.removeEventListener("abort", onExternalAbort);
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
  stagedChanges: Record<string, unknown>[];
  toolsUsed: string[];
  hadWriteRequest: boolean;
  modelId: string;
  totalTokens: number;
}

const VOICE_WRITE_INTENT_RE =
  /\b(create|make|add|post|edit|update|delete|remove|banao|bana\s*do|daal\s*do|record)\b.*\b(invoice|bill|voucher|receipt|payment|journal|credit\s*note|debit\s*note|item|product|party|customer|supplier|vendor|ledger)\b/i;

function isSimpleConversationalVoiceTurn(text: string): boolean {
  const t = text.trim();
  if (!t || t.length > 90) return false;
  if (
    /\b(sales?|revenue|expense|profit|loss|p&l|gst|tax|hsn|sac|stock|inventory|item|product|party|customer|supplier|vendor|invoice|bill|voucher|receipt|payment|balance|receivable|payable|report|ledger|godown|cpc|budget|margin|create|draft|add|make|stage|open|go to|navigate|banao|bana|daal|dikhao|kitna|kitni|paisa|rupee|crore|lakh)\b/i.test(
      t,
    )
  ) {
    return false;
  }
  return true;
}

/**
 * Conversational Voice Call turn engine (read, analytics, navigation, AND safe draft/staging tools).
 * Uses `lite` (MINIMAL thinking) for simple greetings/date questions and `fast` tier for accounting queries.
 */
export async function runScoutVoiceCallTurn(
  input: ScoutVoiceCallTurnInput,
): Promise<ScoutVoiceCallTurnResult> {
  const scriptPref: VoiceScriptPreference =
    input.scriptPreference ?? "hinglish";
  const hadWriteRequest = VOICE_WRITE_INTENT_RE.test(input.userText);
  const isSimpleTurn = isSimpleConversationalVoiceTurn(input.userText);
  const todayIst = new Date().toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  const systemPrompt = [
    "You are Coridawn Scout in real-time Voice Call mode for an Indian small-business accounting app.",
    `Today is ${todayIst} (IST, Asia/Kolkata).`,
    "Answer greetings, today's date/day, and general accounting questions immediately WITHOUT calling any tools.",
    "You have access to live business tools AND safe human-in-the-loop drafting tools:",
    "- Use read/analytics/SQL tools (`get_business_snapshot`, `top_n`, `run_analytical_sql`, `get_stock_position`, `get_gst_summary`, `search_accounting_records`, etc.) whenever the user asks for real numbers or records.",
    "- When the user asks to create or draft a stock item, stock group, party, or invoice, use the appropriate `stage_draft_*` tool to prepare a reviewable draft (never auto-post; tell the user clearly that you staged a draft for review).",
    "- Use `navigate_to_page` when the user asks to open a screen.",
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

  const target = isSimpleTurn
    ? ((await resolveScoutModel("lite", undefined, {
        thinkingLevel: "MINIMAL",
        enableThoughts: false,
        workload: "autofill",
      }).catch(() => null)) ??
      (await resolveScoutModel("fast", undefined, {
        thinkingLevel: "LOW",
        enableThoughts: false,
        workload: "copilot",
      }).catch(() => null)))
    : ((await resolveScoutModel("fast", undefined, {
        thinkingLevel: "LOW",
        enableThoughts: false,
        workload: "copilot",
      }).catch(() => null)) ??
      (await resolveScoutModel("lite", undefined, {
        thinkingLevel: "MINIMAL",
        enableThoughts: false,
        workload: "autofill",
      }).catch(() => null)));

  if (!target) {
    const fallbackReply =
      "Abhi AI voice service temporarily connect nahi ho pa rahi hai. Kripya ek moment baad phir try karein.";
    return {
      assistantSpokenText: fallbackReply,
      captionText: normalizeDictationOutput(fallbackReply, scriptPref),
      navigateTo: null,
      stagedChanges: [],
      toolsUsed: [],
      hadWriteRequest,
      modelId: "local-voice-fallback",
      totalTokens: 0,
    };
  }

  const res = await generateText({
    model: target.model,
    system: systemPrompt,
    tools: isSimpleTurn ? undefined : input.tools,
    stopWhen: stepCountIs(isSimpleTurn ? 1 : 4),
    providerOptions: target.providerOptions as never,
    maxOutputTokens: isSimpleTurn ? 180 : 450,
    messages: [...historyMessages, { role: "user", content: input.userText }],
  });

  const toolsUsed: string[] = [];
  let navigateTo: string | null = null;
  const stagedChanges: Record<string, unknown>[] = [];
  for (const step of res.steps ?? []) {
    for (const tc of step.toolCalls ?? []) {
      toolsUsed.push(tc.toolName);
    }
    for (const tr of step.toolResults ?? []) {
      const out = tr.output as Record<string, unknown> | undefined;
      if (!out || typeof out !== "object") continue;

      if (
        out.kind === "navigation_action" &&
        typeof out.href === "string"
      ) {
        navigateTo = out.href;
      } else if (Array.isArray(out.blocks)) {
        const navBlock = out.blocks.find(
          (b): b is Record<string, unknown> =>
            Boolean(b) &&
            typeof b === "object" &&
            (b as Record<string, unknown>).kind === "action" &&
            (b as Record<string, unknown>).variant === "navigation" &&
            typeof (b as Record<string, unknown>).href === "string",
        );
        if (navBlock && typeof navBlock.href === "string") {
          navigateTo = navBlock.href;
        }
      }

      if (out.kind === "staged_workspace_change") {
        stagedChanges.push(out);
      } else if (out.status === "draft_created") {
        const draftHref =
          typeof out.voucherHref === "string"
            ? out.voucherHref
            : typeof out.itemHref === "string"
              ? out.itemHref
              : null;
        if (draftHref) navigateTo = draftHref;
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
    stagedChanges,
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
          ? "Note any draft items, invoices, or parties that were staged for review during the call."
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
    ? `Handled your request (${userTurns.join("; ") || "accounting task"}) during Scout Voice Call. Review any staged drafts in your workspace.`
    : `Discussed ${userTurns.join("; ") || "your Coridawn books"} via hands-free Scout Voice Call.`;
  return {
    title: "Scout Voice Call",
    summary: normalizeDictationOutput(baseSummary, scriptPref),
    topics: ["Voice call"],
    hadWriteRequest,
    modelId: "local-voice-summary",
  };
}
