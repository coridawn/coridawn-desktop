"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCompanyHref, useCompanyPathname } from "@/lib/company-urls";
import { ModuleBadgeIcon } from "@coridawn/ui";
import { Button } from "@coridawn/ui/components/ui/button";
import { AnimatedCLogo } from "@/components/brand/AnimatedCLogo";
import { Kbd } from "@coridawn/ui/components/ui/kbd";
import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuTrigger,
} from "@coridawn/ui/components/ui/menu";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "@coridawn/ui/components/ui/tooltip";
import { useOptionalPageTopBar } from "@coridawn/ui/components/ui/page-top-bar";
import {
  CheckIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  PaletteIcon,
  PanelLeftIcon,
  SearchIcon,
  SettingsIcon,
  SparklesIcon,
  UploadIcon,
  WalletIcon,
} from "@coridawn/ui/components/ui/icons";
import { cn } from "@coridawn/ui/lib/utils";
import {
  getNavMeta,
  getSidebarChildren,
  resolveEntryHref,
  resolveSettingsEntry,
  type NavEntry,
} from "@/config/nav-manifest";
import { isUuidLike, stripUuidsFromText } from "@coridawn/ai";
import { isBillingEnabled } from "@/lib/billing-flag";
import { reportCatalogue } from "@/lib/report-catalogue";
import type { Tenant } from "@/lib/tenant-context";
import type { BillingSummary } from "@/modules/billing/types";
import { useAiPanel } from "./ai-panel-context";
import { getNavIcon } from "./nav-icons";
import { AlertsPopover } from "./popovers/alerts-popover";
import { BookmarksPopover } from "./popovers/bookmarks-popover";
import { CompanySwitcherPopover } from "./popovers/company-switcher-popover";
import { DemoHeaderControls } from "./demo-persona-switcher";
import { UserMenuPopover } from "./popovers/user-menu-popover";
import { useShell } from "./shell-context";
import { ScannerIndicator } from "@/modules/capture/scanner-indicator";
import { WorkspaceModeSwitcher } from "./workspace-mode-switcher";

interface BreadcrumbDisplay {
  parent?: {
    id?: string;
    label: string;
    href: string;
    siblings?: NavEntry[];
  };
  title: string;
  icon?: React.ReactNode;
  isNested?: boolean;
}

