"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import {
  MAX_NAV_FAVORITES,
  type NavBadgeCounts,
  type UserNavPreferencesData,
} from "@indisoftpro/services/nav-favorites";
import { toastManager } from "@indisoftpro/ui/components/ui/toast";
import {
  NAV_BY_ID,
  isEntryStarrable,
  isNavFavoritesEnabled,
  normalizeNavPath,
  resolveActiveNav,
  resolveEntryHref,
  type NavIconName,
} from "@/config/nav-manifest";
import {
  listFavoritesAction,
  removeFavoriteAction,
  renameFavoriteAction,
  reorderFavoritesAction,
  toggleFavoriteAction,
  updateUserNavPreferencesAction,
} from "@/lib/nav-favorite-actions";
import type {
  InitialNavFavoritesBundle,
  ResolvedFavorite,
} from "@/lib/nav-favorites";
import { reportCatalogue } from "@/lib/report-catalogue";

export interface RecentVisitItem {
  targetKey: string;
  title: string;
  parentTitle?: string;
  href: string;
  icon: NavIconName;
  visitedAt: number;
}

export interface PageStarCandidate {
  targetKey: string;
  label: string;
  href: string;
  icon: NavIconName;
  parentLabel?: string;
}

export interface FavoritesContextValue {
  /** All resolved favorites (including hidden_simple_mode / missing for manager modal) */
  allFavorites: ResolvedFavorite[];
  /** Visible favorites for the Starred sidebar group (status === "ok") */
  visibleFavorites: ResolvedFavorite[];
  favoritesEnabled: boolean;
  preferences: UserNavPreferencesData;
  badgeCounts: NavBadgeCounts;
  recents: RecentVisitItem[];
  starredManagerOpen: boolean;
  setStarredManagerOpen: (open: boolean) => void;
  shortcutsModalOpen: boolean;
  setShortcutsModalOpen: (open: boolean) => void;
  /** Currently active page's starrable target (if starrable) */
  currentPageCandidate: PageStarCandidate | null;
  isStarred: (targetKey: string) => boolean;
  toggleStar: (input: {
    targetKey: string;
    label?: string;
    href?: string;
    icon?: NavIconName;
    parentLabel?: string;
    customLabel?: string | null;
  }) => Promise<boolean>;
  reorderStars: (orderedTargetKeys: string[]) => Promise<void>;
  renameStar: (
    targetKeyOrId: string,
    customLabel: string | null,
  ) => Promise<void>;
  removeStar: (targetKeyOrId: string) => Promise<void>;
  updatePreferences: (
    patch: Partial<UserNavPreferencesData>,
  ) => Promise<void>;
  refreshFavorites: () => Promise<void>;
  /** Polite screen-reader live announcement string */
  liveAnnouncement: string;
  announce: (msg: string) => void;
}

const DEFAULT_BUNDLE: InitialNavFavoritesBundle = {
  favorites: [],
  preferences: {
    gotoShortcutsEnabled: true,
    dismissedFirstStarNudge: false,
    dismissedShortcutNudge: false,
  },
  badgeCounts: {
    poNeedsMyApproval: 0,
    draftCount: 0,
  },
};

const FavoritesContext = React.createContext<FavoritesContextValue | null>(
  null,
);

const MAX_RECENTS = 8;

function getRecentsStorageKey(companyId?: string, userId?: string): string {
  return `isp_nav_recents_v1:${companyId || "anon"}:${userId || "anon"}`;
}

function getNavCountStorageKey(companyId?: string, userId?: string): string {
  return `isp_nav_visit_count_v1:${companyId || "anon"}:${userId || "anon"}`;
}

export function resolvePageStarCandidate(
  pathname: string,
): PageStarCandidate | null {
  const norm = normalizeNavPath(pathname);

  // 1. Check /reports/<slug>
  if (norm.startsWith("/reports/")) {
    const slug = norm.slice("/reports/".length).split("/")[0];
    if (slug) {
      const def = reportCatalogue.find((r) => r.id === slug);
      if (def) {
        return {
          targetKey: `report:${def.id}`,
          label: def.name,
          href: def.href ?? `/reports/${def.id}`,
          icon: "reports",
          parentLabel: "Reports",
        };
      }
    }
  }

  // 2. Check resolveActiveNav(pathname)
  const active = resolveActiveNav(norm);
  if (!active) return null;
  const entryId = active.childId ?? active.parentId;
  const entry = NAV_BY_ID.get(entryId);
  if (!entry || !isEntryStarrable(entry)) return null;
  const parent = entry.parentId ? NAV_BY_ID.get(entry.parentId) : undefined;

  return {
    targetKey: `nav:${entry.id}`,
    label: entry.title,
    href: resolveEntryHref(entry),
    icon: entry.icon,
    parentLabel: parent?.title,
  };
}

