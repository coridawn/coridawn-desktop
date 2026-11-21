"use client";

import type {
  NotificationCounts,
  NotificationFeedItem,
} from "@indisoftpro/services/notifications/types";

export interface NotificationStreamPayload {
  counts: NotificationCounts;
  items: NotificationFeedItem[];
}

type Listener = (payload: NotificationStreamPayload) => void;

const listeners = new Set<Listener>();
let sharedEventSource: EventSource | null = null;

export function publishNotificationPayload(
  payload: NotificationStreamPayload,
): void {
  for (const fn of listeners) {
    fn(payload);
  }
}

function ensureStream(): void {
  if (typeof window === "undefined") return;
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

export function subscribeNotificationsStream(listener: Listener): () => void {
  listeners.add(listener);
  ensureStream();

  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && sharedEventSource) {
      sharedEventSource.close();
      sharedEventSource = null;
    }
  };
}
