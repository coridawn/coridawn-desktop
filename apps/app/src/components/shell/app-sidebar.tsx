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
import {
  ChevronRightIcon,
  SettingsIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { isBillingEnabled } from "@/lib/billing-flag";
import { AccountMenu } from "./account-menu";
import { CommandPalette } from "./command-palette";
import { booksNav, businessNav, type NavItem, primaryNav } from "./nav";
import { Button } from "@indisoftpro/ui/components/ui/button";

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
            data-icon-id={
              markPrimary ? label.toLowerCase().replace(/\s+/g, "-") : undefined
            }
            className="h-8 flex items-center group-data-[collapsible=icon]:justify-center"
          >
            <SidebarMenuButton
              aria-label={label}
              isActive={isActive}
              render={<Link href={href} />}
              tooltip={label}
              className={cn(
                "h-7 rounded-lg px-2 text-nav font-medium transition-colors cursor-pointer group-data-[collapsible=icon]:justify-center",
                isActive
                  ? "bg-shell-active-bg border-t border-shell-border/40 text-gray-100 font-medium"
                  : "text-shell-text-hover hover:bg-shell-nav-hover-bg hover:text-gray-100 hover:[&>svg]:text-gray-100",
              )}
            >
              <Icon
                aria-hidden="true"
                className={cn(
                  "size-4 shrink-0",
                  isActive ? "text-gray-100" : "text-shell-text",
                )}
              />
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
 * - 13.75rem wide expanded, collapsible to 75px icon rail via toggle or Ctrl+B
 * - Near-black background (--shell-bg) with soft bottom brand accent glow
 * - Brand mark + company switcher at top
 * - Full-width 36px search pill with "Ctrl K" inside the sidebar
 * - Primary nav (9 items, 37.5px pitch, 18px icon, 15px label, dark-grey active pill)
 * - Collapsible sentence-case groups ("Business ›", "Books ›")
 * - Bottom block: Settings, Mode toggle, Collapse toggle, and optional subscription block
 */
export function AppSidebar() {
  const pathname = usePathname();
  const { state } = useSidebar();
  const collapsed = state === "collapsed";
  const [advancedMode, setAdvancedMode] = useState(() => {
    if (typeof window === "undefined") return false;
    try {
      return localStorage.getItem("indisoftpro_advanced_mode") === "true";
    } catch {
      return false;
    }
  });

  return (
    <Sidebar
      collapsible="icon"
      className="border-r-0 bg-shell-bg text-shell-text relative x-overflow-hidden overflow-y-clip"
    >
      {/* Soft brand accent glow rising from the bottom of the sidebar */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute w-64 z-1 inset-x-0 bottom-0 h-36"
      >
        <div className="absolute bg-brand/30 translate-y-4 -translate-x-16 blur-2xl w-72 h-48 rotate-6 rounded-full"></div>
        <div className="absolute bg-brand/30 translate-y-12 translate-x-36 blur-xl w-64 h-40 -rotate-4 rounded-full"></div>
        <div className="absolute bg-brand/40 translate-y-20 translate-x-64 blur-xl w-48 h-24 -rotate-6 rounded-full"></div>

        <div className="absolute bg-brand/40 -hue-rotate-15 -translate-x-10 translate-y-32 blur-lg w-72 h-12 rounded-full"></div>
        <div className="absolute bg-brand/20 -translate-x-10 translate-y-32 blur-lg w-72 h-6 rounded-full"></div>
      </div>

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
              className="h-7 px-2 text-xs font-medium normal-case tracking-normal text-shell-text-muted hover:text-white transition-colors cursor-pointer group-data-[collapsible=icon]:hidden"
              render={<CollapsibleTrigger />}
            >
              <span>Business</span>
              <ChevronRightIcon
                aria-hidden="true"
                className="ms-1 size-3.5 text-shell-text-muted transition-transform group-data-open:rotate-90"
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
                  className="ms-1 size-3.5 text-shell-text-muted transition-transform group-data-open:rotate-90"
                />
              </SidebarGroupLabel>
              <CollapsiblePanel>
                <NavList items={booksNav} pathname={pathname} />
              </CollapsiblePanel>
            </SidebarGroup>
          </Collapsible>
        )}
      </SidebarContent>

      <SidebarFooter className="relative z-10 px-2 py-4 space-y-0.5 group-data-[collapsible=icon]:px-2">
        <SidebarMenu className="gap-0">
          <SidebarMenuItem className="h-7 flex items-center group-data-[collapsible=icon]:justify-center">
            <SidebarMenuButton
              aria-label="Settings"
              isActive={pathname.startsWith("/settings")}
              render={<Link href="/settings" />}
              tooltip="Settings"
              className={cn(
                "h-7 rounded-lg px-2 text-nav font-medium transition-colors cursor-pointer group-data-[collapsible=icon]:justify-center",
                pathname.startsWith("/settings")
                  ? "bg-shell-active-bg border-t border-shell-border/40 text-gray-100 font-medium"
                  : "text-shell-text-hover hover:bg-shell-nav-hover-bg hover:text-gray-100 hover:[&>svg]:text-gray-100",
              )}
            >
              <SettingsIcon aria-hidden="true" className="size-4 shrink-0" />
              <span className="group-data-[collapsible=icon]:hidden">
                Settings
              </span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>

        {/* Plan Block: only shown when billing is enabled */}
        {isBillingEnabled() && (
          <>
            <div className="flex items-center justify-center w-full px-3">
              <span className="w-full h-[0.5px] bg-white/20"></span>
            </div>
            <div className="flex flex-col gap-2 w-full px-3 pt-1">
              <div className="flex items-center justify-between text-xs text-neutral-300 font-medium">
                <span className="flex items-center gap-1.5 text-emerald-400">
                  <span className="size-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  14-day free trial
                </span>
                <span className="text-3xs text-neutral-400">Pro tier</span>
              </div>
              <Link href="/billing/plans" className="w-full">
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full h-8 text-xs font-semibold rounded-lg bg-white/5 border-white/15 text-white hover:bg-white/10 hover:text-white justify-center"
                >
                  Select a plan
                </Button>
              </Link>
            </div>
          </>
        )}
      </SidebarFooter>
    </Sidebar>
  );
}
