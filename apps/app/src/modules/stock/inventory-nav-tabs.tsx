"use client";

import Link from "next/link";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { useCompanyHref } from "@/lib/company-urls";

export type InventoryMasterTab =
  | "items"
  | "units"
  | "groups"
  | "categories"
  | "godowns"
  | "batches";

export const INVENTORY_MASTER_TABS: ReadonlyArray<{
  id: InventoryMasterTab;
  label: string;
  href: string;
}> = [
  { id: "items", label: "Items", href: "/items" },
  { id: "units", label: "Units", href: "/inventory/units" },
  { id: "groups", label: "Stock groups", href: "/inventory/groups" },
  { id: "categories", label: "Categories", href: "/inventory/categories" },
  { id: "godowns", label: "Godowns", href: "/inventory/godowns" },
  { id: "batches", label: "Batch & expiry", href: "/inventory/batches" },
];

export function InventoryNavTabs({
  activeTab,
}: {
  activeTab: InventoryMasterTab;
}) {
  const hrefFor = useCompanyHref();

  return (
    <nav
      aria-label="Inventory masters"
      className="flex flex-wrap items-center gap-1.5 border-b border-border pb-3"
    >
      {INVENTORY_MASTER_TABS.map((tab) => (
        <Button
          key={tab.id}
          size="sm"
          variant={activeTab === tab.id ? "primary" : "tertiary"}
          render={
            <Link
              href={hrefFor(tab.href)}
              aria-current={activeTab === tab.id ? "page" : undefined}
            />
          }
        >
          {tab.label}
        </Button>
      ))}
    </nav>
  );
}
