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
  ChevronDownIcon,
  PanelLeftIcon,
  SettingsIcon,
  SlidersIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { AccountMenu } from "./account-menu";
import { CommandPalette } from "./command-palette";
import { booksNav, businessNav, type NavItem, primaryNav } from "./nav";

function NavList({ items, pathname }: { items: NavItem[]; pathname: string }) {
  return (
    <SidebarMenu className="gap-0.5">
      {items.map(({ href, label, icon: Icon, badge }) => {
        const isActive =
          href === "/"
            ? pathname === "/"
            : href.includes("?")
              ? pathname === href.split("?")[0]
              : pathname.startsWith(href);

        return (
          <SidebarMenuItem key={`${href}-${label}`}>
            <SidebarMenuButton
              aria-label={label}
              isActive={isActive}
              render={<Link href={href} />}
              tooltip={label}
              className={cn(
                "h-9 rounded-lg px-2.5 text-sm font-normal transition-colors cursor-pointer",
                isActive
                  ? "bg-white/10 text-white font-medium"
                  : "text-sidebar-foreground hover:bg-white/5 hover:text-white",
              )}
            >
              <Icon aria-hidden="true" className="size-4 shrink-0" />
              <span className="group-data-[collapsible=icon]:hidden truncate">
                {label}
              </span>
              {badge && (
                <span className="ms-auto rounded-full bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold text-white group-data-[collapsible=icon]:hidden tabular-nums">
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

/**
 * Shopify Admin Twin H1 Navigation Sidebar:
 * - 240px wide, collapsible to 56px rail via toggle or Ctrl+B
 * - Dark background (--nav-bg)
 * - Brand mark + company switcher at top
 * - Full-width "Search Ctrl K" pill
 * - Simple mode (9 items) + Business group (Overview) + Books group (Advanced mode)
 * - Footer with Settings, Mode toggle, and Trial countdown banner with Subscribe button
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
      className="border-r-0 bg-sidebar text-sidebar-foreground"
    >
      <SidebarHeader className="gap-2.5 p-2.5">
        <AccountMenu collapsed={collapsed} />
        <CommandPalette />
      </SidebarHeader>

      <SidebarContent className="px-2">
        {/* Primary Nav: strictly 9 items per Shopify twin H1 */}
        <SidebarGroup className="p-0">
          <NavList items={primaryNav} pathname={pathname} />
        </SidebarGroup>

        {/* Business group: Overview */}
        <SidebarGroup className="p-0 pt-3">
          <SidebarGroupLabel className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-sidebar-foreground/50">
            Business
          </SidebarGroupLabel>
          <NavList items={businessNav} pathname={pathname} />
        </SidebarGroup>

        {/* Advanced "Books" group: visible only when advanced mode is on */}
        {advancedMode && (
          <Collapsible defaultOpen>
            <SidebarGroup className="p-0 pt-3">
              <SidebarGroupLabel
                className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-sidebar-foreground/50 hover:text-sidebar-foreground transition-colors"
                render={<CollapsibleTrigger />}
              >
                Books
                <ChevronDownIcon
                  aria-hidden="true"
                  className="ms-auto size-3 text-sidebar-foreground/40"
                />
              </SidebarGroupLabel>
              <CollapsiblePanel>
                <NavList items={booksNav} pathname={pathname} />
              </CollapsiblePanel>
            </SidebarGroup>
          </Collapsible>
        )}
      </SidebarContent>

      <SidebarFooter className="border-t border-sidebar-border/30 p-2 space-y-1">
        <SidebarMenu className="gap-0.5">
          <SidebarMenuItem>
            <SidebarMenuButton
              aria-label="Settings"
              isActive={pathname.startsWith("/settings")}
              render={<Link href="/settings" />}
              tooltip="Settings"
              className={cn(
                "h-9 rounded-lg px-2.5 text-sm transition-colors cursor-pointer",
                pathname.startsWith("/settings")
                  ? "bg-white/10 text-white font-medium"
                  : "text-sidebar-foreground hover:bg-white/5 hover:text-white",
              )}
            >
              <SettingsIcon aria-hidden="true" className="size-4 shrink-0" />
              <span className="group-data-[collapsible=icon]:hidden">
                Settings
              </span>
            </SidebarMenuButton>
          </SidebarMenuItem>

          {/* Simple vs Advanced mode toggle */}
          <SidebarMenuItem>
            <SidebarMenuButton
              aria-label={
                advancedMode
                  ? "Switch to Simple mode"
                  : "Switch to Advanced mode"
              }
              onClick={toggleAdvanced}
              tooltip={advancedMode ? "Simple mode" : "Advanced mode"}
              className="h-8 rounded-lg px-2.5 text-xs text-sidebar-foreground/60 hover:text-sidebar-foreground hover:bg-white/5 cursor-pointer"
            >
              <SlidersIcon aria-hidden="true" className="size-3.5 shrink-0" />
              <span className="group-data-[collapsible=icon]:hidden">
                {advancedMode ? "Hide advanced" : "Show advanced"}
              </span>
            </SidebarMenuButton>
          </SidebarMenuItem>

          {/* Sidebar Collapse Toggle */}
          <SidebarMenuItem>
            <SidebarMenuButton
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              onClick={toggleSidebar}
              tooltip={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              className="h-8 rounded-lg px-2.5 text-xs text-sidebar-foreground/60 hover:text-sidebar-foreground hover:bg-white/5 cursor-pointer"
            >
              <PanelLeftIcon aria-hidden="true" className="size-3.5 shrink-0" />
              <span className="group-data-[collapsible=icon]:hidden">
                {collapsed ? "Expand sidebar" : "Collapse sidebar"}
              </span>
              {!collapsed && (
                <KbdGroup className="ms-auto opacity-50">
                  <Kbd className="bg-white/10 text-[10px] border-white/10 text-sidebar-foreground">
                    Ctrl
                  </Kbd>
                  <Kbd className="bg-white/10 text-[10px] border-white/10 text-sidebar-foreground">
                    B
                  </Kbd>
                </KbdGroup>
              )}
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>

        {/* Plan Block: only shown when billing is enabled */}
        {process.env.NEXT_PUBLIC_BILLING_ENABLED === "true" && (
          <div className="group-data-[collapsible=icon]:hidden pt-1.5">
            <div className="flex items-center justify-between rounded-lg bg-white/5 p-2 text-xs border border-white/5">
              <div className="flex flex-col min-w-0 pr-2">
                <span className="font-medium text-white truncate text-xs">
                  Active Subscription
                </span>
                <span className="text-[11px] text-sidebar-foreground/60 truncate">
                  Plan & Usage
                </span>
              </div>
              <Link
                href="/billing/plans"
                className="inline-flex shrink-0 items-center justify-center rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-black transition-colors hover:bg-neutral-200"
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
