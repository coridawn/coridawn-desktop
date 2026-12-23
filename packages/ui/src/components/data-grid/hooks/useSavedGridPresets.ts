"use client";

import * as React from "react";
import type { SavedGridView } from "../types";

export const SAVED_GRID_VIEWS_PREFIX = "coridawn_grid_views_v1:";

export function getSavedViewsStorageKey(
  tenantKey: string,
  gridId: string,
): string {
  return `${SAVED_GRID_VIEWS_PREFIX}${tenantKey}:${gridId}`;
}

export function mergeSavedGridViews(
  teamPresets: ReadonlyArray<SavedGridView>,
  personalViews: ReadonlyArray<SavedGridView>,
): SavedGridView[] {
  const byId = new Map<string, SavedGridView>();
  for (const preset of teamPresets) {
    byId.set(preset.id, preset);
  }
  for (const view of personalViews) {
    byId.set(view.id, view);
  }
  return Array.from(byId.values());
}

export function readPersonalGridViews(
  tenantKey: string,
  gridId: string,
): SavedGridView[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(
      getSavedViewsStorageKey(tenantKey, gridId),
    );
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SavedGridView =>
        Boolean(item) &&
        typeof item === "object" &&
        typeof (item as SavedGridView).id === "string" &&
        typeof (item as SavedGridView).name === "string",
    );
  } catch {
    return [];
  }
}

export function writePersonalGridViews(
  tenantKey: string,
  gridId: string,
  views: SavedGridView[],
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      getSavedViewsStorageKey(tenantKey, gridId),
      JSON.stringify(views),
    );
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function useSavedGridPresets(options: {
  tenantKey: string;
  gridId: string;
  teamPresets?: ReadonlyArray<SavedGridView>;
}) {
  const { tenantKey, gridId, teamPresets = [] } = options;
  const [personalViews, setPersonalViews] = React.useState<SavedGridView[]>([]);
  const [activeViewId, setActiveViewId] = React.useState<string | undefined>(
    teamPresets[0]?.id,
  );

  React.useEffect(() => {
    setPersonalViews(readPersonalGridViews(tenantKey, gridId));
  }, [tenantKey, gridId]);

  const savedViews = React.useMemo(
    () => mergeSavedGridViews(teamPresets, personalViews),
    [teamPresets, personalViews],
  );

  const saveView = React.useCallback(
    (view: SavedGridView) => {
      setPersonalViews((prev) => {
        const next = [...prev.filter((v) => v.id !== view.id), view];
        writePersonalGridViews(tenantKey, gridId, next);
        return next;
      });
      setActiveViewId(view.id);
    },
    [tenantKey, gridId],
  );

  const deleteView = React.useCallback(
    (viewId: string) => {
      setPersonalViews((prev) => {
        const next = prev.filter((v) => v.id !== viewId);
        writePersonalGridViews(tenantKey, gridId, next);
        return next;
      });
      setActiveViewId((current) => (current === viewId ? undefined : current));
    },
    [tenantKey, gridId],
  );

  return {
    savedViews,
    personalViews,
    activeViewId,
    setActiveViewId,
    saveView,
    deleteView,
  };
}
