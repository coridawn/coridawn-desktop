"use client";

import * as React from "react";
import NextLink from "next/link";
import type { Tenant } from "@/lib/tenant-context";
import type { BillingSummary } from "@/modules/billing/types";
import { isBillingEnabled } from "@/lib/billing-flag";
import { useCompanyHref, useCompanyPathname } from "@/lib/company-urls";
import {
  APP_MODULE_BY_ID,
  APP_MODULES,
  REPORTS_RAIL_FLYOUT_GROUPS,
  type AppModuleDef,
} from "@/config/app-modules";
import { ModuleBadgeIcon } from "@coridawn/ui";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@coridawn/ui/components/ui/popover";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "@coridawn/ui/components/ui/tooltip";
import {
  ArrowRightIcon,
  ChevronRightIcon,
  NAV_ICONS,
  SettingsIcon,
  SlidersIcon,
  SparklesIcon,
} from "@coridawn/ui/components/ui/icons";
import { cn } from "@coridawn/ui/lib/utils";
import { getNavIcon } from "./nav-icons";
import { AlertsPopover } from "./popovers/alerts-popover";
import { AllAppsPopover } from "./popovers/all-apps-popover";
import { BookmarksPopover } from "./popovers/bookmarks-popover";
import { CompanySwitcherPopover } from "./popovers/company-switcher-popover";
import { CreateMenuPopover } from "./popovers/create-menu-popover";
import { UserMenuPopover } from "./popovers/user-menu-popover";
import { useShell } from "./shell-context";

function Link({
  prefetch = false,
  ...props
}: React.ComponentProps<typeof NextLink>) {
  return <NextLink prefetch={prefetch} {...props} />;
}

const FLYOUT_OPEN_DELAY_MS = 100;
const FLYOUT_CLOSE_DELAY_MS = 180;

export function shouldShowTrialAurora(
  summary?: BillingSummary | null,
): boolean {
  if (!isBillingEnabled()) return false;
  if (!summary) return false;
  return Boolean(summary.isTrial || summary.isDemo);
}

export function ShellTrialAurora({ className }: { className?: string }) {
  return (
    <div
      data-slot="shell-trial-fluid"
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute inset-0 overflow-hidden",
        className,
      )}
    >
      <span className="shell-trial-blob-1" />
      <span className="shell-trial-blob-2" />
      <span className="shell-trial-blob-3" />
      <span className="shell-trial-blob-4" />
    </div>
  );
}

