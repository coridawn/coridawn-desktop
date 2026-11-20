"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  getSecondaryNav,
  isEntryStarrable,
  isNavEntryActive,
  resolveEntryHref,
  type NavEntry,
} from "@/config/nav-manifest";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { ChevronLeftIcon } from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";
import { useOptionalFavorites } from "./favorites-context";
import { getNavIcon } from "./nav-icons";
import { SidebarRowMenu } from "./popovers/sidebar-row-menu";
import { SecondarySidebarShell } from "./secondary-sidebar-shell";
import { useShell } from "./shell-context";
import { StarToggle } from "./star-toggle";

function SectionSidebarRow({
  item,
  parentTitle,
  isCurrent,
  isPending,
  badgeCount,
  onNavigate,
}: {
  item: NavEntry;
  parentTitle: string;
  isCurrent: boolean;
  isPending: boolean;
  badgeCount: number;
  onNavigate: (href: string) => void;
}) {
  const router = useRouter();
  const [menuOpen, setMenuOpen] = React.useState(false);
  const longPressTimerRef = React.useRef<number | null>(null);
  const href = resolveEntryHref(item);
  const targetKey = `nav:${item.id}`;
  const starrable = isEntryStarrable(item);

  const handlePrefetch = () => {
    try {
      router.prefetch(href);
    } catch {
      // ignore
    }
  };

  return (
    <li
      className="group/row relative"
      onContextMenu={(e) => {
        e.preventDefault();
        setMenuOpen(true);
      }}
      onTouchStart={() => {
        if (longPressTimerRef.current) {
          window.clearTimeout(longPressTimerRef.current);
        }
        longPressTimerRef.current = window.setTimeout(() => {
          setMenuOpen(true);
        }, 450);
      }}
      onTouchEnd={() => {
        if (longPressTimerRef.current) {
          window.clearTimeout(longPressTimerRef.current);
          longPressTimerRef.current = null;
        }
      }}
    >
      <div
        className={cn(
          "flex h-nav-row items-center justify-between gap-1 rounded-nav px-2.5 text-label whitespace-nowrap overflow-hidden transition-colors duration-fast",
          isCurrent
            ? "shell-nav-active font-semibold text-white"
            : isPending
              ? "bg-white/10 font-medium text-white"
              : "font-medium text-shell-text hover:bg-shell-nav-hover-bg hover:text-white",
        )}
      >
        <Link
          href={href}
          title={item.title}
          aria-current={isCurrent ? "page" : undefined}
          onMouseEnter={handlePrefetch}
          onFocus={handlePrefetch}
          onClick={() => onNavigate(href)}
          className="flex min-w-0 flex-1 items-center h-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 rounded-nav"
        >
          <span className="truncate">{item.title}</span>
        </Link>

        <div className="flex items-center gap-0.5 shrink-0">
          {badgeCount > 0 && (
            <span
              data-slot="badge"
              data-badge-key={item.badgeKey}
              className="rounded-full bg-white/14 px-1.5 py-0.5 text-xs font-medium leading-none tabular-nums text-white"
            >
              {badgeCount > 99 ? "99+" : badgeCount}
            </span>
          )}

          {starrable && (
            <StarToggle
              targetKey={targetKey}
              label={item.title}
              href={href}
              icon={item.icon}
              parentLabel={parentTitle}
              surface="dark"
              className={cn(
                "size-5",
                "opacity-0 group-hover/row:opacity-100 group-focus-within/row:opacity-100 data-[pressed=true]:opacity-100",
              )}
            />
          )}

          <SidebarRowMenu
            targetKey={targetKey}
            label={item.title}
            href={href}
            icon={item.icon}
            parentLabel={parentTitle}
            open={menuOpen}
            onOpenChange={setMenuOpen}
          />
        </div>
      </div>
    </li>
  );
}

