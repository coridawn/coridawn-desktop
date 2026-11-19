"use client";

import * as React from "react";
import { IndiWorkspace } from "@/components/assistant/indi-workspace";
import { useAiPanel } from "./ai-panel-context";

/**
 * Resizable Slide-Over Co-Pilot Drawer ("Indi") powered by Vercel AI SDK + shadcn AI Elements.
 */
export function AiPanel({
  initialAiLanguage = "en",
  widthPx: controlledWidth,
  onWidthChange,
}: {
  initialAiLanguage?: "en" | "hinglish" | "hi";
  widthPx?: number;
  onWidthChange?: (width: number) => void;
}) {
  const { open, setOpen } = useAiPanel();
  const [internalWidthPx, setInternalWidthPx] = React.useState(410);
  const widthPx = controlledWidth ?? internalWidthPx;
  const setWidthPx = React.useCallback(
    (next: number) => {
      if (controlledWidth === undefined) setInternalWidthPx(next);
      onWidthChange?.(next);
    },
    [controlledWidth, onWidthChange],
  );
  const draggingRef = React.useRef(false);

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
    const onMouseMove = (e: MouseEvent) => {
      if (!draggingRef.current) return;
      const next = Math.min(640, Math.max(360, window.innerWidth - e.clientX));
      setWidthPx(next);
    };
    const onMouseUp = () => {
      draggingRef.current = false;
    };
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
    return () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };
  }, [setWidthPx]);

  if (!open) return null;

  return (
    <aside
      aria-label="Indi AI assistant"
      data-ai-panel=""
      data-testid="ai-panel"
      data-state="open"
      style={{ ["--indi-panel-w" as string]: `${widthPx}px` }}
      className="fixed inset-y-0 right-0 z-50 flex h-full w-full flex-col overflow-hidden rounded-none bg-frame-bg text-frame-text shadow-container sm:max-w-md md:relative md:inset-auto md:z-10 md:w-[var(--indi-panel-w)] md:min-w-90 md:max-w-160 md:rounded-frame md:shadow-none"
    >
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize assistant panel"
        onMouseDown={() => {
          draggingRef.current = true;
        }}
        className="hidden md:block absolute inset-y-0 left-0 z-20 w-1 cursor-col-resize bg-transparent transition-colors hover:bg-primary/40"
      />
      <IndiWorkspace
        variant="panel"
        initialAiLanguage={initialAiLanguage}
        onClosePanel={() => setOpen(false)}
      />
    </aside>
  );
}
