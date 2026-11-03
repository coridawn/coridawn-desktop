"use client";

import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from "@indisoftpro/ui/components/ui/collapsible";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@indisoftpro/ui/components/ui/sidebar";
import { Kbd, KbdGroup } from "@indisoftpro/ui/components/ui/kbd";
import {
  ChevronRightIcon,
  PanelLeftIcon,
  SettingsIcon,
  SlidersIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { AccountMenu } from "./account-menu";
import { CommandPalette } from "./command-palette";
import { booksNav, businessNav, type NavItem, primaryNav } from "./nav";

function NavListInner({
  items,
  pathname,
  markPrimary = false,
}: {
  items: NavItem[];
  pathname: string;
  markPrimary?: boolean;
}) {
  const searchParams = useSearchParams();
  const currentType = searchParams?.get("type") ?? null;

  return (
    <SidebarMenu className="gap-0">
      {items.map(({ href, label, icon: Icon, badge }) => {
        let isActive = false;
        if (href === "/") {
          isActive = pathname === "/";
        } else if (href === "/vouchers?type=sales") {
          isActive = pathname === "/vouchers" && currentType === "sales";
        } else if (href === "/vouchers?type=purchases") {
          isActive = pathname === "/vouchers" && currentType === "purchases";
        } else if (href === "/vouchers") {
          isActive = pathname === "/vouchers" && !currentType;
        } else {
          isActive = pathname === href || pathname.startsWith(href + "/");
        }

        return (
          <SidebarMenuItem
            key={`${href}-${label}`}
            data-sidebar-nav-item={markPrimary ? "" : undefined}
            data-icon-id={markPrimary ? label.toLowerCase().replace(/\s+/g, "-") : undefined}
            className="h-[37.5px] flex items-center group-data-[collapsible=icon]:justify-center"
          >
            <SidebarMenuButton
              aria-label={label}
              isActive={isActive}
              render={<Link href={href} />}
              tooltip={label}
              className={cn(
                "h-9 rounded-md px-3 text-nav font-normal transition-colors cursor-pointer group-data-[collapsible=icon]:justify-center",
                isActive
                  ? "bg-shell-active-bg text-white font-medium"
                  : "text-shell-text hover:bg-shell-hover-bg hover:text-white",
              )}
            >
              <Icon aria-hidden="true" className="size-[18px] shrink-0" />
              <span className="group-data-[collapsible=icon]:hidden truncate">
                {label}
              </span>
              {badge && (
                <span className="ms-auto rounded-full bg-shell-active-bg px-1.5 py-0.5 text-xs font-semibold text-white group-data-[collapsible=icon]:hidden tabular-nums">
                  {badge}
                </span>
              )}
            </SidebarMenuButton>
          </SidebarMenuItem>
        );
      })}
    </SidebarMenu>
  );
}

function NavList(props: {
  items: NavItem[];
  pathname: string;
  markPrimary?: boolean;
}) {
  return (
    <Suspense fallback={null}>
      <NavListInner {...props} />
    </Suspense>
  );
}

/**
 * Indisoftpro Dark Navigation Sidebar (FS-1 Contract):
 * - 275px wide expanded, collapsible to 75px icon rail via toggle or Ctrl+B
 * - Near-black background (--shell-bg) with soft bottom brand accent glow
 * - Brand mark + company switcher at top
 * - Full-width 36px search pill with "Ctrl K" inside the sidebar
 * - Primary nav (9 items, 37.5px pitch, 18px icon, 15px label, dark-grey active pill)
 * - Collapsible sentence-case groups ("Business ›", "Books ›")
 * - Bottom block: Settings, Mode toggle, Collapse toggle, and optional subscription block
 */
export function AppSidebar() {
  const pathname = usePathname();
  const { state, toggleSidebar } = useSidebar();
  const collapsed = state === "collapsed";
  const [advancedMode, setAdvancedMode] = useState(() => {
    if (typeof window === "undefined") return false;
    try {
      return localStorage.getItem("indisoftpro_advanced_mode") === "true";
    } catch {
      return false;
    }
  });

  const toggleAdvanced = () => {
    const next = !advancedMode;
    setAdvancedMode(next);
    try {
      localStorage.setItem("indisoftpro_advanced_mode", String(next));
    } catch {
      // ignore
    }
  };

  return (
    <Sidebar
      collapsible="icon"
      className="border-r-0 bg-shell-bg text-shell-text relative overflow-hidden"
    >
      {/* Soft brand accent glow rising from the bottom of the sidebar */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-56 bg-linear-to-t from-brand/25 via-brand/8 to-transparent"
      />

      <SidebarHeader className="relative z-10 gap-2.5 px-3 pt-3 pb-2 group-data-[collapsible=icon]:items-center group-data-[collapsible=icon]:px-2">
        <AccountMenu collapsed={collapsed} />
        <CommandPalette />
      </SidebarHeader>

      <SidebarContent className="relative z-10 px-2.5 group-data-[collapsible=icon]:px-2">
        {/* Primary Nav: 9 items, 37.5px row pitch */}
        <SidebarGroup className="p-0">
          <NavList items={primaryNav} pathname={pathname} markPrimary />
        </SidebarGroup>

        {/* Collapsible section: Business › */}
        <Collapsible defaultOpen>
          <SidebarGroup className="p-0 pt-3 group-data-[collapsible=icon]:pt-1">
            <SidebarGroupLabel
              className="h-7 px-3 text-xs font-medium normal-case tracking-normal text-shell-text-muted hover:text-white transition-colors cursor-pointer group-data-[collapsible=icon]:hidden"
              render={<CollapsibleTrigger />}
            >
              <span>Business</span>
              <ChevronRightIcon
                aria-hidden="true"
                className="ms-1 size-3.5 text-shell-text-muted transition-transform group-data-[open]:rotate-90"
              />
            </SidebarGroupLabel>
            <CollapsiblePanel>
              <NavList items={businessNav} pathname={pathname} />
            </CollapsiblePanel>
          </SidebarGroup>
        </Collapsible>

        {/* Advanced "Books ›" group: visible when advanced mode is on */}
        {advancedMode && (
          <Collapsible defaultOpen>
            <SidebarGroup className="p-0 pt-2 group-data-[collapsible=icon]:pt-1">
              <SidebarGroupLabel
                className="h-7 px-3 text-xs font-medium normal-case tracking-normal text-shell-text-muted hover:text-white transition-colors cursor-pointer group-data-[collapsible=icon]:hidden"
                render={<CollapsibleTrigger />}
              >
                <span>Books</span>
                <ChevronRightIcon
                  aria-hidden="true"
                  className="ms-1 size-3.5 text-shell-text-muted transition-transform group-data-[open]:rotate-90"
                />
              </SidebarGroupLabel>
              <CollapsiblePanel>
                <NavList items={booksNav} pathname={pathname} />
              </CollapsiblePanel>
            </SidebarGroup>
          </Collapsible>
        )}
      </SidebarContent>

      <SidebarFooter className="relative z-10 border-t border-shell-border/50 px-2.5 py-2 space-y-0.5 group-data-[collapsible=icon]:px-2">
        <SidebarMenu className="gap-0">
          <SidebarMenuItem className="h-[37.5px] flex items-center group-data-[collapsible=icon]:justify-center">
            <SidebarMenuButton
              aria-label="Settings"
              isActive={pathname.startsWith("/settings")}
              render={<Link href="/settings" />}
              tooltip="Settings"
              className={cn(
                "h-9 rounded-md px-3 text-nav transition-colors cursor-pointer group-data-[collapsible=icon]:justify-center",
                pathname.startsWith("/settings")
                  ? "bg-shell-active-bg text-white font-medium"
                  : "text-shell-text hover:bg-shell-hover-bg hover:text-white",
              )}
            >
              <SettingsIcon aria-hidden="true" className="size-[18px] shrink-0" />
              <span className="group-data-[collapsible=icon]:hidden">
                Settings
              </span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>

        {/* Plan Block: only shown when billing is enabled */}
        {process.env.NEXT_PUBLIC_BILLING_ENABLED === "true" && (
          <div className="group-data-[collapsible=icon]:hidden pt-1.5">
            <div className="flex items-center justify-between rounded-xl bg-shell-active-bg p-3 text-xs border border-shell-border">
              <div className="flex flex-col min-w-0 pr-2">
                <span className="font-medium text-white truncate text-xs">
                  Active Subscription
                </span>
                <span className="text-xs text-shell-text-muted truncate">
                  Plan & Usage
                </span>
              </div>
              <Link
                href="/billing/plans"
                className="inline-flex shrink-0 items-center justify-center rounded-full bg-white px-3 py-1 text-xs font-semibold text-foreground transition-colors hover:bg-muted"
              >
                Plans
              </Link>
            </div>
          </div>
        )}
      </SidebarFooter>
    </Sidebar>
  );
}
