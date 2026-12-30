"use client";

import { SidebarProvider } from "@coridawn/ui/components/ui/sidebar";
import { Sheet, SheetPopup } from "@coridawn/ui/components/ui/sheet";
import { ToastProvider } from "@coridawn/ui/components/ui/toast";
import { TooltipProvider } from "@coridawn/ui/components/ui/tooltip";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import type { PageContextSnapshot } from "@coridawn/ai";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  AlertTriangleIcon,
  DownloadIcon,
  LockIcon,
} from "@coridawn/ui/components/ui/icons";
import type { InitialNavFavoritesBundle } from "@/lib/nav-favorites";
import type { Tenant } from "@/lib/tenant-context";
import type { ShellPrefs } from "@/lib/shell-preferences";
import type { BillingSummary } from "@/modules/billing/types";
import { AiPanel } from "./ai-panel";
import { CommandPalette } from "./command-palette";
import { StaleActionRecovery } from "./stale-action-recovery";
import { SidekickPal } from "@/components/assistant/sidekick-pal";
import { WorkspaceReviewFrame } from "@/components/assistant/workspace-review-frame";
import { FavoritesProvider, useFavorites } from "./favorites-context";
import { KeyboardShortcutsModal } from "./modals/keyboard-shortcuts-modal";
import { CustomizeRailDialog } from "./modals/customize-rail-dialog";
import { StarredManagerModal } from "./modals/starred-manager-modal";
import {
  PrimarySidebar,
  ShellTrialAurora,
  shouldShowTrialAurora,
} from "./primary-sidebar";
import { SectionSidebar } from "./section-sidebar";
import { SettingsSidebar } from "./settings-sidebar";
import { isVoucherStudioRoute, ShellProvider, useShell } from "./shell-context";
import {
  AssistantContextProvider,
  buildRouteFallbackContext,
  type AiPanelContextValue,
} from "./ai-panel-context";
import { useCompanyHref, useCompanyPathname } from "@/lib/company-urls";
import { AuthSessionSyncGuard } from "./auth-session-sync-guard";
import {
  DashboardDrawerProvider,
  useDashboardDrawerState,
} from "./dashboard-drawer";
import {
  PageTopBarProvider,
  useOptionalPageTopBar,
} from "@coridawn/ui/components/ui/page-top-bar";
import { FrameHeader } from "./frame-header";
import { PageTransitionShell } from "./page-transition-shell";
import { getClientAccountsUrl } from "@coridawn/config/urls";
import { CaptureProvider } from "@/modules/capture/capture-provider";
import { EntityRouteProvider } from "@/components/providers/entity-route-provider";
import { MobileBottomNav } from "@/components/mobile/mobile-bottom-nav";
import { MobileScannerSheet } from "@/components/mobile/mobile-scanner-sheet";
import { OfflineStatusBanner } from "@/components/mobile/offline-status-banner";
import { useOfflineOutbox } from "@/components/mobile/offline-outbox";

const DEFAULT_ACCOUNTS_URL = getClientAccountsUrl();