export function FavoritesProvider({
  initialBundle = DEFAULT_BUNDLE,
  companyId,
  userId,
  hideAdvanced = false,
  children,
}: {
  initialBundle?: InitialNavFavoritesBundle;
  companyId?: string;
  userId?: string;
  hideAdvanced?: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname() || "/";
  const favoritesEnabled = isNavFavoritesEnabled();

  const [rawFavorites, setRawFavorites] = React.useState<ResolvedFavorite[]>(
    initialBundle.favorites,
  );
  const [preferences, setPreferences] = React.useState<UserNavPreferencesData>(
    initialBundle.preferences,
  );
  const [badgeCounts, setBadgeCounts] = React.useState<NavBadgeCounts>(
    initialBundle.badgeCounts,
  );
  const [recents, setRecents] = React.useState<RecentVisitItem[]>([]);
  const [starredManagerOpen, setStarredManagerOpen] = React.useState(false);
  const [shortcutsModalOpen, setShortcutsModalOpen] = React.useState(false);
  const [liveAnnouncement, setLiveAnnouncement] = React.useState("");

  const announce = React.useCallback((msg: string) => {
    setLiveAnnouncement(msg);
  }, []);

  // Recompute status dynamically when Simple mode (hideAdvanced) flips on the client
  const allFavorites = React.useMemo<ResolvedFavorite[]>(() => {
    return rawFavorites.map((fav) => {
      if (fav.targetType === "nav" && fav.targetKey.startsWith("nav:")) {
        const entryId = fav.targetKey.slice(4);
        const entry = NAV_BY_ID.get(entryId);
        if (entry) {
          if (hideAdvanced && entry.advanced) {
            return { ...fav, status: "hidden_simple_mode" };
          }
          if (fav.status === "hidden_simple_mode" && !hideAdvanced) {
            return { ...fav, status: "ok" };
          }
        }
      }
      return fav;
    });
  }, [rawFavorites, hideAdvanced]);

  const visibleFavorites = React.useMemo(
    () => allFavorites.filter((f) => f.status === "ok"),
    [allFavorites],
  );

  const currentPageCandidate = React.useMemo(
    () => resolvePageStarCandidate(pathname),
    [pathname],
  );

  const starredKeysSet = React.useMemo(
    () => new Set(allFavorites.map((f) => f.targetKey)),
    [allFavorites],
  );

  const isStarred = React.useCallback(
    (targetKey: string) => starredKeysSet.has(targetKey),
    [starredKeysSet],
  );

  const refreshFavorites = React.useCallback(async () => {
    if (!favoritesEnabled) return;
    const res = await listFavoritesAction({ hideAdvanced });
    if (res.ok) {
      setRawFavorites(res.data.favorites);
      setPreferences(res.data.preferences);
      setBadgeCounts(res.data.badgeCounts);
    }
  }, [favoritesEnabled, hideAdvanced]);

  // Refetch on window focus so multi-tab edits stay in sync (Part B §B2.2)
  React.useEffect(() => {
    if (typeof window === "undefined" || !favoritesEnabled) return;
    const onFocus = () => {
      void refreshFavorites();
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [favoritesEnabled, refreshFavorites]);

  // Load & record recents in localStorage ring buffer (last 8 per tenant+user, Part B §B7.3)
  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const storageKey = getRecentsStorageKey(companyId, userId);
    let currentList: RecentVisitItem[] = [];
    try {
      const stored = window.localStorage.getItem(storageKey);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) currentList = parsed;
      }
    } catch {
      // ignore
    }

    const candidate = resolvePageStarCandidate(pathname);
    if (candidate) {
      const nextItem: RecentVisitItem = {
        targetKey: candidate.targetKey,
        title: candidate.label,
        parentTitle: candidate.parentLabel,
        href: candidate.href,
        icon: candidate.icon,
        visitedAt: Date.now(),
      };
      const deduplicated = [
        nextItem,
        ...currentList.filter((item) => item.targetKey !== candidate.targetKey),
      ].slice(0, MAX_RECENTS);
      setRecents(deduplicated);
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(deduplicated));
      } catch {
        // ignore
      }

      // Onboarding nudge #2: after 10th navigation in a session, show one-time ? toast
      try {
        const countKey = getNavCountStorageKey(companyId, userId);
        const count = Number(window.sessionStorage.getItem(countKey) || "0") + 1;
        window.sessionStorage.setItem(countKey, String(count));
        if (count === 10 && !preferences.dismissedShortcutNudge) {
          toastManager.add({
            title: "Tip: press ? to see keyboard shortcuts.",
            type: "info",
          });
          setPreferences((prev) => ({ ...prev, dismissedShortcutNudge: true }));
          void updateUserNavPreferencesAction({ dismissedShortcutNudge: true });
        }
      } catch {
        // ignore
      }
    } else {
      setRecents(currentList);
    }
  }, [pathname, companyId, userId, preferences.dismissedShortcutNudge]);

  const toggleStar = React.useCallback(
    async (input: {
      targetKey: string;
      label?: string;
      href?: string;
      icon?: NavIconName;
      parentLabel?: string;
      customLabel?: string | null;
    }): Promise<boolean> => {
      if (!favoritesEnabled) return false;
      const previous = rawFavorites;
      const currentlyStarred = previous.some(
        (f) => f.targetKey === input.targetKey,
      );

      if (!currentlyStarred && previous.length >= MAX_NAV_FAVORITES) {
        toastManager.add({
          title: `You can star up to ${MAX_NAV_FAVORITES} items. Remove one to add another.`,
          type: "warning",
        });
        return false;
      }

      const displayLabel =
        input.customLabel || input.label || input.targetKey.split(":").pop() || "Page";

      // Optimistic update
      if (currentlyStarred) {
        const filtered = previous
          .filter((f) => f.targetKey !== input.targetKey)
          .map((f, idx) => ({ ...f, position: idx }));
        setRawFavorites(filtered);
        announce(`Removed ${displayLabel} from Starred`);
      } else {
        const targetType = (input.targetKey.split(":")[0] ||
          "nav") as ResolvedFavorite["targetType"];
        const optimisticRow: ResolvedFavorite = {
          id: `optimistic-${Date.now()}`,
          targetType,
          targetKey: input.targetKey,
          label: displayLabel,
          defaultLabel: input.label || displayLabel,
          customLabel: input.customLabel ?? null,
          href: input.href || pathname,
          icon: input.icon || "file-text",
          parentLabel: input.parentLabel,
          position: previous.length,
          status: "ok",
        };
        setRawFavorites([...previous, optimisticRow]);
        announce(`Added ${displayLabel} to Starred`);
      }

      const res = await toggleFavoriteAction({
        targetKey: input.targetKey,
        customLabel: input.customLabel,
        hideAdvanced,
      });

      if (!res.ok) {
        setRawFavorites(previous);
        toastManager.add({
          title: res.error,
          type: "error",
        });
        return currentlyStarred;
      }

      setRawFavorites(res.data.favorites);
      return res.data.starred;
    },
    [favoritesEnabled, rawFavorites, pathname, hideAdvanced, announce],
  );

  const reorderStars = React.useCallback(
    async (orderedTargetKeys: string[]) => {
      const previous = rawFavorites;
      const byKey = new Map(previous.map((f) => [f.targetKey, f]));
      const next: ResolvedFavorite[] = [];
      const seen = new Set<string>();

      for (const key of orderedTargetKeys) {
        const item = byKey.get(key);
        if (item && !seen.has(key)) {
          seen.add(key);
          next.push({ ...item, position: next.length });
        }
      }
      for (const item of previous) {
        if (!seen.has(item.targetKey)) {
          seen.add(item.targetKey);
          next.push({ ...item, position: next.length });
        }
      }
      setRawFavorites(next);

      const res = await reorderFavoritesAction(orderedTargetKeys, {
        hideAdvanced,
      });
      if (!res.ok) {
        setRawFavorites(previous);
        toastManager.add({
          title: res.error,
          type: "error",
        });
        return;
      }
      setRawFavorites(res.data);
    },
    [rawFavorites, hideAdvanced],
  );

  const renameStar = React.useCallback(
    async (targetKeyOrId: string, customLabel: string | null) => {
      const previous = rawFavorites;
      const trimmed = customLabel?.trim() || null;
      setRawFavorites((prev) =>
        prev.map((f) =>
          f.targetKey === targetKeyOrId || f.id === targetKeyOrId
            ? {
                ...f,
                customLabel: trimmed,
                label: trimmed || f.defaultLabel,
              }
            : f,
        ),
      );

      const res = await renameFavoriteAction(targetKeyOrId, trimmed, {
        hideAdvanced,
      });
      if (!res.ok) {
        setRawFavorites(previous);
        toastManager.add({
          title: res.error,
          type: "error",
        });
        return;
      }
      setRawFavorites(res.data);
    },
    [rawFavorites, hideAdvanced],
  );

  const removeStar = React.useCallback(
    async (targetKeyOrId: string) => {
      const previous = rawFavorites;
      const target = previous.find(
        (f) => f.targetKey === targetKeyOrId || f.id === targetKeyOrId,
      );
      setRawFavorites((prev) =>
        prev
          .filter(
            (f) => f.targetKey !== targetKeyOrId && f.id !== targetKeyOrId,
          )
          .map((f, idx) => ({ ...f, position: idx })),
      );
      if (target) {
        announce(`Removed ${target.label} from Starred`);
      }

      const res = await removeFavoriteAction(targetKeyOrId, { hideAdvanced });
      if (!res.ok) {
        setRawFavorites(previous);
        toastManager.add({
          title: res.error,
          type: "error",
        });
        return;
      }
      setRawFavorites(res.data);
    },
    [rawFavorites, hideAdvanced, announce],
  );

  const updatePreferences = React.useCallback(
    async (patch: Partial<UserNavPreferencesData>) => {
      const previous = preferences;
      setPreferences((prev) => ({ ...prev, ...patch }));
      const res = await updateUserNavPreferencesAction(patch);
      if (!res.ok) {
        setPreferences(previous);
        toastManager.add({
          title: res.error,
          type: "error",
        });
        return;
      }
      setPreferences(res.data);
    },
    [preferences],
  );

  // Global keyboard shortcut: Alt+Shift+S stars/unstars the current page (Part B §B3.3)
  React.useEffect(() => {
    if (!favoritesEnabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && e.shiftKey && e.key.toLowerCase() === "s") {
        if (!currentPageCandidate) return;
        e.preventDefault();
        void toggleStar({
          targetKey: currentPageCandidate.targetKey,
          label: currentPageCandidate.label,
          href: currentPageCandidate.href,
          icon: currentPageCandidate.icon,
          parentLabel: currentPageCandidate.parentLabel,
        });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [favoritesEnabled, currentPageCandidate, toggleStar]);

  const value = React.useMemo<FavoritesContextValue>(
    () => ({
      allFavorites,
      visibleFavorites,
      favoritesEnabled,
      preferences,
      badgeCounts,
      recents,
      starredManagerOpen,
      setStarredManagerOpen,
      shortcutsModalOpen,
      setShortcutsModalOpen,
      currentPageCandidate,
      isStarred,
      toggleStar,
      reorderStars,
      renameStar,
      removeStar,
      updatePreferences,
      refreshFavorites,
      liveAnnouncement,
      announce,
    }),
    [
      allFavorites,
      visibleFavorites,
      favoritesEnabled,
      preferences,
      badgeCounts,
      recents,
      starredManagerOpen,
      shortcutsModalOpen,
      currentPageCandidate,
      isStarred,
      toggleStar,
      reorderStars,
      renameStar,
      removeStar,
      updatePreferences,
      refreshFavorites,
      liveAnnouncement,
      announce,
    ],
  );

  return (
    <FavoritesContext.Provider value={value}>
      {children}
      {/* Screen-reader live region for Starred add/remove/reorder announcements */}
      <div aria-live="polite" aria-atomic="true" className="sr-only">
        {liveAnnouncement}
      </div>
    </FavoritesContext.Provider>
  );
}

export function useFavorites(): FavoritesContextValue {
  const ctx = React.useContext(FavoritesContext);
  if (!ctx) {
    throw new Error("useFavorites must be used inside FavoritesProvider");
  }
  return ctx;
}

export function useOptionalFavorites(): FavoritesContextValue | null {
  return React.useContext(FavoritesContext);
}
