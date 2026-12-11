import { createHeaderSanitizingFetch } from "../env-sanitize";
import type {
  AiChatOptions,
  AiCompletionResult,
  AiMessage,
  AiProviderAdapter,
  AiProviderCapabilities,
  AiStreamEvent,
  AiToolDefinition,
} from "../provider-types";
import {
  buildGeminiPayload,
  composeTimeoutSignal,
  parseGeminiCompletion,
  readGeminiSseStream,
} from "./gemini-wire";

export interface GeminiAdapterConfig {
  apiKey: string;
  defaultModel?: string;
  fastModel?: string;
  visionModel?: string;
  candidateModels?: string[];
  baseUrl?: string;
  fetchImpl?: typeof fetch;
}

/**
 * Tier 2 Google AI Studio Free Tier adapter (`GEMINI_API_KEY`).
 * Enforces Flash-only routing — never sends `gemini-2.5-pro` to AI Studio.
 */
export class GeminiAdapter implements AiProviderAdapter {
  readonly id = "gemini" as const;
  readonly displayName = "Google Gemini";
  readonly tier = "free" as const;

  private apiKey: string;
  private defaultModel: string;
  private fastModel: string;
  private visionModel: string;
  private candidateModels: string[];
  private baseUrl: string;
  private fetchImpl: typeof fetch;

  constructor(config: GeminiAdapterConfig) {
    this.apiKey = config.apiKey;
    const sanitizeFlash = (model: string | undefined, fallback: string) => {
      const cleaned = (model ?? fallback).replace(/^models\//, "");
      return /pro|latest/i.test(cleaned) ? "gemini-2.5-flash" : cleaned;
    };
    this.defaultModel = sanitizeFlash(config.defaultModel, "gemini-2.5-flash");
    this.fastModel = sanitizeFlash(config.fastModel, "gemini-2.5-flash");
    this.visionModel = sanitizeFlash(config.visionModel, "gemini-2.5-flash");
    const rawCandidates = [
      this.defaultModel,
      ...(config.candidateModels ?? [
        "gemini-2.5-flash",
        "gemini-2.5-flash-lite",
        "gemini-2.0-flash",
      ]),
    ]
      .map((m) => m.replace(/^models\//, ""))
      .filter((m) => Boolean(m) && !/pro|latest/i.test(m));
    this.candidateModels = Array.from(new Set(rawCandidates));
    if (this.candidateModels.length === 0) {
      this.candidateModels = [
        "gemini-2.5-flash",
        "gemini-2.5-flash-lite",
        "gemini-2.0-flash",
      ];
    }
    this.baseUrl =
      config.baseUrl ?? "https://generativelanguage.googleapis.com/v1beta";
    this.fetchImpl = createHeaderSanitizingFetch(config.fetchImpl);
  }

  getCapabilities(): AiProviderCapabilities {
    return {
      toolCalling: true,
      structuredOutput: true,
      vision: true,
      contextWindow: 1_000_000,
      rateLimitRpm: 15,
    };
  }

  private getModelsToTry(options?: AiChatOptions): string[] {
    if (options?.model) {
      const requested = options.model.replace(/^models\//, "");
      return /pro/i.test(requested) ? this.candidateModels : [requested];
    }
    if (options?.role === "fast") {
      return Array.from(
        new Set([this.fastModel, "gemini-2.5-flash", "gemini-2.5-flash-lite"]),
      );
    }
    if (options?.role === "vision") {
      return Array.from(
        new Set([this.visionModel, "gemini-2.5-flash", "gemini-2.0-flash"]),
      );
    }
    return this.candidateModels;
  }

  async *streamChat(
    messages: AiMessage[],
    tools: AiToolDefinition[],
    options?: AiChatOptions,
  ): AsyncIterable<AiStreamEvent> {
    const models = this.getModelsToTry(options);
    const payload = buildGeminiPayload(messages, tools, options);
    let res: Response | null = null;
    let lastStatus = 0;
    let lastErrText = "";

    for (const model of models) {
      const url = `${this.baseUrl}/models/${model}:streamGenerateContent?alt=sse&key=${encodeURIComponent(this.apiKey)}`;
      const signal = composeTimeoutSignal(options);

      try {
        const candidateRes = await this.fetchImpl(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          signal,
        });
        if (candidateRes.ok && candidateRes.body) {
          res = candidateRes;
          break;
        }
        lastStatus = candidateRes.status;
        lastErrText = await candidateRes.text().catch(() => "");
        if (lastStatus === 401 || lastStatus === 402 || lastStatus === 403) {
          break;
        }
      } catch (err) {
        lastStatus = 0;
        lastErrText = err instanceof Error ? err.message : "Network error";
      }
    }

    if (!res || !res.body) {
      yield {
        type: "error",
        error: `Gemini HTTP ${lastStatus}: ${lastErrText.slice(0, 200)}`,
        code: String(lastStatus),
      };
      return;
    }

    yield* readGeminiSseStream(res.body);
  }

  async complete(
    messages: AiMessage[],
    tools?: AiToolDefinition[],
    options?: AiChatOptions,
  ): Promise<AiCompletionResult> {
    const models = this.getModelsToTry(options);
    const payload = buildGeminiPayload(messages, tools ?? [], options);
    let res: Response | null = null;
    let model = models[0] ?? this.defaultModel;
    let lastStatus = 0;
    let lastErrText = "";

    for (const candidateModel of models) {
      const url = `${this.baseUrl}/models/${candidateModel}:generateContent?key=${encodeURIComponent(this.apiKey)}`;
      const signal = composeTimeoutSignal(options);

      const candidateRes = await this.fetchImpl(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal,
      });

      if (candidateRes.ok) {
        res = candidateRes;
        model = candidateModel;
        break;
      }
      lastStatus = candidateRes.status;
      lastErrText = await candidateRes.text().catch(() => "");
      if (lastStatus === 401 || lastStatus === 402 || lastStatus === 403) break;
    }

    if (!res || !res.ok) {
      throw new Error(
        `Gemini HTTP ${lastStatus}: ${lastErrText.slice(0, 200)}`,
      );
    }

    const data = (await res.json()) as Parameters<
      typeof parseGeminiCompletion
    >[0];
    return parseGeminiCompletion(data, model, "gemini");
  }
}
