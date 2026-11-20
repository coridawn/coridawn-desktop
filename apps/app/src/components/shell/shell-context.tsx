"use client";

import * as React from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  DEFAULT_SHELL_PREFS,
  SHELL_LAST_ROUTE_KEY,
  SHELL_PREFS_STORAGE_KEY,
  writeShellPrefsClient,
  type ShellPrefs,
} from "@/lib/shell-preferences";
import {
  getSectionForPath,
  resolvePresentation,
  NAV_BY_ID,
  type NavEntry,
} from "@/config/nav-manifest";

export type NavSectionHint =
  | string
  | {
      sectionId: string;
      childId?: string;
    };

export interface ShellContextValue {
  prefs: ShellPrefs;
  /** True when pathname starts with /settings */
  isSettingsMode: boolean;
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
  /** Effective primary sidebar collapsed state (always true in settings mode or when secondary sidebar is active) */
  isRail: boolean;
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
  setSectionHint: (hint: NavSectionHint | null) => void;
  leaveSettings: () => void;
}

const ShellContext = React.createContext<ShellContextValue | null>(null);

export function ShellProvider({
  initialPrefs = DEFAULT_SHELL_PREFS,
  children,
}: {
  initialPrefs?: ShellPrefs;
  children: React.ReactNode;
}) {
  const pathname = usePathname() || "/";
  const searchParams = useSearchParams();
  const router = useRouter();
  const isSettingsMode = pathname.startsWith("/settings");

  const [prefs, setPrefs] = React.useState<ShellPrefs>(initialPrefs);
  const [mobileDrawerOpen, setMobileDrawerOpen] = React.useState(false);
  const [commandOpen, setCommandOpen] = React.useState(false);
  const [drilldownSectionId, setDrilldownSectionId] = React.useState<string | null>(null);
  const [sectionHint, setSectionHint] = React.useState<NavSectionHint | null>(null);

  // Derive section from URL (synchronous for zero SSR layout shift)
  const urlSection = React.useMemo(() => {
    return getSectionForPath(pathname, searchParams ?? undefined);
  }, [pathname, searchParams]);

  // Keep last known section sticky across detail/edit transitions
  const stickyRef = React.useRef<{ parent: NavEntry; child?: NavEntry } | null>(null);
  if (urlSection) {
    stickyRef.current = urlSection;
  }

  const normalizedHint = React.useMemo(() => {
    if (!sectionHint) return null;
    return typeof sectionHint === "string"
      ? { sectionId: sectionHint }
      : sectionHint;
  }, [sectionHint]);

  const effectiveParent = React.useMemo(() => {
    if (isSettingsMode) return null;
    if (normalizedHint?.sectionId) {
      const parent = NAV_BY_ID.get(normalizedHint.sectionId);
      if (parent) return parent;
    }
    if (urlSection?.parent) return urlSection.parent;
    if (pathname.startsWith("/vouchers/") && stickyRef.current?.parent) {
      return stickyRef.current.parent;
    }
    return null;
  }, [isSettingsMode, normalizedHint, urlSection, pathname]);

  const effectiveChildId = React.useMemo(() => {
    if (normalizedHint?.childId) return normalizedHint.childId;
    if (urlSection?.child) return urlSection.child.id;
    if (pathname.startsWith("/vouchers/") && stickyRef.current?.child) {
      return stickyRef.current.child.id;
    }
    return null;
  }, [normalizedHint, urlSection, pathname]);

  const activeSectionId = effectiveParent?.id ?? null;
  const isSectionSecondary = effectiveParent
    ? resolvePresentation(effectiveParent) === "secondary"
    : false;

  const secondaryCollapsedBySection = React.useMemo(
    () => prefs.secondaryCollapsed ?? {},
    [prefs.secondaryCollapsed],
  );
  const isSecondaryCollapsed = activeSectionId
    ? Boolean(secondaryCollapsedBySection[activeSectionId])
    : false;

  // Secondary sidebar is visible if not in settings, parent is secondary, and not collapsed by user
  const isSecondaryVisible = !isSettingsMode && isSectionSecondary && !isSecondaryCollapsed;

  // Auto-rail: primary turns into rail if settings mode, secondary is visible, or explicit preference
  const isRail = isSettingsMode || isSecondaryVisible || prefs.collapsed;

  // Remember the last non-settings route in sessionStorage so "‹ Settings" returns cleanly
  React.useEffect(() => {
    if (!isSettingsMode && typeof window !== "undefined") {
      try {
        const full = `${window.location.pathname}${window.location.search}`;
        window.sessionStorage.setItem(SHELL_LAST_ROUTE_KEY, full || "/");
      } catch {
        // Ignore storage errors
      }
    }
  }, [isSettingsMode, pathname]);

  // Close mobile drawer on route change
  React.useEffect(() => {
    setMobileDrawerOpen(false);
    setDrilldownSectionId(null);
  }, [pathname]);

  // Fallback sync from localStorage only if cookie was not set yet
  React.useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      if (document.cookie.includes("isp_shell_prefs=")) return;
      const stored = window.localStorage.getItem(SHELL_PREFS_STORAGE_KEY);
      if (!stored) return;
      const parsed = JSON.parse(stored) as Partial<ShellPrefs>;
      if (typeof parsed.collapsed === "boolean") {
        setPrefs((prev) => ({
          collapsed: parsed.collapsed ?? prev.collapsed,
          hideAdvanced: parsed.hideAdvanced ?? prev.hideAdvanced,
          openGroups: {
            business: parsed.openGroups?.business ?? prev.openGroups.business,
            books: parsed.openGroups?.books ?? prev.openGroups.books,
          },
          secondaryCollapsed: parsed.secondaryCollapsed ?? prev.secondaryCollapsed,
        }));
      }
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
      const section = targetSectionId ?? activeSectionId;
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
    [activeSectionId, updatePrefs],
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

  const leaveSettings = React.useCallback(() => {
    let target = "/";
    if (typeof window !== "undefined") {
      try {
        const last = window.sessionStorage.getItem(SHELL_LAST_ROUTE_KEY);
        if (last && !last.startsWith("/settings")) target = last;
      } catch {
        // ignore
      }
    }
    router.push(target);
  }, [router]);

  // Global keyboard shortcuts:
  // `[`: Toggle primary sidebar rail
  // `]`: Toggle secondary sidebar collapse (when in a secondary section)
  // `/`: Open search
  // `Ctrl K`: Open command palette
  // `G H/S/P/I`: Quick section jump
  React.useEffect(() => {
    let gPending = false;
    let gTimer: number | null = null;

    const isEditableTarget = (el: EventTarget | null) => {
      if (!(el instanceof HTMLElement)) return false;
      const tag = el.tagName.toLowerCase();
      return (
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        el.isContentEditable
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

      if (e.key === "/") {
        e.preventDefault();
        setCommandOpen(true);
        return;
      }

      if (e.key === "[" && !isSettingsMode) {
        e.preventDefault();
        toggleCollapsed();
        return;
      }

      if (e.key === "]" && !isSettingsMode && isSectionSecondary && activeSectionId) {
        e.preventDefault();
        toggleSecondary(activeSectionId);
        return;
      }

      const lower = e.key.toLowerCase();
      if (gPending) {
        gPending = false;
        if (gTimer) window.clearTimeout(gTimer);
        if (lower === "h") router.push("/");
        else if (lower === "s") router.push("/vouchers?type=sales");
        else if (lower === "p") router.push("/vouchers?type=purchases");
        else if (lower === "i") router.push("/items");
        return;
      }
      if (lower === "g") {
        gPending = true;
        gTimer = window.setTimeout(() => {
          gPending = false;
        }, 800);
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
    router,
    toggleCollapsed,
    toggleSecondary,
  ]);

  const value = React.useMemo<ShellContextValue>(
    () => ({
      prefs,
      isSettingsMode,
      activeSectionId,
      activeChildId: effectiveChildId,
      activeParentEntry: effectiveParent,
      isSecondaryVisible,
      secondaryCollapsedBySection,
      isRail,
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
      setSectionHint,
      leaveSettings,
    }),
    [
      prefs,
      isSettingsMode,
      activeSectionId,
      effectiveChildId,
      effectiveParent,
      isSecondaryVisible,
      secondaryCollapsedBySection,
      isRail,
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
      setSectionHint,
      leaveSettings,
    ],
  );

  return (
    <ShellContext.Provider value={value}>{children}</ShellContext.Provider>
  );
}

export function useShell(): ShellContextValue {
  const ctx = React.useContext(ShellContext);
  if (!ctx) {
    throw new Error("useShell must be used inside ShellProvider");
  }
  return ctx;
}

/**
 * Hook to declare a section/child hint from dynamic or shared pages (e.g. /vouchers/:id).
 */
export function useNavSectionHint(hint: NavSectionHint | null) {
  const { setSectionHint } = useShell();
  const sectionId = typeof hint === "string" ? hint : hint?.sectionId;
  const childId = typeof hint === "object" ? hint?.childId : undefined;

  React.useEffect(() => {
    if (sectionId) {
      setSectionHint(childId ? { sectionId, childId } : sectionId);
    }
    return () => {
      setSectionHint(null);
    };
  }, [sectionId, childId, setSectionHint]);
}
