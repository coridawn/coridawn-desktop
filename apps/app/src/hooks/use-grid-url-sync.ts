"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

export interface GridUrlSyncOptions {
  /** Query parameter key for search text (default: `"q"`). */
  searchKey?: string;
  /** Query parameter key for active tab/view (default: `"tab"`). */
  tabKey?: string;
  /** Optional initial tab value when URL param is omitted. */
  defaultTab?: string;
}

/**
 * Lightweight hook synchronizing grid search & active tab/filter state to URL
 * search parameters using `router.replace(..., { scroll: false })`.
 * Preserves shareable filtered views across refreshes without full page jumps.
 */
export function useGridUrlSync(options: GridUrlSyncOptions = {}) {
  const { searchKey = "q", tabKey = "tab", defaultTab = "all" } = options;
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [search, setSearchState] = useState<string>(
    () => searchParams.get(searchKey) ?? "",
  );
  const [tab, setTabState] = useState<string>(
    () => searchParams.get(tabKey) ?? defaultTab,
  );

  useEffect(() => {
    const urlQ = searchParams.get(searchKey) ?? "";
    const urlTab = searchParams.get(tabKey) ?? defaultTab;
    setSearchState((prev) => (prev === urlQ ? prev : urlQ));
    setTabState((prev) => (prev === urlTab ? prev : urlTab));
  }, [searchParams, searchKey, tabKey, defaultTab]);

  const updateParams = useCallback(
    (updates: Record<string, string | null | undefined>) => {
      const next = new URLSearchParams(searchParams.toString());
      for (const [k, v] of Object.entries(updates)) {
        if (v === null || v === undefined || v === "") {
          next.delete(k);
        } else {
          next.set(k, v);
        }
      }
      const qs = next.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  const setSearch = useCallback(
    (nextSearch: string) => {
      setSearchState(nextSearch);
      updateParams({ [searchKey]: nextSearch.trim() || null });
    },
    [searchKey, updateParams],
  );

  const setTab = useCallback(
    (nextTab: string) => {
      setTabState(nextTab);
      updateParams({ [tabKey]: nextTab === defaultTab ? null : nextTab });
    },
    [defaultTab, tabKey, updateParams],
  );

  return {
    search,
    setSearch,
    tab,
    setTab,
    updateParams,
    searchParams,
  };
}
