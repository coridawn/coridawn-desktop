"use client";

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import type { ModuleBadgeId } from "@coridawn/ui";
import { companyHref, stripCompanyPrefix } from "@coridawn/config/handles";
import {
  MAX_PINNED_MODULES,
  getPinnedModulesForMode,
  resolveActiveAppModule,
} from "@/config/app-modules";
import {
  DEFAULT_WORKSPACE_MODE,
  matchTallyShortcut,
  readStoredWorkspaceMode,
  writeStoredWorkspaceMode,
  type WorkspaceMode,
} from "./workspace-mode";
import {
  DEFAULT_SHELL_PREFS,
  SHELL_LAST_ROUTE_KEY,
  SHELL_PREFS_STORAGE_KEY,
  parseEffectsMode,
  writeShellPrefsClient,
  type EffectsMode,
  type ShellPrefs,
} from "@/lib/shell-preferences";
import {
  GO_TO_SHORTCUTS,
  NAV_BY_ID,
  isNavShortcutsEnabled,
  isSectionSidebarEnabled,
  resolveActiveNav,
  resolvePresentation,
  type NavEntry,
  type PrimaryGroupId,
} from "@/config/nav-manifest";

export interface NavStateValue {
  activeGroupId: PrimaryGroupId | null;
  activeParentId: string | null;
  activeChildId: string | null;
  secondaryVisible: boolean;
  primaryRailForced: boolean;
}

export interface ShellContextValue {
  prefs: ShellPrefs;
  /** True when pathname starts with /settings */
  isSettingsMode: boolean;
  /** True on full-bleed Document Studio routes (/settings/document-types/new, /studio/[id], /[id]/edit) */
  isStudioLayout: boolean;
  /** True on distraction-free focus flows (/billing/plans, /billing/checkout, /import) */
  isFocusLayout: boolean;
  /** Active primary group ID ("home" | "business" | "books" | null) */
  activeGroupId: PrimaryGroupId | null;
  /** Active primary section ID (e.g. "sales", "purchases", "accounting", "inventory") */
  activeSectionId: string | null;
  /** Active child nav item ID if any */
  activeChildId: string | null;
  /** Resolved active parent NavEntry */
  activeParentEntry: NavEntry | null;
  /** Whether the secondary section sidebar is currently visible (desktop, secondary section active, not collapsed) */
  isSecondaryVisible: boolean;
  /** Secondary sidebar collapsed state per section */
  secondaryCollapsedBySection: Record<string, boolean>;
  /** Effective primary sidebar collapsed state (always true in settings mode, secondary sidebar, focus layout, or Scout auto-rail) */
  isRail: boolean;
  /** True when the open Scout panel auto-collapsed the left sidebar on viewports < 1600px */
  scoutAutoRail: boolean;
  setScoutAutoRail: (next: boolean) => void;
  /** User's explicit collapsed preference */
  collapsed: boolean;
  hideAdvanced: boolean;
  openGroups: ShellPrefs["openGroups"];
  mobileDrawerOpen: boolean;
  commandOpen: boolean;
  /** Mobile drilldown active parent ID inside drawer */
  drilldownSectionId: string | null;
  setDrilldownSectionId: (id: string | null) => void;
  setCollapsed: (next: boolean) => void;
  toggleCollapsed: () => void;
  toggleSecondary: (sectionId?: string) => void;
  toggleHideAdvanced: () => void;
  toggleGroup: (group: "business" | "books") => void;
  setMobileDrawerOpen: (open: boolean) => void;
  setCommandOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setEffectsMode: (mode: EffectsMode) => void;
  homeHeroComposerVisible: boolean;
  setHomeHeroComposerVisible: (visible: boolean) => void;
  leaveSettings: () => void;
  leaveSection: () => void;
  /** Optimistic pending navigation href & thin progress bar (>150ms) */
  pendingHref: string | null;
  showNavProgress: boolean;
  notifyNavigationStart: (href: string) => void;
  /** Whether Go-to chord shortcuts are enabled in user preferences */
  gotoShortcutsEnabled: boolean;
  setGotoShortcutsEnabled: (enabled: boolean) => void;
  /** Tenant feature flag for Cost & profit centres */
  cpcEnabled: boolean;
  /** Tenant feature flags & company defaults */
  multiGodownEnabled: boolean;
  gstRegistrationType: string | null;
  businessType: string | null;
  constitutionOther: string | null;
  numberFormat: "indian" | "international";
  currency: string;
  /** Active URL company handle (/c/{handle}/...) */
  companyHandle: string | null;
  hrefFor: (path: string) => string;
  /** Resolved active 12-module ID (null on Home and Settings) */
  activeModuleId: ModuleBadgeId | null;
  /** Pinned modules shown in the Primary Rail PINNED section for current mode */
  pinnedModules: ModuleBadgeId[];
  setPinnedModules: (modules: ModuleBadgeId[]) => void;
  togglePinnedModule: (moduleId: ModuleBadgeId) => void;
  /** Whether the Customize rail & bookmarks modal is open */
  customizeOpen: boolean;
  setCustomizeOpen: React.Dispatch<React.SetStateAction<boolean>>;
  /** Workspace experience mode: Founder Simple (plain English) vs CA Pro (Tally F4–F9 + compact density) */
  workspaceMode: WorkspaceMode;
  isCaPro: boolean;
  isFounderSimple: boolean;
  setWorkspaceMode: (mode: WorkspaceMode) => void;
  toggleWorkspaceMode: () => void;
  onOpenShortcutsModal?: () => void;
}

