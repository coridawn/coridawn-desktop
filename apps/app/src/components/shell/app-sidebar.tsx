"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { createTranslator, type Locale } from "@indisoftpro/i18n";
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
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  useSidebar,
} from "@indisoftpro/ui/components/ui/sidebar";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  PanelLeftIcon,
  SearchIcon,
  SettingsIcon,
  SlidersIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Kbd, KbdGroup } from "@indisoftpro/ui/components/ui/kbd";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { cn } from "@indisoftpro/ui/lib/utils";
import {
  booksNav,
  businessNav,
  getSettingsNavGroups,
  isNavChildActive,
  primaryNav,
  resolveRouteContext,
  type NavItem,
} from "@/config/navigation";
import { isBillingEnabled } from "@/lib/billing-flag";
import type { Tenant } from "@/lib/tenant-context";
import { AccountMenu } from "./account-menu";
import { CommandPalette } from "./command-palette";

const NAV_LOCALE_KEYS: Record<
  string,
  | "nav.home"
  | "nav.dashboard"
  | "nav.sales"
  | "nav.purchases"
  | "nav.banking"
  | "nav.reports"
  | "nav.settings"
> = {
  Home: "nav.home",
  Dashboard: "nav.dashboard",
  Overview: "nav.dashboard",
  Sales: "nav.sales",
  Purchases: "nav.purchases",
  Money: "nav.banking",
  Reports: "nav.reports",
  Settings: "nav.settings",
};

