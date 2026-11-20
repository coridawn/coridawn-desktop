"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  getSettingsEntries,
  resolveSettingsEntry,
} from "@/config/nav-manifest";
import type { Tenant } from "@/lib/tenant-context";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  ChevronLeftIcon,
  SearchIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";
import { getNavIcon } from "./nav-icons";
import { useShell } from "./shell-context";
import { CompanySwitcherPopover } from "./popovers/company-switcher-popover";
import { UserMenuPopover } from "./popovers/user-menu-popover";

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
    process.env.NEXT_PUBLIC_BILLING_ENABLED === "true" ||
    process.env.NODE_ENV !== "production";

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
        item.keywords.some((k) => k.toLowerCase().includes(q)),
    );
  }, [allSettings, query]);

  return (
    <aside
      aria-label="Settings navigation"
      className={cn(
        "flex h-dvh w-nav-secondary shrink-0 flex-col border-l border-shell-border bg-shell-bg text-shell-text select-none transition-[transform,opacity] duration-base ease-enter delay-60 print:hidden",
        mounted ? "translate-x-0 opacity-100" : "-translate-x-3 opacity-0",
      )}
    >
      {/* Back header */}
      <div className="flex shrink-0 flex-col gap-2.5 px-2.5 pt-3 pb-2">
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

        {/* Settings search */}

        <Button
          type="button"
          variant="ghost"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="h-7.5 w-full justify-between rounded-nav bg-shell-search-bg pl-2.5 pr-1.5 text-sm font-normal text-shell-text-muted transition-colors duration-fast hover:bg-shell-search-hover-bg"
        >
          <span className="flex items-center gap-2">
            <SearchIcon className="size-3.5 shrink-0" aria-hidden="true" />
            <span>Search settings</span>
          </span>
        </Button>

        {/* Company identity card */}
        <CompanySwitcherPopover
          initialTenant={initialTenant}
          mode="settings-card"
          className="max-w-full"
        />
      </div>

      {/* Flat icon + label settings list */}
      <nav
        aria-label="Settings sections"
        className="shell-nav-scroll flex-1 overflow-y-auto px-2.5 py-1"
      >
        {filtered.length === 0 ? (
          <p className="px-2.5 py-4 text-xs text-shell-text-muted">
            No settings found
          </p>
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
                  <span className="truncate">{item.title}</span>
                </Link>
              );
            })}
          </div>
        )}
      </nav>

      {/* Pinned bottom user card */}
      <div className="shrink-0 border-t border-shell-border px-2 py-2">
        <UserMenuPopover />
      </div>
    </aside>
  );
}
