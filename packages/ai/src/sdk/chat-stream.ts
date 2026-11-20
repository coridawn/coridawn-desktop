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
import { sanitizeModelDisclosure } from "../assistant.identity";
import { stripUuidsFromDelta } from "../sanitizer";
import {
  FULL_STREAM_TIMEOUT_MS,
  resolveIndiModel,
  TTFT_FAILOVER_MS,
  warmVertexAuth,
  type IndiEffortLevel,
} from "./provider";
import { redactSensitiveForLogs } from "./redaction";

export interface IndiSourceItem {
  id: string;
  title: string;
  heading: string;
  route: string;
}

export interface IndiActionCardData {
  title: string;
  description: string;
  actionLabel: string;
  href: string;
}

export interface IndiStreamTelemetry {
  ttftMs: number;
  totalMs: number;
  modelId: string;
  provider: "vertex" | "nvidia" | "zero-llm";
  usedFallback: boolean;
  effortLevel?: IndiEffortLevel;
  totalTokens: number;
  sources: IndiSourceItem[];
  actionCard?: IndiActionCardData;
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
    return stripUuidsFromDelta(sanitizeModelDisclosure(output));
  };
}

export interface StreamIndiWithFailoverOptions {
  uiMessages: UIMessage[];
  system: string;
  tools: ToolSet;
  tier: "fast" | "smart";
  effortLevel?: IndiEffortLevel;
  requestSignal?: AbortSignal;
  metadataContext: {
    sources: IndiSourceItem[];
    actionCard?: IndiActionCardData;
    suggestions: string[];
  };
  onComplete?: (summary: {
    text: string;
    telemetry: IndiStreamTelemetry;
  }) => Promise<void> | void;
}

/**
 * Executes a streaming AI SDK UIMessage turn with 4s TTFT failover from Vertex AI
 * to NVIDIA NIM, strict suppression of reasoning leakage, and 45s full-answer budget.
 */
export function createIndiFailoverUiStream(
  options: StreamIndiWithFailoverOptions,
) {
  void warmVertexAuth();
  const startedAt = Date.now();

  return createUIMessageStream({
    originalMessages: options.uiMessages,
    onError: (err) => {
      const msg = redactSensitiveForLogs(
        err instanceof Error ? err.message : String(err ?? ""),
      );
      if (/429|rate\s*limit|quota/i.test(msg)) {
        return "Indi is handling high traffic right now. Please retry in a few seconds.";
      }
      return "Indi couldn't complete that request cleanly. Please try again.";
    },
    execute: async ({ writer }) => {
      const modelMessages = await convertToModelMessages(options.uiMessages, {
        tools: options.tools,
      });

      const enableThoughts =
        options.effortLevel === "smart" || options.tier === "smart";
      const primary = await resolveIndiModel(options.tier, undefined, {
        enableThoughts,
      });
      const fallback = await resolveIndiModel("fallback");
      const candidates = [primary, fallback].filter(
        (c, idx, arr): c is NonNullable<typeof c> =>
          Boolean(c) && arr.findIndex((o) => o?.modelId === c?.modelId) === idx,
      );

      if (candidates.length === 0) {
        throw new Error("No AI provider is configured.");
      }

      let ttftMs = -1;
      let totalTokens = 0;
      let fullText = "";
      let activeModelId = candidates[0]!.modelId;
      let activeProvider: "vertex" | "nvidia" = candidates[0]!.providerLabel;
      let usedFallback = false;

      // Always open the UI message stream with `start` BEFORE emitting source or action parts
      writer.write({ type: "start" });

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
          type: "data-indi-action",
          data: options.metadataContext.actionCard,
        });
      }

      let succeeded = false;
      let lastErrorText: string | null = null;

      for (let i = 0; i < candidates.length; i++) {
        const candidate = candidates[i]!;
        const isLast = i === candidates.length - 1;
        const attemptAbort = new AbortController();

        const onExternalAbort = () => attemptAbort.abort();
        options.requestSignal?.addEventListener("abort", onExternalAbort);

        // Enforce 45s max total stream budget
        const attemptStartedAt = Date.now();
        const totalTimer = setTimeout(
          () => attemptAbort.abort(),
          FULL_STREAM_TIMEOUT_MS,
        );

        try {
          const result = streamText({
            model: candidate.model,
            system: options.system,
            messages: modelMessages,
            tools: options.tools,
            stopWhen: stepCountIs(5),
            temperature: 0.2,
            maxRetries: 0,
            abortSignal: attemptAbort.signal,
            providerOptions: candidate.providerOptions as never,
          });

          const rawStream = result.toUIMessageStream({
            sendReasoning: enableThoughts,
            sendSources: false,
          });
          const reader = rawStream.getReader();
          const sanitizeDelta = createSafeDeltaFilter();

          let hasEmittedModelContent = false;
          let failedBeforeContent = false;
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
              return; // Initial `start` frame was already emitted upfront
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
              return; // Defer finish metadata until after usage resolution
            }
            if (chunk.type === "error") {
              lastErrorText =
                typeof (chunk as { errorText?: unknown }).errorText === "string"
                  ? (chunk as { errorText: string }).errorText
                  : "Model stream error";
              if (!hasEmittedModelContent && !isLast) {
                failedBeforeContent = true;
                return;
              }
              flushHeaders();
              writer.write(chunk);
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
                usedFallback = i > 0;
                flushHeaders();
              }
              if (ttftMs === -1) ttftMs = Date.now() - startedAt;
              writer.write(chunk);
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

          if ((failedBeforeContent || !hasEmittedModelContent) && !isLast) {
            continue;
          }

          try {
            const usage = await result.totalUsage;
            totalTokens = usage?.totalTokens ?? 0;
          } catch {
            totalTokens = 0;
          }

          succeeded = hasEmittedModelContent;
          break;
        } catch (err) {
          lastErrorText = err instanceof Error ? err.message : String(err);
          if (options.requestSignal?.aborted || isLast) {
            throw err;
          }
          // Retry immediately with fallback provider
        } finally {
          clearTimeout(totalTimer);
          options.requestSignal?.removeEventListener("abort", onExternalAbort);
        }
      }

      if (!succeeded && lastErrorText) {
        writer.write({ type: "error", errorText: lastErrorText });
      }

      const totalMs = Date.now() - startedAt;
      if (ttftMs === -1) ttftMs = totalMs;

      const telemetry: IndiStreamTelemetry = {
        ttftMs,
        totalMs,
        modelId: activeModelId,
        provider: activeProvider,
        usedFallback,
        effortLevel: options.effortLevel,
        totalTokens,
        sources: options.metadataContext.sources,
        actionCard: options.metadataContext.actionCard,
        suggestions: options.metadataContext.suggestions,
      };

      writer.write({
        type: "finish",
        messageMetadata: telemetry,
      });

      await options.onComplete?.({ text: fullText, telemetry });
    },
  });
}

