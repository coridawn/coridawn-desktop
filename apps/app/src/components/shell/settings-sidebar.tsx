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
import { Input } from "@indisoftpro/ui/components/ui/input";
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
        "flex h-dvh w-[var(--nav-secondary-width)] shrink-0 flex-col border-l border-[var(--shell-border)] bg-[var(--shell-bg)] text-[var(--shell-text)] select-none transition-[transform,opacity] duration-[var(--motion-base)] ease-[var(--ease-enter)] delay-[60ms] print:hidden",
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
          className="h-8 w-fit justify-start gap-1.5 rounded-lg px-2 text-sm font-semibold text-white transition-colors duration-[var(--motion-fast)] hover:bg-[var(--shell-nav-hover-bg)] hover:text-white focus-visible:ring-2 focus-visible:ring-white/40"
        >
          <ChevronLeftIcon className="size-4" aria-hidden="true" />
          <span>Settings</span>
        </Button>

        {/* Settings search */}
        <div className="relative">
          <SearchIcon
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-[var(--shell-text-muted)]"
          />
          <Input
            size="sm"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search settings"
            aria-label="Search settings"
            className="h-[34px] rounded-[var(--nav-radius)] border-white/[0.06] bg-[var(--shell-search-bg)] pl-8 text-xs text-white placeholder:text-[var(--shell-text-muted)] focus-visible:ring-2 focus-visible:ring-white/40"
          />
        </div>

        {/* Company identity card */}
        <CompanySwitcherPopover
          initialTenant={initialTenant}
          mode="settings-card"
        />
      </div>

      {/* Flat icon + label settings list */}
      <nav
        aria-label="Settings sections"
        className="shell-nav-scroll flex-1 overflow-y-auto px-2.5 py-1"
      >
        {filtered.length === 0 ? (
          <p className="px-2.5 py-4 text-xs text-[var(--shell-text-muted)]">
            No settings found
          </p>
        ) : (
          <div className="flex flex-col gap-[var(--nav-gap)]">
            {filtered.map((item) => {
              const Icon = getNavIcon(item.icon);
              const isActive = item.id === activeEntry.id;
              return (
                <Link
                  key={item.id}
                  href={item.href ?? "/settings/profile"}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "flex h-[var(--nav-row-h)] items-center gap-2.5 rounded-[var(--nav-radius)] px-2.5 text-[13.5px] whitespace-nowrap overflow-hidden transition-colors duration-[var(--motion-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40",
                    isActive
                      ? "shell-nav-active font-semibold text-white"
                      : "font-medium text-[var(--shell-text)] hover:bg-[var(--shell-nav-hover-bg)] hover:text-white",
                  )}
                >
                  <Icon
                    className={cn(
                      "size-[17px] shrink-0",
                      isActive ? "text-white" : "text-[var(--shell-text)]",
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
      <div className="shrink-0 border-t border-[var(--shell-border)] px-2 py-2">
        <UserMenuPopover />
      </div>
    </aside>
  );
}
