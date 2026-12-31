import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { createSql, schema, withTenantTx } from "@coridawn/db";
import type { ReportScope } from "@coridawn/contracts";

function getPgClient() {
  return createSql();
}

export const MAX_NAV_FAVORITES = 15;

export const favoriteTargetTypeSchema = z.enum([
  "nav",
  "view",
  "report",
  "record",
]);

export type FavoriteTargetType = z.infer<typeof favoriteTargetTypeSchema>;

export const recordEntityKindSchema = z.enum([
  "customer",
  "supplier",
  "item",
  "account",
]);

export type RecordEntityKind = z.infer<typeof recordEntityKindSchema>;

export type ParsedFavoriteTarget =
  | { type: "nav"; key: string; entryId: string }
  | { type: "view"; key: string; viewId: string }
  | { type: "report"; key: string; slug: string }
  | {
      type: "record";
      key: string;
      entityKind: RecordEntityKind;
      entityId: string;
    };

/**
 * Parses and validates a canonical favorite target_key:
 * - "nav:<entryId>"
 * - "view:<viewId>" (or "view:<tableKey>:<viewId>")
 * - "report:<slug>"
 * - "record:<customer|supplier|item|account>:<uuid>"
 */
export function parseFavoriteTargetKey(rawKey: string): ParsedFavoriteTarget {
  const trimmed = rawKey.trim();
  if (!trimmed || trimmed.length > 160) {
    throw new Error("Invalid favorite target key.");
  }

  if (trimmed.startsWith("nav:")) {
    const entryId = trimmed.slice(4).trim();
    if (!entryId || !/^[a-z0-9._-]+$/i.test(entryId)) {
      throw new Error("Invalid nav favorite target key.");
    }
    return { type: "nav", key: `nav:${entryId}`, entryId };
  }

  if (trimmed.startsWith("view:")) {
    const viewId = trimmed.slice(5).trim();
    if (!viewId || !/^[a-z0-9:._-]+$/i.test(viewId)) {
      throw new Error("Invalid saved-view favorite target key.");
    }
    return { type: "view", key: `view:${viewId}`, viewId };
  }

  if (trimmed.startsWith("report:")) {
    const slug = trimmed.slice(7).trim();
    if (!slug || !/^[a-z0-9._-]+$/i.test(slug)) {
      throw new Error("Invalid report favorite target key.");
    }
    return { type: "report", key: `report:${slug}`, slug };
  }

  if (trimmed.startsWith("record:")) {
    const rest = trimmed.slice(7);
    const sep = rest.indexOf(":");
    if (sep <= 0) {
      throw new Error("Invalid record favorite target key.");
    }
    const kindRaw = rest.slice(0, sep).trim();
    const entityId = rest.slice(sep + 1).trim();
    const kindParsed = recordEntityKindSchema.safeParse(kindRaw);
    const uuidParsed = z.string().uuid().safeParse(entityId);
    if (!kindParsed.success || !uuidParsed.success) {
      throw new Error("Invalid record favorite target key.");
    }
    return {
      type: "record",
      key: `record:${kindParsed.data}:${uuidParsed.data}`,
      entityKind: kindParsed.data,
      entityId: uuidParsed.data,
    };
  }

  throw new Error(`Unsupported favorite target key: ${trimmed}`);
}

export function buildNavTargetKey(entryId: string): string {
  return parseFavoriteTargetKey(`nav:${entryId}`).key;
}

export function buildReportTargetKey(slug: string): string {
  return parseFavoriteTargetKey(`report:${slug}`).key;
}

export function buildViewTargetKey(viewId: string): string {
  return parseFavoriteTargetKey(`view:${viewId}`).key;
}

export function buildRecordTargetKey(
  kind: RecordEntityKind,
  id: string,
): string {
  return parseFavoriteTargetKey(`record:${kind}:${id}`).key;
}

export interface RawNavFavoriteRow {
  id: string;
  companyId: string;
  userId: string;
  targetType: FavoriteTargetType;
  targetKey: string;
  customLabel: string | null;
  position: number;
  createdAt: Date;
}

