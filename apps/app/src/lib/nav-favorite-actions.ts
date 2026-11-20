"use server";

import {
  getNavBadgeCounts,
  getUserNavPreferences,
  listRawFavorites,
  removeFavorite,
  renameFavorite,
  reorderFavorites,
  toggleFavorite,
  updateUserNavPreferences,
  type NavBadgeCounts,
  type UserNavPreferencesData,
} from "@indisoftpro/services/nav-favorites";
import { NAV_BY_ID, isEntryStarrable } from "@/config/nav-manifest";
import {
  resolveFavoritesFromRaw,
  tenantToReportScope,
  type ResolvedFavorite,
} from "@/lib/nav-favorites";
import { resolveTenant } from "@/lib/tenant-context";

export type NavFavoriteActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export async function listFavoritesAction(options?: {
  hideAdvanced?: boolean;
}): Promise<
  NavFavoriteActionResult<{
    favorites: ResolvedFavorite[];
    preferences: UserNavPreferencesData;
    badgeCounts: NavBadgeCounts;
  }>
> {
  try {
    const res = await resolveTenant();
    if (!res.ok) {
      return { ok: false, error: "Not signed in to a company." };
    }
    const scope = tenantToReportScope(res.tenant);
    const [rawRows, preferences, badgeCounts] = await Promise.all([
      listRawFavorites(scope),
      getUserNavPreferences(scope),
      getNavBadgeCounts(scope),
    ]);
    const favorites = await resolveFavoritesFromRaw(scope, rawRows, {
      hideAdvanced: options?.hideAdvanced,
    });
    return {
      ok: true,
      data: { favorites, preferences, badgeCounts },
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to load favorites.",
    };
  }
}

export async function toggleFavoriteAction(input: {
  targetKey: string;
  customLabel?: string | null;
  hideAdvanced?: boolean;
}): Promise<
  NavFavoriteActionResult<{
    starred: boolean;
    favorites: ResolvedFavorite[];
  }>
> {
  try {
    const res = await resolveTenant();
    if (!res.ok) {
      return { ok: false, error: "Not signed in to a company." };
    }
    if (input.targetKey.startsWith("nav:")) {
      const entryId = input.targetKey.slice(4).trim();
      const entry = NAV_BY_ID.get(entryId);
      if (entry && !isEntryStarrable(entry)) {
        return {
          ok: false,
          error: `"${entry.title}" cannot be added to Starred.`,
        };
      }
    }
    const scope = tenantToReportScope(res.tenant);
    const toggled = await toggleFavorite(scope, {
      targetKey: input.targetKey,
      customLabel: input.customLabel,
    });
    const favorites = await resolveFavoritesFromRaw(scope, toggled.favorites, {
      hideAdvanced: input.hideAdvanced,
    });
    return {
      ok: true,
      data: {
        starred: toggled.starred,
        favorites,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to update favorite.",
    };
  }
}

export async function reorderFavoritesAction(
  orderedTargetKeys: readonly string[],
  options?: { hideAdvanced?: boolean },
): Promise<NavFavoriteActionResult<ResolvedFavorite[]>> {
  try {
    const res = await resolveTenant();
    if (!res.ok) {
      return { ok: false, error: "Not signed in to a company." };
    }
    const scope = tenantToReportScope(res.tenant);
    const rawRows = await reorderFavorites(scope, orderedTargetKeys);
    const favorites = await resolveFavoritesFromRaw(scope, rawRows, {
      hideAdvanced: options?.hideAdvanced,
    });
    return { ok: true, data: favorites };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Failed to reorder favorites.",
    };
  }
}

export async function renameFavoriteAction(
  targetKeyOrId: string,
  customLabel: string | null | undefined,
  options?: { hideAdvanced?: boolean },
): Promise<NavFavoriteActionResult<ResolvedFavorite[]>> {
  try {
    const res = await resolveTenant();
    if (!res.ok) {
      return { ok: false, error: "Not signed in to a company." };
    }
    const scope = tenantToReportScope(res.tenant);
    await renameFavorite(scope, targetKeyOrId, customLabel);
    const rawRows = await listRawFavorites(scope);
    const favorites = await resolveFavoritesFromRaw(scope, rawRows, {
      hideAdvanced: options?.hideAdvanced,
    });
    return { ok: true, data: favorites };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to rename favorite.",
    };
  }
}

export async function removeFavoriteAction(
  targetKeyOrId: string,
  options?: { hideAdvanced?: boolean },
): Promise<NavFavoriteActionResult<ResolvedFavorite[]>> {
  try {
    const res = await resolveTenant();
    if (!res.ok) {
      return { ok: false, error: "Not signed in to a company." };
    }
    const scope = tenantToReportScope(res.tenant);
    const rawRows = await removeFavorite(scope, targetKeyOrId);
    const favorites = await resolveFavoritesFromRaw(scope, rawRows, {
      hideAdvanced: options?.hideAdvanced,
    });
    return { ok: true, data: favorites };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to remove favorite.",
    };
  }
}

export async function updateUserNavPreferencesAction(
  patch: Partial<UserNavPreferencesData>,
): Promise<NavFavoriteActionResult<UserNavPreferencesData>> {
  try {
    const res = await resolveTenant();
    if (!res.ok) {
      return { ok: false, error: "Not signed in to a company." };
    }
    const scope = tenantToReportScope(res.tenant);
    const updated = await updateUserNavPreferences(scope, patch);
    return { ok: true, data: updated };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Failed to save preferences.",
    };
  }
}