function formatSegmentLabel(segment: string): string {
  return segment
    .split("-")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

export function resolveBreadcrumbs(
  pathname: string,
  hideAdvanced: boolean,
  flowOrTypeParam?: string | null,
): BreadcrumbDisplay {
  const norm = (pathname.split(/[?#]/)[0] || "/").replace(/\/+$/, "") || "/";

  // 1. Settings mode
  if (norm.startsWith("/settings")) {
    const slug = norm.replace(/^\/settings\/?/, "").split("/")[0];
    if (slug === "document-types") {
      return {
        parent: { label: "Settings", href: "/settings" },
        title: "Document Types",
        icon: <SettingsIcon className="size-4" aria-hidden="true" />,
      };
    }
    if (slug === "bridge") {
      return {
        parent: { label: "Settings", href: "/settings" },
        title: "Tally Sync Bridge",
        icon: <UploadIcon className="size-4" aria-hidden="true" />,
      };
    }
    if (slug === "appearance") {
      return {
        parent: { label: "Settings", href: "/settings" },
        title: "Appearance & Theme",
        icon: <PaletteIcon className="size-4" aria-hidden="true" />,
      };
    }
    if (slug === "billing") {
      return {
        parent: { label: "Settings", href: "/settings" },
        title: "Billing & Subscription",
        icon: <WalletIcon className="size-4" aria-hidden="true" />,
      };
    }
    const entry = resolveSettingsEntry(slug);
    return {
      parent: { label: "Settings", href: "/settings" },
      title: entry.title,
      icon: getNavIcon(entry.icon)
        ? React.createElement(getNavIcon(entry.icon), {
            className: "size-4",
            "aria-hidden": true,
          })
        : undefined,
    };
  }

  // 2. Assistant Scout route
  if (norm === "/assistant" || norm.startsWith("/assistant/")) {
    return {
      parent: { label: "Home", href: "/" },
      title: "Coridawn Scout",
      icon: <SparklesIcon className="size-4 text-ai" aria-hidden="true" />,
      isNested: true,
    };
  }

  // 2b. Reports detail routes
  if (norm.startsWith("/reports/")) {
    const slug = norm.replace(/^\/reports\//, "").split("/")[0];
    const reportDef = reportCatalogue.find((r) => r.id === slug);
    const reportsIcon = getNavIcon("reports");
    if (reportDef) {
      return {
        parent: { label: "Reports", href: "/reports" },
        title: stripUuidsFromText(reportDef.name) || "Report",
        icon: React.createElement(reportsIcon, {
          className: "size-4",
          "aria-hidden": true,
        }),
        isNested: true,
      };
    }
  }

  // 2c. Contextual voucher mode (/vouchers/new?flow=... or ?type=...)
  if (norm === "/vouchers/new" && flowOrTypeParam) {
    const entriesIcon = getNavIcon("entries");
    const titleMap: Record<string, string> = {
      sales: "New Invoice",
      invoice: "New Invoice",
      purchase: "New Purchase Bill",
      bill: "New Purchase Bill",
      receipt: "Record Receipt",
      payment: "Record Payment",
      adjustment: "New Adjustment Entry",
      journal: "New Journal Entry",
      contra: "Bank Transfer (Contra)",
      transfer: "Bank Transfer (Contra)",
      credit_note: "New Credit Note",
      debit_note: "New Debit Note",
    };
    const friendly = titleMap[flowOrTypeParam.toLowerCase()];
    if (friendly) {
      return {
        parent: { label: "Accounting", href: "/vouchers" },
        title: friendly,
        icon: React.createElement(entriesIcon, {
          className: "size-4",
          "aria-hidden": true,
        }),
        isNested: true,
      };
    }
  }

  // 3. Manifest-owned routes
  const meta = getNavMeta(norm);
  if (meta) {
    const siblings = meta.parent
      ? getSidebarChildren(meta.parent.id).filter(
          (c) => !hideAdvanced || !c.advanced,
        )
      : undefined;
    const IconComp = getNavIcon(meta.entry.icon);
    const iconEl = IconComp
      ? React.createElement(IconComp, {
          className: "size-4",
          "aria-hidden": true,
        })
      : undefined;
    return {
      parent: meta.parent
        ? {
            id: meta.parent.id,
            label: meta.parent.title,
            href: resolveEntryHref(meta.parent),
            siblings: siblings && siblings.length > 1 ? siblings : undefined,
          }
        : undefined,
      title: meta.title,
      icon: iconEl,
      isNested: meta.isNested,
    };
  }

  // 4. Fallback
  const rawSegments = norm.split("/").filter(Boolean);
  const readableSegments = rawSegments.filter((seg) => !isUuidLike(seg));
  const last = readableSegments[readableSegments.length - 1];
  const title = last
    ? formatSegmentLabel(last)
    : rawSegments.length > 0
      ? "Record"
      : "Home";
  return { title, isNested: rawSegments.length > 1 };
}

export function FrameHeader({
  isDemo = false,
  currentUserId,
  demoSwitcherAllowed = false,
  initialTenant,
  initialBillingSummary,
}: {
  isDemo?: boolean;
  currentUserId?: string;
  demoSwitcherAllowed?: boolean;
  initialTenant?: Tenant | null;
  initialBillingSummary?: BillingSummary | null;
}) {
  const pathname = useCompanyPathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { open, setOpen, lastNonAssistantRoute } = useAiPanel();
  const {
    isFocusLayout,
    isSettingsMode,
    isSecondaryVisible,
    activeModuleId,
    workspaceMode,
    setMobileDrawerOpen,
    setCommandOpen,
    toggleSecondary,
    hideAdvanced,
    activeChildId,
    showNavProgress,
    notifyNavigationStart,
    companyHandle,
  } = useShell();
  const hrefFor = useCompanyHref(companyHandle);
  const isAssistantRoute =
    pathname === "/assistant" || pathname.startsWith("/assistant/");
  const assistantBackHref =
    lastNonAssistantRoute && !lastNonAssistantRoute.startsWith("/assistant")
      ? lastNonAssistantRoute
      : "/dashboard";
  const topBar = useOptionalPageTopBar();
  const scrolled = topBar?.scrolled ?? false;
  const hasProjectedLeft = topBar?.hasProjectedLeft ?? false;
  const isHomeRoute = pathname === "/" || pathname === "/dashboard";

  const { parent, title, isNested } = resolveBreadcrumbs(
    pathname,
    hideAdvanced,
    searchParams?.get("flow") ?? searchParams?.get("type"),
  );

  // Truthful Trial / Plan status chip computation
  const billingChip = React.useMemo(() => {
    if (isDemo || initialBillingSummary?.isDemo) {
      return {
        label: "Sample Workspace",
        href: "/companies/new",
        tone: "neutral" as const,
      };
    }
    if (!isBillingEnabled() || !initialBillingSummary) return null;
    if (initialBillingSummary.isWriteBlocked) {
      return {
        label: "Plan locked",
        href: hrefFor("/billing"),
        tone: "critical" as const,
      };
    }
    if (initialBillingSummary.status === "past_due") {
      return {
        label: "Past due",
        href: hrefFor("/billing"),
        tone: "warning" as const,
      };
    }
    if (initialBillingSummary.isTrial) {
      const days = initialBillingSummary.trialDaysLeft;
      return {
        label:
          typeof days === "number" && days > 0
            ? `${initialBillingSummary.planDisplayName} Trial · ${days}d`
            : `${initialBillingSummary.planDisplayName} Trial`,
        href: hrefFor("/billing/plans"),
        tone: "trial" as const,
      };
    }
    return {
      label: `${initialBillingSummary.planDisplayName}`,
      href: hrefFor("/billing"),
      tone: "neutral" as const,
    };
  }, [hrefFor, initialBillingSummary, isDemo]);

  const formatFyChip = (fy?: string | null): string => {
    if (!fy) return "FY 26–27";
    const match = fy.match(/(\d{2})\d{2}\s*[-–/]\s*(\d{2,4})/);
    if (match) {
      const start = fy.match(/\d{2}(\d{2})/)?.[1] ?? match[1];
      const endRaw = match[2] ?? "27";
      const end = endRaw.length === 4 ? endRaw.slice(2) : endRaw;
      return `FY ${start}–${end}`;
    }
    return fy.toUpperCase().startsWith("FY") ? fy : `FY ${fy}`;
  };
  const fyChipLabel = formatFyChip(initialTenant?.activeFyName);

  return (
    <header
      data-print-hide
      data-slot="unified-top-bar"
      data-workspace-mode={workspaceMode}
      className={cn(
        "shell-top-bar-grid relative z-0 flex h-top-bar w-full shrink-0 items-center justify-between gap-2 bg-transparent pr-3 pl-0 text-shell-text transition-colors duration-fast md:gap-3 print:hidden",
        scrolled && "bg-shell-bg/95 backdrop-blur-sm",
      )}
    >
      {/* Thin top progress bar on slow transitions (>150ms) */}
      {showNavProgress && (
        <div
          role="progressbar"
          aria-label="Loading page"
          aria-valuetext="Loading requested page"
          aria-busy="true"
          className="pointer-events-none absolute top-0 right-0 left-0 h-0.5 overflow-hidden bg-primary/20"
        >
          <div aria-hidden="true" className="navigation-progress-segment" />
        </div>
      )}

      {/* Left: Butterfly over rail + Mobile drawer + Secondary expand + Company Switcher + FY chip + Breadcrumb trail */}
      <div
        data-slot="topbar-left-group"
        className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden"
      >
        <div className="hidden lg:flex lg:w-nav-rail shrink-0 items-center justify-center">
          <Tooltip>
            <TooltipTrigger
              render={
                <Link
                  href={hrefFor("/")}
                  aria-label="Coridawn Home"
                  data-rail-brand="true"
                  onClick={() => notifyNavigationStart(hrefFor("/"))}
                  className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-transparent transition-colors hover:bg-shell-nav-hover-bg focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-ring focus-visible:-outline-offset-2"
                >
                  <AnimatedCLogo
                    size={38}
                    rotationDuration={14}
                    scaleDuration={3}
                    arcStartDeg={114}
                    arcEndDeg={246}
                    maskBlur={16}
                    className="shrink-0"
                  />
                </Link>
              }
            />
            <TooltipPopup side="bottom">Coridawn Home</TooltipPopup>
          </Tooltip>
        </div>

        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                aria-label="Open navigation menu"
                size="icon"
                variant="tertiary"
                onClick={() => setMobileDrawerOpen(true)}
                className="ml-2 size-8 shrink-0 rounded-full text-muted-foreground hover:bg-fill-secondary hover:text-foreground lg:hidden"
              >
                <PanelLeftIcon aria-hidden="true" />
              </Button>
            }
          />
          <TooltipPopup side="bottom">Open navigation</TooltipPopup>
        </Tooltip>

        {!isSettingsMode &&
          !isFocusLayout &&
          activeModuleId !== null &&
          !isSecondaryVisible && (
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    aria-label="Show module sidebar"
                    data-secondary-expand="true"
                    size="icon"
                    variant="tertiary"
                    onClick={() => toggleSecondary()}
                    className="hidden size-8 shrink-0 rounded-lg text-muted-foreground hover:bg-surface-hover hover:text-foreground lg:inline-flex"
                  />
                }
              >
                <PanelLeftIcon className="size-4" aria-hidden="true" />
              </TooltipTrigger>
              <TooltipPopup>Show section menu (])</TooltipPopup>
            </Tooltip>
          )}

        <CompanySwitcherPopover initialTenant={initialTenant} mode="topbar" />

        <span
          data-testid="topbar-fy-chip"
          className="hidden h-7 shrink-0 items-center rounded-full bg-shell-pill-bg px-3 text-xs font-medium whitespace-nowrap text-shell-text-muted tabular-nums sm:inline-flex"
        >
          {fyChipLabel}
        </span>

        <div
          ref={topBar?.setLeftEl}
          data-slot="top-bar-left"
          className={cn(
            "min-w-0 items-center gap-2",
            hasProjectedLeft ? "flex min-w-0" : "hidden",
          )}
        />

        {!hasProjectedLeft && !isHomeRoute && (
          <div className="hidden min-w-0 items-center gap-1 sm:flex">
            <span
              aria-hidden="true"
              className="mx-0.5 h-3.5 w-px shrink-0 bg-border"
            />

            {isNested && parent && (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      aria-label={
                        isAssistantRoute
                          ? "Back to workspace"
                          : `Back to ${parent.label}`
                      }
                      size="icon"
                      variant="tertiary"
                      onClick={() => {
                        if (isAssistantRoute) {
                          const target = hrefFor(assistantBackHref);
                          notifyNavigationStart(target);
                          router.push(target);
                        } else {
                          notifyNavigationStart(hrefFor(parent.href));
                          router.push(hrefFor(parent.href));
                        }
                      }}
                      className="size-7 shrink-0 rounded-full text-muted-foreground hover:bg-surface-hover hover:text-foreground"
                    />
                  }
                >
                  <ChevronLeftIcon className="size-4" aria-hidden="true" />
                </TooltipTrigger>
                <TooltipPopup>
                  {isAssistantRoute
                    ? "Back to workspace"
                    : `Back to ${parent.label}`}
                </TooltipPopup>
              </Tooltip>
            )}

            <nav
              aria-label="Breadcrumb"
              className="flex min-w-0 items-center gap-1.5"
            >
              {parent && !isFocusLayout && (
                <>
                  {parent.siblings && parent.siblings.length > 1 ? (
                    <Menu>
                      <MenuTrigger
                        render={
                          <Button
                            type="button"
                            variant="tertiary"
                            size="sm"
                            className="h-7 gap-1.5 px-2 text-sm font-medium text-muted-foreground hover:text-foreground"
                            aria-label={`${parent.label} section menu`}
                            data-breadcrumb-switcher={parent.id}
                          />
                        }
                      >
                        {activeModuleId && (
                          <ModuleBadgeIcon
                            module={activeModuleId}
                            variant="medallion"
                            surface="none"
                            size="xs"
                          />
                        )}
                        <span className="truncate">{parent.label}</span>
                        <ChevronDownIcon
                          className="shrink-0 text-muted-foreground"
                          aria-hidden="true"
                        />
                      </MenuTrigger>
                      <MenuPopup align="start" sideOffset={6} className="w-52">
                        {parent.siblings.map((sibling) => {
                          const sibHref = hrefFor(resolveEntryHref(sibling));
                          const isCurrent = sibling.id === activeChildId;
                          return (
                            <MenuItem
                              key={sibling.id}
                              onClick={() => {
                                notifyNavigationStart(sibHref);
                                router.push(sibHref);
                              }}
                              className="flex items-center justify-between gap-2"
                            >
                              <span
                                className={cn(
                                  "truncate",
                                  isCurrent && "font-semibold text-foreground",
                                )}
                              >
                                {sibling.title}
                              </span>
                              {isCurrent && (
                                <CheckIcon
                                  className="size-3.5 shrink-0 text-primary"
                                  aria-hidden="true"
                                />
                              )}
                            </MenuItem>
                          );
                        })}
                      </MenuPopup>
                    </Menu>
                  ) : (
                    <Link
                      href={hrefFor(parent.href)}
                      className="inline-flex min-w-0 items-center gap-1.5 truncate text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
                    >
                      {activeModuleId && (
                        <ModuleBadgeIcon
                          module={activeModuleId}
                          variant="medallion"
                          surface="none"
                          size="xs"
                        />
                      )}
                      <span className="truncate">{parent.label}</span>
                    </Link>
                  )}
                  <span
                    aria-hidden="true"
                    className="text-sm text-muted-foreground/60 select-none"
                  >
                    /
                  </span>
                </>
              )}

              {(!parent || isFocusLayout) && activeModuleId && (
                <ModuleBadgeIcon
                  module={activeModuleId}
                  variant="medallion"
                  surface="none"
                  size="xs"
                />
              )}
              <span
                data-breadcrumb-current=""
                className="truncate text-sm font-semibold leading-none text-foreground"
              >
                {title}
              </span>
            </nav>
          </div>
        )}
      </div>

      {/* Center: Global Search pill yielding cleanly to ContextualSaveBar when active */}
      <div
        className={cn(
          "flex h-full min-w-0 items-center justify-center px-1",
          topBar?.isSaveBarActive
            ? "flex-1"
            : "w-full min-w-36 max-w-88 shrink",
        )}
      >
        <div
          ref={topBar?.setCenterEl}
          data-slot="top-bar-center"
          className={cn(
            "pointer-events-none flex min-w-0 items-center justify-center",
            topBar?.isSaveBarActive ? "flex-1" : "hidden",
          )}
        />

        {!topBar?.isSaveBarActive && (
          <Button
            type="button"
            variant="tertiary"
            shape="pill"
            data-global-search-pill="true"
            aria-label="Search vouchers, ledgers, GSTIN (Ctrl K)"
            onClick={() => setCommandOpen(true)}
            className="h-9 w-full justify-between gap-3 bg-shell-search-bg px-3.5 text-left text-xs font-normal text-muted-foreground shadow-100 hover:bg-shell-search-hover-bg hover:text-foreground [&>span]:w-full [&>span]:justify-between"
          >
            <span className="flex min-w-0 items-center gap-2 truncate">
              <SearchIcon
                className="size-4 shrink-0 text-shell-text-muted"
                aria-hidden="true"
              />
              <span className="truncate">Search books, parties, items...</span>
            </span>
            <Kbd className="hidden shrink-0 sm:inline-flex">Ctrl K</Kbd>
          </Button>
        )}
      </div>

      {/* Right: Page action slot + Mode switcher + Alerts + Settings + Plan chip + Scout + User */}
      <div className="flex shrink-0 items-center justify-end gap-1.5">
        <div
          ref={topBar?.setRightEl}
          data-slot="top-bar-right"
          className="flex shrink-0 flex-nowrap items-center justify-end gap-1.5"
        />

        <WorkspaceModeSwitcher className="max-sm:hidden" />

        <ScannerIndicator
          className={
            topBar?.isSaveBarActive ? "max-xl:hidden" : "max-2xl:hidden"
          }
        />

        <DemoHeaderControls
          isDemo={isDemo}
          currentUserId={currentUserId}
          demoSwitcherAllowed={demoSwitcherAllowed}
          className={topBar?.isSaveBarActive ? "max-2xl:hidden" : undefined}
        />

        {billingChip && (
          <Tooltip>
            <TooltipTrigger
              render={
                <Link
                  href={billingChip.href}
                  data-testid="topbar-billing-chip"
                  className={cn(
                    "hidden h-8 shrink-0 items-center rounded-full px-2.5 text-xs font-medium whitespace-nowrap transition-colors duration-fast xl:inline-flex focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-ring focus-visible:-outline-offset-1",
                    billingChip.tone === "critical"
                      ? "bg-destructive/10 text-destructive hover:bg-destructive/15"
                      : billingChip.tone === "warning"
                        ? "bg-warning/15 text-warning-foreground hover:bg-warning/20"
                        : billingChip.tone === "trial"
                          ? "bg-sky-container text-sky-container-foreground hover:bg-sky-container-hover"
                          : "bg-shell-pill-bg text-muted-foreground hover:bg-shell-pill-hover-bg hover:text-foreground",
                  )}
                >
                  {billingChip.label}
                </Link>
              }
            />
            <TooltipPopup side="bottom" sideOffset={6}>
              {billingChip.tone === "trial"
                ? "View trial status & subscription plans"
                : "View plan & billing settings"}
            </TooltipPopup>
          </Tooltip>
        )}

        <BookmarksPopover mode="topbar" />

        <AlertsPopover
          side="bottom"
          triggerClassName="size-8 rounded-full text-muted-foreground hover:bg-surface-hover hover:text-foreground"
        />

        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                aria-label="Settings"
                data-topbar-settings="true"
                size="icon"
                variant="tertiary"
                render={<Link href={hrefFor("/settings")} />}
                className={cn(
                  "hidden size-8 shrink-0 rounded-full text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground sm:inline-flex",
                  isSettingsMode &&
                    "bg-primary-subtle text-primary-subtle-foreground",
                )}
              >
                <SettingsIcon className="size-4" aria-hidden="true" />
              </Button>
            }
          />
          <TooltipPopup side="bottom" sideOffset={6}>
            Settings
          </TooltipPopup>
        </Tooltip>

        {!isAssistantRoute && (
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  aria-label="AI assistant"
                  data-ai-trigger=""
                  size="icon"
                  variant="tertiary"
                  onClick={() => setOpen(!open)}
                  className={cn(
                    "size-8 shrink-0 rounded-full text-muted-foreground transition-colors hover:bg-fill-secondary hover:text-foreground",
                    open && "bg-ai/10 text-ai hover:bg-ai/15",
                  )}
                >
                  <SparklesIcon
                    aria-hidden="true"
                    className={cn(
                      "size-4",
                      open ? "text-ai" : "text-foreground",
                    )}
                  />
                </Button>
              }
            />
            <TooltipPopup side="bottom" sideOffset={6}>
              {open
                ? "Close Scout assistant (Ctrl+J)"
                : "Ask Scout assistant (Ctrl+J)"}
            </TooltipPopup>
          </Tooltip>
        )}

        <UserMenuPopover mode="topbar" />
      </div>
    </header>
  );
}