/**
 * Transcribes spoken audio (en-IN / hi-IN) via Vertex Gemini multimodal model
 * as fallback when browser Web Speech API is unavailable.
 */
export async function transcribeAudioWithIndi(input: {
  audioBytes: Uint8Array;
  mimeType: string;
  language?: string;
}): Promise<{ transcript: string; modelId: string }> {
  const fast = await resolveIndiModel("fast");
  if (!fast || fast.providerLabel !== "vertex") {
    throw new Error("Audio transcription requires Vertex AI.");
  }

  const langHint =
    input.language === "hi-IN"
      ? "Hindi or Hinglish (Devanagari or Roman as spoken)"
      : "Indian English or Hinglish";

  const res = await generateText({
    model: fast.model,
    providerOptions: fast.providerOptions as never,
    messages: [
      {
        role: "user",
        content: [
          {
            type: "text",
            text: `Transcribe this spoken business accounting query verbatim in ${langHint}. Return ONLY the transcript text with punctuation, no commentary.`,
          },
          {
            type: "file",
            data: input.audioBytes,
            mediaType: input.mimeType || "audio/webm",
          },
        ],
      },
    ],
  });

  return {
    transcript: res.text.trim(),
    modelId: fast.modelId,
  };
}

/** Creates an instant (<10ms) AI SDK UIMessage Response for zero-LLM intent hits. */
export function createZeroLlmIndiResponse(input: {
  uiMessages: UIMessage[];
  text: string;
  actionCard?: IndiActionCardData;
  suggestions: string[];
  elapsedMs: number;
  chatId?: string;
  onComplete?: () => Promise<void> | void;
}): Response {
  const t0 = Date.now();
  const stream = createUIMessageStream({
    originalMessages: input.uiMessages,
    execute: async ({ writer }) => {
      const partId = "zero-llm-text";
      if (input.actionCard) {
        writer.write({
          type: "data-indi-action",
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
      const telemetry: IndiStreamTelemetry = {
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

  return createUIMessageStreamResponse({
    stream,
    headers: {
      "Cache-Control": "no-cache, no-transform",
      ...(input.chatId ? { "X-Indi-Chat-Id": input.chatId } : {}),
    },
  });
}

export function toIndiUiMessageResponse(
  stream: ReadableStream<UIMessageChunk>,
  options?: { chatId?: string },
): Response {
  return createUIMessageStreamResponse({
    stream,
    headers: {
      "Cache-Control": "no-cache, no-transform",
      ...(options?.chatId ? { "X-Indi-Chat-Id": options.chatId } : {}),
    },
  });
}
