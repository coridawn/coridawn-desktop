import { describe, expect, it } from "vitest";
import {
  categorizeAiError,
  classifyAiProviderError,
  getAiProviderDiagnostics,
  getIndiModelConfig,
  parseUserFacingAiError,
  sanitizeApiKey,
} from "../server";

describe("AI environment sanitization, fallback slugs, and diagnostics", () => {
  it("strips quotes/whitespace and rejects non-ASCII ellipsis characters", () => {
    expect(sanitizeApiKey('  "sk-valid-ascii-123"  ', "NVIDIA_API_KEY")).toEqual({
      value: "sk-valid-ascii-123",
      warning: null,
    });

    const broken = sanitizeApiKey("nvapi-abc…xyz", "NVIDIA_API_KEY");
    expect(broken.value).toBeNull();
    expect(broken.warning).toContain("NVIDIA_API_KEY");
    expect(broken.warning).toContain("non-ASCII");
  });

  it("normalizes escaped PEM newlines when allowNewlines is enabled", () => {
    const pem = sanitizeApiKey(
      '"-----BEGIN PRIVATE KEY-----\\nABC\\n-----END PRIVATE KEY-----\\n"',
      "GOOGLE_PRIVATE_KEY",
      { allowNewlines: true },
    );
    expect(pem.warning).toBeNull();
    expect(pem.value).toBe(
      "-----BEGIN PRIVATE KEY-----\nABC\n-----END PRIVATE KEY-----",
    );
  });

  it("uses valid Gemini Platform ADC + NVIDIA NIM default fallback models", () => {
    const cfg = getIndiModelConfig({
      GOOGLE_CLOUD_PROJECT: "coridawn-gemini-plat",
      GOOGLE_CLIENT_EMAIL: "indi@coridawn.iam.gserviceaccount.com",
      GOOGLE_PRIVATE_KEY: "-----BEGIN PRIVATE KEY-----\\nKEY\\n-----END PRIVATE KEY-----",
    });
    expect(cfg.vertexProject).toBe("coridawn-gemini-plat");
    expect(cfg.vertexConfigured).toBe(true);
    expect(cfg.fastModel).toBe("gemini-4-hydrogen");
    expect(cfg.smartModel).toBe("gemini-4-hydrogen");
    expect(cfg.auditModel).toBe("gemini-4-neon");
    expect(cfg.liveModel).toBe("gemini-4-live");
    expect(cfg.chatLocation).toBe("global");
    expect(cfg.fallbackModel).toBe("");
    expect(cfg.embeddingModel).toBe("text-embedding-004");
  });

  it("classifies ByteString, free-trial/billing, auth, 404, and quota failures clearly", () => {
    expect(
      classifyAiProviderError(
        new TypeError("Cannot convert argument to a ByteString"),
      ),
    ).toContain("non-ASCII");
    expect(classifyAiProviderError(new Error("HTTP 402 billing disabled"))).toContain(
      "billing",
    );
    expect(
      classifyAiProviderError(
        new Error("Free Trial Welcome credit no longer applies to Gemini platform usage"),
      ),
    ).toContain("paid billing account");
    expect(classifyAiProviderError(new Error("404 model not found"))).toContain(
      "404",
    );
    expect(
      classifyAiProviderError(new Error("429 quota exceeded")),
    ).toContain("rate limit");

    expect(
      categorizeAiError(new Error("AI_InvalidArgumentError"), {
        requestId: "req_abc12345",
      }).category,
    ).toBe("code_bug");
    expect(
      categorizeAiError(new Error("No AI provider is configured."), {
        isAdmin: true,
      }),
    ).toMatchObject({
      category: "not_configured",
      message: "AI is not configured for this workspace.",
    });
    expect(parseUserFacingAiError("An error occurred")).toEqual({
      message: "Indi is temporarily unavailable. Try again in a minute.",
      requestId: null,
    });
    expect(
      parseUserFacingAiError(
        "Indi is temporarily unavailable. Try again in a minute. [ref: req_1a2b3c4d]",
      ),
    ).toEqual({
      message: "Indi is temporarily unavailable. Try again in a minute.",
      requestId: "req_1a2b3c4d",
    });
  });

  it("reports provider diagnostics cleanly without leaking secrets", () => {
    const diag = getAiProviderDiagnostics({
      GOOGLE_VERTEX_PROJECT: "coridawn-prod",
      GOOGLE_CLIENT_EMAIL: "indi@coridawn.iam.gserviceaccount.com",
      GOOGLE_PRIVATE_KEY: "-----BEGIN PRIVATE KEY-----\\nKEY\\n-----END PRIVATE KEY-----",
      NVIDIA_API_KEY: "nvapi-bad…ellipsis",
      GOOGLE_DOCUMENT_AI_PROCESSOR_ID: "proc-123",
      INDI_AGENT_ENGINE_RESOURCE: "projects/coridawn-prod/locations/asia-south1/reasoningEngines/123",
      VERTEX_MODEL_ARMOR_TEMPLATE: "projects/coridawn-prod/locations/asia-south1/templates/strict",
      INDI_CLOUD_TRACE_ENABLED: "true",
      NEXT_PUBLIC_GOOGLE_MAPS_API_KEY: "AIza-maps-ok",
    });

    expect(diag.anyChatProviderActive).toBe(true);
    expect(diag.warnings.some((w) => w.includes("NVIDIA_API_KEY"))).toBe(true);
    expect(JSON.stringify(diag)).not.toContain("AIza-maps-ok");
    expect(
      diag.providers.find((p) => p.id === "nvidia")?.status,
    ).toBe("invalid");
    expect(
      diag.providers.find((p) => p.id === "vertex")?.status,
    ).toBe("active");
    expect(
      diag.providers.find((p) => p.id === "adk")?.status,
    ).toBe("active");
    expect(
      diag.providers.find((p) => p.id === "memoryBank")?.status,
    ).toBe("active");
    expect(
      diag.providers.find((p) => p.id === "modelArmor")?.status,
    ).toBe("active");
    expect(
      diag.providers.find((p) => p.id === "cloudTrace")?.status,
    ).toBe("active");
    expect(
      diag.providers.find((p) => p.id === "documentAi")?.status,
    ).toBe("active");
    expect(
      diag.providers.find((p) => p.id === "googleMaps")?.status,
    ).toBe("active");
  });
});
