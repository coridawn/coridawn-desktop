"use client";

import type * as React from "react";
import { Card } from "@coridawn/ui/components/ui/card";
import { Spinner } from "@coridawn/ui/components/ui/spinner";
import { cn } from "@coridawn/ui/lib/utils";

export function Shimmer({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      data-slot="ai-shimmer"
      className={cn(
        "scout-shimmer-text inline-block text-xs font-medium",
        className,
      )}
    >
      {children}
    </span>
  );
}

/**
 * Calm inline status pulse shown while Scout is querying books or executing tools.
 */
export function WorkingPulse({
  label = "Working on it",
  className,
}: {
  label?: string;
  className?: string;
}) {
  return (
    <div
      data-slot="ai-working-pulse"
      role="status"
      aria-live="polite"
      className={cn(
        "inline-flex items-center gap-2 py-1 text-xs text-muted-foreground",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="size-2 shrink-0 rounded-full bg-ai animate-pulse motion-reduce:animate-none"
      />
      <Shimmer>{label}</Shimmer>
    </div>
  );
}

/**
 * Ambient gradient shimmer card shown while an interactive visual artifact
 * (chart, financial report, sub-agent synthesis) is building.
 */
export function WorkingGradientCard({
  label = "Working on it...",
  detail,
  className,
}: {
  label?: string;
  detail?: string;
  className?: string;
}) {
  return (
    <Card
      data-slot="ai-working-card"
      data-testid="scout-working-gradient-card"
      role="status"
      aria-live="polite"
      className={cn(
        "relative overflow-hidden p-0",
        className,
      )}
    >
      <div className="scout-working-glow flex min-h-28 flex-col items-center justify-center gap-1.5 px-4 py-6 text-center">
        <div className="flex items-center gap-2">
          <Spinner className="size-3.5 text-ai" aria-hidden="true" />
          <span className="text-sm font-medium text-ai">{label}</span>
        </div>
        {detail && (
          <span className="text-xs text-muted-foreground">{detail}</span>
        )}
      </div>
    </Card>
  );
}
