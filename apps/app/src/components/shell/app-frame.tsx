"use client";

import { SidebarProvider } from "@indisoftpro/ui/components/ui/sidebar";
import { Sheet, SheetPopup } from "@indisoftpro/ui/components/ui/sheet";
import { ToastProvider } from "@indisoftpro/ui/components/ui/toast";
import { TooltipProvider } from "@indisoftpro/ui/components/ui/tooltip";
import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { usePathname, useSearchParams } from "next/navigation";
import type { PageContextSnapshot } from "@indisoftpro/ai";
import type { InitialNavFavoritesBundle } from "@/lib/nav-favorites";
import type { Tenant } from "@/lib/tenant-context";
import type { ShellPrefs } from "@/lib/shell-preferences";
import { AiPanel } from "./ai-panel";
import { CommandPalette } from "./command-palette";
import { FavoritesProvider, useFavorites } from "./favorites-context";
import { KeyboardShortcutsModal } from "./modals/keyboard-shortcuts-modal";
import { StarredManagerModal } from "./modals/starred-manager-modal";
import { PrimarySidebar } from "./primary-sidebar";
import { SectionSidebar } from "./section-sidebar";
import { SettingsSidebar } from "./settings-sidebar";
import { ShellProvider, useShell } from "./shell-context";
import {
  AssistantContextProvider,
  buildRouteFallbackContext,
  type AiPanelContextValue,
} from "./ai-panel-context";
import {
  DashboardDrawerProvider,
  useDashboardDrawerState,
} from "./dashboard-drawer";
import { FrameHeader } from "./frame-header";

export function AppFrame({
  children,
  initialTenant,
  initialShellPrefs,
  initialNavFavorites,
}: {
  children: React.ReactNode;
  initialTenant?: Tenant | null;
  initialShellPrefs?: ShellPrefs;
  initialNavFavorites?: InitialNavFavoritesBundle;
}) {
  return (
    <ShellProvider
      initialPrefs={initialShellPrefs}
      initialGotoShortcutsEnabled={
        initialNavFavorites?.preferences.gotoShortcutsEnabled ?? true
      }
    >
      <DashboardDrawerProvider>
        <AppFrameContent
          initialTenant={initialTenant}
          initialNavFavorites={initialNavFavorites}
        >
          {children}
        </AppFrameContent>
      </DashboardDrawerProvider>
    </ShellProvider>
  );
}

