"use client";

import * as React from "react";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Tooltip, TooltipTrigger, TooltipPopup } from "@indisoftpro/ui/components/ui/tooltip";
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
        "flex items-center gap-1 rounded-full border border-slate-300/80 bg-white/95 px-2 py-1 shadow-md backdrop-blur-md dark:border-zinc-800 dark:bg-zinc-900/95 voucher-no-print",
        className,
      )}
    >
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-6 rounded-full text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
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

      <span data-testid="zoom-level" className="w-11 text-center tabular-nums text-[11px] font-semibold tracking-tight text-zinc-700 dark:text-zinc-300">
        {percent}%
      </span>

      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-6 rounded-full text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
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

      <div className="mx-1 h-3.5 w-px bg-slate-200 dark:bg-zinc-800" />

      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              type="button"
              variant={isFitMode ? "secondary" : "ghost"}
              size="xs"
              className={cn(
                "h-6 rounded-full px-2 text-[11px] font-medium",
                isFitMode
                  ? "bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900"
                  : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800",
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
              variant={!isFitMode && percent === 100 ? "secondary" : "ghost"}
              size="xs"
              className={cn(
                "h-6 rounded-full px-2 text-[11px] font-medium",
                !isFitMode && percent === 100
                  ? "bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900"
                  : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800",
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
