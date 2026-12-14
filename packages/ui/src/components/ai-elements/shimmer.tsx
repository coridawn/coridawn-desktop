"use client";

import type * as React from "react";
import { useEffect, useState } from "react";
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
export type ScoutMatrixMode = "thinking" | "processing" | "responding";
export type ScoutMatrixPattern = "spiral" | "wave" | "ripple";

const defaultPatternByMode: Record<ScoutMatrixMode, ScoutMatrixPattern> = {
  thinking: "wave",
  processing: "spiral",
  responding: "ripple",
};

const nextPatternByPattern: Record<ScoutMatrixPattern, ScoutMatrixPattern> = {
  spiral: "wave",
  wave: "ripple",
  ripple: "spiral",
};

export function ScoutMatrixLoader({
  mode = "thinking",
  size = "md",
  interactive = true,
  className,
}: {
  mode?: ScoutMatrixMode;
  size?: "sm" | "md";
  interactive?: boolean;
  className?: string;
}) {
  const [pattern, setPattern] = useState<ScoutMatrixPattern>(
    defaultPatternByMode[mode],
  );

  useEffect(() => {
    setPattern(defaultPatternByMode[mode]);
  }, [mode]);

  const content = (
    <>
      {Array.from({ length: 9 }, (_, index) => (
        <span
          // index keeps the 3x3 grid deterministic and maps CSS selectors to cells
          key={index}
          className="scout-matrix-cell"
        />
      ))}
    </>
  );

  if (interactive) {
    return (
      <button
        type="button"
        data-slot="ai-scout-matrix-loader"
        data-size={size}
        data-mode={mode}
        data-pattern={pattern}
        title={`${mode} · Click to change rhythm`}
        aria-label={`${mode} activity. Click to change rhythm`}
        className={cn("scout-matrix-loader", className)}
        onClick={() => setPattern((current) => nextPatternByPattern[current])}
      >
        {content}
      </button>
    );
  }

  return (
    <span
      data-slot="ai-scout-matrix-loader"
      data-size={size}
      data-mode={mode}
      data-pattern={pattern}
      aria-hidden="true"
      className={cn("scout-matrix-loader", className)}
    >
      {content}
    </span>
  );
}

export function WorkingPulse({
  label = "Working on it",
  mode = "thinking",
  size = "md",
  className,
}: {
  label?: string;
  mode?: ScoutMatrixMode;
  size?: "sm" | "md";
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
      <ScoutMatrixLoader mode={mode} size={size} />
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
      className={cn("relative overflow-hidden p-0", className)}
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
