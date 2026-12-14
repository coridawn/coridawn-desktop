import { describe, expect, it } from "vitest";
import { PLAN_BY_ID } from "@coridawn/config/plans";
import { evaluateVoiceCallEntitlement } from "../../billing/entitlements";
import type { CompanyEntitlements } from "../../billing/types";
import {
  VOICE_CALL_READ_ONLY_TOOL_NAMES,
  createScoutVoiceCallTools,
} from "../sdk-tools";

function buildEntitlements(
  planId: "starter" | "growth" | "pro" | "scale",
  overrides: Partial<CompanyEntitlements> = {},
): CompanyEntitlements {
  const cat = PLAN_BY_ID[planId];
  return {
    planName: planId,
    planDisplayName: cat.displayName,
    status: "active",
    isReadOnly: false,
    isWriteBlocked: false,
    isTrial: false,
    trialDaysLeft: 0,
    setupDaysLeft: 0,
    promoApplied: false,
    freeCaSeats: cat.limits.freeCaSeats,
    maxUsers: cat.limits.maxUsers,
    maxCompanies: cat.limits.maxCompanies,
    features: { ...cat.featuresMap },
    limits: {
      max_companies: cat.limits.maxCompanies,
      max_users: cat.limits.maxUsers,
      free_ca_seats: cat.limits.freeCaSeats,
    },
    ...overrides,
  };
}

describe("Scout Voice Call Base-Plan Entitlement & Dev Unlock", () => {
  it("allows Voice Call on the base Starter subscription plan in production", () => {
    const starterEnt = buildEntitlements("starter");
    const prodEnv = {
      NODE_ENV: "production",
      BILLING_ENABLED: "true",
    } as NodeJS.ProcessEnv;

    const result = evaluateVoiceCallEntitlement(starterEnt, prodEnv);
    expect(result.allowed).toBe(true);
    expect(result.reason).toBe("subscribed");
    expect(starterEnt.features.voice_call).toBe(true);
  });

  it("blocks Voice Call in production only when subscription is locked/expired", () => {
    const lockedEnt = buildEntitlements("starter", {
      status: "expired",
      isReadOnly: true,
      isWriteBlocked: true,
    });
    const prodEnv = {
      NODE_ENV: "production",
      BILLING_ENABLED: "true",
    } as NodeJS.ProcessEnv;

    const result = evaluateVoiceCallEntitlement(lockedEnt, prodEnv);
    expect(result.allowed).toBe(false);
    expect(result.reason).toBe("subscription_required");
    expect(result.message).toContain("Starter");
  });

  it("unlocks Voice Call automatically in development and via dev flag override", () => {
    const lockedEnt = buildEntitlements("starter", {
      status: "expired",
      isReadOnly: true,
      isWriteBlocked: true,
    });

    const devRes = evaluateVoiceCallEntitlement(lockedEnt, {
      NODE_ENV: "development",
    } as NodeJS.ProcessEnv);
    expect(devRes.allowed).toBe(true);
    expect(devRes.reason).toBe("dev_override");

    const flagRes = evaluateVoiceCallEntitlement(lockedEnt, {
      NODE_ENV: "production",
      CORIDAWN_ENABLE_VOICE_CALL_DEV: "true",
    } as NodeJS.ProcessEnv);
    expect(flagRes.allowed).toBe(true);
    expect(flagRes.reason).toBe("dev_override");
  });
});

describe("Scout Voice Call Strictly Read-Only Tool Allowlist", () => {
  const scope = {
    companyId: "00000000-0000-4000-8000-000000000001",
    userId: "user-1",
    period: {
      key: "this_fy" as const,
      from: "2026-04-01" as const,
      to: "2027-03-31" as const,
    },
  };

  it("registers only read-only and navigation tools and zero write/staging tools", () => {
    const voiceTools = createScoutVoiceCallTools(scope);
    const names = Object.keys(voiceTools);

    expect(names.length).toBeGreaterThan(10);
    for (const name of names) {
      expect(
        (VOICE_CALL_READ_ONLY_TOOL_NAMES as readonly string[]).includes(name),
      ).toBe(true);
    }

    const forbiddenWriteTools = [
      "create_item_draft",
      "create_invoice_draft",
      "record_receipt_draft",
      "stage_draft_item",
      "stage_draft_stock_group",
      "stage_draft_party",
      "stage_draft_invoice",
      "stage_ledger_allocation",
      "update_staged_change",
      "verify_committed_changes",
      "manage_todo_plan",
      "create_plan",
      "delegate_subagent",
    ];
    for (const forbidden of forbiddenWriteTools) {
      expect(forbidden in voiceTools).toBe(false);
    }
  });
});
