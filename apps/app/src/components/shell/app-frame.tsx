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
          <SidebarProvider>
            <AppSidebar />
            <SidebarInset className="flex-row gap-0 overflow-hidden bg-nav p-[6px] md:h-svh print:h-auto print:overflow-visible print:p-0">
              <div
                data-layer="L1"
                className="flex min-w-0 flex-1 overflow-hidden rounded-[var(--radius-frame)] border border-border bg-surface print:overflow-visible print:rounded-none print:border-0"
              >
                <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
                  <FrameHeader />
                  <div className="min-w-0 flex-1 overflow-y-auto print:overflow-visible">
                    {children}
                  </div>
                </div>
                <AiPanel />
              </div>
            </SidebarInset>
          </SidebarProvider>
        </AiPanelContext.Provider>
      </ToastProvider>
    </TooltipProvider>
  );
}
