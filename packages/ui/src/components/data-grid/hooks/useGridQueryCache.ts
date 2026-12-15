"use client";

import * as React from "react";
import type { DataGridCacheConfig, GridQuery, GridResult } from "../types";

interface CacheEntry<TData> {
  result: GridResult<TData>;
  fetchedAt: number;
}

const MAX_CACHE_ENTRIES = 120;
const memoryCache = new Map<string, CacheEntry<unknown>>();
const inflightRequests = new Map<string, Promise<GridResult<unknown>>>();
const resourceListeners = new Map<string, Set<() => void>>();

let broadcastChannel: BroadcastChannel | null = null;
if (typeof window !== "undefined" && "BroadcastChannel" in window) {
  broadcastChannel = new BroadcastChannel("coridawn-grid-cache-v1");
  broadcastChannel.onmessage = (event) => {
    const msg = event.data as { type?: string; prefix?: string } | undefined;
    if (msg?.type === "invalidate" && msg.prefix) {
      notifyListeners(msg.prefix, false);
    }
  };
}

function makeCacheKey(
  tenantKey: string,
  resourceKey: string,
  query: GridQuery,
): string {
  return `${tenantKey}::${resourceKey}::${JSON.stringify(query)}`;
}

function setCacheEntry<TData>(key: string, result: GridResult<TData>) {
  if (memoryCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = memoryCache.keys().next().value;
    if (oldestKey) memoryCache.delete(oldestKey);
  }
  memoryCache.set(key, { result, fetchedAt: Date.now() });
}

function notifyListeners(prefix: string, broadcast = true) {
  // Evict stale entries matching prefix so next mount revalidates immediately
  for (const key of memoryCache.keys()) {
    if (key.includes(prefix)) {
      const entry = memoryCache.get(key);
      if (entry) entry.fetchedAt = 0;
    }
  }
  for (const [listenerKey, set] of resourceListeners.entries()) {
    if (listenerKey.includes(prefix)) {
      set.forEach((fn) => fn());
    }
  }
  if (broadcast && broadcastChannel) {
    broadcastChannel.postMessage({ type: "invalidate", prefix });
  }
}

/**
 * Call after ANY create/update/delete Server Action or mutation
 * (e.g. invalidateGridResource("items") or invalidateGridResource("vouchers"))
 * to instantly refresh all mounted DataGrids across open tabs.
 */
export function invalidateGridResource(
  resourcePrefix: string,
  tenantKey?: string,
) {
  const prefix = tenantKey
    ? `${tenantKey}::${resourcePrefix}`
    : `::${resourcePrefix}`;
  notifyListeners(prefix, true);
}

/** Prefetch next page or saved view into the SWR cache on hover */
export async function prefetchGridQuery<TData>(
  tenantKey: string,
  resourceKey: string,
  query: GridQuery,
  fetcher: (q: GridQuery, signal: AbortSignal) => Promise<GridResult<TData>>,
  staleTimeMs = 15_000,
): Promise<void> {
  const key = makeCacheKey(tenantKey, resourceKey, query);
  const existing = memoryCache.get(key);
  if (existing && Date.now() - existing.fetchedAt < staleTimeMs) return;
  if (inflightRequests.has(key)) return;

  const controller = new AbortController();
  const promise = fetcher(query, controller.signal)
    .then((res) => {
      setCacheEntry(key, res);
      return res;
    })
    .finally(() => {
      inflightRequests.delete(key);
    });
  inflightRequests.set(key, promise as Promise<GridResult<unknown>>);
  await promise.catch(() => {});
}

