"use client";

import * as React from "react";
import { cn } from "@coridawn/ui/lib/utils";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "@coridawn/ui/components/ui/tooltip";
import {
  SparklesIcon,
  ActivityIcon,
  XIcon,
} from "@coridawn/ui/components/ui/icons";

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
        "fixed inset-y-0 right-0 z-40 flex flex-col w-full sm:w-[380px] lg:w-[35%] lg:max-w-[480px] border-0 bg-card shadow-container transition-transform animate-in slide-in-from-right duration-200",
        className,
      )}
    >
      {/* Header bar with tabs and close button */}
      <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
        <div className="flex items-center gap-1 bg-surface-secondary rounded-control border border-border-subdued p-0.5">
          <Button
            size="sm"
            variant={activeTab === "assistant" ? "secondary" : "tertiary"}
            onClick={() => onTabChange?.("assistant")}
            className="gap-1.5"
            aria-label="Assistant tab"
          >
            <SparklesIcon className="size-3.5 text-accent-purple" />
            <span>Assistant</span>
          </Button>
          <Button
            size="sm"
            variant={activeTab === "activity" ? "secondary" : "tertiary"}
            onClick={() => onTabChange?.("activity")}
            className="gap-1.5"
            aria-label="Activity tab"
          >
            <ActivityIcon className="size-3.5 text-muted-foreground" />
            <span>Activity</span>
          </Button>
        </div>

        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                size="icon"
                variant="tertiary"
                onClick={() => onOpenChange(false)}
                aria-label="Close assistant"
              >
                <XIcon />
              </Button>
            }
          />
          <TooltipPopup side="bottom">Close assistant</TooltipPopup>
        </Tooltip>
      </div>

      {/* Main panel content */}
      <div className="flex-1 overflow-y-auto p-4">{children}</div>
    </aside>
  );
}