export function AppFrame({
  children,
  initialTenant,
  initialShellPrefs,
  initialNavFavorites,
  initialBillingSummary = null,
  accountsUrl = DEFAULT_ACCOUNTS_URL,
  demoSwitcherAllowed = false,
}: {
  children: React.ReactNode;
  initialTenant?: Tenant | null;
  initialShellPrefs?: ShellPrefs;
  initialNavFavorites?: InitialNavFavoritesBundle;
  initialBillingSummary?: BillingSummary | null;
  accountsUrl?: string;
  demoSwitcherAllowed?: boolean;
}) {
  return (
    <ShellProvider
      initialPrefs={initialShellPrefs}
      initialGotoShortcutsEnabled={
        initialNavFavorites?.preferences.gotoShortcutsEnabled ?? true
      }
      cpcEnabled={initialTenant?.costProfitCentresEnabled ?? false}
      multiGodownEnabled={initialTenant?.multiGodownEnabled ?? false}
      gstRegistrationType={initialTenant?.gstRegistrationType ?? null}
      businessType={initialTenant?.businessType ?? null}
      constitutionOther={initialTenant?.constitutionOther ?? null}
      numberFormat={initialTenant?.numberFormat ?? "indian"}
      currency={initialTenant?.currency ?? "INR"}
      companyHandle={initialTenant?.handle ?? null}
    >
      <DashboardDrawerProvider>
        <EntityRouteProvider companyHandle={initialTenant?.handle}>
          <AuthSessionSyncGuard signInUrl={`${accountsUrl}/sign-in`} />
          <AppFrameContent
            initialTenant={initialTenant}
            initialNavFavorites={initialNavFavorites}
            initialBillingSummary={initialBillingSummary}
            demoSwitcherAllowed={demoSwitcherAllowed}
          >
            {children}
          </AppFrameContent>
        </EntityRouteProvider>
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
  initialBillingSummary = null,
  demoSwitcherAllowed = false,
}: {
  children: React.ReactNode;
  initialTenant?: Tenant | null;
  initialNavFavorites?: InitialNavFavoritesBundle;
  initialBillingSummary?: BillingSummary | null;
  demoSwitcherAllowed?: boolean;
}) {
  const hrefFor = useCompanyHref(initialTenant?.handle);
  const { open: dashboardDrawerOpen } = useDashboardDrawerState();
  const {
    prefs,
    isSettingsMode,
    isSecondaryVisible,
    isStudioLayout,
    isRail,
    workspaceMode,
    setScoutAutoRail,
    hideAdvanced,
    mobileDrawerOpen,
    setMobileDrawerOpen,
    customizeOpen,
    setCustomizeOpen,
  } = useShell();

  useEffect(() => {
    document.documentElement.dataset.effectsMode = prefs.effectsMode;
  }, [prefs.effectsMode]);
  const [open, setOpen] = useState(false);
  const [mobileScannerOpen, setMobileScannerOpen] = useState(false);
  const offlineOutbox = useOfflineOutbox();

  useEffect(() => {
    try {
      const val =
        localStorage.getItem("coridawn_ai_panel_open") ??
        localStorage.getItem("indisoftpro_ai_panel_open");
      if (val === "true") {
        setOpen(true);
      }
    } catch {
      // ignore
    }
  }, []);
  const [preset, setPreset] = useState<string | null>(null);
  const [draftInput, setDraftInput] = useState("");
  const [handoffChatId, setHandoffChatId] = useState<string | null>(null);
  const [lastNonAssistantRoute, setLastNonAssistantRoute] = useState<
    string | null
  >("/");
  const [screenOverrides, setScreenOverrides] = useState<
    Record<string, Partial<PageContextSnapshot>>
  >({});

  const pathname = useCompanyPathname();
  const routeFallback = useMemo(
    () => buildRouteFallbackContext(pathname, ""),
    [pathname],
  );
  const [queryString, setQueryString] = useState("");

  useEffect(() => {
    if (!pathname.startsWith("/assistant")) {
      const full = queryString ? `${pathname}?${queryString}` : pathname;
      setLastNonAssistantRoute(full || "/");
    }
  }, [pathname, queryString]);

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
          localStorage.setItem("coridawn_ai_panel_open", String(val));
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

  const [aiPanelWidth, setAiPanelWidth] = useState(396);
  const [viewportWidth, setViewportWidth] = useState<number>(1440);
  const [manualOverrideInCramp, setManualOverrideInCramp] = useState(false);

  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    onResize();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const isVoucherStudio = isVoucherStudioRoute(pathname);
  const isEntryStudio =
    pathname === "/sales/invoices/new" ||
    pathname === "/vouchers/new" ||
    pathname === "/sales/credit-notes/new" ||
    pathname === "/purchases/debit-notes/new";
  const shouldAutoRailForScout =
    (open && viewportWidth >= 1024 && viewportWidth < 1600) ||
    (isVoucherStudio && viewportWidth >= 1024 && viewportWidth < 1500);

  useEffect(() => {
    if (!shouldAutoRailForScout) {
      setManualOverrideInCramp(false);
      setScoutAutoRail(false);
      return;
    }
    if (!manualOverrideInCramp) {
      setScoutAutoRail(true);
    }
  }, [shouldAutoRailForScout, manualOverrideInCramp, setScoutAutoRail]);

  const handleSidebarOpenChange = useCallback(
    (nextOpen: boolean) => {
      if (shouldAutoRailForScout) {
        if (nextOpen) {
          setManualOverrideInCramp(true);
          setScoutAutoRail(false);
        } else {
          setManualOverrideInCramp(false);
          setScoutAutoRail(true);
        }
      }
    },
    [shouldAutoRailForScout, setScoutAutoRail],
  );

  const ai = useMemo<AiPanelContextValue>(
    () => ({
      ask,
      clearPreset,
      open,
      preset,
      draftInput,
      setDraftInput,
      handoffChatId,
      setHandoffChatId,
      lastNonAssistantRoute,
      setOpen: handleSetOpen,
      pageContext,
      registerScreenContext,
    }),
    [
      ask,
      clearPreset,
      draftInput,
      handoffChatId,
      handleSetOpen,
      lastNonAssistantRoute,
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
            <CaptureProvider>
              <PageTopBarProvider LinkComponent={Link}>
                <Suspense fallback={null}>
                  <SearchParamsSync onQueryChange={setQueryString} />
                </Suspense>
                <SidebarProvider
                  data-layer="L0"
                  data-slot="app-frame"
                  data-effects-mode={prefs.effectsMode}
                  className="relative flex h-dvh w-full flex-col overflow-hidden bg-shell-bg text-shell-text print:block print:h-auto print:overflow-visible print:bg-print-surface"
                  open={!isRail}
                  onOpenChange={handleSidebarOpenChange}
                >
                  {/* Shared L0 Chalkhill fluid aurora extending seamlessly under top bar, rail & behind the rounded L1 sheet */}
                  {!isStudioLayout &&
                    shouldShowTrialAurora(initialBillingSummary) && (
                      <ShellTrialAurora className="shell-trial-fluid-backdrop hidden lg:block print:hidden" />
                    )}

                  {/* Unified Seamless L0 Top Bar (48px, spans edge-to-edge above rail + L1 sheet) */}
                  {!isStudioLayout && (
                    <Suspense fallback={<div className="h-12 shrink-0" />}>
                      <FrameHeader
                        isDemo={Boolean(initialTenant?.isDemo)}
                        currentUserId={initialTenant?.userId}
                        demoSwitcherAllowed={demoSwitcherAllowed}
                        initialTenant={initialTenant}
                        initialBillingSummary={initialBillingSummary}
                      />
                    </Suspense>
                  )}

                  {/* Horizontal Workspace Row: Left Rail (+ optional secondary sidebar) + Rounded L1 Sheet + AI Panel */}
                  <div className="relative z-10 flex min-h-0 w-full flex-1 flex-row">
                    {!isStudioLayout && (
                      <div
                        data-print-hide
                        className="relative z-10 hidden h-full shrink-0 lg:flex print:hidden"
                      >
                        <Suspense fallback={null}>
                          <PrimarySidebar
                            initialTenant={initialTenant}
                            initialBillingSummary={initialBillingSummary}
                            forceRail={isSettingsMode || isSecondaryVisible}
                            renderLocalAurora={false}
                            transparentCanvas
                          />
                          <div
                            data-slot="section-sidebar-slot"
                            data-open={
                              !isSettingsMode && isSecondaryVisible
                                ? "true"
                                : "false"
                            }
                            aria-hidden={isSettingsMode || !isSecondaryVisible}
                            inert={isSettingsMode || !isSecondaryVisible}
                            className="shell-secondary-slot h-full shrink-0"
                          >
                            <SectionSidebar />
                          </div>
                          <div
                            data-slot="settings-sidebar-slot"
                            data-open={isSettingsMode ? "true" : "false"}
                            aria-hidden={!isSettingsMode}
                            inert={!isSettingsMode}
                            className="shell-secondary-slot h-full shrink-0"
                          >
                            <SettingsSidebar
                              initialTenant={initialTenant}
                              widthClassName="w-nav-secondary"
                              isOpen={isSettingsMode}
                              transparentCanvas
                            />
                          </div>
                        </Suspense>
                      </div>
                    )}

                    {/* Mobile off-canvas drawer (<1024px / lg) */}
                    <Sheet
                      open={mobileDrawerOpen}
                      onOpenChange={setMobileDrawerOpen}
                    >
                      <SheetPopup
                        side="left"
                        showCloseButton={false}
                        className="z-50 w-nav max-w-drawer-mobile border-r border-shell-border bg-shell-bg p-0 text-shell-text lg:hidden"
                      >
                        <Suspense fallback={null}>
                          {isSettingsMode ? (
                            <SettingsSidebar
                              initialTenant={initialTenant}
                              widthClassName="w-nav"
                            />
                          ) : (
                            <PrimarySidebar
                              initialTenant={initialTenant}
                              initialBillingSummary={initialBillingSummary}
                              forceExpanded
                            />
                          )}
                        </Suspense>
                      </SheetPopup>
                    </Sheet>

                    {/* White rounded L1 workspace sheet + AI side panel (overflow-visible so card shadows are never clipped) */}
                    <div
                      className={
                        isStudioLayout
                          ? "relative z-10 flex h-full min-w-0 flex-1 flex-row gap-0 bg-page-bg p-0 print:block print:h-auto print:overflow-visible print:bg-print-surface print:p-0"
                          : "relative z-10 flex h-full min-w-0 flex-1 flex-row gap-2.5 bg-transparent pb-0 pl-0 md:pt-1 md:pr-2.5 md:pb-2.5 max-lg:bg-shell-bg max-lg:p-0 print:block print:h-auto print:overflow-visible print:bg-print-surface print:p-0"
                      }
                    >
                      <div
                        data-layer="L1"
                        data-slot="l1-workspace-sheet"
                        data-workspace-mode={workspaceMode}
                        data-drawer-open={
                          dashboardDrawerOpen ? "true" : undefined
                        }
                        className={
                          isStudioLayout
                            ? "relative z-10 flex h-full min-w-0 flex-1 flex-col bg-frame-bg text-frame-text print:block print:h-auto print:overflow-visible print:bg-print-surface"
                            : "relative z-10 flex h-full min-w-0 flex-1 flex-col rounded-tl-2xl bg-frame-bg text-frame-text shadow-100 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] origin-[50%_100%] md:rounded-2xl max-lg:rounded-none data-[drawer-open=true]:-translate-y-1 data-[drawer-open=true]:scale-[0.98] motion-reduce:transition-opacity motion-reduce:duration-100 motion-reduce:data-[drawer-open=true]:translate-y-0 motion-reduce:data-[drawer-open=true]:scale-100 motion-reduce:data-[drawer-open=true]:opacity-95 print:block print:h-auto print:overflow-visible print:rounded-none print:bg-print-surface"
                        }
                      >
                        <div
                          className={
                            isStudioLayout
                              ? "relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden print:block print:h-auto print:overflow-visible"
                              : "relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-tl-2xl md:rounded-2xl max-lg:rounded-none print:block print:h-auto print:overflow-visible print:rounded-none"
                          }
                        >
                          <WorkspaceReviewFrame />
                          <OfflineStatusBanner outbox={offlineOutbox} />
                          {initialBillingSummary?.isWriteBlocked && (
                            <div
                              role="status"
                              data-testid="billing-lock-banner"
                              className="flex flex-wrap items-center justify-between gap-2 border-b border-destructive/20 bg-destructive/10 px-4 py-2 text-xs text-foreground print:hidden"
                            >
                              <div className="flex items-center gap-2 font-medium">
                                <LockIcon
                                  className="size-3.5 shrink-0 text-destructive"
                                  aria-hidden="true"
                                />
                                <span>
                                  Subscription locked — read-only mode. Creating
                                  or editing vouchers is disabled until renewed,
                                  while all reports and exports remain
                                  accessible.
                                </span>
                              </div>
                              <div className="flex items-center gap-2">
                                <Button
                                  render={
                                    <Link href={hrefFor("/settings/backup")} />
                                  }
                                  variant="secondary"
                                  size="sm"
                                  className="gap-1"
                                >
                                  <DownloadIcon
                                    className="size-3"
                                    aria-hidden="true"
                                  />
                                  <span>Export data</span>
                                </Button>
                                <Button
                                  render={
                                    <Link href={hrefFor("/billing/plans")} />
                                  }
                                  size="sm"
                                  variant="primary"
                                  tone="critical"
                                >
                                  Renew plan
                                </Button>
                              </div>
                            </div>
                          )}
                          {!initialBillingSummary?.isWriteBlocked &&
                            initialBillingSummary?.status === "past_due" && (
                              <div
                                role="status"
                                data-testid="billing-grace-banner"
                                className="flex flex-wrap items-center justify-between gap-2 border-b border-warning/30 bg-warning/10 px-4 py-2 text-xs text-foreground print:hidden"
                              >
                                <div className="flex items-center gap-2 font-medium">
                                  <AlertTriangleIcon
                                    className="size-3.5 shrink-0 text-warning-foreground"
                                    aria-hidden="true"
                                  />
                                  <span>
                                    Payment past due — 7-day grace window
                                    active. Update your payment method to avoid
                                    read-only lock.
                                  </span>
                                </div>
                                <Button
                                  render={<Link href={hrefFor("/billing")} />}
                                  size="sm"
                                  variant="secondary"
                                >
                                  Update payment
                                </Button>
                              </div>
                            )}
                          <AppFrameMainContainer
                            aiOpen={open}
                            isVoucherStudio={isEntryStudio}
                          >
                            {children}
                          </AppFrameMainContainer>
                        </div>
                      </div>
                      <AiPanel
                        widthPx={aiPanelWidth}
                        onWidthChange={setAiPanelWidth}
                      />
                    </div>
                  </div>

                  <CommandPalette initialTenant={initialTenant} />
                  <StaleActionRecovery />
                  {process.env.NEXT_PUBLIC_SIDEKICK_PAL_ENABLED === "true" ? (
                    <SidekickPal />
                  ) : null}
                  <StarredManagerModal />
                  <CustomizeRailDialog
                    open={customizeOpen}
                    onOpenChange={setCustomizeOpen}
                  />
                  <KeyboardShortcutsModal />
                  <MobileBottomNav
                    companyHandle={initialTenant?.handle}
                    queuedCount={offlineOutbox.totalQueued}
                    onScanClick={() => setMobileScannerOpen(true)}
                  />
                  <MobileScannerSheet
                    open={mobileScannerOpen}
                    onOpenChange={setMobileScannerOpen}
                    companyHandle={initialTenant?.handle}
                    isOnline={offlineOutbox.isOnline}
                    onEnqueueOfflineScan={(payload) => {
                      offlineOutbox.enqueue({
                        entityType: "scan",
                        payload,
                      });
                    }}
                  />
                </SidebarProvider>
              </PageTopBarProvider>
            </CaptureProvider>
          </AssistantContextProvider>
        </FavoritesProvider>
      </ToastProvider>
    </TooltipProvider>
  );
}

function AppFrameMainContainer({
  aiOpen,
  isVoucherStudio = false,
  children,
}: {
  aiOpen: boolean;
  isVoucherStudio?: boolean;
  children: React.ReactNode;
}) {
  const topBar = useOptionalPageTopBar();
  const setScrolled = topBar?.setScrolled;

  return (
    <div
      id="main-content"
      tabIndex={-1}
      data-slot="app-frame-main"
      data-ai-panel-open={aiOpen ? "true" : undefined}
      onScroll={(e) => {
        setScrolled?.(e.currentTarget.scrollTop > 4);
      }}
      className={
        isVoucherStudio
          ? "@container/main flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-page-bg focus:outline-none print:h-auto print:overflow-visible print:bg-print-surface"
          : "@container/main flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto bg-page-bg focus:outline-none print:h-auto print:overflow-visible print:bg-print-surface"
      }
    >
      <PageTransitionShell fillHeight={isVoucherStudio}>
        {children}
      </PageTransitionShell>
    </div>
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
