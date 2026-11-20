"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  getSecondaryNav,
  getSidebarChildren,
  getSidebarMainEntries,
  isNavEntryActive,
  isSecondaryParent,
  resolveParentRenderMode,
  type NavEntry,
} from "@/config/nav-manifest";
import type { Tenant } from "@/lib/tenant-context";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@indisoftpro/ui/components/ui/popover";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "@indisoftpro/ui/components/ui/tooltip";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  CornerDownRightIcon,
  PanelLeftIcon,
  SearchIcon,
  SettingsIcon,
  SlidersIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";
import { getNavIcon } from "./nav-icons";
import { useShell } from "./shell-context";
import { AlertsPopover } from "./popovers/alerts-popover";
import { CompanySwitcherPopover } from "./popovers/company-switcher-popover";
import { Kbd } from "@indisoftpro/ui/components/ui/kbd";

function RailFlyoutItem({
  entry,
  childrenEntries,
  isActive,
  pathname,
  searchParams,
}: {
  entry: NavEntry;
  childrenEntries: NavEntry[];
  isActive: boolean;
  pathname: string;
  searchParams: { type: string | null; side: string | null };
}) {
  const [open, setOpen] = React.useState(false);
  const openTimerRef = React.useRef<number | null>(null);
  const closeTimerRef = React.useRef<number | null>(null);
  const Icon = getNavIcon(entry.icon);

  const clearTimers = () => {
    if (openTimerRef.current) window.clearTimeout(openTimerRef.current);
    if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
  };

  const handleEnter = () => {
    clearTimers();
    openTimerRef.current = window.setTimeout(() => setOpen(true), 120);
  };

  const handleLeave = () => {
    clearTimers();
    closeTimerRef.current = window.setTimeout(() => setOpen(false), 200);
  };

  React.useEffect(() => () => clearTimers(), []);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Link
            href={entry.href ?? "/"}
            aria-label={entry.title}
            aria-current={isActive ? "page" : undefined}
            aria-expanded={open}
            onMouseEnter={handleEnter}
            onMouseLeave={handleLeave}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight") {
                e.preventDefault();
                setOpen(true);
              } else if (e.key === "Escape") {
                setOpen(false);
              }
            }}
            className={cn(
              "mx-auto flex h-7.5 w-8 items-center justify-center rounded-nav transition-colors duration-fast focus-visible:outline-none",
              isActive
                ? "shell-nav-active text-white"
                : "text-shell-text hover:bg-shell-nav-hover-bg hover:text-white",
            )}
          />
        }
      >
        <Icon className="size-4 shrink-0" aria-hidden={true} />
      </PopoverTrigger>
      <PopoverContent
        side="right"
        align="start"
        sideOffset={16}
        onMouseEnter={handleEnter}
        onMouseLeave={handleLeave}
        className="w-52 rounded-xl border border-shell-border bg-shell-bg p-1.5 text-shell-text shadow-dialog"
      >
        <div className="px-2.5 py-1.5 text-xs font-semibold text-white">
          {entry.title}
        </div>
        <div className="flex flex-col gap-0.5">
          {childrenEntries.map((child) => {
            const childActive = isNavEntryActive(child, pathname, searchParams);
            return (
              <Link
                key={child.id}
                href={child.href ?? "/"}
                onClick={() => setOpen(false)}
                aria-current={childActive ? "page" : undefined}
                className={cn(
                  "flex h-8 items-center rounded-lg px-2.5 text-sm transition-colors duration-fast focus-visible:outline-none",
                  childActive
                    ? "shell-nav-active font-semibold text-white"
                    : "text-shell-text hover:bg-shell-nav-hover-bg hover:text-white",
                )}
              >
                {child.title}
              </Link>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function RailTooltipLink({
  entry,
  isActive,
}: {
  entry: NavEntry;
  isActive: boolean;
}) {
  const Icon = getNavIcon(entry.icon);
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Link
            href={entry.href ?? "/"}
            aria-label={entry.title}
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "mx-auto flex h-7.5 w-8 items-center justify-center rounded-nav transition-colors duration-fast focus-visible:outline-none",
              isActive
                ? "shell-nav-active text-white"
                : "text-shell-text hover:bg-shell-nav-hover-bg hover:text-white",
            )}
          />
        }
      >
        <Icon className="size-4 shrink-0" aria-hidden={true} />
      </TooltipTrigger>
      <TooltipPopup side="right" sideOffset={16}>
        {entry.title}
      </TooltipPopup>
    </Tooltip>
  );
}