export interface ResolvedRecordMeta {
  entityKind: RecordEntityKind;
  entityId: string;
  label: string;
  href: string;
  icon: string;
  parentLabel: string;
}

export interface ResolvedViewMeta {
  viewId: string;
  label: string;
  href: string;
  icon: string;
  parentLabel: string;
}

export interface UserNavPreferencesData {
  gotoShortcutsEnabled: boolean;
  dismissedFirstStarNudge: boolean;
  dismissedShortcutNudge: boolean;
}

export interface NavBadgeCounts {
  poNeedsMyApproval: number;
  draftCount: number;
}

const customLabelSchema = z
  .string()
  .trim()
  .max(32, "Custom label must be 32 characters or fewer.")
  .optional()
  .nullable();

/**
 * Lists all raw favorite rows for the current (company_id, user_id) ordered by position ASC.
 */
export async function listRawFavorites(
  scope: ReportScope,
): Promise<RawNavFavoriteRow[]> {
  return withTenantTx(
    getPgClient(),
    scope.companyId,
    scope.userId,
    async (tx) => {
      const rows = await tx
        .select()
        .from(schema.userNavFavorite)
        .where(
          and(
            eq(schema.userNavFavorite.companyId, scope.companyId),
            eq(schema.userNavFavorite.userId, scope.userId),
          ),
        )
        .orderBy(
          asc(schema.userNavFavorite.position),
          asc(schema.userNavFavorite.createdAt),
        );

      return rows.map((r) => ({
        id: r.id,
        companyId: r.companyId,
        userId: r.userId,
        targetType: r.targetType as FavoriteTargetType,
        targetKey: r.targetKey,
        customLabel: r.customLabel,
        position: r.position,
        createdAt: r.createdAt,
      }));
    },
  );
}

/**
 * Verifies that a record target exists in the current tenant before starring.
 */
async function assertRecordTargetAccessible(
  tx: Parameters<Parameters<typeof withTenantTx>[3]>[0],
  companyId: string,
  entityKind: RecordEntityKind,
  entityId: string,
): Promise<void> {
  if (entityKind === "item") {
    const rows = await tx
      .select({ id: schema.stockItem.id })
      .from(schema.stockItem)
      .where(
        and(
          eq(schema.stockItem.companyId, companyId),
          eq(schema.stockItem.id, entityId),
        ),
      )
      .limit(1);
    if (rows.length === 0) {
      throw new Error("Item not found in the active company.");
    }
    return;
  }

  // customer, supplier, account all live in schema.account
  const rows = await tx
    .select({
      id: schema.account.id,
      isParty: schema.account.isParty,
    })
    .from(schema.account)
    .where(
      and(
        eq(schema.account.companyId, companyId),
        eq(schema.account.id, entityId),
      ),
    )
    .limit(1);
  if (rows.length === 0) {
    throw new Error("Account or party not found in the active company.");
  }
}

/**
 * Idempotent toggle of a favorite item:
 * - If already starred for (company_id, user_id), removes it and compacts positions.
 * - If not starred, enforces the 15-item cap and appends at the end.
 */
