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
    prefetch: _prefetch,
    children,
    ...rest
  }: {
    href: string;
    prefetch?: boolean;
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
import { SectionSidebar } from "@/components/shell/section-sidebar";
import { SettingsSidebar } from "@/components/shell/settings-sidebar";
import { FrameHeader } from "@/components/shell/frame-header";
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
  isDemo: false,
} as never;

function renderWithShell(node: React.ReactElement): string {
  return renderToStaticMarkup(
    React.createElement(
      TooltipProvider,
      null,
      React.createElement(ShellProvider, {
        companyHandle: "apex",
        children: node,
      }),
    ),
  );
}

describe("QuickBooks-style Labeled Primary Rail, Top Utility Bar & Contextual Secondary Sidebar DOM Contracts", () => {
  beforeEach(() => {
    mockPathname = "/sales/invoices";
  });

  it("renders 76px Chalkhill Dock PrimarySidebar with + New, Home, Apps, Reports, recessed Pinned Dock, and Customize", () => {
    mockPathname = "/";
    const html = renderWithShell(
      React.createElement(PrimarySidebar, {
        initialTenant: DEMO_TENANT,
        initialBillingSummary: TRIAL_SUMMARY,
      }),
    );

    expect(html).toContain('data-rail="true"');
    expect(html).toContain("w-nav-rail");
    expect(html).toContain('data-create-menu-trigger="rail"');
    expect(html).toContain('data-rail-item="home"');
    expect(html).toContain('data-all-apps-trigger="rail"');
    expect(html).toContain('data-rail-item="reports"');
    expect(html).toContain('data-rail-pinned-dock="true"');
    expect(html).toContain('data-rail-pinned="true"');
    expect(html).toContain('data-rail-pinned-item="sales"');
    expect(html).toContain('data-rail-pinned-item="purchases"');
    expect(html).toContain('data-rail-pinned-item="accounting"');
    expect(html).toContain('data-rail-pinned-item="inventory"');
    expect(html).toContain('data-rail-customize="true"');
    // Bookmarks moved to top bar
    expect(html).not.toContain('data-bookmarks-trigger="rail"');

    // Outer rail buttons clear Button tertiary translucent-black fills and move focus ring onto [data-rail-icon-slot]
    expect(html).toContain("active:bg-transparent");
    expect(html).toContain("data-pressed:bg-transparent");
    expect(html).toContain("data-[popup-open]:bg-transparent");
    expect(html).toContain("group-focus-visible:outline-ring");

    // Home is active on "/"
    const currentPageMatches = html.match(/aria-current="page"/g) ?? [];
    expect(currentPageMatches).toHaveLength(1);
  });

  it("keeps SectionSidebar closed on Home and renders 216px medallion SectionSidebar on multi-page modules", () => {
    mockPathname = "/";
    const homeSecondaryHtml = renderWithShell(
      React.createElement(SectionSidebar),
    );
    expect(homeSecondaryHtml).toBe("");

    mockPathname = "/sales/invoices";
    const salesSecondaryHtml = renderWithShell(
      React.createElement(SectionSidebar),
    );
    expect(salesSecondaryHtml).toContain("w-nav-secondary");
    expect(salesSecondaryHtml).toContain('data-secondary-header="sales"');
    expect(salesSecondaryHtml).toContain('data-module="sales"');
    expect(salesSecondaryHtml).toContain("Sales &amp; Billing");
    expect(salesSecondaryHtml).toContain('data-secondary-collapse="true"');
    expect(salesSecondaryHtml).toContain("Invoices");
    expect(
      (salesSecondaryHtml.match(/aria-current="page"/g) ?? []).length,
    ).toBe(1);
  });

  it("renders FrameHeader top utility bar with butterfly mark, company switcher, FY chip, search pill, trial chip, bookmarks, settings link, and user menu", () => {
    const html = renderWithShell(
      React.createElement(FrameHeader, {
        initialTenant: DEMO_TENANT,
        initialBillingSummary: TRIAL_SUMMARY,
      }),
    );

    expect(html).toContain('data-rail-brand="true"');
    expect(html).toContain('data-testid="company-switcher-mock"');
    expect(html).toContain('data-testid="topbar-fy-chip"');
    expect(html).toContain('data-global-search-pill="true"');
    expect(html).toContain("Ctrl K");
    expect(html).toContain('data-bookmarks-trigger="topbar"');
    expect(html).toContain('data-topbar-settings="true"');
    expect(html).toContain('data-testid="topbar-billing-chip"');
    expect(html).toContain("Pro Trial");
    expect(html).toContain("14d");
    expect(html).toContain('data-testid="user-menu-mock"');
  });

  it("renders SettingsSidebar with back-label-stage slot roll, secondary-nav-stagger, and sliding indicators", () => {
    mockPathname = "/settings/appearance";
    const html = renderWithShell(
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
    expect(html).toContain('data-slot="input-group"');
    expect(html).toContain('data-slot="input-group-addon"');
    expect(html).toContain('data-slot="input"');
    expect(html).toContain('aria-label="Search settings"');
    expect(html).toContain("bg-card");
    expect(html).toContain("shadow-input-strong");
    expect(html).not.toContain("pl-8");
  });
});
