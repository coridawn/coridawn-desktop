"use client";

import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from "@indisoftpro/ui/components/ui/collapsible";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@indisoftpro/ui/components/ui/sidebar";
import {
  PanelLeftIcon,
  ChevronRightIcon,
  SlidersIcon,
  SettingsIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Kbd, KbdGroup } from "@indisoftpro/ui/components/ui/kbd";
import { cn } from "@indisoftpro/ui/lib/utils";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, useTransition } from "react";
import { createTranslator, type Locale } from "@indisoftpro/i18n";
import { isBillingEnabled } from "@/lib/billing-flag";
import { updateLanguagePreferencesAction } from "@/app/(shell)/gst/actions";
import { AccountMenu } from "./account-menu";
import { CommandPalette } from "./command-palette";
import { booksNav, businessNav, type NavItem, primaryNav } from "./nav";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";

const NAV_LOCALE_KEYS: Record<string, "nav.home" | "nav.dashboard" | "nav.sales" | "nav.purchases" | "nav.banking" | "nav.reports" | "nav.settings"> = {
  Home: "nav.home",
  Dashboard: "nav.dashboard",
  Overview: "nav.dashboard",
  Sales: "nav.sales",
  Purchases: "nav.purchases",
  Money: "nav.banking",
  Reports: "nav.reports",
  Settings: "nav.settings",
};

function NavListInner({
  items,
  pathname,
  markPrimary = false,
  uiLocale = "en",
}: {
  items: NavItem[];
  pathname: string;
  markPrimary?: boolean;
  uiLocale?: Locale;
}) {
  const t = createTranslator(uiLocale);
  const searchParams = useSearchParams();
  const currentType = searchParams?.get("type") ?? null;
  const { state } = useSidebar();
  const collapsed = state === "collapsed";

  return (
    <SidebarMenu className="gap-0">
      {items.map(({ href, label, icon: Icon, badge }) => {
        let isActive: boolean;

        if (href === "/") {
          isActive = pathname === "/";
        } else if (href === "/vouchers?type=sales") {
          isActive = pathname === "/vouchers" && currentType === "sales";
        } else if (href === "/vouchers?type=purchases") {
          isActive = pathname === "/vouchers" && currentType === "purchases";
        } else if (href === "/vouchers") {
          isActive = pathname === "/vouchers" && !currentType;
        } else {
          isActive = pathname === href || pathname.startsWith(href + "/");
        }

        return (
          <SidebarMenuItem
            key={`${href}-${label}`}
            data-sidebar-nav-item={markPrimary ? "" : undefined}
            data-icon-id={
              markPrimary ? label.toLowerCase().replace(/\s+/g, "-") : undefined
            }
            className="h-8 flex items-center group-data-[collapsible=icon]:justify-center"
          >
            <SidebarMenuButton
              aria-label={collapsed ? label : undefined}
              isActive={isActive}
              render={<Link href={href} prefetch={false} />}
              tooltip={label}
              className={cn(
                "h-7 rounded-lg px-2 text-nav font-medium transition-colors cursor-pointer group-data-[collapsible=icon]:justify-center",
                isActive
                  ? "bg-shell-active-bg border-t border-shell-border/40 text-shell-hover-text font-medium"
                  : "text-shell-text-hover hover:bg-shell-nav-hover-bg hover:text-shell-hover-text hover:[&>svg]:text-shell-hover-text",
              )}
            >
              <Icon
                aria-hidden="true"
                className={cn(
                  "size-4 shrink-0",
                  isActive ? "text-shell-hover-text" : "text-shell-text",
                )}
              />
              <span className="group-data-[collapsible=icon]:hidden truncate">
                {NAV_LOCALE_KEYS[label] ? t(NAV_LOCALE_KEYS[label]) : label}
              </span>
              {badge && (
                <span className="ms-auto rounded-full bg-shell-active-bg px-1.5 py-0.5 text-badge font-semibold text-shell-hover-text group-data-[collapsible=icon]:hidden tabular-nums">
                  {badge}
                </span>
              )}
            </SidebarMenuButton>
          </SidebarMenuItem>
        );
      })}
    </SidebarMenu>
  );
}

function NavList(props: {
  items: NavItem[];
  pathname: string;
  markPrimary?: boolean;
  uiLocale?: Locale;
}) {
  return (
    <Suspense fallback={null}>
      <NavListInner {...props} />
    </Suspense>
  );
}

import type { Tenant } from "@/lib/tenant-context";

/**
 * Indisoftpro Dark Navigation Sidebar (FS-1 Contract):
 * - 13.75rem wide expanded, collapsible to 75px icon rail via toggle or Ctrl+B
 * - Near-black background (--shell-bg) with soft bottom brand accent glow
 * - Brand mark + company switcher at top
 * - Full-width 36px search pill with "Ctrl K" inside the sidebar
 * - Primary nav (9 items, 37.5px pitch, 18px icon, 15px label, dark-grey active pill)
 * - Collapsible sentence-case groups ("Business ›", "Books ›")
 * - Bottom block: Settings, Mode toggle, Collapse toggle, and optional subscription block
 */
