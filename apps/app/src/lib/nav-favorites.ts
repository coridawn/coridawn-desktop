import { systemClock, type ReportScope } from "@indisoftpro/contracts";
import {
  batchResolveFavoriteTargets,
  getNavBadgeCounts,
  getUserNavPreferences,
  listRawFavorites,
  parseFavoriteTargetKey,
  type FavoriteTargetType,
  type NavBadgeCounts,
  type RawNavFavoriteRow,
  type ResolvedRecordMeta,
  type ResolvedViewMeta,
  type UserNavPreferencesData,
} from "@indisoftpro/services/nav-favorites";
import {
  NAV_BY_ID,
  resolveEntryHref,
  type NavIconName,
} from "@/config/nav-manifest";
import { reportCatalogue } from "@/lib/report-catalogue";
import type { Tenant } from "@/lib/tenant-context";

export type FavoriteStatus =
  | "ok"
  | "hidden_simple_mode"
  | "no_access"
  | "missing";

export const MAX_NAV_FAVORITES = 15;
export type {
  FavoriteTargetType,
  NavBadgeCounts,
  RawNavFavoriteRow,
  ResolvedRecordMeta,
  ResolvedViewMeta,
  UserNavPreferencesData,
};

export interface ResolvedFavorite {
  id: string;
  targetType: FavoriteTargetType;
  targetKey: string;
  label: string;
  defaultLabel: string;
  customLabel: string | null;
  href: string;
  icon: NavIconName;
  parentLabel?: string;
  position: number;
  status: FavoriteStatus;
}

export interface InitialNavFavoritesBundle {
  favorites: ResolvedFavorite[];
  preferences: UserNavPreferencesData;
  badgeCounts: NavBadgeCounts;
}

export function tenantToReportScope(tenant: Tenant): ReportScope {
  const today = systemClock.today();
  return {
    companyId: tenant.companyId,
    userId: tenant.userId,
    period: {
      key: "custom",
      from: today,
      to: today,
    },
  };
}

/**
 * Pure resolution logic combining raw favorite rows, manifest definitions,
 * reportCatalogue, and batched DB record/view lookups.
 * Tested directly in unit tests.
 */
