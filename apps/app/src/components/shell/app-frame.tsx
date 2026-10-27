"use client";

import {
  SidebarInset,
  SidebarProvider,
} from "@indisoftpro/ui/components/ui/sidebar";
import { ToastProvider } from "@indisoftpro/ui/components/ui/toast";
import { TooltipProvider } from "@indisoftpro/ui/components/ui/tooltip";
import { useMemo, useState } from "react";
import { AiPanel } from "./ai-panel";
import { AiPanelContext } from "./ai-panel-context";
import { AppSidebar } from "./app-sidebar";

export function AppFrame({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const ai = useMemo(() => ({ open, setOpen }), [open]);
  return (
    <TooltipProvider>
      <ToastProvider>
        <AiPanelContext.Provider value={ai}>
          <SidebarProvider>
            <AppSidebar />
            <SidebarInset className="flex-row gap-0 overflow-hidden bg-background p-2 md:h-svh">
              <div className="flex min-w-0 flex-1 overflow-hidden rounded-xl border border-border bg-surface shadow-xs/5">
                <div className="min-w-0 flex-1 overflow-y-auto">{children}</div>
                <AiPanel />
              </div>
            </SidebarInset>
          </SidebarProvider>
        </AiPanelContext.Provider>
      </ToastProvider>
    </TooltipProvider>
  );
}
