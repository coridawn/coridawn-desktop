import { generateKeyPairSync } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createUIMessageStream, tool, type UIMessageChunk } from "ai";
import { z } from "zod";
import {
  buildFailoverChain,
  computeStepBackoffMs,
  createResilientLanguageModel,
  createTurnToolDedupeCache,
  DEDUPE_NOTE,
  isCircuitOpen,
  resetCircuitBreakersForTests,
  resetFallbackCacheForTests,
  resetModelCeilingWarnCacheForTests,
  stableStringify,
  STATIC_SCOUT_SYSTEM_PREFIX,
  streamScoutModelFailoverToWriter,
} from "../server";

const { privateKey: TEST_RSA_PEM } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
  publicKeyEncoding: { type: "spki", format: "pem" },
});

const VERTEX_ENV: NodeJS.ProcessEnv = {
  GOOGLE_CLOUD_PROJECT: "triple-skein-516314-m3",
  GOOGLE_CLIENT_EMAIL: "indi@demo.iam.gserviceaccount.com",
  GOOGLE_PRIVATE_KEY: TEST_RSA_PEM,
  INDI_VERTEX_CHAT_LOCATION: "global",
};

describe("Scout Hydrogen Ceiling, Per-Step Mid-Stream 429 Failover & Tool Dedupe", () => {
  beforeEach(() => {
    delete process.env.AI_PROVIDER_KILL_SWITCH;
    resetCircuitBreakersForTests();
    resetFallbackCacheForTests();
    resetModelCeilingWarnCacheForTests();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("never dispatches above gemini-4-hydrogen and deduplicates clamped failover chains cleanly", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const pollutedEnv: NodeJS.ProcessEnv = {
      ...VERTEX_ENV,
      INDI_MODEL_AUDIT: "gemini-4-neon",
      INDI_MODEL_SMART: "gemini-4-neon",
      INDI_MODEL_FAST: "gemini-3.8-flash",
      INDI_MODEL_LITE: "gemini-3.5-flash-lite",
    };

    const auditChain = await buildFailoverChain("audit", { env: pollutedEnv });
    expect(auditChain.map((c) => c.modelId)).toEqual([
      "gemini-4-hydrogen",
      "gemini-3.8-flash",
      "gemini-3.5-flash-lite",
    ]);
    expect(new Set(auditChain.map((c) => c.modelId)).size).toBe(
      auditChain.length,
    );

    const fastChain = await buildFailoverChain("fast", { env: pollutedEnv });
    expect(fastChain.map((c) => c.modelId)).toEqual([
      "gemini-3.8-flash",
      "gemini-4-hydrogen",
      "gemini-3.5-flash-lite",
    ]);

    const liteChain = await buildFailoverChain("lite", { env: pollutedEnv });
    expect(liteChain.map((c) => c.modelId)).toEqual([
      "gemini-3.5-flash-lite",
      "gemini-3.8-flash",
    ]);
    expect(liteChain.some((c) => c.modelId === "gemini-4-hydrogen")).toBe(
      false,
    );

    // Calling again for the same polluted env must NOT spam model_ceiling_clamped warnings
    const warnCountAfterFirst = warnSpy.mock.calls.length;
    await buildFailoverChain("audit", { env: pollutedEnv });
    expect(warnSpy.mock.calls.length).toBe(warnCountAfterFirst);
  });

  it("uses short jittered backoff (~300ms then ~800ms) for per-step retries", () => {
    expect(computeStepBackoffMs(0, null, 15_000, () => 0.5)).toBe(300);
    expect(computeStepBackoffMs(1, null, 15_000, () => 0.5)).toBe(800);
    expect(computeStepBackoffMs(0, null, 1_500, () => 0.5)).toBeNull();
  });

  it("fails over mid-stream on Step 2 429 from gemini-4-hydrogen to gemini-3.8-flash without snagging", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "info").mockImplementation(() => {});

    let hydrogenCalls = 0;
    let flashCalls = 0;
    const hydrogenThinkingLevels: Array<string | undefined> = [];

    const stubFetch = vi.fn<typeof fetch>(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("oauth2.googleapis.com/token")) {
        return new Response(
          JSON.stringify({ access_token: "test-tok", expires_in: 3600 }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (url.includes("gemini-4-hydrogen")) {
        hydrogenCalls++;
        if (init?.body && typeof init.body === "string") {
          try {
            const parsed = JSON.parse(init.body) as {
              generationConfig?: {
                thinkingConfig?: { thinkingLevel?: string };
              };
            };
            hydrogenThinkingLevels.push(
              parsed.generationConfig?.thinkingConfig?.thinkingLevel,
            );
          } catch {
            // ignore
          }
        }
        // Step 1 succeeds and emits a tool call
        if (hydrogenCalls === 1) {
          const step1Chunk = {
            candidates: [
              {
                content: {
                  role: "model",
                  parts: [
                    {
                      functionCall: {
                        name: "suggest_hsn_sac",
                        args: { title: "MacBook Air M3" },
                      },
                    },
                  ],
                },
                finishReason: "STOP",
                index: 0,
              },
            ],
            usageMetadata: {
              promptTokenCount: 1200,
              cachedContentTokenCount: 900,
              candidatesTokenCount: 18,
              totalTokenCount: 1218,
            },
          };
          return new Response(`data: ${JSON.stringify(step1Chunk)}\n\n`, {
            status: 200,
            headers: { "Content-Type": "text/event-stream" },
          });
        }
        // Step 2 hits 429 RESOURCE_EXHAUSTED on Hydrogen!
        return new Response(
          JSON.stringify({
            error: {
              code: 429,
              message: "Resource exhausted. Please try again later.",
              status: "RESOURCE_EXHAUSTED",
            },
          }),
          {
            status: 429,
            headers: { "Content-Type": "application/json" },
          },
        );
      }

      if (url.includes("gemini-3.8-flash")) {
        flashCalls++;
        const step2Chunk = {
          candidates: [
            {
              content: {
                role: "model",
                parts: [
                  {
                    text: "Staged MacBook Air M3 with HSN 8471 and 18% GST.",
                  },
                ],
              },
              finishReason: "STOP",
              index: 0,
            },
          ],
          usageMetadata: {
            promptTokenCount: 1400,
            cachedContentTokenCount: 1000,
            candidatesTokenCount: 22,
            totalTokenCount: 1422,
          },
        };
        return new Response(`data: ${JSON.stringify(step2Chunk)}\n\n`, {
          status: 200,
          headers: { "Content-Type": "text/event-stream" },
        });
      }

      return new Response("not found", { status: 404 });
    });

    let toolExecutions = 0;
    const mockTools = {
      suggest_hsn_sac: tool({
        description: "Suggest HSN/SAC code",
        inputSchema: z.object({ title: z.string() }),
        execute: async ({ title }) => {
          toolExecutions++;
          return {
            query: title,
            suggestions: [{ code: "8471", gstRate: "18%" }],
          };
        },
      }),
    };

    const chunks: UIMessageChunk[] = [];
    const stream = createUIMessageStream({
      execute: async ({ writer }) => {
        await streamScoutModelFailoverToWriter(writer, {
          uiMessages: [
            {
              id: "u1",
              role: "user",
              parts: [
                { type: "text", text: "Make a new stock item MacBook Air M3" },
              ],
            },
          ],
          system: STATIC_SCOUT_SYSTEM_PREFIX,
          tools: mockTools,
          tier: "smart",
          effortLevel: "auto",
          env: VERTEX_ENV,
          fetchImpl: stubFetch,
          metadataContext: { sources: [], suggestions: [] },
        });
      },
    });

    const reader = stream.getReader();
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) chunks.push(value);
    }

    expect(toolExecutions).toBe(1);
    expect(hydrogenCalls).toBeGreaterThanOrEqual(2);
    expect(flashCalls).toBe(1);
    expect(chunks.some((c) => c.type === "error")).toBe(false);

    const text = chunks
      .filter(
        (c): c is Extract<UIMessageChunk, { type: "text-delta" }> =>
          c.type === "text-delta",
      )
      .map((c) => c.delta)
      .join("");
    expect(text).toContain("Staged MacBook Air M3 with HSN 8471");
    expect(isCircuitOpen("vertex", "gemini-4-hydrogen", VERTEX_ENV)).toBe(true);

    // Step 2 (tool-result follow-up) downgraded Hydrogen thinkingLevel from medium -> low
    if (hydrogenThinkingLevels.length >= 2) {
      expect(hydrogenThinkingLevels[0]?.toLowerCase()).toBe("medium");
      expect(hydrogenThinkingLevels[1]?.toLowerCase()).toBe("low");
    }

    const finish = chunks.find(
      (c): c is Extract<UIMessageChunk, { type: "finish" }> =>
        c.type === "finish",
    );
    expect(finish?.messageMetadata).toMatchObject({
      requestedModel: "gemini-4-hydrogen",
      modelId: "gemini-3.8-flash",
      usedFallback: true,
    });
    const meta = finish?.messageMetadata as {
      fallbackAttempts?: number;
      totalTokens?: number;
    };
    expect(meta.fallbackAttempts).toBeGreaterThanOrEqual(1);
    expect(meta.totalTokens).toBeGreaterThan(0);
  }, 20_000);

  it("accumulates step token usage cleanly in resilient wrapper even if Step 2 fails outright", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});

    const step1Stream = new ReadableStream<Record<string, unknown>>({
      start(controller) {
        controller.enqueue({ type: "stream-start", warnings: [] });
        controller.enqueue({ type: "text-start", id: "t1" });
        controller.enqueue({
          type: "text-delta",
          id: "t1",
          delta: "Step 1 ok",
        });
        controller.enqueue({ type: "text-end", id: "t1" });
        controller.enqueue({
          type: "finish",
          finishReason: "stop",
          usage: {
            inputTokens: {
              total: 500,
              noCache: 200,
              cacheRead: 300,
              cacheWrite: 0,
            },
            outputTokens: { total: 40, text: 40, reasoning: 0 },
          },
        });
        controller.close();
      },
    });

    const failingStream = new ReadableStream<Record<string, unknown>>({
      start(controller) {
        controller.enqueue({
          type: "error",
          error: Object.assign(new Error("Resource exhausted"), {
            statusCode: 429,
          }),
        });
        controller.close();
      },
    });

    let callCount = 0;
    const fakeModel = {
      specificationVersion: "v4" as const,
      provider: "google.vertex.chat",
      modelId: "gemini-4-hydrogen",
      supportedUrls: {},
      doGenerate: async () => ({}),
      doStream: async () => {
        callCount++;
        return { stream: callCount === 1 ? step1Stream : failingStream };
      },
    };

    const resilient = createResilientLanguageModel(
      [
        {
          tier: "smart",
          providerLabel: "vertex",
          modelId: "gemini-4-hydrogen",
          model: fakeModel as never,
          thinkingLevel: "medium",
          maxOutputTokens: 8192,
          omitSamplingOverrides: true,
        },
      ],
      { maxRetriesPerCandidate: 0 },
    );

    const res1 = await resilient.model.doStream({ prompt: [] });
    const r1 = res1.stream.getReader();
    while (!(await r1.read()).done) {
      // drain
    }

    await expect(resilient.model.doStream({ prompt: [] })).rejects.toThrow(
      /Resource exhausted/i,
    );

    const snap = resilient.getSnapshot();
    expect(snap.accumulatedUsage.inputTokens).toBe(500);
    expect(snap.accumulatedUsage.cachedInputTokens).toBe(300);
    expect(snap.accumulatedUsage.outputTokens).toBe(40);
    expect(snap.accumulatedUsage.totalTokens).toBe(540);
  });

  it("hits the per-turn dedupe cache for identical read-only tool calls regardless of key order", () => {
    const cache = createTurnToolDedupeCache();
    expect(stableStringify({ b: 2, a: 1, nested: { z: true, y: false } })).toBe(
      stableStringify({ a: 1, nested: { y: false, z: true }, b: 2 }),
    );

    const args1 = { title: "MacBook Air", unitHint: "Nos" };
    const args2 = { unitHint: "Nos", title: "MacBook Air" };

    expect(cache.get("suggest_hsn_sac", args1)).toEqual({ hit: false });
    cache.set("suggest_hsn_sac", args1, {
      suggestions: [{ code: "8471", gstRate: "18%" }],
    });

    const second = cache.get("suggest_hsn_sac", args2);
    expect(second.hit).toBe(true);
    if (second.hit) {
      const wrapped = cache.wrapDuplicateResult(second.value) as {
        suggestions: unknown[];
        _dedupeNote: string;
      };
      expect(wrapped.suggestions).toEqual([{ code: "8471", gstRate: "18%" }]);
      expect(wrapped._dedupeNote).toBe(DEDUPE_NOTE);
    }
  });
});
