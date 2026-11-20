import type * as React from "react";
import {
  getPrimaryGroups,
  getSettingsEntries,
  getSidebarChildren,
  resolveEntryHref,
  type NavEntry,
} from "./nav-manifest";
import { getNavIcon } from "@/components/shell/nav-icons";

export interface NavChildItem {
  id: string;
  href: string;
  label: string;
}

export interface NavItem {
  id?: string;
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  description?: string;
  iconClassName?: string;
  badge?: string | number;
  children?: NavChildItem[];
}

export type RouteContext = "sales" | "purchases" | "all";

export interface EntryMenuOption {
  id: string;
  label: string;
  href: string;
  group: "sales" | "purchases" | "accounting";
}

export interface SettingsNavItemDef {
  id: string;
  href: string;
  label: string;
  description: string;
  group: "organization" | "communication" | "team" | "system";
  icon: React.ComponentType<{ className?: string }>;
}

export interface SettingsNavGroup {
  id: SettingsNavItemDef["group"];
  label: string;
  items: SettingsNavItemDef[];
}

function toNavItem(entry: NavEntry): NavItem {
  const children = getSidebarChildren(entry.id);
  return {
    id: entry.id,
    href: resolveEntryHref(entry),
    label: entry.title,
    icon: getNavIcon(entry.icon),
    description: entry.description,
    badge: entry.badge,
    children:
      children.length > 0
        ? children.map((c) => ({
            id: c.id,
            href: resolveEntryHref(c),
            label: c.title,
          }))
        : undefined,
  };
}

const primaryGroups = getPrimaryGroups();
const groupEntries = (id: "home" | "business" | "books") =>
  primaryGroups.find((g) => g.id === id)?.entries ?? [];

export const primaryNav: NavItem[] = groupEntries("home").map(toNavItem);

export const businessNav: NavItem[] = groupEntries("business").map(toNavItem);

export const booksNav: NavItem[] = groupEntries("books").map(toNavItem);

export const SALES_ENTRY_MENU: EntryMenuOption[] = [
  {
    id: "sale",
    label: "Add sale",
    href: "/sales/invoices/new",
    group: "sales",
  },
  {
    id: "sale-return",
    label: "Issue credit note",
    href: "/sales/credit-notes/new",
    group: "sales",
  },
  {
    id: "money-in",
    label: "Record receipt (Money in)",
    href: "/sales/payments-received/new",
    group: "sales",
  },
];

export const PURCHASES_ENTRY_MENU: EntryMenuOption[] = [
  {
    id: "purchase",
    label: "Add purchase bill",
    href: "/purchases/bills/new",
    group: "purchases",
  },
  {
    id: "purchase-order",
    label: "New purchase order",
    href: "/purchases/orders/new",
    group: "purchases",
  },
  {
    id: "grn",
    label: "New goods receipt (GRN)",
    href: "/purchases/grn/new",
    group: "purchases",
  },
  {
    id: "purchase-return",
    label: "Issue debit note",
    href: "/purchases/debit-notes/new",
    group: "purchases",
  },
  {
    id: "money-out",
    label: "Record payment (Money out)",
    href: "/purchases/payments-made/new",
    group: "purchases",
  },
];

export const ACCOUNTING_ENTRY_MENU: EntryMenuOption[] = [
  {
    id: "adjustment",
    label: "Adjustment (Journal)",
    href: "/vouchers/new?flow=adjustment",
    group: "accounting",
  },
  {
    id: "transfer",
    label: "Cash & bank transfer",
    href: "/vouchers/new?flow=transfer",
    group: "accounting",
  },
];

/** The Add menu context follows the page's section, never a query string. */
export function resolveRouteContext(pathname: string): RouteContext {
  if (
    pathname === "/purchases" ||
    pathname.startsWith("/purchases/") ||
    pathname.startsWith("/reports/purchase-register")
  ) {
    return "purchases";
  }
  if (
    pathname === "/sales" ||
    pathname.startsWith("/sales/") ||
    pathname.startsWith("/reports/sales-register")
  ) {
    return "sales";
  }
  return "all";
}

export function getAddEntryMenuItems(context: RouteContext): EntryMenuOption[] {
  if (context === "sales") return SALES_ENTRY_MENU;
  if (context === "purchases") return PURCHASES_ENTRY_MENU;
  return [
    ...SALES_ENTRY_MENU,
    ...PURCHASES_ENTRY_MENU,
    ...ACCOUNTING_ENTRY_MENU,
  ];
}

const SETTINGS_GROUP_MAP: Record<string, SettingsNavItemDef["group"]> = {
  profile: "organization",
  books: "organization",
  templates: "organization",
  messaging: "communication",
  team: "team",
  billing: "team",
  backup: "system",
  assistant: "system",
  appearance: "system",
  developer: "system",
};

export const SETTINGS_NAV_ITEMS: SettingsNavItemDef[] = getSettingsEntries(
  true,
).map((entry) => {
  const shortId = entry.id.replace(/^settings\./, "");
  return {
    id: shortId,
    href: entry.href ?? `/settings/${shortId}`,
    label: entry.title,
    description: entry.description,
    group: SETTINGS_GROUP_MAP[shortId] ?? "system",
    icon: getNavIcon(entry.icon),
  };
});

export function getSettingsNavGroups(
  includeBilling: boolean,
  searchQuery = "",
): SettingsNavGroup[] {
  const q = searchQuery.trim().toLowerCase();
  const visible = SETTINGS_NAV_ITEMS.filter(
    (item) =>
      (item.id !== "billing" || includeBilling) &&
      (!q ||
        item.label.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q)),
  );
  const groupLabels: Array<{ id: SettingsNavItemDef["group"]; label: string }> =
    [
      { id: "organization", label: "Organization" },
      { id: "communication", label: "Communication" },
      { id: "team", label: "Team & billing" },
      { id: "system", label: "System & AI" },
    ];
  return groupLabels
    .map((g) => ({
      id: g.id,
      label: g.label,
      items: visible.filter((item) => item.group === g.id),
    }))
    .filter((g) => g.items.length > 0);
}
