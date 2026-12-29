"use client";

import * as React from "react";
import NextLink from "next/link";

function Link({
  prefetch = false,
  ...props
}: React.ComponentProps<typeof NextLink>) {
  return <NextLink prefetch={prefetch} {...props} />;
}
import {
  getSettingsEntries,
  resolveSettingsEntry,
  type NavEntry,
} from "@/config/nav-manifest";
import { useCompanyHref, useCompanyPathname } from "@/lib/company-urls";
import { isBillingEnabled } from "@/lib/billing-flag";
import type { Tenant } from "@/lib/tenant-context";
import { Button } from "@coridawn/ui/components/ui/button";
import { Input } from "@coridawn/ui/components/ui/input";
import {
  ChevronLeftIcon,
  SearchIcon,
  XIcon,
} from "@coridawn/ui/components/ui/icons";
import { cn } from "@coridawn/ui/lib/utils";
import { getNavIcon } from "./nav-icons";
import { useShell } from "./shell-context";
import { CompanySwitcherPopover } from "./popovers/company-switcher-popover";
import { UserMenuPopover } from "./popovers/user-menu-popover";
import { SecondarySidebarShell } from "./secondary-sidebar-shell";

export function SettingsSidebar({
  initialTenant,
  widthClassName = "w-nav-secondary",
  isOpen = true,
  transparentCanvas = false,
}: {
  initialTenant?: Tenant | null;
  widthClassName?: string;
  isOpen?: boolean;
  transparentCanvas?: boolean;
}) {
  const rawPathname = useCompanyPathname();
  const pathname = rawPathname === "/" ? "/settings/profile" : rawPathname;
  const hrefFor = useCompanyHref(initialTenant?.handle);
  const { leaveSettings } = useShell();
  const [query, setQuery] = React.useState("");
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => {
    const id = window.requestAnimationFrame(() => setMounted(true));
    return () => window.cancelAnimationFrame(id);
  }, []);

  const searchInputRef = React.useRef<HTMLInputElement | null>(null);
  React.useEffect(() => {
    if (!isOpen) return;
    const id = window.requestAnimationFrame(() => {
      searchInputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(id);
  }, [isOpen]);

  const billingEnabled = isBillingEnabled();

  const rawSlug = pathname.replace(/^\/settings\/?/, "").split("/")[0];
  const activeEntry = resolveSettingsEntry(rawSlug || undefined);

  const allSettings = React.useMemo(
    () => getSettingsEntries(billingEnabled),
    [billingEnabled],
  );

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allSettings;
    return allSettings.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.keywords.some((k) => k.toLowerCase().includes(q)) ||
        item.aliases?.some((a) => a.toLowerCase().includes(q)),
    );
  }, [allSettings, query]);

  // Group settings into sections if not searching
  const groupedSettings = React.useMemo(() => {
    if (query.trim()) return null;
    const map = new Map<string, NavEntry[]>();
    for (const item of filtered) {
      const g = item.group ?? "General";
      const list = map.get(g);
      if (list) list.push(item);
      else map.set(g, [item]);
    }
    return Array.from(map.entries()).map(([heading, items]) => ({
      heading,
      items,
    }));
  }, [filtered, query]);

  return (
    <SecondarySidebarShell
      ariaLabel="Settings navigation"
      entering={mounted}
      widthClassName={widthClassName}
      navActiveKey={`${activeEntry.id}|${query}|${isOpen}`}
      enableSlidingIndicators={isOpen}
      staggerKey={isOpen ? "settings-open" : "settings-closed"}
      transparentCanvas={transparentCanvas}
      className={cn(
        "border-r border-shell-border",
        widthClassName === "w-nav" ? "border-l-0" : "border-l",
      )}
      header={
        <>
          {/* Back header */}
          <Button
            type="button"
            variant="tertiary"
            size="sm"
            onClick={leaveSettings}
            aria-label="Settings — Back to app"
            className="group h-8 w-fit justify-start gap-2 rounded-lg px-1.5 pr-3 text-sm font-semibold text-chrome-fg bg-transparent! hover:bg-transparent! hover:text-chrome-fg focus-visible:ring-2 focus-visible:ring-chrome-ring"
          >
            <ChevronLeftIcon className="size-4 shrink-0" aria-hidden="true" />
            <span
              className="back-label-stage min-w-0 leading-4"
              aria-hidden="true"
            >
              <span className="back-label-context truncate">Settings</span>
              <span className="back-label-target">Back</span>
            </span>
          </Button>

          {/* Real Controlled Settings Search Input (defect 7.1 fix) */}
          <div className="relative flex w-full items-center">
            <SearchIcon
              className="pointer-events-none absolute left-2.5 size-3.5 shrink-0 text-shell-text-muted z-10"
              aria-hidden="true"
            />
            <Input
              ref={searchInputRef}
              type="text"
              size="sm"
              variant="ghost"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") setQuery("");
              }}
              placeholder="Search settings"
              aria-label="Search settings"
              className="shell-search-pill h-8 w-full rounded-nav border border-shell-border bg-shell-search-bg pl-8 pr-7 text-label font-normal text-shell-hover-text placeholder:text-shell-text-muted hover:bg-shell-search-hover-bg focus-within:ring-2 focus-within:ring-chrome-ring"
            />
            {query && (
              <Button
                type="button"
                variant="tertiary"
                size="icon"
                onClick={() => setQuery("")}
                aria-label="Clear search"
                className="absolute right-1.5 size-6 rounded-full p-0 text-shell-text-muted hover:bg-transparent hover:text-chrome-fg z-10"
              >
                <XIcon className="size-3" aria-hidden="true" />
              </Button>
            )}
          </div>

          {/* Company identity card */}
          <CompanySwitcherPopover
            initialTenant={initialTenant}
            mode="settings-card"
            className="max-w-full"
          />
        </>
      }
      footer={<UserMenuPopover />}
    >
      {filtered.length === 0 ? (
        <p className="px-2.5 py-4 text-xs text-shell-text-muted">
          No settings found
        </p>
      ) : groupedSettings ? (
        <div className="flex flex-col gap-3">
          {(() => {
            let itemIndex = 0;
            return groupedSettings.map((group, groupIdx) => {
              const headingId = `settings-heading-${groupIdx}`;
              return (
                <div key={group.heading} className="flex flex-col">
                  <div
                    id={headingId}
                    className="px-2.5 pt-2 pb-1 text-xs font-medium text-shell-text-muted select-none"
                  >
                    {group.heading}
                  </div>
                  <ul
                    aria-labelledby={headingId}
                    className="flex flex-col gap-nav-gap"
                  >
                    {group.items.map((item) => {
                      const Icon = getNavIcon(item.icon);
                      const isActive = item.id === activeEntry.id;
                      const currentIdx = itemIndex++;
                      return (
                        <li
                          key={item.id}
                          style={
                            {
                              "--nav-item-index": currentIdx,
                            } as React.CSSProperties
                          }
                        >
                          <Link
                            href={hrefFor(item.href ?? "/settings/profile")}
                            data-nav-row="true"
                            aria-current={isActive ? "page" : undefined}
                            className={cn(
                              "shell-nav-row-inner relative z-10 flex h-nav-row items-center gap-2 rounded-nav px-2.5 text-label whitespace-nowrap overflow-hidden transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-chrome-ring",
                              isActive
                                ? "shell-nav-active font-semibold text-chrome-fg"
                                : "font-medium text-shell-text hover:bg-shell-nav-hover-bg hover:text-chrome-fg",
                            )}
                          >
                            <Icon
                              className={cn(
                                "shell-nav-icon size-4 shrink-0",
                                isActive ? "text-chrome-fg" : "text-shell-text-muted",
                              )}
                              aria-hidden={true}
                            />
                            <span className="truncate">{item.title}</span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            });
          })()}
        </div>
      ) : (
        <div className="flex flex-col gap-nav-gap">
          {filtered.map((item) => {
            const Icon = getNavIcon(item.icon);
            const isActive = item.id === activeEntry.id;
            return (
              <Link
                key={item.id}
                href={hrefFor(item.href ?? "/settings/profile")}
                data-nav-row="true"
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "shell-nav-row-inner relative z-10 flex h-nav-row items-center gap-2 rounded-nav px-2.5 text-label whitespace-nowrap overflow-hidden transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-chrome-ring",
                  isActive
                    ? "shell-nav-active font-semibold text-chrome-fg"
                    : "font-medium text-shell-text hover:bg-shell-nav-hover-bg hover:text-chrome-fg",
                )}
              >
                <Icon
                  className={cn(
                    "shell-nav-icon size-4 shrink-0",
                    isActive ? "text-chrome-fg" : "text-shell-text-muted",
                  )}
                  aria-hidden={true}
                />
                <span className="truncate">{item.title}</span>
              </Link>
            );
          })}
        </div>
      )}
    </SecondarySidebarShell>
  );
}