export async function toggleFavorite(
  scope: ReportScope,
  input: {
    targetKey: string;
    customLabel?: string | null;
  },
): Promise<{
  starred: boolean;
  favorite: RawNavFavoriteRow | null;
  favorites: RawNavFavoriteRow[];
}> {
  const parsedTarget = parseFavoriteTargetKey(input.targetKey);
  const cleanLabel = customLabelSchema.parse(input.customLabel) || null;

  return withTenantTx(
    getPgClient(),
    scope.companyId,
    scope.userId,
    async (tx) => {
      const existing = await tx
        .select()
        .from(schema.userNavFavorite)
        .where(
          and(
            eq(schema.userNavFavorite.companyId, scope.companyId),
            eq(schema.userNavFavorite.userId, scope.userId),
            eq(schema.userNavFavorite.targetKey, parsedTarget.key),
          ),
        )
        .limit(1);

      if (existing.length > 0) {
        await tx
          .delete(schema.userNavFavorite)
          .where(
            and(
              eq(schema.userNavFavorite.companyId, scope.companyId),
              eq(schema.userNavFavorite.userId, scope.userId),
              eq(schema.userNavFavorite.id, existing[0]!.id),
            ),
          );

        const remaining = await tx
          .select()
          .from(schema.userNavFavorite)
          .where(
            and(
              eq(schema.userNavFavorite.companyId, scope.companyId),
              eq(schema.userNavFavorite.userId, scope.userId),
            ),
          )
          .orderBy(
            asc(schema.userNavFavorite.position),
            asc(schema.userNavFavorite.createdAt),
          );

        // Compact positions 0..N-1
        for (let i = 0; i < remaining.length; i++) {
          if (remaining[i]!.position !== i) {
            await tx
              .update(schema.userNavFavorite)
              .set({ position: i })
              .where(eq(schema.userNavFavorite.id, remaining[i]!.id));
            remaining[i]!.position = i;
          }
        }

        return {
          starred: false,
          favorite: null,
          favorites: remaining.map((r) => ({
            id: r.id,
            companyId: r.companyId,
            userId: r.userId,
            targetType: r.targetType as FavoriteTargetType,
            targetKey: r.targetKey,
            customLabel: r.customLabel,
            position: r.position,
            createdAt: r.createdAt,
          })),
        };
      }

      if (parsedTarget.type === "record") {
        await assertRecordTargetAccessible(
          tx,
          scope.companyId,
          parsedTarget.entityKind,
          parsedTarget.entityId,
        );
      }

      const currentRows = await tx
        .select()
        .from(schema.userNavFavorite)
        .where(
          and(
            eq(schema.userNavFavorite.companyId, scope.companyId),
            eq(schema.userNavFavorite.userId, scope.userId),
          ),
        )
        .orderBy(
          asc(schema.userNavFavorite.position),
          asc(schema.userNavFavorite.createdAt),
        );

      if (currentRows.length >= MAX_NAV_FAVORITES) {
        throw new Error(
          `You can star up to ${MAX_NAV_FAVORITES} items. Remove one to add another.`,
        );
      }

      const nextPosition = currentRows.length;
      const [inserted] = await tx
        .insert(schema.userNavFavorite)
        .values({
          companyId: scope.companyId,
          userId: scope.userId,
          targetType: parsedTarget.type,
          targetKey: parsedTarget.key,
          customLabel: cleanLabel,
          position: nextPosition,
        })
        .returning();

      const mappedInserted: RawNavFavoriteRow = {
        id: inserted!.id,
        companyId: inserted!.companyId,
        userId: inserted!.userId,
        targetType: inserted!.targetType as FavoriteTargetType,
        targetKey: inserted!.targetKey,
        customLabel: inserted!.customLabel,
        position: inserted!.position,
        createdAt: inserted!.createdAt,
      };

      const allRows = [
        ...currentRows.map((r) => ({
          id: r.id,
          companyId: r.companyId,
          userId: r.userId,
          targetType: r.targetType as FavoriteTargetType,
          targetKey: r.targetKey,
          customLabel: r.customLabel,
          position: r.position,
          createdAt: r.createdAt,
        })),
        mappedInserted,
      ];

      return {
        starred: true,
        favorite: mappedInserted,
        favorites: allRows,
      };
    },
  );
}

/**
 * Transactionally reorders favorites to match orderedTargetKeys (0..N-1).
 * Any existing favorites omitted from orderedTargetKeys are appended in their existing relative order.
 */
