"use client";

import * as React from "react";
import { cn } from "@coridawn/ui/lib/utils";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  MinusIcon,
  PlusIcon,
  ViewIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
} from "@coridawn/ui/components/ui/icons";
import { useFitScale } from "./useFitScale";
import { V3_TOKENS } from "../tokens";
import { isThermalTemplate, normalizeTemplateId } from "../templates/registry";

export interface DeskProps {
  children: React.ReactNode;
  currentPage?: number;
  totalPages?: number;
  onPageChange?: (page: number) => void;
  assistantTrigger?: React.ReactNode;
  templateId?: string;
  paperWidthPx?: number;
  className?: string;
  onResetZoomRef?: React.MutableRefObject<(() => void) | null>;
}

const ZOOM_MIN = 0.5;
const ZOOM_MAX = 1.5;
const ZOOM_STEP = 0.1;

export function Desk({
  children,
  currentPage = 1,
  totalPages = 1,
  onPageChange,
  assistantTrigger: _assistantTrigger,
  templateId = "modern-gst-a4",
  paperWidthPx,
  className,
  onResetZoomRef,
}: DeskProps) {
  const deskRef = React.useRef<HTMLDivElement | null>(null);
  const canonicalTemplate = normalizeTemplateId(templateId);
  const isThermal = isThermalTemplate(canonicalTemplate);
  const isThermal58 = canonicalTemplate === "thermal-pos-58mm";
  const targetWidthPx =
    paperWidthPx ??
    (isThermal58
      ? V3_TOKENS.paper.thermal58WidthPx
      : isThermal
        ? V3_TOKENS.paper.thermalWidthPx
        : V3_TOKENS.paper.a4WidthPx);

  const fitScale = useFitScale(deskRef, 32, targetWidthPx);
  const [manualScale, setManualScale] = React.useState<number | null>(null);
  const [isFitMode, setIsFitMode] = React.useState(true);

  const scale = isFitMode ? fitScale : (manualScale ?? fitScale);

  const handleSetScale = React.useCallback(
    (nextScale: number, fit: boolean) => {
      setIsFitMode(fit);
      setManualScale(nextScale);
    },
    [],
  );

  React.useEffect(() => {
    if (!onResetZoomRef) return;
    onResetZoomRef.current = () => handleSetScale(fitScale, true);
  }, [onResetZoomRef, handleSetScale, fitScale]);

  const handleZoomOut = () => {
    const next = Math.max(
      ZOOM_MIN,
      Math.round((scale - ZOOM_STEP) * 100) / 100,
    );
    handleSetScale(next, false);
  };

  const handleZoomIn = () => {
    const next = Math.min(
      ZOOM_MAX,
      Math.round((scale + ZOOM_STEP) * 100) / 100,
    );
    handleSetScale(next, false);
  };

  const handleFit = () => {
    handleSetScale(fitScale, true);
  };

  const paperLabel = isThermal58
    ? "58mm Thermal Roll · 276px"
    : isThermal
      ? "80mm Thermal Roll · 380px"
      : "A4 · 210 × 297 mm";

  return (
    <div
      data-testid="voucher-desk"
      className={cn(
        "relative flex h-full w-full flex-col overflow-hidden bg-surface-secondary print:overflow-visible print:bg-paper",
        className,
      )}
    >
      {/* Dot-grid background + Scrollable Paper Viewport (100% scale by default, crisp breathable desk) */}
      <div
        ref={deskRef}
        className="relative flex min-h-0 flex-1 items-start justify-center overflow-y-auto overflow-x-auto py-6 px-4 sm:px-8 print:block print:overflow-visible print:p-0"
        style={{ backgroundImage: V3_TOKENS.desk.dotGrid }}
      >
        <div
          data-testid="voucher-desk-paper-stage"
          className="min-w-0 flex flex-col items-center pb-24 print:transform-none print:overflow-visible print:p-0 print:m-0"
          style={scale < 0.995 || !isFitMode ? { zoom: scale } : undefined}
        >
          {children}
        </div>
      </div>

      {/* Unobtrusive Floating Bottom-Right Zoom & Page Pill */}
      <footer className="pointer-events-auto absolute bottom-3 right-3 z-20 flex h-8 items-center gap-1.5 rounded-full bg-card/95 px-2.5 text-caption text-muted-foreground shadow-popover backdrop-blur-sm print:hidden">
        <span className="hidden font-medium text-foreground/75 sm:inline">
          {paperLabel}
        </span>

        {totalPages > 1 && onPageChange && (
          <div className="flex items-center gap-0.5 border-l border-border pl-1.5">
            <Button
              type="button"
              variant="tertiary"
              size="icon"
              onClick={() => onPageChange(Math.max(1, currentPage - 1))}
              disabled={currentPage <= 1}
              aria-label="Previous page"
              className="size-6"
            >
              <ChevronLeftIcon className="size-3.5" />
            </Button>
            <span className="tabular-nums text-caption font-medium">
              {currentPage}/{totalPages}
            </span>
            <Button
              type="button"
              variant="tertiary"
              size="icon"
              onClick={() =>
                onPageChange(Math.min(totalPages, currentPage + 1))
              }
              disabled={currentPage >= totalPages}
              aria-label="Next page"
              className="size-6"
            >
              <ChevronRightIcon className="size-3.5" />
            </Button>
          </div>
        )}

        <div className="flex items-center gap-0.5 border-l border-border pl-1.5">
          <Button
            type="button"
            variant="tertiary"
            size="icon"
            onClick={handleZoomOut}
            disabled={scale <= ZOOM_MIN}
            aria-label="Zoom out"
            className="size-6"
          >
            <MinusIcon className="size-3" />
          </Button>
          <span
            data-testid="desk-zoom-readout"
            className="min-w-10 text-center font-medium text-foreground tabular-nums text-caption"
          >
            {Math.round(scale * 100)}%
          </span>
          <Button
            type="button"
            variant="tertiary"
            size="icon"
            onClick={handleZoomIn}
            disabled={scale >= ZOOM_MAX}
            aria-label="Zoom in"
            className="size-6"
          >
            <PlusIcon className="size-3" />
          </Button>
          <Button
            type="button"
            variant={isFitMode ? "secondary" : "tertiary"}
            size="sm"
            onClick={handleFit}
            className="ml-0.5 h-6 gap-1 px-2 text-caption"
            aria-label="Fit paper width"
          >
            <ViewIcon className="size-3" />
            <span>Fit</span>
          </Button>
        </div>
      </footer>
    </div>
  );
}
