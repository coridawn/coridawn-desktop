import { describe, expect, it } from "vitest";
import {
  AiProviderRouter,
  LocalFallbackAdapter,
  createMaskingVault,
  maskText,
  summarizeAndCapToolOutput,
  unmaskText,
} from "../index";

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
    const res = await adapter.complete([
      { role: "user", content: "Hi" },
    ]);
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
      return new Response(JSON.stringify({ error: "NVIDIA service unavailable" }), {
        status: 503,
      });
    };

    const router = new AiProviderRouter({
      env: {
        AI_PROVIDER_ORDER: "nvidia,local",
        NVIDIA_API_KEY: "dummy-key",
      },
      fetchImpl: mockFetch,
    });

    const res = await router.complete([
      { role: "user", content: "Hello" },
    ]);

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

    const turn = await router.streamTurn(
      [{ role: "user", content: "Hi" }],
      [],
    );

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
});