export async function reorderFavorites(
  scope: ReportScope,
  orderedTargetKeys: readonly string[],
): Promise<RawNavFavoriteRow[]> {
  return withTenantTx(
    getPgClient(),
    scope.companyId,
    scope.userId,
    async (tx) => {
      const existing = await tx
        .select()
        .from(schema.userNavFavorite)
        .where(
          and(
            eq(schema.userNavFavorite.companyId, scope.companyId),
            eq(schema.userNavFavorite.userId, scope.userId),
          ),
        )
        .orderBy(
          asc(schema.userNavFavorite.position),
          asc(schema.userNavFavorite.createdAt),
        );

      if (existing.length <= 1) {
        return existing.map((r) => ({
          id: r.id,
          companyId: r.companyId,
          userId: r.userId,
          targetType: r.targetType as FavoriteTargetType,
          targetKey: r.targetKey,
          customLabel: r.customLabel,
          position: r.position,
          createdAt: r.createdAt,
        }));
      }

      const byKey = new Map(existing.map((r) => [r.targetKey, r]));
      const byId = new Map(existing.map((r) => [r.id, r]));
      const seenIds = new Set<string>();
      const orderedRows: typeof existing = [];

      for (const keyOrId of orderedTargetKeys) {
        const row = byKey.get(keyOrId) ?? byId.get(keyOrId);
        if (row && !seenIds.has(row.id)) {
          seenIds.add(row.id);
          orderedRows.push(row);
        }
      }

      for (const row of existing) {
        if (!seenIds.has(row.id)) {
          seenIds.add(row.id);
          orderedRows.push(row);
        }
      }

      for (let idx = 0; idx < orderedRows.length; idx++) {
        const row = orderedRows[idx]!;
        if (row.position !== idx) {
          await tx
            .update(schema.userNavFavorite)
            .set({ position: idx })
            .where(
              and(
                eq(schema.userNavFavorite.companyId, scope.companyId),
                eq(schema.userNavFavorite.userId, scope.userId),
                eq(schema.userNavFavorite.id, row.id),
              ),
            );
          row.position = idx;
        }
      }

      return orderedRows.map((r) => ({
        id: r.id,
        companyId: r.companyId,
        userId: r.userId,
        targetType: r.targetType as FavoriteTargetType,
        targetKey: r.targetKey,
        customLabel: r.customLabel,
        position: r.position,
        createdAt: r.createdAt,
      }));
    },
  );
}

/**
 * Updates or clears the custom_label (max 32 chars) on a favorite row.
 */
export async function renameFavorite(
  scope: ReportScope,
  targetKeyOrId: string,
  customLabel: string | null | undefined,
): Promise<RawNavFavoriteRow | null> {
  const cleanLabel = customLabelSchema.parse(customLabel) || null;

  return withTenantTx(
    getPgClient(),
    scope.companyId,
    scope.userId,
    async (tx) => {
      const isUuid = z.string().uuid().safeParse(targetKeyOrId).success;
      const whereClause = isUuid
        ? and(
            eq(schema.userNavFavorite.companyId, scope.companyId),
            eq(schema.userNavFavorite.userId, scope.userId),
            eq(schema.userNavFavorite.id, targetKeyOrId),
          )
        : and(
            eq(schema.userNavFavorite.companyId, scope.companyId),
            eq(schema.userNavFavorite.userId, scope.userId),
            eq(schema.userNavFavorite.targetKey, targetKeyOrId),
          );

      const [updated] = await tx
        .update(schema.userNavFavorite)
        .set({ customLabel: cleanLabel })
        .where(whereClause)
        .returning();

      if (!updated) return null;
      return {
        id: updated.id,
        companyId: updated.companyId,
        userId: updated.userId,
        targetType: updated.targetType as FavoriteTargetType,
        targetKey: updated.targetKey,
        customLabel: updated.customLabel,
        position: updated.position,
        createdAt: updated.createdAt,
      };
    },
  );
}

/**
 * Removes a favorite by targetKey or UUID and compacts remaining positions.
 */
