"use client";

import type * as React from "react";
import { Card } from "@indisoftpro/ui/components/ui/card";
import { Spinner } from "@indisoftpro/ui/components/ui/spinner";
import { cn } from "@indisoftpro/ui/lib/utils";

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
        "indi-shimmer-text inline-block text-xs font-medium",
        className,
      )}
    >
      {children}
    </span>
  );
}

/**
 * Shopify Sidekick-inspired moving gradient card shown while an interactive
 * visual artifact (chart, financial report, sub-agent synthesis) is building.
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
      data-testid="indi-working-gradient-card"
      role="status"
      aria-live="polite"
      className={cn(
        "relative overflow-hidden border border-border/60 p-0",
        className,
      )}
    >
      <div className="indi-working-glow flex min-h-28 flex-col items-center justify-center gap-1.5 px-4 py-6 text-center">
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
