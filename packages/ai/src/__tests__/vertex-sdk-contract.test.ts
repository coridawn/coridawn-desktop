import { generateKeyPairSync } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { generateText, streamText, tool } from "ai";
import { z } from "zod";
import {
  getCircuitState,
  isCircuitOpen,
  isCodeBugError,
  normalizeThinkingLevel,
  recordProviderFailure,
  resetCircuitBreakersForTests,
  resetFallbackCacheForTests,
  resolveFallbackProvider,
  resolveScoutModel,
  toAiSdkThinkingLevel,
  toGenaiThinkingLevel,
  type ScoutModelTier,
  type ScoutThinkingLevel,
} from "../server";

const { privateKey: TEST_RSA_PEM } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
  publicKeyEncoding: { type: "spki", format: "pem" },
});

function createStubVertexFetch(
  capturedPayloads: Array<Record<string, unknown>>,
) {
  return vi.fn<typeof fetch>(async (input, init) => {
    const url = typeof input === "string" ? input : input.toString();
    if (url.includes("oauth2.googleapis.com/token")) {
      return new Response(
        JSON.stringify({ access_token: "test-oauth-token", expires_in: 3600 }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }

    if (typeof init?.body === "string") {
      capturedPayloads.push(JSON.parse(init.body) as Record<string, unknown>);
    }

    if (url.includes(":streamGenerateContent")) {
      const chunk = {
        candidates: [
          {
            content: { role: "model", parts: [{ text: "STREAM_OK" }] },
            finishReason: "STOP",
            index: 0,
          },
        ],
        usageMetadata: {
          promptTokenCount: 10,
          candidatesTokenCount: 2,
          totalTokenCount: 12,
        },
      };
      return new Response(`data: ${JSON.stringify(chunk)}\n\n`, {
        status: 200,
        headers: { "Content-Type": "text/event-stream" },
      });
    }

    return new Response(
      JSON.stringify({
        candidates: [
          {
            content: { role: "model", parts: [{ text: "GENERATE_OK" }] },
            finishReason: "STOP",
            index: 0,
          },
        ],
        usageMetadata: {
          promptTokenCount: 10,
          candidatesTokenCount: 2,
          totalTokenCount: 12,
        },
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  });
}

describe("@ai-sdk/google-vertex contract tests (AI_PROVIDER_KILL_SWITCH unset)", () => {
  const prevKillSwitch = process.env.AI_PROVIDER_KILL_SWITCH;

  beforeEach(() => {
    delete process.env.AI_PROVIDER_KILL_SWITCH;
    resetCircuitBreakersForTests();
    resetFallbackCacheForTests();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    if (prevKillSwitch !== undefined) {
      process.env.AI_PROVIDER_KILL_SWITCH = prevKillSwitch;
    } else {
      delete process.env.AI_PROVIDER_KILL_SWITCH;
    }
  });

  it("centralizes lowercase AI SDK vs uppercase GenAI thinking levels without minimal", () => {
    expect(toAiSdkThinkingLevel("LOW")).toBe("low");
    expect(toAiSdkThinkingLevel("MEDIUM")).toBe("medium");
    expect(toAiSdkThinkingLevel("HIGH")).toBe("high");
    expect(toAiSdkThinkingLevel("XHIGH")).toBe("xhigh");
    expect(toAiSdkThinkingLevel("minimal")).toBe("low");

    expect(toGenaiThinkingLevel("low")).toBe("LOW");
    expect(toGenaiThinkingLevel("medium")).toBe("MEDIUM");
    expect(toGenaiThinkingLevel("high")).toBe("HIGH");
    expect(toGenaiThinkingLevel("xhigh")).toBe("XHIGH");
    expect(toGenaiThinkingLevel("minimal")).toBe("LOW");
  });

  it("validates real Vertex generateText and streamText options across all tiers and thinking levels", async () => {
    const env: NodeJS.ProcessEnv = {
      GOOGLE_CLOUD_PROJECT: "demo-vertex-project",
      GOOGLE_CLIENT_EMAIL: "indi@demo.iam.gserviceaccount.com",
      GOOGLE_PRIVATE_KEY: TEST_RSA_PEM,
      INDI_VERTEX_CHAT_LOCATION: "global",
    };

    const tiers: ScoutModelTier[] = ["fast", "smart", "audit"];
    const levels: ScoutThinkingLevel[] = ["LOW", "MEDIUM", "HIGH", "XHIGH"];

    for (const tier of tiers) {
      for (const level of levels) {
        const payloads: Array<Record<string, unknown>> = [];
        const stubFetch = createStubVertexFetch(payloads);
        const target = await resolveScoutModel(tier, undefined, {
          thinkingLevel: level,
          env,
          fetchImpl: stubFetch,
        });
        expect(target?.providerLabel).toBe("vertex");
        expect(target?.thinkingLevel).toBe(
          normalizeThinkingLevel(target!.modelId, toAiSdkThinkingLevel(level)),
        );

        const gen = await generateText({
          model: target!.model,
          prompt: "Reply with OK.",
          maxOutputTokens: 16,
          providerOptions: target!.providerOptions as never,
        });
        expect(gen.text).toBe("GENERATE_OK");

        const streamRes = streamText({
          model: target!.model,
          prompt: "Reply with OK.",
          maxOutputTokens: 16,
          providerOptions: target!.providerOptions as never,
        });
        expect(await streamRes.text).toBe("STREAM_OK");
        expect(payloads.length).toBeGreaterThanOrEqual(2);
      }
    }
  }, 20_000);

  it("validates tool-calling generateText request through real Vertex provider", async () => {
    const env: NodeJS.ProcessEnv = {
      GOOGLE_CLOUD_PROJECT: "demo-vertex-project",
      GOOGLE_CLIENT_EMAIL: "indi@demo.iam.gserviceaccount.com",
      GOOGLE_PRIVATE_KEY: TEST_RSA_PEM,
    };
    const payloads: Array<Record<string, unknown>> = [];
    const stubFetch = createStubVertexFetch(payloads);
    const target = await resolveScoutModel("fast", undefined, {
      thinkingLevel: "MEDIUM",
      env,
      fetchImpl: stubFetch,
    });

    const dummyTool = tool({
      description: "Get dummy GST tax rate",
      inputSchema: z.object({ hsn: z.string() }),
      execute: async ({ hsn }) => ({ hsn, gstRate: "18.00" }),
    });

    const res = await generateText({
      model: target!.model,
      prompt: "Check HSN 8481",
      tools: { get_dummy_gst: dummyTool },
      maxOutputTokens: 16,
      providerOptions: target!.providerOptions as never,
    });
    expect(res.text).toBe("GENERATE_OK");
    expect(payloads[0]?.tools).toBeDefined();
  });

  it("resolves fallback provider dynamically from NVIDIA /v1/models and disables unlisted models with 1 warning", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetchModels = vi.fn<typeof fetch>(
      async () =>
        new Response(
          JSON.stringify({ data: [{ id: "qwen/qwen2.5-72b-instruct" }] }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
    );

    expect(
      await resolveFallbackProvider({ env: {}, fetchImpl: fetchModels }),
    ).toBeNull();
    expect(fetchModels).not.toHaveBeenCalled();

    const deadEnv: NodeJS.ProcessEnv = {
      NVIDIA_API_KEY: "nvapi-valid-key",
      INDI_MODEL_FALLBACK: "meta/llama-3.3-70b-instruct",
    };
    expect(
      await resolveFallbackProvider({ env: deadEnv, fetchImpl: fetchModels }),
    ).toBeNull();
    // Second call uses 1h cache and skips duplicate warning
    expect(
      await resolveFallbackProvider({ env: deadEnv, fetchImpl: fetchModels }),
    ).toBeNull();
    expect(fetchModels).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalledTimes(1);

    const liveEnv: NodeJS.ProcessEnv = {
      NVIDIA_API_KEY: "nvapi-valid-key",
      INDI_MODEL_FALLBACK: "qwen/qwen2.5-72b-instruct",
    };
    const active = await resolveFallbackProvider({
      env: liveEnv,
      fetchImpl: fetchModels,
    });
    expect(active?.providerLabel).toBe("nvidia");
    expect(active?.modelId).toBe("qwen/qwen2.5-72b-instruct");
  });

  it("opens circuit breakers by HTTP class and detects code_bug errors for fail-fast", () => {
    const now = 1_700_000_000_000;
    const cb410 = recordProviderFailure("nvidia", "old-model", 410, {}, now);
    expect(cb410).toEqual({ opened: true, retryableOnce: false });
    expect(isCircuitOpen("nvidia", "old-model", {}, now + 1_000)).toBe(true);
    expect(getCircuitState("nvidia", "old-model")?.openUntilMs).toBe(
      now + 24 * 60 * 60 * 1000,
    );

    const env1 = { GOOGLE_PRIVATE_KEY: "k1" };
    const env2 = { GOOGLE_PRIVATE_KEY: "k2" };
    recordProviderFailure("vertex", "gemini-4-hydrogen", 403, env1, now);
    expect(isCircuitOpen("vertex", "gemini-4-hydrogen", env1, now)).toBe(true);
    expect(isCircuitOpen("vertex", "gemini-4-hydrogen", env2, now)).toBe(false);

    const first429 = recordProviderFailure(
      "vertex",
      "gemini-4-hydrogen",
      429,
      {},
      now,
    );
    expect(first429).toEqual({ opened: false, retryableOnce: true });
    const second429 = recordProviderFailure(
      "vertex",
      "gemini-4-hydrogen",
      429,
      {},
      now + 500,
    );
    expect(second429).toEqual({ opened: false, retryableOnce: true });
    const third429 = recordProviderFailure(
      "vertex",
      "gemini-4-hydrogen",
      429,
      {},
      now + 1_000,
    );
    expect(third429).toEqual({ opened: true, retryableOnce: false });
    expect(isCircuitOpen("vertex", "gemini-4-hydrogen", {}, now + 10_000)).toBe(
      true,
    );
    expect(isCircuitOpen("vertex", "gemini-4-hydrogen", {}, now + 50_000)).toBe(
      false,
    );

    const argErr = new Error("invalid vertex provider options");
    argErr.name = "AI_InvalidArgumentError";
    expect(isCodeBugError(argErr)).toBe(true);
  });
});
