"use client";

import * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  HelpCircleIcon,
  TrendingUpIcon,
  TrendingDownIcon,
} from "@indisoftpro/ui/components/ui/icons";

export interface StatItem {
  id: string;
  label: string;
  value: React.ReactNode;
  sub?: string;
  delta?: {
    value: string;
    isPositive?: boolean;
    period?: string;
  };
  onExplain?: () => void;
  empty?: boolean;
}

export interface StatStripProps {
  items: StatItem[];
  className?: string;
}

/**
 * StatStrip per U1 & STEP 2:
 * 4-6 cells in ONE single bordered container (`data-container`) split by hairlines.
 * Label uppercase tracking 0.04em, value 28px semibold tabular-nums, hover Explain button.
 */
export function StatStrip({
  items,
  className,
}: StatStripProps): React.ReactElement {
  return (
    <div
      data-container=""
      data-slot="stat-strip"
      className={cn(
        "grid overflow-hidden rounded-md border border-border bg-card divide-y sm:divide-y-0 sm:divide-x divide-border",
        items.length === 2 && "grid-cols-1 sm:grid-cols-2",
        items.length === 3 && "grid-cols-1 sm:grid-cols-3",
        items.length === 4 && "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4",
        items.length === 5 && "grid-cols-1 sm:grid-cols-3 lg:grid-cols-5",
        items.length >= 6 && "grid-cols-1 sm:grid-cols-3 lg:grid-cols-6",
        className,
      )}
    >
      {items.map((item) => (
        <div
          key={item.id}
          className="group relative flex flex-col justify-between p-4 transition-colors hover:bg-tint/40"
        >
          <div className="flex items-center justify-between gap-1">
            <span className="text-th text-muted-foreground truncate">
              {item.label}
            </span>
            {item.onExplain && (
              <Button
                aria-label="Explain this figure"
                size="icon-xs"
                variant="ghost"
                onClick={item.onExplain}
                className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity"
                title="Explain this figure"
              >
                <HelpCircleIcon className="size-3.5 text-muted-foreground" />
              </Button>
            )}
          </div>

          <div className="mt-2">
            {item.empty ? (
              <div className="text-kpi text-muted-foreground">—</div>
            ) : (
              <div className="text-kpi text-foreground truncate">
                {item.value}
              </div>
            )}
          </div>

          <div className="mt-2 flex items-center justify-between gap-2 text-meta text-muted-foreground">
            {item.delta ? (
              <span
                className={cn(
                  "inline-flex items-center gap-1 font-medium",
                  item.delta.isPositive ? "text-success" : "text-destructive",
                )}
              >
                {item.delta.isPositive ? (
                  <TrendingUpIcon className="size-3.5" />
                ) : (
                  <TrendingDownIcon className="size-3.5" />
                )}
                <span className="tabular-nums">{item.delta.value}</span>
                {item.delta.period && (
                  <span className="text-muted-foreground font-normal">
                    {item.delta.period}
                  </span>
                )}
              </span>
            ) : (
              <span>{item.sub ?? (item.empty ? "No entries yet" : "")}</span>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
