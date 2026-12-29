import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@coridawn/ui/components/ui/tooltip";

let mockPathname = "/accounting/fixed-assets";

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
  isBillingEnabled: () => false,
}));

vi.mock("@/components/shell/popovers/alerts-popover", () => ({
  AlertsPopover: () => null,
}));

vi.mock("@/components/shell/popovers/company-switcher-popover", () => ({
  CompanySwitcherPopover: () => null,
}));

vi.mock("@/components/shell/popovers/user-menu-popover", () => ({
  UserMenuPopover: () => null,
}));

vi.mock("@/components/shell/star-toggle", () => ({
  StarToggle: () => null,
}));

vi.mock("@/components/shell/popovers/sidebar-row-menu", () => ({
  SidebarRowMenu: () => null,
}));

import { PrimarySidebar } from "@/components/shell/primary-sidebar";
import { ShellProvider } from "@/components/shell/shell-context";
import { getSecondaryNav } from "@/config/nav-manifest";

const DEMO_TENANT = {
  companyId: "c-1",
  userId: "u-1",
  handle: "apex",
  companyName: "Apex Distributors",
  role: "owner",
  isDemo: false,
} as never;

describe("Collapsed Primary-Rail Flyout & Icon Contracts", () => {
  beforeEach(() => {
    mockPathname = "/accounting/fixed-assets";
  });

  it("suppresses redundant flyout on the already-open active secondary module while keeping flyouts on sibling modules", () => {
    const html = renderToStaticMarkup(
      React.createElement(
        TooltipProvider,
        null,
        React.createElement(
          ShellProvider,
          {
            companyHandle: "apex",
            cpcEnabled: true,
            children: React.createElement(PrimarySidebar, {
              initialTenant: DEMO_TENANT,
              forceRail: true,
            }),
          },
        ),
      ),
    );

    // Active secondary module (Accounting) uses a simple tooltip link, NOT a popover trigger
    expect(html).toMatch(/data-nav-parent="accounting"[^>]*data-slot="tooltip-trigger"/);
    expect(html).not.toMatch(/data-nav-parent="accounting"[^>]*data-slot="popover-trigger"/);

    // Inactive sibling modules expose accessible flyout popover triggers
    for (const sibling of ["sales", "purchases", "inventory", "reports"]) {
      expect(html).toMatch(
        new RegExp(`data-nav-parent="${sibling}"[^>]*data-slot="popover-trigger"`),
      );
    }
  });

  it("preserves grouped manifest sections and avoids adjacent duplicate icons in Reports & Accounting", () => {
    const reports = getSecondaryNav("reports", { hideAdvanced: false, cpcEnabled: true });
    expect(reports).not.toBeNull();
    expect(reports!.groups.map((g) => g.heading)).toContain("Final Accounts");
    expect(reports!.groups.map((g) => g.heading)).toContain("Registers & Books");
    expect(reports!.groups.map((g) => g.heading)).toContain("Outstandings");
    expect(reports!.groups.map((g) => g.heading)).toContain("GST & Statutory");

    const outstandings = reports!.groups.find((g) => g.heading === "Outstandings")!;
    const outIcons = outstandings.items.map((i) => i.icon);
    expect(new Set(outIcons).size).toBe(outIcons.length);

    const gst = reports!.groups.find((g) => g.heading === "GST & Statutory")!;
    const gstIcons = gst.items.map((i) => i.icon);
    expect(new Set(gstIcons).size).toBe(gstIcons.length);

    const accounting = getSecondaryNav("accounting", { hideAdvanced: false, cpcEnabled: true });
    const dataGroup = accounting!.groups.find((g) => g.heading === "Data")!;
    const dataIcons = dataGroup.items.map((i) => i.icon);
    expect(new Set(dataIcons).size).toBe(dataIcons.length);
  });
});
