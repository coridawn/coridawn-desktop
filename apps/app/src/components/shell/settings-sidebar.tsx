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
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@coridawn/ui/components/ui/input-group";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "@coridawn/ui/components/ui/tooltip";
import {
  ChevronLeftIcon,
  SearchIcon,
  XIcon,
} from "@coridawn/ui/components/ui/icons";
import { cn } from "@coridawn/ui/lib/utils";
import { getNavIcon } from "./nav-icons";
import { useShell } from "./shell-context";
import { CompanySwitcherPopover } from "./popovers/company-switcher-popover";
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
      className="border-0"
      header={
        <>
          {/* Back header */}
          <Button
            type="button"
            variant="tertiary"
            size="sm"
            onClick={leaveSettings}
            aria-label="Settings — Back to app"
            className="group h-8 w-fit justify-start gap-2 rounded-lg px-1.5 pr-3 text-sm font-semibold text-chrome-fg bg-transparent! hover:bg-transparent! hover:text-chrome-fg active:bg-transparent! data-pressed:bg-transparent!"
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
          <InputGroup
            size="sm"
            variant="default"
            className="w-full rounded-nav bg-card shadow-input-strong focus-within:shadow-none"
          >
            <InputGroupAddon align="inline-start">
              <SearchIcon
                className="size-3.5 text-shell-text-muted"
                aria-hidden="true"
              />
            </InputGroupAddon>
            <InputGroupInput
              ref={searchInputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") setQuery("");
              }}
              placeholder="Search settings"
              aria-label="Search settings"
              className="text-label font-normal text-foreground placeholder:text-shell-text-muted"
            />
            {query && (
              <InputGroupAddon align="inline-end">
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <Button
                        type="button"
                        variant="tertiary"
                        size="icon-sm"
                        onClick={() => setQuery("")}
                        aria-label="Clear search"
                        className="size-5 rounded-full text-shell-text-muted hover:bg-transparent hover:text-chrome-fg active:bg-transparent data-pressed:bg-transparent"
                      >
                        <XIcon className="size-3" aria-hidden="true" />
                      </Button>
                    }
                  />
                  <TooltipPopup side="top">Clear search</TooltipPopup>
                </Tooltip>
              </InputGroupAddon>
            )}
          </InputGroup>

          {/* Company identity card */}
          <CompanySwitcherPopover
            initialTenant={initialTenant}
            mode="settings-card"
            className="max-w-full"
          />
        </>
      }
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
                              "shell-nav-row-inner relative z-10 flex h-nav-row items-center gap-2.5 rounded-full px-3 text-label whitespace-nowrap overflow-hidden transition-colors duration-fast focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-ring focus-visible:-outline-offset-1",
                              isActive
                                ? "shell-nav-active font-semibold text-primary-subtle-foreground"
                                : "font-medium text-shell-text hover:bg-shell-nav-hover-bg hover:text-chrome-fg",
                            )}
                          >
                            <Icon
                              className={cn(
                                "shell-nav-icon size-4 shrink-0",
                                isActive
                                  ? "text-primary-subtle-foreground"
                                  : "text-shell-text-muted",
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
                  "shell-nav-row-inner relative z-10 flex h-nav-row items-center gap-2.5 rounded-full px-3 text-label whitespace-nowrap overflow-hidden transition-colors duration-fast focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-ring focus-visible:-outline-offset-1",
                  isActive
                    ? "shell-nav-active font-semibold text-primary-subtle-foreground"
                    : "font-medium text-shell-text hover:bg-shell-nav-hover-bg hover:text-chrome-fg",
                )}
              >
                <Icon
                  className={cn(
                    "shell-nav-icon size-4 shrink-0",
                    isActive
                      ? "text-primary-subtle-foreground"
                      : "text-shell-text-muted",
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