const ShellContext = React.createContext<ShellContextValue | null>(null);

export function isDocumentStudioRoute(pathname: string): boolean {
  return (
    pathname === "/settings/document-types/new" ||
    pathname.startsWith("/settings/document-types/studio/") ||
    /^\/settings\/document-types\/[^/]+\/edit$/.test(pathname)
  );
}

export function isVoucherStudioRoute(pathname: string): boolean {
  return (
    pathname === "/sales/invoices/new" ||
    pathname === "/sales/quotations/new" ||
    pathname === "/sales/orders/new" ||
    pathname === "/sales/delivery-notes/new" ||
    pathname === "/sales/credit-notes/new" ||
    pathname === "/purchases/bills/new" ||
    pathname === "/purchases/orders/new" ||
    pathname === "/purchases/grn/new" ||
    pathname === "/purchases/debit-notes/new" ||
    pathname === "/vouchers/new" ||
    /^\/vouchers\/[^/]+\/edit$/.test(pathname) ||
    /^\/purchases\/bills\/[^/]+\/edit$/.test(pathname)
  );
}

export function isFocusLayoutRoute(pathname: string): boolean {
  return (
    pathname === "/billing/plans" ||
    pathname === "/billing/checkout" ||
    pathname.startsWith("/billing/checkout/") ||
    pathname === "/import" ||
    pathname.startsWith("/import/") ||
    pathname === "/imports"
  );
}

