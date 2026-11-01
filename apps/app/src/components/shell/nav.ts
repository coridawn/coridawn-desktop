import * as React from "react";
import {
  HomeIcon,
  GaugeIcon,
  SalesIcon,
  PurchasesIcon,
  MoneyInIcon,
  UsersIcon,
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
 * U12 NAV: Simple mode default (9 visible items max)
 */
export const primaryNav: NavItem[] = [
  { href: "/", label: "Home", icon: HomeIcon, iconClassName: "text-chart-1" },
  { href: "/dashboard", label: "Business overview", icon: GaugeIcon, iconClassName: "text-chart-2" },
  { href: "/vouchers?type=sales", label: "Sales", icon: SalesIcon, iconClassName: "text-chart-3" },
  { href: "/vouchers?type=purchases", label: "Purchases", icon: PurchasesIcon, iconClassName: "text-chart-4" },
  { href: "/banking", label: "Money", icon: MoneyInIcon, iconClassName: "text-chart-5" },
  { href: "/parties", label: "Customers and suppliers", icon: UsersIcon, iconClassName: "text-chart-1" },
  { href: "/items", label: "Items and stock", icon: WarehouseIcon, iconClassName: "text-chart-2" },
  { href: "/reports", label: "Reports", icon: BarChart3Icon, iconClassName: "text-chart-3" },
  { href: "/automation", label: "Automations", icon: ZapIcon, iconClassName: "text-chart-4" },
];

/**
 * Advanced mode "Books" group (collapsed by default)
 */
export const booksNav: NavItem[] = [
  { href: "/vouchers", label: "All entries", icon: BookOpenIcon, description: "Day book and transaction journal." },
  { href: "/accounts", label: "Chart of accounts", icon: ListTreeIcon, description: "Account heads and balances." },
  { href: "/gst", label: "GST", icon: TaxesIcon, description: "Returns, e-invoices and tax summary." },
  { href: "/imports", label: "Imports", icon: UploadIcon, description: "Spreadsheet files and accounting archives." },
  { href: "/activity", label: "Activity", icon: ActivityIcon, description: "Audit trail of every change." },
];

export const starredNav: NavItem[] = [
  {
    href: "/dashboard",
    iconClassName: "text-chart-2",
    label: "Business overview",
    icon: GaugeIcon,
  },
  {
    href: "/reports/pnl",
    iconClassName: "text-chart-3",
    label: "Profit & loss",
    icon: BarChart3Icon,
  },
];

export const moduleNav = [...primaryNav, ...booksNav].filter(
  (n) => n.description,
);
