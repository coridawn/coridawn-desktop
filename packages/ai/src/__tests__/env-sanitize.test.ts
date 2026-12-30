import { describe, expect, it } from "vitest";
import {
  assertValidAiEnvKeys,
  categorizeAiError,
  classifyAiProviderError,
  createHeaderSanitizingFetch,
  createZeroLlmScoutResponse,
  generateConversationTitle,
  getAiProviderDiagnostics,
  getScoutModelConfig,
  parseUserFacingAiError,
  sanitizeApiKey,
  sanitizeHttpHeaderValue,
  toScoutUiMessageResponse,
} from "../server";

describe("AI environment sanitization, fallback slugs, and diagnostics", () => {
  it("strips quotes/whitespace and rejects non-ASCII ellipsis characters", () => {
    expect(
      sanitizeApiKey('  "sk-valid-ascii-123"  ', "NVIDIA_API_KEY"),
    ).toEqual({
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
    const cfg = getScoutModelConfig({
      GOOGLE_CLOUD_PROJECT: "coridawn-gemini-plat",
      GOOGLE_CLIENT_EMAIL: "indi@coridawn.iam.gserviceaccount.com",
      GOOGLE_PRIVATE_KEY:
        "-----BEGIN PRIVATE KEY-----\\nKEY\\n-----END PRIVATE KEY-----",
    });
    expect(cfg.vertexProject).toBe("coridawn-gemini-plat");
    expect(cfg.vertexConfigured).toBe(true);
    expect(cfg.liteModel).toBe("gemini-3.5-flash-lite");
    expect(cfg.fastModel).toBe("gemini-3.8-flash");
    expect(cfg.smartModel).toBe("gemini-4-hydrogen");
    expect(cfg.auditModel).toBe("gemini-4-hydrogen");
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
    expect(
      classifyAiProviderError(new Error("HTTP 402 billing disabled")),
    ).toContain("billing");
    expect(
      classifyAiProviderError(
        new Error(
          "Free Trial Welcome credit no longer applies to Gemini platform usage",
        ),
      ),
    ).toContain("paid billing account");
    expect(classifyAiProviderError(new Error("404 model not found"))).toContain(
      "404",
    );
    expect(classifyAiProviderError(new Error("429 quota exceeded"))).toContain(
      "rate limit",
    );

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
    expect(parseUserFacingAiError("An error occurred")).toMatchObject({
      code: "unknown",
      title: "Scout ran into a snag",
      requestId: null,
      retryable: true,
      action: { label: "Try again", kind: "retry" },
    });
    expect(
      parseUserFacingAiError(
        "Scout is temporarily unavailable. Try again in a minute. [ref: req_1a2b3c4d]",
      ),
    ).toMatchObject({
      code: "service_unavailable",
      title: "Scout ran into a snag",
      requestId: "req_1a2b3c4d",
      retryable: true,
      action: { label: "Try again", kind: "retry" },
    });
  });

  it("maps AI failures to human-friendly recovery categories", () => {
    expect(
      parseUserFacingAiError("AI is not configured for this workspace"),
    ).toMatchObject({ code: "not_configured", retryable: false });
    expect(parseUserFacingAiError("429 rate limit exceeded")).toMatchObject({
      code: "rate_limited",
      retryable: true,
    });
    expect(parseUserFacingAiError("402 insufficient_quota")).toMatchObject({
      code: "quota_exceeded",
      retryable: true,
    });
    expect(parseUserFacingAiError("Network request failed")).toMatchObject({
      code: "network",
      title: "Connection interrupted",
      retryable: true,
    });
    expect(parseUserFacingAiError("AI request timed out")).toMatchObject({
      code: "timeout",
      title: "Connection interrupted",
      retryable: true,
    });
    expect(
      parseUserFacingAiError("401 unauthorized session expired"),
    ).toMatchObject({
      code: "unauthorized",
      title: "Your session expired",
      retryable: false,
    });
    expect(parseUserFacingAiError("Context length exceeded")).toMatchObject({
      code: "context_too_large",
      retryable: false,
    });
    expect(parseUserFacingAiError("503 service unavailable")).toMatchObject({
      code: "service_unavailable",
      retryable: true,
    });
  });

  it("extracts not_configured errors from JSON-wrapped chat wire payloads", () => {
    expect(
      parseUserFacingAiError(
        '{"error":{"message":"AI is not configured for this workspace."},"requestId":"req_wire123"}',
      ),
    ).toMatchObject({
      code: "not_configured",
      title: "Coridawn Scout isn’t set up yet",
      requestId: "req_wire123",
      retryable: false,
      action: { label: "Open AI settings", kind: "settings" },
    });

    const uuidLeakPayload = parseUserFacingAiError(
      '{"error":{"message":"503 error for companyId 2d28d753-00bd-4ae1-800f-3d309336addf"},"requestId":"2d28d753-00bd-4ae1-800f-3d309336addf"}',
    );
    expect(uuidLeakPayload.requestId).toBeNull();
    expect(uuidLeakPayload.message).not.toContain("2d28d753");
  });

  it("reports provider diagnostics cleanly without leaking secrets", () => {
    const diag = getAiProviderDiagnostics({
      GOOGLE_VERTEX_PROJECT: "coridawn-prod",
      GOOGLE_CLIENT_EMAIL: "indi@coridawn.iam.gserviceaccount.com",
      GOOGLE_PRIVATE_KEY:
        "-----BEGIN PRIVATE KEY-----\\nKEY\\n-----END PRIVATE KEY-----",
      NVIDIA_API_KEY: "nvapi-bad…ellipsis",
      GOOGLE_DOCUMENT_AI_PROCESSOR_ID: "proc-123",
      INDI_AGENT_ENGINE_RESOURCE:
        "projects/coridawn-prod/locations/asia-south1/reasoningEngines/123",
      VERTEX_MODEL_ARMOR_TEMPLATE:
        "projects/coridawn-prod/locations/asia-south1/templates/strict",
      INDI_CLOUD_TRACE_ENABLED: "true",
      GOOGLE_MAPS_SERVER_API_KEY: "AIza-maps-ok",
    });

    expect(diag.anyChatProviderActive).toBe(true);
    expect(diag.warnings.some((w) => w.includes("NVIDIA_API_KEY"))).toBe(true);
    expect(JSON.stringify(diag)).not.toContain("AIza-maps-ok");
    expect(diag.providers.find((p) => p.id === "nvidia")?.status).toBe(
      "invalid",
    );
    expect(diag.providers.find((p) => p.id === "vertex")?.status).toBe(
      "active",
    );
    expect(diag.providers.find((p) => p.id === "adk")?.status).toBe("active");
    expect(diag.providers.find((p) => p.id === "memoryBank")?.status).toBe(
      "active",
    );
    expect(diag.providers.find((p) => p.id === "modelArmor")?.status).toBe(
      "active",
    );
    expect(diag.providers.find((p) => p.id === "cloudTrace")?.status).toBe(
      "active",
    );
    expect(diag.providers.find((p) => p.id === "documentAi")?.status).toBe(
      "active",
    );
    expect(diag.providers.find((p) => p.id === "googleMaps")?.status).toBe(
      "active",
    );
  });

  it("sanitizes U+2026 at index 37 and >255 chars so Headers() never throws ByteString TypeError", () => {
    const exactCrashInput = "Give me a complete business overviews\u2026";
    expect(exactCrashInput.charCodeAt(37)).toBe(8230);

    const safeHeader = sanitizeHttpHeaderValue(exactCrashInput);
    expect(safeHeader).toBe("Give me a complete business overviews...");
    expect(
      () => new Headers({ "X-Scout-Chat-Title": safeHeader }),
    ).not.toThrow();

    const noisyUnicode =
      "Tax summary \u201C₹1,25,000\u201D \u2014 हिंदी 📊\r\nNext line\u2026";
    const cleanedNoisy = sanitizeHttpHeaderValue(noisyUnicode);
    for (const ch of cleanedNoisy) {
      const cp = ch.codePointAt(0)!;
      expect(cp).toBeGreaterThanOrEqual(32);
      expect(cp).toBeLessThanOrEqual(255);
      expect(cp).not.toBe(127);
    }
    expect(cleanedNoisy).toContain('Tax summary "1,25,000" -');
    expect(cleanedNoisy.endsWith("...")).toBe(true);
    expect(
      () => new Headers({ "X-Scout-Chat-Title": cleanedNoisy }),
    ).not.toThrow();
  });

  it("generates ASCII-safe titles and builds Response headers safely even for legacy DB titles", () => {
    const longPrompt =
      "Provide a full multi-month business overview across branches";
    const generated = generateConversationTitle(longPrompt);
    expect(generated.includes("\u2026")).toBe(false);
    expect(generated.endsWith("...")).toBe(true);

    const legacyTitleWithEllipsisAt37 = `${"A".repeat(37)}\u2026`;
    expect(legacyTitleWithEllipsisAt37.charCodeAt(37)).toBe(8230);

    const dummyStream = new ReadableStream({
      start(controller) {
        controller.close();
      },
    });
    const sseRes = toScoutUiMessageResponse(dummyStream, {
      chatId: "chat-123",
      chatTitle: legacyTitleWithEllipsisAt37,
    });
    expect(sseRes.headers.get("X-Scout-Chat-Title")).toBe(
      `${"A".repeat(37)}...`,
    );

    const zeroRes = createZeroLlmScoutResponse({
      uiMessages: [],
      text: "Opening dashboard",
      suggestions: [],
      elapsedMs: 2,
      chatId: "chat-123",
      chatTitle: legacyTitleWithEllipsisAt37,
    });
    expect(zeroRes.headers.get("X-Scout-Chat-Title")).toBe(
      `${"A".repeat(37)}...`,
    );
  });

  it("sanitizes outgoing fetch headers via createHeaderSanitizingFetch and rejects broken env keys", async () => {
    let seenHeaders: Headers | null = null;
    const wrappedFetch = createHeaderSanitizingFetch(async (_input, init) => {
      seenHeaders = new Headers(init?.headers);
      return new Response("ok", { status: 200 });
    });

    await wrappedFetch("https://example.test", {
      headers: {
        Authorization: `Bearer ${"x".repeat(30)}\u2026`,
        "X-Custom": "hello ₹ world 🚀",
      },
    });
    expect(seenHeaders!.get("Authorization")).toBe(
      `Bearer ${"x".repeat(30)}...`,
    );
    expect(seenHeaders!.get("X-Custom")).toBe("hello  world");

    expect(() =>
      assertValidAiEnvKeys({
        GEMINI_API_KEY: "AIzaSy-truncated\u2026key",
      }),
    ).toThrow(/GEMINI_API_KEY.*non-ASCII/i);

    expect(() =>
      assertValidAiEnvKeys({
        GOOGLE_VERTEX_PROJECT: "my-project",
        GOOGLE_CLIENT_EMAIL: "indi@my-project.iam.gserviceaccount.com",
        GOOGLE_PRIVATE_KEY:
          "-----BEGIN PRIVATE KEY-----\\nabc\\n-----END PRIVATE KEY-----",
        GEMINI_API_KEY: "AIzaSyValidAsciiKey123",
      }),
    ).not.toThrow();
  });
});