export function AppSidebar({
  initialTenant,
}: {
  initialTenant?: Tenant | null;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { state, toggleSidebar } = useSidebar();
  const collapsed = state === "collapsed";
  const hasActiveCompany = Boolean(initialTenant?.companyId);
  const [uiLocale, setUiLocale] = useState<Locale>(
    initialTenant?.uiLocale ?? "en",
  );
  const [savingLocale, startSavingLocale] = useTransition();
  const t = createTranslator(uiLocale);
  const [advancedMode, setAdvancedMode] = useState(() => {
    if (typeof window === "undefined") return false;
    try {
      return localStorage.getItem("indisoftpro_advanced_mode") === "true";
    } catch {
      return false;
    }
  });
  const toggleAdvanced = () => {
    setAdvancedMode((current) => {
      const next = !current;
      try {
        localStorage.setItem("indisoftpro_advanced_mode", String(next));
      } catch {
        // Keep the mode toggle usable when storage is unavailable.
      }
      return next;
    });
  };

  return (
    <Sidebar
      collapsible="icon"
      className="border-r-0 bg-shell-bg text-shell-text overflow-x-hidden overflow-y-clip"
    >
      {/* Soft brand accent glow rising from the bottom of the sidebar */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute w-64 z-1 inset-x-0 bottom-0 h-36"
      >
        <div className="absolute bg-brand/30 translate-y-4 -translate-x-16 blur-2xl w-72 h-48 rotate-6 rounded-full"></div>
        <div className="absolute bg-brand/30 translate-y-12 translate-x-36 blur-xl w-64 h-40 -rotate-4 rounded-full"></div>
        <div className="absolute bg-brand/40 translate-y-20 translate-x-64 blur-xl w-48 h-24 -rotate-6 rounded-full"></div>

        <div className="absolute bg-brand/40 -hue-rotate-15 -translate-x-10 translate-y-32 blur-lg w-72 h-12 rounded-full"></div>
        <div className="absolute bg-brand/20 -translate-x-10 translate-y-32 blur-lg w-72 h-6 rounded-full"></div>
      </div>

      <SidebarHeader className="relative z-10 gap-2.5 px-2.5 pt-3 pb-2 group-data-[collapsible=icon]:items-center group-data-[collapsible=icon]:px-2">
        <AccountMenu collapsed={collapsed} initialTenant={initialTenant} />
        <CommandPalette />
      </SidebarHeader>

      <SidebarContent className="relative z-10 px-2.5 group-data-[collapsible=icon]:px-2">
        {/* Primary Nav: 9 items, 37.5px row pitch */}
        <SidebarGroup className="p-0">
          <NavList items={primaryNav} pathname={pathname} markPrimary uiLocale={uiLocale} />
        </SidebarGroup>

        {/* Collapsible section: Business › */}
        <Collapsible defaultOpen>
          <SidebarGroup className="p-0 pt-3 group-data-[collapsible=icon]:pt-1">
            <SidebarGroupLabel
              className="h-7 px-2 text-caption font-medium normal-case tracking-normal text-shell-text-muted hover:text-shell-hover-text transition-colors cursor-pointer group-data-[collapsible=icon]:hidden"
              render={<CollapsibleTrigger />}
            >
              <span>Business</span>
              <ChevronRightIcon
                aria-hidden="true"
                className="ms-1 size-4 text-shell-text-muted transition-transform group-data-open:rotate-90"
              />
            </SidebarGroupLabel>
            <CollapsiblePanel>
              <NavList items={businessNav} pathname={pathname} uiLocale={uiLocale} />
            </CollapsiblePanel>
          </SidebarGroup>
        </Collapsible>

        {/* Advanced "Books ›" group: visible when advanced mode is on */}
        {advancedMode && (
          <Collapsible defaultOpen>
            <SidebarGroup className="p-0 pt-2 group-data-[collapsible=icon]:pt-1">
              <SidebarGroupLabel
                className="h-7 px-2 text-caption font-medium normal-case tracking-normal text-shell-text-muted hover:text-shell-hover-text transition-colors cursor-pointer group-data-[collapsible=icon]:hidden"
                render={<CollapsibleTrigger />}
              >
                <span>Books</span>
                <ChevronRightIcon
                  aria-hidden="true"
                  className="ms-1 size-4 text-shell-text-muted transition-transform group-data-open:rotate-90"
                />
              </SidebarGroupLabel>
              <CollapsiblePanel>
                <NavList items={booksNav} pathname={pathname} uiLocale={uiLocale} />
              </CollapsiblePanel>
            </SidebarGroup>
          </Collapsible>
        )}
      </SidebarContent>

      <SidebarFooter className="relative z-10 px-3 py-4 space-y-3 group-data-[collapsible=icon]:px-2">
        <SidebarMenu className="gap-1 border-b border-shell-border pb-5">
          {hasActiveCompany && (
            <SidebarMenuItem className="h-7 flex items-center group-data-[collapsible=icon]:justify-center">
              <SidebarMenuButton
                aria-label={collapsed ? t("nav.settings") : undefined}
                isActive={pathname.startsWith("/settings")}
                render={<Link href="/settings" prefetch={false} />}
                tooltip={t("nav.settings")}
                className={cn(
                  "h-7 rounded-lg px-2 text-nav font-medium transition-colors cursor-pointer group-data-[collapsible=icon]:justify-center",
                  pathname.startsWith("/settings")
                    ? "bg-shell-active-bg border-t border-shell-border/40 text-shell-hover-text font-medium"
                    : "text-shell-text-hover hover:bg-shell-nav-hover-bg hover:text-shell-hover-text hover:[&>svg]:text-shell-hover-text",
                )}
              >
                <SettingsIcon aria-hidden="true" className="size-4 shrink-0" />
                <span className="group-data-[collapsible=icon]:hidden">
                  {t("nav.settings")}
                </span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          )}
          {hasActiveCompany && (
            <SidebarMenuItem className="h-7 flex items-center group-data-[collapsible=icon]:justify-center">
              <SidebarMenuButton
                disabled={savingLocale}
                aria-label={collapsed ? (uiLocale === "hi" ? "Switch to English" : "हिन्दी में बदलें") : undefined}
                onClick={() => {
                  const next: Locale = uiLocale === "hi" ? "en" : "hi";
                  setUiLocale(next);
                  startSavingLocale(async () => {
                    await updateLanguagePreferencesAction({ uiLocale: next });
                    router.refresh();
                  });
                }}
                tooltip={uiLocale === "hi" ? "English UI" : "हिन्दी UI"}
                className="h-7 rounded-lg px-2 text-nav font-medium transition-colors cursor-pointer group-data-[collapsible=icon]:justify-center text-shell-text-hover hover:bg-shell-nav-hover-bg hover:text-shell-hover-text"
              >
                <span className="text-xs font-semibold tabular-nums">
                  {uiLocale === "hi" ? "हिं" : "EN"}
                </span>
                <span className="group-data-[collapsible=icon]:hidden">
                  {uiLocale === "hi" ? "भाषा: हिन्दी (Switch EN)" : "Language: English (हिन्दी)"}
                </span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          )}
          {/* Simple vs Advanced mode toggle */}
          <SidebarMenuItem className="h-7 flex items-center group-data-[collapsible=icon]:justify-center">
            <SidebarMenuButton
              aria-label={collapsed ? (advancedMode ? "Hide advanced" : "Show advanced") : undefined}
              onClick={toggleAdvanced}
              tooltip={advancedMode ? "Simple mode" : "Advanced mode"}
              className="h-7 rounded-lg px-2 text-nav font-medium transition-colors cursor-pointer group-data-[collapsible=icon]:justify-center text-shell-text-hover hover:bg-shell-nav-hover-bg hover:text-shell-hover-text hover:[&>svg]:text-shell-hover-text"
            >
              <SlidersIcon aria-hidden="true" className="size-4 shrink-0" />
              <span className="group-data-[collapsible=icon]:hidden">
                {advancedMode ? "Hide advanced" : "Show advanced"}
              </span>
            </SidebarMenuButton>
          </SidebarMenuItem>

          {/* Sidebar Collapse Toggle */}
          <SidebarMenuItem className="h-7 flex items-center group-data-[collapsible=icon]:justify-center">
            <SidebarMenuButton
              aria-label={collapsed ? "Expand sidebar" : undefined}
              onClick={toggleSidebar}
              tooltip={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              className="h-7 rounded-lg px-2 text-nav font-medium transition-colors cursor-pointer group-data-[collapsible=icon]:justify-center text-shell-text-hover hover:bg-shell-nav-hover-bg hover:text-shell-hover-text hover:[&>svg]:text-shell-hover-text"
            >
              <PanelLeftIcon aria-hidden="true" className="size-4 shrink-0" />
              <span className="text-nowrap group-data-[collapsible=icon]:hidden">
                {collapsed ? "Expand sidebar" : "Collapse sidebar"}
              </span>
              {!collapsed && (
                <KbdGroup aria-hidden="true" className="ms-auto opacity-70">
                  <Kbd className="bg-shell-active-bg text-badge text-shell-text">
                    Ctrl
                  </Kbd>
                  <Kbd className="bg-shell-active-bg text-badge text-shell-text">
                    B
                  </Kbd>
                </KbdGroup>
              )}
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>

        {isBillingEnabled() && (
          <div className="group-data-[collapsible=icon]:hidden space-y-3 px-2">
            <div className="flex items-center justify-between gap-2 font-medium">
              <Badge variant="success-light" className="gap-1.5 whitespace-nowrap">
                <span className="size-1.5 rounded-full bg-success" />
                14-day free trial
              </Badge>
              <span className="whitespace-nowrap text-xs font-medium text-shell-text-active">Growth</span>
            </div>
            <Link href="/billing/plans" prefetch={false}>
              <Button variant="outline" size="default" className="w-full">
                Plans from ₹299/mo
              </Button>
            </Link>
          </div>
        )}
      </SidebarFooter>
    </Sidebar>
  );
}
