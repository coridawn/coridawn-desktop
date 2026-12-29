"use client";

import * as React from "react";
import NextLink from "next/link";
import { useRouter } from "next/navigation";

function Link({
  prefetch = false,
  ...props
}: React.ComponentProps<typeof NextLink>) {
  return <NextLink prefetch={prefetch} {...props} />;
}
import { useCompanyHref, useCompanyPathname } from "@/lib/company-urls";
import {
  getPrimaryGroups,
  getSecondaryNav,
  getSidebarChildren,
  getSidebarMainEntries,
  isEntryStarrable,
  isNavEntryActive,
  isSecondaryParent,
  normalizeNavPath,
  resolveEntryHref,
  resolveParentRenderMode,
  type NavEntry,
} from "@/config/nav-manifest";
import type { ResolvedFavorite } from "@/lib/nav-favorites";
import type { Tenant } from "@/lib/tenant-context";
import type { BillingSummary } from "@/modules/billing/types";
import { isBillingEnabled } from "@/lib/billing-flag";
import { Button } from "@coridawn/ui/components/ui/button";
import { CoridawnMark } from "@coridawn/ui/components/ui/coridawn-mark";
import { Kbd } from "@coridawn/ui/components/ui/kbd";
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
  ChevronLeftIcon,
  ChevronRightIcon,
  ArrowRightIcon,
  PanelLeftIcon,
  SearchIcon,
  SettingsIcon,
  SparklesIcon,
  StarFilledIcon,
} from "@coridawn/ui/components/ui/icons";
import { cn } from "@coridawn/ui/lib/utils";
import { useOptionalFavorites } from "./favorites-context";
import { getNavIcon } from "./nav-icons";
import {
  SlidingNavIndicators,
  useSlidingNavIndicators,
} from "./nav-sliding-indicators";
import { AlertsPopover } from "./popovers/alerts-popover";
import { CompanySwitcherPopover } from "./popovers/company-switcher-popover";
import { SidebarRowMenu } from "./popovers/sidebar-row-menu";
import { useShell } from "./shell-context";
import { StarToggle } from "./star-toggle";

interface FlyoutGroup {
  heading?: string;
  items: NavEntry[];
}

function packFlyoutGroupsIntoColumns(
  groups: readonly FlyoutGroup[],
  columnCount: 2 | 3,
): FlyoutGroup[][] {
  const columns: FlyoutGroup[][] = Array.from(
    { length: columnCount },
    () => [],
  );
  const heights = Array.from({ length: columnCount }, () => 0);

  for (const group of groups) {
    let bestCol = 0;
    for (let i = 1; i < columnCount; i++) {
      if ((heights[i] ?? 0) < (heights[bestCol] ?? 0)) {
        bestCol = i;
      }
    }
    columns[bestCol]!.push(group);
    // Weight heading + items so columns stay balanced cleanly without internal scrollbars.
    heights[bestCol] =
      (heights[bestCol] ?? 0) + group.items.length + (group.heading ? 1 : 0);
  }

  return columns;
}

function RailFlyoutNavLink({
  child,
  href,
  active,
  onSelect,
}: {
  child: NavEntry;
  href: string;
  active: boolean;
  onSelect: () => void;
}) {
  const ChildIcon = getNavIcon(child.icon);
  return (
    <Link
      href={href}
      data-rail-flyout-item="true"
      onClick={onSelect}
      aria-current={active ? "page" : undefined}
      className={cn(
        "group/flyout-item flex h-8 shrink-0 items-center gap-2.5 rounded-lg px-2.5 text-sm font-medium leading-none transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        active
          ? "bg-surface-secondary font-semibold text-foreground"
          : "text-foreground/85 hover:bg-surface-hover hover:text-foreground",
      )}
    >
      <ChildIcon
        className={cn(
          "size-4 shrink-0 transition-colors duration-fast",
          active
            ? "text-primary"
            : "text-muted-foreground group-hover/flyout-item:text-foreground",
        )}
        aria-hidden={true}
      />
      <span className="truncate">{child.title}</span>
    </Link>
  );
}

