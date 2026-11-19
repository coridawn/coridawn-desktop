import type * as React from "react";
import {
  getSettingsEntries,
  getSidebarChildren,
  getSidebarMainEntries,
  getSidebarSectionEntries,
  type NavEntry,
} from "./nav-manifest";
import { getNavIcon } from "@/components/shell/nav-icons";

export interface NavChildItem {
  id: string;
  href: string;
  label: string;
  matchType?: string;
  matchSide?: string;
  matchPathPrefix?: string;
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
    href: entry.href ?? "/",
    label: entry.title,
    icon: getNavIcon(entry.icon),
    description: entry.description,
    badge: entry.badge,
    children:
      children.length > 0
        ? children.map((c) => ({
            id: c.id,
            href: c.href ?? "/",
            label: c.title,
            matchType: c.matchType,
            matchSide: c.matchSide,
            matchPathPrefix: c.matchPathPrefix,
          }))
        : undefined,
  };
}

export const primaryNav: NavItem[] = getSidebarMainEntries().map(toNavItem);

export const businessNav: NavItem[] =
  getSidebarSectionEntries("business", false).map(toNavItem);

export const booksNav: NavItem[] =
  getSidebarSectionEntries("books", false).map(toNavItem);

export const SALES_ENTRY_MENU: EntryMenuOption[] = [
  {
    id: "sale",
    label: "Add sale",
    href: "/vouchers/new?flow=sale",
    group: "sales",
  },
  {
    id: "sale-return",
    label: "Issue credit note",
    href: "/vouchers/new?flow=sale-return",
    group: "sales",
  },
  {
    id: "money-in",
    label: "Record receipt (Money in)",
    href: "/vouchers/new?flow=money-in",
    group: "sales",
  },
];

export const PURCHASES_ENTRY_MENU: EntryMenuOption[] = [
  {
    id: "purchase",
    label: "Add purchase bill",
    href: "/vouchers/new?flow=purchase",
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
    href: "/vouchers/new?flow=purchase-return",
    group: "purchases",
  },
  {
    id: "money-out",
    label: "Record payment (Money out)",
    href: "/vouchers/new?flow=money-out",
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

export function resolveRouteContext(
  pathname: string,
  typeParam?: string | null,
  flowParam?: string | null,
): RouteContext {
  const t = (typeParam ?? "").toLowerCase();
  const f = (flowParam ?? "").toLowerCase();

  if (
    pathname.startsWith("/purchases") ||
    pathname.startsWith("/reports/purchase-register") ||
    t === "purchases" ||
    t === "purchase" ||
    t === "debit_note" ||
    t === "payment" ||
    f === "purchase" ||
    f === "purchase-return" ||
    f === "money-out"
  ) {
    return "purchases";
  }

  if (
    pathname.startsWith("/reports/sales-register") ||
    t === "sales" ||
    t === "sale" ||
    t === "credit_note" ||
    t === "receipt" ||
    f === "sale" ||
    f === "sale-return" ||
    f === "money-in"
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

export function isNavChildActive(
  child: NavChildItem,
  pathname: string,
  currentType: string | null,
  currentSide: string | null,
): boolean {
  if (child.matchType) {
    const normalizedType =
      currentType === "purchase" ? "purchases" : currentType;
    return pathname === "/vouchers" && normalizedType === child.matchType;
  }
  if (child.matchSide) {
    return pathname === "/parties" && currentSide === child.matchSide;
  }
  if (child.matchPathPrefix) {
    return (
      pathname === child.matchPathPrefix ||
      pathname.startsWith(`${child.matchPathPrefix}/`)
    );
  }
  return pathname === child.href;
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
