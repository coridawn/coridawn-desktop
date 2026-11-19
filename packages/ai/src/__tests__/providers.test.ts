import { describe, expect, it } from "vitest";
import {
  AiProviderRouter,
  GeminiAdapter,
  LocalFallbackAdapter,
  OpenAiCompatibleAdapter,
  VertexAiAdapter,
  createMaskingVault,
  maskText,
  summarizeAndCapToolOutput,
  unmaskText,
} from "../index";
import { generateKeyPairSync } from "node:crypto";

describe("PII & Token Masking (P4)", () => {
  it("masks and re-hydrates GSTIN, PAN, phone, email, and bank account tokens", () => {
    const vault = createMaskingVault();
    const raw =
      "Payment of ₹45,000 to GSTIN 27AAAAA0000A1Z5, PAN ABCDE1234F, phone 9876543210, email test@sharma.in, IFSC HDFC0001234, acct 12345678901234";

    const masked = maskText(raw, vault);
    expect(masked).not.toContain("27AAAAA0000A1Z5");
    expect(masked).not.toContain("ABCDE1234F");
    expect(masked).not.toContain("9876543210");
    expect(masked).not.toContain("test@sharma.in");
    expect(masked).toContain("[[GSTIN_1]]");
    expect(masked).toContain("[[PAN_1]]");
    expect(masked).toContain("[[PHONE_1]]");
    expect(masked).toContain("[[EMAIL_1]]");

    const unmasked = unmaskText(masked, vault);
    expect(unmasked).toBe(raw);
  });

  it("masks party and item names when maskNames option is enabled", () => {
    const vault = createMaskingVault();
    const raw = "Sale of 10 Aluminium Bearing to Vertex Retail on credit";

    const masked = maskText(raw, vault, {
      maskNames: true,
      knownPartyNames: ["Vertex Retail"],
      knownItemNames: ["Aluminium Bearing"],
    });

    expect(masked).not.toContain("Vertex Retail");
    expect(masked).not.toContain("Aluminium Bearing");
    expect(masked).toContain("[[PARTY_1]]");
    expect(masked).toContain("[[ITEM_1]]");

    const restored = unmaskText(masked, vault);
    expect(restored).toBe(raw);
  });

  it("caps tool rows to top 50 rows before sending to external model", () => {
    const vault = createMaskingVault();
    const output = {
      total: "500000.00",
      rows: Array.from({ length: 120 }, (_, i) => ({
        id: `item-${i}`,
        name: `Item ${i}`,
        amount: "100.00",
      })),
    };

    const capped = summarizeAndCapToolOutput(output, vault);
    expect((capped.rows as unknown[]).length).toBe(50);
    expect(capped.truncated).toBe(true);
    expect(capped.totalRows).toBe(120);
    expect(capped.shownRows).toBe(50);
  });
});

describe("Local Fallback Adapter (P1 / P2)", () => {
  it("answers greetings with friendly model-written prose and does not call tools", async () => {
    const adapter = new LocalFallbackAdapter();
    const res = await adapter.complete([{ role: "user", content: "Hi" }]);
    expect(res.text.toLowerCase()).toContain("hello");
    expect(res.text.toLowerCase()).toContain("indisoftpro");
    expect(res.toolCalls).toBeUndefined();
  });

  it("plans get_stock_position when asked about low stock", async () => {
    const adapter = new LocalFallbackAdapter();
    const res = await adapter.complete([
      { role: "user", content: "Which items are low in stock?" },
    ]);
    expect(res.toolCalls).toBeDefined();
    expect(res.toolCalls?.[0]?.name).toBe("get_stock_position");
  });

  it("streams incremental chunks across multiple events", async () => {
    const adapter = new LocalFallbackAdapter();
    const stream = adapter.streamChat(
      [{ role: "user", content: "Hi, what can you do?" }],
      [],
    );
    const deltas: string[] = [];
    for await (const event of stream) {
      if (event.type === "text-delta") {
        deltas.push(event.delta);
      }
    }
    expect(deltas.length).toBeGreaterThanOrEqual(5);
    expect(deltas.join("")).toContain("Indisoftpro");
  });
});

