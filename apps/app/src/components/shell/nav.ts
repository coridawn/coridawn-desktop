import {
  ActivityIcon,
  BarChart3Icon,
  BoxesIcon,
  GaugeIcon,
  HomeIcon,
  LandmarkIcon,
  type LucideIcon,
  ReceiptIcon,
  ShoppingCartIcon,
  UsersIcon,
} from "lucide-react";

export type NavItem = { href: string; label: string; icon: LucideIcon; description?: string };

export const primaryNav: NavItem[] = [
  { href: "/", label: "Home", icon: HomeIcon },
  { href: "/dashboard", label: "Dashboard", icon: GaugeIcon },
  { href: "/activity", label: "Activity", icon: ActivityIcon, description: "Every change made in your books, newest first." },
];

export const accountingNav: NavItem[] = [
  { href: "/sales", label: "Sales", icon: ReceiptIcon, description: "Invoices, credit notes and receipts." },
  { href: "/purchases", label: "Purchases", icon: ShoppingCartIcon, description: "Bills, debit notes and payments." },
  { href: "/banking", label: "Banking", icon: LandmarkIcon, description: "Bank accounts, statements and reconciliation." },
  { href: "/parties", label: "Parties", icon: UsersIcon, description: "Customers and suppliers." },
  { href: "/items", label: "Items", icon: BoxesIcon, description: "Goods and services you buy and sell." },
  { href: "/reports", label: "Reports", icon: BarChart3Icon },
];

export const moduleNav = [...primaryNav, ...accountingNav].filter((n) => n.description);
