"use client";

import * as React from "react";
import {
  BoxesIcon,
  ClipboardIcon,
  FileTextIcon,
  MoneyInIcon,
  MoneyOutIcon,
  PackageIcon,
  PurchasesIcon,
  ReceiptIcon,
  RepeatIcon,
  SalesIcon,
  ScaleIcon,
  TruckIcon,
  UsersIcon,
  WalletIcon,
  WarehouseIcon,
} from "@coridawn/ui/components/ui/icons";

export function DocTypeIcon({
  iconName,
  className = "size-4",
}: {
  iconName?: string | null;
  className?: string;
}) {
  switch ((iconName ?? "file-text").toLowerCase()) {
    case "sales":
      return <SalesIcon aria-hidden="true" className={className} />;
    case "purchases":
      return <PurchasesIcon aria-hidden="true" className={className} />;
    case "money-in":
      return <MoneyInIcon aria-hidden="true" className={className} />;
    case "money-out":
      return <MoneyOutIcon aria-hidden="true" className={className} />;
    case "scale":
      return <ScaleIcon aria-hidden="true" className={className} />;
    case "repeat":
      return <RepeatIcon aria-hidden="true" className={className} />;
    case "receipt":
      return <ReceiptIcon aria-hidden="true" className={className} />;
    case "clipboard":
      return <ClipboardIcon aria-hidden="true" className={className} />;
    case "package":
      return <PackageIcon aria-hidden="true" className={className} />;
    case "truck":
      return <TruckIcon aria-hidden="true" className={className} />;
    case "wallet":
      return <WalletIcon aria-hidden="true" className={className} />;
    case "warehouse":
      return <WarehouseIcon aria-hidden="true" className={className} />;
    case "boxes":
      return <BoxesIcon aria-hidden="true" className={className} />;
    case "users":
      return <UsersIcon aria-hidden="true" className={className} />;
    default:
      return <FileTextIcon aria-hidden="true" className={className} />;
  }
}
