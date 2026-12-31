"use client";

import type {
  NotificationCounts,
  NotificationFeedItem,
} from "@coridawn/services/notifications/types";

export interface NotificationStreamPayload {
  counts: NotificationCounts;
  items: NotificationFeedItem[];
}

type Listener = (payload: NotificationStreamPayload) => void;

const listeners = new Set<Listener>();
let sharedEventSource: EventSource | null = null;
let visibilityBound = false;

export function publishNotificationPayload(
  payload: NotificationStreamPayload,
): void {
  for (const fn of listeners) {
    fn(payload);
  }
}

function closeStream(): void {
  if (sharedEventSource) {
    sharedEventSource.close();
    sharedEventSource = null;
  }
}

function ensureStream(): void {
  if (typeof window === "undefined") return;
  if (typeof document !== "undefined" && document.hidden) return;
  if (sharedEventSource) return;

  try {
    const es = new EventSource("/api/notifications/stream");
    sharedEventSource = es;

    es.addEventListener("notifications", (evt) => {
      try {
        const parsed = JSON.parse(
          (evt as MessageEvent).data,
        ) as NotificationStreamPayload;
        publishNotificationPayload(parsed);
      } catch {
        // Ignore malformed SSE event payload
      }
    });

    es.onerror = () => {
      // Allow native EventSource retry interval to reconnect silently
    };
  } catch {
    sharedEventSource = null;
  }
}

function handleVisibilityChange(): void {
  if (typeof document === "undefined") return;
  if (document.hidden) {
    closeStream();
    return;
  }
  if (listeners.size > 0) {
    ensureStream();
  }
}

export function subscribeNotificationsStream(listener: Listener): () => void {
  listeners.add(listener);
  if (typeof document !== "undefined" && !visibilityBound) {
    document.addEventListener("visibilitychange", handleVisibilityChange);
    visibilityBound = true;
  }
  ensureStream();

  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      closeStream();
      if (typeof document !== "undefined" && visibilityBound) {
        document.removeEventListener(
          "visibilitychange",
          handleVisibilityChange,
        );
        visibilityBound = false;
      }
    }
  };
}
