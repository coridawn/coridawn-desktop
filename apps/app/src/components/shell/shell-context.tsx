"use client";

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  DEFAULT_SHELL_PREFS,
  SHELL_LAST_ROUTE_KEY,
  SHELL_PREFS_STORAGE_KEY,
  writeShellPrefsClient,
  type ShellPrefs,
} from "@/lib/shell-preferences";

export interface ShellContextValue {
  prefs: ShellPrefs;
  /** True when pathname starts with /settings */
  isSettingsMode: boolean;
  /** Effective primary sidebar collapsed state (always true in settings mode on desktop) */
  isRail: boolean;
  /** User's explicit collapsed preference outside settings mode */
  collapsed: boolean;
  hideAdvanced: boolean;
  openGroups: ShellPrefs["openGroups"];
  mobileDrawerOpen: boolean;
  commandOpen: boolean;
  setCollapsed: (next: boolean) => void;
  toggleCollapsed: () => void;
  toggleHideAdvanced: () => void;
  toggleGroup: (group: "business" | "books") => void;
  setMobileDrawerOpen: (open: boolean) => void;
  setCommandOpen: React.Dispatch<React.SetStateAction<boolean>>;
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
  const router = useRouter();
  const isSettingsMode = pathname.startsWith("/settings");

  const [prefs, setPrefs] = React.useState<ShellPrefs>(initialPrefs);
  const [mobileDrawerOpen, setMobileDrawerOpen] = React.useState(false);
  const [commandOpen, setCommandOpen] = React.useState(false);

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

  // Global keyboard shortcuts: `[` to toggle sidebar, `/` to open search, `g h/s/p/i` quick jump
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
  }, [isSettingsMode, router, toggleCollapsed]);

  const value = React.useMemo<ShellContextValue>(
    () => ({
      prefs,
      isSettingsMode,
      isRail: isSettingsMode || prefs.collapsed,
      collapsed: prefs.collapsed,
      hideAdvanced: prefs.hideAdvanced,
      openGroups: prefs.openGroups,
      mobileDrawerOpen,
      commandOpen,
      setCollapsed,
      toggleCollapsed,
      toggleHideAdvanced,
      toggleGroup,
      setMobileDrawerOpen,
      setCommandOpen,
      leaveSettings,
    }),
    [
      prefs,
      isSettingsMode,
      mobileDrawerOpen,
      commandOpen,
      setCollapsed,
      toggleCollapsed,
      toggleHideAdvanced,
      toggleGroup,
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
