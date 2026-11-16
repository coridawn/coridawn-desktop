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
  | "vertex"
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
  "vertex",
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
  vertex: {
    id: "vertex",
    displayName: "Google Cloud Vertex AI",
    envKeyName: "GOOGLE_VERTEX_PROJECT",
    tier: "free",
    protocol: "gemini",
    baseUrl: "https://us-central1-aiplatform.googleapis.com/v1",
    listModelsUrl: "https://us-central1-aiplatform.googleapis.com/v1",
    chatCompletionsUrl: "https://us-central1-aiplatform.googleapis.com/v1",
    contextWindow: 1_000_000,
    rateLimitRpm: 60,
    supportsTools: true,
    supportsJson: true,
    supportsVision: true,
    candidates: {
      strong: [
        "gemini-2.5-flash",
        "gemini-2.5-pro",
      ],
      fast: [
        "gemini-2.5-flash",
      ],
      vision: [
        "gemini-2.5-flash",
        "gemini-2.5-pro",
      ],
      embedding: [
        "text-embedding-005",
      ],
    },
  },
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
        "gemini-flash-latest",
        "gemini-2.5-flash",
        "gemini-2.5-flash-lite",
        "gemini-2.0-flash",
      ],
      fast: [
        "gemini-flash-latest",
        "gemini-2.5-flash",
        "gemini-2.5-flash-lite",
      ],
      vision: [
        "gemini-2.5-flash",
        "gemini-2.0-flash",
      ],
      embedding: [
        "text-embedding-004",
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
        "meta/llama-3.3-70b-instruct",
        "nvidia/llama-3.3-nemotron-super-49b-v1",
        "qwen/qwen2.5-72b-instruct",
        "nvidia/nemotron-3.5-lightning-30b-a3b",
      ],
      fast: [
        "nvidia/nemotron-3.5-bolt-e4b",
        "nvidia/nemotron-3.5-lightning-30b-a3b",
      ],
      vision: [
        "nvidia/nemotron-3.5-super-vl-120b-a12b",
        "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning",
      ],
      embedding: [
        "nvidia/nemotron-3.5-embed-1b",
        "nvidia/nemotron-3.5-embed-8b",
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
        "google/gemini-2.5-flash:free",
        "meta-llama/llama-3.3-70b-instruct:free",
        "google/gemma-4-31b-it:free",
        "openrouter/free",
      ],
      fast: [
        "google/gemini-2.5-flash:free",
        "meta-llama/llama-3.3-70b-instruct:free",
        "google/gemma-4-26b-a4b-it:free",
        "openrouter/free",
      ],
      vision: [
        "google/gemma-4-31b-it:free",
        "nvidia/nemotron-3.5-super-vl:free",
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