export function SectionSidebar(): React.ReactElement | null {
  const pathname = usePathname() || "/";
  const {
    activeSectionId,
    activeChildId,
    isSecondaryVisible,
    hideAdvanced,
    leaveSection,
    pendingHref,
    notifyNavigationStart,
  } = useShell();
  const fav = useOptionalFavorites();

  // Track client-side navigation to animate smoothly between sections
  const [mounted, setMounted] = React.useState(false);
  const prevSectionRef = React.useRef<string | null>(activeSectionId);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  const secondaryNav = React.useMemo(() => {
    if (!activeSectionId) return null;
    return getSecondaryNav(activeSectionId, { hideAdvanced });
  }, [activeSectionId, hideAdvanced]);

  const isCrossFading = mounted && prevSectionRef.current !== activeSectionId;
  React.useEffect(() => {
    prevSectionRef.current = activeSectionId;
  }, [activeSectionId]);

  if (!isSecondaryVisible || !secondaryNav) {
    return null;
  }

  const { parent, groups } = secondaryNav;
  const ParentIcon = getNavIcon(parent.icon);
  const badgeCounts = fav?.badgeCounts ?? {
    poNeedsMyApproval: 0,
    draftCount: 0,
  };

  return (
    <SecondarySidebarShell
      ariaLabel={`${parent.title} navigation`}
      widthClassName="w-nav-secondary"
      entering={mounted && !isCrossFading}
      className={cn(
        isCrossFading && "animate-in fade-in-50 duration-150 ease-standard",
      )}
      header={
        <div className="flex items-center px-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={leaveSection}
            aria-label={`${parent.title} — Back`}
            className="h-8 w-full justify-start gap-1.5 rounded-lg px-2 text-sm font-semibold text-white transition-colors duration-fast hover:bg-shell-nav-hover-bg hover:text-white focus-visible:ring-2 focus-visible:ring-white/40"
          >
            <ChevronLeftIcon className="size-4 shrink-0" aria-hidden="true" />
            <ParentIcon
              className="size-4 shrink-0 text-shell-text-muted"
              aria-hidden={true}
            />
            <span className="truncate">{parent.title}</span>
          </Button>
        </div>
      }
    >
      <div
        id={`section-nav-${parent.id}`}
        className="flex flex-col gap-3"
        onKeyDown={(e) => {
          if (e.key === "Escape" || e.key === "ArrowLeft") {
            const primaryParent = document.querySelector<HTMLElement>(
              `[data-nav-parent="${parent.id}"]`,
            );
            if (primaryParent) {
              e.preventDefault();
              primaryParent.focus();
            }
          }
        }}
      >
        {groups.map((group, groupIdx) => {
          const headingId = group.heading
            ? `nav-heading-${parent.id}-${groupIdx}`
            : undefined;

          return (
            <div
              key={group.heading ?? `group-${groupIdx}`}
              className="flex flex-col"
            >
              {group.heading && (
                <div
                  id={headingId}
                  className="px-2.5 pt-2 pb-1 text-xs font-medium text-shell-text-muted select-none"
                >
                  {group.heading}
                </div>
              )}
              <ul
                aria-labelledby={headingId}
                className="flex flex-col gap-nav-gap"
              >
                {group.items.map((item) => {
                  const isCurrent =
                    item.id === activeChildId ||
                    isNavEntryActive(item, pathname);
                  const href = resolveEntryHref(item);
                  const isPending =
                    !isCurrent &&
                    pendingHref !== null &&
                    pendingHref.split(/[?#]/)[0] === href.split(/[?#]/)[0];

                  const count =
                    item.badgeKey === "poNeedsMyApproval"
                      ? badgeCounts.poNeedsMyApproval
                      : item.badgeKey === "draftCount"
                        ? badgeCounts.draftCount
                        : 0;

                  return (
                    <SectionSidebarRow
                      key={item.id}
                      item={item}
                      parentTitle={parent.title}
                      isCurrent={isCurrent}
                      isPending={isPending}
                      badgeCount={count}
                      onNavigate={notifyNavigationStart}
                    />
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>
    </SecondarySidebarShell>
  );
}
