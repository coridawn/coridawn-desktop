"use client";

import * as React from "react";
import { createContext, useContext } from "react";
import {
  resolveRouteAtlasEntry,
  sanitizePageContextSnapshot,
  type PageContextSnapshot,
} from "@coridawn/ai";

export interface AiPanelContextValue {
  open: boolean;
  setOpen: (open: boolean) => void;
  clearPreset: () => void;
  /** Question an Explain action queued for the assistant; null when there is none. */
  preset: string | null;
  /** Opens the panel with `question` ready to send. */
  ask: (question: string) => void;
  /** Unsent composer draft preserved when transitioning between Floating Pill, Side Panel, and Full-Screen. */
  draftInput?: string;
  setDraftInput?: (draft: string) => void;
  /** Thread ID handed off between Side Panel and Full-Screen Scout mode. */
  handoffChatId?: string | null;
  setHandoffChatId?: (id: string | null) => void;
  /** Last non-assistant route visited so "Open in side panel" returns to the user's active accounting screen. */
  lastNonAssistantRoute?: string | null;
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
  draftInput: "",
  setDraftInput: () => {},
  handoffChatId: null,
  setHandoffChatId: () => {},
  lastNonAssistantRoute: "/",
  pageContext: DEFAULT_SNAPSHOT,
  registerScreenContext: () => {},
});

import { WorkspaceReviewProvider } from "@/components/assistant/workspace-review-context";

export function AssistantContextProvider({
  children,
  value,
}: {
  children: React.ReactNode;
  value: AiPanelContextValue;
}) {
  return (
    <AiPanelContext.Provider value={value}>
      <WorkspaceReviewProvider>{children}</WorkspaceReviewProvider>
    </AiPanelContext.Provider>
  );
}

export const useAiPanel = () => useContext(AiPanelContext);

export const useAssistantContextValue = () => {
  const { pageContext } = useContext(AiPanelContext);
  return { pageContext };
};

/**
 * Registers live screen-specific context (active entity, filter state, summary KPIs)
 * with Scout so answers reflect what the user is currently viewing without leaking UUIDs.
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
