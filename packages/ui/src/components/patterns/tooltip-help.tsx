"use client";

import * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";
import { HelpCircleIcon } from "@indisoftpro/ui/components/ui/icons";
import {
  Popover,
  PopoverTrigger,
  PopoverPopup,
} from "@indisoftpro/ui/components/ui/popover";
import { Button } from "@indisoftpro/ui/components/ui/button";

export interface TooltipHelpProps {
  /** Term title */
  term: string;
  /** Plain English explanation */
  children: React.ReactNode;
  /** Official GST/Income Tax Act statutory reference */
  statutoryRef?: string;
  className?: string;
}

/**
 * TooltipHelp per U7 & U15:
 * Contextual explanation for business owners on complex tax and accounting terms.
 */
export function TooltipHelp({
  term,
  children,
  statutoryRef,
  className,
}: TooltipHelpProps): React.ReactElement {
  const [open, setOpen] = React.useState(false);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label={`What is ${term}?`}
            className={cn(
              "inline-flex size-4 items-center justify-center text-muted-foreground hover:text-foreground",
              className,
            )}
          >
            <HelpCircleIcon className="size-3.5" />
          </Button>
        }
      />
      <PopoverPopup
        align="start"
        side="bottom"
        sideOffset={6}
        className="w-64 p-3 bg-popover z-50"
      >
        <div className="space-y-1.5 text-xs">
          <div className="font-semibold text-foreground">{term}</div>
          <div className="text-muted-foreground leading-relaxed">
            {children}
          </div>
          {statutoryRef && (
            <div className="border-t border-border pt-1.5 text-[11px] font-medium text-foreground">
              Reference: {statutoryRef}
            </div>
          )}
        </div>
      </PopoverPopup>
    </Popover>
  );
}
