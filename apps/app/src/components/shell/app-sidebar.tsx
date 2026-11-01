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
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@indisoftpro/ui/components/ui/sidebar";
import { Tabs, TabsList, TabsTab } from "@indisoftpro/ui/components/ui/tabs";
import { Kbd, KbdGroup } from "@indisoftpro/ui/components/ui/kbd";
import {
  BarChart3Icon,
  BellIcon,
  ChevronDownIcon,
  FileTextIcon,
  HelpCircleIcon,
  LayoutGridIcon,
  MessageSquareIcon,
  PanelLeftIcon,
  PlusIcon,
  SettingsIcon,
  SlidersIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { reportCatalogue } from "@/lib/report-catalogue";
import { AccountMenu } from "./account-menu";
import { CommandPalette } from "./command-palette";
import { booksNav, type NavItem, primaryNav, starredNav } from "./nav";

function NavList({ items, pathname }: { items: NavItem[]; pathname: string }) {
  return (
    <SidebarMenu>
      {items.map(({ href, label, icon: Icon, iconClassName, badge }) => (
        <SidebarMenuItem key={`${href}-${label}`}>
          <SidebarMenuButton
            aria-label={label}
            isActive={
              href === "/" ? pathname === "/" : pathname.startsWith(href)
            }
            render={<Link href={href} />}
            tooltip={label}
          >
            <Icon aria-hidden="true" className={iconClassName} />
            <span className="group-data-[collapsible=icon]:hidden truncate">
              {label}
            </span>
            {badge && (
              <span className="ms-auto rounded-full bg-tint px-1.5 py-0.5 text-[10px] font-semibold text-foreground group-data-[collapsible=icon]:hidden tabular-nums">
                {badge}
              </span>
            )}
          </SidebarMenuButton>
        </SidebarMenuItem>
      ))}
    </SidebarMenu>
  );
}

export function AppSidebar() {
  const pathname = usePathname();
  const { state, toggleSidebar } = useSidebar();
  const collapsed = state === "collapsed";
  const [tab, setTab] = useState("apps");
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
    <Sidebar collapsible="icon">
      <SidebarHeader className={cn("gap-2", collapsed && "items-center")}>
        <div
          className={cn(
            "flex items-center gap-1",
            collapsed && "flex-col gap-2",
          )}
        >
          <AccountMenu collapsed={collapsed} />
          <CommandPalette />
        </div>
        <div className={cn("w-full", collapsed && "hidden")}>
          <Tabs onValueChange={(value) => setTab(String(value))} value={tab}>
            <TabsList size="sm" className="w-full">
              <TabsTab value="apps">
                <LayoutGridIcon aria-hidden="true" />
                Apps
              </TabsTab>
              <TabsTab value="reports">
                <BarChart3Icon aria-hidden="true" />
                Reports
              </TabsTab>
              <TabsTab value="chat">
                <MessageSquareIcon aria-hidden="true" />
                Chat
              </TabsTab>
            </TabsList>
          </Tabs>
        </div>
      </SidebarHeader>

      <SidebarContent>
        {tab === "apps" && (
          <>
            {/* Primary Nav: strictly <= 9 items per U12 */}
            <SidebarGroup>
              <NavList items={primaryNav} pathname={pathname} />
            </SidebarGroup>

            {/* Advanced "Books" group: visible only when advanced mode is on */}
            {advancedMode && (
              <Collapsible defaultOpen>
                <SidebarGroup>
                  <SidebarGroupLabel
                    className="normal-case tracking-normal"
                    render={<CollapsibleTrigger />}
                  >
                    Books
                    <ChevronDownIcon aria-hidden="true" className="ms-auto" />
                  </SidebarGroupLabel>
                  <CollapsiblePanel>
                    <NavList items={booksNav} pathname={pathname} />
                  </CollapsiblePanel>
                </SidebarGroup>
              </Collapsible>
            )}

            {/* Starred items block */}
            <Collapsible defaultOpen>
              <SidebarGroup>
                <SidebarGroupLabel
                  className="normal-case tracking-normal"
                  render={<CollapsibleTrigger />}
                >
                  Starred
                  <ChevronDownIcon aria-hidden="true" className="ms-auto" />
                </SidebarGroupLabel>
                <CollapsiblePanel>
                  <SidebarMenu>
                    {starredNav.map(
                      ({ href, label, icon: Icon, iconClassName }) => (
                        <SidebarMenuItem key={label}>
                          <SidebarMenuButton
                            aria-label={label}
                            render={<Link href={href} />}
                            tooltip={label}
                          >
                            <Icon
                              aria-hidden="true"
                              className={iconClassName}
                            />
                            <span className="group-data-[collapsible=icon]:hidden">
                              {label}
                            </span>
                          </SidebarMenuButton>
                          <SidebarMenuAction
                            aria-label={`New ${label}`}
                            showOnHover
                          >
                            <PlusIcon aria-hidden="true" />
                          </SidebarMenuAction>
                        </SidebarMenuItem>
                      ),
                    )}
                  </SidebarMenu>
                </CollapsiblePanel>
              </SidebarGroup>
            </Collapsible>
          </>
        )}

        {tab === "reports" && (
          <SidebarGroup>
            <SidebarGroupLabel>Reports</SidebarGroupLabel>
            <SidebarMenu>
              {reportCatalogue.map((report) => (
                <SidebarMenuItem key={report.id}>
                  <SidebarMenuButton
                    aria-label={report.name}
                    render={<Link href="/reports" />}
                    tooltip={report.name}
                  >
                    <FileTextIcon aria-hidden="true" />
                    <span className="group-data-[collapsible=icon]:hidden">
                      {report.name}
                    </span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroup>
        )}

        {tab === "chat" && (
          <p className="px-4 py-6 text-muted-foreground text-sm group-data-[collapsible=icon]:hidden">
            Your AI conversations will appear here. AI only creates drafts for
            your review.
          </p>
        )}
      </SidebarContent>

      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              onClick={toggleSidebar}
              tooltip={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            >
              <PanelLeftIcon aria-hidden="true" />
              <span className="group-data-[collapsible=icon]:hidden">
                {collapsed ? "Expand sidebar" : "Collapse sidebar"}
              </span>
              {!collapsed && (
                <KbdGroup className="ms-auto opacity-60">
                  <Kbd>Ctrl</Kbd>
                  <Kbd>B</Kbd>
                </KbdGroup>
              )}
            </SidebarMenuButton>
          </SidebarMenuItem>

          <SidebarMenuItem>
            <SidebarMenuButton
              aria-label="Notifications"
              isActive={pathname.startsWith("/notifications")}
              render={<Link href="/notifications" />}
              tooltip="Notifications"
            >
              <BellIcon aria-hidden="true" />
              <span className="group-data-[collapsible=icon]:hidden">
                Notifications
              </span>
            </SidebarMenuButton>
          </SidebarMenuItem>

          <SidebarMenuItem>
            <SidebarMenuButton
              aria-label="Settings"
              isActive={pathname.startsWith("/settings")}
              render={<Link href="/settings" />}
              tooltip="Settings"
            >
              <SettingsIcon aria-hidden="true" />
              <span className="group-data-[collapsible=icon]:hidden">
                Settings
              </span>
            </SidebarMenuButton>
          </SidebarMenuItem>

          <SidebarMenuItem>
            <SidebarMenuButton
              aria-label="Help"
              tooltip="Help & documentation"
              render={<Link href="/settings/help" />}
            >
              <HelpCircleIcon aria-hidden="true" />
              <span className="group-data-[collapsible=icon]:hidden">
                Help
              </span>
            </SidebarMenuButton>
          </SidebarMenuItem>

          {/* Simple vs Advanced mode toggle */}
          <SidebarMenuItem className="pt-1">
            <SidebarMenuButton
              aria-label={advancedMode ? "Switch to Simple mode" : "Switch to Advanced mode"}
              onClick={toggleAdvanced}
              tooltip={advancedMode ? "Simple mode" : "Advanced mode"}
              className="text-xs text-muted-foreground hover:text-foreground"
            >
              <SlidersIcon aria-hidden="true" className="size-3.5" />
              <span className="group-data-[collapsible=icon]:hidden">
                {advancedMode ? "Hide advanced" : "Show advanced"}
              </span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}
