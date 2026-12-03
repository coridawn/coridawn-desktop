"use client";

import * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  MinusIcon,
  PlusIcon,
  ViewIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { useFitScale } from "./useFitScale";
import { V3_TOKENS } from "../tokens";
import {
  isThermalTemplate,
  normalizeTemplateId,
} from "../templates/registry";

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
  assistantTrigger,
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
        "relative flex h-full w-full flex-col overflow-hidden bg-desk print:overflow-visible print:bg-paper",
        className,
      )}
    >
      {/* Dot-grid background + Scrollable Paper Viewport */}
      <div
        ref={deskRef}
        className="relative flex-1 overflow-y-auto overflow-x-hidden flex justify-center py-6 px-4 sm:px-8 print:overflow-visible print:p-0 print:block"
        style={{ backgroundImage: V3_TOKENS.desk.dotGrid }}
      >
        <div
          data-testid="voucher-desk-paper-stage"
          className="min-w-0 flex flex-col items-center pb-10 print:transform-none print:overflow-visible print:p-0 print:m-0"
          style={scale < 0.995 || !isFitMode ? { zoom: scale } : undefined}
        >
          {children}
        </div>
      </div>

      {/* Dedicated non-overlapping bottom dock above footer so CGST/SGST totals on paper are never obscured (D-10) */}
      {assistantTrigger && (
        <div
          data-testid="floating-ai-assistant-dock"
          className="relative z-20 flex shrink-0 justify-center border-t border-border/50 bg-card/90 px-4 py-2 backdrop-blur-sm print:hidden"
        >
          <div className="flex w-full max-w-2xl justify-center">
            {assistantTrigger}
          </div>
        </div>
      )}

      {/* Slim Bottom Canvas Status & Zoom Bar */}
      <footer className="relative z-20 flex h-9 shrink-0 items-center justify-between border-t border-border/80 bg-card/95 px-4 text-caption text-muted-foreground backdrop-blur-sm print:hidden">
        <div className="flex items-center gap-3 min-w-0">
          <span className="font-medium text-foreground/80 truncate">
            {paperLabel}
          </span>

          {totalPages > 1 && onPageChange && (
            <div className="flex items-center gap-1 border-l border-border pl-3">
              <Button
                type="button"
                variant="tertiary"
                size="icon"
                onClick={() => onPageChange(Math.max(1, currentPage - 1))}
                disabled={currentPage <= 1}
                aria-label="Previous page"
              >
                <ChevronLeftIcon className="size-3.5" />
              </Button>
              <span className="tabular-nums text-caption font-medium">
                Page {currentPage} of {totalPages}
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
              >
                <ChevronRightIcon className="size-3.5" />
              </Button>
            </div>
          )}
        </div>

        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="tertiary"
            size="icon"
            onClick={handleZoomOut}
            disabled={scale <= ZOOM_MIN}
            aria-label="Zoom out"
          >
            <MinusIcon className="size-3.5" />
          </Button>
          <span
            data-testid="desk-zoom-readout"
            className="min-w-12 text-center font-medium text-foreground tabular-nums text-caption"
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
          >
            <PlusIcon className="size-3.5" />
          </Button>
          <Button
            type="button"
            variant={isFitMode ? "secondary" : "tertiary"}
            size="sm"
            onClick={handleFit}
            className="ml-1 gap-1 px-2 text-caption"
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
