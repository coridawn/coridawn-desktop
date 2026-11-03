/**
 * Editable AI Model & Provider Configuration (`packages/ai/src/models-config.ts`)
 *
 * Defines provider endpoints, tier classification, rate limits, and ordered
 * candidate model IDs per role (`strong`, `fast`, `vision`, `embedding`).
 * At boot, the provider layer calls each enabled provider's `listModelsUrl`
 * and selects the first available model for each role.
 */

export type AiModelRole = "strong" | "fast" | "vision" | "embedding";

export type AiProviderId =
  | "gemini"
  | "nvidia"
  | "openrouter"
  | "groq"
  | "cerebras"
  | "mistral"
  | "local";

export interface ProviderRoleCandidates {
  /** Primary reasoning, multi-step planning, and tool calling */
  strong: string[];
  /** Fast titles, routing, and follow-up suggestion chips */
  fast: string[];
  /** Multimodal bill/invoice image & PDF extraction */
  vision: string[];
  /** Vector embeddings for knowledge retrieval */
  embedding: string[];
}

export interface ProviderConfigEntry {
  id: AiProviderId;
  displayName: string;
  envKeyName: string;
  tier: "free" | "paid";
  protocol: "gemini" | "openai";
  baseUrl: string;
  listModelsUrl: string;
  chatCompletionsUrl: string;
  contextWindow: number;
  rateLimitRpm: number;
  supportsTools: boolean;
  supportsJson: boolean;
  supportsVision: boolean;
  candidates: ProviderRoleCandidates;
}

export const DEFAULT_PROVIDER_ORDER: AiProviderId[] = [
  "gemini",
  "nvidia",
  "openrouter",
  "groq",
  "cerebras",
  "mistral",
];

export const AI_PROVIDERS_CONFIG: Record<
  Exclude<AiProviderId, "local">,
  ProviderConfigEntry
