import { describe, expect, it } from "vitest";
import Decimal from "decimal.js";
import {
  APP_ROUTE_ATLAS,
  AiProviderRouter,
  OpenAiCompatibleAdapter,
  buildAtlasSystemSummary,
  containsRawUuid,
  findRoutesByIntent,
  getStarterSuggestionsForRoute,
  resolveRouteAtlasEntry,
  sanitizeErrorForClient,
  sanitizeForAssistant,
  sanitizePageContextSnapshot,
  stripUuidsFromText,
} from "../index";

describe("Security Sanitizer (Scout)", () => {
  it("strips all internal UUID keys and UUID substrings from structured payloads", () => {
    const rawPayload = {
      id: "550e8400-e29b-41d4-a716-446655440000",
      companyId: "123e4567-e89b-12d3-a456-426614174000",
      userId: "999e4567-e89b-12d3-a456-426614174999",
      tenantId: "aaaa4567-e89b-12d3-a456-426614174111",
      ledgerId: "bbbb4567-e89b-12d3-a456-426614174222",
      voucherId: "cccc4567-e89b-12d3-a456-426614174333",
      partyName: "Sharma Traders",
      totalAmount: "145000.00",
      href: "/vouchers/cccc4567-e89b-12d3-a456-426614174333",
      nested: [
        {
          voucher_id: "dddd4567-e89b-12d3-a456-426614174444",
          voucherNumber: "INV-001",
          note: "SELECT * FROM vouchers via withTenantTx NVIDIA_API_KEY",
        },
      ],
    };

    const sanitized = sanitizeForAssistant(rawPayload);
    const json = JSON.stringify(sanitized);

    expect(sanitized.partyName).toBe("Sharma Traders");
    expect(sanitized.totalAmount).toBe("145000.00");
    expect("id" in sanitized).toBe(false);
    expect("companyId" in sanitized).toBe(false);
    expect("userId" in sanitized).toBe(false);
    expect("tenantId" in sanitized).toBe(false);
    expect("ledgerId" in sanitized).toBe(false);
    expect("voucherId" in sanitized).toBe(false);
    expect(sanitized.href).toBe("/vouchers");
    expect(containsRawUuid(json)).toBe(false);
    expect(json).not.toContain("withTenantTx");
    expect(json).not.toContain("NVIDIA_API_KEY");
  });

  it("strips raw UUIDs from plain text and sanitizes provider errors", () => {
    const dirty =
      "Voucher 550e8400-e29b-41d4-a716-446655440000 at /parties/123e4567-e89b-12d3-a456-426614174000";
    const cleaned = stripUuidsFromText(dirty);
    expect(containsRawUuid(cleaned)).toBe(false);
    expect(cleaned).toContain("/parties");

    expect(
      sanitizeErrorForClient(
        new Error("HTTP 429 rate limit with bearer nvapi-secret"),
      ),
    ).not.toContain("nvapi-secret");
    expect(
      sanitizeErrorForClient(new Error("401 invalid API key")),
    ).not.toContain("401");
  });
});

