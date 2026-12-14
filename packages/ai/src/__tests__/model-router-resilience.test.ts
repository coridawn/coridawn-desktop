import { generateKeyPairSync } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createUIMessageStream, type UIMessageChunk } from "ai";
import {
  acquireAiLane,
  buildFailoverChain,
  categorizeAiError,
  coalesceBackgroundTask,
  computeJitteredBackoffMs,
  estimateTurnCostUsd,
  extractHttpStatusFromError,
  extractRetryAfterMs,
  isCircuitOpen,
  recordProviderFailure,
  resetAiTrafficShapingForTests,
  resetCircuitBreakersForTests,
  resetFallbackCacheForTests,
  splitPromptPrefixAndSuffix,
  STATIC_SCOUT_SYSTEM_PREFIX,
  streamScoutModelFailoverToWriter,
} from "../server";

const { privateKey: TEST_RSA_PEM } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
  publicKeyEncoding: { type: "spki", format: "pem" },
});

describe("Vertex 429 Error Classification, Resilient Failover & Prefix Caching", () => {
  beforeEach(() => {
    delete process.env.AI_PROVIDER_KILL_SWITCH;
    resetCircuitBreakersForTests();
    resetFallbackCacheForTests();
    resetAiTrafficShapingForTests();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("extracts 429 / 503 across AI_APICallError, response, data.error.code, and cause chains", () => {
    const apiCallErr = Object.assign(
      new Error("Resource exhausted. Please try again later."),
      {
        name: "AI_APICallError",
        statusCode: 429,
        isRetryable: true,
        responseHeaders: { "Retry-After": "2" },
      },
    );
    expect(extractHttpStatusFromError(apiCallErr)).toBe(429);
    expect(extractRetryAfterMs(apiCallErr)).toBe(2000);
    expect(
      categorizeAiError(apiCallErr, { requestId: "req_1903c375" }),
    ).toMatchObject({
      category: "rate_limited",
      requestId: "req_1903c375",
    });

    const nestedErr = new Error("Upstream failed", {
      cause: { data: { error: { code: 429, status: "RESOURCE_EXHAUSTED" } } },
    });
    expect(extractHttpStatusFromError(nestedErr)).toBe(429);
    expect(categorizeAiError(nestedErr).category).toBe("rate_limited");

    const overloadErr = { response: { status: 503 }, message: "UNAVAILABLE" };
    expect(extractHttpStatusFromError(overloadErr)).toBe(503);
    expect(categorizeAiError(overloadErr).category).toBe("transient_overload");
  });

  it("computes jittered backoff bounded by remaining timeout budget", () => {
    expect(computeJitteredBackoffMs(0, null, 20_000, () => 0)).toBe(400);
    expect(computeJitteredBackoffMs(0, null, 20_000, () => 1)).toBe(1200);
    expect(computeJitteredBackoffMs(1, null, 20_000, () => 0.5)).toBe(2000);
    expect(computeJitteredBackoffMs(0, 3000, 20_000, () => 0)).toBe(3000);
    expect(computeJitteredBackoffMs(0, null, 2000, () => 0.5)).toBeNull();
  });

  it("retries & seamlessly fails over from gemini-4-hydrogen (429) to gemini-3.8-flash within the same turn", async () => {
    const env: NodeJS.ProcessEnv = {
      GOOGLE_CLOUD_PROJECT: "triple-skein-516314-m3",
      GOOGLE_CLIENT_EMAIL: "indi@demo.iam.gserviceaccount.com",
      GOOGLE_PRIVATE_KEY: TEST_RSA_PEM,
      INDI_VERTEX_CHAT_LOCATION: "global",
    };

    const errorLogs: string[] = [];
    vi.spyOn(console, "error").mockImplementation((msg) => {
      errorLogs.push(String(msg));
    });
    vi.spyOn(console, "info").mockImplementation(() => {});

    let hydrogenCalls = 0;
    let flashCalls = 0;

    const stubFetch = vi.fn<typeof fetch>(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("oauth2.googleapis.com/token")) {
        return new Response(
          JSON.stringify({ access_token: "test-tok", expires_in: 3600 }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("gemini-4-hydrogen")) {
        hydrogenCalls++;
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
            headers: {
              "Content-Type": "application/json",
              "Retry-After": "0.1",
            },
          },
        );
      }
      if (url.includes("gemini-3.8-flash")) {
        flashCalls++;
        const chunk = {
          candidates: [
            {
              content: {
                role: "model",
                parts: [{ text: "Prepared MacBook Air draft with 10 pcs." }],
              },
              finishReason: "STOP",
              index: 0,
            },
          ],
          usageMetadata: {
            promptTokenCount: 4500,
            cachedContentTokenCount: 4100,
            candidatesTokenCount: 25,
            totalTokenCount: 4525,
          },
        };
        return new Response(`data: ${JSON.stringify(chunk)}\n\n`, {
          status: 200,
          headers: { "Content-Type": "text/event-stream" },
        });
      }
      return new Response("not found", { status: 404 });
    });

    const chain = await buildFailoverChain("smart", {
      env,
      fetchImpl: stubFetch,
    });
    expect(chain.map((c) => c.modelId)).toEqual([
      "gemini-4-hydrogen",
      "gemini-3.8-flash",
      "gemini-3.5-flash-lite",
    ]);

    const chunks: UIMessageChunk[] = [];
    const stream = createUIMessageStream({
      execute: async ({ writer }) => {
        await streamScoutModelFailoverToWriter(writer, {
          uiMessages: [
            {
              id: "u1",
              role: "user",
              parts: [{ type: "text", text: "Create MacBook Air item" }],
            },
          ],
          system: STATIC_SCOUT_SYSTEM_PREFIX,
          tools: {},
          tier: "smart",
          effortLevel: "auto",
          env,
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

    expect(hydrogenCalls).toBe(3); // 1 initial + 2 jittered retries
    expect(flashCalls).toBe(1);
    expect(chunks.some((c) => c.type === "error")).toBe(false);
    const textDeltas = chunks
      .filter(
        (c): c is Extract<UIMessageChunk, { type: "text-delta" }> =>
          c.type === "text-delta",
      )
      .map((c) => c.delta)
      .join("");
    expect(textDeltas).toContain("Prepared MacBook Air draft");

    const finishChunk = chunks.find(
      (c): c is Extract<UIMessageChunk, { type: "finish" }> =>
        c.type === "finish",
    );
    expect(finishChunk?.messageMetadata).toMatchObject({
      requestedModel: "gemini-4-hydrogen",
      modelId: "gemini-3.8-flash",
      usedFallback: true,
      fallbackAttempts: 1,
      cachedInputTokens: 4100,
    });

    // Verify 429 error telemetry never logs status: null or provider_unavailable
    const logged429 = errorLogs
      .map((l) => JSON.parse(l) as Record<string, unknown>)
      .find((o) => o.model === "gemini-4-hydrogen");
    expect(logged429).toMatchObject({
      category: "rate_limited",
      status: 429,
    });
    expect(isCircuitOpen("vertex", "gemini-4-hydrogen", env)).toBe(true);
  }, 20_000);

  it("treats 404 NOT_FOUND on a fallback model as permanent tier-skip and immediately tries the next valid model (429 -> 404 -> healthy)", async () => {
    const env: NodeJS.ProcessEnv = {
      GOOGLE_CLOUD_PROJECT: "triple-skein-516314-m3",
      GOOGLE_CLIENT_EMAIL: "indi@demo.iam.gserviceaccount.com",
      GOOGLE_PRIVATE_KEY: TEST_RSA_PEM,
      INDI_VERTEX_CHAT_LOCATION: "global",
    };

    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "info").mockImplementation(() => {});

    let hydrogenCalls = 0;
    let flash38Calls = 0;
    let lite35Calls = 0;

    const stubFetch = vi.fn<typeof fetch>(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("oauth2.googleapis.com/token")) {
        return new Response(
          JSON.stringify({ access_token: "test-tok", expires_in: 3600 }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("gemini-4-hydrogen")) {
        hydrogenCalls++;
        return new Response(
          JSON.stringify({
            error: {
              code: 429,
              message: "Resource exhausted",
              status: "RESOURCE_EXHAUSTED",
            },
          }),
          {
            status: 429,
            headers: {
              "Content-Type": "application/json",
              "Retry-After": "0.1",
            },
          },
        );
      }
      if (url.includes("gemini-3.8-flash")) {
        flash38Calls++;
        return new Response(
          JSON.stringify({
            error: {
              code: 404,
              message: "Model gemini-3.8-flash not found",
              status: "NOT_FOUND",
            },
          }),
          { status: 404, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("gemini-3.5-flash-lite")) {
        lite35Calls++;
        const chunk = {
          candidates: [
            {
              content: {
                role: "model",
                parts: [{ text: "Recovered via lite fallback." }],
              },
              finishReason: "STOP",
              index: 0,
            },
          ],
          usageMetadata: {
            promptTokenCount: 100,
            candidatesTokenCount: 5,
            totalTokenCount: 105,
          },
        };
        return new Response(`data: ${JSON.stringify(chunk)}\n\n`, {
          status: 200,
          headers: { "Content-Type": "text/event-stream" },
        });
      }
      return new Response("not found", { status: 404 });
    });

    const chunks: UIMessageChunk[] = [];
    const stream = createUIMessageStream({
      execute: async ({ writer }) => {
        await streamScoutModelFailoverToWriter(writer, {
          uiMessages: [
            {
              id: "u1",
              role: "user",
              parts: [{ type: "text", text: "Test 429 -> 404" }],
            },
          ],
          system: STATIC_SCOUT_SYSTEM_PREFIX,
          tools: {},
          tier: "smart",
          effortLevel: "auto",
          env,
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

    expect(hydrogenCalls).toBe(3); // 1 initial + 2 jittered retries
    expect(flash38Calls).toBe(1); // 404 skips retries immediately!
    expect(lite35Calls).toBe(1);
    expect(isCircuitOpen("vertex", "gemini-3.8-flash", env)).toBe(true);
    expect(chunks.some((c) => c.type === "error")).toBe(false);

    const finishChunk = chunks.find(
      (c): c is Extract<UIMessageChunk, { type: "finish" }> =>
        c.type === "finish",
    );
    expect(finishChunk?.messageMetadata).toMatchObject({
      requestedModel: "gemini-4-hydrogen",
      modelId: "gemini-3.5-flash-lite",
      usedFallback: true,
      fallbackAttempts: 2,
    });
  }, 20_000);

  it("opens 30s sliding-window circuit breaker on 3rd transient 429 within 30s", () => {
    const t0 = 1_700_000_000_000;
    expect(
      recordProviderFailure("vertex", "gemini-4-hydrogen", 429, {}, t0).opened,
    ).toBe(false);
    expect(
      recordProviderFailure("vertex", "gemini-4-hydrogen", 429, {}, t0 + 5_000)
        .opened,
    ).toBe(false);
    expect(
      recordProviderFailure("vertex", "gemini-4-hydrogen", 429, {}, t0 + 10_000)
        .opened,
    ).toBe(true);
    expect(isCircuitOpen("vertex", "gemini-4-hydrogen", {}, t0 + 20_000)).toBe(
      true,
    );
    expect(isCircuitOpen("vertex", "gemini-4-hydrogen", {}, t0 + 60_000)).toBe(
      false,
    );
  });

  it("keeps static system prompt prefix byte-identical across volatile dates, routes, and queries", () => {
    const turnA = splitPromptPrefixAndSuffix({
      companyName: "Trading Co.",
      gstin: "27ABCDE1234F1Z5",
      todayIso: "2026-12-13",
      pageContext: { pathname: "/", pageTitle: "Home" },
    });
    const turnB = splitPromptPrefixAndSuffix({
      companyName: "Trading Co.",
      gstin: "27ABCDE1234F1Z5",
      todayIso: "2026-12-14",
      pageContext: {
        pathname: "/items/new",
        pageTitle: "New Item",
        activeFields: [{ label: "Item Name", value: "MacBook Air" }],
      },
    });

    expect(turnA.staticPrefix).toBe(STATIC_SCOUT_SYSTEM_PREFIX);
    expect(turnA.staticPrefix).toBe(turnB.staticPrefix);
    expect(turnA.tenantContext).toBe(turnB.tenantContext);
    expect(turnA.dynamicSuffix).not.toBe(turnB.dynamicSuffix);
  });

  it("enforces priority lane isolation and coalesces duplicate background tasks", async () => {
    const interactive = acquireAiLane("comp-1", "interactive");
    expect(interactive.acquired).toBe(true);

    // Background task must yield while interactive traffic is active
    const bgWhileBusy = acquireAiLane("comp-1", "background");
    expect(bgWhileBusy.acquired).toBe(false);
    interactive.release();

    const bgWhenIdle = acquireAiLane("comp-1", "background");
    expect(bgWhenIdle.acquired).toBe(true);
    bgWhenIdle.release();

    let runs = 0;
    const [a, b] = await Promise.all([
      coalesceBackgroundTask("title:comp-1:c1", async () => {
        runs++;
        await new Promise((r) => setTimeout(r, 10));
        return "MacBook Air stock item";
      }),
      coalesceBackgroundTask("title:comp-1:c1", async () => {
        runs++;
        return "Should coalesce";
      }),
    ]);
    expect(runs).toBe(1);
    expect(a).toBe("MacBook Air stock item");
    expect(b).toBe("MacBook Air stock item");

    expect(
      estimateTurnCostUsd("gemini-4-hydrogen", {
        inputTokens: 100_000,
        cachedInputTokens: 95_000,
        outputTokens: 1_000,
      }),
    ).toBeLessThan(0.01);
  });
});
