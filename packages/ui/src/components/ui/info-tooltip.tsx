"use client";

import * as React from "react";
import { InfoIcon } from "@coridawn/ui/components/ui/icons";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "@coridawn/ui/components/ui/tooltip";
import { cn } from "@coridawn/ui/lib/utils";

export interface InfoTooltipProps {
  /** Short, plain-language explanation shown on hover/focus/tap */
  content: React.ReactNode;
  /** Optional bold lead-in title inside the tooltip */
  title?: string;
  /** Accessible label for screen readers (e.g. "About Cost centre") */
  label?: string;
  side?: "top" | "bottom" | "left" | "right";
  className?: string;
}

/**
 * Compact inline info icon that reveals detailed field or metric guidance on demand.
 */
export function InfoTooltip({
  content,
  title,
  label = "More information",
  side = "top",
  className,
}: InfoTooltipProps): React.ReactElement {
  const [open, setOpen] = React.useState(false);

  return (
    <Tooltip open={open} onOpenChange={setOpen}>
      <TooltipTrigger
        render={
          <button
            type="button"
            aria-label={label}
            onClick={() => setOpen((prev) => !prev)}
            className={cn(
              "inline-flex size-4 shrink-0 items-center justify-center rounded-full text-muted-foreground/75 transition-colors duration-fast ease-standard hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              className,
            )}
          />
        }
      >
        <InfoIcon className="size-3.5" aria-hidden="true" />
      </TooltipTrigger>
      <TooltipPopup side={side} className="cd-info-tooltip-popup">
        <div className="flex flex-col gap-0.5 text-left">
          {title ? (
            <span className="text-caption font-semibold text-tooltip-foreground">
              {title}
            </span>
          ) : null}
          <span className="text-caption leading-snug text-tooltip-foreground">
            {content}
          </span>
        </div>
      </TooltipPopup>
    </Tooltip>
  );
}
