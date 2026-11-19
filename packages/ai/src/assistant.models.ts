/**
 * `packages/ai/src/assistant.models.ts`
 *
 * Typed configuration for LLM providers and dynamic role assignment.
 * Model names change frequently; env overrides take precedence.
 */

export type ModelRole = "primary" | "fast" | "vision";

export interface ProviderModelConfig {
  id:
    | "nvidia"
    | "gemini"
    | "openrouter"
    | "groq"
    | "cerebras"
    | "mistral"
    | "local";
  displayName: string;
  baseUrl: string;
  envKeyName: string;
  roles: {
    primary: string;
    fast: string;
    vision: string;
  };
  candidateModels: {
    primary: string[];
    fast: string[];
    vision: string[];
  };
  rateLimits: {
    rpm: number;
    dailyBudgetTokens: Record<
      "starter" | "growth" | "pro" | "enterprise",
      number
    >;
  };
  supportsNativeTools: boolean;
  supportsJsonMode: boolean;
}

export const ASSISTANT_MODELS_CONFIG: Record<
  "nvidia" | "gemini",
  ProviderModelConfig
> = {
  nvidia: {
    id: "nvidia",
    displayName: "NVIDIA NIM",
    baseUrl: "https://integrate.api.nvidia.com/v1",
    envKeyName: "NVIDIA_API_KEY",
    roles: {
      primary:
        process.env.NVIDIA_NIM_PRIMARY_MODEL ||
        "nvidia/nemotron-3-ultra-550b-a55b",
      fast: process.env.NVIDIA_NIM_FAST_MODEL || "openai/gpt-oss-20b",
      vision:
        process.env.NVIDIA_NIM_VISION_MODEL ||
        "meta/llama-3.2-90b-vision-instruct",
    },
    candidateModels: {
      primary: [
        "nvidia/nemotron-3-ultra-550b-a55b",
        "meta/llama-3.3-70b-instruct",
        "qwen/qwen2.5-72b-instruct",
        "meta/llama-3.1-70b-instruct",
      ],
      fast: [
        "openai/gpt-oss-20b",
        "google/gemma-4-31b-it",
        "meta/llama-3.1-8b-instruct",
      ],
      vision: [
        "meta/llama-3.2-90b-vision-instruct",
        "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning",
      ],
    },
    rateLimits: {
      rpm: 40,
      dailyBudgetTokens: {
        starter: 100_000,
        growth: 500_000,
        pro: 2_000_000,
        enterprise: 10_000_000,
      },
    },
    supportsNativeTools: true,
    supportsJsonMode: true,
  },
  gemini: {
    id: "gemini",
    displayName: "Google Gemini",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    envKeyName: "GEMINI_API_KEY",
    roles: {
      primary: process.env.GEMINI_PRIMARY_MODEL || "gemini-2.0-flash",
      fast: process.env.GEMINI_FAST_MODEL || "gemini-2.0-flash-lite",
      vision: process.env.GEMINI_VISION_MODEL || "gemini-2.0-flash",
    },
    candidateModels: {
      primary: [
        "gemini-2.0-flash",
        "gemini-2.5-flash",
        "gemini-1.5-pro",
        "gemini-1.5-flash",
      ],
      fast: [
        "gemini-2.0-flash-lite",
        "gemini-2.5-flash-lite",
        "gemini-1.5-flash",
      ],
      vision: ["gemini-2.0-flash", "gemini-1.5-flash"],
    },
    rateLimits: {
      rpm: 15,
      dailyBudgetTokens: {
        starter: 150_000,
        growth: 750_000,
        pro: 3_000_000,
        enterprise: 15_000_000,
      },
    },
    supportsNativeTools: true,
    supportsJsonMode: true,
  },
};
