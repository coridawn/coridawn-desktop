"use client";

import * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";

export interface FilterPillBarProps {
  /** Left-side pill controls (period selector, date range pill, currency, etc.) */
  start?: React.ReactNode;
  /** Right-side quiet controls or view toggles */
  end?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}

/**
 * FilterPillBar (Shopify Sept 2026 Analytics & Index Filter Strip):
 * Lightweight single-row horizontal cluster of pill selectors with zero bottom
 * border rule, clean spacing, and graceful wrap on narrow viewports.
 */
export function FilterPillBar({
  start,
  end,
  children,
  className,
}: FilterPillBarProps): React.ReactElement {
  return (
    <div
      data-slot="filter-pill-bar"
      className={cn(
        "flex flex-wrap items-center justify-between gap-2 min-h-8",
        className,
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        {start}
        {children}
      </div>
      {end ? (
        <div className="ms-auto flex flex-wrap items-center gap-2 max-sm:ms-0">
          {end}
        </div>
      ) : null}
    </div>
  );
}
