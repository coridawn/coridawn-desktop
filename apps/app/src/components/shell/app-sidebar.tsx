"use client";

import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@indisoftpro/ui/components/ui/collapsible";
import { Menu, MenuGroup, MenuGroupLabel, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "@indisoftpro/ui/components/ui/menu";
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
} from "@indisoftpro/ui/components/ui/sidebar";
import { Tabs, TabsList, TabsTab } from "@indisoftpro/ui/components/ui/tabs";
import {
  BarChart3Icon,
  BellIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  FileTextIcon,
  GaugeIcon,
  LayoutGridIcon,
  LogOutIcon,
  MessageSquareIcon,
  PlusIcon,
  SettingsIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { companies } from "@/lib/mock";
import { reports } from "@/lib/mock";
import { CommandPalette } from "./command-palette";
import { accountingNav, type NavItem, primaryNav } from "./nav";

function NavList({ items, pathname }: { items: NavItem[]; pathname: string }) {
  return (
    <SidebarMenu>
      {items.map(({ href, label, icon: Icon }) => (
        <SidebarMenuItem key={href}>
          <SidebarMenuButton isActive={href === "/" ? pathname === "/" : pathname.startsWith(href)} render={<Link href={href} />}>
            <Icon aria-hidden="true" />
            {label}
          </SidebarMenuButton>
        </SidebarMenuItem>
      ))}
    </SidebarMenu>
  );
}

function CompanySwitcher() {
  const [current, setCurrent] = useState(companies[0]!);
  return (
    <Menu>
      <MenuTrigger className="flex min-w-0 items-center gap-2 rounded-md px-1.5 py-1 font-medium text-sm hover:bg-accent">
        <span aria-hidden="true" className="flex size-5 items-center justify-center rounded-sm bg-avatar font-semibold text-xs">
          {current.initial}
        </span>
        <span className="truncate">{current.name}</span>
        <ChevronDownIcon aria-hidden="true" className="size-3.5 text-muted-foreground" />
      </MenuTrigger>
      <MenuPopup align="start" className="w-64">
        <MenuGroup>
          <MenuGroupLabel>Company</MenuGroupLabel>
          {companies.map((c) => (
            <MenuItem key={c.id} onClick={() => setCurrent(c)}>
              <span aria-hidden="true" className="flex size-5 items-center justify-center rounded-sm bg-avatar font-semibold text-xs">
                {c.initial}
              </span>
              {c.name}
            </MenuItem>
          ))}
          <MenuItem>
            <PlusIcon aria-hidden="true" />
            New company
          </MenuItem>
        </MenuGroup>
        <MenuSeparator />
        <MenuGroup>
          <MenuGroupLabel>Account</MenuGroupLabel>
          <MenuItem render={<Link href="/settings" />}>
            <SettingsIcon aria-hidden="true" />
            Settings
          </MenuItem>
          <MenuItem>
            <LogOutIcon aria-hidden="true" />
            Log out
          </MenuItem>
        </MenuGroup>
      </MenuPopup>
    </Menu>
  );
}

export function AppSidebar() {
  const pathname = usePathname();
  const [tab, setTab] = useState("apps");
  return (
    <Sidebar>
      <SidebarHeader className="gap-2">
        <div className="flex items-center gap-1">
          <CompanySwitcher />
          <CommandPalette />
        </div>
        <Tabs onValueChange={(v) => setTab(String(v))} value={tab}>
          <TabsList className="w-full">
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
      </SidebarHeader>
      <SidebarContent>
        {tab === "apps" && (
          <>
            <SidebarGroup>
              <NavList items={primaryNav} pathname={pathname} />
            </SidebarGroup>
            <SidebarGroup>
              <SidebarGroupLabel className="normal-case tracking-normal">Accounting</SidebarGroupLabel>
              <NavList items={accountingNav} pathname={pathname} />
            </SidebarGroup>
            <Collapsible defaultOpen>
              <SidebarGroup>
                <SidebarGroupLabel className="normal-case tracking-normal" render={<CollapsibleTrigger />}>
                  Starred
                  <ChevronDownIcon aria-hidden="true" className="ms-auto" />
                </SidebarGroupLabel>
                <CollapsiblePanel>
                  <SidebarMenu>
                    <SidebarMenuItem>
                      <SidebarMenuButton render={<Link href="/dashboard" />}>
                        <GaugeIcon aria-hidden="true" className="text-primary" />
                        Business overview
                      </SidebarMenuButton>
                      <SidebarMenuAction aria-label="New dashboard" showOnHover>
                        <PlusIcon aria-hidden="true" />
                      </SidebarMenuAction>
                    </SidebarMenuItem>
                    <SidebarMenuItem>
                      <SidebarMenuButton render={<Link href="/reports" />}>
                        <BarChart3Icon aria-hidden="true" className="text-chart-1" />
                        Profit & loss
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  </SidebarMenu>
                </CollapsiblePanel>
              </SidebarGroup>
            </Collapsible>
            <SidebarGroup>
              <SidebarMenu>
                <SidebarMenuItem>
                  <SidebarMenuButton className="font-semibold text-muted-foreground text-xs uppercase tracking-wide" render={<Link href="/reports" />}>
                    See all reports
                    <ChevronRightIcon aria-hidden="true" className="ms-auto" />
                  </SidebarMenuButton>
                </SidebarMenuItem>
              </SidebarMenu>
            </SidebarGroup>
          </>
        )}
        {tab === "reports" && (
          <SidebarGroup>
            <SidebarGroupLabel>Reports</SidebarGroupLabel>
            <SidebarMenu>
              {reports.map((r) => (
                <SidebarMenuItem key={r.id}>
                  <SidebarMenuButton render={<Link href="/reports" />}>
                    <FileTextIcon aria-hidden="true" />
                    {r.name}
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroup>
        )}
        {tab === "chat" && (
          <p className="px-4 py-6 text-muted-foreground text-sm">Your AI conversations will appear here. AI only creates drafts for your review.</p>
        )}
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton>
              <BellIcon aria-hidden="true" />
              Notifications
              <ChevronRightIcon aria-hidden="true" className="ms-auto" />
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton isActive={pathname.startsWith("/settings")} render={<Link href="/settings" />}>
              <SettingsIcon aria-hidden="true" />
              Settings
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}
