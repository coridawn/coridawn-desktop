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

describe("Security Sanitizer (Indi)", () => {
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
    const dirty = "Voucher 550e8400-e29b-41d4-a716-446655440000 at /parties/123e4567-e89b-12d3-a456-426614174000";
    const cleaned = stripUuidsFromText(dirty);
    expect(containsRawUuid(cleaned)).toBe(false);
    expect(cleaned).toContain("/parties");

    expect(sanitizeErrorForClient(new Error("HTTP 429 rate limit with bearer nvapi-secret"))).not.toContain("nvapi-secret");
    expect(sanitizeErrorForClient(new Error("401 invalid API key"))).not.toContain("401");
  });
});

describe("Software Atlas & Route Context Fallback", () => {
  it("resolves exact routes, query-scoped routes, and dynamic detail routes", () => {
    expect(APP_ROUTE_ATLAS.length).toBeGreaterThanOrEqual(20);
    expect(resolveRouteAtlasEntry("/vouchers", "type=sales").title).toBe("Sales");
    expect(resolveRouteAtlasEntry("/vouchers", "type=purchases").title).toBe("Purchases");
    expect(resolveRouteAtlasEntry("/items/550e8400-e29b-41d4-a716-446655440000").module).toBe("items");
    expect(resolveRouteAtlasEntry("/unknown/nested/path").route).toBe("/");
  });

  it("finds verified internal routes by user intent without exposing external URLs", () => {
    const gstRoutes = findRoutesByIntent("open gst settings");
    expect(gstRoutes[0]?.route).toBe("/gst");

    const pnlRoutes = findRoutesByIntent("profit and loss");
    expect(pnlRoutes[0]?.route).toBe("/reports/profit-and-loss");

    const summary = buildAtlasSystemSummary();
    expect(summary).toContain("/vouchers/new");
    expect(summary).toContain("Ctrl + K");
  });

  it("produces route-tailored starter suggestions and sanitizes page context", () => {
    const voucherSuggestions = getStarterSuggestionsForRoute("/vouchers", "type=sales");
    expect(voucherSuggestions.length).toBeGreaterThanOrEqual(3);
    expect(voucherSuggestions.some((s) => /sales|overdue|gst/i.test(s))).toBe(true);

    const safeCtx = sanitizePageContextSnapshot({
      pathname: "/vouchers/550e8400-e29b-41d4-a716-446655440000",
      pageTitle: "Voucher Detail",
      activeEntity: { kind: "party", name: "Acme Traders" },
      visibleSummary: { total: "145000.00", secretUuid: "550e8400-e29b-41d4-a716-446655440000" },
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
        return new Response(JSON.stringify({ error: "model unavailable" }), { status: 404 });
      }
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: "Sales are ₹1,45,000.00 this FY." } }],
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

    const result = await adapter.complete([{ role: "user", content: "Sales?" }]);
    expect(attemptedModels).toEqual(["custom/first-model", "meta/llama-3.3-70b-instruct"]);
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
    expect(JSON.stringify(router.getHealthSummary())).not.toContain("secret-nvidia");
    expect(new Decimal("100000").plus("45000").toFixed(2)).toBe("145000.00");
  });
});