export async function removeFavorite(
  scope: ReportScope,
  targetKeyOrId: string,
): Promise<RawNavFavoriteRow[]> {
  return withTenantTx(
    getPgClient(),
    scope.companyId,
    scope.userId,
    async (tx) => {
      const isUuid = z.string().uuid().safeParse(targetKeyOrId).success;
      const whereClause = isUuid
        ? and(
            eq(schema.userNavFavorite.companyId, scope.companyId),
            eq(schema.userNavFavorite.userId, scope.userId),
            eq(schema.userNavFavorite.id, targetKeyOrId),
          )
        : and(
            eq(schema.userNavFavorite.companyId, scope.companyId),
            eq(schema.userNavFavorite.userId, scope.userId),
            eq(schema.userNavFavorite.targetKey, targetKeyOrId),
          );

      await tx.delete(schema.userNavFavorite).where(whereClause);

      const remaining = await tx
        .select()
        .from(schema.userNavFavorite)
        .where(
          and(
            eq(schema.userNavFavorite.companyId, scope.companyId),
            eq(schema.userNavFavorite.userId, scope.userId),
          ),
        )
        .orderBy(
          asc(schema.userNavFavorite.position),
          asc(schema.userNavFavorite.createdAt),
        );

      for (let i = 0; i < remaining.length; i++) {
        if (remaining[i]!.position !== i) {
          await tx
            .update(schema.userNavFavorite)
            .set({ position: i })
            .where(eq(schema.userNavFavorite.id, remaining[i]!.id));
          remaining[i]!.position = i;
        }
      }

      return remaining.map((r) => ({
        id: r.id,
        companyId: r.companyId,
        userId: r.userId,
        targetType: r.targetType as FavoriteTargetType,
        targetKey: r.targetKey,
        customLabel: r.customLabel,
        position: r.position,
        createdAt: r.createdAt,
      }));
    },
  );
}

/**
 * Batched lookup of record & view targets for resolveFavorites (no N+1 queries).
 */
