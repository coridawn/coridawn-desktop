import type { Metadata } from "next";
import { headers } from "next/headers";
import { getSafeBetterAuthSession } from "@coridawn/auth";
import { getOnboardingPlans } from "@coridawn/config/plans";
import { ACCOUNTS_URL } from "@coridawn/config/urls";
import {
  type AiTailorResult,
  type OnboardingMode,
  createBillingService,
  getActiveOnboardingDraft,
  isDocumentExtractionConfigured,
  listPendingInvitationsForEmail,
  upsertOnboardingDraft,
} from "@coridawn/services";
import { renderUnifiedAuthPage } from "../../components/unified-auth-page";
import { OnboardingShell } from "./onboarding-shell";
import type {
  BusinessConstitution,
  InitialCheckoutBanner,
  OnboardingWizardState,
} from "./types";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Set up your workspace — Coridawn",
};

function firstParam(val: string | string[] | undefined): string | undefined {
  return Array.isArray(val) ? val[0] : val;
}

export default async function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const rawMode = firstParam(params.mode);
  const mode: OnboardingMode =
    rawMode === "new-company" ? "new-company" : "initial";

  const { session } = await getSafeBetterAuthSession(
    await headers(),
    mode === "new-company" ? "/onboarding?mode=new-company" : "/onboarding",
  );

  if (!session?.user) {
    const returnUrl = new URL("/onboarding", ACCOUNTS_URL);
    if (mode === "new-company") {
      returnUrl.searchParams.set("mode", "new-company");
    }
    return renderUnifiedAuthPage({
      searchParams: Promise.resolve({ returnTo: returnUrl.toString() }),
      defaultMode: "unified",
      aliasPath: "/sign-in",
    });
  }

  let draft = await getActiveOnboardingDraft(session.user.id, mode);
  if (!draft) {
    draft = await upsertOnboardingDraft(session.user.id, {
      mode,
      currentStep: mode === "new-company" ? 2 : 1,
      roleIntent: mode === "new-company" ? "business_owner" : undefined,
      data: {
        email: session.user.email ?? "",
      },
    });
  }

  // Handle Cashfree return recovery right into Step 5
  let initialCheckoutBanner: InitialCheckoutBanner | null = null;
  const checkoutParam = firstParam(params.checkout);
  const subIdParam = firstParam(params.subscription_id);
  const statusParam = firstParam(params.status);

  if (checkoutParam === "return" || checkoutParam === "cancelled") {
    if (checkoutParam === "cancelled" || statusParam?.toLowerCase() === "cancelled") {
      draft = await upsertOnboardingDraft(session.user.id, {
        draftId: draft.id,
        mode,
        currentStep: 5,
        selectedPlan: "pro_trial",
        checkoutSubscriptionId: subIdParam ?? draft.checkoutSubscriptionId,
        checkoutStatus: "cancelled",
      });
      initialCheckoutBanner = {
        status: "cancelled",
        subscriptionId: subIdParam ?? draft.checkoutSubscriptionId ?? undefined,
        message:
          "Cashfree checkout was cancelled. No charges were made — retry Pro Trial or continue cleanly with Free.",
      };
    } else if (subIdParam) {
      try {
        const billing = createBillingService();
        const verification = await billing.verifyOnboardingCheckoutReturn({
          subscriptionId: subIdParam,
          statusParam,
        });
        const nextCheckoutStatus = verification.verified
          ? "verified"
          : verification.cancelled
            ? "cancelled"
            : "failed";

        draft = await upsertOnboardingDraft(session.user.id, {
          draftId: draft.id,
          mode,
          currentStep: 5,
          selectedPlan: "pro_trial",
          checkoutSubscriptionId: subIdParam,
          checkoutStatus: nextCheckoutStatus,
        });

        initialCheckoutBanner = {
          status:
            nextCheckoutStatus === "verified"
              ? "verified"
              : nextCheckoutStatus === "cancelled"
                ? "cancelled"
                : "error",
          subscriptionId: subIdParam,
        };
      } catch {
        draft = await upsertOnboardingDraft(session.user.id, {
          draftId: draft.id,
          mode,
          currentStep: 5,
          checkoutStatus: "failed",
        });
        initialCheckoutBanner = {
          status: "error",
          subscriptionId: subIdParam,
          message:
            "Could not verify Cashfree return status. Retry Pro Trial or continue cleanly with Free.",
        };
      }
    }
  }

  const rawData = (draft.data ?? {}) as Record<string, unknown>;
  const str = (key: string, fallback = ""): string =>
    typeof rawData[key] === "string" ? (rawData[key] as string) : fallback;
  const bool = (key: string, fallback: boolean): boolean =>
    typeof rawData[key] === "boolean" ? (rawData[key] as boolean) : fallback;
  const strArr = (key: string): string[] =>
    Array.isArray(rawData[key])
      ? (rawData[key] as unknown[]).filter(
          (v): v is string => typeof v === "string",
        )
      : [];

  const minStep = mode === "new-company" ? 2 : 1;
  const initialStep = Math.max(
    minStep,
    Math.min(5, draft.currentStep ?? minStep),
  );

  const initialState: OnboardingWizardState = {
    draftId: draft.id,
    mode,
    step: initialStep,
    roleIntent:
      draft.roleIntent ?? (mode === "new-company" ? "business_owner" : null),
    gstRegistered: bool("gstRegistered", true),
    gstin: str("gstin"),
    gstRegistrationType:
      rawData.gstRegistrationType === "composition" ||
      rawData.gstRegistrationType === "unregistered"
        ? rawData.gstRegistrationType
        : "regular",
    gstVerifiedStatus:
      typeof rawData.gstVerifiedStatus === "string"
        ? rawData.gstVerifiedStatus
        : null,
    legalName: str("legalName"),
    tradeName: str("tradeName"),
    handle: str("handle"),
    handleTouched: Boolean(str("handle")),
    stateCode: str("stateCode"),
    businessConstitution: (str("businessConstitution", "proprietorship") ||
      "proprietorship") as BusinessConstitution,
    address: str("address"),
    city: str("city"),
    pincode: str("pincode"),
    email: str("email", session.user.email ?? ""),
    phone: str("phone"),
    industryTags: strArr("industryTags"),
    industryDescription: str("industryDescription"),
    aiTailorResult: (draft.aiTailorResult as AiTailorResult | null) ?? null,
    migration:
      rawData.migration === "tally" ||
      rawData.migration === "busy" ||
      rawData.migration === "vyapaar" ||
      rawData.migration === "invoice"
        ? rawData.migration
        : "none",
    importJobId:
      typeof rawData.importJobId === "string" ? rawData.importJobId : null,
    importSummary:
      typeof rawData.importSummary === "string" ? rawData.importSummary : null,
    selectedPlan: draft.selectedPlan ?? null,
    billingInterval: draft.billingInterval === "yearly" ? "yearly" : "monthly",
    checkoutSubscriptionId: draft.checkoutSubscriptionId ?? null,
    checkoutStatus: draft.checkoutStatus ?? null,
  };

  const [plans, pendingInvitations] = await Promise.all([
    Promise.resolve(getOnboardingPlans()),
    session.user.email && mode === "initial"
      ? listPendingInvitationsForEmail(session.user.email).catch(() => [])
      : Promise.resolve([]),
  ]);

  return (
    <OnboardingShell
      userEmail={session.user.email ?? ""}
      userName={session.user.name ?? null}
      initialState={initialState}
      plans={plans}
      pendingInvitations={pendingInvitations}
      documentExtractionEnabled={isDocumentExtractionConfigured()}
      initialCheckoutBanner={initialCheckoutBanner}
    />
  );
}
