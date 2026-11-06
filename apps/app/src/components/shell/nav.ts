import * as React from "react";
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
} from "@indisoftpro/ui/components/ui/icons";

export interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  description?: string;
  iconClassName?: string;
  badge?: string | number;
}

/**
 * U12 NAV: Simple mode default (9 visible items per FS-1 design contract)
 * Strict order: Home, Sales, Purchases, Money, Customers & Suppliers, Items, Stock, Reports, Automations
 */
export const primaryNav: NavItem[] = [
  { href: "/", label: "Home", icon: HomeIcon },
  { href: "/vouchers?type=sales", label: "Sales", icon: SalesIcon },
  { href: "/vouchers?type=purchases", label: "Purchases", icon: PurchasesIcon },
  { href: "/banking", label: "Money", icon: MoneyInIcon },
  { href: "/parties", label: "Customers & Suppliers", icon: UsersIcon },
  { href: "/items", label: "Items", icon: PackageIcon },
  { href: "/stock", label: "Stock", icon: WarehouseIcon },
  { href: "/reports", label: "Reports", icon: BarChart3Icon },
  { href: "/automation", label: "Automations", icon: ZapIcon },
];

/**
 * Business group: Overview
 */
export const businessNav: NavItem[] = [
  {
    href: "/dashboard",
    label: "Overview",
    icon: GaugeIcon,
    description: "Business performance and KPI summary.",
  },
];

/**
 * Advanced mode "Books" group (collapsed by default)
 */
export const booksNav: NavItem[] = [
  {
    href: "/vouchers",
    label: "All entries",
    icon: BookOpenIcon,
    description: "Day book and transaction journal.",
  },
  {
    href: "/accounts",
    label: "Chart of accounts",
    icon: ListTreeIcon,
    description: "Account heads and balances.",
  },
  {
    href: "/gst",
    label: "GST",
    icon: TaxesIcon,
    description: "Returns, e-invoices and tax summary.",
  },
  {
    href: "/imports",
    label: "Imports",
    icon: UploadIcon,
    description: "Spreadsheet files and accounting archives.",
  },
  {
    href: "/activity",
    label: "Activity",
    icon: ActivityIcon,
    description: "Audit trail of every change.",
  },
];

export const moduleNav = [...primaryNav, ...businessNav, ...booksNav].filter(
  (n) => n.description,
);