export async function batchResolveFavoriteTargets(
  scope: ReportScope,
  rows: readonly RawNavFavoriteRow[],
): Promise<{
  recordsByKey: Map<string, ResolvedRecordMeta>;
  viewsByKey: Map<string, ResolvedViewMeta>;
}> {
  const accountIds: string[] = [];
  const itemIds: string[] = [];
  const hasViews = rows.some((r) => r.targetType === "view");

  for (const row of rows) {
    if (row.targetType !== "record") continue;
    try {
      const parsed = parseFavoriteTargetKey(row.targetKey);
      if (parsed.type === "record") {
        if (parsed.entityKind === "item") itemIds.push(parsed.entityId);
        else accountIds.push(parsed.entityId);
      }
    } catch {
      // ignore malformed
    }
  }

  const recordsByKey = new Map<string, ResolvedRecordMeta>();
  const viewsByKey = new Map<string, ResolvedViewMeta>();

  if (accountIds.length === 0 && itemIds.length === 0 && !hasViews) {
    return { recordsByKey, viewsByKey };
  }

  await withTenantTx(
    getPgClient(),
    scope.companyId,
    scope.userId,
    async (tx) => {
      if (accountIds.length > 0) {
        const uniqueAccountIds = Array.from(new Set(accountIds));
        const accounts = await tx
          .select({
            id: schema.account.id,
            name: schema.account.name,
            isParty: schema.account.isParty,
          })
          .from(schema.account)
          .where(
            and(
              eq(schema.account.companyId, scope.companyId),
              inArray(schema.account.id, uniqueAccountIds),
            ),
          );
        const accMap = new Map(accounts.map((a) => [a.id, a]));

        for (const row of rows) {
          if (row.targetType !== "record") continue;
          try {
            const parsed = parseFavoriteTargetKey(row.targetKey);
            if (parsed.type !== "record" || parsed.entityKind === "item") {
              continue;
            }
            const found = accMap.get(parsed.entityId);
            if (!found) continue;
            const href =
              parsed.entityKind === "customer"
                ? `/sales/customers/${found.id}`
                : parsed.entityKind === "supplier"
                  ? `/purchases/suppliers/${found.id}`
                  : `/accounts?account=${found.id}`;
            const parentLabel =
              parsed.entityKind === "customer"
                ? "Customers"
                : parsed.entityKind === "supplier"
                  ? "Suppliers"
                  : "Chart of accounts";
            const icon =
              parsed.entityKind === "customer"
                ? "parties"
                : parsed.entityKind === "supplier"
                  ? "store"
                  : "accounts";
            recordsByKey.set(row.targetKey, {
              entityKind: parsed.entityKind,
              entityId: found.id,
              label: found.name,
              href,
              icon,
              parentLabel,
            });
          } catch {
            // ignore
          }
        }
      }

      if (itemIds.length > 0) {
        const uniqueItemIds = Array.from(new Set(itemIds));
        const items = await tx
          .select({
            id: schema.stockItem.id,
            name: schema.stockItem.name,
          })
          .from(schema.stockItem)
          .where(
            and(
              eq(schema.stockItem.companyId, scope.companyId),
              inArray(schema.stockItem.id, uniqueItemIds),
            ),
          );
        const itemMap = new Map(items.map((i) => [i.id, i]));

        for (const row of rows) {
          if (row.targetType !== "record") continue;
          try {
            const parsed = parseFavoriteTargetKey(row.targetKey);
            if (parsed.type !== "record" || parsed.entityKind !== "item") {
              continue;
            }
            const found = itemMap.get(parsed.entityId);
            if (!found) continue;
            recordsByKey.set(row.targetKey, {
              entityKind: "item",
              entityId: found.id,
              label: found.name,
              href: `/items?q=${encodeURIComponent(found.name)}`,
              icon: "items",
              parentLabel: "Items & services",
            });
          } catch {
            // ignore
          }
        }
      }

      if (hasViews) {
        const prefRows = await tx.execute<{
          table_key: string;
          config: {
            savedViews?: Array<{ id: string; label: string }>;
          } | null;
        }>(sql`
        SELECT table_key, config
        FROM user_table_preference
        WHERE company_id = ${scope.companyId}::uuid
          AND user_id = ${scope.userId}
      `);

        const tableRouteMap: Record<
          string,
          { href: string; parentLabel: string; icon: string }
        > = {
          entries: {
            href: "/vouchers",
            parentLabel: "All transactions",
            icon: "entries",
          },
          "entries:sales": {
            href: "/sales/invoices",
            parentLabel: "Invoices",
            icon: "file-text",
          },
          "entries:receipt": {
            href: "/sales/payments-received",
            parentLabel: "Payments received",
            icon: "money-in",
          },
          "entries:credit_note": {
            href: "/sales/credit-notes",
            parentLabel: "Credit notes",
            icon: "receipt",
          },
          "entries:purchase": {
            href: "/purchases/bills",
            parentLabel: "Bills",
            icon: "bill",
          },
          "entries:payment": {
            href: "/purchases/payments-made",
            parentLabel: "Payments made",
            icon: "money-out",
          },
          "entries:debit_note": {
            href: "/purchases/debit-notes",
            parentLabel: "Debit notes",
            icon: "receipt",
          },
          items: {
            href: "/items",
            parentLabel: "Items & services",
            icon: "items",
          },
          "parties:debtor": {
            href: "/sales/customers",
            parentLabel: "Customers",
            icon: "parties",
          },
          "parties:creditor": {
            href: "/purchases/suppliers",
            parentLabel: "Suppliers",
            icon: "store",
          },
        };

        for (const pref of prefRows) {
          const views = pref.config?.savedViews ?? [];
          const routeInfo = tableRouteMap[pref.table_key] ?? {
            href: "/vouchers",
            parentLabel: "Saved view",
            icon: "entries",
          };
          for (const v of views) {
            const fullKey = `view:${pref.table_key}:${v.id}`;
            const shortKey = `view:${v.id}`;
            const meta: ResolvedViewMeta = {
              viewId: v.id,
              label: v.label,
              href: `${routeInfo.href}?view=${encodeURIComponent(v.id)}`,
              icon: routeInfo.icon,
              parentLabel: routeInfo.parentLabel,
            };
            viewsByKey.set(fullKey, meta);
            if (!viewsByKey.has(shortKey)) {
              viewsByKey.set(shortKey, meta);
            }
          }
        }
      }
    },
  );

  return { recordsByKey, viewsByKey };
}

