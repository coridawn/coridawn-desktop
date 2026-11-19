import type {
  AiChatOptions,
  AiCompletionResult,
  AiMessage,
  AiStreamEvent,
  AiToolCall,
  AiToolDefinition,
} from "../provider-types";
import type { AiProviderId } from "../models-config";

/** Strips JSON schema keywords unsupported by Gemini / Vertex AI `functionDeclarations`. */
export function cleanGeminiSchema(node: unknown): unknown {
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

export function buildGeminiPayload(
  messages: AiMessage[],
  tools: AiToolDefinition[],
  options?: AiChatOptions,
): Record<string, unknown> {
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
      contents.push({
        role: "model",
        parts: parts.length > 0 ? parts : [{ text: "" }],
      });
    } else if (msg.role === "tool") {
      let parsedOutput: Record<string, unknown>;
      try {
        parsedOutput =
          typeof msg.content === "string"
            ? (JSON.parse(msg.content) as Record<string, unknown>)
            : msg.content;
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
          parameters: cleanGeminiSchema(t.parameters) as Record<
            string,
            unknown
          >,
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

export function composeTimeoutSignal(options?: AiChatOptions): AbortSignal {
  const timeoutSignal = AbortSignal.timeout(options?.timeoutMs ?? 18_000);
  if (!options?.signal) return timeoutSignal;
  const anyFn = (
    AbortSignal as unknown as { any?: (signals: AbortSignal[]) => AbortSignal }
  ).any;
  return typeof anyFn === "function"
    ? anyFn([options.signal, timeoutSignal])
    : options.signal;
}

type GeminiResponseShape = {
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

export async function* readGeminiSseStream(
  body: ReadableStream<Uint8Array>,
): AsyncIterable<AiStreamEvent> {
  const reader = body.getReader();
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
          const data = JSON.parse(jsonStr) as GeminiResponseShape;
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
          // ignore malformed SSE chunk
        }
      }
    }
  } finally {
    reader.releaseLock();
  }
}

export function parseGeminiCompletion(
  data: GeminiResponseShape,
  model: string,
  provider: AiProviderId,
): AiCompletionResult {
  let text = "";
  let thought: string | undefined;
  const toolCalls: AiToolCall[] = [];

  const candidate = data.candidates?.[0];
  if (candidate?.content?.parts) {
    for (const part of candidate.content.parts) {
      if (part.thought)
        thought = (thought ? `${thought}\n` : "") + part.thought;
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
    provider,
  };
}
