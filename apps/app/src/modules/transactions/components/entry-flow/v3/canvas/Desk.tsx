"use client";

import * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";
import { useFitScale } from "./useFitScale";
import { useSmartFocusZoom } from "./useSmartFocusZoom";
import { ZoomPill } from "./ZoomPill";
import { PagePager } from "./PagePager";

interface DeskProps {
  children: React.ReactNode;
  currentPage?: number;
  totalPages?: number;
  onPageChange?: (page: number) => void;
  assistantTrigger?: React.ReactNode;
  className?: string;
  onResetZoomRef?: React.MutableRefObject<(() => void) | null>;
}

export function Desk({
  children,
  currentPage = 1,
  totalPages = 1,
  onPageChange,
  assistantTrigger,
  className,
  onResetZoomRef,
}: DeskProps) {
  const deskRef = React.useRef<HTMLDivElement | null>(null);
  const fitScale = useFitScale(deskRef, 32);

  const [manualScale, setManualScale] = React.useState<number | null>(null);
  const [isFitMode, setIsFitMode] = React.useState(true);

  const scale = isFitMode ? fitScale : (manualScale ?? fitScale);

  const handleSetScale = React.useCallback(
    (nextScale: number, isFit: boolean) => {
      setIsFitMode(isFit);
      setManualScale(nextScale);
    },
    [],
  );

  // Expose a reset zoom callback to parent if needed
  React.useEffect(() => {
    if (onResetZoomRef) {
      onResetZoomRef.current = () => handleSetScale(fitScale, true);
    }
  }, [onResetZoomRef, fitScale, handleSetScale]);

  // Smart focus zoom: disabled to ensure paper opens in Fit mode without cutting off footer
  const { resetSmartZoom } = useSmartFocusZoom({
    enabled: false,
    currentScale: scale,
    fitScale,
    onScaleChange: (s) => handleSetScale(s, false),
    deskRef,
  });

  // Keyboard zoom controls (Ctrl +, Ctrl -, Ctrl 0, Ctrl 1)
  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;

      if (e.key === "=" || e.key === "+") {
        e.preventDefault();
        setIsFitMode(false);
        setManualScale((prev) => Math.min(2.5, Number(((prev ?? fitScale) + 0.1).toFixed(2))));
      } else if (e.key === "-" || e.key === "_") {
        e.preventDefault();
        setIsFitMode(false);
        setManualScale((prev) => Math.max(0.35, Number(((prev ?? fitScale) - 0.1).toFixed(2))));
      } else if (e.key === "0") {
        e.preventDefault();
        setIsFitMode(true);
        setManualScale(fitScale);
      } else if (e.key === "1") {
        e.preventDefault();
        setIsFitMode(false);
        setManualScale(1.0);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [fitScale]);

  // Space-drag panning when zoomed in
  const isDraggingRef = React.useRef(false);
  const dragStartRef = React.useRef({ x: 0, y: 0, scrollLeft: 0, scrollTop: 0 });

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button === 1 || (e.button === 0 && e.altKey)) {
      // Middle click or Alt+click pan
      const el = deskRef.current;
      if (!el) return;
      isDraggingRef.current = true;
      dragStartRef.current = {
        x: e.clientX,
        y: e.clientY,
        scrollLeft: el.scrollLeft,
        scrollTop: el.scrollTop,
      };
      e.preventDefault();
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current || !deskRef.current) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    deskRef.current.scrollLeft = dragStartRef.current.scrollLeft - dx;
    deskRef.current.scrollTop = dragStartRef.current.scrollTop - dy;
  };

  const handleMouseUp = () => {
    isDraggingRef.current = false;
  };

  const isOverflowing = scale > fitScale * 1.02;

  return (
    <div className="relative flex flex-col flex-1 h-full w-full overflow-hidden bg-desk text-desk-foreground">
      {/* Canvas Viewport */}
      <div
        ref={deskRef}
        role="region"
        aria-label="Document canvas desk"
        data-desk-root="true"
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onClick={(e) => {
          // Clicking on desk background restores fit mode if in smart zoom
          if (e.target === deskRef.current) {
            resetSmartZoom();
          }
        }}
        className={cn(
          "relative flex-1 select-none transition-colors",
          isOverflowing ? "overflow-auto cursor-grab active:cursor-grabbing" : "overflow-hidden",
          className,
        )}
        style={{
          backgroundColor: "var(--desk)",
          backgroundImage: "radial-gradient(var(--paper-border) 1px, transparent 1px)",
          backgroundSize: "24px 24px",
        }}
      >
        {/* Paper viewport centering container */}
        <div
          className={cn(
            "flex min-h-full min-w-full items-center justify-center p-6 md:p-8 transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]",
            isOverflowing ? "m-auto" : "h-full",
          )}
        >
          <div
            style={
              {
                "--paper-scale": scale,
                zoom: scale,
              } as React.CSSProperties
            }
            className="relative transition-all duration-150 ease-out"
          >
            {children}
          </div>
        </div>
      </div>

      {/* Docked 44px Status Bar Below Desk (D7) */}
      <footer
        aria-label="Document canvas status bar"
        className="h-11 shrink-0 border-t border-slate-200 dark:border-zinc-800 bg-white/95 dark:bg-zinc-900/95 px-4 flex items-center justify-between text-xs select-none z-20 voucher-no-print"
      >
        {/* Left: Zoom Controls */}
        <div className="flex items-center gap-2">
          <ZoomPill
            scale={scale}
            fitScale={fitScale}
            isFitMode={isFitMode}
            onSetScale={handleSetScale}
          />
        </div>

        {/* Center: Page Pager */}
        <div className="flex items-center justify-center">
          {totalPages > 1 && onPageChange ? (
            <PagePager
              currentPage={currentPage}
              totalPages={totalPages}
              onPageChange={onPageChange}
            />
          ) : (
            <span className="text-[11px] font-medium text-zinc-400 dark:text-zinc-500 tabular-nums lining-nums">
              Page 1 of {totalPages} (A4 · 210 × 297 mm)
            </span>
          )}
        </div>

        {/* Right: Assistant Trigger */}
        <div className="flex items-center gap-2">
          {assistantTrigger}
        </div>
      </footer>
    </div>
  );
}
