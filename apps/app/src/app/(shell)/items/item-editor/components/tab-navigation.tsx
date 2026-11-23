"use client";

import React from "react";
import type { ItemTabId } from "@indisoftpro/contracts";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { useItemEditor } from "../context/item-context";

interface TabDef {
  id: ItemTabId;
  label: string;
  hideIfService?: boolean;
}

const TABS: TabDef[] = [
  { id: "overview", label: "Overview" },
  { id: "sales", label: "Sales" },
  { id: "purchasing", label: "Purchasing" },
  { id: "accounting", label: "Accounting" },
  { id: "inventory", label: "Inventory", hideIfService: true },
  { id: "tax", label: "Tax & GST" },
  { id: "variants", label: "Variants & BOM", hideIfService: true },
  { id: "compliance", label: "Compliance" },
  { id: "additional", label: "Additional" },
];

export function TabNavigation() {
  const { state, dispatch } = useItemEditor();
  const isService = state.data.itemType === "service";

  const visibleTabs = TABS.filter((t) => !(isService && t.hideIfService));

  // Count errors per tab
  const getTabErrorCount = (tabId: ItemTabId): number => {
    // Check if any error key belongs to this tab
    let count = 0;
    for (const key of Object.keys(state.errors)) {
      if (
        tabId === "overview" &&
        ["name", "unitId", "sellingPrice", "buyingPrice", "hsnSac"].includes(
          key,
        )
      ) {
        count++;
      } else if (
        tabId === "sales" &&
        ["salespersonId", "minSalesQty", "maxSalesQty"].includes(key)
      ) {
        count++;
      } else if (
        tabId === "purchasing" &&
        ["preferredSupplierId", "suppliers"].includes(key)
      ) {
        count++;
      } else if (
        tabId === "accounting" &&
        ["incomeAccountId", "expenseAccountId", "assetAccountId"].includes(key)
      ) {
        count++;
      } else if (
        tabId === "inventory" &&
        ["reorderLevel", "minimumOrderQty"].includes(key)
      ) {
        count++;
      } else if (tabId === "tax" && ["taxability", "cessRate"].includes(key)) {
        count++;
      } else if (
        tabId === "variants" &&
        ["variants", "bomComponents"].includes(key)
      ) {
        count++;
      }
    }
    return count;
  };

  return (
    <nav
      className="flex items-center gap-1 overflow-x-auto border-b border-border bg-background px-4 py-1.5 scrollbar-none"
      aria-label="Item details sections"
    >
      {visibleTabs.map((t) => {
        const isActive = state.activeTab === t.id;
        const errCount = getTabErrorCount(t.id);

        return (
          <Button
            key={t.id}
            type="button"
            variant="tertiary"
            size="sm"
            onClick={() => dispatch({ type: "SET_ACTIVE_TAB", tab: t.id })}
            className={`group relative flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              isActive
                ? "bg-accent text-accent-foreground font-semibold"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            }`}
          >
            <span>{t.label}</span>

            {/* Error Dot */}
            {errCount > 0 && (
              <span
                className="size-1.5 rounded-full bg-destructive"
                title={`${errCount} error(s) in this section`}
              />
            )}

            {/* Active bottom bar highlight */}
            {isActive && (
              <span className="absolute inset-x-3 -bottom-1.5 h-0.5 rounded-full bg-primary" />
            )}
          </Button>
        );
      })}
    </nav>
  );
}
