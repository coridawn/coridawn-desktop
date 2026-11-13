import type { AiProviderId } from "../models-config";
import type {
  AiChatOptions,
  AiCompletionResult,
  AiMessage,
  AiProviderAdapter,
  AiProviderCapabilities,
  AiStreamEvent,
  AiToolCall,
  AiToolDefinition,
} from "../provider-types";

export interface OpenAiCompatibleConfig {
  id: AiProviderId;
  displayName: string;
  tier: "free" | "paid";
  apiKey: string;
  baseUrl: string;
  chatCompletionsUrl?: string;
  defaultModel: string;
  fastModel?: string;
  visionModel?: string;
  contextWindow?: number;
  rateLimitRpm?: number;
  supportsTools?: boolean;
  supportsVision?: boolean;
  fetchImpl?: typeof fetch;
}

export class OpenAiCompatibleAdapter implements AiProviderAdapter {
  readonly id: AiProviderId;
  readonly displayName: string;
  readonly tier: "free" | "paid";

  private apiKey: string;
  private baseUrl: string;
  private chatCompletionsUrl: string;
  private defaultModel: string;
  private fastModel: string;
  private visionModel: string;
  private contextWindow: number;
  private rateLimitRpm: number;
  private supportsTools: boolean;
  private supportsVision: boolean;
  private fetchImpl: typeof fetch;

  constructor(config: OpenAiCompatibleConfig) {
    this.id = config.id;
    this.displayName = config.displayName;
    this.tier = config.tier;
    this.apiKey = config.apiKey;
    this.baseUrl = config.baseUrl.replace(/\/+$/, "");
    this.chatCompletionsUrl =
      config.chatCompletionsUrl ?? `${this.baseUrl}/chat/completions`;
    this.defaultModel = config.defaultModel;
    this.fastModel = config.fastModel ?? config.defaultModel;
    this.visionModel = config.visionModel ?? config.defaultModel;
    this.contextWindow = config.contextWindow ?? 128_000;
    this.rateLimitRpm = config.rateLimitRpm ?? 30;
    this.supportsTools = config.supportsTools ?? true;
    this.supportsVision = config.supportsVision ?? false;
    this.fetchImpl = config.fetchImpl ?? fetch;
  }

  getCapabilities(): AiProviderCapabilities {
    return {
      toolCalling: this.supportsTools,
      structuredOutput: true,
      vision: this.supportsVision,
      contextWindow: this.contextWindow,
      rateLimitRpm: this.rateLimitRpm,
    };
  }

  private resolveModel(options?: AiChatOptions): string {
    if (options?.model) return options.model;
    if (options?.role === "fast") return this.fastModel;
    if (options?.role === "vision") return this.visionModel;
    return this.defaultModel;
  }

