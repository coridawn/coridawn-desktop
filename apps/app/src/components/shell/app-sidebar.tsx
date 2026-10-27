"use client";

import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@indisoftpro/ui/components/ui/collapsible";
import { Input } from "@indisoftpro/ui/components/ui/input";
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
} from "@indisoftpro/ui/components/ui/icons";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useEffect } from "react";
import { reports } from "@/lib/mock";
import { CommandPalette } from "./command-palette";
import { accountingNav, type NavItem, primaryNav } from "./nav";
import { QuickStartMenu } from "../patterns/quick-start-menu";

interface Company {
  id: string;
  name: string;
  initial: string;
  role: string;
  isActive: boolean;
}

interface Membership {
  companyId: string;
  role: string;
  isActive: boolean;
  legalName: string;
  tradeName: string | null;
}

interface User {
  id: string;
  name: string | null;
  email: string;
}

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
  const [companies, setCompanies] = useState<Company[]>([]);
  const [user, setUser] = useState<User | null>(null);
  const [current, setCurrent] = useState<Company | null>(null);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");

  useEffect(() => {
    async function fetchData() {
      try {
        const [membershipsRes, sessionRes] = await Promise.all([
          fetch("/api/memberships"),
          fetch("/api/auth/get-session"),
        ]);

        if (sessionRes.ok) {
          const sessionData = await sessionRes.json();
          setUser(sessionData.user);
        }

        if (membershipsRes.ok) {
          const data = await membershipsRes.json();
          const formatted = data.memberships.map((m: Membership) => ({
            id: m.companyId,
            name: m.tradeName || m.legalName,
            initial: (m.tradeName || m.legalName).charAt(0).toUpperCase(),
            role: m.role,
            isActive: m.isActive,
          }));
          setCompanies(formatted);
          const active = formatted.find((c: Company) => c.isActive);
          if (active) {
            setCurrent(active);
          } else if (formatted.length > 0) {
            setCurrent(formatted[0]);
          }
        }
      } catch (error) {
        console.error("Failed to fetch data:", error);
      } finally {
        setLoading(false);
      }
    }
    fetchData();
  }, []);

  const filteredCompanies = companies.filter((c) =>
    c.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const handleSwitchCompany = async (companyId: string) => {
    try {
      const response = await fetch("/api/switch-company", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ companyId }),
      });
      if (response.ok) {
        const company = companies.find((c) => c.id === companyId);
        if (company) setCurrent(company);
      }
    } catch (error) {
      console.error("Failed to switch company:", error);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center gap-2 rounded-md px-1.5 py-1 font-medium text-sm">
        <span className="text-muted-foreground">Loading...</span>
      </div>
    );
  }

  if (!current) {
    return (
      <div className="flex items-center gap-2 rounded-md px-1.5 py-1 font-medium text-sm">
        <span className="text-muted-foreground">No companies</span>
      </div>
    );
  }

  return (
    <Menu>
      <MenuTrigger className="flex min-w-0 items-center gap-2 rounded-md px-1.5 py-1 font-medium text-sm hover:bg-accent">
        <span aria-hidden="true" className="flex size-5 items-center justify-center rounded-sm bg-avatar font-semibold text-xs">
          {current.initial}
        </span>
        <span className="truncate">{current.name}</span>
        <ChevronDownIcon aria-hidden="true" className="size-3.5 text-muted-foreground" />
      </MenuTrigger>
      <MenuPopup align="start" className="w-72">
        {/* ACCOUNT block */}
        <MenuGroup>
          <div className="flex items-center gap-3 px-2 py-2">
            <span aria-hidden="true" className="flex size-8 items-center justify-center rounded-full bg-avatar font-semibold text-sm">
              {user?.name?.charAt(0).toUpperCase() || user?.email.charAt(0).toUpperCase()}
            </span>
            <div className="flex min-w-0 flex-col">
              <span className="truncate font-medium text-sm">{user?.name || "User"}</span>
              <span className="truncate text-muted-foreground text-xs">{user?.email}</span>
            </div>
          </div>
        </MenuGroup>
        <MenuSeparator />
        {/* COMPANIES list */}
        <MenuGroup>
          <MenuGroupLabel>COMPANIES</MenuGroupLabel>
          {companies.length > 5 && (
            <div className="px-2 py-1">
              <Input
                placeholder="Search companies..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full"
              />
            </div>
          )}
          {filteredCompanies.map((c) => (
            <MenuItem
              key={c.id}
              onClick={() => handleSwitchCompany(c.id)}
              disabled={!c.isActive}
            >
              <div className="flex flex-1 items-center gap-2">
                <span aria-hidden="true" className="flex size-5 items-center justify-center rounded-sm bg-avatar font-semibold text-xs">
                  {c.initial}
                </span>
                <span className="flex-1 truncate">{c.name}</span>
                {c.id === current?.id && (
                  <span className="text-muted-foreground text-xs">✓</span>
                )}
              </div>
              <span className="ml-2 rounded bg-muted px-1.5 py-0.5 text-xs capitalize">
                {c.role}
              </span>
            </MenuItem>
          ))}
          <MenuItem render={<Link href="/onboarding" />}>
            <PlusIcon aria-hidden="true" />
            New company
          </MenuItem>
        </MenuGroup>
        <MenuSeparator />
        {/* Settings and account actions */}
        <MenuGroup>
          <MenuItem render={<Link href="/settings" />}>
            <SettingsIcon aria-hidden="true" />
            Company settings
          </MenuItem>
          <MenuItem render={<Link href="https://accounts.indisoftpro.com/settings" />}>
            <SettingsIcon aria-hidden="true" />
            Account settings
          </MenuItem>
          <MenuItem render={<Link href="https://accounts.indisoftpro.com/billing" />}>
            <LayoutGridIcon aria-hidden="true" />
            Billing and usage
          </MenuItem>
          <MenuItem render={<Link href="https://accounts.indisoftpro.com/logout" />}>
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
    <Sidebar collapsible="icon">
      <SidebarHeader className="gap-2">
        <div className="flex items-center gap-1">
          <CompanySwitcher />
          <CommandPalette />
          <QuickStartMenu />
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