function RailReportsItem({
  isActive,
  suppressFlyout,
  onNavigate,
}: {
  isActive: boolean;
  suppressFlyout: boolean;
  onNavigate: (href: string) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const hrefFor = useCompanyHref();
  const pathname = useCompanyPathname();
  const openTimerRef = React.useRef<number | null>(null);
  const closeTimerRef = React.useRef<number | null>(null);
  const reportsHref = hrefFor("/reports");
  const ReportsIcon = NAV_ICONS.reports;

  const clearTimers = React.useCallback(() => {
    if (openTimerRef.current !== null) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  React.useEffect(() => clearTimers, [clearTimers]);
  React.useEffect(() => {
    if (suppressFlyout) setOpen(false);
  }, [suppressFlyout]);

  const scheduleOpen = () => {
    if (suppressFlyout) return;
    clearTimers();
    openTimerRef.current = window.setTimeout(
      () => setOpen(true),
      FLYOUT_OPEN_DELAY_MS,
    );
  };

  const scheduleClose = () => {
    clearTimers();
    closeTimerRef.current = window.setTimeout(
      () => setOpen(false),
      FLYOUT_CLOSE_DELAY_MS,
    );
  };

  const triggerLink = (
    <Link
      href={reportsHref}
      data-rail-item="reports"
      data-nav-parent="reports"
      aria-label="Reports"
      aria-current={isActive ? "page" : undefined}
      onClick={() => {
        clearTimers();
        setOpen(false);
        onNavigate(reportsHref);
      }}
      onMouseEnter={scheduleOpen}
      onMouseLeave={scheduleClose}
      className={cn(
        "group relative flex w-full flex-col items-center justify-center gap-1 px-0 py-1 text-center transition-colors duration-fast focus-visible:outline-none",
        isActive
          ? "text-primary-subtle-foreground"
          : "text-shell-text hover:text-chrome-fg",
      )}
    >
      <span
        data-rail-icon-slot="true"
        className={cn(
          "flex h-9 w-11 items-center justify-center rounded-xl transition-colors duration-fast group-focus-visible:outline-solid group-focus-visible:outline-2 group-focus-visible:outline-ring group-focus-visible:-outline-offset-2",
          isActive
            ? "bg-primary-subtle text-primary-subtle-foreground"
            : "bg-transparent text-shell-text group-hover:bg-shell-nav-hover-bg group-hover:text-chrome-fg group-active:bg-primary-subtle group-active:text-primary-subtle-foreground group-focus-visible:bg-shell-nav-hover-bg group-focus-visible:text-chrome-fg",
        )}
      >
        <ReportsIcon className="size-5 shrink-0" aria-hidden={true} />
      </span>
      <span
        className={cn(
          "max-w-full whitespace-nowrap text-rail-label",
          isActive
            ? "font-semibold text-primary-subtle-foreground"
            : "font-medium",
        )}
      >
        Reports
      </span>
    </Link>
  );

  if (suppressFlyout) {
    return (
      <Tooltip>
        <TooltipTrigger render={triggerLink} />
        <TooltipPopup side="right" sideOffset={10}>
          Reports
        </TooltipPopup>
      </Tooltip>
    );
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger nativeButton={false} render={triggerLink} />
      <PopoverContent
        side="right"
        align="start"
        sideOffset={10}
        collisionPadding={16}
        data-rail-flyout="reports"
        onMouseEnter={clearTimers}
        onMouseLeave={scheduleClose}
        className="w-108 max-w-none overflow-hidden rounded-2xl bg-surface p-0 text-foreground shadow-dialog"
      >
        <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
          <span className="flex min-w-0 items-center gap-2">
            <ModuleBadgeIcon
              module="reports"
              variant="medallion"
              surface="none"
              size="xs"
            />
            <span className="truncate text-sm font-semibold text-foreground">
              Reports
            </span>
          </span>
          <Link
            href={reportsHref}
            onClick={() => {
              setOpen(false);
              onNavigate(reportsHref);
            }}
            className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
          >
            <span>All reports</span>
            <ArrowRightIcon className="size-3 shrink-0" aria-hidden="true" />
          </Link>
        </div>

        <div className="grid max-h-96 grid-cols-2 gap-x-5 gap-y-3 overflow-y-auto p-3">
          {REPORTS_RAIL_FLYOUT_GROUPS.map((grp) => (
            <div key={grp.id} className="flex flex-col gap-0.5">
              {grp.heading && (
                <div className="px-2 pb-1 text-xs font-semibold text-muted-foreground select-none">
                  {grp.heading}
                </div>
              )}
              {grp.items.map((item) => {
                const Icon = getNavIcon(item.icon);
                const clean = item.href.split(/[?#]/)[0] || "/";
                const active = pathname === clean;
                const dest = hrefFor(item.href);
                return (
                  <Link
                    key={item.id}
                    href={dest}
                    onClick={() => {
                      setOpen(false);
                      onNavigate(dest);
                    }}
                    className={cn(
                      "group flex h-8 shrink-0 items-center gap-2 rounded-lg px-2 text-sm font-medium transition-colors duration-fast focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-ring focus-visible:-outline-offset-1",
                      active
                        ? "bg-primary-subtle text-primary"
                        : "text-foreground hover:bg-surface-hover",
                    )}
                  >
                    <Icon
                      className={cn(
                        "size-4 shrink-0 transition-colors",
                        active
                          ? "text-primary"
                          : "text-muted-foreground group-hover:text-foreground",
                      )}
                      aria-hidden={true}
                    />
                    <span className="truncate">{item.title}</span>
                  </Link>
                );
              })}
            </div>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function RailPinnedModuleItem({
  mod,
  isActive,
  suppressFlyout,
  onNavigate,
}: {
  mod: AppModuleDef;
  isActive: boolean;
  suppressFlyout: boolean;
  onNavigate: (href: string) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const hrefFor = useCompanyHref();
  const pathname = useCompanyPathname();
  const openTimerRef = React.useRef<number | null>(null);
  const closeTimerRef = React.useRef<number | null>(null);
  const overviewHref = hrefFor(mod.overviewHref);

  const clearTimers = React.useCallback(() => {
    if (openTimerRef.current !== null) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  React.useEffect(() => clearTimers, [clearTimers]);
  React.useEffect(() => {
    if (suppressFlyout) setOpen(false);
  }, [suppressFlyout]);

  const scheduleOpen = () => {
    if (suppressFlyout) return;
    clearTimers();
    openTimerRef.current = window.setTimeout(
      () => setOpen(true),
      FLYOUT_OPEN_DELAY_MS,
    );
  };

  const scheduleClose = () => {
    clearTimers();
    closeTimerRef.current = window.setTimeout(
      () => setOpen(false),
      FLYOUT_CLOSE_DELAY_MS,
    );
  };

  const triggerLink = (
    <Link
      href={overviewHref}
      data-rail-pinned-item={mod.id}
      data-nav-parent={mod.id}
      aria-label={mod.title}
      aria-current={isActive ? "page" : undefined}
      onClick={() => {
        clearTimers();
        setOpen(false);
        onNavigate(overviewHref);
      }}
      onMouseEnter={scheduleOpen}
      onMouseLeave={scheduleClose}
      className={cn(
        "group relative flex w-full flex-col items-center justify-center gap-0.5 px-0 py-0.5 text-center transition-colors duration-fast focus-visible:outline-none",
        isActive
          ? "text-primary-subtle-foreground"
          : "text-shell-text hover:text-chrome-fg",
      )}
    >
      <span
        data-rail-icon-slot="true"
        className={cn(
          "flex h-9 w-11 items-center justify-center rounded-xl transition-colors duration-fast group-focus-visible:outline-solid group-focus-visible:outline-2 group-focus-visible:outline-ring group-focus-visible:-outline-offset-2",
          isActive
            ? "bg-card shadow-100"
            : "bg-transparent group-hover:bg-card/70 group-active:bg-card group-focus-visible:bg-card/85",
        )}
      >
        <ModuleBadgeIcon
          module={mod.id}
          variant="rail"
          surface="none"
          size="md"
          active={isActive}
        />
      </span>
      <span
        className={cn(
          "max-w-full whitespace-nowrap text-rail-label",
          isActive
            ? "font-semibold text-primary-subtle-foreground"
            : "font-medium",
        )}
      >
        {mod.shortLabel}
      </span>
    </Link>
  );

  if (suppressFlyout) {
    return (
      <Tooltip>
        <TooltipTrigger render={triggerLink} />
        <TooltipPopup side="right" sideOffset={10}>
          {mod.title}
        </TooltipPopup>
      </Tooltip>
    );
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger nativeButton={false} render={triggerLink} />
      <PopoverContent
        side="right"
        align="start"
        sideOffset={10}
        collisionPadding={16}
        data-rail-flyout={mod.id}
        onMouseEnter={clearTimers}
        onMouseLeave={scheduleClose}
        className="w-64 max-w-none overflow-hidden rounded-2xl bg-surface p-0 text-foreground shadow-dialog"
      >
        <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-2.5">
          <span className="flex min-w-0 items-center gap-2">
            <ModuleBadgeIcon
              module={mod.id}
              variant="medallion"
              surface="none"
              size="xs"
            />
            <span className="truncate text-sm font-semibold text-foreground">
              {mod.title}
            </span>
          </span>
          <Link
            href={overviewHref}
            onClick={() => {
              setOpen(false);
              onNavigate(overviewHref);
            }}
            className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-primary hover:underline"
          >
            <span>Open</span>
            <ArrowRightIcon className="size-3 shrink-0" aria-hidden="true" />
          </Link>
        </div>

        <div className="flex max-h-96 flex-col gap-3 overflow-y-auto p-2.5">
          {mod.groups.map((grp) => (
            <div key={grp.id} className="flex flex-col gap-0.5">
              {mod.groups.length > 1 && grp.heading && (
                <div className="px-2 pb-0.5 text-xs font-semibold text-muted-foreground select-none">
                  {grp.heading}
                </div>
              )}
              {grp.items.map((item) => {
                const Icon = getNavIcon(item.icon);
                const clean = item.href.split(/[?#]/)[0] || "/";
                const active = pathname === clean;
                const dest = hrefFor(item.href);
                return (
                  <Link
                    key={item.id}
                    href={dest}
                    onClick={() => {
                      setOpen(false);
                      onNavigate(dest);
                    }}
                    className={cn(
                      "group flex h-8 shrink-0 items-center gap-2 rounded-lg px-2 text-sm font-medium transition-colors duration-fast focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-ring focus-visible:-outline-offset-1",
                      active
                        ? "bg-primary-subtle text-primary"
                        : "text-foreground hover:bg-surface-hover",
                    )}
                  >
                    <Icon
                      className={cn(
                        "size-4 shrink-0 transition-colors",
                        active
                          ? "text-primary"
                          : "text-muted-foreground group-hover:text-foreground",
                      )}
                      aria-hidden={true}
                    />
                    <span className="truncate">{item.title}</span>
                  </Link>
                );
              })}
            </div>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

export function PrimarySidebar({
  initialTenant,
  initialBillingSummary: _initialBillingSummary,
  forceExpanded = false,
}: {
  initialTenant?: Tenant | null;
  initialBillingSummary?: BillingSummary | null;
  forceRail?: boolean;
  forceExpanded?: boolean;
  renderLocalAurora?: boolean;
  transparentCanvas?: boolean;
}) {
  const pathname = useCompanyPathname();
  const hrefFor = useCompanyHref(initialTenant?.handle);
  const {
    activeModuleId,
    isSettingsMode,
    isSecondaryVisible,
    pinnedModules,
    hideAdvanced,
    setCustomizeOpen,
    setMobileDrawerOpen,
    notifyNavigationStart,
  } = useShell();

  const isHomeActive =
    !isSettingsMode &&
    activeModuleId === null &&
    (pathname === "/" || pathname === "/dashboard");

  const pinnedDefs = React.useMemo(
    () =>
      pinnedModules
        .map((id) => APP_MODULE_BY_ID.get(id))
        .filter((m): m is AppModuleDef => Boolean(m)),
    [pinnedModules],
  );

  // Mobile drawer layout (<1024px)
  if (forceExpanded) {
    return (
      <aside
        aria-label="Primary navigation drawer"
        data-testid="primary-sidebar-drawer"
        className="flex h-dvh w-full flex-col justify-between overflow-hidden bg-shell-bg p-3 text-shell-text"
      >
        <div className="flex items-center justify-between gap-2 border-b border-shell-border pb-3">
          <CompanySwitcherPopover
            initialTenant={initialTenant}
            mode="expanded"
            className="max-w-full flex-1"
          />
        </div>

        <div className="mt-3 flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pr-1">
          <CreateMenuPopover
            isRail={false}
            hideAdvanced={hideAdvanced}
            onSelect={() => setMobileDrawerOpen(false)}
          />

          <div className="flex flex-col gap-0.5">
            <BookmarksPopover
              isRail={false}
              onSelect={() => setMobileDrawerOpen(false)}
            />
            <Link
              href={hrefFor("/")}
              onClick={() => {
                notifyNavigationStart(hrefFor("/"));
                setMobileDrawerOpen(false);
              }}
              aria-current={isHomeActive ? "page" : undefined}
              className={cn(
                "flex h-9 items-center gap-2.5 rounded-xl px-2.5 text-sm font-medium transition-colors",
                isHomeActive
                  ? "bg-foreground text-background"
                  : "text-shell-text hover:bg-shell-nav-hover-bg hover:text-chrome-fg",
              )}
            >
              <NAV_ICONS.home className="size-4 shrink-0" aria-hidden="true" />
              <span>Home</span>
            </Link>
          </div>

          <div className="flex flex-col gap-1">
            <div className="px-2.5 text-xs font-semibold text-muted-foreground">
              All apps
            </div>
            {APP_MODULES.map((mod) => {
              const isModActive = !isSettingsMode && activeModuleId === mod.id;
              const dest = hrefFor(mod.overviewHref);
              return (
                <Link
                  key={mod.id}
                  href={dest}
                  onClick={() => {
                    notifyNavigationStart(dest);
                    setMobileDrawerOpen(false);
                  }}
                  aria-current={isModActive ? "page" : undefined}
                  className={cn(
                    "flex h-9 items-center justify-between gap-2.5 rounded-xl px-2.5 text-sm font-medium transition-colors",
                    isModActive
                      ? "bg-primary-subtle text-primary"
                      : "text-shell-text hover:bg-shell-nav-hover-bg hover:text-chrome-fg",
                  )}
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <ModuleBadgeIcon
                      module={mod.id}
                      variant="medallion"
                      surface="none"
                      size="sm"
                    />
                    <span className="truncate">{mod.title}</span>
                  </span>
                  <ChevronRightIcon
                    className="size-4 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                </Link>
              );
            })}
          </div>
        </div>

        <div className="mt-3 flex flex-col gap-2 border-t border-shell-border pt-3">
          <div className="flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="tertiary"
              size="sm"
              onClick={() => {
                setMobileDrawerOpen(false);
                setCustomizeOpen(true);
              }}
              className="flex-1 justify-start gap-2 rounded-xl"
            >
              <SlidersIcon className="size-4 shrink-0" aria-hidden="true" />
              <span>Customize</span>
            </Button>
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    variant="tertiary"
                    size="icon"
                    aria-label="Settings"
                    render={
                      <Link
                        href={hrefFor("/settings")}
                        onClick={() => setMobileDrawerOpen(false)}
                      />
                    }
                  >
                    <SettingsIcon className="size-4" aria-hidden="true" />
                  </Button>
                }
              />
              <TooltipPopup side="top">Settings</TooltipPopup>
            </Tooltip>
            <AlertsPopover side="top" />
          </div>
          <UserMenuPopover />
        </div>
      </aside>
    );
  }

  const HomeIcon = NAV_ICONS.home;
  const homeHref = hrefFor("/");

  return (
    <aside
      aria-label="Primary navigation"
      data-testid="primary-sidebar"
      data-rail="true"
      className="relative z-10 flex h-full w-nav-rail shrink-0 flex-col items-center justify-between bg-shell-bg px-1 pt-2 pb-3 text-shell-text select-none"
    >
      {/* Top cluster: Gmail Compose-style New + Home, Apps, Reports + recessed Pinned Dock */}
      <div className="flex w-full min-h-0 flex-1 flex-col items-center gap-1.5 overflow-y-auto overflow-x-hidden scrollbar-none">
        <CreateMenuPopover isRail hideAdvanced={hideAdvanced} />

        <Link
          href={homeHref}
          data-rail-item="home"
          data-nav-parent="home"
          aria-label="Home"
          aria-current={isHomeActive ? "page" : undefined}
          onClick={() => notifyNavigationStart(homeHref)}
          className={cn(
            "group relative flex w-full shrink-0 flex-col items-center justify-center gap-1 px-0 py-1 text-center transition-colors duration-fast focus-visible:outline-none",
            isHomeActive
              ? "text-primary-subtle-foreground"
              : "text-shell-text hover:text-chrome-fg",
          )}
        >
          <span
            data-rail-icon-slot="true"
            className={cn(
              "flex h-9 w-11 items-center justify-center rounded-xl transition-colors duration-fast group-focus-visible:outline-solid group-focus-visible:outline-2 group-focus-visible:outline-ring group-focus-visible:-outline-offset-2",
              isHomeActive
                ? "bg-primary-subtle text-primary-subtle-foreground"
                : "bg-transparent text-shell-text group-hover:bg-shell-nav-hover-bg group-hover:text-chrome-fg group-active:bg-primary-subtle group-active:text-primary-subtle-foreground group-focus-visible:bg-shell-nav-hover-bg group-focus-visible:text-chrome-fg",
            )}
          >
            <HomeIcon className="size-5 shrink-0" aria-hidden={true} />
          </span>
          <span
            className={cn(
              "max-w-full whitespace-nowrap text-rail-label",
              isHomeActive
                ? "font-semibold text-primary-subtle-foreground"
                : "font-medium",
            )}
          >
            Home
          </span>
        </Link>

        <AllAppsPopover
          activeModuleId={isSettingsMode ? null : activeModuleId}
        />

        <RailReportsItem
          isActive={!isSettingsMode && activeModuleId === "reports"}
          suppressFlyout={isSecondaryVisible && activeModuleId === "reports"}
          onNavigate={notifyNavigationStart}
        />

        {/* Symmetrical Recessed Pinned Dock Capsule */}
        <div
          data-rail-pinned-dock="true"
          className="mt-1.5 flex w-full flex-col items-center gap-1 rounded-2xl bg-shell-rail-well px-1.5 py-2"
        >
          <div
            data-rail-pinned-heading="true"
            className="text-3xs font-medium text-shell-text-muted select-none"
          >
            Pinned
          </div>

          <nav
            aria-label="Pinned apps"
            data-rail-pinned="true"
            className="flex w-full flex-col items-center gap-1"
          >
            {pinnedDefs.map((mod) => {
              const isModActive = !isSettingsMode && activeModuleId === mod.id;
              const suppressFlyout =
                isSecondaryVisible && activeModuleId === mod.id;
              return (
                <RailPinnedModuleItem
                  key={mod.id}
                  mod={mod}
                  isActive={isModActive}
                  suppressFlyout={suppressFlyout}
                  onNavigate={notifyNavigationStart}
                />
              );
            })}
          </nav>
        </div>
      </div>

      {/* Bottom utility anchor: Customize */}
      <div className="flex w-full shrink-0 flex-col items-center pt-2">
        <Button
          type="button"
          variant="tertiary"
          aria-label="Customize navigation"
          data-rail-customize="true"
          onClick={() => setCustomizeOpen(true)}
          className="group h-auto w-full rounded-none bg-transparent px-0 py-1 text-center text-shell-text transition-colors duration-fast hover:bg-transparent hover:text-chrome-fg active:bg-transparent data-pressed:bg-transparent data-[popup-open]:bg-transparent focus-visible:outline-none [&>span]:w-full [&>span]:flex-col [&>span]:items-center [&>span]:gap-1"
        >
          <span
            data-rail-icon-slot="true"
            className="flex h-9 w-11 items-center justify-center rounded-xl bg-transparent transition-colors duration-fast group-hover:bg-shell-nav-hover-bg group-hover:text-chrome-fg group-active:bg-primary-subtle group-active:text-primary-subtle-foreground group-focus-visible:bg-shell-nav-hover-bg group-focus-visible:text-chrome-fg group-focus-visible:outline-solid group-focus-visible:outline-2 group-focus-visible:outline-ring group-focus-visible:-outline-offset-2"
          >
            <SlidersIcon className="size-5 shrink-0" aria-hidden="true" />
          </span>
          <span className="max-w-full whitespace-nowrap text-rail-label font-medium">
            Customize
          </span>
        </Button>
      </div>
    </aside>
  );
}

export { SparklesIcon };
