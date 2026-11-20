"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  getSettingsEntries,
  resolveSettingsEntry,
  type NavEntry,
} from "@/config/nav-manifest";
import type { Tenant } from "@/lib/tenant-context";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  ChevronLeftIcon,
  SearchIcon,
  XIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";
import { getNavIcon } from "./nav-icons";
import { useShell } from "./shell-context";
import { CompanySwitcherPopover } from "./popovers/company-switcher-popover";
import { UserMenuPopover } from "./popovers/user-menu-popover";
import { SecondarySidebarShell } from "./secondary-sidebar-shell";

export function SettingsSidebar({
  initialTenant,
}: {
  initialTenant?: Tenant | null;
}) {
  const pathname = usePathname() || "/settings/profile";
  const { leaveSettings } = useShell();
  const [query, setQuery] = React.useState("");
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => {
    const id = window.requestAnimationFrame(() => setMounted(true));
    return () => window.cancelAnimationFrame(id);
  }, []);

  const billingEnabled =
    typeof process !== "undefined" &&
    (process.env.NEXT_PUBLIC_BILLING_ENABLED === "true" ||
      process.env.NODE_ENV !== "production");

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
      header={
        <>
          {/* Back header */}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={leaveSettings}
            aria-label="Back to app"
            className="h-8 w-fit justify-start gap-1.5 rounded-lg px-2 text-sm font-semibold text-white transition-colors duration-fast hover:bg-shell-nav-hover-bg hover:text-white focus-visible:ring-2 focus-visible:ring-white/40"
          >
            <ChevronLeftIcon className="size-4" aria-hidden="true" />
            <span>Settings</span>
          </Button>

          {/* Real Controlled Settings Search Input (defect 7.1 fix) */}
          <div className="relative flex h-7.5 w-full items-center rounded-nav bg-shell-search-bg px-2.5 text-sm font-normal text-shell-text-muted transition-colors duration-fast hover:bg-shell-search-hover-bg focus-within:ring-2 focus-within:ring-white/40">
            <SearchIcon className="size-3.5 shrink-0" aria-hidden="true" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") setQuery("");
              }}
              placeholder="Search settings"
              aria-label="Search settings"
              className="ml-2 w-full bg-transparent text-sm font-normal text-white placeholder:text-shell-text-muted focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Clear search"
                className="flex size-4 items-center justify-center rounded-full text-shell-text-muted hover:text-white"
              >
                <XIcon className="size-3" aria-hidden="true" />
              </button>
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
          {groupedSettings.map((group, groupIdx) => {
            const headingId = `settings-heading-${groupIdx}`;
            return (
              <div key={group.heading} className="flex flex-col">
                <div
                  id={headingId}
                  className="px-2.5 pt-2 pb-1 text-2xs font-semibold uppercase tracking-wider text-shell-text-muted select-none"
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
                    return (
                      <li key={item.id}>
                        <Link
                          href={item.href ?? "/settings/profile"}
                          aria-current={isActive ? "page" : undefined}
                          className={cn(
                            "flex h-nav-row items-center gap-2 rounded-nav px-2.5 text-label whitespace-nowrap overflow-hidden transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40",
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
                          <span className="truncate">{item.title}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="flex flex-col gap-nav-gap">
          {filtered.map((item) => {
            const Icon = getNavIcon(item.icon);
            const isActive = item.id === activeEntry.id;
            return (
              <Link
                key={item.id}
                href={item.href ?? "/settings/profile"}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "flex h-nav-row items-center gap-2 rounded-nav px-2.5 text-label whitespace-nowrap overflow-hidden transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40",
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
                <span className="truncate">{item.title}</span>
              </Link>
            );
          })}
        </div>
      )}
    </SecondarySidebarShell>
  );
}