async function getUserNavPreferencesInTx(
  tx: Parameters<Parameters<typeof withTenantTx>[3]>[0],
  scope: ReportScope,
): Promise<UserNavPreferencesData> {
  const rows = await tx
    .select()
    .from(schema.userNavPreference)
    .where(
      and(
        eq(schema.userNavPreference.companyId, scope.companyId),
        eq(schema.userNavPreference.userId, scope.userId),
      ),
    )
    .limit(1);

  const row = rows[0];
  return {
    gotoShortcutsEnabled: row?.gotoShortcutsEnabled ?? true,
    dismissedFirstStarNudge: row?.dismissedFirstStarNudge ?? false,
    dismissedShortcutNudge: row?.dismissedShortcutNudge ?? false,
  };
}

/**
 * Reads user navigation preferences (Go-To shortcuts enabled + one-time onboarding nudges).
 */
export async function getUserNavPreferences(
  scope: ReportScope,
): Promise<UserNavPreferencesData> {
  return withTenantTx(
    getPgClient(),
    scope.companyId,
    scope.userId,
    async (tx) => getUserNavPreferencesInTx(tx, scope),
  );
}

/**
 * Updates user navigation preferences (Go-To shortcuts toggle or nudge dismissal).
 */
export async function updateUserNavPreferences(
  scope: ReportScope,
  patch: Partial<UserNavPreferencesData>,
): Promise<UserNavPreferencesData> {
  return withTenantTx(
    getPgClient(),
    scope.companyId,
    scope.userId,
    async (tx) => {
      const current = await getUserNavPreferencesInTx(tx, scope);
      const next: UserNavPreferencesData = {
        gotoShortcutsEnabled:
          patch.gotoShortcutsEnabled ?? current.gotoShortcutsEnabled,
        dismissedFirstStarNudge:
          patch.dismissedFirstStarNudge ?? current.dismissedFirstStarNudge,
        dismissedShortcutNudge:
          patch.dismissedShortcutNudge ?? current.dismissedShortcutNudge,
      };

      await tx.execute(sql`
      INSERT INTO user_nav_preferences (
        company_id,
        user_id,
        goto_shortcuts_enabled,
        dismissed_first_star_nudge,
        dismissed_shortcut_nudge,
        updated_at
      )
      VALUES (
        ${scope.companyId}::uuid,
        ${scope.userId},
        ${next.gotoShortcutsEnabled},
        ${next.dismissedFirstStarNudge},
        ${next.dismissedShortcutNudge},
        NOW()
      )
      ON CONFLICT (company_id, user_id)
      DO UPDATE SET
        goto_shortcuts_enabled = EXCLUDED.goto_shortcuts_enabled,
        dismissed_first_star_nudge = EXCLUDED.dismissed_first_star_nudge,
        dismissed_shortcut_nudge = EXCLUDED.dismissed_shortcut_nudge,
        updated_at = NOW()
    `);

      return next;
    },
  );
}

/**
 * Loads actionable sidebar badge counts (Part B §B7.6):
 * - poNeedsMyApproval: pending purchase orders awaiting approval
 * - draftCount: draft vouchers in the active company
 */
export async function getNavBadgeCounts(
  scope: ReportScope,
): Promise<NavBadgeCounts> {
  return withTenantTx(
    getPgClient(),
    scope.companyId,
    scope.userId,
    async (tx) => {
      const [poRows, draftRows] = await Promise.all([
        tx.execute<{ cnt: number }>(sql`
        SELECT COUNT(*)::int AS cnt
        FROM purchase_order
        WHERE company_id = ${scope.companyId}::uuid
          AND status = 'pending_approval'
      `),
        tx.execute<{ cnt: number }>(sql`
        SELECT COUNT(*)::int AS cnt
        FROM voucher
        WHERE company_id = ${scope.companyId}::uuid
          AND status = 'draft'
      `),
      ]);

      return {
        poNeedsMyApproval: Number(poRows[0]?.cnt ?? 0),
        draftCount: Number(draftRows[0]?.cnt ?? 0),
      };
    },
  );
}
