"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCompanyHref, useCompanyPathname } from "@/lib/company-urls";
import {
  getSecondaryNav,
  isEntryStarrable,
  isNavEntryActive,
  resolveEntryHref,
  type NavEntry,
} from "@/config/nav-manifest";
import { Button } from "@coridawn/ui/components/ui/button";
import { ChevronLeftIcon } from "@coridawn/ui/components/ui/icons";
import { cn } from "@coridawn/ui/lib/utils";
import { useOptionalFavorites } from "./favorites-context";
import { getNavIcon } from "./nav-icons";
import { SidebarRowMenu } from "./popovers/sidebar-row-menu";
import { SecondarySidebarShell } from "./secondary-sidebar-shell";
import { useShell } from "./shell-context";
import { StarToggle } from "./star-toggle";

function SectionSidebarRow({
  item,
  index,
  parentTitle,
  isCurrent,
  isPending,
  badgeCount,
  onNavigate,
}: {
  item: NavEntry;
  index: number;
  parentTitle: string;
  isCurrent: boolean;
  isPending: boolean;
  badgeCount: number;
  onNavigate: (href: string) => void;
}) {
  const router = useRouter();
  const [menuOpen, setMenuOpen] = React.useState(false);
  const longPressTimerRef = React.useRef<number | null>(null);
  const href = useCompanyHref()(resolveEntryHref(item));
  const targetKey = `nav:${item.id}`;
  const starrable = isEntryStarrable(item);
  const Icon = getNavIcon(item.icon);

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
      style={{ "--nav-item-index": index } as React.CSSProperties}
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
        data-nav-row="true"
        className={cn(
          "shell-nav-row-inner relative z-10 flex h-nav-row items-center justify-between gap-1 rounded-nav px-2.5 text-label whitespace-nowrap overflow-hidden transition-colors duration-fast",
          isCurrent
            ? "shell-nav-active font-semibold text-chrome-fg"
            : isPending
              ? "bg-chrome-hover font-medium text-chrome-fg"
              : "font-medium text-shell-text hover:bg-shell-nav-hover-bg hover:text-chrome-fg",
        )}
      >
        <Link
          href={href}
          title={item.title}
          aria-current={isCurrent ? "page" : undefined}
          onMouseEnter={handlePrefetch}
          onFocus={handlePrefetch}
          onClick={() => onNavigate(href)}
          className="flex min-w-0 flex-1 items-center gap-2 h-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-chrome-ring rounded-nav"
        >
          <Icon
            className={cn(
              "shell-nav-icon size-4 shrink-0",
              isCurrent ? "text-chrome-fg" : "text-shell-text-muted",
            )}
            aria-hidden={true}
          />
          <span className="truncate">{item.title}</span>
        </Link>

        {badgeCount > 0 && (
          <span
            data-slot="badge"
            data-badge-key={item.badgeKey}
            className="shrink-0 rounded-full bg-chrome-active px-1.5 py-0.5 text-xs font-medium leading-none tabular-nums text-chrome-fg"
          >
            {badgeCount > 99 ? "99+" : badgeCount}
          </span>
        )}

        <div
          className={cn(
            "shrink-0 items-center gap-0.5",
            menuOpen
              ? "flex w-auto overflow-visible"
              : "hidden w-0 overflow-hidden group-hover/row:flex group-hover/row:w-auto group-hover/row:overflow-visible group-focus-within/row:flex group-focus-within/row:w-auto group-focus-within/row:overflow-visible",
          )}
        >
          {starrable && (
            <StarToggle
              targetKey={targetKey}
              label={item.title}
              href={href}
              icon={item.icon}
              parentLabel={parentTitle}
              surface="dark"
              className="size-5"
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
  const pathname = useCompanyPathname();
  const hrefFor = useCompanyHref();
  const {
    activeSectionId,
    activeChildId,
    isSecondaryVisible,
    hideAdvanced,
    cpcEnabled,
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
    return getSecondaryNav(activeSectionId, { hideAdvanced, cpcEnabled });
  }, [activeSectionId, hideAdvanced, cpcEnabled]);

  const isCrossFading = mounted && prevSectionRef.current !== activeSectionId;
  React.useEffect(() => {
    prevSectionRef.current = activeSectionId;
  }, [activeSectionId]);

  if (!isSecondaryVisible || !secondaryNav) {
    return null;
  }

  const { parent, groups } = secondaryNav;
  const badgeCounts = fav?.badgeCounts ?? {
    poNeedsMyApproval: 0,
    draftCount: 0,
  };

  return (
    <SecondarySidebarShell
      ariaLabel={`${parent.title} navigation`}
      widthClassName="w-nav-secondary"
      navActiveKey={`${parent.id}|${activeChildId ?? ""}|${pathname}`}
      entering={mounted && !isCrossFading}
      className={cn(
        isCrossFading && "animate-in fade-in-50 duration-150 ease-standard",
      )}
      header={
        <div className="flex items-center -mx-1">
          <Button
            type="button"
            variant="tertiary"
            size="sm"
            onClick={leaveSection}
            aria-label={`${parent.title} — Back`}
            className="group h-8 w-auto justify-start gap-2 px-1.5 pr-3 font-semibold text-shell-text-hover bg-transparent!"
          >
            <ChevronLeftIcon className="size-4 shrink-0" aria-hidden="true" />
            <span
              className="back-label-stage min-w-0 leading-4"
              aria-hidden="true"
            >
              <span className="back-label-context truncate">
                {parent.title}
              </span>
              <span className="back-label-target">Back</span>
            </span>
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
        {(() => {
          let itemIndex = 0;
          return groups.map((group, groupIdx) => {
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
                    className="px-2.5 pt-1 pb-1 text-xs font-medium text-shell-text-muted select-none"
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
                    const href = hrefFor(resolveEntryHref(item));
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
                        index={itemIndex++}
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
          });
        })()}
      </div>
    </SecondarySidebarShell>
  );
}
