import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Button } from "@coridawn/ui/components/ui/button";
import { TooltipProvider } from "@coridawn/ui/components/ui/tooltip";

let mockPathname = "/sales/invoices";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
    prefetch: vi.fn(),
    back: vi.fn(),
  }),
  usePathname: () => mockPathname,
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
  }) => React.createElement("a", { href, ...rest }, children),
}));

vi.mock("@/lib/billing-flag", () => ({
  isBillingEnabled: () => true,
}));

vi.mock("@/components/shell/popovers/alerts-popover", () => ({
  AlertsPopover: () =>
    React.createElement(Button, {
      type: "button",
      size: "icon",
      variant: "tertiary",
      "aria-label": "Alerts",
    }),
}));

vi.mock("@/components/shell/popovers/company-switcher-popover", () => ({
  CompanySwitcherPopover: () =>
    React.createElement("div", { "data-testid": "company-switcher-mock" }),
}));

vi.mock("@/components/shell/popovers/user-menu-popover", () => ({
  UserMenuPopover: () =>
    React.createElement("div", { "data-testid": "user-menu-mock" }),
}));

vi.mock("@/components/shell/star-toggle", () => ({
  StarToggle: () => null,
}));

vi.mock("@/components/shell/popovers/sidebar-row-menu", () => ({
  SidebarRowMenu: () => null,
}));

import { PrimarySidebar } from "@/components/shell/primary-sidebar";
import { SettingsSidebar } from "@/components/shell/settings-sidebar";
import { ShellProvider } from "@/components/shell/shell-context";

const TRIAL_SUMMARY = {
  planDisplayName: "Pro",
  trialDaysLeft: 14,
  isTrial: true,
  isWriteBlocked: false,
  status: "trialing",
} as never;

const DEMO_TENANT = {
  companyId: "c-1",
  userId: "u-1",
  handle: "apex",
  companyName: "Apex Distributors",
  role: "owner",
  isDemo: true,
} as never;

function renderSidebar(node: React.ReactElement): string {
  return renderToStaticMarkup(
    React.createElement(
      TooltipProvider,
      null,
      React.createElement(
        ShellProvider,
        { companyHandle: "apex", children: node },
      ),
    ),
  );
}

describe("Fluid Sidebar & Living Trial Aurora Dock DOM Contracts", () => {
  beforeEach(() => {
    mockPathname = "/sales/invoices";
  });

  it("renders expanded PrimarySidebar with sliding indicators, single aria-current on active sub-item, inert closed accordions, and 4-blob Chalkhill trial dock", () => {
    const html = renderSidebar(
      React.createElement(PrimarySidebar, {
        initialTenant: DEMO_TENANT,
        initialBillingSummary: TRIAL_SUMMARY,
      }),
    );

    expect(html).toContain("shell-sidebar-width");
    expect(html).toContain('data-slot="shell-nav-active-indicator"');
    expect(html).not.toContain('data-slot="shell-nav-hover-indicator"');
    expect(html).toContain('data-fade-top="false"');
    expect(html).toContain('data-fade-bottom="false"');

    // Only one canonical aria-current="page" (on the open active nested child Invoices, not duplicated on Sales parent)
    const currentPageMatches = html.match(/aria-current="page"/g) ?? [];
    expect(currentPageMatches).toHaveLength(1);
    expect(html).toContain('id="nav-sub-sales" data-open="true"');
    expect(html).toContain('id="nav-sub-purchases" data-open="false"');
    expect(html).toMatch(/id="nav-sub-purchases"[^>]*inert=""/);

    // Living Chalkhill fluid aurora trial dock
    expect(html).toContain("shell-trial-dock");
    expect(html).toContain('data-slot="shell-trial-fluid"');
    expect((html.match(/shell-trial-blob-/g) ?? []).length).toBe(4);
    expect(html).toContain('data-testid="sidebar-trial-status"');
    expect(html).toContain("Pro Trial");
    expect(html).toContain("14d left");
    expect(html).toContain('data-testid="sidebar-billing-pill"');
    expect(html).toContain("Subscribe for ₹20");
    expect(html).toContain("shell-trial-cta");
  });

  it("renders collapsed rail PrimarySidebar with ambient fluid halo Subscribe icon button", () => {
    const html = renderSidebar(
      React.createElement(PrimarySidebar, {
        initialTenant: DEMO_TENANT,
        initialBillingSummary: TRIAL_SUMMARY,
        forceRail: true,
      }),
    );

    expect(html).toContain('data-rail="true"');
    expect(html).toContain("w-nav-rail");
    expect(html).toContain("shell-trial-rail-halo");
    expect(html).toContain('data-testid="sidebar-billing-pill"');
    expect(html).toContain('aria-label="Subscribe for ₹20"');
    expect(html).toContain('data-slot="shell-nav-active-indicator"');
  });

  it("hides trial aurora for active paid subscriptions", () => {
    const html = renderSidebar(
      React.createElement(PrimarySidebar, {
        initialTenant: DEMO_TENANT,
        initialBillingSummary: {
          planDisplayName: "Growth",
          trialDaysLeft: 0,
          isTrial: false,
          isWriteBlocked: false,
          status: "active",
        } as never,
      }),
    );

    expect(html).not.toContain('data-slot="shell-trial-fluid"');
    expect(html).toContain("Growth Plan");
  });

  it("renders SettingsSidebar with back-label-stage slot roll, secondary-nav-stagger, and sliding indicators", () => {
    mockPathname = "/settings/appearance";
    const html = renderSidebar(
      React.createElement(SettingsSidebar, {
        initialTenant: DEMO_TENANT,
        widthClassName: "w-nav-secondary",
        isOpen: true,
      }),
    );

    expect(html).toContain("back-label-stage");
    expect(html).toContain("back-label-context");
    expect(html).toContain("back-label-target");
    expect(html).toContain("secondary-nav-stagger");
    expect(html).toContain("--nav-item-index");
    expect(html).toContain('data-slot="shell-nav-active-indicator"');
    expect(html).not.toContain('data-slot="shell-nav-hover-indicator"');
    expect((html.match(/aria-current="page"/g) ?? []).length).toBe(1);
    expect(html).toContain("w-nav-secondary");
  });
});
