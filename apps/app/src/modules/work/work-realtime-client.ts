"use client";

import type { WorkTaskEventDto } from "@coridawn/contracts";

export interface WorkStreamMessage {
  type: "work_events" | "work_sync";
  seq: number;
  events: WorkTaskEventDto[];
  emittedAt: string;
}

type Listener = (msg: WorkStreamMessage) => void;

const listeners = new Set<Listener>();
let sharedSource: EventSource | null = null;
let lastSeq = 0;
let visibilityBound = false;

function closeEventSource() {
  if (sharedSource) {
    sharedSource.close();
    sharedSource = null;
  }
}

function attachEventSource() {
  if (typeof window === "undefined") return;
  if (typeof document !== "undefined" && document.hidden) return;
  if (sharedSource) return;

  const url =
    lastSeq > 0
      ? `/api/work/stream?lastEventId=${lastSeq}`
      : "/api/work/stream";
  const es = new EventSource(url);
  sharedSource = es;

  es.addEventListener("work_update", (evt) => {
    try {
      const me = evt as MessageEvent<string>;
      const parsed = JSON.parse(me.data) as WorkStreamMessage;
      if (typeof parsed.seq === "number" && parsed.seq > lastSeq) {
        lastSeq = parsed.seq;
      }
      for (const fn of listeners) {
        fn(parsed);
      }
    } catch {
      // Ignore malformed SSE event payload
    }
  });

  es.onerror = () => {
    // Allow browser native retry on transient errors
  };
}

function handleVisibilityChange() {
  if (typeof document === "undefined") return;
  if (document.hidden) {
    closeEventSource();
    return;
  }
  if (listeners.size > 0) {
    attachEventSource();
  }
}

export function subscribeWorkRealtime(listener: Listener): () => void {
  listeners.add(listener);
  if (typeof document !== "undefined" && !visibilityBound) {
    document.addEventListener("visibilitychange", handleVisibilityChange);
    visibilityBound = true;
  }
  attachEventSource();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      closeEventSource();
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
