"use client";

/**
 * Server-side data fetching hook for DataGrid.
 * Handles cursor pagination, infinite scroll, and query compilation.
 */

import { useState, useCallback, useEffect, useRef } from "react";
import type {
  GridQuery,
  GridResult,
  FilterClause,
  SortItem,
  GroupResult,
} from "../types";

export interface UseServerSideOptions<TData> {
  /** Fetch function */
  fetchData: (query: GridQuery) => Promise<GridResult<TData>>;
  /** Entity name */
  entity: string;
  /** View name */
  view?: string;
  /** Initial page size */
  pageSize?: number;
  /** Initial filters */
  initialFilters?: FilterClause[];
  /** Initial sort */
  initialSort?: SortItem[];
  /** Initial group */
  initialGroup?: string[];
  /** Initial search */
  initialSearch?: string;
  /** Enabled columns */
  enabledColumns?: string[];
  /** Whether to auto-fetch on mount */
  autoFetch?: boolean;
}

export interface UseServerSideResult<TData> {
  /** Current data rows */
  data: TData[];
  /** Loading state */
  loading: boolean;
  /** Error message */
  error: string | null;
  /** Total row count (exact or estimated) */
  total: number;
  /** Whether total is estimated */
  totalEstimated: boolean;
  /** Aggregates */
  aggregates: Record<string, unknown>;
  /** Group results */
  groups: GroupResult[];
  /** Current page index */
  pageIndex: number;
  /** Page size */
  pageSize: number;
  /** Next cursor for pagination */
  nextCursor: string | null;
  /** Whether there are more pages */
  hasMore: boolean;
  /** Current filters */
  filters: FilterClause[];
  /** Current sort */
  sort: SortItem[];
  /** Current group */
  group: string[];
  /** Current search */
  search: string;
  /** Current columns */
  columns: string[];
  /** Fetch next page */
  fetchNextPage: () => Promise<void>;
  /** Fetch previous page (not supported with cursor) */
  fetchPreviousPage: () => Promise<void>;
  /** Go to first page */
  fetchFirstPage: () => Promise<void>;
  /** Refresh current page */
  refresh: () => Promise<void>;
  /** Set filters */
  setFilters: (filters: FilterClause[]) => void;
  /** Set sort */
  setSort: (sort: SortItem[]) => void;
  /** Set group */
  setGroup: (group: string[]) => void;
  /** Set search */
  setSearch: (search: string) => void;
  /** Set columns */
  setColumns: (columns: string[]) => void;
  /** Set page size */
  setPageSize: (pageSize: number) => void;
  /** Retry failed fetch */
  retry: () => Promise<void>;
}