export function resolveFavoriteRowsPure(
  rows: readonly RawNavFavoriteRow[],
  options: {
    hideAdvanced?: boolean;
    permissions?: readonly string[];
    recordsByKey?: ReadonlyMap<string, ResolvedRecordMeta>;
    viewsByKey?: ReadonlyMap<string, ResolvedViewMeta>;
  } = {},
): ResolvedFavorite[] {
  const hideAdvanced = options.hideAdvanced ?? false;
  const permissions = options.permissions;
  const recordsByKey = options.recordsByKey ?? new Map();
  const viewsByKey = options.viewsByKey ?? new Map();

  return rows.map((row) => {
    let parsed: ReturnType<typeof parseFavoriteTargetKey> | null = null;
    try {
      parsed = parseFavoriteTargetKey(row.targetKey);
    } catch {
      parsed = null;
    }

    if (!parsed) {
      return {
        id: row.id,
        targetType: row.targetType,
        targetKey: row.targetKey,
        label: row.customLabel || "Unavailable item",
        defaultLabel: "Unavailable item",
        customLabel: row.customLabel,
        href: "/",
        icon: "file-text",
        position: row.position,
        status: "missing",
      };
    }

    if (parsed.type === "nav") {
      const entry = NAV_BY_ID.get(parsed.entryId);
      if (!entry) {
        return {
          id: row.id,
          targetType: "nav",
          targetKey: row.targetKey,
          label: row.customLabel || parsed.entryId,
          defaultLabel: parsed.entryId,
          customLabel: row.customLabel,
          href: "/",
          icon: "file-text",
          position: row.position,
          status: "missing",
        };
      }

      const parent = entry.parentId ? NAV_BY_ID.get(entry.parentId) : undefined;
      let status: FavoriteStatus = "ok";
      if (
        entry.requires &&
        permissions &&
        !permissions.includes(entry.requires)
      ) {
        status = "no_access";
      } else if (hideAdvanced && entry.advanced) {
        status = "hidden_simple_mode";
      }

      return {
        id: row.id,
        targetType: "nav",
        targetKey: row.targetKey,
        label: row.customLabel || entry.title,
        defaultLabel: entry.title,
        customLabel: row.customLabel,
        href: resolveEntryHref(entry),
        icon: entry.icon,
        parentLabel: parent?.title,
        position: row.position,
        status,
      };
    }

    if (parsed.type === "report") {
      const navEntry = NAV_BY_ID.get(`report.${parsed.slug}`);
      const reportDef = reportCatalogue.find((r) => r.id === parsed.slug);
      if (!navEntry && !reportDef) {
        return {
          id: row.id,
          targetType: "report",
          targetKey: row.targetKey,
          label: row.customLabel || parsed.slug,
          defaultLabel: parsed.slug,
          customLabel: row.customLabel,
          href: "/reports",
          icon: "reports",
          parentLabel: "Reports",
          position: row.position,
          status: "missing",
        };
      }
      const defaultLabel = reportDef?.name ?? navEntry?.title ?? parsed.slug;
      const href =
        reportDef?.href ?? navEntry?.href ?? `/reports/${parsed.slug}`;
      return {
        id: row.id,
        targetType: "report",
        targetKey: row.targetKey,
        label: row.customLabel || defaultLabel,
        defaultLabel,
        customLabel: row.customLabel,
        href,
        icon: "reports",
        parentLabel: "Reports",
        position: row.position,
        status: "ok",
      };
    }

    if (parsed.type === "view") {
      const viewMeta = viewsByKey.get(row.targetKey);
      if (!viewMeta) {
        // Fallback when saved view is client-local or not yet synced
        const parts = parsed.viewId.split(":");
        const shortName = parts[parts.length - 1] || parsed.viewId;
        const formatted =
          shortName.charAt(0).toUpperCase() +
          shortName.slice(1).replace(/[-_]/g, " ");
        return {
          id: row.id,
          targetType: "view",
          targetKey: row.targetKey,
          label: row.customLabel || formatted,
          defaultLabel: formatted,
          customLabel: row.customLabel,
          href: `/vouchers?view=${encodeURIComponent(shortName)}`,
          icon: "entries",
          parentLabel: "Saved view",
          position: row.position,
          status: "ok",
        };
      }
      return {
        id: row.id,
        targetType: "view",
        targetKey: row.targetKey,
        label: row.customLabel || viewMeta.label,
        defaultLabel: viewMeta.label,
        customLabel: row.customLabel,
        href: viewMeta.href,
        icon: (viewMeta.icon as NavIconName) || "entries",
        parentLabel: viewMeta.parentLabel,
        position: row.position,
        status: "ok",
      };
    }

    // parsed.type === "record"
    const rec = recordsByKey.get(row.targetKey);
    if (!rec) {
      return {
        id: row.id,
        targetType: "record",
        targetKey: row.targetKey,
        label: row.customLabel || "Removed item",
        defaultLabel: "Removed item",
        customLabel: row.customLabel,
        href: "/",
        icon: "file-text",
        parentLabel: parsed.entityKind,
        position: row.position,
        status: "missing",
      };
    }

    return {
      id: row.id,
      targetType: "record",
      targetKey: row.targetKey,
      label: row.customLabel || rec.label,
      defaultLabel: rec.label,
      customLabel: row.customLabel,
      href: rec.href,
      icon: (rec.icon as NavIconName) || "parties",
      parentLabel: rec.parentLabel,
      position: row.position,
      status: "ok",
    };
  });
}

/**
 * Resolves raw favorite rows against the manifest and batched DB lookups.
 */
export async function resolveFavoritesFromRaw(
  scope: ReportScope,
  rawRows: readonly RawNavFavoriteRow[],
  options?: {
    hideAdvanced?: boolean;
    permissions?: readonly string[];
  },
): Promise<ResolvedFavorite[]> {
  if (rawRows.length === 0) return [];
  const { recordsByKey, viewsByKey } = await batchResolveFavoriteTargets(
    scope,
    rawRows,
  );
  return resolveFavoriteRowsPure(rawRows, {
    hideAdvanced: options?.hideAdvanced,
    permissions: options?.permissions,
    recordsByKey,
    viewsByKey,
  });
}

/**
 * Server-side loader for (companyId, userId) favorites.
 */
export async function resolveFavorites(
  tenant: Tenant,
  options?: {
    hideAdvanced?: boolean;
    permissions?: readonly string[];
  },
): Promise<ResolvedFavorite[]> {
  const scope = tenantToReportScope(tenant);
  const rawRows = await listRawFavorites(scope);
  return resolveFavoritesFromRaw(scope, rawRows, options);
}

/**
 * Loads the complete initial navigation bundle in parallel for (shell)/layout.tsx SSR parity.
 */
export async function loadInitialNavFavoritesBundle(
  tenant: Tenant,
  options?: {
    hideAdvanced?: boolean;
    permissions?: readonly string[];
  },
): Promise<InitialNavFavoritesBundle> {
  const scope = tenantToReportScope(tenant);
  try {
    const [favorites, preferences, badgeCounts] = await Promise.all([
      resolveFavorites(tenant, options),
      getUserNavPreferences(scope),
      getNavBadgeCounts(scope),
    ]);
    return { favorites, preferences, badgeCounts };
  } catch {
    return {
      favorites: [],
      preferences: {
        gotoShortcutsEnabled: true,
        dismissedFirstStarNudge: false,
        dismissedShortcutNudge: false,
      },
      badgeCounts: {
        poNeedsMyApproval: 0,
        draftCount: 0,
      },
    };
  }
}
