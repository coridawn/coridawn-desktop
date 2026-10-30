import {
  ActivityIcon,
  BarChart3Icon,
  BoxesIcon,
  FileTextIcon,
  GaugeIcon,
  HomeIcon,
  LandmarkIcon,
  ReceiptIcon,
  ShoppingCartIcon,
  UsersIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { generatedNav } from "./modules.generated";

export type NavItem = {
  href: string;
  label: string;
  icon: React.FC<{ className?: string }>;
  description?: string;
  iconClassName?: string;
};

export const primaryNav: NavItem[] = [
  { href: "/", label: "Home", icon: HomeIcon },
  { href: "/dashboard", label: "Dashboard", icon: GaugeIcon },
  {
    href: "/activity",
    label: "Activity",
    icon: ActivityIcon,
    description: "Every change made in your books, newest first.",
  },
];

const coreAccountingNav: NavItem[] = [
  {
    href: "/vouchers",
    label: "Vouchers",
    icon: FileTextIcon,
    description: "Day book, voucher entry and ledger register.",
  },
  {
    href: "/sales",
    label: "Sales",
    icon: ReceiptIcon,
    description: "Invoices, credit notes and receipts.",
  },
  {
    href: "/purchases",
    label: "Purchases",
    icon: ShoppingCartIcon,
    description: "Bills, debit notes and payments.",
  },
  {
    href: "/banking",
    label: "Banking",
    icon: LandmarkIcon,
    description: "Bank accounts, statements and reconciliation.",
  },
  {
    href: "/parties",
    label: "Parties",
    icon: UsersIcon,
    description: "Customers and suppliers.",
  },
  {
    href: "/items",
    label: "Items",
    icon: BoxesIcon,
    description: "Goods and services you buy and sell.",
  },
  { href: "/reports", label: "Reports", icon: BarChart3Icon },
];

/** Lane modules append their own entries; `pnpm gen:modules` owns that list. */
export const accountingNav: NavItem[] = [...coreAccountingNav, ...generatedNav];

export const starredNav: NavItem[] = [
  {
    href: "/dashboard",
    iconClassName: "text-primary",
    label: "Business overview",
    icon: GaugeIcon,
  },
  {
    href: "/reports",
    iconClassName: "text-chart-1",
    label: "Profit & loss",
    icon: BarChart3Icon,
  },
];

export const moduleNav = [...primaryNav, ...accountingNav].filter(
  (n) => n.description,
);
