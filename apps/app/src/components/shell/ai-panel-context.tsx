"use client";

import * as React from "react";
import { createContext, useContext } from "react";
import {
  resolveRouteAtlasEntry,
  sanitizePageContextSnapshot,
  type PageContextSnapshot,
} from "@indisoftpro/ai";

export interface AiPanelContextValue {
  open: boolean;
  setOpen: (open: boolean) => void;
  clearPreset: () => void;
  /** Question an Explain action queued for the assistant; null when there is none. */
  preset: string | null;
  /** Opens the panel with `question` ready to send. */
  ask: (question: string) => void;
  /** Whether live page context is attached to assistant turns. */
  contextEnabled: boolean;
  setContextEnabled: (enabled: boolean) => void;
  /** Current live page context (screen-supplied merged with route fallback). */
  pageContext: PageContextSnapshot;
  /** Internal registration helper used by `useAssistantPageContext`. */
  registerScreenContext: (
    id: string,
    snapshot: Partial<PageContextSnapshot> | null,
  ) => void;
}

const DEFAULT_SNAPSHOT: PageContextSnapshot = {
  pathname: "/",
  pageTitle: "Home",
  module: "home",
};

export const AiPanelContext = createContext<AiPanelContextValue>({
  open: false,
  setOpen: () => {},
  clearPreset: () => {},
  preset: null,
  ask: () => {},
  contextEnabled: true,
  setContextEnabled: () => {},
  pageContext: DEFAULT_SNAPSHOT,
  registerScreenContext: () => {},
});

export function AssistantContextProvider({
  children,
  value,
}: {
  children: React.ReactNode;
  value: AiPanelContextValue;
}) {
  return (
    <AiPanelContext.Provider value={value}>{children}</AiPanelContext.Provider>
  );
}

export const useAiPanel = () => useContext(AiPanelContext);

export const useAssistantContextValue = () => {
  const { pageContext, contextEnabled, setContextEnabled } =
    useContext(AiPanelContext);
  return { pageContext, contextEnabled, setContextEnabled };
};

/**
 * Registers live screen-specific context (active entity, filter state, summary KPIs)
 * with Indi so answers reflect what the user is currently viewing without leaking UUIDs.
 */
export function useAssistantPageContext(
  snapshot: Partial<PageContextSnapshot> | null,
) {
  const { registerScreenContext } = useContext(AiPanelContext);
  const hookId = React.useId();
  const serialized = snapshot ? JSON.stringify(snapshot) : "";

  React.useEffect(() => {
    if (!serialized) {
      registerScreenContext(hookId, null);
      return;
    }
    try {
      const parsed = JSON.parse(serialized) as Partial<PageContextSnapshot>;
      registerScreenContext(hookId, parsed);
    } catch {
      registerScreenContext(hookId, null);
    }
    return () => {
      registerScreenContext(hookId, null);
    };
  }, [hookId, registerScreenContext, serialized]);
}

export function buildRouteFallbackContext(
  pathname: string,
  search = "",
): PageContextSnapshot {
  const cleanSearch = search.replace(/^\?/, "");
  const entry = resolveRouteAtlasEntry(pathname, cleanSearch);
  return (
    sanitizePageContextSnapshot({
      pathname: pathname || "/",
      query: cleanSearch || undefined,
      pageTitle: entry.title,
      module: entry.module,
    }) ?? DEFAULT_SNAPSHOT
  );
}
