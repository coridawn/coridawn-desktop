import { describe, expect, it } from "vitest";
import {
  estimateCreditCost,
  evaluateCreditGuard,
  routeAiTask,
} from "../cost-router";

describe("P7-03 4-Tier AI Cost Router & Atomic Credit Guard", () => {
  it("routes barcode/QR, exact lookup, and playbook evaluation to Tier 0 (₹0, 0 credits)", () => {
    const route = routeAiTask({ taskKind: "barcode_qr_parse", env: {} });
    expect(route.tier).toBe(0);
    expect(route.modelId).toBe("local-deterministic");
    expect(route.estimatedCredits).toBe("0.0000");
    expect(route.estimatedCostInr).toBe("0.0000");
    expect(route.requiresExternalCall).toBe(false);
  });

  it("routes lightweight tasks to Tier 1 gemini-3.5-flash-lite with MINIMAL thinking", () => {
    const route = routeAiTask({
      taskKind: "classify_intent",
      estimatedInputTokens: 500,
      estimatedOutputTokens: 100,
      env: {},
    });
    expect(route.tier).toBe(1);
    expect(route.modelId).toBe("gemini-3.5-flash-lite");
    expect(route.thinkingLevel).toBe("MINIMAL");
    expect(route.requiresExternalCall).toBe(true);
  });

  it("routes paper-to-books and accounting reasoning to Tier 2 gemini-4-hydrogen", () => {
    const route = routeAiTask({
      taskKind: "paper_to_books",
      estimatedInputTokens: 2000,
      estimatedOutputTokens: 600,
      tableConfidence: "0.92",
      env: {},
    });
    expect(route.tier).toBe(2);
    expect(route.modelId).toBe("gemini-4-hydrogen");
    expect(route.thinkingLevel).toBe("MEDIUM");
  });

  it("escalates to Tier 3 Document AI OCR on low-confidence tables", () => {
    const route = routeAiTask({
      taskKind: "paper_to_books",
      hasComplexTable: true,
      tableConfidence: "0.55",
      pageCount: 2,
      env: {},
    });
    expect(route.tier).toBe(3);
    expect(route.modelId).toBe("document-ai-ocr");
    expect(route.estimatedCredits).toBe("6.0000"); // 4 base + 2*(2-1)
  });

  it("respects AI_PROVIDER_KILL_SWITCH by downgrading light tasks and blocking heavy tasks", () => {
    const light = routeAiTask({
      taskKind: "classify_intent",
      env: { AI_PROVIDER_KILL_SWITCH: "true" },
    });
    expect(light.tier).toBe(0);
    expect(light.killSwitchActive).toBe(true);
    expect(light.downgradedByKillSwitch).toBe(true);
    expect(light.blockedByKillSwitch).toBe(false);

    const heavy = routeAiTask({
      taskKind: "paper_to_books",
      env: { AI_PROVIDER_KILL_SWITCH: "1" },
    });
    expect(heavy.tier).toBe(0);
    expect(heavy.killSwitchActive).toBe(true);
    expect(heavy.blockedByKillSwitch).toBe(true);

    const guard = evaluateCreditGuard({
      companyId: "comp-1",
      idempotencyKey: "req-kill-1",
      availableCredits: "100.0000",
      route: heavy,
    });
    expect(guard.allowed).toBe(false);
    expect(guard.denyReason).toBe("kill_switch_active");
    expect(guard.ledgerProposal).toBeNull();
  });

  it("enforces atomic credit guard and produces exact ledger debit proposal", () => {
    const route = routeAiTask({
      taskKind: "paper_to_books",
      estimatedInputTokens: 1000,
      estimatedOutputTokens: 1000,
      env: {},
    });

    const denied = evaluateCreditGuard({
      companyId: "comp-1",
      idempotencyKey: "req-low-1",
      availableCredits: "1.0000",
      route,
    });
    expect(denied.allowed).toBe(false);
    expect(denied.denyReason).toBe("insufficient_credits");
    expect(denied.ledgerProposal).toBeNull();

    const allowed = evaluateCreditGuard({
      companyId: "comp-1",
      idempotencyKey: "req-ok-1",
      availableCredits: "10.0000",
      route,
    });
    expect(allowed.allowed).toBe(true);
    expect(allowed.denyReason).toBeNull();
    expect(allowed.ledgerProposal?.entryType).toBe("debit_reservation");
    expect(allowed.ledgerProposal?.tier).toBe(2);
    expect(allowed.creditsRemainingAfter).toBe("7.5000"); // 10 - (1.5 base + 1.0 token)
  });

  it("applies 95% implicit prefix cache discount in cost estimation", () => {
    const uncached = estimateCreditCost({
      tier: 2,
      estimatedInputTokens: 10_000,
      estimatedOutputTokens: 0,
      cachedInputTokens: 0,
    });
    const cached = estimateCreditCost({
      tier: 2,
      estimatedInputTokens: 10_000,
      estimatedOutputTokens: 0,
      cachedInputTokens: 10_000,
    });
    expect(Number(cached.estimatedCostInr)).toBeLessThan(
      Number(uncached.estimatedCostInr),
    );
  });
});
