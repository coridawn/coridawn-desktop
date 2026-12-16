import { readdirSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  isValidCompanyHandle,
  RESERVED_COMPANY_HANDLES,
  slugifyCompanyHandle,
} from "@coridawn/config/handles";
import {
  FREE_PLAN_ENTRY,
  TRIAL_DAYS,
  getAnyPlanCatalogEntry,
  getOnboardingPlans,
  normalizeAllPlanId,
} from "@coridawn/config/plans";
import { getAllowedOrigins, validateReturnTo } from "@coridawn/config/urls";
import { calculateGstinChecksum, validateGstin } from "@coridawn/tax";

const VALID_CHECK = calculateGstinChecksum("27SYNTH0000A1Z");
const VALID_SYNTH_GSTIN = `27SYNTH0000A1Z${VALID_CHECK}`;
const BAD_CHECK = VALID_CHECK === "0" ? "1" : "0";
const INVALID_CHECKSUM_GSTIN = `27SYNTH0000A1Z${BAD_CHECK}`;

const mockGetSession = vi.hoisted(() => vi.fn());
const mockAssertEntitlement = vi.hoisted(() => vi.fn());
const mockSetActiveCompany = vi.hoisted(() => vi.fn());
const mockLookupGstin = vi.hoisted(() => vi.fn());
const mockCompleteOnboardingAtomic = vi.hoisted(() => vi.fn());
const mockUpsertOnboardingDraft = vi.hoisted(() => vi.fn());
const mockGetActiveOnboardingDraft = vi.hoisted(() => vi.fn());
const mockVerifyCheckoutReturn = vi.hoisted(() => vi.fn());
const mockCreateCheckoutSession = vi.hoisted(() => vi.fn());

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers()),
}));

vi.mock("@coridawn/auth", () => ({
  auth: {
    api: {
      getSession: mockGetSession,
    },
  },
  assertEntitlement: mockAssertEntitlement,
  setActiveCompany: mockSetActiveCompany,
}));

vi.mock("@coridawn/services/gst", () => ({
  lookupPublicGstinForOnboarding: mockLookupGstin,
}));

vi.mock("@coridawn/services", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@coridawn/services")>();
  return {
    ...actual,
    completeOnboardingAtomic: mockCompleteOnboardingAtomic,
    upsertOnboardingDraft: mockUpsertOnboardingDraft,
    getActiveOnboardingDraft: mockGetActiveOnboardingDraft,
    createBillingService: () => ({
      verifyOnboardingCheckoutReturn: mockVerifyCheckoutReturn,
      createOnboardingCheckoutSession: mockCreateCheckoutSession,
    }),
  };
});

import { GET as gstinLookupGET } from "../app/api/onboarding/gstin-lookup/route";
import { POST as completePOST } from "../app/api/onboarding/complete/route";
import {
  GET as draftGET,
  PATCH as draftPATCH,
} from "../app/api/onboarding/draft/route";
import {
  GET as checkoutGET,
  POST as checkoutPOST,
} from "../app/api/onboarding/checkout/route";
import {
  checkCompanyHandleAvailability,
  getStaticIndustryPreset,
} from "@coridawn/services";

