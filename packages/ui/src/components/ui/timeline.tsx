"use client";

import * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";

export interface TimelineEntry {
  id: string;
  title: React.ReactNode;
  description?: React.ReactNode;
  timestamp?: React.ReactNode;
  icon?: React.ReactNode;
}

export interface TimelineProps {
  items: TimelineEntry[];
  className?: string;
}

export function Timeline({ items, className }: TimelineProps) {
  return (
    <ol
      data-slot="timeline"
      className={cn(
        "relative flex flex-col gap-4 border-l border-border pl-4",
        className,
      )}
    >
      {items.map((item) => (
        <li key={item.id} className="relative flex flex-col gap-0.5">
          <span
            aria-hidden="true"
            className="absolute -left-[21px] top-1 flex size-2.5 items-center justify-center rounded-full border border-border bg-card"
          />
          <div className="flex items-baseline justify-between gap-2">
            <div className="flex items-center gap-1.5 text-sm font-medium text-foreground">
              {item.icon ? (
                <span className="text-muted-foreground">{item.icon}</span>
              ) : null}
              <span>{item.title}</span>
            </div>
            {item.timestamp ? (
              <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                {item.timestamp}
              </span>
            ) : null}
          </div>
          {item.description ? (
            <div className="text-xs text-muted-foreground">
              {item.description}
            </div>
          ) : null}
        </li>
      ))}
    </ol>
  );
}