describe("Software Atlas & Route Context Fallback", () => {
  it("resolves exact routes, query-scoped routes, and dynamic detail routes", () => {
    expect(APP_ROUTE_ATLAS.length).toBeGreaterThanOrEqual(20);
    expect(resolveRouteAtlasEntry("/vouchers", "type=sales").title).toBe(
      "Sales",
    );
    expect(resolveRouteAtlasEntry("/vouchers", "type=purchases").title).toBe(
      "Purchases",
    );
    expect(
      resolveRouteAtlasEntry("/items/550e8400-e29b-41d4-a716-446655440000")
        .module,
    ).toBe("items");
    expect(resolveRouteAtlasEntry("/unknown/nested/path").route).toBe("/");
  });

  it("finds verified internal routes by user intent without exposing external URLs", () => {
    const gstRoutes = findRoutesByIntent("open gst settings");
    expect(gstRoutes[0]?.route).toBe("/gst");

    const pnlRoutes = findRoutesByIntent("profit and loss");
    expect(pnlRoutes[0]?.route).toBe("/reports/profit-loss");

    const summary = buildAtlasSystemSummary();
    expect(summary).toContain("/vouchers/new");
    expect(summary).toContain("Ctrl + K");
  });

  it("produces route-tailored starter suggestions and sanitizes page context", () => {
    const voucherSuggestions = getStarterSuggestionsForRoute(
      "/vouchers",
      "type=sales",
    );
    expect(voucherSuggestions.length).toBeGreaterThanOrEqual(3);
    expect(voucherSuggestions.some((s) => /sales|overdue|gst/i.test(s))).toBe(
      true,
    );

    const safeCtx = sanitizePageContextSnapshot({
      pathname: "/vouchers/550e8400-e29b-41d4-a716-446655440000",
      pageTitle: "Voucher Detail",
      activeEntity: { kind: "party", name: "Acme Traders" },
      visibleSummary: {
        total: "145000.00",
        secretUuid: "550e8400-e29b-41d4-a716-446655440000",
      },
    });
    expect(safeCtx?.pathname).toBe("/vouchers");
    expect(safeCtx?.activeEntity?.name).toBe("Acme Traders");
    expect(containsRawUuid(JSON.stringify(safeCtx))).toBe(false);
  });
});