describe("Onboarding v2 & Unified Auth Verification", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetSession.mockResolvedValue({
      user: { id: "user-123", email: "founder@aranyacrafts.in", name: "Aarav" },
      session: { token: "session-token-123" },
    });
    mockAssertEntitlement.mockResolvedValue(undefined);
    mockSetActiveCompany.mockResolvedValue(undefined);
  });

  describe("1. GSTIN checksum & degraded lookup responses", () => {
    it("validates Mod-36 checksum locally and rejects invalid check characters", () => {
      expect(validateGstin(VALID_SYNTH_GSTIN)).toMatchObject({
        valid: true,
        stateCode: "27",
      });

      const invalidChecksum = validateGstin(INVALID_CHECKSUM_GSTIN);
      expect(invalidChecksum.valid).toBe(false);
    });

    it("returns 422 INVALID_FORMAT or INVALID_CHECKSUM before calling upstream lookup", async () => {
      const badFormatRes = await gstinLookupGET(
        new Request("https://accounts.coridawn.com/api/onboarding/gstin-lookup?gstin=INVALID"),
      );
      expect(badFormatRes.status).toBe(422);
      const badFormatJson = await badFormatRes.json();
      expect(badFormatJson.degradedCode).toBe("INVALID_FORMAT");
      expect(mockLookupGstin).not.toHaveBeenCalled();

      const badChecksumRes = await gstinLookupGET(
        new Request(
          `https://accounts.coridawn.com/api/onboarding/gstin-lookup?gstin=${INVALID_CHECKSUM_GSTIN}`,
        ),
      );
      expect(badChecksumRes.status).toBe(422);
      const badChecksumJson = await badChecksumRes.json();
      expect(badChecksumJson.degradedCode).toBe("INVALID_CHECKSUM");
      expect(mockLookupGstin).not.toHaveBeenCalled();
    });

    it("maps NOT_FOUND, CANCELLED_GSTIN, RATE_LIMITED, and verified DTO cleanly", async () => {
      mockLookupGstin.mockResolvedValueOnce({
        valid: false,
        gstin: VALID_SYNTH_GSTIN,
        legalName: null,
        tradeName: null,
        displayLegalName: null,
        displayTradeName: null,
        status: "Not Found",
        isInactive: false,
        stateCode: "27",
        stateName: "Maharashtra",
        address: null,
        cached: false,
        provider: "gstzen",
      });
      const notFoundRes = await gstinLookupGET(
        new Request(
          `https://accounts.coridawn.com/api/onboarding/gstin-lookup?gstin=${VALID_SYNTH_GSTIN}`,
        ),
      );
      expect(notFoundRes.status).toBe(200);
      expect((await notFoundRes.json()).degradedCode).toBe("NOT_FOUND");

      mockLookupGstin.mockResolvedValueOnce({
        valid: true,
        gstin: VALID_SYNTH_GSTIN,
        legalName: "OLD TRADERS",
        tradeName: "OLD TRADERS",
        displayLegalName: "Old Traders",
        displayTradeName: "Old Traders",
        status: "Cancelled",
        isInactive: true,
        stateCode: "27",
        stateName: "Maharashtra",
        address: "Mumbai",
        cached: true,
        provider: "gstzen",
      });
      const cancelledRes = await gstinLookupGET(
        new Request(
          `https://accounts.coridawn.com/api/onboarding/gstin-lookup?gstin=${VALID_SYNTH_GSTIN}`,
        ),
      );
      const cancelledJson = await cancelledRes.json();
      expect(cancelledJson.degradedCode).toBe("CANCELLED_GSTIN");
      expect(cancelledJson.legalName).toBe("Old Traders");

      mockLookupGstin.mockRejectedValueOnce(new Error("HTTP 429 rate limit exceeded"));
      const rateLimitRes = await gstinLookupGET(
        new Request(
          `https://accounts.coridawn.com/api/onboarding/gstin-lookup?gstin=${VALID_SYNTH_GSTIN}`,
        ),
      );
      const rateLimitJson = await rateLimitRes.json();
      expect(rateLimitJson.valid).toBe(true);
      expect(rateLimitJson.degradedCode).toBe("RATE_LIMITED");
    });
  });

  describe("2. Handle sanitization, reserved slugs & availability suggestions", () => {
    it("sanitizes arbitrary business names and enforces reserved handle blocklist", async () => {
      expect(slugifyCompanyHandle("Aranya Crafts & Co. Pvt. Ltd.")).toBe(
        "aranya-crafts-and-co-pvt-ltd",
      );

      for (const word of [
        "api",
        "auth",
        "admin",
        "settings",
        "new",
        "billing",
        "support",
        "sign-up",
      ]) {
        expect(RESERVED_COMPANY_HANDLES.has(word)).toBe(true);
        expect(isValidCompanyHandle(word)).toBe(false);
        const res = await checkCompanyHandleAvailability(word, {
          checkExistsFn: async () => false,
        });
        expect(res.valid).toBe(false);
        expect(res.available).toBe(false);
        expect(res.suggestions.length).toBeGreaterThan(0);
      }
    });

    it("provides fallback suggestions when a valid handle is already taken", async () => {
      const takenSet = new Set(["sharma-traders", "sharma-traders-2"]);
      const res = await checkCompanyHandleAvailability("sharma-traders", {
        checkExistsFn: async (h) => takenSet.has(h),
      });
      expect(res.valid).toBe(true);
      expect(res.available).toBe(false);
      expect(res.suggestions).not.toContain("sharma-traders-2");
      expect(res.suggestions).toContain("sharma-traders-in");
    });
  });

  describe("3. Static AI presets & existing Plan integration", () => {
    it("tailors English and Hinglish descriptions deterministically without AI latency", () => {
      const pharmacy = getStaticIndustryPreset(["Medical & Pharmacy"]);
      expect(pharmacy.enableBatches).toBe(true);
      expect(pharmacy.unitsOfMeasure).toContain("BOX");

      const mobileHinglish = getStaticIndustryPreset(
        [],
        "mobile accessories aur phone repair ki dukan",
      );
      expect(mobileHinglish.enableSerialNumbers).toBe(true);
      expect(mobileHinglish.defaultGstRates).toContain(18);
    });

    it("exposes Free and Pro (14-day trial) natively from @coridawn/config/plans", () => {
      const { free, pro, trialDays } = getOnboardingPlans();
      expect(free.id).toBe("free");
      expect(free.monthlyPrice).toBe(0);
      expect(pro.id).toBe("pro");
      expect(trialDays).toBe(TRIAL_DAYS);
      expect(normalizeAllPlanId("free")).toBe("free");
      expect(getAnyPlanCatalogEntry("free")).toEqual(FREE_PLAN_ENTRY);
    });
  });

  describe("4. Idempotent provisioning & redirect contract", () => {
    const draftId = "11111111-1111-4111-8111-111111111111";

    it("rejects completion without Idempotency-Key and executes idempotently when provided", async () => {
      const body = {
        draftId,
        roleIntent: "business_owner",
        legalName: "Aranya Crafts Private Limited",
        tradeName: "Aranya Crafts",
        handle: "aranya-crafts",
        gstRegistered: false,
        gstRegistrationType: "unregistered",
        businessConstitution: "pvt_ltd",
        stateCode: "27",
        industryTags: ["retail"],
        migration: "tally",
        planChoice: "free",
        billingInterval: "monthly",
      };

      const missingKeyRes = await completePOST(
        new Request("https://accounts.coridawn.com/api/onboarding/complete", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
      );
      expect(missingKeyRes.status).toBe(400);

      mockCompleteOnboardingAtomic.mockResolvedValue({
        companyId: "22222222-2222-4222-8222-222222222222",
        handle: "aranya-crafts",
        legalName: "Aranya Crafts Private Limited",
        tradeName: "Aranya Crafts",
        stateCode: "27",
        planName: "free",
        subscriptionStatus: "active",
        migration: "tally",
        replayed: false,
      });

      const okRes = await completePOST(
        new Request("https://accounts.coridawn.com/api/onboarding/complete", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": `onb-v2-${draftId}`,
          },
          body: JSON.stringify(body),
        }),
      );

      expect(okRes.status).toBe(200);
      const okJson = await okRes.json();
      expect(okJson.ok).toBe(true);
      expect(okJson.handle).toBe("aranya-crafts");
      expect(okJson.redirectUrl).toMatch(
        /\/c\/aranya-crafts\?onboarding=complete&migration=tally$/,
      );
      expect(mockSetActiveCompany).toHaveBeenCalledWith(
        "session-token-123",
        "22222222-2222-4222-8222-222222222222",
      );
    });
  });

  describe("5. Draft resume & Cashfree cancel/return recovery", () => {
    const draftId = "33333333-3333-4333-8333-333333333333";

    it("saves and resumes onboarding draft state at exact step", async () => {
      const savedDraft = {
        id: draftId,
        userId: "user-123",
        mode: "initial" as const,
        currentStep: 3,
        roleIntent: "business_owner" as const,
        data: { legalName: "Mehta Textiles", stateCode: "24" },
        aiTailorResult: null,
        selectedPlan: null,
        billingInterval: "monthly" as const,
        checkoutSubscriptionId: null,
        checkoutStatus: null,
        completedCompanyId: null,
        completedAt: null,
        expiresAt: new Date(Date.now() + 86400_000).toISOString(),
        updatedAt: new Date().toISOString(),
      };

      mockUpsertOnboardingDraft.mockResolvedValueOnce(savedDraft);
      const patchRes = await draftPATCH(
        new Request("https://accounts.coridawn.com/api/onboarding/draft", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            draftId,
            mode: "initial",
            currentStep: 3,
            data: { legalName: "Mehta Textiles", stateCode: "24" },
          }),
        }),
      );
      expect(patchRes.status).toBe(200);
      expect((await patchRes.json()).draft.currentStep).toBe(3);

      mockGetActiveOnboardingDraft.mockResolvedValueOnce(savedDraft);
      const getRes = await draftGET(
        new Request("https://accounts.coridawn.com/api/onboarding/draft?mode=initial"),
      );
      expect(getRes.status).toBe(200);
      expect((await getRes.json()).draft.data.legalName).toBe("Mehta Textiles");
    });

    it("recovers cleanly back to Step 5 on Cashfree checkout cancellation", async () => {
      mockCreateCheckoutSession.mockResolvedValueOnce({
        subscriptionId: "cf_sub_001",
        authSessionId: "cf_auth_001",
        paymentUrl: "https://sandbox.cashfree.com/pay/cf_auth_001",
        providerMode: "cashfree_sandbox",
      });
      mockUpsertOnboardingDraft.mockResolvedValue({});

      const startRes = await checkoutPOST(
        new Request("https://accounts.coridawn.com/api/onboarding/checkout", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            draftId,
            mode: "initial",
            interval: "monthly",
          }),
        }),
      );
      expect(startRes.status).toBe(200);
      expect((await startRes.json()).subscriptionId).toBe("cf_sub_001");

      mockVerifyCheckoutReturn.mockResolvedValueOnce({
        verified: false,
        cancelled: true,
        remoteStatus: "CANCELLED",
      });

      const cancelRes = await checkoutGET(
        new Request(
          `https://accounts.coridawn.com/api/onboarding/checkout?subscription_id=cf_sub_001&status=CANCELLED&draft_id=${draftId}`,
        ),
      );
      expect(cancelRes.status).toBe(200);
      const cancelJson = await cancelRes.json();
      expect(cancelJson.cancelled).toBe(true);
      expect(mockUpsertOnboardingDraft).toHaveBeenLastCalledWith(
        "user-123",
        expect.objectContaining({
          draftId,
          currentStep: 5,
          checkoutStatus: "cancelled",
        }),
      );
    });
  });

  describe("6. Auth returnTo allowlist protection", () => {
    const allowed = getAllowedOrigins({
      APP_ORIGIN: "https://app.coridawn.com",
      ACCOUNTS_ORIGIN: "https://accounts.coridawn.com",
    } as unknown as NodeJS.ProcessEnv);

    it("allows trusted subdomains and rejects open redirects", () => {
      const fallback = "https://accounts.coridawn.com/onboarding";
      expect(
        validateReturnTo("https://app.coridawn.com/c/aranya-crafts", fallback, allowed),
      ).toEqual({
        valid: true,
        url: "https://app.coridawn.com/c/aranya-crafts",
      });
      expect(
        validateReturnTo("https://evil.example/steal", fallback, allowed).valid,
      ).toBe(false);
      expect(validateReturnTo("//evil.example", fallback, allowed).valid).toBe(
        false,
      );
    });
  });

  describe("7. Lane migration filename invariant", () => {
    it("matches <UTC yyyymmddhhmm>_<lane>_<name>.sql across packages/db/migrations", () => {
      const migrationsDir = resolve(
        import.meta.dirname,
        "../../../../packages/db/migrations",
      );
      const sqlFiles = readdirSync(migrationsDir).filter((f) =>
        f.endsWith(".sql"),
      );
      expect(sqlFiles.length).toBeGreaterThan(0);
      for (const file of sqlFiles) {
        expect(file).toMatch(/^\d{12}_[a-z0-9-]+_[a-z0-9-]+\.sql$/);
      }
      expect(sqlFiles).toContain("202612160100_auth_onboarding-v2.sql");
    });
  });
});
