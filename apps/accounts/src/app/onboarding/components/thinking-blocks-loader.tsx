"use client";

import * as React from "react";
import { cn } from "@coridawn/ui/lib/utils";

const BLOCK_DELAYS_MS = [0, 110, 220, 110, 220, 330, 220, 330, 440];

/**
 * Coridawn's 9-block animated thinking loader (3x3 Sky-to-Orchid grid).
 * Honors `prefers-reduced-motion` via `.animate-cd-block-think` media rule.
 */
export function ThinkingBlocksLoader({ className }: { className?: string }) {
  return (
    <div
      role="status"
      aria-label="Assembling your Coridawn workspace"
      className={cn(
        "grid size-14 grid-cols-3 gap-1.5 rounded-2xl bg-surface-secondary p-2.5",
        className,
      )}
    >
      {BLOCK_DELAYS_MS.map((delay, idx) => (
        <span
          key={idx}
          style={{ animationDelay: `${delay}ms` }}
          className={cn(
            "size-full rounded-sm animate-cd-block-think",
            idx % 3 === 0
              ? "bg-sky-500"
              : idx % 3 === 1
                ? "bg-azure-500"
                : "bg-orchid-500",
          )}
        />
      ))}
    </div>
  );
}
