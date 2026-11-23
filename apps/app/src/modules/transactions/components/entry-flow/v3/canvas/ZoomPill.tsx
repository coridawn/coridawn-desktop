"use client";

import * as React from "react";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Tooltip,
  TooltipTrigger,
  TooltipPopup,
} from "@indisoftpro/ui/components/ui/tooltip";
import { MinusIcon, PlusIcon } from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";

interface ZoomPillProps {
  scale: number;
  fitScale: number;
  isFitMode: boolean;
  onSetScale: (scale: number, isFit: boolean) => void;
  className?: string;
}

export function ZoomPill({
  scale,
  fitScale,
  isFitMode,
  onSetScale,
  className,
}: ZoomPillProps) {
  const percent = Math.round(scale * 100);

  const zoomIn = () => {
    const next = Math.min(2.5, Number((scale + 0.1).toFixed(2)));
    onSetScale(next, false);
  };

  const zoomOut = () => {
    const next = Math.max(0.35, Number((scale - 0.1).toFixed(2)));
    onSetScale(next, false);
  };

  const setFit = () => {
    onSetScale(fitScale, true);
  };

  const set100 = () => {
    onSetScale(1.0, false);
  };

  return (
    <div
      role="toolbar"
      aria-label="Document zoom controls"
      className={cn(
        "flex items-center gap-1 rounded-full bg-surface/95 px-2 py-1 shadow-md backdrop-blur-md voucher-no-print",
        className,
      )}
    >
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              type="button"
              variant="tertiary"
              size="icon"
              className="size-6 rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
              onClick={zoomOut}
              disabled={scale <= 0.35}
              aria-label="Zoom out"
            />
          }
        >
          <MinusIcon className="size-3.5" />
        </TooltipTrigger>
        <TooltipPopup>Zoom out (Ctrl -)</TooltipPopup>
      </Tooltip>

      <span
        data-testid="zoom-level"
        className="w-11 text-center tabular-nums text-caption font-semibold tracking-tight text-foreground"
      >
        {percent}%
      </span>

      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              type="button"
              variant="tertiary"
              size="icon"
              className="size-6 rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
              onClick={zoomIn}
              disabled={scale >= 2.5}
              aria-label="Zoom in"
            />
          }
        >
          <PlusIcon className="size-3.5" />
        </TooltipTrigger>
        <TooltipPopup>Zoom in (Ctrl +)</TooltipPopup>
      </Tooltip>

      <div className="mx-1 h-3.5 w-px bg-border" />

      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              type="button"
              variant={isFitMode ? "secondary" : "tertiary"}
              size="sm"
              className={cn(
                "h-6 rounded-full px-2 text-caption font-medium",
                isFitMode
                  ? "bg-primary text-primary-foreground hover:bg-primary/90"
                  : "text-muted-foreground hover:bg-muted",
              )}
              onClick={setFit}
            >
              Fit
            </Button>
          }
        />
        <TooltipPopup>Fit to screen (Ctrl 0)</TooltipPopup>
      </Tooltip>

      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              type="button"
              variant={!isFitMode && percent === 100 ? "secondary" : "tertiary"}
              size="sm"
              className={cn(
                "h-6 rounded-full px-2 text-caption font-medium",
                !isFitMode && percent === 100
                  ? "bg-primary text-primary-foreground hover:bg-primary/90"
                  : "text-muted-foreground hover:bg-muted",
              )}
              onClick={set100}
            >
              100%
            </Button>
          }
        />
        <TooltipPopup>Actual size (Ctrl 1)</TooltipPopup>
      </Tooltip>
    </div>
  );
}