  private getHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${this.apiKey}`,
    };
    if (this.id === "openrouter") {
      headers["HTTP-Referer"] = "https://indisoftpro.com";
      headers["X-Title"] = "Indisoftpro";
    }
    return headers;
  }

  private buildPayload(
    messages: AiMessage[],
    tools: AiToolDefinition[],
    options?: AiChatOptions,
    stream = false,
  ) {
    const openAiMessages = messages.map((m) => {
      if (m.role === "tool") {
        return {
          role: "tool",
          content: m.content,
          tool_call_id: m.toolCallId ?? `call_${m.name ?? "tool"}`,
        };
      }
      if (m.role === "assistant" && m.toolCalls && m.toolCalls.length > 0) {
        return {
          role: "assistant",
          content: m.content || null,
          tool_calls: m.toolCalls.map((tc) => ({
            id: tc.id,
            type: "function",
            function: {
              name: tc.name,
              arguments: JSON.stringify(tc.arguments ?? {}),
            },
          })),
        };
      }
      return {
        role: m.role,
        content: m.content,
      };
    });

    const payload: Record<string, unknown> = {
      model: this.resolveModel(options),
      messages: openAiMessages,
      temperature: options?.temperature ?? 0.1,
      stream,
      ...(options?.maxTokens ? { max_tokens: options.maxTokens } : {}),
    };

    if (this.supportsTools && tools.length > 0) {
      payload.tools = tools.map((t) => ({
        type: "function",
        function: {
          name: t.name,
          description: t.description,
          parameters: t.parameters,
        },
      }));
      payload.tool_choice = "auto";
    }

    return payload;
  }

  async *streamChat(
    messages: AiMessage[],
    tools: AiToolDefinition[],
    options?: AiChatOptions,
  ): AsyncIterable<AiStreamEvent> {
    const payload = this.buildPayload(messages, tools, options, true);
    const timeoutSignal = AbortSignal.timeout(options?.timeoutMs ?? 3500);
    const signal = options?.signal
      ? typeof (AbortSignal as unknown as { any?: (signals: AbortSignal[]) => AbortSignal }).any === "function"
        ? (AbortSignal as unknown as { any: (signals: AbortSignal[]) => AbortSignal }).any([options.signal, timeoutSignal])
        : options.signal
      : timeoutSignal;

    const res = await this.fetchImpl(this.chatCompletionsUrl, {
      method: "POST",
      headers: this.getHeaders(),
      body: JSON.stringify(payload),
      signal,
    });

    if (!res.ok || !res.body) {
      const errText = await res.text().catch(() => "");
      yield {
        type: "error",
        error: `${this.displayName} HTTP ${res.status}: ${errText.slice(0, 200)}`,
        code: String(res.status),
      };
      return;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    // Tool call accumulator for chunked streaming arguments
    const toolCallAccumulators = new Map<
      number,
      { id: string; name: string; argsStr: string }
    >();

    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith("data: ")) continue;
          const jsonStr = trimmed.slice(6).trim();
          if (jsonStr === "[DONE]") {
            // Flush any accumulated tool calls
            for (const [, acc] of toolCallAccumulators.entries()) {
              let parsedArgs = {};
              try {
                parsedArgs = JSON.parse(acc.argsStr || "{}");
              } catch {
                parsedArgs = {};
              }
              yield {
                type: "tool-call",
                toolCall: {
                  id: acc.id || `call_${Date.now()}`,
                  name: acc.name,
                  arguments: parsedArgs,
                },
              };
            }
            toolCallAccumulators.clear();
            yield { type: "finish", reason: "stop" };
            return;
          }

          try {
            const data = JSON.parse(jsonStr) as {
              choices?: Array<{
                delta?: {
                  content?: string;
                  thought?: string;
                  reasoning_content?: string;
                  tool_calls?: Array<{
                    index: number;
                    id?: string;
                    function?: { name?: string; arguments?: string };
                  }>;
                };
                finish_reason?: string;
              }>;
              usage?: { prompt_tokens: number; completion_tokens: number };
            };

            const choice = data.choices?.[0];
            const delta = choice?.delta;

            if (delta?.thought || delta?.reasoning_content) {
              yield {
                type: "thought-delta",
                delta: delta.thought ?? delta.reasoning_content ?? "",
              };
            }

            if (delta?.content) {
              yield { type: "text-delta", delta: delta.content };
            }

            if (delta?.tool_calls) {
              for (const tc of delta.tool_calls) {
                const idx = tc.index ?? 0;
                let existing = toolCallAccumulators.get(idx);
                if (!existing) {
                  existing = {
                    id: tc.id ?? `call_${Date.now()}_${idx}`,
                    name: tc.function?.name ?? "",
                    argsStr: "",
                  };
                  toolCallAccumulators.set(idx, existing);
                }
                if (tc.function?.name) existing.name = tc.function.name;
                if (tc.function?.arguments) existing.argsStr += tc.function.arguments;
              }
            }

            if (data.usage) {
              yield {
                type: "usage",
                promptTokens: data.usage.prompt_tokens,
                completionTokens: data.usage.completion_tokens,
              };
            }

            if (choice?.finish_reason && choice.finish_reason !== "null") {
              // Flush tool calls if finish reason is tool_calls
              for (const [, acc] of toolCallAccumulators.entries()) {
                let parsedArgs = {};
                try {
                  parsedArgs = JSON.parse(acc.argsStr || "{}");
                } catch {
                  parsedArgs = {};
                }
                yield {
                  type: "tool-call",
                  toolCall: {
                    id: acc.id || `call_${Date.now()}`,
                    name: acc.name,
                    arguments: parsedArgs,
                  },
                };
              }
              toolCallAccumulators.clear();
              yield {
                type: "finish",
                reason:
                  choice.finish_reason === "tool_calls"
                    ? "tool_calls"
                    : choice.finish_reason === "length"
                      ? "length"
                      : "stop",
              };
            }
          } catch {
            // ignore JSON parse error on partial chunks
          }
        }
      }
    } finally {
      reader.releaseLock();
    }
  }

  async complete(
    messages: AiMessage[],
    tools?: AiToolDefinition[],
    options?: AiChatOptions,
  ): Promise<AiCompletionResult> {
    const payload = this.buildPayload(messages, tools ?? [], options, false);
    const timeoutSignal = AbortSignal.timeout(options?.timeoutMs ?? 3500);
    const signal = options?.signal
      ? typeof (AbortSignal as unknown as { any?: (signals: AbortSignal[]) => AbortSignal }).any === "function"
        ? (AbortSignal as unknown as { any: (signals: AbortSignal[]) => AbortSignal }).any([options.signal, timeoutSignal])
        : options.signal
      : timeoutSignal;

    const res = await this.fetchImpl(this.chatCompletionsUrl, {
      method: "POST",
      headers: this.getHeaders(),
      body: JSON.stringify(payload),
      signal,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`${this.displayName} HTTP ${res.status}: ${errText.slice(0, 200)}`);
    }

    const data = (await res.json()) as {
      choices?: Array<{
        message?: {
          content?: string;
          thought?: string;
          reasoning_content?: string;
          tool_calls?: Array<{
            id: string;
            function: { name: string; arguments: string };
          }>;
        };
      }>;
      usage?: { prompt_tokens: number; completion_tokens: number };
    };

    const msg = data.choices?.[0]?.message;
    const toolCalls: AiToolCall[] = [];
    if (msg?.tool_calls) {
      for (const tc of msg.tool_calls) {
        let parsed: Record<string, unknown>;
        try {
          parsed = JSON.parse(tc.function.arguments || "{}");
        } catch {
          parsed = {};
        }
        toolCalls.push({
          id: tc.id,
          name: tc.function.name,
          arguments: parsed,
        });
      }
    }

    return {
      text: msg?.content ?? "",
      thought: msg?.thought ?? msg?.reasoning_content,
      toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
      usage: data.usage
        ? {
            promptTokens: data.usage.prompt_tokens,
            completionTokens: data.usage.completion_tokens,
          }
        : undefined,
      model: this.resolveModel(options),
      provider: this.id,
    };
  }
}
