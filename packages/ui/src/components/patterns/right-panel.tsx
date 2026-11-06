"use client";

import * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  SparklesIcon,
  ActivityIcon,
  XIcon,
} from "@indisoftpro/ui/components/ui/icons";

export interface RightPanelProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  activeTab?: "assistant" | "activity";
  onTabChange?: (tab: "assistant" | "activity") => void;
  children: React.ReactNode;
  className?: string;
}

/**
 * RightPanel per U11:
 * Contextual assistant / slide-over right panel, closed by default, occupies 35% viewport width on desktop (min 380px, max 480px).
 */
export function RightPanel({
  open,
  onOpenChange,
  activeTab = "assistant",
  onTabChange,
  children,
  className,
}: RightPanelProps): React.ReactElement | null {
  if (!open) return null;

  return (
    <aside
      data-slot="right-panel"
      aria-label="Assistant panel"
      className={cn(
        "fixed inset-y-0 right-0 z-40 flex flex-col w-full sm:w-[380px] lg:w-[35%] lg:max-w-[480px] border-l border-border bg-card shadow-(--p-shadow-container) transition-transform animate-in slide-in-from-right duration-200",
        className,
      )}
    >
      {/* Header bar with tabs and close button */}
      <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
        <div className="flex items-center gap-1 bg-tint/60 rounded-md p-0.5">
          <Button
            size="sm"
            variant={activeTab === "assistant" ? "chunky" : "ghost"}
            onClick={() => onTabChange?.("assistant")}
            className="h-7 px-2.5 text-xs gap-1.5"
            aria-label="Assistant tab"
          >
            <SparklesIcon className="size-3.5 text-accent-purple" />
            <span>Assistant</span>
          </Button>
          <Button
            size="sm"
            variant={activeTab === "activity" ? "chunky" : "ghost"}
            onClick={() => onTabChange?.("activity")}
            className="h-7 px-2.5 text-xs gap-1.5"
            aria-label="Activity tab"
          >
            <ActivityIcon className="size-3.5 text-muted-foreground" />
            <span>Activity</span>
          </Button>
        </div>

        <Button
          size="icon-xs"
          variant="ghost"
          onClick={() => onOpenChange(false)}
          aria-label="Close assistant"
        >
          <XIcon className="size-4" />
        </Button>
      </div>

      {/* Main panel content */}
      <div className="flex-1 overflow-y-auto p-4">{children}</div>
    </aside>
  );
}
