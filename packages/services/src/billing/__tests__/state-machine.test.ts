import { describe, expect, it } from "vitest";
import { resolveBillingViewState } from "../state-machine";

describe("resolveBillingViewState", () => {
  it("renders Sample Workspace honestly for demo companies without mandate actions", () => {
    const state = resolveBillingViewState({
      isDemo: true,
      hasCompany: true,
      status: "active",
      planName: "scale",
      planDisplayName: "Scale",
    });

    expect(state.kind).toBe("DEMO");
    expect(state.badgeLabel).toBe("Sample Workspace");
    expect(state.showMandateActions).toBe(false);
    expect(state.primaryCtaHref).toBe("/companies/new");
    expect(state.sidebarLabel).toBe("Sample Workspace");
    expect(state.sidebarCtaLabel).toBe("Create real company");
  });

  it("handles 0-company users cleanly as FREE without errors", () => {
    const state = resolveBillingViewState({ hasCompany: false });
    expect(state.kind).toBe("FREE");
    expect(state.badgeLabel).toBe("No company yet");
    expect(state.showMandateActions).toBe(false);
    expect(state.showTrialBadgesOnCards).toBe(true);
    expect(state.showPromoPricing).toBe(false);
  });

  it("distinguishes TRIALING without mandate from TRIALING with mandate", () => {
    const noMandate = resolveBillingViewState({
      hasCompany: true,
      status: "trialing",
      planName: "pro",
      trialDaysLeft: 13,
      hasMandate: false,
    });
    expect(noMandate.kind).toBe("TRIALING_NO_MANDATE");
    expect(noMandate.kind === "ACTIVE").toBe(false); // Trial never disables Select Pro as Current plan
    expect(noMandate.showMandateActions).toBe(false);
    expect(noMandate.showTrialBadgesOnCards).toBe(false);
    expect(noMandate.subcopy).toContain("never be charged automatically");
    expect(noMandate.headline).toContain("Pro Trial");
    expect(noMandate.headline).toContain("No card on file");
    expect(noMandate.sidebarCtaLabel).toBe("Choose plan");

    const staleActiveNoMandate = resolveBillingViewState({
      hasCompany: true,
      status: "active",
      planName: "pro",
      trialDaysLeft: 13,
      hasMandate: false,
    });
    expect(staleActiveNoMandate.kind).toBe("TRIALING_NO_MANDATE");

    const withMandate = resolveBillingViewState({
      hasCompany: true,
      status: "trialing",
      planName: "pro",
      trialDaysLeft: 10,
      hasMandate: true,
      currentPeriodEnd: "2027-01-10T00:00:00.000Z",
    });
    expect(withMandate.kind).toBe("TRIALING_WITH_MANDATE");
    expect(withMandate.showMandateActions).toBe(true);
    expect(withMandate.showPromoPricing).toBe(false);
    expect(withMandate.showTrialBadgesOnCards).toBe(false);
  });

  it("hides promo and trial badges for ACTIVE paid subscriptions and uses annual copy", () => {
    const state = resolveBillingViewState({
      hasCompany: true,
      status: "active",
      planName: "growth",
      planDisplayName: "Growth",
      hasMandate: true,
      interval: "yearly",
      currentPeriodEnd: "2027-12-28T00:00:00.000Z",
    });
    expect(state.kind).toBe("ACTIVE");
    expect(state.badgeLabel).toBe("Active");
    expect(state.subcopy).toContain("Renews annually");
    expect(state.subcopy).not.toContain("monthly");
    expect(state.showPromoPricing).toBe(false);
    expect(state.showTrialBadgesOnCards).toBe(false);
    expect(state.showMandateActions).toBe(true);
  });

  it("handles PAST_DUE, CANCELLED, and LOCKED accurately", () => {
    expect(
      resolveBillingViewState({
        hasCompany: true,
        status: "past_due",
        planName: "growth",
      }).kind,
    ).toBe("PAST_DUE");

    expect(
      resolveBillingViewState({
        hasCompany: true,
        status: "active",
        planName: "pro",
        cancelAtPeriodEnd: true,
      }).kind,
    ).toBe("CANCELLED");

    expect(
      resolveBillingViewState({
        hasCompany: true,
        status: "locked",
        planName: "starter",
      }).kind,
    ).toBe("LOCKED");
  });
});
