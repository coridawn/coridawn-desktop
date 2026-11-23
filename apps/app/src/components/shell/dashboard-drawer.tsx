"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import Link from "next/link";
import { useCompanyHref } from "@/lib/company-urls";
import {
  Drawer,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerPanel,
  DrawerPopup,
  DrawerTitle,
} from "@indisoftpro/ui/components/ui/drawer";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { useSidebar } from "@indisoftpro/ui/components/ui/sidebar";

type DashboardDrawerContextValue = {
  open: boolean;
  setOpen: (open: boolean) => void;
};

const DashboardDrawerContext =
  createContext<DashboardDrawerContextValue | null>(null);

export function DashboardDrawerProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);

  return (
    <DashboardDrawerContext.Provider value={{ open, setOpen }}>
      {children}
    </DashboardDrawerContext.Provider>
  );
}

export function useDashboardDrawerState(): DashboardDrawerContextValue {
  const context = useContext(DashboardDrawerContext);
  if (!context) {
    throw new Error(
      "useDashboardDrawerState must be used within DashboardDrawerProvider.",
    );
  }
  return context;
}

export function DashboardDrawer({
  open,
  onOpenChange,
  title,
  description,
  fullPageHref,
  fullPageLabel = "Open full page",
  footer,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  fullPageHref?: string;
  fullPageLabel?: string;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const { setOpen: setDashboardSurfaceOpen } = useDashboardDrawerState();
  const hrefFor = useCompanyHref();
  const { isMobile, state, widths } = useSidebar();
  const sidebarOffset = isMobile ? 0 : state === "collapsed" ? 60 : widths.left;

  useEffect(() => {
    setDashboardSurfaceOpen(open);
  }, [open, setDashboardSurfaceOpen]);

  useEffect(
    () => () => {
      setDashboardSurfaceOpen(false);
    },
    [setDashboardSurfaceOpen],
  );

  return (
    <Drawer
      open={open}
      position="bottom"
      onOpenChange={(nextOpen) => {
        setDashboardSurfaceOpen(nextOpen);
        onOpenChange(nextOpen);
      }}
    >
      <DrawerPopup
        showBar
        showCloseButton
        viewportClassName="md:left-(--dashboard-drawer-offset)"
        viewportStyle={
          {
            "--dashboard-drawer-offset": `${sidebarOffset}px`,
          } as React.CSSProperties
        }
        style={
          {
            "--drawer-height": "calc(100svh - var(--spacing(2)))",
          } as React.CSSProperties
        }
      >
        <DrawerHeader>
          <DrawerTitle>{title}</DrawerTitle>
          {description && <DrawerDescription>{description}</DrawerDescription>}
        </DrawerHeader>
        <DrawerPanel
          className="min-h-0 flex-1 overflow-y-auto"
          scrollable={false}
        >
          {children}
        </DrawerPanel>
        {(footer || fullPageHref) && (
          <DrawerFooter className="sm:flex-row sm:items-center sm:justify-between">
            {fullPageHref && (
              <Button
                render={<Link href={hrefFor(fullPageHref)} />}
                size="sm"
                variant="tertiary"
              >
                {fullPageLabel}
              </Button>
            )}
            {footer && (
              <div className="flex w-full items-center justify-end gap-2 sm:w-auto">
                {footer}
              </div>
            )}
          </DrawerFooter>
        )}
      </DrawerPopup>
    </Drawer>
  );
}
