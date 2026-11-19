"use client";

import type * as React from "react";
import {
  ActivityIcon,
  ArrowLeftRightIcon,
  BarChart3Icon,
  BellIcon,
  BookOpenIcon,
  BriefcaseIcon,
  BuildingIcon,
  CodeIcon,
  CreditCardIcon,
  DownloadIcon,
  FileTextIcon,
  GaugeIcon,
  HomeIcon,
  ListTreeIcon,
  MessageSquareIcon,
  MoneyInIcon,
  MoonIcon,
  PackageIcon,
  PanelLeftIcon,
  PlusIcon,
  PrinterIcon,
  PurchasesIcon,
  ReceiptIcon,
  SalesIcon,
  SettingsIcon,
  SlidersIcon,
  SparklesIcon,
  TaxesIcon,
  UploadIcon,
  UsersIcon,
  WalletIcon,
  WarehouseIcon,
  ZapIcon,
} from "@indisoftpro/ui/components/ui/icons";
import type { NavIconName } from "@/config/nav-manifest";

export type NavIconComponent = React.ComponentType<{
  className?: string;
  "aria-hidden"?: boolean;
}>;

const ICON_MAP: Record<NavIconName, NavIconComponent> = {
  home: HomeIcon,
  sales: SalesIcon,
  purchases: PurchasesIcon,
  banking: MoneyInIcon,
  parties: UsersIcon,
  items: PackageIcon,
  stock: WarehouseIcon,
  reports: BarChart3Icon,
  automation: ZapIcon,
  dashboard: GaugeIcon,
  entries: BookOpenIcon,
  accounts: ListTreeIcon,
  gst: TaxesIcon,
  imports: UploadIcon,
  activity: ActivityIcon,
  settings: SettingsIcon,
  building: BuildingIcon,
  books: SalesIcon,
  printer: PrinterIcon,
  message: MessageSquareIcon,
  users: UsersIcon,
  wallet: WalletIcon,
  download: DownloadIcon,
  sparkles: SparklesIcon,
  sliders: SlidersIcon,
  code: CodeIcon,
  plus: PlusIcon,
  bell: BellIcon,
  briefcase: BriefcaseIcon,
  "file-text": FileTextIcon,
  package: PackageIcon,
  receipt: ReceiptIcon,
  "credit-card": CreditCardIcon,
  "arrow-left-right": ArrowLeftRightIcon,
  moon: MoonIcon,
  "panel-left": PanelLeftIcon,
};

export function getNavIcon(name: NavIconName): NavIconComponent {
  return ICON_MAP[name] ?? FileTextIcon;
}