function RailFlyoutItem({
  entry,
  groups,
  isActive,
  pathname,
  isCollapsedSecondary,
  onPinSecondary,
  hasBadgeDot,
  onNavigate,
}: {
  entry: NavEntry;
  groups: readonly FlyoutGroup[];
  isActive: boolean;
  pathname: string;
  isCollapsedSecondary?: boolean;
  onPinSecondary?: () => void;
  hasBadgeDot?: boolean;
  onNavigate: (href: string) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const openTimerRef = React.useRef<number | null>(null);
  const closeTimerRef = React.useRef<number | null>(null);
  const Icon = getNavIcon(entry.icon);
  const hrefFor = useCompanyHref();
  const destHref = hrefFor(resolveEntryHref(entry));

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
    closeTimerRef.current = window.setTimeout(() => setOpen(false), 180);
  };

  React.useEffect(() => () => clearTimers(), []);

  const totalItems = groups.reduce((acc, g) => acc + g.items.length, 0);
  const columnCount: 1 | 2 | 3 =
    entry.id === "reports"
      ? 3
      : entry.id === "accounting" || (groups.length >= 4 && totalItems > 10)
        ? 2
        : 1;

  const packedColumns = React.useMemo(
    () =>
      columnCount === 1
        ? [groups]
        : packFlyoutGroupsIntoColumns(groups, columnCount),
    [groups, columnCount],
  );

  const renderGroupBlock = (group: FlyoutGroup) => (
    <div key={group.heading ?? "default"} className="flex flex-col">
      {group.heading && (
        <div className="mb-1.5 px-2.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          {group.heading}
        </div>
      )}
      <div className="flex flex-col gap-0.5">
        {group.items.map((child) => {
          const childHref = hrefFor(resolveEntryHref(child));
          const childActive = isNavEntryActive(child, pathname);
          return (
            <RailFlyoutNavLink
              key={child.id}
              child={child}
              href={childHref}
              active={childActive}
              onSelect={() => {
                setOpen(false);
                onNavigate(childHref);
              }}
            />
          );
        })}
      </div>
    </div>
  );

  const rootHref = entry.href ? hrefFor(entry.href) : destHref;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        nativeButton={false}
        render={
          <Link
            href={destHref}
            data-nav-parent={entry.id}
            data-nav-row="true"
            aria-label={
              isCollapsedSecondary
                ? `${entry.title} (Show ${entry.title} menu)`
                : entry.title
            }
            aria-current={isActive ? "page" : undefined}
            aria-expanded={open}
            onMouseEnter={handleEnter}
            onMouseLeave={handleLeave}
            onClick={() => {
              clearTimers();
              setOpen(false);
              onNavigate(destHref);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight") {
                e.preventDefault();
                setOpen(true);
              } else if (e.key === "Escape") {
                setOpen(false);
              }
            }}
            className={cn(
              "relative z-10 mx-auto flex h-8 w-8 items-center justify-center rounded-nav transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-chrome-ring",
              isActive
                ? "bg-shell-active-bg text-shell-hover-text"
                : "text-shell-text-muted hover:bg-shell-nav-hover-bg hover:text-shell-hover-text",
            )}
          />
        }
      >
        <Icon className="shell-nav-icon size-4 shrink-0" aria-hidden={true} />
        {hasBadgeDot && (
          <span
            data-slot="parent-badge-dot"
            className="absolute top-1 right-1 size-1.5 rounded-full bg-star-active"
          />
        )}
      </PopoverTrigger>
      <PopoverContent
        side="right"
        align="start"
        sideOffset={10}
        collisionPadding={16}
        data-rail-flyout={entry.id}
        onMouseEnter={handleEnter}
        onMouseLeave={handleLeave}
        className={cn(
          "shell-flyout-scroll relative h-fit max-w-none rounded-2xl border-0 bg-surface text-foreground shadow-dialog",
          columnCount === 3
            ? "w-156 p-4"
            : columnCount === 2
              ? "w-120 p-4"
              : "w-58 p-3",
        )}
      >
        {/* Invisible pointer bridge across the 10px sideOffset for smooth diagonal cursor travel */}
        <span aria-hidden="true" className="absolute -left-3 inset-y-0 w-3" />

        <div className="mb-2.5 flex items-center justify-between gap-2 border-b border-border/50 px-2.5 pb-2">
          <span className="text-sm font-semibold text-foreground">
            {entry.title}
          </span>
          <div className="flex items-center gap-1.5">
            {isCollapsedSecondary && onPinSecondary && (
              <Button
                type="button"
                variant="tertiary"
                size="sm"
                aria-label={`Show ${entry.title} menu`}
                onClick={() => {
                  setOpen(false);
                  onPinSecondary();
                }}
                className="h-6 rounded-md px-2 text-xs text-muted-foreground hover:bg-surface-hover hover:text-foreground"
              >
                Pin
              </Button>
            )}
            <Link
              href={rootHref}
              onClick={() => {
                setOpen(false);
                onNavigate(rootHref);
              }}
              className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium text-muted-foreground transition-colors duration-fast hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span>Open</span>
              <ArrowRightIcon className="size-3.5 shrink-0" aria-hidden={true} />
            </Link>
          </div>
        </div>

        {columnCount === 1 ? (
          <div className="flex flex-col">
            {groups.map((group, idx) => (
              <div
                key={group.heading ?? String(idx)}
                className={cn(idx > 0 && "mt-3 border-t border-border/50 pt-3")}
              >
                {renderGroupBlock(group)}
              </div>
            ))}
          </div>
        ) : (
          <div
            className={cn(
              "grid gap-x-5 gap-y-4",
              columnCount === 3 ? "grid-cols-3" : "grid-cols-2",
            )}
          >
            {packedColumns.map((colGroups, colIdx) => (
              <div key={colIdx} className="flex flex-col gap-4">
                {colGroups.map((group) => renderGroupBlock(group))}
              </div>
            ))}
          </div>
        )}

        {entry.id === "reports" && (
          <div className="mt-3 flex items-center justify-between border-t border-border/50 px-2.5 pt-2.5">
            <Link
              href={hrefFor("/reports")}
              onClick={() => {
                setOpen(false);
                onNavigate(hrefFor("/reports"));
              }}
              className="inline-flex items-center gap-1.5 rounded-md text-xs font-medium text-muted-foreground transition-colors duration-fast hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span>All reports &amp; GST returns</span>
              <ArrowRightIcon className="size-3.5 shrink-0" aria-hidden={true} />
            </Link>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

function RailTooltipLink({
  entry,
  isActive,
  hasBadgeDot,
  onNavigate,
}: {
  entry: NavEntry;
  isActive: boolean;
  hasBadgeDot?: boolean;
  onNavigate: (href: string) => void;
}) {
  const Icon = getNavIcon(entry.icon);
  const hrefFor = useCompanyHref();
  const destHref = hrefFor(resolveEntryHref(entry));
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Link
            href={destHref}
            data-nav-parent={entry.id}
            data-nav-row="true"
            aria-label={entry.title}
            aria-current={isActive ? "page" : undefined}
            onClick={() => onNavigate(destHref)}
            className={cn(
              "relative z-10 mx-auto flex h-8 w-8 items-center justify-center rounded-nav transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-chrome-ring",
              isActive
                ? "bg-shell-active-bg text-shell-hover-text"
                : "text-shell-text-muted hover:bg-shell-nav-hover-bg hover:text-shell-hover-text",
            )}
          />
        }
      >
        <Icon className="shell-nav-icon size-4 shrink-0" aria-hidden={true} />
        {hasBadgeDot && (
          <span
            data-slot="parent-badge-dot"
            className="absolute top-1 right-1 size-1.5 rounded-full bg-star-active"
          />
        )}
      </TooltipTrigger>
      <TooltipPopup side="right" sideOffset={16}>
        {entry.title}
      </TooltipPopup>
    </Tooltip>
  );
}

