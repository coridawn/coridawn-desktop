"use client";

import * as React from "react";
import { TabsList, TabsTab, Tabs } from "@indisoftpro/ui/components/ui/tabs";

export interface SavedViewTabItem {
  id: string;
  label: string;
  count?: number;
}

export interface SavedViewTabsProps {
  tabs: SavedViewTabItem[];
  value: string;
  onValueChange: (value: string) => void;
  className?: string;
}

/**
 * SavedViewTabs per U13:
 * Underline tabs for list saved views with real counts only (overdue, drafts, etc.).
 */
export function SavedViewTabs({
  tabs,
  value,
  onValueChange,
  className,
}: SavedViewTabsProps): React.ReactElement {
  return (
    <Tabs
      value={value}
      onValueChange={onValueChange}
      className={className ?? "w-full max-w-full"}
    >
      <div className="w-full max-w-full overflow-x-auto">
        <TabsList
          variant="underline"
          className="border-b border-border w-max min-w-full justify-start rounded-none p-0 bg-transparent flex-nowrap"
        >
          {tabs.map((tab) => (
            <TabsTab
              key={tab.id}
              value={tab.id}
              className="flex shrink-0 items-center gap-1.5 px-3 py-2 text-sm font-medium text-muted-foreground data-active:text-primary data-active:font-semibold"
            >
              <span>{tab.label}</span>
              {typeof tab.count === "number" && tab.count > 0 && (
                <span
                  data-qty=""
                  className="inline-flex items-center justify-center rounded-full bg-tint px-1.5 py-0.2 text-[11px] font-semibold tabular-nums text-foreground"
                >
                  {tab.count}
                </span>
              )}
            </TabsTab>
          ))}
        </TabsList>
      </div>
    </Tabs>
  );
}