function FavoritesShellBridge() {
  const { preferences, setShortcutsModalOpen } = useFavorites();
  const { setGotoShortcutsEnabled } = useShell();

  useEffect(() => {
    setGotoShortcutsEnabled(preferences.gotoShortcutsEnabled);
  }, [preferences.gotoShortcutsEnabled, setGotoShortcutsEnabled]);

  useEffect(() => {
    const isEditable = (el: EventTarget | null) => {
      if (!(el instanceof HTMLElement)) return false;
      const tag = el.tagName.toLowerCase();
      if (
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        el.isContentEditable
      ) {
        return true;
      }
      if (el.closest("[contenteditable='true'], [role='textbox']")) {
        return true;
      }
      return false;
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (isEditable(e.target)) return;
      if (e.key === "?") {
        const dialogOpen = Boolean(
          document.querySelector(
            "[role='dialog'][data-open], [role='alertdialog'][data-open]",
          ),
        );
        if (dialogOpen) return;
        e.preventDefault();
        setShortcutsModalOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [setShortcutsModalOpen]);

  return null;
}

function AppFrameContent({
  children,
  initialTenant,
  initialNavFavorites,
}: {
  children: React.ReactNode;
  initialTenant?: Tenant | null;
  initialNavFavorites?: InitialNavFavoritesBundle;
}) {
  const { open: dashboardDrawerOpen } = useDashboardDrawerState();
  const {
    isSettingsMode,
    isRail,
    hideAdvanced,
    mobileDrawerOpen,
    setMobileDrawerOpen,
  } = useShell();
  const [open, setOpen] = useState(() => {
    if (typeof window === "undefined") return false;
    try {
      return localStorage.getItem("indisoftpro_ai_panel_open") === "true";
    } catch {
      return false;
    }
  });
  const [preset, setPreset] = useState<string | null>(null);
  const [contextEnabled, setContextEnabledState] = useState(() => {
    if (typeof window === "undefined") return true;
    try {
      const saved = localStorage.getItem("indisoftpro_ai_context_enabled");
      return saved === null ? true : saved === "true";
    } catch {
      return true;
    }
  });
  const [screenOverrides, setScreenOverrides] = useState<
    Record<string, Partial<PageContextSnapshot>>
  >({});

  const pathname = usePathname() || "/";
  const routeFallback = useMemo(
    () => buildRouteFallbackContext(pathname, ""),
    [pathname],
  );
  const [queryString, setQueryString] = useState("");

  const handleSetContextEnabled = useCallback((enabled: boolean) => {
    setContextEnabledState(enabled);
    try {
      localStorage.setItem("indisoftpro_ai_context_enabled", String(enabled));
    } catch {
      // ignore
    }
  }, []);

  const registerScreenContext = useCallback(
    (id: string, snapshot: Partial<PageContextSnapshot> | null) => {
      setScreenOverrides((prev) => {
        if (!snapshot) {
          if (!(id in prev)) return prev;
          const next = { ...prev };
          delete next[id];
          return next;
        }
        return { ...prev, [id]: snapshot };
      });
    },
    [],
  );

  const pageContext = useMemo<PageContextSnapshot>(() => {
    const base = buildRouteFallbackContext(pathname, queryString);
    const overrideList = Object.values(screenOverrides);
    const latestOverride = overrideList[overrideList.length - 1];
    if (!latestOverride) return base;
    return {
      ...base,
      ...latestOverride,
      pathname: latestOverride.pathname ?? routeFallback.pathname,
      query: latestOverride.query ?? (queryString || undefined),
      pageTitle: latestOverride.pageTitle ?? base.pageTitle,
      module: latestOverride.module ?? base.module,
    };
  }, [pathname, queryString, routeFallback.pathname, screenOverrides]);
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

  const [aiPanelWidth, setAiPanelWidth] = useState(410);
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window === "undefined" ? 1440 : window.innerWidth,
  );
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const userPreferredSidebarOpenRef = useRef(true);
  const autoCollapsedRef = useRef(false);
  const manualOverrideInCrampRef = useRef(false);

  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    onResize();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const isDesktop = viewportWidth >= 768;
  const isSmudged =
    isDesktop && viewportWidth - (open ? aiPanelWidth : 0) - 220 < 900;

  useEffect(() => {
    if (isSmudged) {
      if (!manualOverrideInCrampRef.current && sidebarOpen) {
        autoCollapsedRef.current = true;
        setSidebarOpen(false);
      }
    } else {
      manualOverrideInCrampRef.current = false;
      if (autoCollapsedRef.current && userPreferredSidebarOpenRef.current) {
        autoCollapsedRef.current = false;
        setSidebarOpen(true);
      }
    }
  }, [isSmudged, sidebarOpen]);

  const handleSidebarOpenChange = useCallback(
    (nextOpen: boolean) => {
      userPreferredSidebarOpenRef.current = nextOpen;
      if (isSmudged && nextOpen) {
        manualOverrideInCrampRef.current = true;
        autoCollapsedRef.current = false;
      } else if (!nextOpen) {
        autoCollapsedRef.current = false;
      }
      setSidebarOpen(nextOpen);
    },
    [isSmudged],
  );

  const ai = useMemo<AiPanelContextValue>(
    () => ({
      ask,
      clearPreset,
      open,
      preset,
      setOpen: handleSetOpen,
      contextEnabled,
      setContextEnabled: handleSetContextEnabled,
      pageContext,
      registerScreenContext,
    }),
    [
      ask,
      clearPreset,
      contextEnabled,
      handleSetContextEnabled,
      handleSetOpen,
      open,
      pageContext,
      preset,
      registerScreenContext,
    ],
  );

  return (
    <TooltipProvider>
      <ToastProvider>
        <FavoritesProvider
          initialBundle={initialNavFavorites}
          companyId={initialTenant?.companyId}
          userId={initialTenant?.userId}
          hideAdvanced={hideAdvanced}
        >
          <FavoritesShellBridge />
          <AssistantContextProvider value={ai}>
            <Suspense fallback={null}>
              <SearchParamsSync onQueryChange={setQueryString} />
            </Suspense>
            <SidebarProvider
              data-layer="L0"
              className="flex h-dvh w-full overflow-hidden bg-shell-bg text-shell-text"
              open={!isRail}
              onOpenChange={handleSidebarOpenChange}
            >
              {/* Desktop primary sidebar + optional secondary (Settings or Section) sidebar */}
              <div className="hidden h-dvh shrink-0 lg:flex print:hidden">
                <Suspense fallback={null}>
                  <PrimarySidebar initialTenant={initialTenant} />
                </Suspense>
                {isSettingsMode ? (
                  <SettingsSidebar initialTenant={initialTenant} />
                ) : (
                  <SectionSidebar />
                )}
              </div>

              {/* Mobile off-canvas drawer (<1024px / lg) */}
              <Sheet open={mobileDrawerOpen} onOpenChange={setMobileDrawerOpen}>
                <SheetPopup
                  side="left"
                  showCloseButton={false}
                  className="w-nav max-w-[85vw] border-r border-shell-border bg-shell-bg p-0 text-shell-text lg:hidden"
                >
                  <Suspense fallback={null}>
                    {isSettingsMode ? (
                      <SettingsSidebar initialTenant={initialTenant} />
                    ) : (
                      <PrimarySidebar
                        initialTenant={initialTenant}
                        forceExpanded
                      />
                    )}
                  </Suspense>
                </SheetPopup>
              </Sheet>

              {/* White rounded content card + AI side panel */}
              <div className="flex h-dvh min-w-0 flex-1 flex-row gap-2 overflow-hidden bg-shell-bg py-shell-gutter pr-shellpy-shell-gutter pl-0 max-lg:p-0 print:h-auto print:overflow-visible print:p-0">
                <div
                  data-layer="L1"
                  data-drawer-open={dashboardDrawerOpen ? "true" : undefined}
                  className="z-10 flex h-full min-w-0 flex-1 flex-col overflow-hidden rounded-shell-card bg-page-bg text-frame-text transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] origin-[50%_100%] max-lg:rounded-none data-[drawer-open=true]:-translate-y-1 data-[drawer-open=true]:scale-[0.98] motion-reduce:transition-opacity motion-reduce:duration-100 motion-reduce:data-[drawer-open=true]:translate-y-0 motion-reduce:data-[drawer-open=true]:scale-100 motion-reduce:data-[drawer-open=true]:opacity-95 print:overflow-visible print:rounded-none"
                >
                  <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
                    <Suspense fallback={<div className="h-12 shrink-0" />}>
                      <FrameHeader />
                    </Suspense>
                    <div
                      data-ai-panel-open={open ? "true" : undefined}
                      className="@container/main min-w-0 flex-1 overflow-y-auto bg-page-bg print:overflow-visible"
                    >
                      {children}
                    </div>
                  </div>
                </div>
                <AiPanel
                  initialAiLanguage={initialTenant?.aiLanguage ?? "en"}
                  widthPx={aiPanelWidth}
                  onWidthChange={setAiPanelWidth}
                />
              </div>

              <CommandPalette initialTenant={initialTenant} />
              <StarredManagerModal />
              <KeyboardShortcutsModal />
            </SidebarProvider>
          </AssistantContextProvider>
        </FavoritesProvider>
      </ToastProvider>
    </TooltipProvider>
  );
}

function SearchParamsSync({
  onQueryChange,
}: {
  onQueryChange: (q: string) => void;
}) {
  const searchParams = useSearchParams();
  const str = searchParams?.toString() ?? "";
  useEffect(() => {
    onQueryChange(str);
  }, [onQueryChange, str]);
  return null;
}
