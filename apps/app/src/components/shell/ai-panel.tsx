"use client";

import * as React from "react";
import { ScoutWorkspace } from "@/components/assistant/indi-workspace";
import { useCompanyPathname } from "@/lib/company-urls";
import { useAiPanel } from "./ai-panel-context";

/**
 * Resizable Split-Frame Scout Drawer powered by Vercel AI SDK.
 */
export function AiPanel({
  widthPx: controlledWidth,
  onWidthChange,
  heightPx: controlledHeight,
  onHeightChange,
}: {
  widthPx?: number;
  onWidthChange?: (width: number) => void;
  heightPx?: number | null;
  onHeightChange?: (height: number | null) => void;
}) {
  const { open, setOpen } = useAiPanel();
  const companyPathname = useCompanyPathname();
  const isAssistantPage = companyPathname.startsWith("/assistant");
  const [internalWidthPx, setInternalWidthPx] = React.useState(396);
  const [internalHeightPx, setInternalHeightPx] = React.useState<number | null>(
    null,
  );
  const widthPx = controlledWidth ?? internalWidthPx;
  const heightPx =
    controlledHeight !== undefined ? controlledHeight : internalHeightPx;
  const setWidthPx = React.useCallback(
    (next: number) => {
      if (controlledWidth === undefined) setInternalWidthPx(next);
      onWidthChange?.(next);
    },
    [controlledWidth, onWidthChange],
  );
  const setHeightPx = React.useCallback(
    (next: number | null) => {
      if (controlledHeight === undefined) setInternalHeightPx(next);
      onHeightChange?.(next);
    },
    [controlledHeight, onHeightChange],
  );

  const asideRef = React.useRef<HTMLElement | null>(null);
  const dragModeRef = React.useRef<"x" | "y" | "xy" | null>(null);
  const [dragMode, setDragMode] = React.useState<"x" | "y" | "xy" | null>(null);

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        (e.ctrlKey || e.metaKey) &&
        (e.key === "/" || e.key.toLowerCase() === "j")
      ) {
        e.preventDefault();
        setOpen(!open);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, setOpen]);

  React.useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const mode = dragModeRef.current;
      if (!mode) return;
      if (mode === "x" || mode === "xy") {
        const nextW = Math.min(
          640,
          Math.max(360, window.innerWidth - e.clientX),
        );
        setWidthPx(nextW);
      }
      if (mode === "y" || mode === "xy") {
        const el = asideRef.current;
        const parent = el?.parentElement;
        if (!el) return;
        const top = el.getBoundingClientRect().top;
        const parentRect = parent?.getBoundingClientRect();
        const maxH = parentRect
          ? Math.max(280, Math.floor(parentRect.bottom - top))
          : Math.max(280, window.innerHeight - top - 8);
        const rawH = Math.round(e.clientY - top);
        if (rawH >= maxH - 8) {
          setHeightPx(null);
        } else {
          setHeightPx(Math.min(maxH, Math.max(280, rawH)));
        }
      }
    };
    const onPointerUp = () => {
      if (!dragModeRef.current) return;
      dragModeRef.current = null;
      setDragMode(null);
    };
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
    };
  }, [setHeightPx, setWidthPx]);

  const startDrag = React.useCallback(
    (mode: "x" | "y" | "xy") => (e: React.PointerEvent) => {
      e.preventDefault();
      dragModeRef.current = mode;
      setDragMode(mode);
    },
    [],
  );

  if (!open || isAssistantPage) return null;

  const panelStyle: React.CSSProperties & Record<string, string> = {
    "--scout-panel-w": `${widthPx}px`,
    ...(heightPx !== null ? { "--scout-panel-h": `${heightPx}px` } : {}),
  };

  return (
    <aside
      ref={asideRef}
      aria-label="Scout AI assistant"
      data-ai-panel=""
      data-print-hide
      data-testid="ai-panel"
      data-state="open"
      style={panelStyle}
      className={`fixed inset-y-0 right-0 z-50 flex h-full w-full flex-col bg-card text-frame-text shadow-100 transition-[width] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none md:relative md:inset-auto md:z-10 md:w-(--scout-panel-w) md:min-w-48 md:max-w-160 md:rounded-shell-card print:hidden ${
        heightPx !== null
          ? "md:h-(--scout-panel-h) md:min-h-70 md:max-h-full md:self-start"
          : "md:h-full"
      } ${dragMode ? "select-none" : ""}`}
    >
      {/* Left-edge horizontal (X) resize handle */}
      <div
        role="separator"
        tabIndex={0}
        aria-orientation="vertical"
        aria-label="Resize assistant panel width"
        aria-valuenow={widthPx}
        aria-valuemin={360}
        aria-valuemax={640}
        onPointerDown={startDrag("x")}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") {
            e.preventDefault();
            setWidthPx(Math.min(640, widthPx + 16));
          } else if (e.key === "ArrowRight") {
            e.preventDefault();
            setWidthPx(Math.max(360, widthPx - 16));
          }
        }}
        className={`hidden md:flex absolute inset-y-2 left-0 z-20 w-2 touch-none cursor-col-resize items-center justify-start group ${
          dragMode === "x" || dragMode === "xy" ? "bg-primary/20" : ""
        }`}
      >
        <span
          className={`h-full w-0.5 rounded-full transition-colors group-hover:bg-primary/50 ${
            dragMode === "x" || dragMode === "xy"
              ? "bg-primary/60"
              : "bg-transparent"
          }`}
        />
      </div>

      {/* Bottom-edge vertical (Y) resize handle (double-click to reset full height) */}
      <div
        role="separator"
        tabIndex={0}
        aria-orientation="horizontal"
        aria-label="Resize assistant panel height"
        aria-valuenow={heightPx ?? undefined}
        aria-valuemin={280}
        onPointerDown={startDrag("y")}
        onDoubleClick={() => setHeightPx(null)}
        onKeyDown={(e) => {
          const current =
            heightPx ??
            Math.round(asideRef.current?.getBoundingClientRect().height ?? 600);
          if (e.key === "ArrowUp") {
            e.preventDefault();
            setHeightPx(Math.max(280, current - 24));
          } else if (e.key === "ArrowDown") {
            e.preventDefault();
            setHeightPx(current + 24);
          } else if (e.key === "Home") {
            e.preventDefault();
            setHeightPx(null);
          }
        }}
        className={`hidden md:flex absolute inset-x-3 bottom-0 z-20 h-2 touch-none cursor-row-resize items-end justify-center group ${
          dragMode === "y" || dragMode === "xy" ? "bg-primary/15" : ""
        }`}
      >
        <span
          className={`mb-0.5 h-0.5 w-10 rounded-full transition-colors group-hover:bg-primary/50 ${
            dragMode === "y" || dragMode === "xy"
              ? "bg-primary/60"
              : "bg-border/60"
          }`}
        />
      </div>

      {/* Bottom-left corner (X+Y) resize handle */}
      <div
        aria-hidden="true"
        onPointerDown={startDrag("xy")}
        onDoubleClick={() => setHeightPx(null)}
        className="hidden md:block absolute bottom-0 left-0 z-30 h-3 w-3 touch-none cursor-nesw-resize"
      />

      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden md:rounded-shell-card">
        <ScoutWorkspace
          variant="panel"
          isExpanded={widthPx >= 520}
          onToggleExpand={() => setWidthPx(widthPx >= 520 ? 396 : 560)}
          onClosePanel={() => setOpen(false)}
        />
      </div>
    </aside>
  );
}