export function useGridQueryCache<TData>(
  config: DataGridCacheConfig<TData> | undefined,
  query: GridQuery,
) {
  const enabled = Boolean(config);
  const tenantKey = config?.tenantKey ?? "default";
  const resourceKey = config?.resourceKey ?? "default";
  const staleTimeMs = config?.staleTimeMs ?? 15_000;
  const refetchIntervalMs = config?.refetchIntervalMs ?? 30_000;
  const refetchOnWindowFocus = config?.refetchOnWindowFocus ?? true;
  const refetchOnReconnect = config?.refetchOnReconnect ?? true;

  const cacheKey = React.useMemo(
    () => (enabled ? makeCacheKey(tenantKey, resourceKey, query) : ""),
    [enabled, tenantKey, resourceKey, query],
  );

  const initialCached = React.useMemo(() => {
    if (!enabled) return null;
    const hit = memoryCache.get(cacheKey) as CacheEntry<TData> | undefined;
    if (hit) return hit;
    if (config?.initialData) {
      return {
        result: config.initialData,
        fetchedAt: 0,
      } satisfies CacheEntry<TData>;
    }
    return null;
  }, [enabled, cacheKey, config?.initialData]);

  const [result, setResult] = React.useState<GridResult<TData> | null>(
    initialCached?.result ?? null,
  );
  const [isInitialLoading, setIsInitialLoading] = React.useState(
    enabled && !initialCached,
  );
  const [isRevalidating, setIsRevalidating] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = React.useState<number | null>(
    initialCached?.fetchedAt ? initialCached.fetchedAt : null,
  );

  const abortRef = React.useRef<AbortController | null>(null);
  const lastFocusFetchRef = React.useRef<number>(0);

  // Seed initialData into memoryCache outside render so render stays pure
  React.useEffect(() => {
    if (!enabled || !config?.initialData || !cacheKey) return;
    if (!memoryCache.has(cacheKey)) {
      setCacheEntry(cacheKey, config.initialData);
      setLastUpdatedAt(Date.now());
    }
  }, [enabled, cacheKey, config?.initialData]);

  const runFetch = React.useCallback(
    async (opts?: { force?: boolean; silent?: boolean }) => {
      if (!config) return;
      const existing = memoryCache.get(cacheKey) as
        | CacheEntry<TData>
        | undefined;
      const isFresh =
        existing &&
        !opts?.force &&
        Date.now() - existing.fetchedAt < staleTimeMs;

      if (existing) {
        setResult(existing.result);
        setIsInitialLoading(false);
        setLastUpdatedAt(existing.fetchedAt);
        if (isFresh) return;
      }

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      if (existing || opts?.silent || config.initialData) {
        setIsRevalidating(true);
      } else {
        setIsInitialLoading(true);
      }
      setError(null);

      try {
        let promise = inflightRequests.get(cacheKey) as
          | Promise<GridResult<TData>>
          | undefined;
        if (!promise) {
          promise = config.fetcher(query, controller.signal);
          inflightRequests.set(
            cacheKey,
            promise as Promise<GridResult<unknown>>,
          );
        }
        const fresh = await promise;
        if (controller.signal.aborted) return;
        setCacheEntry(cacheKey, fresh);
        setResult(fresh);
        setLastUpdatedAt(Date.now());
        setError(null);
      } catch (err) {
        if (controller.signal.aborted) return;
        setError(
          err instanceof Error ? err.message : "Failed to load records",
        );
      } finally {
        inflightRequests.delete(cacheKey);
        if (!controller.signal.aborted) {
          setIsInitialLoading(false);
          setIsRevalidating(false);
        }
      }
    },
    [config, cacheKey, query, staleTimeMs],
  );

  // Trigger instant cache read + background SWR revalidation on query change
  React.useEffect(() => {
    if (!enabled) return;
    void runFetch();
    return () => {
      abortRef.current?.abort();
    };
  }, [enabled, runFetch]);

  // Subscribe to cross-tab & mutation invalidations
  React.useEffect(() => {
    if (!enabled) return;
    const listenerKey = `${tenantKey}::${resourceKey}`;
    let set = resourceListeners.get(listenerKey);
    if (!set) {
      set = new Set();
      resourceListeners.set(listenerKey, set);
    }
    const onInvalidate = () => void runFetch({ force: true, silent: true });
    set.add(onInvalidate);
    return () => {
      set?.delete(onInvalidate);
      if (set?.size === 0) resourceListeners.delete(listenerKey);
    };
  }, [enabled, tenantKey, resourceKey, runFetch]);

  // Auto-refetch interval (automatically paused while tab is hidden)
  React.useEffect(() => {
    if (!enabled || !refetchIntervalMs || refetchIntervalMs < 5_000) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible" && navigator.onLine) {
        void runFetch({ force: true, silent: true });
      }
    }, refetchIntervalMs);
    return () => window.clearInterval(timer);
  }, [enabled, refetchIntervalMs, runFetch]);

  // Auto-refetch on window focus / visibility return (throttled to 5s) + network reconnect
  React.useEffect(() => {
    if (!enabled) return;
    const handleFocus = () => {
      if (!refetchOnWindowFocus || document.visibilityState !== "visible") return;
      const now = Date.now();
      if (now - lastFocusFetchRef.current < 5_000) return;
      lastFocusFetchRef.current = now;
      void runFetch({ silent: true });
    };
    const handleOnline = () => {
      if (refetchOnReconnect) void runFetch({ force: true, silent: true });
    };
    document.addEventListener("visibilitychange", handleFocus);
    window.addEventListener("focus", handleFocus);
    window.addEventListener("online", handleOnline);
    return () => {
      document.removeEventListener("visibilitychange", handleFocus);
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("online", handleOnline);
    };
  }, [enabled, refetchOnWindowFocus, refetchOnReconnect, runFetch]);

  const mutateLocal = React.useCallback(
    (updater: (prev: TData[]) => TData[]) => {
      setResult((prev) => {
        if (!prev) return prev;
        const next: GridResult<TData> = { ...prev, rows: updater(prev.rows) };
        if (cacheKey) setCacheEntry(cacheKey, next);
        return next;
      });
    },
    [cacheKey],
  );

  return {
    data: result?.rows ?? [],
    total: result?.total ?? 0,
    totalEstimated: result?.totalEstimated ?? false,
    isInitialLoading,
    isRevalidating,
    error,
    lastUpdatedAt,
    refresh: () => runFetch({ force: true, silent: true }),
    mutateLocal,
  };
}
