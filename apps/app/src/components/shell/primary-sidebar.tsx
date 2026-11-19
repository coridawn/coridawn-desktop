"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  getSidebarChildren,
  getSidebarMainEntries,
  getSidebarSectionEntries,
  isNavEntryActive,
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
  ChevronDownIcon,
  ChevronRightIcon,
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
              "mx-auto flex size-9 items-center justify-center rounded-[var(--nav-radius)] transition-colors duration-[var(--motion-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40",
              isActive
                ? "shell-nav-active text-white"
                : "text-[var(--shell-text)] hover:bg-[var(--shell-nav-hover-bg)] hover:text-white",
            )}
          />
        }
      >
        <Icon className="size-[18px] shrink-0" aria-hidden={true} />
      </PopoverTrigger>
      <PopoverContent
        side="right"
        align="start"
        sideOffset={8}
        onMouseEnter={handleEnter}
        onMouseLeave={handleLeave}
        className="w-52 rounded-xl border border-[var(--shell-border)] bg-[var(--shell-bg)] p-1.5 text-[var(--shell-text)] shadow-dialog"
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
                  "flex h-8 items-center rounded-lg px-2.5 text-[13px] transition-colors duration-[var(--motion-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40",
                  childActive
                    ? "shell-nav-active font-semibold text-white"
                    : "text-[var(--shell-text)] hover:bg-[var(--shell-nav-hover-bg)] hover:text-white",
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
              "mx-auto flex size-9 items-center justify-center rounded-[var(--nav-radius)] transition-colors duration-[var(--motion-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40",
              isActive
                ? "shell-nav-active text-white"
                : "text-[var(--shell-text)] hover:bg-[var(--shell-nav-hover-bg)] hover:text-white",
            )}
          />
        }
      >
        <Icon className="size-[18px] shrink-0" aria-hidden={true} />
      </TooltipTrigger>
      <TooltipPopup side="right" sideOffset={8}>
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
    openGroups,
    toggleCollapsed,
    toggleHideAdvanced,
    toggleGroup,
    setCommandOpen,
  } = useShell();

  const isRail = forceExpanded ? false : shellIsRail;

  const mainEntries = React.useMemo(() => getSidebarMainEntries(), []);
  const businessEntries = React.useMemo(
    () => getSidebarSectionEntries("business", hideAdvanced),
    [hideAdvanced],
  );
  const booksEntries = React.useMemo(
    () => getSidebarSectionEntries("books", hideAdvanced),
    [hideAdvanced],
  );

  // Track manually toggled expandable parents; active parent auto-expands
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

  // Detect macOS for ⌘K vs Ctrl K
  const [isMac, setIsMac] = React.useState(false);
  React.useEffect(() => {
    if (typeof navigator !== "undefined") {
      setIsMac(/Mac|iPhone|iPad/i.test(navigator.platform));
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
  }, [updateScrollFades, isRail, hideAdvanced, expandedParents, openGroups]);

  const renderExpandedRow = (entry: NavEntry) => {
    const Icon = getNavIcon(entry.icon);
    const children = getSidebarChildren(entry.id);
    const hasChildren = children.length > 0;
    const childActive = hasChildren
      ? children.some((c) => isNavEntryActive(c, pathname, searchParams))
      : false;
    const selfActive = !hasChildren && isNavEntryActive(entry, pathname, searchParams);
    const isParentOpen = expandedParents[entry.id] ?? childActive;

    if (!hasChildren) {
      return (
        <Link
          key={entry.id}
          href={entry.href ?? "/"}
          aria-current={selfActive ? "page" : undefined}
          className={cn(
            "flex h-[var(--nav-row-h)] items-center gap-2.5 rounded-[var(--nav-radius)] px-2.5 text-[14px] whitespace-nowrap overflow-hidden transition-colors duration-[var(--motion-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40",
            selfActive
              ? "shell-nav-active font-semibold text-white"
              : "font-medium text-[var(--shell-text)] hover:bg-[var(--shell-nav-hover-bg)] hover:text-white",
          )}
        >
          <Icon
            className={cn(
              "size-[18px] shrink-0",
              selfActive ? "text-white" : "text-[var(--shell-text)]",
            )}
            aria-hidden={true}
          />
          <span className="truncate">{entry.title}</span>
        </Link>
      );
    }

    return (
      <div key={entry.id} className="flex flex-col">
        <div
          className={cn(
            "group/parent flex h-[var(--nav-row-h)] items-center rounded-[var(--nav-radius)] pr-1.5 transition-colors duration-[var(--motion-fast)]",
            childActive
              ? "shell-nav-active text-white"
              : "text-[var(--shell-text)] hover:bg-[var(--shell-nav-hover-bg)] hover:text-white",
          )}
        >
          <Link
            href={entry.href ?? "/"}
            onClick={() => {
              if (!isParentOpen) {
                setExpandedParents((prev) => ({ ...prev, [entry.id]: true }));
              }
            }}
            aria-current={childActive ? "page" : undefined}
            className="flex min-w-0 flex-1 items-center gap-2.5 px-2.5 h-full text-[14px] whitespace-nowrap overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 rounded-[var(--nav-radius)]"
          >
            <Icon
              className={cn(
                "size-[18px] shrink-0",
                childActive ? "text-white" : "text-[var(--shell-text)]",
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
              isParentOpen
                ? `Collapse ${entry.title}`
                : `Expand ${entry.title}`
            }
            aria-expanded={isParentOpen}
            aria-controls={`nav-sub-${entry.id}`}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              toggleParent(entry.id);
            }}
            className={cn(
              "size-6 shrink-0 rounded-full p-0 text-[var(--shell-text-muted)] transition-colors duration-[var(--motion-fast)] hover:bg-white/12 hover:text-white",
              isParentOpen && "bg-white/10 text-white",
            )}
          >
            <ChevronRightIcon
              aria-hidden="true"
              className={cn(
                "size-3.5 transition-transform duration-[var(--motion-base)] ease-[var(--ease-standard)]",
                isParentOpen && "rotate-90",
              )}
            />
          </Button>
        </div>

        {/* CSS Grid height transition (zero height:auto jump) */}
        <div
          id={`nav-sub-${entry.id}`}
          className={cn(
            "grid transition-[grid-template-rows] duration-[var(--motion-base)] ease-[var(--ease-standard)]",
            isParentOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
          )}
        >
          <div className="min-h-0 overflow-hidden">
            <div className="flex flex-col gap-[var(--nav-gap)] py-1">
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
                    aria-current={isChildActive ? "page" : undefined}
                    style={{
                      transitionDelay: isParentOpen
                        ? `${Math.min(idx, 5) * 20}ms`
                        : "0ms",
                    }}
                    className={cn(
                      "flex h-[var(--nav-sub-row-h)] items-center rounded-[var(--nav-radius)] pl-[38px] pr-2.5 text-[13.5px] whitespace-nowrap overflow-hidden transition-[color,background-color,opacity,transform] duration-[var(--motion-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40",
                      isParentOpen
                        ? "translate-y-0 opacity-100"
                        : "-translate-y-0.5 opacity-0",
                      isChildActive
                        ? "bg-white/10 font-semibold text-white"
                        : "font-normal text-[var(--shell-text)] hover:bg-[var(--shell-nav-hover-bg)] hover:text-white",
                    )}
                  >
                    <span className="truncate">{child.title}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <aside
      aria-label="Primary navigation"
      data-rail={isRail ? "true" : "false"}
      className={cn(
        "relative flex h-dvh shrink-0 flex-col bg-[var(--shell-bg)] text-[var(--shell-text)] select-none transition-[width] duration-[var(--motion-slow)] ease-[var(--ease-standard)] print:hidden",
        isRail ? "w-[var(--nav-rail-width)]" : "w-[var(--nav-width)]",
      )}
    >
      {/* 1. Header: Brand mark + Collapse toggle */}
      <div
        className={cn(
          "flex shrink-0 flex-col gap-2 pt-3 pb-2",
          isRail ? "items-center px-2" : "px-2.5",
        )}
      >
        <div
          className={cn(
            "flex items-center",
            isRail ? "justify-center" : "justify-between px-1",
          )}
        >
          <Link
            href="/"
            className="flex items-center gap-2 rounded-lg p-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
          >
            <span
              aria-hidden="true"
              className="flex size-6 shrink-0 items-center justify-center rounded-md bg-lime-400 text-[11px] font-bold tracking-tight text-neutral-950"
            >
              IS
            </span>
            <span className="sr-only">Indisoftpro Home</span>
          </Link>

          {!isRail && !isSettingsMode && (
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    aria-label="Collapse sidebar"
                    onClick={toggleCollapsed}
                    className="size-7 rounded-lg text-[var(--shell-text-muted)] transition-colors duration-[var(--motion-fast)] hover:bg-[var(--shell-hover-bg)] hover:text-white focus-visible:ring-2 focus-visible:ring-white/40"
                  />
                }
              >
                <PanelLeftIcon className="size-4" aria-hidden="true" />
              </TooltipTrigger>
              <TooltipPopup side="right" sideOffset={6}>
                Collapse sidebar ([)
              </TooltipPopup>
            </Tooltip>
          )}
        </div>

        {/* Company switcher (expanded mode sits directly below header) */}
        {!isRail && (
          <CompanySwitcherPopover
            initialTenant={initialTenant}
            mode="expanded"
          />
        )}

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
                  className="size-9 rounded-[var(--nav-radius)] text-[var(--shell-text)] transition-colors duration-[var(--motion-fast)] hover:bg-[var(--shell-nav-hover-bg)] hover:text-white focus-visible:ring-2 focus-visible:ring-white/40"
                />
              }
            >
              <SearchIcon className="size-[18px]" aria-hidden="true" />
            </TooltipTrigger>
            <TooltipPopup side="right" sideOffset={8}>
              Search ({isMac ? "⌘K" : "Ctrl K"})
            </TooltipPopup>
          </Tooltip>
        ) : (
          <Button
            type="button"
            variant="ghost"
            onClick={() => setCommandOpen(true)}
            className="h-[34px] w-full justify-between rounded-[var(--nav-radius)] border border-white/[0.06] bg-[var(--shell-search-bg)] px-2.5 text-[13px] font-normal text-[var(--shell-text-muted)] transition-colors duration-[var(--motion-fast)] hover:bg-white/[0.13] hover:text-white focus-visible:ring-2 focus-visible:ring-white/40"
          >
            <span className="flex items-center gap-2">
              <SearchIcon className="size-3.5 shrink-0" aria-hidden="true" />
              <span>Search</span>
            </span>
            <span
              aria-hidden="true"
              className="text-[11px] font-medium text-[var(--shell-text-muted)]"
            >
              {isMac ? "⌘K" : "Ctrl K"}
            </span>
          </Button>
        )}
      </div>

      {/* 3. Scrollable nav region with top/bottom overflow fade masks */}
      <div className="relative flex min-h-0 flex-1 flex-col">
        {fadeTop && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-0 right-0 left-0 z-10 h-5 bg-gradient-to-b from-[var(--shell-bg)] to-transparent"
          />
        )}

        <nav
          ref={scrollRef}
          onScroll={updateScrollFades}
          aria-label="Main menu"
          className={cn(
            "shell-nav-scroll flex-1 overflow-y-auto overflow-x-hidden py-1",
            isRail ? "px-2" : "px-2.5",
          )}
        >
          {/* Main items */}
          <div className="flex flex-col gap-[var(--nav-gap)]">
            {mainEntries.map((entry) => {
              if (!isRail) return renderExpandedRow(entry);
              const children = getSidebarChildren(entry.id);
              const isActive =
                children.length > 0
                  ? children.some((c) =>
                      isNavEntryActive(c, pathname, searchParams),
                    )
                  : isNavEntryActive(entry, pathname, searchParams);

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
              return (
                <RailTooltipLink
                  key={entry.id}
                  entry={entry}
                  isActive={isActive}
                />
              );
            })}
          </div>

          {/* Business group */}
          {businessEntries.length > 0 && (
            <div className="mt-3.5 flex flex-col gap-[var(--nav-gap)]">
              {isRail ? (
                <div
                  aria-hidden="true"
                  className="mx-auto my-1.5 h-px w-6 bg-[var(--shell-border)]"
                />
              ) : (
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  aria-expanded={openGroups.business}
                  onClick={() => toggleGroup("business")}
                  className="mb-0.5 h-auto w-fit justify-start gap-1 rounded-md px-2.5 py-1 text-[12px] font-medium text-[var(--shell-text-muted)] transition-colors duration-[var(--motion-fast)] hover:bg-transparent hover:text-white focus-visible:ring-2 focus-visible:ring-white/40"
                >
                  <span>Business</span>
                  {openGroups.business ? (
                    <ChevronDownIcon className="size-3" aria-hidden="true" />
                  ) : (
                    <ChevronRightIcon className="size-3" aria-hidden="true" />
                  )}
                </Button>
              )}

              {(isRail || openGroups.business) &&
                businessEntries.map((entry) =>
                  isRail ? (
                    <RailTooltipLink
                      key={entry.id}
                      entry={entry}
                      isActive={isNavEntryActive(entry, pathname, searchParams)}
                    />
                  ) : (
                    renderExpandedRow(entry)
                  ),
                )}
            </div>
          )}

          {/* Books group */}
          {booksEntries.length > 0 && (
            <div className="mt-3.5 flex flex-col gap-[var(--nav-gap)]">
              {isRail ? (
                <div
                  aria-hidden="true"
                  className="mx-auto my-1.5 h-px w-6 bg-[var(--shell-border)]"
                />
              ) : (
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  aria-expanded={openGroups.books}
                  onClick={() => toggleGroup("books")}
                  className="mb-0.5 h-auto w-fit justify-start gap-1 rounded-md px-2.5 py-1 text-[12px] font-medium text-[var(--shell-text-muted)] transition-colors duration-[var(--motion-fast)] hover:bg-transparent hover:text-white focus-visible:ring-2 focus-visible:ring-white/40"
                >
                  <span>Books</span>
                  {openGroups.books ? (
                    <ChevronDownIcon className="size-3" aria-hidden="true" />
                  ) : (
                    <ChevronRightIcon className="size-3" aria-hidden="true" />
                  )}
                </Button>
              )}

              {(isRail || openGroups.books) &&
                booksEntries.map((entry) =>
                  isRail ? (
                    <RailTooltipLink
                      key={entry.id}
                      entry={entry}
                      isActive={isNavEntryActive(entry, pathname, searchParams)}
                    />
                  ) : (
                    renderExpandedRow(entry)
                  ),
                )}
            </div>
          )}
        </nav>

        {fadeBottom && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-0 bottom-0 left-0 z-10 h-5 bg-gradient-to-t from-[var(--shell-bg)] to-transparent"
          />
        )}
      </div>

      {/* 4. Non-scrolling footer + bottom green-lime trial glow */}
      {isRail ? (
        <div className="flex shrink-0 flex-col items-center gap-1.5 border-t border-[var(--shell-border)] px-2 py-2.5">
          {!isSettingsMode && (
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Expand sidebar"
                    onClick={toggleCollapsed}
                    className="size-9 rounded-[var(--nav-radius)] text-[var(--shell-text-muted)] hover:bg-[var(--shell-nav-hover-bg)] hover:text-white"
                  />
                }
              >
                <PanelLeftIcon className="size-4" aria-hidden="true" />
              </TooltipTrigger>
              <TooltipPopup side="right" sideOffset={8}>
                Expand sidebar ([)
              </TooltipPopup>
            </Tooltip>
          )}

          <Tooltip>
            <TooltipTrigger
              render={
                <Link
                  href="/settings/profile"
                  aria-label="Settings"
                  aria-current={isSettingsMode ? "page" : undefined}
                  className={cn(
                    "flex size-9 items-center justify-center transition-colors duration-[var(--motion-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40",
                    isSettingsMode
                      ? "rounded-full bg-white/18 text-white"
                      : "rounded-[var(--nav-radius)] text-[var(--shell-text)] hover:bg-[var(--shell-nav-hover-bg)] hover:text-white",
                  )}
                />
              }
            >
              <SettingsIcon className="size-[18px]" aria-hidden="true" />
            </TooltipTrigger>
            <TooltipPopup side="right" sideOffset={8}>
              Settings
            </TooltipPopup>
          </Tooltip>

          <AlertsPopover side="right" />
          <CompanySwitcherPopover initialTenant={initialTenant} mode="rail" />
        </div>
      ) : (
        <div className="shell-trial-glow flex shrink-0 flex-col gap-2 px-2.5 pt-2 pb-3">
          <div className="flex flex-col gap-[var(--nav-gap)] border-b border-[var(--shell-border)] pb-2.5">
            <div className="flex items-center justify-between gap-1">
              <Link
                href="/settings/profile"
                aria-current={isSettingsMode ? "page" : undefined}
                className={cn(
                  "flex h-[var(--nav-row-h)] flex-1 items-center gap-2.5 rounded-[var(--nav-radius)] px-2.5 text-[14px] font-medium transition-colors duration-[var(--motion-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40",
                  isSettingsMode
                    ? "shell-nav-active font-semibold text-white"
                    : "text-[var(--shell-text)] hover:bg-[var(--shell-nav-hover-bg)] hover:text-white",
                )}
              >
                <SettingsIcon className="size-[18px] shrink-0" aria-hidden="true" />
                <span>Settings</span>
              </Link>
              <AlertsPopover side="right" />
            </div>

            <Button
              type="button"
              variant="ghost"
              onClick={toggleHideAdvanced}
              aria-pressed={hideAdvanced}
              className="h-[var(--nav-row-h)] w-full justify-start gap-2.5 rounded-[var(--nav-radius)] px-2.5 text-[14px] font-medium text-[var(--shell-text)] transition-colors duration-[var(--motion-fast)] hover:bg-[var(--shell-nav-hover-bg)] hover:text-white focus-visible:ring-2 focus-visible:ring-white/40"
            >
              <SlidersIcon className="size-[18px] shrink-0" aria-hidden="true" />
              <span>{hideAdvanced ? "Show advanced" : "Hide advanced"}</span>
            </Button>
          </div>

          {/* Trial / Plan card over bottom green-lime glow */}
          <div className="flex flex-col gap-2 pt-0.5">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-lime-300 px-2.5 py-0.5 text-[11.5px] font-semibold text-lime-950">
                <span
                  aria-hidden="true"
                  className="size-1.5 rounded-full bg-lime-800"
                />
                14-day free trial
              </span>
              <span className="text-xs font-medium text-white/80">Growth</span>
            </div>
            <Link
              href="/billing/plans"
              className="flex h-9 w-full items-center justify-center rounded-full bg-white text-[13px] font-semibold text-neutral-950 transition-opacity duration-[var(--motion-fast)] hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
            >
              Plans from ₹299/mo
            </Link>
          </div>
        </div>
      )}
    </aside>
  );
}