export function PrimarySidebar({
  initialTenant,
  forceExpanded = false,
}: {
  initialTenant?: Tenant | null;
  forceExpanded?: boolean;
}) {
  const pathname = usePathname() || "/";
  const rawSearchParams = useSearchParams();
  const searchParams = React.useMemo(
    () => ({
      type: rawSearchParams?.get("type") ?? null,
      side: rawSearchParams?.get("side") ?? null,
    }),
    [rawSearchParams],
  );

  const {
    isRail: shellIsRail,
    isSettingsMode,
    hideAdvanced,
    toggleCollapsed,
    toggleHideAdvanced,
    setCommandOpen,
    activeSectionId,
    isSecondaryVisible,
    drilldownSectionId,
    setDrilldownSectionId,
    setMobileDrawerOpen,
  } = useShell();

  const isRail = forceExpanded ? false : shellIsRail;

  const mainEntries = React.useMemo(() => getSidebarMainEntries(), []);

  // Track manually toggled expandable inline parents (e.g. Inventory)
  const [expandedParents, setExpandedParents] = React.useState<
    Record<string, boolean>
  >({});

  const activeParentIds = React.useMemo(() => {
    const active = new Set<string>();
    for (const entry of mainEntries) {
      const children = getSidebarChildren(entry.id);
      if (children.some((c) => isNavEntryActive(c, pathname, searchParams))) {
        active.add(entry.id);
      }
    }
    return active;
  }, [mainEntries, pathname, searchParams]);

  const toggleParent = (id: string) => {
    setExpandedParents((prev) => {
      const currentlyOpen = prev[id] ?? activeParentIds.has(id);
      return { ...prev, [id]: !currentlyOpen };
    });
  };

  // Detect macOS for ⌘K vs Ctrl K (hydrated safely to avoid SSR mismatch)
  const [isMac, setIsMac] = React.useState(false);
  React.useEffect(() => {
    if (typeof navigator !== "undefined") {
      const navAny = navigator as unknown as {
        userAgentData?: { platform?: string };
      };
      setIsMac(
        /Mac|iPhone|iPad/i.test(
          navAny.userAgentData?.platform ||
            navigator.platform ||
            navigator.userAgent,
        ),
      );
    }
  }, []);

  // Scroll fade mask tracking
  const scrollRef = React.useRef<HTMLDivElement | null>(null);
  const [fadeTop, setFadeTop] = React.useState(false);
  const [fadeBottom, setFadeBottom] = React.useState(false);

  const updateScrollFades = React.useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    setFadeTop(el.scrollTop > 4);
    setFadeBottom(el.scrollTop + el.clientHeight < el.scrollHeight - 4);
  }, []);

  React.useEffect(() => {
    updateScrollFades();
    const el = scrollRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(updateScrollFades);
    ro.observe(el);
    return () => ro.disconnect();
  }, [updateScrollFades, isRail, hideAdvanced, expandedParents, drilldownSectionId]);

  // Mobile drawer drilldown mode
  const isMobileDrilldown = forceExpanded && drilldownSectionId !== null;
  const drilldownParent = React.useMemo(
    () =>
      drilldownSectionId
        ? mainEntries.find((e) => e.id === drilldownSectionId)
        : null,
    [mainEntries, drilldownSectionId],
  );
  const drilldownNav = React.useMemo(
    () =>
      drilldownSectionId
        ? getSecondaryNav(drilldownSectionId, { hideAdvanced })
        : null,
    [drilldownSectionId, hideAdvanced],
  );
  const drilldownGroups = drilldownNav?.groups ?? [];

  const renderExpandedRow = (entry: NavEntry) => {
    const Icon = getNavIcon(entry.icon);
    const renderMode = resolveParentRenderMode(entry, { hideAdvanced });
    const children = getSidebarChildren(entry.id);

    // 1. Secondary Parent (Sales, Purchases, Accounting)
    if (renderMode.mode === "secondary" || isSecondaryParent(entry)) {
      const isActive =
        activeSectionId === entry.id ||
        isNavEntryActive(entry, pathname, searchParams) ||
        children.some((c) => isNavEntryActive(c, pathname, searchParams));

      // In mobile drawer: clicking enters the drill-down view
      if (forceExpanded) {
        return (
          <Button
            key={entry.id}
            type="button"
            variant="ghost"
            onClick={() => setDrilldownSectionId(entry.id)}
            className={cn(
              "flex h-nav-row w-full items-center justify-between rounded-nav px-2.5 text-label font-normal transition-colors duration-fast focus-visible:outline-none",
              isActive
                ? "shell-nav-active font-semibold text-white"
                : "font-medium text-shell-text hover:bg-shell-nav-hover-bg hover:text-white",
            )}
          >
            <div className="flex min-w-0 items-center gap-2">
              <Icon
                className={cn(
                  "size-4 shrink-0",
                  isActive ? "text-white" : "text-shell-text",
                )}
                aria-hidden={true}
              />
              <span className="truncate">{entry.title}</span>
            </div>
            <ChevronRightIcon
              className="size-3.5 shrink-0 text-shell-text-muted/60"
              aria-hidden={true}
            />
          </Button>
        );
      }

      // Desktop expanded mode: navigates to landing child, right chevron signals secondary pane
      return (
        <Link
          key={entry.id}
          href={entry.href ?? "/"}
          aria-current={isActive ? "page" : undefined}
          aria-controls={`section-nav-${entry.id}`}
          aria-expanded={isSecondaryVisible && activeSectionId === entry.id}
          className={cn(
            "flex h-nav-row items-center gap-2 rounded-nav px-2.5 text-label whitespace-nowrap overflow-hidden transition-colors duration-fast focus-visible:outline-none",
            isActive
              ? "shell-nav-active font-semibold text-white"
              : "font-medium text-shell-text hover:bg-shell-nav-hover-bg hover:text-white",
          )}
        >
          <Icon
            className={cn(
              "size-4 shrink-0",
              isActive ? "text-white" : "text-shell-text",
            )}
            aria-hidden={true}
          />
          <span className="truncate flex-1">{entry.title}</span>
          <ChevronRightIcon
            className={cn(
              "size-3.5 shrink-0 transition-colors",
              isActive ? "text-white/80" : "text-shell-text-muted/60",
            )}
            aria-hidden={true}
          />
        </Link>
      );
    }

    // 2. Inline Accordion Parent (Inventory)
    if (renderMode.mode === "inline") {
      const childActive = children.some((c) =>
        isNavEntryActive(c, pathname, searchParams),
      );
      const isParentOpen = expandedParents[entry.id] ?? childActive;

      return (
        <div key={entry.id} className="flex flex-col">
          <div
            className={cn(
              "group/parent flex h-nav-row items-center rounded-nav pr-1.5 transition-colors duration-fast",
              childActive
                ? "shell-nav-active text-white"
                : "text-shell-text hover:bg-shell-nav-hover-bg hover:text-white",
            )}
          >
            <Link
              href={entry.href ?? "/"}
              onClick={() => {
                if (!isParentOpen) {
                  setExpandedParents((prev) => ({ ...prev, [entry.id]: true }));
                }
                if (forceExpanded) {
                  setMobileDrawerOpen(false);
                }
              }}
              aria-current={childActive ? "page" : undefined}
              className="flex min-w-0 flex-1 items-center gap-2 px-2.5 h-full text-label whitespace-nowrap overflow-hidden focus-visible:outline-none rounded-nav"
            >
              <Icon
                className={cn(
                  "size-4 shrink-0",
                  childActive ? "text-white" : "text-shell-text",
                )}
                aria-hidden={true}
              />
              <span
                className={cn(
                  "truncate",
                  childActive ? "font-semibold text-white" : "font-medium",
                )}
              >
                {entry.title}
              </span>
            </Link>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={
                isParentOpen ? `Collapse ${entry.title}` : `Expand ${entry.title}`
              }
              aria-expanded={isParentOpen}
              aria-controls={`nav-sub-${entry.id}`}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                toggleParent(entry.id);
              }}
              className={cn(
                "size-6 shrink-0 rounded-full bg-transparent! p-0 text-shell-text-muted duration-fast hover:text-white",
                isParentOpen && "text-white",
              )}
            >
              <ChevronRightIcon
                aria-hidden={true}
                className={cn(
                  "size-3.5 transition-transform duration-base ease-standard",
                  isParentOpen && "rotate-90",
                )}
              />
            </Button>
          </div>

          {/* CSS Grid height transition */}
          <div
            id={`nav-sub-${entry.id}`}
            className={cn(
              "grid transition-[grid-template-rows] duration-base ease-standard",
              isParentOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
            )}
          >
            <div className="min-h-0 overflow-hidden">
              <div className="flex flex-col gap-nav-gap py-0.5">
                {children.map((child, idx) => {
                  const isChildActive = isNavEntryActive(
                    child,
                    pathname,
                    searchParams,
                  );
                  return (
                    <Link
                      key={child.id}
                      href={child.href ?? "/"}
                      onClick={() => {
                        if (forceExpanded) setMobileDrawerOpen(false);
                      }}
                      aria-current={isChildActive ? "page" : undefined}
                      style={{
                        transitionDelay: isParentOpen
                          ? `${Math.min(idx, 5) * 20}ms`
                          : "0ms",
                      }}
                      className={cn(
                        "flex h-nav-sub-row items-center rounded-nav pl-4 pr-2.5 text-sm whitespace-nowrap overflow-hidden transition-[color,background-color,opacity,transform] duration-fast focus-visible:outline-none",
                        isParentOpen
                          ? "translate-y-0 opacity-100"
                          : "-translate-y-0.5 opacity-0",
                        isChildActive
                          ? "bg-white/10 font-semibold text-white"
                          : "font-normal text-shell-text hover:bg-shell-nav-hover-bg hover:text-white",
                      )}
                    >
                      <CornerDownRightIcon className="size-3.5 mr-1.5 text-shell-text-muted/60" />
                      <span className="truncate">{child.title}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      );
    }

    // 3. Leaf Entry (Home, Banking, Reports, Automations)
    const selfActive = isNavEntryActive(entry, pathname, searchParams);
    return (
      <Link
        key={entry.id}
        href={entry.href ?? "/"}
        onClick={() => {
          if (forceExpanded) setMobileDrawerOpen(false);
        }}
        aria-current={selfActive ? "page" : undefined}
        className={cn(
          "flex h-nav-row items-center gap-2 rounded-nav px-2.5 text-label whitespace-nowrap overflow-hidden transition-colors duration-fast focus-visible:outline-none",
          selfActive
            ? "shell-nav-active font-semibold text-white"
            : "font-medium text-shell-text hover:bg-shell-nav-hover-bg hover:text-white",
        )}
      >
        <Icon
          className={cn(
            "size-4 shrink-0",
            selfActive ? "text-white" : "text-shell-text",
          )}
          aria-hidden={true}
        />
        <span className="truncate">{entry.title}</span>
      </Link>
    );
  };

  return (
    <aside
      aria-label="Primary navigation"
      data-rail={isRail ? "true" : "false"}
      className={cn(
        "relative flex h-dvh shrink-0 flex-col bg-shell-bg text-shell-text select-none transition-[width] duration-slow ease-standard print:hidden",
        isRail ? "w-nav-rail" : "w-nav",
      )}
    >
      {/* 1. Header: Brand mark + Collapse toggle (or Back button in Mobile drilldown) */}
      {isMobileDrilldown ? (
        <div className="flex shrink-0 items-center justify-between border-b border-shell-border px-3 py-2.5">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setDrilldownSectionId(null)}
            className="h-8 gap-1.5 px-2 text-xs font-medium text-shell-text hover:bg-shell-nav-hover-bg hover:text-white"
          >
            <ChevronLeftIcon className="size-3.5" aria-hidden="true" />
            <span>{drilldownParent?.title ?? "Back"}</span>
          </Button>
        </div>
      ) : (
        <div
          className={cn(
            "flex shrink-0 flex-col gap-3.5 pt-3 pb-2",
            isRail ? "items-center px-2" : "px-3.5",
          )}
        >
          <div
            className={cn(
              "flex items-center",
              isRail ? "justify-center" : "justify-between px-1 -mr-2.5",
            )}
          >
            {isRail ? (
              <div className="group/rail-brand relative flex size-7 items-center justify-center">
                <Link
                  href="/"
                  aria-label="Indisoftpro Home"
                  className={cn(
                    "flex items-center justify-center rounded-lg p-0.5",
                    "transition-[transform,opacity] duration-fast ease-standard",
                    "group-hover/rail-brand:pointer-events-none group-hover/rail-brand:scale-75 group-hover/rail-brand:opacity-0",
                    "group-focus-within/rail-brand:pointer-events-none group-focus-within/rail-brand:scale-75 group-focus-within/rail-brand:opacity-0",
                    "focus-visible:outline-none",
                  )}
                >
                  <span
                    aria-hidden="true"
                    className="flex size-6 shrink-0 items-center justify-center rounded-md bg-lime-400 text-xs font-bold tracking-tight text-neutral-950"
                  >
                    IS
                  </span>
                  <span className="sr-only">Indisoftpro Home</span>
                </Link>

                {!isSettingsMode && (
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          aria-label="Expand sidebar"
                          onClick={toggleCollapsed}
                          className={cn(
                            "pointer-events-none absolute inset-0 m-auto size-7 scale-75 rounded-lg opacity-0",
                            "text-shell-text-muted hover:bg-shell-hover-bg hover:text-white",
                            "transition-[transform,opacity,background-color,color] duration-fast ease-standard",
                            "group-hover/rail-brand:pointer-events-auto group-hover/rail-brand:scale-100 group-hover/rail-brand:opacity-100",
                            "group-focus-within/rail-brand:pointer-events-auto group-focus-within/rail-brand:scale-100 group-focus-within/rail-brand:opacity-100",
                            "focus-visible:pointer-events-auto focus-visible:scale-100 focus-visible:opacity-100",
                          )}
                        />
                      }
                    >
                      <PanelLeftIcon className="size-4.5" aria-hidden="true" />
                    </TooltipTrigger>
                    <TooltipPopup side="right" sideOffset={16}>
                      Expand sidebar <Kbd className="ml-1.5">&#91;</Kbd>
                    </TooltipPopup>
                  </Tooltip>
                )}
              </div>
            ) : (
              <>
                <Link
                  href="/"
                  className="flex items-center gap-2 rounded-lg p-0.5 focus-visible:outline-none"
                >
                  <span
                    aria-hidden="true"
                    className="flex size-6 shrink-0 items-center justify-center rounded-md bg-lime-400 text-xs font-bold tracking-tight text-neutral-950"
                  >
                    IS
                  </span>
                  <span className="sr-only">Indisoftpro Home</span>
                </Link>

                {!isSettingsMode && (
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          aria-label="Collapse sidebar"
                          onClick={toggleCollapsed}
                          className="size-7 rounded-lg text-shell-text-muted transition-colors duration-fast hover:bg-shell-hover-bg hover:text-white"
                        />
                      }
                    >
                      <PanelLeftIcon className="size-4.5" aria-hidden="true" />
                    </TooltipTrigger>
                    <TooltipPopup side="right" sideOffset={16}>
                      Collapse sidebar <Kbd className="ml-1.5">&#91;</Kbd>
                    </TooltipPopup>
                  </Tooltip>
                )}
              </>
            )}
          </div>

          {/* 2. Search pill (or icon in rail) */}
          {isRail ? (
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Search (Ctrl K)"
                    onClick={() => setCommandOpen(true)}
                    className="h-7.5 w-8 rounded-nav text-shell-text transition-colors duration-fast hover:bg-shell-nav-hover-bg hover:text-white"
                  />
                }
              >
                <SearchIcon className="size-4" aria-hidden="true" />
              </TooltipTrigger>
              <TooltipPopup side="right" sideOffset={16}>
                Search{" "}
                <Kbd className="ml-1.5 mr-1" suppressHydrationWarning>
                  {isMac ? "⌘" : "Ctrl"}
                </Kbd>
                <Kbd>K</Kbd>
              </TooltipPopup>
            </Tooltip>
          ) : (
            <Button
              type="button"
              variant="ghost"
              onClick={() => setCommandOpen(true)}
              className="h-7.5 w-full justify-between rounded-nav bg-shell-search-bg pl-2.5 pr-1.5 text-sm font-normal text-shell-text-muted transition-colors duration-fast hover:bg-shell-search-hover-bg"
            >
              <span className="flex items-center gap-2">
                <SearchIcon className="size-3.5 shrink-0" aria-hidden="true" />
                <span>Search</span>
              </span>
              <span
                aria-hidden="true"
                className="text-xs font-medium text-shell-text-muted"
              >
                <Kbd className="ml-1.5 mr-1" suppressHydrationWarning>
                  {isMac ? "⌘" : "Ctrl"}
                </Kbd>
                <Kbd>K</Kbd>
              </span>
            </Button>
          )}
        </div>
      )}

      {/* 3. Scrollable nav region with top/bottom overflow fade masks */}
      <div className="relative flex min-h-0 flex-1 flex-col">
        {fadeTop && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-0 right-0 left-0 z-10 h-5 bg-linear-to-b from-shell-bg to-transparent"
          />
        )}

        <nav
          ref={scrollRef}
          onScroll={updateScrollFades}
          aria-label={isMobileDrilldown ? `${drilldownParent?.title} menu` : "Main menu"}
          className={cn(
            "shell-nav-scroll flex-1 overflow-y-auto overflow-x-hidden py-1",
            isRail ? "px-2" : "px-2.5",
          )}
        >
          {isMobileDrilldown ? (
            /* Mobile drilldown grouped items */
            <div className="flex flex-col gap-4 py-1">
              {drilldownGroups.map((group, groupIdx) => (
                <div
                  key={group.heading ?? String(groupIdx)}
                  className="flex flex-col gap-nav-gap"
                >
                  {group.heading && (
                    <div className="px-2.5 py-1 text-2xs font-semibold uppercase tracking-wider text-shell-text-muted">
                      {group.heading}
                    </div>
                  )}
                  {group.items.map((child) => {
                    const ChildIcon = getNavIcon(child.icon);
                    const childActive = isNavEntryActive(
                      child,
                      pathname,
                      searchParams,
                    );
                    return (
                      <Link
                        key={child.id}
                        href={child.href ?? "/"}
                        onClick={() => {
                          setMobileDrawerOpen(false);
                          setDrilldownSectionId(null);
                        }}
                        aria-current={childActive ? "page" : undefined}
                        className={cn(
                          "flex h-nav-row items-center gap-2 rounded-nav px-2.5 text-label transition-colors duration-fast focus-visible:outline-none",
                          childActive
                            ? "shell-nav-active font-semibold text-white"
                            : "font-medium text-shell-text hover:bg-shell-nav-hover-bg hover:text-white",
                        )}
                      >
                        <ChildIcon
                          className={cn(
                            "size-4 shrink-0",
                            childActive ? "text-white" : "text-shell-text",
                          )}
                          aria-hidden={true}
                        />
                        <span className="truncate">{child.title}</span>
                      </Link>
                    );
                  })}
                </div>
              ))}
            </div>
          ) : (
            /* Main items list */
            <div className="flex flex-col gap-nav-gap">
              {mainEntries.map((entry) => {
                if (!isRail) return renderExpandedRow(entry);

                const children = getSidebarChildren(entry.id);
                const isSecondary = isSecondaryParent(entry);
                const isSectionVisible =
                  isSecondary &&
                  isSecondaryVisible &&
                  activeSectionId === entry.id;

                const isActive =
                  activeSectionId === entry.id ||
                  (children.length > 0
                    ? children.some((c) =>
                        isNavEntryActive(c, pathname, searchParams),
                      )
                    : isNavEntryActive(entry, pathname, searchParams));

                // Secondary parents: if section is visible in secondary sidebar, tooltip only;
                // if collapsed, show flyout so items remain reachable
                if (isSecondary) {
                  if (isSectionVisible) {
                    return (
                      <RailTooltipLink
                        key={entry.id}
                        entry={entry}
                        isActive={isActive}
                      />
                    );
                  }
                  return (
                    <RailFlyoutItem
                      key={entry.id}
                      entry={entry}
                      childrenEntries={children}
                      isActive={isActive}
                      pathname={pathname}
                      searchParams={searchParams}
                    />
                  );
                }

                // Inline parent (Inventory)
                if (children.length > 0) {
                  return (
                    <RailFlyoutItem
                      key={entry.id}
                      entry={entry}
                      childrenEntries={children}
                      isActive={isActive}
                      pathname={pathname}
                      searchParams={searchParams}
                    />
                  );
                }

                // Leaf entry
                return (
                  <RailTooltipLink
                    key={entry.id}
                    entry={entry}
                    isActive={isActive}
                  />
                );
              })}
            </div>
          )}
        </nav>

        {fadeBottom && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-0 bottom-0 left-0 z-10 h-5 bg-linear-to-t from-shell-bg to-transparent"
          />
        )}
      </div>

      {/* 4. Non-scrolling footer + bottom green-lime trial glow */}
      {isRail ? (
        <div className="w-full flex items-center flex-col gap-1.5 px-2 py-2.5">
          <div className="w-full flex shrink-0 flex-col items-center border-t border-shell-border pt-2.5 gap-1">
            <Tooltip>
              <TooltipTrigger
                render={
                  <Link
                    href="/settings/profile"
                    aria-label="Settings"
                    aria-current={isSettingsMode ? "page" : undefined}
                    className={cn(
                      "flex h-7.5 w-8 items-center justify-center transition-colors duration-fast focus-visible:outline-none",
                      isSettingsMode
                        ? "rounded-full bg-white/18 text-white"
                        : "rounded-nav text-shell-text hover:bg-shell-nav-hover-bg hover:text-white",
                    )}
                  />
                }
              >
                <SettingsIcon className="size-4" aria-hidden="true" />
              </TooltipTrigger>
              <TooltipPopup side="right" sideOffset={16}>
                Settings
              </TooltipPopup>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={hideAdvanced ? "Show advanced" : "Hide advanced"}
                    aria-pressed={hideAdvanced}
                    onClick={toggleHideAdvanced}
                    className="h-7.5 w-8 rounded-nav text-shell-text transition-colors duration-fast hover:bg-shell-nav-hover-bg hover:text-white"
                  />
                }
              >
                <SlidersIcon className="size-4" aria-hidden="true" />
              </TooltipTrigger>
              <TooltipPopup side="right" sideOffset={16}>
                {hideAdvanced ? "Show advanced" : "Hide advanced"}
              </TooltipPopup>
            </Tooltip>

            <AlertsPopover side="right" />
            <CompanySwitcherPopover initialTenant={initialTenant} mode="rail" />
          </div>
        </div>
      ) : (
        <div className="shell-trial-glow flex shrink-0 flex-col gap-0.5 px-5 pt-2 pb-3">
          <div className="flex flex-col gap-0.5 -mx-2.5">
            <Link
              href="/settings/profile"
              onClick={() => {
                if (forceExpanded) setMobileDrawerOpen(false);
              }}
              aria-current={isSettingsMode ? "page" : undefined}
              className={cn(
                "flex h-nav-row flex-1 items-center gap-2 rounded-nav px-2.5 text-label font-medium transition-colors duration-fast focus-visible:outline-none",
                isSettingsMode
                  ? "shell-nav-active font-semibold text-white"
                  : "text-shell-text hover:bg-shell-nav-hover-bg hover:text-white",
              )}
            >
              <SettingsIcon className="size-4 shrink-0" aria-hidden="true" />
              <span>Settings</span>
            </Link>

            <Button
              type="button"
              variant="ghost"
              onClick={toggleHideAdvanced}
              aria-pressed={hideAdvanced}
              className="flex h-nav-row w-full items-center justify-start gap-2 rounded-nav px-2.5 text-label font-medium text-shell-text transition-colors duration-fast hover:bg-shell-nav-hover-bg hover:text-white focus-visible:outline-none"
            >
              <SlidersIcon className="size-4 shrink-0" aria-hidden="true" />
              <span>{hideAdvanced ? "Show advanced" : "Hide advanced"}</span>
            </Button>
          </div>

          {/* Company switcher and alerts */}
          <div className="flex items-center justify-between -ml-2.5 -mr-1 gap-nav-gap mt-1">
            <CompanySwitcherPopover
              initialTenant={initialTenant}
              mode="expanded"
            />
            <AlertsPopover side="right" />
          </div>

          <div className="flex items-center justify-center w-full border-t border-white/20 pt-4 mt-2">
            <Link href="/billing/plans" className="w-full">
              <Button
                variant="secondary"
                size="lg"
                className="w-full text-xs truncate"
              >
                Subscribe for ₹20
              </Button>
            </Link>
          </div>
        </div>
      )}
    </aside>
  );
}
