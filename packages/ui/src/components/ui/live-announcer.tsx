"use client";

import * as React from "react";

export type AnnouncePriority = "polite" | "assertive";

type AnnounceListener = (message: string, priority: AnnouncePriority) => void;

const listeners = new Set<AnnounceListener>();

function emitAnnouncement(message: string, priority: AnnouncePriority): void {
  const trimmed = message.trim();
  if (!trimmed) return;
  for (const listener of listeners) {
    listener(trimmed, priority);
  }
}

/** Announce a non-urgent update (toasts, filter counts, totals, route changes) to screen readers. */
export function announcePolite(message: string): void {
  emitAnnouncement(message, "polite");
}

/** Announce an urgent update (errors, blocking validation, critical alerts) to screen readers. */
export function announceAssertive(message: string): void {
  emitAnnouncement(message, "assertive");
}

export interface LiveAnnouncerContextValue {
  announce: (message: string, priority?: AnnouncePriority) => void;
  announcePolite: (message: string) => void;
  announceAssertive: (message: string) => void;
}

const LiveAnnouncerContext = React.createContext<LiveAnnouncerContextValue>({
  announce: (message, priority = "polite") =>
    emitAnnouncement(message, priority),
  announcePolite,
  announceAssertive,
});

export function useLiveAnnouncer(): LiveAnnouncerContextValue {
  return React.useContext(LiveAnnouncerContext);
}

/**
 * Renders persistent visually-hidden polite & assertive live regions so screen
 * readers reliably announce dynamic status messages across the entire app.
 */
export function LiveAnnouncerProvider({
  children,
}: {
  children: React.ReactNode;
}): React.ReactElement {
  const [politeMessage, setPoliteMessage] = React.useState("");
  const [assertiveMessage, setAssertiveMessage] = React.useState("");
  const politeToggleRef = React.useRef(false);
  const assertiveToggleRef = React.useRef(false);

  const announce = React.useCallback(
    (message: string, priority: AnnouncePriority = "polite") => {
      const trimmed = message.trim();
      if (!trimmed) return;
      if (priority === "assertive") {
        // Alternate trailing zero-width space when repeating the identical message
        assertiveToggleRef.current = !assertiveToggleRef.current;
        setAssertiveMessage(
          assertiveToggleRef.current ? trimmed : `${trimmed}\u00A0`,
        );
      } else {
        politeToggleRef.current = !politeToggleRef.current;
        setPoliteMessage(
          politeToggleRef.current ? trimmed : `${trimmed}\u00A0`,
        );
      }
    },
    [],
  );

  React.useEffect(() => {
    const handler: AnnounceListener = (message, priority) => {
      announce(message, priority);
    };
    listeners.add(handler);
    return () => {
      listeners.delete(handler);
    };
  }, [announce]);

  const value = React.useMemo<LiveAnnouncerContextValue>(
    () => ({
      announce,
      announcePolite: (msg) => announce(msg, "polite"),
      announceAssertive: (msg) => announce(msg, "assertive"),
    }),
    [announce],
  );

  return (
    <LiveAnnouncerContext.Provider value={value}>
      {children}
      <div
        data-slot="live-announcer-polite"
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
      >
        {politeMessage}
      </div>
      <div
        data-slot="live-announcer-assertive"
        role="alert"
        aria-live="assertive"
        aria-atomic="true"
        className="sr-only"
      >
        {assertiveMessage}
      </div>
    </LiveAnnouncerContext.Provider>
  );
}
