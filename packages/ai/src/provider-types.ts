import type { AiModelRole, AiProviderId } from "./models-config";

export interface AiToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

export interface AiMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  name?: string;
  toolCallId?: string;
  toolCalls?: AiToolCall[];
}

export interface AiToolParameterProperty {
  type: string;
  description?: string;
  enum?: string[];
  items?: Record<string, unknown>;
}

export interface AiToolDefinition {
  name: string;
  description: string;
  parameters: {
    type: "object";
    properties: Record<string, unknown>;
    required?: string[];
  };
}

export type AiStreamEvent =
  | { type: "text-delta"; delta: string }
  | { type: "thought-delta"; delta: string }
  | { type: "tool-call"; toolCall: AiToolCall }
  | { type: "usage"; promptTokens: number; completionTokens: number }
  | { type: "finish"; reason: "stop" | "tool_calls" | "length" | "error" }
  | { type: "error"; error: string; code?: string };

export interface AiProviderCapabilities {
  toolCalling: boolean;
  structuredOutput: boolean;
  vision: boolean;
  contextWindow: number;
  rateLimitRpm: number;
}

export interface AiChatOptions {
  model?: string;
  role?: AiModelRole;
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
  timeoutMs?: number;
}

export interface AiCompletionResult {
  text: string;
  thought?: string;
  toolCalls?: AiToolCall[];
  usage?: { promptTokens: number; completionTokens: number };
  model: string;
  provider: AiProviderId;
}

export interface AiProviderHealth {
  id: AiProviderId;
  displayName: string;
  enabled: boolean;
  tier: "free" | "paid";
  status: "healthy" | "degraded" | "rate_limited" | "disabled" | "error";
  selectedModels: Record<AiModelRole, string>;
  toolCallingVerified: boolean;
  consecutiveFailures: number;
  circuitBreakerUntil: number | null;
  lastError: string | null;
  lastCheckedAt: string | null;
}

export interface AiProviderAdapter {
  readonly id: AiProviderId;
  readonly displayName: string;
  readonly tier: "free" | "paid";
  getCapabilities(): AiProviderCapabilities;
  streamChat(
    messages: AiMessage[],
    tools: AiToolDefinition[],
    options?: AiChatOptions,
  ): AsyncIterable<AiStreamEvent>;
  complete(
    messages: AiMessage[],
    tools?: AiToolDefinition[],
    options?: AiChatOptions,
  ): Promise<AiCompletionResult>;
}
