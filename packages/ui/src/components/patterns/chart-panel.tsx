"use client";

import * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";
import { BarChart3Icon } from "@indisoftpro/ui/components/ui/icons";

export interface ChartPanelProps {
  title: string;
  description?: string;
  action?: React.ReactNode;
  kpi?: React.ReactNode;
  kpiLabel?: string;
  isEmpty?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}

/**
 * ChartPanel per U1 & U13:
 * Bordered container on L1 frame (--card fill, 1px --border) containing chart, KPI header, and ghost empty state.
 */
export function ChartPanel({
  title,
  description,
  action,
  kpi,
  kpiLabel,
  isEmpty,
  emptyTitle = "No data yet",
  emptyDescription = "Record your first transactions to see trends here.",
  emptyAction,
  children,
  className,
}: ChartPanelProps): React.ReactElement {
  return (
    <div
      data-slot="chart-panel"
      className={cn(
        "flex flex-col rounded-md border border-border bg-card p-4 sm:p-5",
        className,
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-2 mb-4">
        <div>
          <h3 className="text-section font-semibold text-foreground tracking-tight">
            {title}
          </h3>
          {description && (
            <p className="text-xs text-muted-foreground mt-0.5">
              {description}
            </p>
          )}
          {kpi && (
            <div className="mt-2 flex items-baseline gap-2">
              <div className="text-kpi font-semibold text-foreground">
                {kpi}
              </div>
              {kpiLabel && (
                <span className="text-xs text-muted-foreground">
                  {kpiLabel}
                </span>
              )}
            </div>
          )}
        </div>
        {action && <div className="flex items-center gap-2">{action}</div>}
      </div>

      {isEmpty ? (
        <div className="flex flex-col items-center justify-center py-12 text-center">
          <div className="flex size-10 items-center justify-center rounded-full bg-tint text-muted-foreground mb-2">
            <BarChart3Icon className="size-5" />
          </div>
          <p className="text-sm font-medium text-foreground">{emptyTitle}</p>
          <p className="text-xs text-muted-foreground max-w-xs mt-1 mb-4">
            {emptyDescription}
          </p>
          {emptyAction}
        </div>
      ) : (
        <div className="w-full flex-1 min-h-[220px]">{children}</div>
      )}
    </div>
  );
}
