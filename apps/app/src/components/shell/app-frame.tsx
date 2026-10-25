"use client";

import { SidebarInset, SidebarProvider } from "@indisoftpro/ui/components/ui/sidebar";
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
            <SidebarInset className="flex-row bg-background">
              <div className="min-w-0 flex-1">{children}</div>
              <AiPanel />
            </SidebarInset>
          </SidebarProvider>
        </AiPanelContext.Provider>
      </ToastProvider>
    </TooltipProvider>
  );
}
