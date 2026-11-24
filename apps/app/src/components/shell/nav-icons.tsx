import type * as React from "react";
import {
  FileTextIcon,
  NAV_ICONS,
} from "@indisoftpro/ui/components/ui/icons";
import type { NavIconName } from "@/config/nav-manifest";

export type NavIconComponent = React.ComponentType<{
  className?: string;
  "aria-hidden"?: boolean;
}>;

const ICON_MAP: Record<NavIconName, NavIconComponent> = {
  home: NAV_ICONS.home,
  sales: NAV_ICONS.sales,
  purchases: NAV_ICONS.purchases,
  banking: NAV_ICONS.banking,
  parties: NAV_ICONS.parties,
  items: NAV_ICONS.items,
  stock: NAV_ICONS.stock,
  inventory: NAV_ICONS.inventory,
  reports: NAV_ICONS.reports,
  automation: NAV_ICONS.automation,
  dashboard: NAV_ICONS.dashboard,
  entries: NAV_ICONS.entries,
  accounts: NAV_ICONS.accounts,
  gst: NAV_ICONS.gst,
  imports: NAV_ICONS.imports,
  activity: NAV_ICONS.activity,
  settings: NAV_ICONS.settings,
  building: NAV_ICONS.building,
  books: NAV_ICONS.books,
  printer: NAV_ICONS.printer,
  message: NAV_ICONS.message,
  users: NAV_ICONS.users,
  wallet: NAV_ICONS.wallet,
  download: NAV_ICONS.download,
  sparkles: NAV_ICONS.sparkles,
  sliders: NAV_ICONS.sliders,
  code: NAV_ICONS.code,
  plus: NAV_ICONS.plus,
  bell: NAV_ICONS.bell,
  briefcase: NAV_ICONS.briefcase,
  "file-text": NAV_ICONS["file-text"],
  package: NAV_ICONS.package,
  receipt: NAV_ICONS.receipt,
  "credit-card": NAV_ICONS["credit-card"],
  "arrow-left-right": NAV_ICONS["arrow-left-right"],
  moon: NAV_ICONS.moon,
  "panel-left": NAV_ICONS["panel-left"],
  "money-in": NAV_ICONS["money-in"],
  "money-out": NAV_ICONS["money-out"],
  bill: NAV_ICONS.bill,
  store: NAV_ICONS.store,
  clipboard: NAV_ICONS.clipboard,
  truck: NAV_ICONS.truck,
  table: NAV_ICONS.table,
  "delivery-box": NAV_ICONS["delivery-box"],
  repeat: NAV_ICONS.repeat,
  clock: NAV_ICONS.clock,
  tag: NAV_ICONS.tag,
  user: NAV_ICONS.user,
  cart: NAV_ICONS.cart,
  calculator: NAV_ICONS.calculator,
  undo: NAV_ICONS.undo,
  boxes: NAV_ICONS.boxes,
};

export function getNavIcon(name: NavIconName): NavIconComponent {
  return ICON_MAP[name] ?? FileTextIcon;
}
