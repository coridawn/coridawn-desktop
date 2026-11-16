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

function cleanGeminiSchema(node: unknown): unknown {
  if (Array.isArray(node)) {
    return node.map(cleanGeminiSchema);
  }
  if (node && typeof node === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
      if (k === "additionalProperties" || k === "$schema") continue;
      out[k] = cleanGeminiSchema(v);
    }
    return out;
  }
  return node;
}

export interface GeminiAdapterConfig {
  apiKey: string;
  defaultModel?: string;
  fastModel?: string;
  visionModel?: string;
  candidateModels?: string[];
  baseUrl?: string;
  fetchImpl?: typeof fetch;
}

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
    this.defaultModel = (config.defaultModel ?? "gemini-2.5-flash").replace(/^models\//, "");
    this.fastModel = (config.fastModel ?? "gemini-2.5-flash-lite").replace(/^models\//, "");
    this.visionModel = (config.visionModel ?? "gemini-2.5-flash").replace(/^models\//, "");
    const rawCandidates = [
      this.defaultModel,
      ...(config.candidateModels ?? ["gemini-2.5-flash", "gemini-2.5-pro", "gemini-2.0-flash"]),
    ].map((m) => m.replace(/^models\//, ""));
    this.candidateModels = Array.from(new Set(rawCandidates.filter(Boolean)));
    this.baseUrl = config.baseUrl ?? "https://generativelanguage.googleapis.com/v1beta";
    this.fetchImpl = config.fetchImpl ?? fetch;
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

  private resolveModel(options?: AiChatOptions): string {
    if (options?.model) return options.model.replace(/^models\//, "");
    if (options?.role === "fast") return this.fastModel;
    if (options?.role === "vision") return this.visionModel;
    return this.defaultModel;
  }

  private getModelsToTry(options?: AiChatOptions): string[] {
    if (options?.model) return [options.model.replace(/^models\//, "")];
    if (options?.role === "fast") {
      return Array.from(new Set([this.fastModel, "gemini-2.5-flash", "gemini-2.0-flash-lite"]));
    }
    if (options?.role === "vision") {
      return Array.from(new Set([this.visionModel, "gemini-2.5-flash", "gemini-2.0-flash"]));
    }
    return this.candidateModels;
  }

  private buildPayload(
    messages: AiMessage[],
    tools: AiToolDefinition[],
    options?: AiChatOptions,
  ) {
    let systemText: string | undefined;
    const contents: Array<{
      role: "user" | "model" | "function";
      parts: Array<Record<string, unknown>>;
    }> = [];

    for (const msg of messages) {
      if (msg.role === "system") {
        systemText = (systemText ? `${systemText}\n\n` : "") + msg.content;
      } else if (msg.role === "user") {
        contents.push({
          role: "user",
          parts: [{ text: msg.content }],
        });
      } else if (msg.role === "assistant") {
        const parts: Array<Record<string, unknown>> = [];
        if (msg.content) parts.push({ text: msg.content });
        if (msg.toolCalls && msg.toolCalls.length > 0) {
          for (const tc of msg.toolCalls) {
            parts.push({
              functionCall: {
                name: tc.name,
                args: tc.arguments ?? {},
              },
            });
          }
        }
        contents.push({ role: "model", parts: parts.length > 0 ? parts : [{ text: "" }] });
      } else if (msg.role === "tool") {
        let parsedOutput: Record<string, unknown>;
        try {
          parsedOutput = typeof msg.content === "string" ? JSON.parse(msg.content) : msg.content;
        } catch {
          parsedOutput = { result: msg.content };
        }
        contents.push({
          role: "function",
          parts: [
            {
              functionResponse: {
                name: msg.name ?? "tool_result",
                response: parsedOutput,
              },
            },
          ],
        });
      }
    }

    const payload: Record<string, unknown> = {
      contents,
      generationConfig: {
        temperature: options?.temperature ?? 0.1,
        ...(options?.maxTokens ? { maxOutputTokens: options.maxTokens } : {}),
      },
    };

    if (systemText) {
      payload.systemInstruction = {
        parts: [{ text: systemText }],
      };
    }

    if (tools && tools.length > 0) {
      payload.tools = [
        {
          functionDeclarations: tools.map((t) => ({
            name: t.name,
            description: t.description,
            parameters: cleanGeminiSchema(t.parameters) as Record<string, unknown>,
          })),
        },
      ];
      payload.toolConfig = {
        functionCallingConfig: {
          mode: "AUTO",
        },
      };
    }

    return payload;
  }

  async *streamChat(
    messages: AiMessage[],
    tools: AiToolDefinition[],
    options?: AiChatOptions,
  ): AsyncIterable<AiStreamEvent> {
    const models = this.getModelsToTry(options);
    const payload = this.buildPayload(messages, tools, options);
    let res: Response | null = null;
    let lastStatus = 0;
    let lastErrText = "";

    for (const model of models) {
      const url = `${this.baseUrl}/models/${model}:streamGenerateContent?alt=sse&key=${encodeURIComponent(this.apiKey)}`;
      const timeoutSignal = AbortSignal.timeout(options?.timeoutMs ?? 18_000);
      const signal = options?.signal
        ? typeof (AbortSignal as unknown as { any?: (signals: AbortSignal[]) => AbortSignal }).any === "function"
          ? (AbortSignal as unknown as { any: (signals: AbortSignal[]) => AbortSignal }).any([options.signal, timeoutSignal])
          : options.signal
        : timeoutSignal;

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

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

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
          if (!jsonStr) continue;

          try {
            const data = JSON.parse(jsonStr) as {
              candidates?: Array<{
                content?: {
                  parts?: Array<{
                    text?: string;
                    thought?: string;
                    functionCall?: { name: string; args: Record<string, unknown> };
                  }>;
                };
                finishReason?: string;
              }>;
              usageMetadata?: {
                promptTokenCount?: number;
                candidatesTokenCount?: number;
              };
            };

            const candidate = data.candidates?.[0];
            if (candidate?.content?.parts) {
              for (const part of candidate.content.parts) {
                if (part.thought) {
                  yield { type: "thought-delta", delta: part.thought };
                }
                if (part.text) {
                  yield { type: "text-delta", delta: part.text };
                }
                if (part.functionCall) {
                  yield {
                    type: "tool-call",
                    toolCall: {
                      id: `call_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                      name: part.functionCall.name,
                      arguments: part.functionCall.args ?? {},
                    },
                  };
                }
              }
            }

            if (data.usageMetadata) {
              yield {
                type: "usage",
                promptTokens: data.usageMetadata.promptTokenCount ?? 0,
                completionTokens: data.usageMetadata.candidatesTokenCount ?? 0,
              };
            }

            if (candidate?.finishReason) {
              const reason =
                candidate.finishReason === "STOP"
                  ? "stop"
                  : candidate.finishReason === "MAX_TOKENS"
                    ? "length"
                    : "stop";
              yield { type: "finish", reason };
            }
          } catch {
            // ignore malformed SSE line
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
    const models = this.getModelsToTry(options);
    const payload = this.buildPayload(messages, tools ?? [], options);
    let res: Response | null = null;
    let model = this.resolveModel(options);
    let lastStatus = 0;
    let lastErrText = "";

    for (const candidateModel of models) {
      const url = `${this.baseUrl}/models/${candidateModel}:generateContent?key=${encodeURIComponent(this.apiKey)}`;
      const timeoutSignal = AbortSignal.timeout(options?.timeoutMs ?? 18_000);
      const signal = options?.signal
        ? typeof (AbortSignal as unknown as { any?: (signals: AbortSignal[]) => AbortSignal }).any === "function"
          ? (AbortSignal as unknown as { any: (signals: AbortSignal[]) => AbortSignal }).any([options.signal, timeoutSignal])
          : options.signal
        : timeoutSignal;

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
      throw new Error(`Gemini HTTP ${lastStatus}: ${lastErrText.slice(0, 200)}`);
    }

    const data = (await res.json()) as {
      candidates?: Array<{
        content?: {
          parts?: Array<{
            text?: string;
            thought?: string;
            functionCall?: { name: string; args: Record<string, unknown> };
          }>;
        };
      }>;
      usageMetadata?: {
        promptTokenCount?: number;
        candidatesTokenCount?: number;
      };
    };

    let text = "";
    let thought: string | undefined;
    const toolCalls: AiToolCall[] = [];

    const candidate = data.candidates?.[0];
    if (candidate?.content?.parts) {
      for (const part of candidate.content.parts) {
        if (part.thought) thought = (thought ? `${thought}\n` : "") + part.thought;
        if (part.text) text += part.text;
        if (part.functionCall) {
          toolCalls.push({
            id: `call_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            name: part.functionCall.name,
            arguments: part.functionCall.args ?? {},
          });
        }
      }
    }

    return {
      text,
      thought,
      toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
      usage: data.usageMetadata
        ? {
            promptTokens: data.usageMetadata.promptTokenCount ?? 0,
            completionTokens: data.usageMetadata.candidatesTokenCount ?? 0,
          }
        : undefined,
      model,
      provider: "gemini",
    };
  }
}
