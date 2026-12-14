"use client";

import * as React from "react";
import { cn } from "@coridawn/ui/lib/utils";

export interface CompositionSegmentItem {
  id: string;
  label: string;
  dotClass: string;
  barClass: string;
  percent: number;
  percentLabel: string;
  meta?: string;
  valueNode: React.ReactNode;
  active?: boolean;
  dimmed?: boolean;
  onClick?: () => void;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
}

export function CompositionSegmentedBar({
  items,
  muted = false,
  "aria-label": ariaLabel = "Distribution breakdown",
  className,
}: {
  items: CompositionSegmentItem[];
  muted?: boolean;
  "aria-label"?: string;
  className?: string;
}): React.ReactElement {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={cn(
        "flex h-2.5 w-full overflow-hidden rounded-full bg-muted",
        className,
      )}
    >
      {items.map((item) => {
        if (item.percent <= 0) return null;
        return (
          <button
            key={item.id}
            type="button"
            aria-pressed={item.active}
            aria-label={`Filter by ${item.label} (${item.percentLabel})`}
            title={`${item.label}: ${item.percentLabel}`}
            onClick={item.onClick}
            onMouseEnter={item.onMouseEnter}
            onMouseLeave={item.onMouseLeave}
            className={cn(
              "h-full cursor-pointer border-r border-card last:border-r-0 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              item.barClass,
              item.dimmed && "opacity-35",
              muted && "opacity-55",
            )}
            style={{ width: `${item.percent}%` }}
          />
        );
      })}
    </div>
  );
}

export function CompositionList({
  items,
  variant = "compact",
  mutedBars = false,
  className,
}: {
  items: CompositionSegmentItem[];
  variant?: "compact" | "bars";
  mutedBars?: boolean;
  className?: string;
}): React.ReactElement {
  if (variant === "compact") {
    return (
      <div className={cn("flex flex-col gap-1", className)}>
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={item.active}
            onClick={item.onClick}
            onMouseEnter={item.onMouseEnter}
            onMouseLeave={item.onMouseLeave}
            className={cn(
              "flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-xs transition-colors hover:bg-tint/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              item.active && "bg-primary/10 ring-1 ring-primary/40",
            )}
          >
            <span className="flex min-w-0 items-center gap-2">
              <span
                aria-hidden="true"
                className={cn("size-2 shrink-0 rounded-full", item.dotClass)}
              />
              <span className="truncate font-medium text-foreground">
                {item.label}
              </span>
              <span className="text-muted-foreground tabular-nums">
                {item.percentLabel}
              </span>
            </span>
            <span className="shrink-0 font-medium text-foreground tabular-nums">
              {item.valueNode}
            </span>
          </button>
        ))}
      </div>
    );
  }

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          aria-pressed={item.active}
          onClick={item.onClick}
          onMouseEnter={item.onMouseEnter}
          onMouseLeave={item.onMouseLeave}
          className={cn(
            "flex w-full cursor-pointer flex-col gap-1 rounded-md px-2.5 py-1.5 text-left transition-colors hover:bg-tint/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            item.active && "bg-primary/10 ring-1 ring-primary/40",
          )}
        >
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="flex min-w-0 items-center gap-2">
              <span
                aria-hidden="true"
                className={cn("size-2 shrink-0 rounded-full", item.dotClass)}
              />
              <span className="truncate font-medium text-foreground">
                {item.label}
              </span>
              {item.meta && (
                <span className="text-muted-foreground tabular-nums">
                  {item.meta}
                </span>
              )}
            </span>
            <span className="flex shrink-0 items-center gap-2 tabular-nums">
              <span className="text-muted-foreground">{item.percentLabel}</span>
              <span className="font-medium text-foreground">
                {item.valueNode}
              </span>
            </span>
          </div>
          <span
            aria-hidden="true"
            className="flex h-1 w-full overflow-hidden rounded-full bg-muted"
          >
            <span
              className={cn(
                "h-full rounded-full",
                item.barClass,
                mutedBars && "opacity-45",
              )}
              style={{ width: `${Math.max(0, Math.min(100, item.percent))}%` }}
            />
          </span>
        </button>
      ))}
    </div>
  );
}
