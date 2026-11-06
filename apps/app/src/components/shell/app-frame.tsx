"use client";

import {
  SidebarInset,
  SidebarProvider,
} from "@indisoftpro/ui/components/ui/sidebar";
import { ToastProvider } from "@indisoftpro/ui/components/ui/toast";
import { TooltipProvider } from "@indisoftpro/ui/components/ui/tooltip";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AiPanel } from "./ai-panel";
import { AiPanelContext } from "./ai-panel-context";
import { AppSidebar } from "./app-sidebar";
import { FloatingAiPill } from "./floating-ai-pill";
import { FrameHeader } from "./frame-header";

export function AppFrame({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(() => {
    if (typeof window === "undefined") return false;
    try {
      return localStorage.getItem("indisoftpro_ai_panel_open") === "true";
    } catch {
      return false;
    }
  });
  const [preset, setPreset] = useState<string | null>(null);
  const handleSetOpen = useCallback(
    (next: boolean | ((prev: boolean) => boolean)) => {
      setOpen((prev) => {
        const val = typeof next === "function" ? next(prev) : next;
        try {
          localStorage.setItem("indisoftpro_ai_panel_open", String(val));
        } catch {
          // ignore
        }
        return val;
      });
    },
    [],
  );

  const ask = useCallback(
    (question: string) => {
      setPreset(question);
      handleSetOpen(true);
    },
    [handleSetOpen],
  );

  const clearPreset = useCallback(() => setPreset(null), []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "j") {
        e.preventDefault();
        handleSetOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleSetOpen]);

  const ai = useMemo(
    () => ({ ask, clearPreset, open, preset, setOpen: handleSetOpen }),
    [ask, clearPreset, handleSetOpen, open, preset],
  );

  return (
    <TooltipProvider>
      <ToastProvider>
        <AiPanelContext.Provider value={ai}>
          <SidebarProvider
            data-layer="L0"
            className="bg-shell-bg text-shell-text"
          >
            <AppSidebar />
            <SidebarInset className="flex-row gap-1.25 overflow-hidden bg-shell-bg pt-1.25 pr-1.25 pb-1.25 pl-0 h-svh print:h-auto print:overflow-visible print:p-0">
              <div
                data-layer="L1"
                className="z-10 flex h-full min-w-0 flex-1 flex-col overflow-hidden rounded-frame bg-frame-bg text-frame-text print:overflow-visible print:rounded-none"
              >
                <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
                  <FrameHeader />
                  <div className="min-w-0 flex-1 overflow-y-auto bg-page-bg print:overflow-visible">
                    {children}
                  </div>
                </div>
              </div>
              <AiPanel />
              <FloatingAiPill />
            </SidebarInset>
          </SidebarProvider>
        </AiPanelContext.Provider>
      </ToastProvider>
    </TooltipProvider>
  );
}