describe("Cloud LLM Router & Decimal Precision", () => {
  it("tries NVIDIA_CHAT_MODEL then candidate chain and falls back cleanly on 404/429", async () => {
    const attemptedModels: string[] = [];
    const mockFetch: typeof fetch = async (_url, init) => {
      const body = JSON.parse(String(init?.body ?? "{}")) as { model?: string };
      attemptedModels.push(body.model ?? "");
      if (attemptedModels.length < 2) {
        return new Response(JSON.stringify({ error: "model unavailable" }), {
          status: 404,
        });
      }
      return new Response(
        JSON.stringify({
          choices: [
            { message: { content: "Sales are ₹1,45,000.00 this FY." } },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    };

    const adapter = new OpenAiCompatibleAdapter({
      id: "nvidia",
      displayName: "NVIDIA NIM",
      tier: "free",
      apiKey: "test-key",
      baseUrl: "https://integrate.api.nvidia.com/v1",
      defaultModel: "custom/first-model",
      candidateModels: [
        "custom/first-model",
        "meta/llama-3.3-70b-instruct",
        "nvidia/llama-3.3-nemotron-super-49b-v1",
      ],
      fetchImpl: mockFetch,
    });

    const result = await adapter.complete([
      { role: "user", content: "Sales?" },
    ]);
    expect(attemptedModels).toEqual([
      "custom/first-model",
      "meta/llama-3.3-70b-instruct",
    ]);
    expect(result.model).toBe("meta/llama-3.3-70b-instruct");
    expect(result.text).toContain("1,45,000.00");
  });

  it("prioritizes NVIDIA NIM first in router health and never exposes keys", () => {
    const router = new AiProviderRouter({
      env: {
        NVIDIA_API_KEY: "secret-nvidia",
        NVIDIA_CHAT_MODEL: "nvidia/llama-3.3-nemotron-super-49b-v1",
        GROQ_API_KEY: "secret-groq",
      },
    });
    const order = router.getAdaptersInOrder().map((a) => a.id);
    expect(order[0]).toBe("nvidia");
    expect(order).toContain("groq");
    expect(order[order.length - 1]).toBe("local");

    const banner = router.getActiveModelMeta();
    expect(banner.isCloud).toBe(true);
    expect(JSON.stringify(router.getHealthSummary())).not.toContain(
      "secret-nvidia",
    );
    expect(new Decimal("100000").plus("45000").toFixed(2)).toBe("145000.00");
  });

  it("prioritizes Vertex AI -> AI Studio -> NVIDIA -> OpenRouter -> Local 4-tier failover and supports AI_PROVIDER_KILL_SWITCH", () => {
    const router = new AiProviderRouter({
      env: {
        GOOGLE_VERTEX_PROJECT: "indisoftpro-erp",
        GOOGLE_VERTEX_LOCATION: "us-central1",
        GOOGLE_CLIENT_EMAIL: "sa@indisoftpro-erp.iam.gserviceaccount.com",
        GOOGLE_PRIVATE_KEY:
          "-----BEGIN PRIVATE KEY-----\\nMOCK\\n-----END PRIVATE KEY-----",
        GEMINI_API_KEY: "secret-gemini",
        GEMINI_MODEL: "gemini-2.5-pro", // Must still be downgraded to Flash on Tier 2
        NVIDIA_API_KEY: "secret-nvidia",
        OPENROUTER_API_KEY: "secret-openrouter",
      },
    });
    const order = router.getAdaptersInOrder().map((a) => a.id);
    expect(order).toEqual([
      "vertex",
      "gemini",
      "nvidia",
      "openrouter",
      "local",
    ]);
    const geminiHealth = router
      .getHealthSummary()
      .find((h) => h.id === "gemini");
    expect(geminiHealth?.selectedModels.strong).not.toContain("pro");
    expect(router.getActiveModelMeta().speedLabel).toBe("Scout Cloud");

    const killedRouter = new AiProviderRouter({
      env: {
        GOOGLE_VERTEX_PROJECT: "indisoftpro-erp",
        GOOGLE_CLIENT_EMAIL: "sa@indisoftpro-erp.iam.gserviceaccount.com",
        GOOGLE_PRIVATE_KEY:
          "-----BEGIN PRIVATE KEY-----\\nMOCK\\n-----END PRIVATE KEY-----",
        AI_PROVIDER_KILL_SWITCH: "true",
      },
    });
    expect(killedRouter.getAdaptersInOrder().map((a) => a.id)).toEqual([
      "local",
    ]);
  });
});

describe("Scout Streaming Markdown, Delta Preserving & How-To Fast-Path (D-12..D-15)", () => {
  it("preserves leading spaces and newlines in streamed delta chunks while still stripping UUIDs", async () => {
    const mod = await import("../index");
    expect(mod.stripUuidsFromDelta(" your sales summary")).toBe(
      " your sales summary",
    );
    expect(mod.stripUuidsFromDelta("\n### Key Figures\n")).toBe(
      "\n### Key Figures\n",
    );
    expect(
      mod.stripUuidsFromDelta(" id 550e8400-e29b-41d4-a716-446655440000."),
    ).not.toContain("550e8400");
    expect(mod.stripUuidsFromText("Line 1\n\n### Heading")).toBe(
      "Line 1\n\n### Heading",
    );
  });

  it("normalizes glued headings and single-line Markdown tables without touching ₹ figures", async () => {
    const mod = await import("../index");
    const messy =
      "Sales FY 2026-27: --- ###Key Figures Total: ₹1,677.20 | Invoice # | Date | Amount | |---|---|---| | INV/001 | 16/11/2026 | ₹925.00 |";
    const clean = mod.normalizeStreamingMarkdown(messy);
    expect(clean).toContain("\n### Key Figures");
    expect(clean).toContain("₹1,677.20");
    expect(clean).toContain(
      "| Invoice # | Date | Amount |\n|---|---|---|\n| INV/001 | 16/11/2026 | ₹925.00 |",
    );
  });

  it("strips duplicate Markdown pipe tables when structured blocks exist (D-15)", async () => {
    const mod = await import("../index");
    const withDupTable = [
      "Sales are **₹1,677.20** (incl. GST) across 5 posted invoices.",
      "",
      "| Invoice # | Date | Amount |",
      "|---|---|---|",
      "| INV/001 | 16/11/2026 | ₹925.00 |",
      "",
      "- 1 draft invoice excluded from total.",
    ].join("\n");
    const stripped = mod.stripDuplicateMarkdownTables(withDupTable);
    expect(stripped).toContain("₹1,677.20");
    expect(stripped).toContain("1 draft invoice excluded");
    expect(stripped).not.toContain("| INV/001 |");
  });

  it("fast-paths pure How-To UI questions with tools=[] and attaches a navigation CTA without raw route URLs in prose (D-14)", async () => {
    const mod = await import("../index");
    expect(
      mod.isUiGuidanceIntent(
        "Give me proper steps to create a new sales voucher entry",
      ),
    ).toBe(true);
    expect(mod.isUiGuidanceIntent("Show my sales for this FY")).toBe(false);
    expect(mod.formatToolLabel("get_sales")).toBe("Checked Sales Register");

    let receivedToolCount = -1;
    let dbCalled = false;
    const mockAdapter = {
      id: "gemini" as const,
      displayName: "Google Gemini",
      tier: "free" as const,
      getCapabilities: () => ({
        toolCalling: true,
        structuredOutput: true,
        vision: true,
        contextWindow: 1_000_000,
        rateLimitRpm: 15,
      }),
      async *streamChat(_msgs: unknown, tools: unknown[]) {
        receivedToolCount = tools.length;
        yield {
          type: "text-delta" as const,
          delta:
            "1. Open **Vouchers** -> **Sales**.\n2. Click **+ New** and select customer and items.\n3. Review tax split and click **Post**.",
        };
        yield { type: "finish" as const, reason: "stop" as const };
      },
      async complete() {
        throw new Error("should stream");
      },
    };

    const res = await mod.runAgentLoop(
      "Give me proper steps to create a new sales voucher entry",
      [],
      {
        company: { companyId: "c1", name: "Demo Business" },
        adapters: [mockAdapter],
        executeTool: async () => {
          dbCalled = true;
          return {};
        },
      },
    );

    expect(receivedToolCount).toBe(0);
    expect(dbCalled).toBe(false);
    expect(res.runs).toHaveLength(0);
    expect(res.envelope.skeleton).not.toContain("/vouchers?type=sales");
    expect(res.envelope.blocks.some((b) => b.kind === "action")).toBe(true);
  });

  it("preserves sanitized activeFields and alerts and injects live item details into Scout prompt", async () => {
    const { buildScoutCompactSystemPrompt } = await import("../sdk/prompt");

    const sanitized = sanitizePageContextSnapshot({
      pathname: "/items/550e8400-e29b-41d4-a716-446655440000",
      pageTitle: "Item details",
      activeEntity: { kind: "item", name: "A4 Copier Paper 75 GSM" },
      visibleSummary: {
        sellingPrice: "₹2,653.5",
        hsnSac: "Empty",
        apiPasswordSecret: "should-never-appear",
      },
      activeFields: [
        { label: "Item title", value: "A4 Copier Paper 75 GSM" },
        { label: "Base unit", value: "Numbers (Nos)" },
        { label: "Selling price (₹)", value: "₹2,653.5" },
        { label: "Admin Password", value: "super-secret-123" },
        {
          label: "Ref Id",
          value: "Record 550e8400-e29b-41d4-a716-446655440000",
        },
      ],
      alerts: ["Review needed: GST rate or HSN code is not yet specified."],
    });

    expect(sanitized?.activeFields?.map((f) => f.label)).not.toContain(
      "Admin Password",
    );
    expect(
      sanitized?.visibleSummary &&
        "apiPasswordSecret" in sanitized.visibleSummary,
    ).toBe(false);
    expect(containsRawUuid(JSON.stringify(sanitized))).toBe(false);

    const prompt = buildScoutCompactSystemPrompt({
      companyName: "Demo Traders",
      pageContext: sanitized,
      includePageContext: true,
    });

    expect(prompt).toContain("A4 Copier Paper 75 GSM");
    expect(prompt).toContain("Numbers (Nos)");
    expect(prompt).toContain("₹2,653.5");
    expect(prompt).toContain(
      "Review needed: GST rate or HSN code is not yet specified.",
    );
    expect(prompt).toContain("suggest_hsn_sac");
    expect(prompt).not.toContain("super-secret-123");
  });
});