export function useServerSide<TData>({
  fetchData,
  entity,
  view,
  pageSize = 50,
  initialFilters = [],
  initialSort = [],
  initialGroup = [],
  initialSearch = "",
  enabledColumns = [],
  autoFetch = true,
}: UseServerSideOptions<TData>): UseServerSideResult<TData> {
  const [data, setData] = useState<TData[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [total, setTotal] = useState(0);
  const [totalEstimated, setTotalEstimated] = useState(false);
  const [aggregates, setAggregates] = useState<Record<string, unknown>>({});
  const [groups, setGroups] = useState<GroupResult[]>([]);
  const [pageIndex, setPageIndex] = useState(0);
  const [currentPageSize, setCurrentPageSize] = useState(pageSize);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [filters, setFilters] = useState<FilterClause[]>(initialFilters);
  const [sort, setSort] = useState<SortItem[]>(initialSort);
  const [group, setGroup] = useState<string[]>(initialGroup);
  const [search, setSearch] = useState(initialSearch);
  const [columns, setColumns] = useState<string[]>(enabledColumns);

  const isFetchingRef = useRef(false);
  const abortControllerRef = useRef<AbortController | null>(null);

  const buildQuery = useCallback(
    (
      cursor: string | null = null,
      limit: number = currentPageSize,
    ): GridQuery => ({
      entity,
      view,
      filters,
      sort,
      group,
      search,
      columns,
      cursor,
      limit,
    }),
    [entity, view, filters, sort, group, search, columns, currentPageSize],
  );

  const executeFetch = useCallback(
    async (query: GridQuery, isAppend = false) => {
      // Cancel previous request
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }

      abortControllerRef.current = new AbortController();
      isFetchingRef.current = true;
      setLoading(true);
      setError(null);

      try {
        const result = await fetchData(query);

        if (abortControllerRef.current.signal.aborted) return;

        if (isAppend) {
          setData((prev) => [...prev, ...result.rows]);
        } else {
          setData(result.rows);
        }

        setTotal(result.total);
        setTotalEstimated(result.totalEstimated);
        setAggregates(result.aggregates);
        setGroups(result.groups);
        setNextCursor(result.nextCursor);
      } catch (err) {
        if (abortControllerRef.current.signal.aborted) return;

        const errorMessage =
          err instanceof Error ? err.message : "Failed to fetch data";
        setError(errorMessage);
      } finally {
        if (!abortControllerRef.current?.signal.aborted) {
          isFetchingRef.current = false;
          setLoading(false);
        }
      }
    },
    [fetchData],
  );

  const fetchFirstPage = useCallback(async () => {
    setPageIndex(0);
    const query = buildQuery(null, currentPageSize);
    await executeFetch(query, false);
  }, [buildQuery, currentPageSize, executeFetch]);

  const fetchNextPage = useCallback(async () => {
    if (!nextCursor || isFetchingRef.current) return;

    const query = buildQuery(nextCursor, currentPageSize);
    await executeFetch(query, true);
    setPageIndex((prev) => prev + 1);
  }, [nextCursor, buildQuery, currentPageSize, executeFetch]);

  const fetchPreviousPage = useCallback(async () => {
    // Cursor pagination doesn't support previous page easily
    // Would need to store previous cursors or use offset-based for that
    await fetchFirstPage();
  }, [fetchFirstPage]);

  const refresh = useCallback(async () => {
    const query = buildQuery(null, currentPageSize);
    await executeFetch(query, false);
  }, [buildQuery, currentPageSize, executeFetch]);

  const retry = useCallback(async () => {
    await refresh();
  }, [refresh]);

  // Auto-fetch on mount and when query changes
  useEffect(() => {
    if (!autoFetch) return;
    const timer = setTimeout(() => {
      void fetchFirstPage();
    }, 0);
    return () => clearTimeout(timer);
  }, [autoFetch, fetchFirstPage]);

  // Handle page size change
  const handlePageSizeChange = useCallback(
    (newPageSize: number) => {
      setCurrentPageSize(newPageSize);
      setPageIndex(0);
      const query = buildQuery(null, newPageSize);
      executeFetch(query, false);
    },
    [buildQuery, executeFetch],
  );

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, []);

  return {
    data,
    loading,
    error,
    total,
    totalEstimated,
    aggregates,
    groups,
    pageIndex,
    pageSize: currentPageSize,
    nextCursor,
    hasMore: !!nextCursor,
    filters,
    sort,
    group,
    search,
    columns,
    fetchNextPage,
    fetchPreviousPage,
    fetchFirstPage,
    refresh,
    setFilters,
    setSort,
    setGroup,
    setSearch,
    setColumns,
    setPageSize: handlePageSizeChange,
    retry,
  };
}

// ============================================================================
// Infinite scroll hook for server-side data
// ============================================================================

export interface UseInfiniteScrollOptions<TData> {
  /** Server-side hook result */
  serverSide: UseServerSideResult<TData>;
  /** Scroll container ref */
  containerRef: React.RefObject<HTMLElement | null>;
  /** Threshold in pixels from bottom to trigger fetch */
  threshold?: number;
  /** Whether infinite scroll is enabled */
  enabled?: boolean;
}

export function useInfiniteScroll<TData>({
  serverSide,
  containerRef,
  threshold = 200,
  enabled = true,
}: UseInfiniteScrollOptions<TData>) {
  const observerRef = useRef<IntersectionObserver | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!enabled || !serverSide.hasMore || serverSide.loading) return;

    const container = containerRef.current;
    if (!container) return;

    // Create sentinel element at bottom
    const sentinel = document.createElement("div");
    sentinel.style.height = "1px";
    sentinelRef.current = sentinel;
    container.appendChild(sentinel);

    observerRef.current = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (
          entry &&
          entry.isIntersecting &&
          serverSide.hasMore &&
          !serverSide.loading
        ) {
          serverSide.fetchNextPage();
        }
      },
      {
        root: container,
        rootMargin: `${threshold}px`,
        threshold: 0,
      },
    );

    observerRef.current.observe(sentinel);

    return () => {
      if (observerRef.current) {
        observerRef.current.disconnect();
      }
      if (sentinel.parentNode) {
        sentinel.parentNode.removeChild(sentinel);
      }
    };
  }, [containerRef, serverSide, threshold, enabled]);

  return sentinelRef;
}
