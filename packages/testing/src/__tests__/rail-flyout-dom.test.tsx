import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ModuleBadgeIcon } from "@coridawn/ui";
import { TooltipProvider } from "@coridawn/ui/components/ui/tooltip";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
    prefetch: vi.fn(),
    back: vi.fn(),
  }),
  usePathname: () => "/reports/balance-sheet",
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

import {
  ALL_MODULE_IDS,
  APP_MODULES,
  DEFAULT_BOOKMARKS,
  DEFAULT_PINNED_BY_MODE,
  HOME_PILL_ORDER_BY_MODE,
  QUICK_CREATE_COLUMNS,
  resolveActiveAppModule,
} from "@/config/app-modules";
import { ShellProvider } from "@/components/shell/shell-context";
import { SectionSidebar } from "@/components/shell/section-sidebar";

describe("12-Module Architecture, Medallion Icons & Routing Contracts", () => {
  it("defines all 12 core ERP modules with valid route ownership", () => {
    expect(APP_MODULES).toHaveLength(12);
    expect(ALL_MODULE_IDS).toHaveLength(12);

    expect(resolveActiveAppModule("/")).toBeNull();
    expect(resolveActiveAppModule("/dashboard")).toBeNull();
    expect(resolveActiveAppModule("/settings/company")).toBeNull();

    expect(resolveActiveAppModule("/vouchers")).toBe("accounting");
    expect(resolveActiveAppModule("/sales/invoices")).toBe("sales");
    expect(resolveActiveAppModule("/purchases/bills")).toBe("purchases");
    expect(resolveActiveAppModule("/parties")).toBe("parties");
    expect(resolveActiveAppModule("/reports/receivables")).toBe("parties");
    expect(resolveActiveAppModule("/items")).toBe("inventory");
    expect(resolveActiveAppModule("/banking/reconcile")).toBe("banking");
    expect(resolveActiveAppModule("/gst/compliance")).toBe("gst");
    expect(resolveActiveAppModule("/reports/balance-sheet")).toBe("reports");
    expect(resolveActiveAppModule("/accounting/cost-centres")).toBe(
      "controlling",
    );
    expect(resolveActiveAppModule("/automation")).toBe("automations");
    expect(resolveActiveAppModule("/accounting/fixed-assets")).toBe(
      "assets-bom",
    );
    expect(resolveActiveAppModule("/capture/inbox")).toBe("import-capture");
  });

  it("renders all 12 ModuleBadgeIcon freestanding (surface=none) and rail tile (surface=card) variants with exact dimensions and zero inline hexes", () => {
    const batchHtml = renderToStaticMarkup(
      React.createElement(
        "div",
        null,
        ...ALL_MODULE_IDS.flatMap((id) => [
          React.createElement(ModuleBadgeIcon, {
            key: `${id}-medallion`,
            module: id,
            variant: "medallion",
            size: "sm",
          }),
          React.createElement(ModuleBadgeIcon, {
            key: `${id}-rail`,
            module: id,
            variant: "rail",
            surface: "card",
            size: "md",
            active: true,
          }),
        ]),
      ),
    );

    expect(batchHtml).toContain("<img ");
    expect(batchHtml).not.toContain("cd-mod-badge");
    expect(batchHtml).not.toMatch(/#[0-9a-fA-F]{3,8}/);

    for (const id of ALL_MODULE_IDS) {
      const medallion = renderToStaticMarkup(
        React.createElement(ModuleBadgeIcon, {
          module: id,
          variant: "medallion",
          size: "sm",
        }),
      );
      expect(medallion).toContain("<img ");
      expect(medallion).toContain(`src="/icons/modules/${id}.webp"`);
      expect(medallion).toContain(`data-module="${id}"`);
      expect(medallion).toContain('data-variant="medallion"');
      expect(medallion).toContain('data-surface="none"');
      expect(medallion).toContain('data-badge-px="20"');
      expect(medallion).toContain('aria-hidden="true"');
      expect(medallion).toContain('width="20"');
      expect(medallion).toContain('height="20"');
      expect(medallion).not.toContain("shadow-100");
      expect(medallion).not.toContain("bg-card");

      const railActive = renderToStaticMarkup(
        React.createElement(ModuleBadgeIcon, {
          module: id,
          variant: "rail",
          surface: "card",
          size: "md",
          active: true,
        }),
      );
      expect(railActive).toContain("<img ");
      expect(railActive).toContain(`src="/icons/modules/${id}.webp"`);
      expect(railActive).toContain('data-variant="rail"');
      expect(railActive).toContain('data-surface="card"');
      expect(railActive).toContain('data-active="true"');
      expect(railActive).toContain('data-badge-px="36"');
      expect(railActive).toContain('width="22"');
      expect(railActive).toContain('height="22"');
      expect(railActive).toContain("shadow-100");
      expect(railActive).toContain("bg-card");
      expect(railActive).toContain('aria-hidden="true"');
    }
  });

  it("defines 3 Quick Create columns, 4 default Bookmarks, and mode-ordered pinned/home strip lists", () => {
    expect(QUICK_CREATE_COLUMNS).toHaveLength(3);
    expect(DEFAULT_BOOKMARKS).toHaveLength(4);
    expect(DEFAULT_PINNED_BY_MODE.founder).toEqual([
      "sales",
      "purchases",
      "accounting",
      "inventory",
    ]);
    expect(DEFAULT_PINNED_BY_MODE.ca_pro).toEqual([
      "sales",
      "purchases",
      "accounting",
      "inventory",
      "gst",
    ]);
    expect(HOME_PILL_ORDER_BY_MODE.founder).toHaveLength(8);
    expect(HOME_PILL_ORDER_BY_MODE.ca_pro[0]).toBe("accounting");
  });

  it("renders comprehensive Reports groups inside SectionSidebar when active module is reports", () => {
    const html = renderToStaticMarkup(
      React.createElement(
        TooltipProvider,
        null,
        React.createElement(ShellProvider, {
          companyHandle: "apex",
          children: React.createElement(SectionSidebar),
        }),
      ),
    );

    expect(html).toContain('data-secondary-section="reports"');
    expect(html).toContain('data-module="reports"');
    expect(html).toContain("Balance Sheet");
    expect(html).toContain("Trading &amp; P&amp;L");
    expect((html.match(/aria-current="page"/g) ?? []).length).toBe(1);
  });
});