describe("AI Provider Router & Fallback Ladder (P2)", () => {
  it("falls back to backup model and sets usingBackupModel when primary provider fails", async () => {
    // Mock fetch that fails for NVIDIA but succeeds for Local
    const mockFetch: typeof fetch = async (_url) => {
      return new Response(
        JSON.stringify({ error: "NVIDIA service unavailable" }),
        {
          status: 503,
        },
      );
    };

    const router = new AiProviderRouter({
      env: {
        AI_PROVIDER_ORDER: "nvidia,local",
        NVIDIA_API_KEY: "dummy-key",
      },
      fetchImpl: mockFetch,
    });

    const res = await router.complete([{ role: "user", content: "Hello" }]);

    expect(res.provider).toBe("local");
    expect(res.usingBackupModel).toBe(true);
    expect(res.text).toContain("Indisoftpro");
  });

  it("trips circuit breaker on consecutive errors or 429", async () => {
    const mockFetch: typeof fetch = async () => {
      return new Response(JSON.stringify({ error: "Rate limit exceeded" }), {
        status: 429,
        headers: { "retry-after": "60" },
      });
    };

    const router = new AiProviderRouter({
      env: {
        AI_PROVIDER_ORDER: "nvidia,local",
        NVIDIA_API_KEY: "dummy-key",
      },
      fetchImpl: mockFetch,
    });

    // First attempt triggers 429 and trips circuit breaker
    await router.complete([{ role: "user", content: "Hello" }]);

    const health = router.getHealthSummary().find((h) => h.id === "nvidia");
    expect(health?.status).toBe("rate_limited");
    expect(health?.circuitBreakerUntil).toBeGreaterThan(Date.now());
  });

  it("fails over streamTurn to backup/local when primary stream yields an error event", async () => {
    const failingFetch: typeof fetch = async () =>
      new Response(JSON.stringify({ error: { message: "Model not found" } }), {
        status: 404,
      });

    const router = new AiProviderRouter({
      env: {
        AI_PROVIDER_ORDER: "nvidia,local",
        NVIDIA_API_KEY: "dummy-key",
      },
      fetchImpl: failingFetch,
    });

    const turn = await router.streamTurn([{ role: "user", content: "Hi" }], []);

    expect(turn.providerId).toBe("local");
    expect(turn.usingBackupModel).toBe(true);

    const events: string[] = [];
    for await (const ev of turn.stream) {
      if (ev.type === "text-delta") {
        events.push(ev.delta);
      } else if (ev.type === "error") {
        throw new Error(`Unexpected stream error event: ${ev.error}`);
      }
    }
    expect(events.join("")).toContain("Indisoftpro");

    const health = router.getHealthSummary().find((h) => h.id === "nvidia");
    expect(health?.status).toBe("degraded");
    expect(health?.consecutiveFailures).toBeGreaterThanOrEqual(1);
    expect(health?.lastError).toBeTruthy();
  });

  it("constructs global and regional Vertex AI endpoints and falls back on 404 with caching", async () => {
    const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
    const calledUrls: string[] = [];

    const mockFetch: typeof fetch = async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      calledUrls.push(url);
      if (url === "https://oauth2.googleapis.com/token") {
        return new Response(
          JSON.stringify({ access_token: "ya29.test", expires_in: 3600 }),
          {
            status: 200,
          },
        );
      }
      if (url.startsWith("https://global-aiplatform.googleapis.com")) {
        throw new Error(
          "Must never construct global-aiplatform.googleapis.com",
        );
      }
      if (
        url.startsWith(
          "https://aiplatform.googleapis.com/v1/projects/proj/locations/global/publishers/google/models/gemini-2.5-flash:generateContent",
        )
      ) {
        return new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: "VERTEX_OK" }] } }],
          }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({ error: { code: 404, message: "Not found" } }),
        {
          status: 404,
        },
      );
    };

    const vertex = new VertexAiAdapter({
      projectId: "proj",
      location: "us-central1",
      clientEmail: "bot@proj.iam.gserviceaccount.com",
      privateKey: pem,
      fetchImpl: mockFetch,
    });

    const res1 = await vertex.complete([{ role: "user", content: "hi" }], [], {
      role: "fast",
    });
    expect(res1.text).toBe("VERTEX_OK");
    expect(
      calledUrls.some((u) =>
        u.startsWith(
          "https://aiplatform.googleapis.com/v1/projects/proj/locations/global/",
        ),
      ),
    ).toBe(true);

    const beforeSecond = calledUrls.length;
    const res2 = await vertex.complete(
      [{ role: "user", content: "hi again" }],
      [],
      { role: "fast" },
    );
    expect(res2.text).toBe("VERTEX_OK");
    expect(calledUrls.length - beforeSecond).toBe(1);
  });

  it("retries 410 on OpenAiCompatibleAdapter via GET /models discovery and strips latest/pro in GeminiAdapter", async () => {
    const requestedUrls: string[] = [];
    const nimFetch: typeof fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      requestedUrls.push(url);
      if (url.endsWith("/models")) {
        return new Response(
          JSON.stringify({ data: [{ id: "deepseek-ai/deepseek-v4.1-flash" }] }),
          { status: 200 },
        );
      }
      const body = JSON.parse(String(init?.body ?? "{}")) as { model?: string };
      if (body.model === "deepseek-ai/deepseek-v4.1-flash") {
        return new Response(
          JSON.stringify({ choices: [{ message: { content: "NIM_OK" } }] }),
          { status: 200 },
        );
      }
      return new Response("Gone", { status: 410 });
    };

    const nim = new OpenAiCompatibleAdapter({
      id: "nvidia",
      displayName: "NVIDIA NIM",
      tier: "free",
      apiKey: "dummy",
      baseUrl: "https://integrate.api.nvidia.com/v1",
      defaultModel: "retired/slug",
      candidateModels: ["retired/slug"],
      fetchImpl: nimFetch,
    });

    const nimRes = await nim.complete([{ role: "user", content: "ok" }]);
    expect(nimRes.text).toBe("NIM_OK");
    expect(requestedUrls.some((u) => u.endsWith("/models"))).toBe(true);

    const geminiUrls: string[] = [];
    const gemini = new GeminiAdapter({
      apiKey: "dummy",
      defaultModel: "gemini-flash-latest",
      candidateModels: [
        "gemini-flash-latest",
        "gemini-2.5-pro",
        "gemini-2.5-flash",
      ],
      fetchImpl: async (input) => {
        geminiUrls.push(typeof input === "string" ? input : input.toString());
        return new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: "FLASH_OK" }] } }],
          }),
          { status: 200 },
        );
      },
    });
    const gemRes = await gemini.complete([{ role: "user", content: "ok" }]);
    expect(gemRes.text).toBe("FLASH_OK");
    expect(geminiUrls[0]).toContain("gemini-2.5-flash");
    expect(geminiUrls[0]).not.toContain("gemini-flash-latest");
    expect(geminiUrls[0]).not.toContain("pro");
  });
});