const EXPANDED_NAV_KEY = "indisoftpro_sidebar_expanded_nav";
const LAST_APP_ROUTE_KEY = "indisoftpro_last_app_route";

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
  const currentFlow = searchParams?.get("flow") ?? null;
  const currentSide = searchParams?.get("side") ?? null;
  const routeContext = resolveRouteContext(pathname, currentType, currentFlow);
  const { state, isMobile, setOpenMobile } = useSidebar();
  const collapsed = state === "collapsed";

  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>(
    () => {
      if (typeof window === "undefined") return {};
      try {
        const raw = localStorage.getItem(EXPANDED_NAV_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === "object") {
            return parsed as Record<string, boolean>;
          }
        }
      } catch {
        // Ignore storage errors.
      }
      return {};
    },
  );

  const toggleGroup = (id: string) => {
    setExpandedGroups((prev) => {
      const currentlyOpen = prev[id] ?? (routeContext === id ? true : false);
      const next = { ...prev, [id]: !currentlyOpen };
      try {
        localStorage.setItem(EXPANDED_NAV_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors.
      }
      return next;
    });
  };

  return (
    <SidebarMenu className="gap-0">
      {items.map(({ id, href, label, icon: Icon, badge, children }) => {
        let isActive: boolean;

        if (href === "/") {
          isActive = pathname === "/";
        } else if (href === "/vouchers?type=sales") {
          isActive =
            routeContext === "sales" &&
            !currentSide &&
            pathname !== "/reports/sales-register";
        } else if (href === "/vouchers?type=purchases") {
          isActive =
            routeContext === "purchases" &&
            !currentSide &&
            !pathname.startsWith("/purchases") &&
            pathname !== "/reports/purchase-register";
        } else if (href === "/vouchers") {
          isActive = pathname === "/vouchers" && !currentType;
        } else {
          isActive = pathname === href || pathname.startsWith(href + "/");
        }

        const hasChildren = Boolean(children && children.length > 0);
        const childMatched = Boolean(
          children?.some((child) =>
            isNavChildActive(child, pathname, currentType, currentSide),
          ),
        );
        const groupId = id ?? label.toLowerCase();
        const isGroupExpanded = hasChildren
          ? (expandedGroups[groupId] ?? childMatched)
          : false;

        if (!hasChildren) {
          return (
            <SidebarMenuItem
              key={`${href}-${label}`}
              data-sidebar-nav-item={markPrimary ? "" : undefined}
              data-icon-id={
                markPrimary
                  ? label.toLowerCase().replace(/\s+/g, "-")
                  : undefined
              }
              className="h-8 flex items-center group-data-[collapsible=icon]:justify-center"
            >
              <SidebarMenuButton
                aria-label={collapsed ? label : undefined}
                isActive={isActive}
                render={<Link href={href} prefetch={false} />}
                tooltip={label}
                onClick={() => {
                  if (isMobile) setOpenMobile(false);
                }}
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
        }

        return (
          <Collapsible
            key={`${href}-${label}`}
            open={isGroupExpanded}
            onOpenChange={() => toggleGroup(groupId)}
            className="group/collapsible"
          >
            <SidebarMenuItem
              data-sidebar-nav-item={markPrimary ? "" : undefined}
              data-icon-id={
                markPrimary
                  ? label.toLowerCase().replace(/\s+/g, "-")
                  : undefined
              }
              className="flex flex-col items-stretch group-data-[collapsible=icon]:items-center"
            >
              <div className="relative flex h-8 items-center group-data-[collapsible=icon]:justify-center">
                <SidebarMenuButton
                  aria-label={collapsed ? label : undefined}
                  isActive={isActive && !childMatched}
                  render={<Link href={href} prefetch={false} />}
                  tooltip={label}
                  onClick={() => {
                    if (!expandedGroups[groupId]) {
                      setExpandedGroups((prev) => {
                        const next = { ...prev, [groupId]: true };
                        try {
                          localStorage.setItem(
                            EXPANDED_NAV_KEY,
                            JSON.stringify(next),
                          );
                        } catch {
                          // Ignore storage errors.
                        }
                        return next;
                      });
                    }
                    if (isMobile) setOpenMobile(false);
                  }}
                  className={cn(
                    "h-7 rounded-lg px-2 text-nav font-medium transition-colors cursor-pointer group-data-[collapsible=icon]:justify-center",
                    isActive && !childMatched
                      ? "bg-shell-active-bg border-t border-shell-border/40 text-shell-hover-text font-medium"
                      : childMatched
                        ? "text-shell-hover-text hover:bg-shell-nav-hover-bg"
                        : "text-shell-text-hover hover:bg-shell-nav-hover-bg hover:text-shell-hover-text hover:[&>svg]:text-shell-hover-text",
                  )}
                >
                  <Icon
                    aria-hidden="true"
                    className={cn(
                      "size-4 shrink-0",
                      isActive || childMatched
                        ? "text-shell-hover-text"
                        : "text-shell-text",
                    )}
                  />
                  <span className="group-data-[collapsible=icon]:hidden truncate pe-5">
                    {NAV_LOCALE_KEYS[label] ? t(NAV_LOCALE_KEYS[label]) : label}
                  </span>
                </SidebarMenuButton>
                {!collapsed && (
                  <CollapsibleTrigger
                    render={
                      <SidebarMenuAction
                        aria-label={`${isGroupExpanded ? "Collapse" : "Expand"} ${label} menu`}
                        className="top-1.5 text-shell-text-muted hover:bg-shell-nav-hover-bg hover:text-shell-hover-text"
                      />
                    }
                  >
                    <ChevronRightIcon
                      aria-hidden="true"
                      className={cn(
                        "size-3.5 transition-transform duration-150",
                        isGroupExpanded && "rotate-90",
                      )}
                    />
                  </CollapsibleTrigger>
                )}
              </div>
              <CollapsiblePanel>
                <SidebarMenuSub className="border-shell-border/60 mx-3 my-0.5 px-2 py-0.5 gap-0.5">
                  {children?.map((child) => {
                    const childActive = isNavChildActive(
                      child,
                      pathname,
                      currentType,
                      currentSide,
                    );
                    return (
                      <SidebarMenuSubItem key={child.id}>
                        <SidebarMenuSubButton
                          size="sm"
                          isActive={childActive}
                          render={<Link href={child.href} prefetch={false} />}
                          onClick={() => {
                            if (isMobile) setOpenMobile(false);
                          }}
                          className={cn(
                            "h-7 rounded-md px-2 text-xs transition-colors",
                            childActive
                              ? "bg-shell-active-bg text-shell-hover-text font-semibold"
                              : "text-shell-text-hover hover:bg-shell-nav-hover-bg hover:text-shell-hover-text",
                          )}
                        >
                          <span>{child.label}</span>
                        </SidebarMenuSubButton>
                      </SidebarMenuSubItem>
                    );
                  })}
                </SidebarMenuSub>
              </CollapsiblePanel>
            </SidebarMenuItem>
          </Collapsible>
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

function SettingsSidebarPanel({
  pathname,
  collapsed,
  backHref,
}: {
  pathname: string;
  collapsed: boolean;
  backHref: string;
}) {
  const router = useRouter();
  const { isMobile, setOpenMobile } = useSidebar();
  const [search, setSearch] = useState("");
  const billingOn = isBillingEnabled();
  const groups = useMemo(
    () => getSettingsNavGroups(billingOn, search),
    [billingOn, search],
  );
  const rawSection = pathname.startsWith("/settings/")
    ? pathname.slice("/settings/".length).split("/")[0]
    : undefined;
  const activeId = rawSection || "profile";

  return (
    <>
      <SidebarHeader className="relative z-10 gap-2 px-2.5 pt-3 pb-2 group-data-[collapsible=icon]:items-center group-data-[collapsible=icon]:px-2">
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              if (isMobile) setOpenMobile(false);
              router.push(backHref);
            }}
            aria-label="Back to app"
            className="h-8 justify-start gap-2 px-2 text-xs font-medium text-shell-text-hover hover:bg-shell-nav-hover-bg hover:text-shell-hover-text group-data-[collapsible=icon]:size-8 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0"
          >
            <ChevronLeftIcon aria-hidden="true" className="size-4 shrink-0" />
            <span className="group-data-[collapsible=icon]:hidden">
              Back to app
            </span>
          </Button>
        </div>

        <div className="px-2 pt-1 group-data-[collapsible=icon]:hidden">
          <div className="flex items-center gap-2 text-sm font-semibold text-shell-hover-text">
            <SettingsIcon
              aria-hidden="true"
              className="size-4 text-shell-text"
            />
            <span>Settings</span>
          </div>
          <div className="relative mt-2">
            <SearchIcon
              aria-hidden="true"
              className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-shell-text-muted"
            />
            <Input
              aria-label="Search settings"
              placeholder="Search settings..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  setSearch("");
                } else if (e.key === "Enter" && groups[0]?.items[0]) {
                  router.push(groups[0].items[0].href);
                }
              }}
              className="h-8 bg-shell-active-bg/60 border-shell-border/50 pl-8 text-xs text-shell-hover-text placeholder:text-shell-text-muted"
            />
          </div>
        </div>
      </SidebarHeader>

      <SidebarContent
        aria-label="Settings secondary navigation"
        className="relative z-10 px-2.5 group-data-[collapsible=icon]:px-2"
      >
        {groups.length === 0 ? (
          <p className="px-3 py-4 text-xs text-shell-text-muted group-data-[collapsible=icon]:hidden">
            No settings match &ldquo;{search}&rdquo;.
          </p>
        ) : (
          groups.map((group) => (
            <SidebarGroup key={group.id} className="p-0 pt-2">
              <SidebarGroupLabel className="h-6 px-2 text-caption font-medium text-shell-text-muted group-data-[collapsible=icon]:hidden">
                {group.label}
              </SidebarGroupLabel>
              <SidebarMenu className="gap-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const isActive =
                    activeId === item.id ||
                    (item.id === "billing" &&
                      ["subscription", "plans"].includes(activeId));
                  return (
                    <SidebarMenuItem
                      key={item.id}
                      className="h-8 flex items-center group-data-[collapsible=icon]:justify-center"
                    >
                      <SidebarMenuButton
                        aria-label={collapsed ? item.label : undefined}
                        aria-current={isActive ? "page" : undefined}
                        isActive={isActive}
                        render={<Link href={item.href} prefetch={false} />}
                        tooltip={item.label}
                        onClick={() => {
                          if (isMobile) setOpenMobile(false);
                        }}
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
                            isActive
                              ? "text-shell-hover-text"
                              : "text-shell-text",
                          )}
                        />
                        <span className="group-data-[collapsible=icon]:hidden truncate">
                          {item.label}
                        </span>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroup>
          ))
        )}
      </SidebarContent>
    </>
  );
}

/**
 * Indisoftpro Dark Navigation Sidebar:
 * - Supports primary app navigation with Sales/Purchases nested sub-items
 * - Automatically swaps cleanly into the Settings secondary navigation panel on /settings/*
 */
export function AppSidebar({
  initialTenant,
}: {
  initialTenant?: Tenant | null;
}) {
  const pathname = usePathname();
  const { state, toggleSidebar } = useSidebar();
  const collapsed = state === "collapsed";
  const hasActiveCompany = Boolean(initialTenant?.companyId);
  const inSettings = pathname.startsWith("/settings");
  const [backHref, setBackHref] = useState("/");
  const [uiLocale] = useState<Locale>(initialTenant?.uiLocale ?? "en");
  const t = createTranslator(uiLocale);

  const [advancedMode, setAdvancedMode] = useState(() => {
    if (typeof window === "undefined") return false;
    try {
      return localStorage.getItem("indisoftpro_advanced_mode") === "true";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      if (!inSettings) {
        sessionStorage.setItem(LAST_APP_ROUTE_KEY, pathname);
        setBackHref(pathname);
      } else {
        const stored = sessionStorage.getItem(LAST_APP_ROUTE_KEY);
        if (stored && !stored.startsWith("/settings")) {
          setBackHref(stored);
        }
      }
    } catch {
      // Ignore storage errors.
    }
  }, [pathname, inSettings]);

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
        <div className="absolute bg-brand/30 translate-y-4 -translate-x-16 blur-2xl w-72 h-48 rotate-6 rounded-full" />
        <div className="absolute bg-brand/30 translate-y-12 translate-x-36 blur-xl w-64 h-40 -rotate-4 rounded-full" />
        <div className="absolute bg-brand/40 translate-y-20 translate-x-64 blur-xl w-48 h-24 -rotate-6 rounded-full" />
        <div className="absolute bg-brand/40 -hue-rotate-15 -translate-x-10 translate-y-32 blur-lg w-72 h-12 rounded-full" />
        <div className="absolute bg-brand/20 -translate-x-10 translate-y-32 blur-lg w-72 h-6 rounded-full" />
      </div>

      {inSettings && hasActiveCompany ? (
        <SettingsSidebarPanel
          pathname={pathname}
          collapsed={collapsed}
          backHref={backHref}
        />
      ) : (
        <>
          <SidebarHeader className="relative z-10 gap-2.5 px-2.5 pt-3 pb-2 group-data-[collapsible=icon]:items-center group-data-[collapsible=icon]:px-2">
            <AccountMenu collapsed={collapsed} initialTenant={initialTenant} />
            <CommandPalette />
          </SidebarHeader>

          <SidebarContent className="relative z-10 px-2.5 group-data-[collapsible=icon]:px-2">
            {/* Primary Nav */}
            <SidebarGroup className="p-0">
              <NavList
                items={primaryNav}
                pathname={pathname}
                markPrimary
                uiLocale={uiLocale}
              />
            </SidebarGroup>

            {/* Collapsible section: Business */}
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
                  <NavList
                    items={businessNav}
                    pathname={pathname}
                    uiLocale={uiLocale}
                  />
                </CollapsiblePanel>
              </SidebarGroup>
            </Collapsible>

            {/* Advanced "Books" group */}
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
                    <NavList
                      items={booksNav}
                      pathname={pathname}
                      uiLocale={uiLocale}
                    />
                  </CollapsiblePanel>
                </SidebarGroup>
              </Collapsible>
            )}
          </SidebarContent>
        </>
      )}

      <SidebarFooter className="relative z-10 px-3 py-4 space-y-3 group-data-[collapsible=icon]:px-2">
        <SidebarMenu className="gap-1 border-b border-shell-border pb-5">
          {hasActiveCompany && !inSettings && (
            <SidebarMenuItem className="h-7 flex items-center group-data-[collapsible=icon]:justify-center">
              <SidebarMenuButton
                aria-label={collapsed ? t("nav.settings") : undefined}
                isActive={inSettings}
                render={<Link href="/settings" prefetch={false} />}
                tooltip={t("nav.settings")}
                className="h-7 rounded-lg px-2 text-nav font-medium transition-colors cursor-pointer group-data-[collapsible=icon]:justify-center text-shell-text-hover hover:bg-shell-nav-hover-bg hover:text-shell-hover-text hover:[&>svg]:text-shell-hover-text"
              >
                <SettingsIcon aria-hidden="true" className="size-4 shrink-0" />
                <span className="group-data-[collapsible=icon]:hidden">
                  {t("nav.settings")}
                </span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          )}
          {!inSettings && (
            <SidebarMenuItem className="h-7 flex items-center group-data-[collapsible=icon]:justify-center">
              <SidebarMenuButton
                aria-label={
                  collapsed
                    ? advancedMode
                      ? "Hide advanced"
                      : "Show advanced"
                    : undefined
                }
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
          )}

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

        {isBillingEnabled() && !inSettings && (
          <div className="group-data-[collapsible=icon]:hidden space-y-3 px-2">
            <div className="flex items-center justify-between gap-2 font-medium">
              <Badge
                variant="success-light"
                className="gap-1.5 whitespace-nowrap"
              >
                <span className="size-1.5 rounded-full bg-success" />
                14-day free trial
              </Badge>
              <span className="whitespace-nowrap text-xs font-medium text-shell-text-active">
                Growth
              </span>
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
