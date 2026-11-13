"use client";

import * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";
import { V3_TOKENS } from "../tokens";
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

  const [scale, setScale] = React.useState(fitScale);
  const [isFitMode, setIsFitMode] = React.useState(true);

  // Keep scale synced to fitScale when in fit mode
  React.useEffect(() => {
    if (isFitMode) {
      setScale(fitScale);
    }
  }, [fitScale, isFitMode]);

  const handleSetScale = React.useCallback(
    (nextScale: number, isFit: boolean) => {
      setIsFitMode(isFit);
      setScale(nextScale);
    },
    [],
  );

  // Expose a reset zoom callback to parent if needed
  React.useEffect(() => {
    if (onResetZoomRef) {
      onResetZoomRef.current = () => handleSetScale(fitScale, true);
    }
  }, [onResetZoomRef, fitScale, handleSetScale]);

  // Smart focus zoom: if scale < 0.9 and field is focused, ease to 1.05
  const { resetSmartZoom } = useSmartFocusZoom({
    enabled: true,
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
        setScale((prev) => {
          setIsFitMode(false);
          return Math.min(2.5, Number((prev + 0.1).toFixed(2)));
        });
      } else if (e.key === "-" || e.key === "_") {
        e.preventDefault();
        setScale((prev) => {
          setIsFitMode(false);
          return Math.max(0.35, Number((prev - 0.1).toFixed(2)));
        });
      } else if (e.key === "0") {
        e.preventDefault();
        setIsFitMode(true);
        setScale(fitScale);
      } else if (e.key === "1") {
        e.preventDefault();
        setIsFitMode(false);
        setScale(1.0);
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
        backgroundColor: V3_TOKENS.desk.bgLight,
        backgroundImage: V3_TOKENS.desk.dotGridLight,
      }}
    >
      {/* Paper viewport centering container */}
      <div
        className={cn(
          "flex min-h-full min-w-full items-center justify-center p-4 sm:p-6 transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]",
          isOverflowing ? "m-auto" : "h-full",
        )}
      >
        <div
          style={
            {
              "--paper-scale": scale,
              transformOrigin: "center center",
            } as React.CSSProperties
          }
          className="relative transition-all duration-150 ease-out"
        >
          {children}
        </div>
      </div>

      {/* Floating Bottom Left Controls: Zoom & Page Pager */}
      <div className="absolute bottom-4 left-4 z-30 flex items-center gap-2">
        <ZoomPill
          scale={scale}
          fitScale={fitScale}
          isFitMode={isFitMode}
          onSetScale={handleSetScale}
        />
        {totalPages > 1 && onPageChange && (
          <PagePager
            currentPage={currentPage}
            totalPages={totalPages}
            onPageChange={onPageChange}
          />
        )}
      </div>

      {/* Floating Bottom Center: Assistant Trigger */}
      {assistantTrigger && (
        <div className="absolute bottom-4 left-1/2 z-30 -translate-x-1/2">
          {assistantTrigger}
        </div>
      )}
    </div>
  );
}