> = {
  gemini: {
    id: "gemini",
    displayName: "Google Gemini",
    envKeyName: "GEMINI_API_KEY",
    tier: "free",
    protocol: "gemini",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    listModelsUrl: "https://generativelanguage.googleapis.com/v1beta/models",
    chatCompletionsUrl: "https://generativelanguage.googleapis.com/v1beta/models",
    contextWindow: 1_000_000,
    rateLimitRpm: 15,
    supportsTools: true,
    supportsJson: true,
    supportsVision: true,
    candidates: {
      strong: [
        "gemini-2.5-flash",
        "gemini-2.0-flash",
        "gemini-1.5-pro",
        "gemini-1.5-flash",
      ],
      fast: [
        "gemini-2.5-flash-lite",
        "gemini-2.0-flash-lite",
        "gemini-2.0-flash",
        "gemini-1.5-flash",
      ],
      vision: [
        "gemini-2.5-flash",
        "gemini-2.0-flash",
        "gemini-1.5-flash",
      ],
      embedding: [
        "text-embedding-004",
        "embedding-001",
      ],
    },
  },
  nvidia: {
    id: "nvidia",
    displayName: "NVIDIA NIM",
    envKeyName: "NVIDIA_API_KEY",
    tier: "free",
    protocol: "openai",
    baseUrl: "https://integrate.api.nvidia.com/v1",
    listModelsUrl: "https://integrate.api.nvidia.com/v1/models",
    chatCompletionsUrl: "https://integrate.api.nvidia.com/v1/chat/completions",
    contextWindow: 128_000,
    rateLimitRpm: 40,
    supportsTools: true,
    supportsJson: true,
    supportsVision: true,
    candidates: {
      strong: [
        "nvidia/nemotron-3-ultra-550b-a55b",
        "meta/llama-3.3-70b-instruct",
        "meta/llama-3.1-70b-instruct",
        "qwen/qwen2.5-72b-instruct",
        "google/gemma-4-31b-it",
      ],
      fast: [
        "openai/gpt-oss-20b",
        "meta/llama-3.1-8b-instruct",
        "google/gemma-4-31b-it",
      ],
      vision: [
        "meta/llama-3.2-90b-vision-instruct",
        "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning",
        "meta/llama-3.2-11b-vision-instruct",
      ],
      embedding: [
        "nvidia/nv-embedqa-e5-v5",
        "baai/bge-m3",
      ],
    },
  },
  openrouter: {
    id: "openrouter",
    displayName: "OpenRouter",
    envKeyName: "OPENROUTER_API_KEY",
    tier: "free",
    protocol: "openai",
    baseUrl: "https://openrouter.ai/api/v1",
    listModelsUrl: "https://openrouter.ai/api/v1/models",
    chatCompletionsUrl: "https://openrouter.ai/api/v1/chat/completions",
    contextWindow: 128_000,
    rateLimitRpm: 20,
    supportsTools: true,
    supportsJson: true,
    supportsVision: true,
    candidates: {
      strong: [
        "meta-llama/llama-3.3-70b-instruct:free",
        "qwen/qwen-2.5-72b-instruct:free",
        "google/gemini-2.0-flash-exp:free",
        "mistralai/mistral-small-3.1-24b-instruct:free",
        "openrouter/free",
      ],
      fast: [
        "meta-llama/llama-3.1-8b-instruct:free",
        "google/gemma-3-27b-it:free",
        "openrouter/free",
      ],
      vision: [
        "google/gemini-2.0-flash-exp:free",
        "meta-llama/llama-3.2-11b-vision-instruct:free",
        "qwen/qwen2.5-vl-32b-instruct:free",
      ],
      embedding: [],
    },
  },
  groq: {
    id: "groq",
    displayName: "Groq Cloud",
    envKeyName: "GROQ_API_KEY",
    tier: "free",
    protocol: "openai",
    baseUrl: "https://api.groq.com/openai/v1",
    listModelsUrl: "https://api.groq.com/openai/v1/models",
    chatCompletionsUrl: "https://api.groq.com/openai/v1/chat/completions",
    contextWindow: 128_000,
    rateLimitRpm: 30,
    supportsTools: true,
    supportsJson: true,
    supportsVision: true,
    candidates: {
      strong: [
        "llama-3.3-70b-versatile",
        "llama-3.1-70b-versatile",
        "qwen-qwq-32b",
      ],
      fast: [
        "llama-3.1-8b-instant",
        "gemma2-9b-it",
      ],
      vision: [
        "llama-3.2-90b-vision-preview",
        "llama-3.2-11b-vision-preview",
      ],
      embedding: [],
    },
  },
  cerebras: {
    id: "cerebras",
    displayName: "Cerebras",
    envKeyName: "CEREBRAS_API_KEY",
    tier: "free",
    protocol: "openai",
    baseUrl: "https://api.cerebras.ai/v1",
    listModelsUrl: "https://api.cerebras.ai/v1/models",
    chatCompletionsUrl: "https://api.cerebras.ai/v1/chat/completions",
    contextWindow: 64_000,
    rateLimitRpm: 30,
    supportsTools: true,
    supportsJson: true,
    supportsVision: false,
    candidates: {
      strong: ["llama-3.3-70b", "llama3.1-70b"],
      fast: ["llama3.1-8b"],
      vision: [],
      embedding: [],
    },
  },
  mistral: {
    id: "mistral",
    displayName: "Mistral AI",
    envKeyName: "MISTRAL_API_KEY",
    tier: "free",
    protocol: "openai",
    baseUrl: "https://api.mistral.ai/v1",
    listModelsUrl: "https://api.mistral.ai/v1/models",
    chatCompletionsUrl: "https://api.mistral.ai/v1/chat/completions",
    contextWindow: 128_000,
    rateLimitRpm: 15,
    supportsTools: true,
    supportsJson: true,
    supportsVision: true,
    candidates: {
      strong: ["mistral-large-latest", "mistral-small-latest"],
      fast: ["mistral-small-latest", "open-mistral-nemo"],
      vision: ["pixtral-12b-2409"],
      embedding: ["mistral-embed"],
    },
  },
};
