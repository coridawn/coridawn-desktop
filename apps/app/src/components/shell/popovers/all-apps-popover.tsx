"use client";

import * as React from "react";
import Link from "next/link";
import { ModuleBadgeIcon, type ModuleBadgeId } from "@coridawn/ui";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@coridawn/ui/components/ui/popover";
import {
  ChevronRightIcon,
  LayoutGridIcon,
} from "@coridawn/ui/components/ui/icons";
import { cn } from "@coridawn/ui/lib/utils";
import { useCompanyHref, useCompanyPathname } from "@/lib/company-urls";
import { APP_MODULES, APP_MODULE_BY_ID } from "@/config/app-modules";
import { getNavIcon } from "../nav-icons";

const OPEN_DELAY_MS = 100;
const CLOSE_DELAY_MS = 180;

export function AllAppsPopover({
  activeModuleId,
  onSelect,
}: {
  activeModuleId: ModuleBadgeId | null;
  onSelect?: () => void;
}): React.ReactElement {
  const [open, setOpen] = React.useState(false);
  const [hoveredId, setHoveredId] = React.useState<ModuleBadgeId>(
    activeModuleId ?? APP_MODULES[0]!.id,
  );
  const hrefFor = useCompanyHref();
  const pathname = useCompanyPathname();
  const openTimerRef = React.useRef<number | null>(null);
  const closeTimerRef = React.useRef<number | null>(null);
  const openedByHoverAtRef = React.useRef<number>(0);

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
    if (activeModuleId) {
      setHoveredId(activeModuleId);
    }
  }, [activeModuleId]);

  const scheduleOpen = React.useCallback(() => {
    clearTimers();
    if (open) return;
    openTimerRef.current = window.setTimeout(() => {
      openedByHoverAtRef.current = Date.now();
      setOpen(true);
    }, OPEN_DELAY_MS);
  }, [clearTimers, open]);

  const scheduleClose = React.useCallback(() => {
    clearTimers();
    closeTimerRef.current = window.setTimeout(() => {
      setOpen(false);
    }, CLOSE_DELAY_MS);
  }, [clearTimers]);

  const currentModule = APP_MODULE_BY_ID.get(hoveredId) ?? APP_MODULES[0]!;

  return (
    <Popover
      open={open}
      onOpenChange={(nextOpen) => {
        clearTimers();
        if (!nextOpen && Date.now() - openedByHoverAtRef.current < 350) {
          // Clicking trigger immediately after hover-open keeps menu pinned open
          return;
        }
        setOpen(nextOpen);
      }}
    >
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="tertiary"
            aria-label="All apps"
            aria-expanded={open}
            data-all-apps-trigger="rail"
            onMouseEnter={scheduleOpen}
            onMouseLeave={scheduleClose}
            className={cn(
              "group h-auto w-full rounded-none bg-transparent px-0 py-1 text-center transition-colors duration-fast hover:bg-transparent active:bg-transparent data-pressed:bg-transparent data-[popup-open]:bg-transparent focus-visible:outline-none [&>span]:w-full [&>span]:flex-col [&>span]:items-center [&>span]:gap-1",
              open
                ? "text-primary-subtle-foreground"
                : "text-shell-text hover:text-chrome-fg",
            )}
          />
        }
      >
        <span
          data-rail-icon-slot="true"
          className={cn(
            "flex h-9 w-11 items-center justify-center rounded-xl transition-colors duration-fast group-focus-visible:outline-solid group-focus-visible:outline-2 group-focus-visible:outline-ring group-focus-visible:-outline-offset-2",
            open
              ? "bg-primary-subtle text-primary-subtle-foreground"
              : "bg-transparent text-shell-text group-hover:bg-shell-nav-hover-bg group-hover:text-chrome-fg group-active:bg-primary-subtle group-active:text-primary-subtle-foreground group-focus-visible:bg-shell-nav-hover-bg group-focus-visible:text-chrome-fg",
          )}
        >
          <LayoutGridIcon className="size-5 shrink-0" aria-hidden="true" />
        </span>
        <span className="max-w-full whitespace-nowrap text-rail-label font-medium">
          Apps
        </span>
      </PopoverTrigger>

      <PopoverContent
        side="right"
        align="start"
        sideOffset={10}
        collisionPadding={16}
        data-all-apps-flyout="true"
        onMouseEnter={clearTimers}
        onMouseLeave={scheduleClose}
        className="w-auto max-w-none overflow-visible rounded-2xl border-0 bg-surface p-0 text-foreground shadow-popover"
      >
        <div className="flex flex-row items-stretch">
          {/* Left Pane: 12 bespoke medallions */}
          <div
            data-all-apps-left="true"
            className="flex w-56 shrink-0 flex-col gap-0.5 p-2"
          >
            <div className="px-2.5 py-1.5 text-xs font-semibold text-muted-foreground select-none">
              All apps
            </div>
            {APP_MODULES.map((mod) => {
              const isSelected = mod.id === hoveredId;
              const isCurrent = mod.id === activeModuleId;
              return (
                <Link
                  key={mod.id}
                  href={hrefFor(mod.overviewHref)}
                  data-all-apps-module={mod.id}
                  onMouseEnter={() => setHoveredId(mod.id)}
                  onFocus={() => setHoveredId(mod.id)}
                  onClick={() => {
                    clearTimers();
                    setOpen(false);
                    onSelect?.();
                  }}
                  className={cn(
                    "group flex h-9 shrink-0 items-center justify-between gap-2 rounded-lg px-2 text-sm font-medium transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-chrome-ring",
                    isSelected
                      ? "bg-surface-hover text-foreground"
                      : isCurrent
                        ? "bg-primary-subtle text-primary"
                        : "text-foreground hover:bg-surface-hover",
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
                    className={cn(
                      "size-3.5 shrink-0 transition-colors",
                      isSelected ? "text-foreground" : "text-muted-foreground",
                    )}
                    aria-hidden="true"
                  />
                </Link>
              );
            })}
          </div>

          {/* Right Pane: Hovered module sub-pages */}
          <div
            data-all-apps-right="true"
            className="flex w-62 shrink-0 flex-col border-l border-shell-border p-3"
          >
            <div className="mb-2 flex items-center justify-between gap-2 border-b border-shell-border px-2 pb-2">
              <span className="flex min-w-0 items-center gap-2">
                <ModuleBadgeIcon
                  module={currentModule.id}
                  variant="medallion"
                  surface="none"
                  size="xs"
                />
                <span className="truncate text-sm font-semibold text-foreground">
                  {currentModule.title}
                </span>
              </span>
              <Link
                href={hrefFor(currentModule.overviewHref)}
                onClick={() => {
                  clearTimers();
                  setOpen(false);
                  onSelect?.();
                }}
                className="shrink-0 text-xs font-medium text-primary transition-colors hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-chrome-ring"
              >
                Open
              </Link>
            </div>

            <div className="flex flex-col gap-3">
              {currentModule.groups.map((grp) => (
                <div key={grp.id} className="flex flex-col gap-0.5">
                  {currentModule.groups.length > 1 && grp.heading && (
                    <div className="px-2 pb-0.5 text-xs font-semibold text-muted-foreground select-none">
                      {grp.heading}
                    </div>
                  )}
                  {grp.items.map((item) => {
                    const Icon = getNavIcon(item.icon);
                    const cleanItemPath = item.href.split(/[?#]/)[0] || "/";
                    const active = pathname === cleanItemPath;
                    return (
                      <Link
                        key={item.id}
                        href={hrefFor(item.href)}
                        data-all-apps-item={item.id}
                        onClick={() => {
                          clearTimers();
                          setOpen(false);
                          onSelect?.();
                        }}
                        className={cn(
                          "group flex h-8 shrink-0 items-center gap-2.5 rounded-lg px-2 text-sm font-medium transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-chrome-ring",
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
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
