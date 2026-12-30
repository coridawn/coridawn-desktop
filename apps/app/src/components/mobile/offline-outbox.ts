"use client";

import * as React from "react";

export type OutboxItemStatus = "pending" | "syncing" | "failed" | "synced";

export interface OutboxItem<TPayload = Record<string, unknown>> {
  idempotencyKey: string;
  entityType: string;
  payload: TPayload;
  status: OutboxItemStatus;
  attempts: number;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
}

export const OFFLINE_OUTBOX_STORAGE_KEY = "coridawn_offline_outbox_v1";

/**
 * Generates a deterministic idempotency key for an offline mutation.
 * Falls back to a timestamp + counter token if `crypto.randomUUID` is unavailable.
 */
let fallbackCounter = 0;
export function createIdempotencyKey(prefix = "scan"): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  fallbackCounter += 1;
  return `${prefix}_${Date.now()}_${fallbackCounter}`;
}

export function readOutboxFromStorage(): OutboxItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(OFFLINE_OUTBOX_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is OutboxItem =>
        Boolean(item) &&
        typeof item === "object" &&
        typeof (item as OutboxItem).idempotencyKey === "string" &&
        typeof (item as OutboxItem).entityType === "string",
    );
  } catch {
    return [];
  }
}

export function writeOutboxToStorage(items: OutboxItem[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      OFFLINE_OUTBOX_STORAGE_KEY,
      JSON.stringify(items),
    );
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

/**
 * Pure reducer helpers (exported for unit tests).
 */
export function enqueueOutboxItem(
  items: OutboxItem[],
  entry: {
    idempotencyKey?: string;
    entityType: string;
    payload: Record<string, unknown>;
    nowIso?: string;
  },
): OutboxItem[] {
  const key = entry.idempotencyKey ?? createIdempotencyKey(entry.entityType);
  if (items.some((item) => item.idempotencyKey === key)) {
    return items;
  }
  const ts = entry.nowIso ?? new Date().toISOString();
  return [
    ...items,
    {
      idempotencyKey: key,
      entityType: entry.entityType,
      payload: entry.payload,
      status: "pending",
      attempts: 0,
      lastError: null,
      createdAt: ts,
      updatedAt: ts,
    },
  ];
}

export function updateOutboxItemStatus(
  items: OutboxItem[],
  idempotencyKey: string,
  status: OutboxItemStatus,
  errorMessage: string | null = null,
  nowIso?: string,
): OutboxItem[] {
  const ts = nowIso ?? new Date().toISOString();
  return items.map((item) => {
    if (item.idempotencyKey !== idempotencyKey) return item;
    return {
      ...item,
      status,
      attempts: status === "syncing" ? item.attempts + 1 : item.attempts,
      lastError: errorMessage,
      updatedAt: ts,
    };
  });
}

export function pruneSyncedOutboxItems(items: OutboxItem[]): OutboxItem[] {
  return items.filter((item) => item.status !== "synced");
}

export function summarizeOutbox(items: OutboxItem[]): {
  pendingCount: number;
  syncingCount: number;
  failedCount: number;
  totalQueued: number;
} {
  let pendingCount = 0;
  let syncingCount = 0;
  let failedCount = 0;
  for (const item of items) {
    if (item.status === "pending") pendingCount += 1;
    else if (item.status === "syncing") syncingCount += 1;
    else if (item.status === "failed") failedCount += 1;
  }
  return {
    pendingCount,
    syncingCount,
    failedCount,
    totalQueued: pendingCount + syncingCount + failedCount,
  };
}

export type OutboxSender = (
  item: OutboxItem,
) => Promise<{ ok: boolean; error?: string }>;

export interface UseOfflineOutboxResult {
  isOnline: boolean;
  items: OutboxItem[];
  pendingCount: number;
  syncingCount: number;
  failedCount: number;
  totalQueued: number;
  isSyncing: boolean;
  enqueue: (entry: {
    idempotencyKey?: string;
    entityType: string;
    payload: Record<string, unknown>;
  }) => OutboxItem;
  remove: (idempotencyKey: string) => void;
  clearSynced: () => void;
  retryAll: (sender?: OutboxSender) => Promise<void>;
  syncNow: (sender?: OutboxSender) => Promise<void>;
}

const defaultOutboxSender: OutboxSender = async () => ({
  ok: true,
});

export function useOfflineOutbox(
  sender: OutboxSender = defaultOutboxSender,
): UseOfflineOutboxResult {
  const [isOnline, setIsOnline] = React.useState(true);
  const [items, setItems] = React.useState<OutboxItem[]>([]);
  const [isSyncing, setIsSyncing] = React.useState(false);

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    setIsOnline(window.navigator.onLine);
    setItems(readOutboxFromStorage());

    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  const persist = React.useCallback(
    (updater: (prev: OutboxItem[]) => OutboxItem[]) => {
      setItems((prev) => {
        const next = updater(prev);
        writeOutboxToStorage(next);
        return next;
      });
    },
    [],
  );

  const enqueue = React.useCallback(
    (entry: {
      idempotencyKey?: string;
      entityType: string;
      payload: Record<string, unknown>;
    }) => {
      const key =
        entry.idempotencyKey ?? createIdempotencyKey(entry.entityType);
      const ts = new Date().toISOString();
      const created: OutboxItem = {
        idempotencyKey: key,
        entityType: entry.entityType,
        payload: entry.payload,
        status: "pending",
        attempts: 0,
        lastError: null,
        createdAt: ts,
        updatedAt: ts,
      };
      persist((prev) =>
        enqueueOutboxItem(prev, {
          idempotencyKey: key,
          entityType: entry.entityType,
          payload: entry.payload,
          nowIso: ts,
        }),
      );
      return created;
    },
    [persist],
  );

  const remove = React.useCallback(
    (idempotencyKey: string) => {
      persist((prev) =>
        prev.filter((item) => item.idempotencyKey !== idempotencyKey),
      );
    },
    [persist],
  );

  const clearSynced = React.useCallback(() => {
    persist((prev) => pruneSyncedOutboxItems(prev));
  }, [persist]);

  const syncNow = React.useCallback(
    async (customSender?: OutboxSender) => {
      if (isSyncing) return;
      const dispatch = customSender ?? sender;
      const queue = readOutboxFromStorage().filter(
        (item) => item.status === "pending" || item.status === "failed",
      );
      if (queue.length === 0) return;

      setIsSyncing(true);
      try {
        for (const entry of queue) {
          persist((prev) =>
            updateOutboxItemStatus(prev, entry.idempotencyKey, "syncing"),
          );
          try {
            const result = await dispatch(entry);
            if (result.ok) {
              persist((prev) =>
                updateOutboxItemStatus(prev, entry.idempotencyKey, "synced"),
              );
            } else {
              persist((prev) =>
                updateOutboxItemStatus(
                  prev,
                  entry.idempotencyKey,
                  "failed",
                  result.error ?? "Sync failed",
                ),
              );
            }
          } catch (err) {
            const message =
              err instanceof Error ? err.message : "Network request failed";
            persist((prev) =>
              updateOutboxItemStatus(
                prev,
                entry.idempotencyKey,
                "failed",
                message,
              ),
            );
          }
        }
      } finally {
        setIsSyncing(false);
      }
    },
    [isSyncing, persist, sender],
  );

  const retryAll = React.useCallback(
    async (customSender?: OutboxSender) => {
      await syncNow(customSender);
    },
    [syncNow],
  );

  React.useEffect(() => {
    if (isOnline && items.some((item) => item.status === "pending")) {
      void syncNow();
    }
  }, [isOnline, items, syncNow]);

  const summary = React.useMemo(() => summarizeOutbox(items), [items]);

  return {
    isOnline,
    items,
    ...summary,
    isSyncing,
    enqueue,
    remove,
    clearSynced,
    retryAll,
    syncNow,
  };
}
