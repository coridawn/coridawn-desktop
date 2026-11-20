"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  getSecondaryNav,
  isNavEntryActive,
  type NavEntry,
} from "@/config/nav-manifest";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { PanelLeftIcon } from "@indisoftpro/ui/components/ui/icons";
import { Kbd } from "@indisoftpro/ui/components/ui/kbd";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "@indisoftpro/ui/components/ui/tooltip";
import { cn } from "@indisoftpro/ui/lib/utils";
import { getNavIcon } from "./nav-icons";
import { useShell } from "./shell-context";
import { SecondarySidebarShell } from "./secondary-sidebar-shell";

export function SectionSidebar(): React.ReactElement | null {
  const pathname = usePathname() || "/";
  const searchParams = useSearchParams();
  const {
    activeSectionId,
    activeChildId,
    isSecondaryVisible,
    hideAdvanced,
    toggleSecondary,
  } = useShell();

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

  const isCrossFading =
    mounted && prevSectionRef.current !== activeSectionId;
  React.useEffect(() => {
    prevSectionRef.current = activeSectionId;
  }, [activeSectionId]);

  if (!isSecondaryVisible || !secondaryNav) {
    return null;
  }

  const { parent, groups } = secondaryNav;
  const ParentIcon = getNavIcon(parent.icon);

  return (
    <SecondarySidebarShell
      ariaLabel={`${parent.title} navigation`}
      entering={mounted && !isCrossFading}
      className={cn(
        isCrossFading && "animate-in fade-in-50 duration-150 ease-standard",
      )}
      header={
        <div className="flex items-center justify-between px-1">
          <div className="flex items-center gap-2 overflow-hidden">
            <span
              aria-hidden="true"
              className="flex size-6 shrink-0 items-center justify-center rounded-md bg-white/8 text-shell-text"
            >
              <ParentIcon className="size-4" aria-hidden={true} />
            </span>
            <span className="truncate text-sm font-semibold text-white">
              {parent.title}
            </span>
          </div>

          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label={`Collapse ${parent.title} sidebar`}
                  onClick={() => toggleSecondary(parent.id)}
                  className="size-7 rounded-lg text-shell-text-muted transition-colors duration-fast hover:bg-shell-hover-bg hover:text-white focus-visible:ring-2 focus-visible:ring-white/40"
                />
              }
            >
              <PanelLeftIcon className="size-4.5" aria-hidden="true" />
            </TooltipTrigger>
            <TooltipPopup side="right" sideOffset={16}>
              Collapse sidebar <Kbd className="ml-1.5">]</Kbd>
            </TooltipPopup>
          </Tooltip>
        </div>
      }
    >
      <div
        className="flex flex-col gap-3"
        onKeyDown={(e) => {
          if (e.key === "Escape" || e.key === "ArrowLeft") {
            // Return focus to primary rail parent link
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
            <div key={group.heading ?? `group-${groupIdx}`} className="flex flex-col">
              {group.heading && (
                <div
                  id={headingId}
                  className="px-2.5 pt-2 pb-1 text-2xs font-semibold uppercase tracking-wider text-shell-text-muted select-none"
                >
                  {group.heading}
                </div>
              )}
              <ul
                aria-labelledby={headingId}
                className="flex flex-col gap-nav-gap"
              >
                {group.items.map((item) => {
                  const Icon = getNavIcon(item.icon);
                  const isCurrent =
                    item.id === activeChildId ||
                    isNavEntryActive(item, pathname, {
                      type: searchParams?.get("type"),
                      side: searchParams?.get("side"),
                    });

                  const linkEl = (
                    <Link
                      href={item.href ?? "/"}
                      aria-current={isCurrent ? "page" : undefined}
                      className={cn(
                        "group/row flex h-nav-row items-center justify-between rounded-nav px-2.5 text-label whitespace-nowrap overflow-hidden transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40",
                        isCurrent
                          ? "shell-nav-active font-semibold text-white"
                          : "font-medium text-shell-text hover:bg-shell-nav-hover-bg hover:text-white",
                      )}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <Icon
                          className={cn(
                            "size-4 shrink-0 transition-colors",
                            isCurrent
                              ? "text-white"
                              : "text-shell-text group-hover/row:text-white",
                          )}
                          aria-hidden={true}
                        />
                        <span className="truncate">{item.title}</span>
                      </div>

                      {item.badgeKey && (
                        <span
                          data-slot="badge"
                          className="ml-1.5 flex size-2 shrink-0 rounded-full bg-amber-400"
                          title="Pending approval"
                        />
                      )}
                    </Link>
                  );

                  return (
                    <li key={item.id}>
                      {item.description ? (
                        <Tooltip>
                          <TooltipTrigger render={linkEl} />
                          <TooltipPopup side="right" sideOffset={12}>
                            {item.description}
                          </TooltipPopup>
                        </Tooltip>
                      ) : (
                        linkEl
                      )}
                    </li>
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
