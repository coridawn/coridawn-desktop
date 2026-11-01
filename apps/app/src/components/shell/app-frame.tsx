"use client";

import {
  SidebarInset,
  SidebarProvider,
} from "@indisoftpro/ui/components/ui/sidebar";
import { ToastProvider } from "@indisoftpro/ui/components/ui/toast";
import { TooltipProvider } from "@indisoftpro/ui/components/ui/tooltip";
import { useCallback, useMemo, useState } from "react";
import { AiPanel } from "./ai-panel";
import { AiPanelContext } from "./ai-panel-context";
import { AppSidebar } from "./app-sidebar";

export function AppFrame({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [preset, setPreset] = useState<string | null>(null);
  const ask = useCallback((question: string) => {
    setPreset(question);
    setOpen(true);
  }, []);
  const clearPreset = useCallback(() => setPreset(null), []);
  const ai = useMemo(
    () => ({ ask, clearPreset, open, preset, setOpen }),
    [ask, clearPreset, open, preset],
  );
  return (
    <TooltipProvider>
      <ToastProvider>
        <AiPanelContext.Provider value={ai}>
          <SidebarProvider>
            <AppSidebar />
            <SidebarInset className="flex-row gap-0 overflow-hidden bg-background p-1 md:h-svh print:h-auto print:overflow-visible print:p-0">
              <div className="flex min-w-0 flex-1 overflow-hidden rounded-lg border border-border bg-white shadow-xs print:overflow-visible print:rounded-none print:border-0 print:shadow-none">
                <div className="min-w-0 flex-1 overflow-y-auto print:overflow-visible">
                  {children}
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