export function ShellProvider({
  initialPrefs = DEFAULT_SHELL_PREFS,
  initialGotoShortcutsEnabled = true,
  cpcEnabled = false,
  multiGodownEnabled = false,
  gstRegistrationType = null,
  businessType = null,
  constitutionOther = null,
  numberFormat = "indian",
  currency = "INR",
  companyHandle: propCompanyHandle = null,
  onOpenShortcutsModal,
  children,
}: {
  initialPrefs?: ShellPrefs;
  initialGotoShortcutsEnabled?: boolean;
  cpcEnabled?: boolean;
  multiGodownEnabled?: boolean;
  gstRegistrationType?: string | null;
  businessType?: string | null;
  constitutionOther?: string | null;
  numberFormat?: "indian" | "international";
  currency?: string;
  companyHandle?: string | null;
  onOpenShortcutsModal?: () => void;
  children: React.ReactNode;
}) {
  const rawPathname = usePathname() || "/";
  const parsedPath = stripCompanyPrefix(rawPathname);
  const pathname = parsedPath.path;
  const companyHandle = parsedPath.handle ?? propCompanyHandle ?? null;
  const hrefFor = React.useCallback(
    (path: string) => companyHref(companyHandle, path),
    [companyHandle],
  );
  const router = useRouter();
  const isStudioLayout = isDocumentStudioRoute(pathname);
  const isVoucherStudio = isVoucherStudioRoute(pathname);
  const isSettingsMode = pathname.startsWith("/settings") && !isStudioLayout;
  const isFocusLayout = isFocusLayoutRoute(pathname);
  const [voucherSidebarOverride, setVoucherSidebarOverride] = React.useState<
    boolean | null
  >(null);

  const [prefs, setPrefs] = React.useState<ShellPrefs>(initialPrefs);
  const [workspaceMode, setWorkspaceModeState] = React.useState<WorkspaceMode>(
    DEFAULT_WORKSPACE_MODE,
  );

  React.useEffect(() => {
    const stored = readStoredWorkspaceMode();
    setWorkspaceModeState(stored);
    if (typeof document !== "undefined") {
      document.documentElement.dataset.workspaceMode = stored;
    }
  }, []);

  const setWorkspaceMode = React.useCallback((next: WorkspaceMode) => {
    setWorkspaceModeState(next);
    writeStoredWorkspaceMode(next);
    setPrefs((prev) => {
      const updated = { ...prev, hideAdvanced: next === "founder" };
      writeShellPrefsClient(updated);
      return updated;
    });
  }, []);

  const toggleWorkspaceMode = React.useCallback(() => {
    setWorkspaceModeState((prev) => {
      const next: WorkspaceMode = prev === "ca_pro" ? "founder" : "ca_pro";
      writeStoredWorkspaceMode(next);
      setPrefs((current) => {
        const updated = { ...current, hideAdvanced: next === "founder" };
        writeShellPrefsClient(updated);
        return updated;
      });
      return next;
    });
  }, []);
  const [homeHeroComposerVisible, setHomeHeroComposerVisible] =
    React.useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = React.useState(false);
  const [commandOpen, setCommandOpen] = React.useState(false);
  const [customizeOpen, setCustomizeOpen] = React.useState(false);
  const [drilldownSectionId, setDrilldownSectionId] = React.useState<
    string | null
  >(null);
  const [scoutAutoRail, setScoutAutoRail] = React.useState(false);
  const [gotoShortcutsEnabled, setGotoShortcutsEnabled] = React.useState(
    initialGotoShortcutsEnabled,
  );
  const [pendingHref, setPendingHref] = React.useState<string | null>(null);
  const [showNavProgress, setShowNavProgress] = React.useState(false);
  const progressTimerRef = React.useRef<number | null>(null);

  // Synchronously derive active navigation state from pathname during render (zero SSR/CSR drift)
  const resolved = React.useMemo(
    () => (isSettingsMode ? null : resolveActiveNav(pathname)),
    [isSettingsMode, pathname],
  );

  const activeModuleId = React.useMemo(
    () => (isSettingsMode ? null : resolveActiveAppModule(pathname)),
    [isSettingsMode, pathname],
  );

  const activeGroupId = resolved?.groupId ?? null;
  const activeSectionId = resolved?.parentId ?? activeModuleId ?? null;
  const activeChildId = resolved?.childId ?? null;
  const activeParentEntry = activeSectionId
    ? (NAV_BY_ID.get(activeSectionId) ?? null)
    : null;

  const isSectionSecondary =
    !isSettingsMode &&
    (activeModuleId !== null ||
      (activeParentEntry !== null &&
        isSectionSidebarEnabled() &&
        resolvePresentation(activeParentEntry) === "secondary"));

  const secondaryCollapsedBySection = React.useMemo(
    () => prefs.secondaryCollapsed ?? {},
    [prefs.secondaryCollapsed],
  );

  const secondaryToggleKey = activeModuleId ?? activeSectionId;

  // Contextual Secondary Sidebar stays closed on Home and defaults closed on Voucher Studio focus routes
  const isSecondaryVisible =
    !isSettingsMode &&
    !isFocusLayout &&
    secondaryToggleKey !== null &&
    isSectionSecondary &&
    (isVoucherStudio
      ? voucherSidebarOverride === true
      : !secondaryCollapsedBySection[secondaryToggleKey]);

  // Desktop QuickBooks shell always renders the 76px labeled primary icon rail
  const isRail = true;

  // Clear pendingHref & progress bar whenever pathname updates
  React.useEffect(() => {
    setPendingHref(null);
    setShowNavProgress(false);
    setVoucherSidebarOverride(null);
    if (progressTimerRef.current) {
      window.clearTimeout(progressTimerRef.current);
      progressTimerRef.current = null;
    }
  }, [pathname]);

  const notifyNavigationStart = React.useCallback(
    (href: string) => {
      const targetPath = stripCompanyPrefix(href.split(/[?#]/)[0] || "/").path;
      if (targetPath === pathname) return;
      setPendingHref(href);
      if (progressTimerRef.current) {
        window.clearTimeout(progressTimerRef.current);
      }
      progressTimerRef.current = window.setTimeout(() => {
        setShowNavProgress(true);
      }, 150);
    },
    [pathname],
  );

  // Remember the last non-settings route and last non-secondary route in sessionStorage
  React.useEffect(() => {
    if (!isSettingsMode && typeof window !== "undefined") {
      try {
        const full = `${window.location.pathname}${window.location.search}`;
        window.sessionStorage.setItem(SHELL_LAST_ROUTE_KEY, full || "/");
        if (!isSectionSecondary) {
          window.sessionStorage.setItem(
            "isp_shell_last_primary_route",
            full || "/",
          );
        }
      } catch {
        // Ignore storage errors
      }
    }
  }, [isSettingsMode, isSectionSecondary, pathname]);

  // Close mobile drawer on route change
  React.useEffect(() => {
    setMobileDrawerOpen(false);
    setDrilldownSectionId(null);
  }, [pathname]);

  // Hydrate persisted client shell prefs (including pinnedByMode & secondaryCollapsed) on mount
  React.useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const stored = window.localStorage.getItem(SHELL_PREFS_STORAGE_KEY);
      if (!stored) return;
      const parsed = JSON.parse(stored) as Partial<ShellPrefs>;
      setPrefs((prev) => ({
        collapsed: parsed.collapsed ?? prev.collapsed,
        hideAdvanced: parsed.hideAdvanced ?? prev.hideAdvanced,
        openGroups: {
          business: parsed.openGroups?.business ?? prev.openGroups.business,
          books: parsed.openGroups?.books ?? prev.openGroups.books,
        },
        secondaryCollapsed:
          parsed.secondaryCollapsed ?? prev.secondaryCollapsed,
        effectsMode: parseEffectsMode(parsed.effectsMode ?? prev.effectsMode),
        pinnedByMode: parsed.pinnedByMode ?? prev.pinnedByMode,
      }));
    } catch {
      // ignore
    }
  }, []);

  const updatePrefs = React.useCallback(
    (updater: (prev: ShellPrefs) => ShellPrefs) => {
      setPrefs((prev) => {
        const next = updater(prev);
        writeShellPrefsClient(next);
        return next;
      });
    },
    [],
  );

  const setCollapsed = React.useCallback(
    (next: boolean) => {
      updatePrefs((prev) => ({ ...prev, collapsed: next }));
    },
    [updatePrefs],
  );

  const toggleCollapsed = React.useCallback(() => {
    updatePrefs((prev) => ({ ...prev, collapsed: !prev.collapsed }));
  }, [updatePrefs]);

  const toggleSecondary = React.useCallback(
    (targetSectionId?: string) => {
      if (isVoucherStudio) {
        setVoucherSidebarOverride((prev) => !(prev === true));
        return;
      }
      const section = targetSectionId ?? secondaryToggleKey;
      if (!section) return;
      updatePrefs((prev) => {
        const current = Boolean(prev.secondaryCollapsed?.[section]);
        return {
          ...prev,
          secondaryCollapsed: {
            ...(prev.secondaryCollapsed ?? {}),
            [section]: !current,
          },
        };
      });
    },
    [isVoucherStudio, secondaryToggleKey, updatePrefs],
  );

  const pinnedModules = React.useMemo(
    () => getPinnedModulesForMode(workspaceMode, prefs.pinnedByMode),
    [workspaceMode, prefs.pinnedByMode],
  );

  const setPinnedModules = React.useCallback(
    (modules: ModuleBadgeId[]) => {
      const next = Array.from(new Set(modules)).slice(0, MAX_PINNED_MODULES);
      updatePrefs((prev) => ({
        ...prev,
        pinnedByMode: {
          ...(prev.pinnedByMode ?? {}),
          [workspaceMode]: next,
        },
      }));
    },
    [updatePrefs, workspaceMode],
  );

  const togglePinnedModule = React.useCallback(
    (moduleId: ModuleBadgeId) => {
      const current = getPinnedModulesForMode(
        workspaceMode,
        prefs.pinnedByMode,
      );
      const exists = current.includes(moduleId);
      const next = exists
        ? current.filter((id) => id !== moduleId)
        : [...current, moduleId].slice(0, MAX_PINNED_MODULES);
      updatePrefs((prev) => ({
        ...prev,
        pinnedByMode: {
          ...(prev.pinnedByMode ?? {}),
          [workspaceMode]: next,
        },
      }));
    },
    [prefs.pinnedByMode, updatePrefs, workspaceMode],
  );

  const toggleHideAdvanced = React.useCallback(() => {
    updatePrefs((prev) => ({ ...prev, hideAdvanced: !prev.hideAdvanced }));
  }, [updatePrefs]);

  const toggleGroup = React.useCallback(
    (group: "business" | "books") => {
      updatePrefs((prev) => ({
        ...prev,
        openGroups: {
          ...prev.openGroups,
          [group]: !prev.openGroups[group],
        },
      }));
    },
    [updatePrefs],
  );

  const setEffectsMode = React.useCallback(
    (mode: EffectsMode) => {
      updatePrefs((prev) => ({ ...prev, effectsMode: mode }));
      if (typeof document !== "undefined") {
        document.documentElement.dataset.effectsMode = mode;
      }
    },
    [updatePrefs],
  );

  const leaveSettings = React.useCallback(() => {
    let target = hrefFor("/");
    if (typeof window !== "undefined") {
      try {
        const last = window.sessionStorage.getItem(SHELL_LAST_ROUTE_KEY);
        if (last && !stripCompanyPrefix(last).path.startsWith("/settings")) {
          target = companyHref(companyHandle, last);
        }
      } catch {
        // ignore
      }
    }
    router.push(target);
  }, [companyHandle, hrefFor, router]);

  const leaveSection = React.useCallback(() => {
    let target = hrefFor("/");
    if (typeof window !== "undefined") {
      try {
        const last = window.sessionStorage.getItem(
          "isp_shell_last_primary_route",
        );
        if (last && !stripCompanyPrefix(last).path.startsWith("/settings")) {
          target = companyHref(companyHandle, last);
        }
      } catch {
        // ignore
      }
    }
    notifyNavigationStart(target);
    router.push(target);
  }, [companyHandle, hrefFor, notifyNavigationStart, router]);

  // Global keyboard shortcuts (Part B §B7.4):
  // `[`: Toggle primary sidebar rail
  // `]`: Toggle secondary sidebar collapse (when in a secondary section)
  // `/`: Open search
  // `Ctrl/Cmd K`: Open command palette
  // `?`: Open keyboard shortcuts cheat-sheet modal
  // `g <key>` (within 1000ms): Go-to navigation chords
  React.useEffect(() => {
    let gPending = false;
    let gTimer: number | null = null;

    const isEditableTarget = (el: EventTarget | null) => {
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

    const isDialogOpen = () => {
      if (typeof document === "undefined") return false;
      return Boolean(
        document.querySelector(
          "[role='dialog'][data-open], [role='alertdialog'][data-open]",
        ),
      );
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (isEditableTarget(e.target)) return;

      if (e.key === "/" && !e.shiftKey) {
        if (isDialogOpen()) return;
        e.preventDefault();
        setCommandOpen(true);
        return;
      }

      if (workspaceMode === "ca_pro") {
        const tallyShortcut = matchTallyShortcut(e.key);
        if (tallyShortcut && !isDialogOpen()) {
          e.preventDefault();
          const dest = hrefFor(tallyShortcut.href);
          notifyNavigationStart(dest);
          router.push(dest);
          return;
        }
      }

      if (e.key === "?" && isNavShortcutsEnabled()) {
        if (isDialogOpen()) return;
        e.preventDefault();
        onOpenShortcutsModal?.();
        return;
      }

      if (e.key === "[" && !isSettingsMode) {
        if (isDialogOpen()) return;
        e.preventDefault();
        toggleCollapsed();
        return;
      }

      if (
        e.key === "]" &&
        !isSettingsMode &&
        isSectionSecondary &&
        activeSectionId
      ) {
        if (isDialogOpen()) return;
        e.preventDefault();
        toggleSecondary(activeSectionId);
        return;
      }

      if (!isNavShortcutsEnabled() || !gotoShortcutsEnabled || isDialogOpen()) {
        return;
      }

      const lower = e.key.toLowerCase();
      if (gPending) {
        gPending = false;
        if (gTimer) window.clearTimeout(gTimer);
        const match = GO_TO_SHORTCUTS.find((s) => s.key === lower);
        if (match) {
          e.preventDefault();
          const dest = hrefFor(match.href);
          notifyNavigationStart(dest);
          router.push(dest);
        }
        return;
      }
      if (lower === "g" && !e.shiftKey) {
        gPending = true;
        gTimer = window.setTimeout(() => {
          gPending = false;
        }, 1000);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      if (gTimer) window.clearTimeout(gTimer);
    };
  }, [
    isSettingsMode,
    isSectionSecondary,
    activeSectionId,
    gotoShortcutsEnabled,
    workspaceMode,
    onOpenShortcutsModal,
    notifyNavigationStart,
    hrefFor,
    router,
    toggleCollapsed,
    toggleSecondary,
  ]);

  const value = React.useMemo<ShellContextValue>(
    () => ({
      prefs,
      isSettingsMode,
      isStudioLayout,
      isFocusLayout,
      activeGroupId,
      activeSectionId,
      activeChildId,
      activeParentEntry,
      isSecondaryVisible,
      secondaryCollapsedBySection,
      isRail,
      scoutAutoRail,
      setScoutAutoRail,
      collapsed: prefs.collapsed,
      hideAdvanced: prefs.hideAdvanced,
      openGroups: prefs.openGroups,
      mobileDrawerOpen,
      commandOpen,
      drilldownSectionId,
      setDrilldownSectionId,
      setCollapsed,
      toggleCollapsed,
      toggleSecondary,
      toggleHideAdvanced,
      toggleGroup,
      setMobileDrawerOpen,
      setCommandOpen,
      setEffectsMode,
      homeHeroComposerVisible,
      setHomeHeroComposerVisible,
      leaveSettings,
      leaveSection,
      pendingHref,
      showNavProgress,
      notifyNavigationStart,
      gotoShortcutsEnabled,
      setGotoShortcutsEnabled,
      cpcEnabled,
      multiGodownEnabled,
      gstRegistrationType,
      businessType,
      constitutionOther,
      numberFormat,
      currency,
      companyHandle,
      hrefFor,
      activeModuleId,
      pinnedModules,
      setPinnedModules,
      togglePinnedModule,
      customizeOpen,
      setCustomizeOpen,
      workspaceMode,
      isCaPro: workspaceMode === "ca_pro",
      isFounderSimple: workspaceMode === "founder",
      setWorkspaceMode,
      toggleWorkspaceMode,
      onOpenShortcutsModal,
    }),
    [
      prefs,
      isSettingsMode,
      isStudioLayout,
      isFocusLayout,
      activeGroupId,
      activeSectionId,
      activeChildId,
      activeParentEntry,
      isSecondaryVisible,
      secondaryCollapsedBySection,
      isRail,
      scoutAutoRail,
      mobileDrawerOpen,
      commandOpen,
      drilldownSectionId,
      setCollapsed,
      toggleCollapsed,
      toggleSecondary,
      toggleHideAdvanced,
      toggleGroup,
      setMobileDrawerOpen,
      setCommandOpen,
      setEffectsMode,
      homeHeroComposerVisible,
      leaveSettings,
      leaveSection,
      pendingHref,
      showNavProgress,
      notifyNavigationStart,
      gotoShortcutsEnabled,
      cpcEnabled,
      multiGodownEnabled,
      gstRegistrationType,
      businessType,
      constitutionOther,
      numberFormat,
      currency,
      companyHandle,
      hrefFor,
      activeModuleId,
      pinnedModules,
      setPinnedModules,
      togglePinnedModule,
      customizeOpen,
      setCustomizeOpen,
      workspaceMode,
      setWorkspaceMode,
      toggleWorkspaceMode,
      onOpenShortcutsModal,
    ],
  );

  return (
    <ShellContext.Provider value={value}>{children}</ShellContext.Provider>
  );
}

export function useOptionalShell(): ShellContextValue | null {
  return React.useContext(ShellContext);
}

export function useShell(): ShellContextValue {
  const ctx = React.useContext(ShellContext);
  if (!ctx) {
    throw new Error("useShell must be used inside ShellProvider");
  }
  return ctx;
}

/**
 * Pure navigation state hook (Part A §2.3) computed synchronously during render
 * from (pathname, persisted preferences, hideAdvanced).
 */
export function useNavState(): NavStateValue {
  const {
    activeGroupId,
    activeSectionId,
    activeChildId,
    isSecondaryVisible,
    isSettingsMode,
  } = useShell();
  return React.useMemo(
    () => ({
      activeGroupId,
      activeParentId: activeSectionId,
      activeChildId,
      secondaryVisible: isSecondaryVisible,
      primaryRailForced: isSettingsMode || isSecondaryVisible,
    }),
    [
      activeGroupId,
      activeSectionId,
      activeChildId,
      isSecondaryVisible,
      isSettingsMode,
    ],
  );
}
