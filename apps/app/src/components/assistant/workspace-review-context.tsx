"use client";

import * as React from "react";
import type { StagedWorkspaceChange } from "@coridawn/ai";

export interface WorkspaceReviewContextValue {
  stagedChanges: StagedWorkspaceChange[];
  activeReviewId: string | null;
  pendingVerificationPrompt: string | null;
  registerStagedChanges: (items: StagedWorkspaceChange[]) => void;
  startReview: (stagedId?: string) => void;
  selectReviewItem: (stagedId: string) => void;
  closeReview: () => void;
  updateStagedFields: (
    stagedId: string,
    fields: Record<string, unknown>,
    meta?: { summary?: string; validationWarnings?: string[] },
  ) => void;
  markSaved: (
    stagedId: string,
    result: {
      entityId: string;
      href: string;
      entityName: string;
      verificationText: string;
    },
    options?: { skipAutoVerify?: boolean },
  ) => void;
  discardChange: (stagedId: string) => void;
  discardAll: () => void;
  clearFinishedChanges: () => void;
  clearVerificationPrompt: () => void;
}

const NOOP = () => {};

export const WorkspaceReviewContext =
  React.createContext<WorkspaceReviewContextValue>({
    stagedChanges: [],
    activeReviewId: null,
    pendingVerificationPrompt: null,
    registerStagedChanges: NOOP,
    startReview: NOOP,
    selectReviewItem: NOOP,
    closeReview: NOOP,
    updateStagedFields: NOOP,
    markSaved: NOOP,
    discardChange: NOOP,
    discardAll: NOOP,
    clearFinishedChanges: NOOP,
    clearVerificationPrompt: NOOP,
  });

export function useWorkspaceReview() {
  return React.useContext(WorkspaceReviewContext);
}

export function WorkspaceReviewProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [stagedChanges, setStagedChanges] = React.useState<
    StagedWorkspaceChange[]
  >([]);
  const [activeReviewId, setActiveReviewId] = React.useState<string | null>(
    null,
  );
  const [pendingVerificationPrompt, setPendingVerificationPrompt] =
    React.useState<string | null>(null);

  const registerStagedChanges = React.useCallback(
    (incoming: StagedWorkspaceChange[]) => {
      if (incoming.length === 0) return;
      setStagedChanges((prev) => {
        const next = [...prev];
        for (const item of incoming) {
          if (!next.some((existing) => existing.stagedId === item.stagedId)) {
            next.push(item);
          }
        }
        return next;
      });
    },
    [],
  );

  const startReview = React.useCallback((stagedId?: string) => {
    setStagedChanges((prev) => {
      const target = stagedId
        ? prev.find((c) => c.stagedId === stagedId)
        : prev.find((c) => c.status === "ready" || c.status === "in_review");
      if (!target) return prev;
      setActiveReviewId(target.stagedId);
      return prev.map((c) =>
        c.stagedId === target.stagedId && c.status === "ready"
          ? { ...c, status: "in_review" }
          : c,
      );
    });
  }, []);

  const selectReviewItem = React.useCallback((stagedId: string) => {
    setActiveReviewId(stagedId);
    setStagedChanges((prev) =>
      prev.map((c) =>
        c.stagedId === stagedId && c.status === "ready"
          ? { ...c, status: "in_review" }
          : c,
      ),
    );
  }, []);

  const closeReview = React.useCallback(() => {
    setActiveReviewId(null);
  }, []);

  const updateStagedFields = React.useCallback(
    (
      stagedId: string,
      fields: Record<string, unknown>,
      meta?: { summary?: string; validationWarnings?: string[] },
    ) => {
      setStagedChanges((prev) =>
        prev.map((c) =>
          c.stagedId === stagedId
            ? {
                ...c,
                fields: { ...c.fields, ...fields },
                ...(meta?.summary ? { summary: meta.summary } : {}),
                ...(meta?.validationWarnings
                  ? { validationWarnings: meta.validationWarnings }
                  : {}),
              }
            : c,
        ),
      );
    },
    [],
  );

  const markSaved = React.useCallback(
    (
      stagedId: string,
      result: {
        entityId: string;
        href: string;
        entityName: string;
        verificationText: string;
      },
      options?: { skipAutoVerify?: boolean },
    ) => {
      setStagedChanges((prev) => {
        const updated = prev.map((c) =>
          c.stagedId === stagedId
            ? {
                ...c,
                status: "saved" as const,
                savedEntityId: result.entityId,
                savedHref: result.href,
                summary: result.verificationText,
              }
            : c,
        );
        const nextReady = updated.find(
          (c) => c.status === "ready" || c.status === "in_review",
        );
        setActiveReviewId(nextReady ? nextReady.stagedId : null);
        return updated;
      });
      if (!options?.skipAutoVerify) {
        setPendingVerificationPrompt(
          `Verify my saved workspace change: ${result.verificationText}`,
        );
      }
    },
    [],
  );

  const discardChange = React.useCallback((stagedId: string) => {
    setStagedChanges((prev) => {
      const updated = prev.map((c) =>
        c.stagedId === stagedId ? { ...c, status: "discarded" as const } : c,
      );
      const nextReady = updated.find(
        (c) => c.status === "ready" || c.status === "in_review",
      );
      setActiveReviewId((cur) =>
        cur === stagedId ? (nextReady?.stagedId ?? null) : cur,
      );
      return updated;
    });
  }, []);

  const discardAll = React.useCallback(() => {
    setStagedChanges((prev) =>
      prev.map((c) =>
        c.status === "ready" || c.status === "in_review"
          ? { ...c, status: "discarded" }
          : c,
      ),
    );
    setActiveReviewId(null);
  }, []);

  const clearFinishedChanges = React.useCallback(() => {
    setStagedChanges((prev) =>
      prev.filter((c) => c.status === "ready" || c.status === "in_review"),
    );
  }, []);

  const clearVerificationPrompt = React.useCallback(() => {
    setPendingVerificationPrompt(null);
  }, []);

  const value = React.useMemo<WorkspaceReviewContextValue>(
    () => ({
      stagedChanges,
      activeReviewId,
      pendingVerificationPrompt,
      registerStagedChanges,
      startReview,
      selectReviewItem,
      closeReview,
      updateStagedFields,
      markSaved,
      discardChange,
      discardAll,
      clearFinishedChanges,
      clearVerificationPrompt,
    }),
    [
      activeReviewId,
      clearFinishedChanges,
      clearVerificationPrompt,
      closeReview,
      discardAll,
      discardChange,
      markSaved,
      pendingVerificationPrompt,
      registerStagedChanges,
      selectReviewItem,
      stagedChanges,
      startReview,
      updateStagedFields,
    ],
  );

  return (
    <WorkspaceReviewContext.Provider value={value}>
      {children}
    </WorkspaceReviewContext.Provider>
  );
}
