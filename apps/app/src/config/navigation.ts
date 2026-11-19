import type * as React from "react";
import {
  HomeIcon,
  GaugeIcon,
  SalesIcon,
  PurchasesIcon,
  MoneyInIcon,
  UsersIcon,
  PackageIcon,
  WarehouseIcon,
  BarChart3Icon,
  ZapIcon,
  BookOpenIcon,
  ListTreeIcon,
  TaxesIcon,
  UploadIcon,
  ActivityIcon,
  BuildingIcon,
  PrinterIcon,
  MessageSquareIcon,
  WalletIcon,
  DownloadIcon,
  SparklesIcon,
  SlidersIcon,
} from "@indisoftpro/ui/components/ui/icons";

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

export const primaryNav: NavItem[] = [
  { id: "home", href: "/", label: "Home", icon: HomeIcon },
  {
    id: "sales",
    href: "/vouchers?type=sales",
    label: "Sales",
    icon: SalesIcon,
    children: [
      {
        id: "sales-invoices",
        href: "/vouchers?type=sales",
        label: "Invoices",
        matchType: "sales",
      },
      {
        id: "sales-credit-notes",
        href: "/vouchers?type=credit_note",
        label: "Credit notes",
        matchType: "credit_note",
      },
      {
        id: "sales-receipts",
        href: "/vouchers?type=receipt",
        label: "Payment receipts",
        matchType: "receipt",
      },
      {
        id: "sales-customers",
        href: "/parties?side=debtor",
        label: "Customers",
        matchSide: "debtor",
        matchPathPrefix: "/parties",
      },
      {
        id: "sales-register",
        href: "/reports/sales-register",
        label: "Sales register",
        matchPathPrefix: "/reports/sales-register",
      },
    ],
  },
  {
    id: "purchases",
    href: "/vouchers?type=purchases",
    label: "Purchases",
    icon: PurchasesIcon,
    children: [
      {
        id: "purchase-bills",
        href: "/vouchers?type=purchases",
        label: "Bills",
        matchType: "purchases",
      },
      {
        id: "purchase-orders",
        href: "/purchases/orders",
        label: "Purchase orders",
        matchPathPrefix: "/purchases/orders",
      },
      {
        id: "purchase-grn",
        href: "/purchases/grn",
        label: "Goods receipts (GRN)",
        matchPathPrefix: "/purchases/grn",
      },
      {
        id: "purchase-debit-notes",
        href: "/vouchers?type=debit_note",
        label: "Debit notes",
        matchType: "debit_note",
      },
      {
        id: "purchase-payments",
        href: "/vouchers?type=payment",
        label: "Supplier payments",
        matchType: "payment",
      },
      {
        id: "purchase-suppliers",
        href: "/parties?side=creditor",
        label: "Suppliers",
        matchSide: "creditor",
        matchPathPrefix: "/parties",
      },
      {
        id: "purchase-register",
        href: "/reports/purchase-register",
        label: "Purchase register",
        matchPathPrefix: "/reports/purchase-register",
      },
    ],
  },
  { id: "banking", href: "/banking", label: "Money", icon: MoneyInIcon },
  {
    id: "parties",
    href: "/parties",
    label: "Customers & Suppliers",
    icon: UsersIcon,
  },
  { id: "items", href: "/items", label: "Items", icon: PackageIcon },
  { id: "stock", href: "/stock", label: "Stock", icon: WarehouseIcon },
  { id: "reports", href: "/reports", label: "Reports", icon: BarChart3Icon },
  {
    id: "automation",
    href: "/automation",
    label: "Automations",
    icon: ZapIcon,
  },
];

export const businessNav: NavItem[] = [
  {
    id: "dashboard",
    href: "/dashboard",
    label: "Overview",
    icon: GaugeIcon,
    description: "Business performance and KPI summary.",
  },
];

export const booksNav: NavItem[] = [
  {
    id: "entries",
    href: "/vouchers",
    label: "All entries",
    icon: BookOpenIcon,
    description: "Day book and transaction journal.",
  },
  {
    id: "accounts",
    href: "/accounts",
    label: "Chart of accounts",
    icon: ListTreeIcon,
    description: "Account heads and balances.",
  },
  {
    id: "gst",
    href: "/gst",
    label: "GST",
    icon: TaxesIcon,
    description: "Returns, e-invoices and tax summary.",
  },
  {
    id: "imports",
    href: "/imports",
    label: "Imports",
    icon: UploadIcon,
    description: "Spreadsheet files and accounting archives.",
  },
  {
    id: "activity",
    href: "/activity",
    label: "Activity",
    icon: ActivityIcon,
    description: "Audit trail of every change.",
  },
];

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

export const SETTINGS_NAV_ITEMS: SettingsNavItemDef[] = [
  {
    id: "profile",
    href: "/settings/profile",
    label: "Business profile",
    description: "Company identity, contact info, and legal registration",
    group: "organization",
    icon: BuildingIcon,
  },
  {
    id: "books",
    href: "/settings/books",
    label: "Books & periods",
    description: "Financial years, numbering series, and GST defaults",
    group: "organization",
    icon: SalesIcon,
  },
  {
    id: "templates",
    href: "/settings/templates",
    label: "Print & PDF templates",
    description: "Document header, branding, bank details, and footer notes",
    group: "organization",
    icon: PrinterIcon,
  },
  {
    id: "messaging",
    href: "/settings/messaging",
    label: "Messaging & Reminders",
    description:
      "WhatsApp, Email (Resend), SMS DLT status, and payment notifications",
    group: "communication",
    icon: MessageSquareIcon,
  },
  {
    id: "team",
    href: "/settings/team",
    label: "Users & roles",
    description: "Team members, role permissions, and user invites",
    group: "team",
    icon: UsersIcon,
  },
  {
    id: "billing",
    href: "/settings/billing",
    label: "Plans & billing",
    description:
      "Subscription tier, usage quotas, payment methods, and receipts",
    group: "team",
    icon: WalletIcon,
  },
  {
    id: "backup",
    href: "/settings/backup",
    label: "Connected accounts & backup",
    description: "Automated backups, bank feeds, and export files",
    group: "system",
    icon: DownloadIcon,
  },
  {
    id: "assistant",
    href: "/settings/assistant",
    label: "AI assistant",
    description:
      "Hosted model consent, quotas, confirmed business notes, and derived profile",
    group: "system",
    icon: SparklesIcon,
  },
  {
    id: "appearance",
    href: "/settings/appearance",
    label: "Appearance & Accessibility",
    description: "Density, reduced motion, and contrast display preferences",
    group: "system",
    icon: SlidersIcon,
  },
  {
    id: "developer",
    href: "/settings/developer",
    label: "Developer & data",
    description: "Company identifiers, API tokens, and danger zone",
    group: "system",
    icon: SlidersIcon,
  },
];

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