function RailStarredFlyout({
  favorites,
  pathname,
  onManage,
  onNavigate,
}: {
  favorites: ResolvedFavorite[];
  pathname: string;
  onManage: () => void;
  onNavigate: (href: string) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const openTimerRef = React.useRef<number | null>(null);
  const closeTimerRef = React.useRef<number | null>(null);

  const clearTimers = () => {
    if (openTimerRef.current) window.clearTimeout(openTimerRef.current);
    if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
  };

  const handleEnter = () => {
    clearTimers();
    openTimerRef.current = window.setTimeout(() => setOpen(true), 120);
  };

  React.useEffect(() => () => clearTimers(), []);

  const normPath = normalizeNavPath(pathname);
  const hrefFor = useCompanyHref();

  const handleStarredLeave = () => {
    clearTimers();
    closeTimerRef.current = window.setTimeout(() => setOpen(false), 180);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="tertiary"
            size="icon"
            aria-label="Starred"
            aria-expanded={open}
            onMouseEnter={handleEnter}
            onMouseLeave={handleStarredLeave}
            className="mx-auto flex h-7.5 w-8 items-center justify-center rounded-nav text-star-active transition-colors duration-fast hover:bg-shell-nav-hover-bg hover:text-star-active-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-chrome-ring"
          />
        }
      >
        <StarFilledIcon className="size-4 shrink-0" aria-hidden="true" />
      </PopoverTrigger>
      <PopoverContent
        side="right"
        align="start"
        sideOffset={10}
        collisionPadding={16}
        data-rail-flyout="starred"
        onMouseEnter={handleEnter}
        onMouseLeave={handleStarredLeave}
        className="shell-flyout-scroll relative h-fit w-58 max-w-none rounded-2xl border-0 bg-shell-bg p-3 text-shell-text shadow-dialog"
      >
        <span aria-hidden="true" className="absolute -left-3 inset-y-0 w-3" />
        <div className="mb-2 flex items-center justify-between border-b border-shell-border px-2.5 pb-2">
          <span className="text-sm font-semibold text-chrome-fg">Starred</span>
          <Button
            type="button"
            variant="tertiary"
            size="sm"
            onClick={() => {
              setOpen(false);
              onManage();
            }}
            className="h-6 rounded-md px-2 text-xs text-shell-text-muted hover:bg-shell-nav-hover-bg hover:text-chrome-fg"
          >
            Edit
          </Button>
        </div>
        <div className="flex flex-col gap-0.5">
          {favorites.map((item) => {
            const Icon = getNavIcon(item.icon);
            const targetHref = hrefFor(item.href);
            const isCurrent = normalizeNavPath(item.href) === normPath;
            return (
              <Link
                key={item.targetKey}
                href={targetHref}
                data-rail-flyout-item="true"
                onClick={() => {
                  setOpen(false);
                  onNavigate(targetHref);
                }}
                aria-current={isCurrent ? "true" : undefined}
                className={cn(
                  "flex h-8 shrink-0 items-center gap-2.5 rounded-lg px-2.5 text-sm font-medium leading-none transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-chrome-ring",
                  isCurrent
                    ? "bg-chrome-active font-semibold text-chrome-fg"
                    : "text-shell-text hover:bg-shell-nav-hover-bg hover:text-chrome-fg",
                )}
              >
                <Icon className="size-4 shrink-0" aria-hidden={true} />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function ExpandedStarredRow({
  item,
  index,
  total,
  isCurrent,
  onMove,
  onNavigate,
}: {
  item: ResolvedFavorite;
  index: number;
  total: number;
  isCurrent: boolean;
  onMove: (index: number, delta: -1 | 1) => void;
  onNavigate: (href: string) => void;
}) {
  const router = useRouter();
  const hrefFor = useCompanyHref();
  const targetHref = hrefFor(item.href);
  const [menuOpen, setMenuOpen] = React.useState(false);
  const Icon = getNavIcon(item.icon);

  const handlePrefetch = () => {
    try {
      router.prefetch(targetHref);
    } catch {
      // ignore
    }
  };

  return (
    <div
      className="group/row relative"
      onContextMenu={(e) => {
        e.preventDefault();
        setMenuOpen(true);
      }}
      onKeyDown={(e) => {
        if (e.altKey && e.key === "ArrowUp") {
          e.preventDefault();
          onMove(index, -1);
        } else if (e.altKey && e.key === "ArrowDown") {
          e.preventDefault();
          onMove(index, 1);
        }
      }}
    >
      <div
        data-nav-row="true"
        className={cn(
          "shell-nav-row-inner relative z-10 flex h-nav-row items-center justify-between gap-1 rounded-nav px-2.5 text-label whitespace-nowrap overflow-hidden transition-colors duration-fast",
          isCurrent
            ? "font-semibold text-chrome-fg"
            : "font-medium text-shell-text hover:bg-shell-nav-hover-bg hover:text-chrome-fg",
        )}
      >
        <Link
          href={targetHref}
          aria-current={isCurrent ? "true" : undefined}
          title={
            item.parentLabel
              ? `${item.parentLabel} › ${item.label}`
              : item.label
          }
          onMouseEnter={handlePrefetch}
          onFocus={handlePrefetch}
          onClick={() => onNavigate(targetHref)}
          className="flex min-w-0 flex-1 items-center gap-2 h-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-chrome-ring rounded-nav"
        >
          {isCurrent && (
            <span
              data-slot="starred-current-dot"
              aria-hidden="true"
              className="size-1.5 shrink-0 rounded-full bg-chrome-fg"
            />
          )}
          <Icon
            className={cn(
              "shell-nav-icon size-4 shrink-0",
              isCurrent ? "text-chrome-fg" : "text-shell-text-muted",
            )}
            aria-hidden={true}
          />
          <span className="truncate">{item.label}</span>
        </Link>

        <div
          className={cn(
            "shrink-0 items-center gap-0.5",
            menuOpen
              ? "flex w-auto overflow-visible"
              : "hidden w-0 overflow-hidden group-hover/row:flex group-hover/row:w-auto group-hover/row:overflow-visible group-focus-within/row:flex group-focus-within/row:w-auto group-focus-within/row:overflow-visible",
          )}
        >
          <StarToggle
            targetKey={item.targetKey}
            label={item.defaultLabel}
            href={item.href}
            icon={item.icon}
            parentLabel={item.parentLabel}
            surface="dark"
            className="size-5"
          />
          <SidebarRowMenu
            targetKey={item.targetKey}
            label={item.label}
            href={item.href}
            icon={item.icon}
            parentLabel={item.parentLabel}
            isStarredSection
            index={index}
            total={total}
            onMove={onMove}
            open={menuOpen}
            onOpenChange={setMenuOpen}
          />
        </div>
      </div>
    </div>
  );
}

function ExpandedLeafRow({
  entry,
  isActive,
  isPending,
  forceExpanded,
  onNavigate,
  onCloseMobile,
}: {
  entry: NavEntry;
  isActive: boolean;
  isPending: boolean;
  forceExpanded: boolean;
  onNavigate: (href: string) => void;
  onCloseMobile: () => void;
}) {
  const router = useRouter();
  const hrefFor = useCompanyHref();
  const [menuOpen, setMenuOpen] = React.useState(false);
  const Icon = getNavIcon(entry.icon);
  const href = hrefFor(resolveEntryHref(entry));
  const targetKey = `nav:${entry.id}`;
  const starrable = isEntryStarrable(entry);

  const handlePrefetch = () => {
    try {
      router.prefetch(href);
    } catch {
      // ignore
    }
  };

  return (
    <div
      className="group/row relative"
      onContextMenu={(e) => {
        if (!starrable) return;
        e.preventDefault();
        setMenuOpen(true);
      }}
    >
      <div
        data-nav-row="true"
        className={cn(
          "shell-nav-row-inner relative z-10 flex h-nav-row items-center justify-between gap-1 rounded-nav px-2.5 text-label whitespace-nowrap overflow-hidden transition-colors duration-fast",
          isActive
            ? "shell-nav-active font-semibold text-chrome-fg"
            : isPending
              ? "bg-chrome-hover font-medium text-chrome-fg"
              : "font-medium text-shell-text hover:bg-shell-nav-hover-bg hover:text-chrome-fg",
        )}
      >
        <Link
          href={href}
          title={entry.title}
          data-nav-parent={entry.id}
          aria-current={isActive ? "page" : undefined}
          onMouseEnter={handlePrefetch}
          onFocus={handlePrefetch}
          onClick={() => {
            onNavigate(href);
            if (forceExpanded) onCloseMobile();
          }}
          className="flex min-w-0 flex-1 items-center gap-2 h-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-chrome-ring rounded-nav"
        >
          <Icon
            className={cn(
              "shell-nav-icon size-4 shrink-0",
              isActive ? "text-shell-hover-text" : "text-shell-text-muted",
            )}
            aria-hidden={true}
          />
          <span className="truncate">{entry.title}</span>
        </Link>

        {starrable && (
          <div
            className={cn(
              "shrink-0 items-center gap-0.5",
              menuOpen
                ? "flex w-auto overflow-visible"
                : "hidden w-0 overflow-hidden group-hover/row:flex group-hover/row:w-auto group-hover/row:overflow-visible group-focus-within/row:flex group-focus-within/row:w-auto group-focus-within/row:overflow-visible",
            )}
          >
            <StarToggle
              targetKey={targetKey}
              label={entry.title}
              href={href}
              icon={entry.icon}
              surface="dark"
              className="size-5"
            />
            <SidebarRowMenu
              targetKey={targetKey}
              label={entry.title}
              href={href}
              icon={entry.icon}
              open={menuOpen}
              onOpenChange={setMenuOpen}
            />
          </div>
        )}
      </div>
    </div>
  );
}

export function ShellTrialAurora({
  className,
}: {
  className?: string;
}): React.ReactElement {
  return (
    <div
      aria-hidden="true"
      data-slot="shell-trial-fluid"
      className={cn("shell-trial-fluid-wrap", className)}
    >
      <div className="shell-trial-fluid">
        <span className="shell-trial-blob shell-trial-blob-a" />
        <span className="shell-trial-blob shell-trial-blob-b" />
        <span className="shell-trial-blob shell-trial-blob-c" />
        <span className="shell-trial-blob shell-trial-blob-d" />
      </div>
    </div>
  );
}

export function shouldShowTrialAurora(
  billingSummary: BillingSummary | null | undefined,
): boolean {
  return (
    isBillingEnabled() &&
    !billingSummary?.isWriteBlocked &&
    (!billingSummary ||
      billingSummary.isTrial ||
      billingSummary.status === "past_due")
  );
}

export function PrimarySidebar({
  initialTenant,
  initialBillingSummary = null,
  forceExpanded = false,
  forceRail = false,
  renderLocalAurora = true,
  transparentCanvas = false,
}: {
  initialTenant?: Tenant | null;
  initialBillingSummary?: BillingSummary | null;
  forceExpanded?: boolean;
  forceRail?: boolean;
  /** When false, AppFrame renders one unified L0 aurora behind both sidebar and L1 frame. */
  renderLocalAurora?: boolean;
  /** When true, leaves sidebar background transparent so the shared L0 shell canvas and aurora show through. */
  transparentCanvas?: boolean;
}) {
  const pathname = useCompanyPathname();
  const router = useRouter();
  const hrefFor = useCompanyHref(initialTenant?.handle);
  const fav = useOptionalFavorites();

  const {
    isRail: shellIsRail,
    isSettingsMode,
    hideAdvanced,
    cpcEnabled,
    toggleCollapsed,
    toggleSecondary,
    setCommandOpen,
    activeSectionId,
    activeChildId,
    isSecondaryVisible,
    secondaryCollapsedBySection,
    drilldownSectionId,
    setDrilldownSectionId,
    setMobileDrawerOpen,
    pendingHref,
    notifyNavigationStart,
  } = useShell();

  const isRail = forceExpanded ? false : Boolean(forceRail || shellIsRail);

  const primaryGroups = React.useMemo(() => getPrimaryGroups(), []);
  const mainEntries = React.useMemo(() => getSidebarMainEntries(), []);

  // Strictly one inline accordion primary tab open at a time.
  const [openParentId, setOpenParentId] = React.useState<string | null>(
    activeSectionId,
  );
  React.useEffect(() => {
    setOpenParentId(activeSectionId);
  }, [activeSectionId]);

  const toggleParent = (id: string) => {
    setOpenParentId((prev) => (prev === id ? null : id));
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
  const navListRef = React.useRef<HTMLDivElement | null>(null);
  const [fadeTop, setFadeTop] = React.useState(false);
  const [fadeBottom, setFadeBottom] = React.useState(false);

  const updateScrollFades = React.useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    setFadeTop(el.scrollTop > 4);
    setFadeBottom(el.scrollTop + el.clientHeight < el.scrollHeight - 4);
  }, []);

  const expandedKey = openParentId ?? "";

  // Mobile drawer drilldown mode
  const isMobileDrilldown = forceExpanded && drilldownSectionId !== null;

  const { active: activeIndicator, indicatorActive } =
    useSlidingNavIndicators(
      navListRef,
      `${pathname}|${activeSectionId ?? ""}|${activeChildId ?? ""}|${isRail}|${expandedKey}|${isMobileDrilldown ? drilldownSectionId : ""}|${isSettingsMode}`,
      !isMobileDrilldown && !isRail,
    );

  const handleNavKeyDown = React.useCallback(
    (e: React.KeyboardEvent<HTMLElement>) => {
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      const target = e.target;
      if (!(target instanceof HTMLElement)) return;
      if (
        target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.isContentEditable
      ) {
        return;
      }
      const container = navListRef.current;
      if (!container) return;
      const focusables = Array.from(
        container.querySelectorAll<HTMLElement>(
          "a[href], button:not([disabled])",
        ),
      ).filter(
        (el) =>
          !el.closest("[inert]") &&
          el.getAttribute("tabindex") !== "-1" &&
          el.offsetParent !== null,
      );
      const currentIdx = focusables.indexOf(target);
      if (currentIdx === -1 || focusables.length === 0) return;
      e.preventDefault();
      const nextIdx =
        e.key === "ArrowDown"
          ? (currentIdx + 1) % focusables.length
          : (currentIdx - 1 + focusables.length) % focusables.length;
      focusables[nextIdx]?.focus();
    },
    [],
  );

  const visibleFavorites = React.useMemo(
    () => fav?.visibleFavorites ?? [],
    [fav?.visibleFavorites],
  );
  const showStarredGroup =
    Boolean(fav?.favoritesEnabled) && visibleFavorites.length > 0;

  React.useEffect(() => {
    updateScrollFades();
    const timer = window.setTimeout(updateScrollFades, 280);
    const el = scrollRef.current;
    if (!el || typeof ResizeObserver === "undefined") {
      return () => window.clearTimeout(timer);
    }
    const ro = new ResizeObserver(updateScrollFades);
    ro.observe(el);
    return () => {
      window.clearTimeout(timer);
      ro.disconnect();
    };
  }, [
    updateScrollFades,
    isRail,
    hideAdvanced,
    openParentId,
    drilldownSectionId,
    visibleFavorites.length,
  ]);

  const handleMoveStar = React.useCallback(
    (index: number, delta: -1 | 1) => {
      if (!fav) return;
      const targetIndex = index + delta;
      if (targetIndex < 0 || targetIndex >= visibleFavorites.length) return;
      const next = [...visibleFavorites];
      const [moved] = next.splice(index, 1);
      if (!moved) return;
      next.splice(targetIndex, 0, moved);
      fav.announce(
        `Moved ${moved.label} to position ${targetIndex + 1} of ${next.length}`,
      );
      void fav.reorderStars(next.map((f) => f.targetKey));
    },
    [fav, visibleFavorites],
  );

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
        ? getSecondaryNav(drilldownSectionId, { hideAdvanced, cpcEnabled })
        : null,
    [drilldownSectionId, hideAdvanced, cpcEnabled],
  );
  const drilldownGroups = drilldownNav?.groups ?? [];

  const badgeCounts = fav?.badgeCounts ?? {
    poNeedsMyApproval: 0,
    draftCount: 0,
  };

  const parentHasBadgeDot = (parent: NavEntry): boolean => {
    const children = getSidebarChildren(parent.id);
    return children.some(
      (c) =>
        (c.badgeKey === "poNeedsMyApproval" &&
          badgeCounts.poNeedsMyApproval > 0) ||
        (c.badgeKey === "draftCount" && badgeCounts.draftCount > 0),
    );
  };

  const renderExpandedRow = (entry: NavEntry) => {
    const Icon = getNavIcon(entry.icon);
    const renderMode = resolveParentRenderMode(entry, {
      hideAdvanced,
      cpcEnabled,
    });
    const children = getSidebarChildren(entry.id);
    const destHref = hrefFor(resolveEntryHref(entry));
    const hasDot = parentHasBadgeDot(entry);

    // 1. Secondary Parent (Sales, Purchases, Accounting)
    if (renderMode.mode === "secondary" || isSecondaryParent(entry)) {
      const isActive = activeSectionId === entry.id;

      // In mobile drawer: clicking enters the drill-down view
      if (forceExpanded) {
        return (
          <Button
            key={entry.id}
            type="button"
            variant="tertiary"
            onClick={() => setDrilldownSectionId(entry.id)}
            className={cn(
              "flex h-nav-row w-full items-center justify-between rounded-nav px-2.5 text-label font-normal transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-chrome-ring",
              isActive
                ? "shell-nav-active font-semibold text-chrome-fg"
                : "font-medium text-shell-text hover:bg-shell-nav-hover-bg hover:text-chrome-fg",
            )}
          >
            <div className="flex min-w-0 items-center gap-2">
              <Icon
                className={cn(
                  "size-4 shrink-0",
                  isActive ? "text-chrome-fg" : "text-shell-text",
                )}
                aria-hidden={true}
              />
              <span className="truncate">{entry.title}</span>
            </div>
          </Button>
        );
      }

      // Desktop expanded mode: navigates to landing child, right chevron signals secondary pane
      return (
        <Link
          key={entry.id}
          href={destHref}
          data-nav-parent={entry.id}
          aria-current={isActive ? "page" : undefined}
          aria-controls={`section-nav-${entry.id}`}
          aria-expanded={isSecondaryVisible && activeSectionId === entry.id}
          onMouseEnter={() => {
            try {
              router.prefetch(destHref);
            } catch {
              // ignore
            }
          }}
          onClick={() => notifyNavigationStart(destHref)}
          className={cn(
            "flex h-nav-row items-center gap-2 rounded-nav px-2.5 text-label whitespace-nowrap overflow-hidden transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-chrome-ring",
            isActive
              ? "shell-nav-active font-semibold text-chrome-fg"
              : "font-medium text-shell-text hover:bg-shell-nav-hover-bg hover:text-chrome-fg",
          )}
        >
          <Icon
            className={cn(
              "size-4 shrink-0",
              isActive ? "text-chrome-fg" : "text-shell-text",
            )}
            aria-hidden={true}
          />
          <span className="truncate flex-1">{entry.title}</span>
          {hasDot && (
            <span
              data-slot="parent-badge-dot"
              className="size-1.5 shrink-0 rounded-full bg-star-active"
            />
          )}
        </Link>
      );
    }

    // 2. Inline Accordion Parent (Sales, Purchases, Inventory, Accounting, Reports)
    if (renderMode.mode === "inline") {
      const parentIsActive = activeSectionId === entry.id;
      const isParentOpen = openParentId === entry.id;
      const hasActiveChild =
        parentIsActive &&
        activeChildId !== null &&
        children.some((c) => c.id === activeChildId);
      const parentIsCurrentPage =
        parentIsActive && (!hasActiveChild || !isParentOpen);

      return (
        <div key={entry.id} className="flex flex-col">
          <div
            data-nav-row="true"
            className={cn(
              "shell-nav-row-inner group/parent relative z-10 flex h-nav-row items-center rounded-nav pr-1.5 transition-colors duration-fast",
              parentIsCurrentPage
                ? "shell-nav-active text-chrome-fg"
                : parentIsActive
                  ? "text-chrome-fg"
                  : "text-shell-text hover:bg-shell-nav-hover-bg hover:text-chrome-fg",
            )}
          >
            <Link
              href={destHref}
              data-nav-parent={entry.id}
              onClick={() => {
                notifyNavigationStart(destHref);
                setOpenParentId(entry.id);
                if (forceExpanded) {
                  setMobileDrawerOpen(false);
                }
              }}
              aria-current={parentIsCurrentPage ? "page" : undefined}
              aria-expanded={isParentOpen}
              aria-controls={`nav-sub-${entry.id}`}
              className="flex min-w-0 flex-1 items-center gap-2 px-2.5 h-full text-label whitespace-nowrap overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-chrome-ring rounded-nav"
            >
              <Icon
                className={cn(
                  "shell-nav-icon size-4 shrink-0",
                  parentIsActive ? "text-shell-hover-text" : "text-shell-text-muted",
                )}
                aria-hidden={true}
              />
              <span
                className={cn(
                  "truncate",
                  parentIsActive
                    ? "font-semibold text-chrome-fg"
                    : "font-medium",
                )}
              >
                {entry.title}
              </span>
            </Link>
            <Button
              type="button"
              variant="tertiary"
              size="icon"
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
                "size-6 shrink-0 rounded-full bg-transparent! p-0 text-shell-text-muted duration-fast hover:text-chrome-fg",
                isParentOpen && "text-chrome-fg",
              )}
            >
              <ChevronRightIcon
                aria-hidden={true}
                className={cn(
                  "size-3.5 -mr-0.5 transition-all duration-base ease-[cubic-bezier(0.22,1,0.36,1)]",
                  isParentOpen
                    ? "rotate-90 opacity-100"
                    : "opacity-0 group-hover/parent:opacity-80 group-focus-within/parent:opacity-80",
                )}
              />
            </Button>
          </div>

          <div
            id={`nav-sub-${entry.id}`}
            data-open={isParentOpen ? "true" : "false"}
            aria-hidden={!isParentOpen}
            inert={!isParentOpen}
            className="shell-accordion"
          >
            <div className="min-h-0 overflow-hidden">
              <div className="relative flex flex-col gap-nav-gap py-0.5">
                {(() => {
                  const activeChildIdx = children.findIndex(
                    (c) => c.id === activeChildId,
                  );
                  if (!isParentOpen || activeChildIdx < 0) return null;
                  return (
                    <span
                      aria-hidden="true"
                      className="shell-tree-branch"
                      style={
                        {
                          "--active-branch-idx": activeChildIdx,
                        } as React.CSSProperties
                      }
                    />
                  );
                })()}
                {children.map((child, idx) => {
                  const childHref = hrefFor(resolveEntryHref(child));
                  const isChildActive = activeChildId === child.id;
                  const targetKey = `nav:${child.id}`;
                  return (
                    <div
                      key={child.id}
                      data-nav-row="true"
                      style={
                        {
                          "--sub-index": Math.min(idx, 8),
                        } as React.CSSProperties
                      }
                      className={cn(
                        "shell-sub-item shell-nav-row-inner group/row relative z-10 flex h-nav-sub-row items-center justify-between rounded-nav pl-10 pr-2 text-sm whitespace-nowrap overflow-hidden",
                        isChildActive && isParentOpen
                          ? "shell-nav-active font-semibold text-chrome-fg"
                          : isChildActive
                            ? "font-semibold text-chrome-fg"
                            : "font-normal text-shell-text hover:bg-shell-nav-hover-bg hover:text-chrome-fg",
                      )}
                    >
                      <Link
                        href={childHref}
                        title={child.title}
                        tabIndex={isParentOpen ? undefined : -1}
                        onClick={() => {
                          notifyNavigationStart(childHref);
                          if (forceExpanded) setMobileDrawerOpen(false);
                        }}
                        aria-current={
                          isChildActive && isParentOpen ? "page" : undefined
                        }
                        className="flex min-w-0 flex-1 items-center h-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-chrome-ring rounded-nav"
                      >
                        <span className="truncate">{child.title}</span>
                      </Link>
                      <div className="hidden w-0 overflow-hidden shrink-0 items-center group-hover/row:flex group-hover/row:w-auto group-hover/row:overflow-visible group-focus-within/row:flex group-focus-within/row:w-auto group-focus-within/row:overflow-visible">
                        <StarToggle
                          targetKey={targetKey}
                          label={child.title}
                          href={childHref}
                          icon={child.icon}
                          parentLabel={entry.title}
                          surface="dark"
                          className="size-5"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      );
    }

    // 3. Leaf Entry (Home, Banking, Reports, Automations)
    const selfActive = activeSectionId === entry.id && activeChildId === null;
    const isPending =
      !selfActive &&
      pendingHref !== null &&
      pendingHref.split(/[?#]/)[0] === destHref.split(/[?#]/)[0];

    return (
      <ExpandedLeafRow
        key={entry.id}
        entry={entry}
        isActive={selfActive}
        isPending={isPending}
        forceExpanded={forceExpanded}
        onNavigate={notifyNavigationStart}
        onCloseMobile={() => setMobileDrawerOpen(false)}
      />
    );
  };

  const renderRailEntry = (entry: NavEntry) => {
    const secondaryNav = getSecondaryNav(entry.id, {
      hideAdvanced,
      cpcEnabled,
    });
    const groups = (secondaryNav?.groups ?? []).filter((g) => g.items.length > 0);
    const isSecondary = isSecondaryParent(entry);
    const isSectionVisible =
      isSecondary && isSecondaryVisible && activeSectionId === entry.id;
    const isCollapsedSecondary =
      isSecondary && Boolean(secondaryCollapsedBySection[entry.id]);

    const isActive = activeSectionId === entry.id;
    const hasDot = parentHasBadgeDot(entry);

    if (isSecondary) {
      if (isSectionVisible || groups.length === 0) {
        return (
          <RailTooltipLink
            key={entry.id}
            entry={entry}
            isActive={isActive}
            hasBadgeDot={hasDot}
            onNavigate={notifyNavigationStart}
          />
        );
      }
      return (
        <RailFlyoutItem
          key={entry.id}
          entry={entry}
          groups={groups}
          isActive={isActive}
          pathname={pathname}
          isCollapsedSecondary={isCollapsedSecondary}
          onPinSecondary={() => toggleSecondary(entry.id)}
          hasBadgeDot={hasDot}
          onNavigate={notifyNavigationStart}
        />
      );
    }

    if (groups.length > 0) {
      return (
        <RailFlyoutItem
          key={entry.id}
          entry={entry}
          groups={groups}
          isActive={isActive}
          pathname={pathname}
          hasBadgeDot={hasDot}
          onNavigate={notifyNavigationStart}
        />
      );
    }

    return (
      <RailTooltipLink
        key={entry.id}
        entry={entry}
        isActive={isActive}
        hasBadgeDot={hasDot}
        onNavigate={notifyNavigationStart}
      />
    );
  };

  const normPath = normalizeNavPath(pathname);

  return (
    <aside
      aria-label="Primary navigation"
      data-rail={isRail ? "true" : "false"}
      className={cn(
        "shell-sidebar-width relative flex h-dvh shrink-0 flex-col text-shell-text select-none overflow-hidden print:hidden",
        transparentCanvas ? "bg-transparent" : "bg-shell-bg",
        isRail ? "w-nav-rail" : "w-nav",
      )}
    >
      {/* 1. Header: Brand mark + Collapse toggle + Search + New button */}
      {isMobileDrilldown ? (
        <div className="flex shrink-0 items-center justify-between border-b border-shell-border px-3 py-2.5">
          <Button
            type="button"
            variant="tertiary"
            size="sm"
            onClick={() => setDrilldownSectionId(null)}
            className="h-8 gap-1.5 px-2 text-xs font-medium text-shell-text hover:bg-shell-nav-hover-bg hover:text-chrome-fg"
          >
            <ChevronLeftIcon className="size-3.5" aria-hidden="true" />
            <span>{drilldownParent?.title ?? "Back"}</span>
          </Button>
        </div>
      ) : (
        <div
          className={cn(
            "flex shrink-0 flex-col gap-2 pt-3 pb-2",
            isRail ? "items-center px-2" : "px-3.5",
          )}
        >
          <div
            className={cn(
              "flex items-center mb-1",
              isRail ? "justify-center" : "justify-between px-1 -mr-2.5",
            )}
          >
            {isRail ? (
              <div className="group/rail-brand relative flex size-7 items-center justify-center">
                <Link
                  href={hrefFor("/")}
                  className={cn(
                    "flex items-center justify-center rounded-lg p-0.5",
                    "transition-[transform,opacity] duration-fast ease-standard",
                    "group-hover/rail-brand:pointer-events-none group-hover/rail-brand:scale-75 group-hover/rail-brand:opacity-0",
                    "group-focus-within/rail-brand:pointer-events-none group-focus-within/rail-brand:scale-75 group-focus-within/rail-brand:opacity-0",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-chrome-ring",
                  )}
                >
                  <CoridawnMark
                    monochrome
                    className="size-6 shrink-0 text-steel-600"
                  />
                  <span className="sr-only">Coridawn Home</span>
                </Link>

                {!isSettingsMode && (
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <Button
                          type="button"
                          variant="tertiary"
                          size="icon"
                          aria-label="Expand sidebar"
                          onClick={toggleCollapsed}
                          className={cn(
                            "pointer-events-none absolute inset-0 m-auto size-7 scale-75 rounded-lg opacity-0",
                            "text-shell-text-muted hover:bg-shell-hover-bg hover:text-chrome-fg",
                            "transition-[transform,opacity,background-color,color] duration-fast ease-standard",
                            "group-hover/rail-brand:pointer-events-auto group-hover/rail-brand:scale-100 group-hover/rail-brand:opacity-100",
                            "group-focus-within/rail-brand:pointer-events-auto group-focus-within/rail-brand:scale-100 group-focus-within/rail-brand:opacity-100",
                            "focus-visible:pointer-events-auto focus-visible:scale-100 focus-visible:opacity-100",
                          )}
                        />
                      }
                    >
                      <PanelLeftIcon aria-hidden="true" />
                    </TooltipTrigger>
                    <TooltipPopup side="right" sideOffset={16}>
                      Expand sidebar{" "}
                      <Kbd variant="shell" className="ml-1.5">
                        &#91;
                      </Kbd>
                    </TooltipPopup>
                  </Tooltip>
                )}
              </div>
            ) : (
              <>
                <Link
                  href={hrefFor("/")}
                  className="flex items-center gap-2 rounded-lg p-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-chrome-ring"
                >
                  <CoridawnMark
                    monochrome
                    className="size-6 shrink-0 text-steel-600"
                  />
                  <span className="whitespace-nowrap overflow-hidden text-sm font-semibold tracking-tight text-shell-hover-text">
                    Coridawn
                  </span>
                </Link>

                {!isSettingsMode && (
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <Button
                          type="button"
                          variant="tertiary"
                          size="icon"
                          aria-label="Collapse sidebar"
                          onClick={toggleCollapsed}
                          className="size-7 rounded-lg text-shell-text-muted transition-colors duration-fast hover:bg-shell-hover-bg hover:text-shell-hover-text"
                        />
                      }
                    >
                      <PanelLeftIcon className="size-4" aria-hidden="true" />
                    </TooltipTrigger>
                    <TooltipPopup side="right" sideOffset={16}>
                      Collapse sidebar{" "}
                      <Kbd variant="shell" className="ml-1.5">
                        &#91;
                      </Kbd>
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
                    variant="tertiary"
                    size="icon"
                    aria-label="Search (Ctrl K)"
                    onClick={() => setCommandOpen(true)}
                    className="h-8 w-8 rounded-nav bg-transparent text-shell-text transition-colors duration-fast hover:bg-shell-nav-hover-bg hover:text-shell-hover-text"
                  />
                }
              >
                <SearchIcon className="shell-nav-icon size-4.5" aria-hidden="true" />
              </TooltipTrigger>
              <TooltipPopup side="right" sideOffset={16}>
                Search{" "}
                <Kbd
                  variant="shell"
                  className="ml-1.5 mr-1"
                  suppressHydrationWarning
                >
                  {isMac ? "⌘" : "Ctrl"}
                </Kbd>
                <Kbd variant="shell">K</Kbd>
              </TooltipPopup>
            </Tooltip>
          ) : (
            <Button
              type="button"
              variant="tertiary"
              onClick={() => setCommandOpen(true)}
              className="shell-search-pill h-8 [&>span]:w-full [&>span]:justify-between w-full justify-between rounded-nav border border-shell-border bg-shell-search-bg px-3 text-label font-normal text-shell-text-muted hover:bg-shell-search-hover-bg hover:text-shell-hover-text"
            >
              <span className="flex items-center gap-2 whitespace-nowrap overflow-hidden">
                <SearchIcon className="shell-nav-icon size-3.5 shrink-0 text-shell-text-muted" aria-hidden="true" />
                <span>Search</span>
              </span>
              <span
                aria-hidden="true"
                suppressHydrationWarning
                className="text-xs font-normal tracking-tight text-shell-text-muted"
              >
                {isMac ? "⌘K" : "Ctrl K"}
              </span>
            </Button>
          )}
        </div>
      )}

      {/* 3. Scrollable nav region with smooth CSS mask edge fades */}
      <div className="relative flex min-h-0 flex-1 flex-col">
        <nav
          ref={scrollRef}
          onScroll={updateScrollFades}
          onKeyDown={handleNavKeyDown}
          data-fade-top={fadeTop ? "true" : "false"}
          data-fade-bottom={fadeBottom ? "true" : "false"}
          aria-label={
            isMobileDrilldown ? `${drilldownParent?.title} menu` : "Main menu"
          }
          className={cn(
            "shell-nav-scroll shell-nav-scroll-mask flex-1 overflow-y-auto overflow-x-hidden py-1",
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
                    <div className="px-2.5 py-1 text-xs font-medium text-shell-text-muted">
                      {group.heading}
                    </div>
                  )}
                  {group.items.map((child) => {
                    const childHref = hrefFor(resolveEntryHref(child));
                    const childActive = isNavEntryActive(child, pathname);
                    return (
                      <Link
                        key={child.id}
                        href={childHref}
                        onClick={() => {
                          notifyNavigationStart(childHref);
                          setMobileDrawerOpen(false);
                          setDrilldownSectionId(null);
                        }}
                        aria-current={childActive ? "page" : undefined}
                        className={cn(
                          "flex h-nav-row items-center gap-2 rounded-nav px-2.5 text-label transition-colors duration-fast focus-visible:outline-none",
                          childActive
                            ? "shell-nav-active font-semibold text-chrome-fg"
                            : "font-medium text-shell-text hover:bg-shell-nav-hover-bg hover:text-chrome-fg",
                        )}
                      >
                        <span className="truncate">{child.title}</span>
                      </Link>
                    );
                  })}
                </div>
              ))}
            </div>
          ) : (
            /* Grouped Primary Items: Home | Starred (when >0) | Business | Books */
            <div
              ref={navListRef}
              data-indicator-active={indicatorActive ? "true" : "false"}
              className="relative flex flex-col"
            >
              {!isRail && <SlidingNavIndicators active={activeIndicator} />}
              {primaryGroups.map((group) => {
                if (group.id === "home") {
                  return (
                    <React.Fragment key="home">
                      <div className="flex flex-col gap-nav-gap">
                        {group.entries.map((entry) =>
                          isRail
                            ? renderRailEntry(entry)
                            : renderExpandedRow(entry),
                        )}
                      </div>

                      {/* Starred Group (Part B §B3.1 — hidden completely when 0 starred items) */}
                      {showStarredGroup && (
                        <div data-nav-group="starred" className="flex flex-col">
                          {isRail ? (
                            <div className="mt-1.5 flex flex-col items-center gap-1.5">
                              <div
                                role="separator"
                                className="mx-auto w-6 border-t border-shell-border"
                              />
                              <RailStarredFlyout
                                favorites={visibleFavorites}
                                pathname={pathname}
                                onManage={() =>
                                  fav?.setStarredManagerOpen(true)
                                }
                                onNavigate={notifyNavigationStart}
                              />
                            </div>
                          ) : (
                            <div className="flex flex-col">
                              <div className="group/starred-hdr flex items-center justify-between px-2.5 pt-3 pb-1">
                                <span
                                  id="primary-group-starred"
                                  className="text-xs font-medium text-shell-text-muted select-none"
                                >
                                  Starred
                                </span>
                                <Button
                                  type="button"
                                  variant="tertiary"
                                  size="sm"
                                  aria-label="Manage Starred"
                                  onClick={() =>
                                    fav?.setStarredManagerOpen(true)
                                  }
                                  className="h-5 rounded px-1.5 text-xs text-shell-text-muted opacity-0 transition-opacity group-hover/starred-hdr:opacity-100 focus-visible:opacity-100 hover:bg-chrome-hover hover:text-chrome-fg"
                                >
                                  Edit
                                </Button>
                              </div>
                              <div
                                role="group"
                                aria-labelledby="primary-group-starred"
                                className="flex flex-col gap-nav-gap"
                              >
                                {visibleFavorites.map((item, idx) => (
                                  <ExpandedStarredRow
                                    key={item.targetKey}
                                    item={item}
                                    index={idx}
                                    total={visibleFavorites.length}
                                    isCurrent={
                                      normalizeNavPath(item.href) === normPath
                                    }
                                    onMove={handleMoveStar}
                                    onNavigate={notifyNavigationStart}
                                  />
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </React.Fragment>
                  );
                }

                const headingId = `primary-group-${group.id}`;
                return (
                  <div
                    key={group.id}
                    data-nav-group={group.id}
                    className="flex flex-col"
                  >
                    {isRail ? (
                      <div
                        role="separator"
                        className="mx-auto my-2 w-6 border-t border-shell-border"
                      />
                    ) : (
                      group.heading && (
                        <div
                          id={headingId}
                          className="px-2.5 pt-3 pb-1 text-xs font-medium text-shell-text-muted select-none"
                        >
                          {group.heading}
                        </div>
                      )
                    )}
                    <div
                      role="group"
                      aria-labelledby={
                        !isRail && group.heading ? headingId : undefined
                      }
                      className="flex flex-col gap-nav-gap"
                    >
                      {group.entries.map((entry) =>
                        isRail
                          ? renderRailEntry(entry)
                          : renderExpandedRow(entry),
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </nav>
      </div>

      {/* 4. Non-scrolling footer + living Chalkhill Blue fluid aurora trial dock */}
      {isRail ? (
        <div className="flex w-full shrink-0 flex-col items-center gap-1.5 px-2 py-2.5">
          <div className="flex w-full shrink-0 flex-col items-center gap-1 border-t border-shell-border pt-2.5">
            <Tooltip>
              <TooltipTrigger
                render={
                  <Link
                    href={hrefFor("/settings/company")}
                    aria-label="Settings"
                    aria-current={isSettingsMode ? "page" : undefined}
                    className={cn(
                      "flex h-7.5 w-8 items-center justify-center transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-chrome-ring",
                      isSettingsMode
                        ? "rounded-full bg-chrome-active text-chrome-fg"
                        : "rounded-nav text-shell-text hover:bg-shell-nav-hover-bg hover:text-chrome-fg",
                    )}
                  />
                }
              >
                <SettingsIcon className="shell-nav-icon" aria-hidden="true" />
              </TooltipTrigger>
              <TooltipPopup side="right" sideOffset={16}>
                Settings
              </TooltipPopup>
            </Tooltip>

            <AlertsPopover side="right" />
            <CompanySwitcherPopover initialTenant={initialTenant} mode="rail" />

            {isBillingEnabled() &&
              (!initialBillingSummary ||
                initialBillingSummary.isTrial ||
                initialBillingSummary.status === "past_due" ||
                initialBillingSummary.isWriteBlocked) && (
                <div className="mt-1 shell-trial-rail-wrap">
                  {!initialBillingSummary?.isWriteBlocked && (
                    <span aria-hidden="true" className="shell-trial-rail-halo" />
                  )}
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <Link
                          href={
                            initialBillingSummary?.isDemo
                              ? "/companies/new"
                              : hrefFor(
                                  initialBillingSummary?.status === "past_due"
                                    ? "/billing"
                                    : "/billing/plans",
                                )
                          }
                          data-testid="sidebar-billing-pill"
                          aria-label={
                            initialBillingSummary?.isDemo
                              ? "Sample Workspace · Create real company"
                              : initialBillingSummary?.isWriteBlocked
                                ? "Locked · Renew plan"
                                : initialBillingSummary?.status === "past_due"
                                  ? "Payment past due · Fix"
                                  : "Choose plan"
                          }
                          className={cn(
                            "relative z-10 flex size-8 items-center justify-center rounded-full transition-transform duration-fast ease-[cubic-bezier(0.22,1,0.36,1)] hover:scale-105 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                            initialBillingSummary?.isWriteBlocked
                              ? "bg-fill-critical text-primary-foreground shadow-button-critical"
                              : "bg-card text-foreground shadow-100",
                          )}
                        />
                      }
                    >
                      <SparklesIcon className="size-4 shrink-0" aria-hidden={true} />
                    </TooltipTrigger>
                    <TooltipPopup side="right" sideOffset={16}>
                      {initialBillingSummary?.isDemo
                        ? "Sample Workspace · Create real company"
                        : initialBillingSummary?.isWriteBlocked
                          ? "Locked · Renew plan"
                          : initialBillingSummary?.status === "past_due"
                            ? "Payment past due · Fix"
                            : "Choose plan"}
                    </TooltipPopup>
                  </Tooltip>
                </div>
              )}
          </div>
        </div>
      ) : (
        <div className="shell-trial-dock flex shrink-0 flex-col gap-0.5 px-5 pt-2 pb-3">
          {renderLocalAurora && shouldShowTrialAurora(initialBillingSummary) && (
            <ShellTrialAurora />
          )}

          <div className="relative z-10 flex flex-col h-nav-row gap-0.5 -mx-2.5">
            <Link
              href={hrefFor("/settings/company")}
              onClick={() => {
                if (forceExpanded) setMobileDrawerOpen(false);
              }}
              aria-current={isSettingsMode ? "page" : undefined}
              className={cn(
                "group/row flex h-full flex-1 items-center gap-2 rounded-nav px-2.5 text-label font-medium whitespace-nowrap overflow-hidden transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-chrome-ring",
                isSettingsMode
                  ? "shell-nav-active font-semibold text-chrome-fg"
                  : "text-shell-text hover:bg-shell-nav-hover-bg hover:text-chrome-fg",
              )}
            >
              <SettingsIcon className="shell-nav-icon size-4.5 shrink-0" aria-hidden="true" />
              <span className="truncate">Settings</span>
            </Link>
          </div>

          {/* Company switcher and alerts */}
          <div className="relative z-10 flex items-center justify-between -ml-2.5 -mr-1 gap-nav-gap mt-1">
            <CompanySwitcherPopover
              initialTenant={initialTenant}
              mode="expanded"
            />
            <AlertsPopover side="right" />
          </div>

          {isBillingEnabled() && (
            <div className="relative z-10 flex flex-col gap-1.5 w-full border-t border-chrome-border/60 pt-3 mt-2">
              {initialBillingSummary?.isWriteBlocked ? (
                <Button
                  render={
                    <Link
                      href={hrefFor("/billing/plans")}
                      data-testid="sidebar-billing-pill"
                    />
                  }
                  variant="primary"
                  tone="critical"
                  size="md"
                  className="w-full text-xs truncate"
                >
                  Locked · Renew plan
                </Button>
              ) : initialBillingSummary?.status === "past_due" ? (
                <Button
                  render={
                    <Link
                      href={hrefFor("/billing")}
                      data-testid="sidebar-billing-pill"
                    />
                  }
                  variant="secondary"
                  size="md"
                  className="shell-trial-cta w-full text-xs truncate"
                >
                  Payment past due · Fix
                </Button>
              ) : initialBillingSummary?.isDemo ? (
                <div className="flex flex-col gap-1.5">
                  <div
                    data-testid="sidebar-trial-status"
                    className="flex items-center justify-between gap-2 px-1 text-xs font-medium text-foreground"
                  >
                    <span className="truncate">Sample Workspace</span>
                    <span className="shrink-0 font-semibold text-chrome-fg-muted">
                      No charge
                    </span>
                  </div>
                  <Link
                    href="/companies/new"
                    data-testid="sidebar-billing-pill"
                    className="shell-trial-cta inline-flex h-control-md w-full items-center justify-center gap-1.5 px-3 text-xs whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-shell-bg"
                  >
                    <SparklesIcon className="relative z-10 size-3.5 shrink-0" aria-hidden={true} />
                    <span className="relative z-10 truncate">Create real company</span>
                  </Link>
                </div>
              ) : initialBillingSummary && !initialBillingSummary.isTrial ? (
                <Link
                  href={hrefFor("/billing")}
                  data-testid="sidebar-billing-pill"
                  className="flex items-center justify-between rounded-nav px-2.5 py-1.5 text-xs text-shell-text transition-colors hover:bg-shell-nav-hover-bg hover:text-chrome-fg"
                >
                  <span className="truncate font-medium">
                    {initialBillingSummary.planDisplayName} Plan
                  </span>
                  <span className="text-xs text-shell-text-muted">Manage</span>
                </Link>
              ) : (
                <>
                  {initialBillingSummary && (
                    <div
                      data-testid="sidebar-trial-status"
                      className="flex items-center justify-between px-1 text-xs font-medium text-foreground"
                    >
                      <span>{initialBillingSummary.planDisplayName} Trial</span>
                      <span className="tabular-nums font-semibold text-chrome-fg-muted">
                        {initialBillingSummary.trialDaysLeft}d left
                      </span>
                    </div>
                  )}
                  <Link
                    href={hrefFor("/billing/plans")}
                    data-testid="sidebar-billing-pill"
                    className="shell-trial-cta inline-flex h-control-md w-full items-center justify-center gap-1.5 px-3 text-xs whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-shell-bg"
                  >
                    <SparklesIcon className="relative z-10 size-3.5 shrink-0" aria-hidden={true} />
                    <span className="relative z-10 truncate">Choose plan</span>
                  </Link>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </aside>
  );
}
