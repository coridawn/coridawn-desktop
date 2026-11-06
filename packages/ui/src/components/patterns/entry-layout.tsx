"use client";

import * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";

export interface EntryLayoutProps {
  /** Main transaction form column (max 880px) */
  children: React.ReactNode;
  /** Summary rail / totals panel (320px) */
  rail: React.ReactNode;
  /** Sticky mobile bottom action bar (< 1024px) */
  mobileBar?: React.ReactNode;
  className?: string;
}

/**
 * EntryLayout per U14 & STEP 2:
 * Main column max 880px + sticky summary rail 320px.
 * On mobile/tablet, rail flows naturally and sticky bottom bar docks at the bottom.
 */
export function EntryLayout({
  children,
  rail,
  mobileBar,
  className,
}: EntryLayoutProps): React.ReactElement {
  return (
    <div
      data-slot="entry-layout"
      className={cn(
        "flex flex-col gap-8 pb-20 lg:flex-row lg:items-start lg:gap-8 lg:pb-8",
        className,
      )}
    >
      {/* Main transaction form column */}
      <div className="min-w-0 flex-1 max-w-[880px] space-y-6">{children}</div>

      {/* Sticky summary rail */}
      <div className="w-full shrink-0 lg:w-[320px] lg:sticky lg:top-24 space-y-4">
        {rail}
      </div>

      {/* Mobile sticky footer */}
      {mobileBar && (
        <div className="fixed inset-x-0 bottom-0 z-20 flex items-center justify-between border-t border-border bg-surface/95 px-4 py-3 backdrop-blur-xs lg:hidden">
          {mobileBar}
        </div>
      )}
    </div>
  );
}
