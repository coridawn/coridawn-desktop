import { formatVoucherType } from "@coridawn/contracts";
import { sql } from "drizzle-orm";
import type { Tx } from "./masters";
import { getCpcSchemaCapsInTx } from "./schema-compat";

export const UUID_REGEX =
  /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

const STRICT_UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value: unknown): value is string {
  return typeof value === "string" && STRICT_UUID_REGEX.test(value.trim());
}

function normalizeUuidIds(
  ids?: readonly (string | null | undefined)[],
): string[] {
  if (!ids || ids.length === 0) return [];
  const seen = new Set<string>();
  for (const raw of ids) {
    if (typeof raw !== "string") continue;
    const trimmed = raw.trim();
    if (STRICT_UUID_REGEX.test(trimmed)) {
      seen.add(trimmed.toLowerCase());
    }
  }
  return Array.from(seen);
}

function normalizeTextIds(
  ids?: readonly (string | null | undefined)[],
): string[] {
  if (!ids || ids.length === 0) return [];
  const seen = new Set<string>();
  for (const raw of ids) {
    if (typeof raw !== "string") continue;
    const trimmed = raw.trim();
    if (trimmed.length > 0) {
      seen.add(trimmed);
    }
  }
  return Array.from(seen);
}

export function formatEntityDisplayLabel(
  name: string,
  code?: string | null,
): string {
  const cleanName = name.trim();
  const cleanCode = code?.trim();
  if (!cleanCode) return cleanName;
  if (cleanName.endsWith(`(${cleanCode})`)) return cleanName;
  return `${cleanName} (${cleanCode})`;
}

export function formatDisplayLabelWithStatus(
  label: string,
  statusLabel: string | null,
): string {
  return statusLabel ? `${label} (${statusLabel})` : label;
}

function resolveCentreStatusLabel(
  status: string | null | undefined,
  lifecycleState: string | null | undefined,
): { statusLabel: string | null; isActive: boolean } {
  const st = (status ?? "active").toLowerCase();
  const lc = (lifecycleState ?? "ACTIVE").toUpperCase();
  if (st === "closed" || lc === "RETIRED") {
    return { statusLabel: "Closed", isActive: false };
  }
  if (st === "blocked" || lc === "LOCKED") {
    return { statusLabel: "Blocked", isActive: false };
  }
  if (lc === "DRAFT") {
    return { statusLabel: "Inactive", isActive: false };
  }
  return { statusLabel: null, isActive: true };
}

export type CpcEntityKind =
  | "cost_centre"
  | "profit_centre"
  | "cost_category"
  | "account"
  | "account_group"
  | "voucher"
  | "stock_item"
  | "stock_group"
  | "godown"
  | "party"
  | "user"
  | "segment"
  | "internal_order"
  | "activity_type"
  | "split_template";

export interface ResolvedEntityLabel {
  id: string;
  kind: CpcEntityKind;
  name: string;
  code: string | null;
  label: string;
  statusLabel: string | null;
  displayLabelWithStatus: string;
  isActive: boolean;
}

export interface CpcEntityLabelRefs {
  costCentreIds?: string[];
  profitCentreIds?: string[];
  costCategoryIds?: string[];
  accountIds?: string[];
  accountGroupIds?: string[];
  voucherIds?: string[];
  stockItemIds?: string[];
  stockGroupIds?: string[];
  godownIds?: string[];
  partyIds?: string[];
  userIds?: string[];
  segmentIds?: string[];
  internalOrderIds?: string[];
  activityTypeIds?: string[];
  splitTemplateIds?: string[];
}

export interface CpcEntityLabelMap {
  /** Flat ID -> human label map (pass directly to stripOrResolveUuidsForDisplay / formatUuidSafeErrorText). */
  all: Map<string, string>;
  /** Flat ID -> human label with status suffix (e.g. "(Closed)" / "(Blocked)" / "(Inactive)"). */
  allWithStatus: Map<string, string>;
  meta: Map<string, ResolvedEntityLabel>;
  costCentres: Map<string, ResolvedEntityLabel>;
  profitCentres: Map<string, ResolvedEntityLabel>;
  costCategories: Map<string, ResolvedEntityLabel>;
  accounts: Map<string, ResolvedEntityLabel>;
  accountGroups: Map<string, ResolvedEntityLabel>;
  vouchers: Map<string, ResolvedEntityLabel>;
  stockItems: Map<string, ResolvedEntityLabel>;
  stockGroups: Map<string, ResolvedEntityLabel>;
  godowns: Map<string, ResolvedEntityLabel>;
  parties: Map<string, ResolvedEntityLabel>;
  users: Map<string, ResolvedEntityLabel>;
  segments: Map<string, ResolvedEntityLabel>;
  internalOrders: Map<string, ResolvedEntityLabel>;
  activityTypes: Map<string, ResolvedEntityLabel>;
  splitTemplates: Map<string, ResolvedEntityLabel>;
  getLabel: (
    id: string | null | undefined,
    fallback?: string,
    options?: { includeStatus?: boolean },
  ) => string;
}

function createEmptyLabelMap(): CpcEntityLabelMap {
  const all = new Map<string, string>();
  const allWithStatus = new Map<string, string>();
  const meta = new Map<string, ResolvedEntityLabel>();
  return {
    all,
    allWithStatus,
    meta,
    costCentres: new Map(),
    profitCentres: new Map(),
    costCategories: new Map(),
    accounts: new Map(),
    accountGroups: new Map(),
    vouchers: new Map(),
    stockItems: new Map(),
    stockGroups: new Map(),
    godowns: new Map(),
    parties: new Map(),
    users: new Map(),
    segments: new Map(),
    internalOrders: new Map(),
    activityTypes: new Map(),
    splitTemplates: new Map(),
    getLabel(
      id: string | null | undefined,
      fallback = "Unresolved reference",
      options?: { includeStatus?: boolean },
    ): string {
      if (!id || !id.trim()) return fallback;
      const trimmed = id.trim();
      const map = options?.includeStatus ? allWithStatus : all;
      const hit = map.get(trimmed) ?? map.get(trimmed.toLowerCase());
      if (hit) return hit;
      if (STRICT_UUID_REGEX.test(trimmed)) return fallback;
      return trimmed;
    },
  };
}

function registerLabel(
  result: CpcEntityLabelMap,
  bucket: Map<string, ResolvedEntityLabel>,
  entry: ResolvedEntityLabel,
): void {
  bucket.set(entry.id, entry);
  result.meta.set(entry.id, entry);
  result.all.set(entry.id, entry.label);
  result.allWithStatus.set(entry.id, entry.displayLabelWithStatus);
}

/**
 * Batch-resolves UUID and user text IDs across CPC, accounting, inventory, and auth tables
 * inside an active tenant transaction. Empty arrays and malformed non-UUIDs are ignored safely.
 */
export async function resolveCpcEntityLabelsInTx(
  tx: Tx,
  companyId: string,
  refs: CpcEntityLabelRefs,
): Promise<CpcEntityLabelMap> {
  const result = createEmptyLabelMap();
  if (!isValidUuid(companyId)) {
    return result;
  }

  const ccIds = normalizeUuidIds(refs.costCentreIds);
  const pcIds = normalizeUuidIds(refs.profitCentreIds);
  const catIds = normalizeUuidIds(refs.costCategoryIds);
  const acctIds = normalizeUuidIds(refs.accountIds);
  const partyIds = normalizeUuidIds(refs.partyIds);
  const acctUnionIds = Array.from(new Set([...acctIds, ...partyIds]));
  const agIds = normalizeUuidIds(refs.accountGroupIds);
  const vIds = normalizeUuidIds(refs.voucherIds);
  const siIds = normalizeUuidIds(refs.stockItemIds);
  const sgIds = normalizeUuidIds(refs.stockGroupIds);
  const gdIds = normalizeUuidIds(refs.godownIds);
  const rawUserIds = normalizeTextIds(refs.userIds);
  const segIds = normalizeUuidIds(refs.segmentIds);
  const ioIds = normalizeUuidIds(refs.internalOrderIds);
  const atIds = normalizeUuidIds(refs.activityTypeIds);
  const tplIds = normalizeUuidIds(refs.splitTemplateIds);

  const dbUserIds: string[] = [];
  for (const uid of rawUserIds) {
    if (uid.toLowerCase() === "system") {
      registerLabel(result, result.users, {
        id: uid,
        kind: "user",
        name: "System",
        code: null,
        label: "System",
        statusLabel: null,
        displayLabelWithStatus: "System",
        isActive: true,
      });
    } else {
      dbUserIds.push(uid);
    }
  }

  const hasAnyDbQuery =
    ccIds.length > 0 ||
    pcIds.length > 0 ||
    catIds.length > 0 ||
    acctUnionIds.length > 0 ||
    agIds.length > 0 ||
    vIds.length > 0 ||
    siIds.length > 0 ||
    sgIds.length > 0 ||
    gdIds.length > 0 ||
    dbUserIds.length > 0 ||
    segIds.length > 0 ||
    ioIds.length > 0 ||
    atIds.length > 0 ||
    tplIds.length > 0;

  if (!hasAnyDbQuery) {
    return result;
  }

  const caps = await getCpcSchemaCapsInTx(tx);
  let hasReportingSegmentTable = false;
  if (segIds.length > 0) {
    const segTblRows = await tx.execute<{ table_name: string }>(sql`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = current_schema()
        AND table_name = 'reporting_segment'
      LIMIT 1
    `);
    hasReportingSegmentTable = segTblRows.length > 0;
  }

  const tasks: Array<Promise<void>> = [];

  if (ccIds.length > 0) {
    tasks.push(
      tx
        .execute<{
          id: string;
          name: string;
          code: string | null;
          status: string;
          lifecycle_state: string;
        }>(
          sql`
          SELECT
            id::text AS id,
            name,
            code,
            status,
            ${caps.costCentreLifecycle ? sql`COALESCE(lifecycle_state, 'ACTIVE')` : sql`'ACTIVE'`} AS lifecycle_state
          FROM cost_centre
          WHERE company_id = ${companyId}::uuid
            AND id IN (${sql.join(
              ccIds.map((id) => sql`${id}::uuid`),
              sql`, `,
            )})
        `,
        )
        .then((rows) => {
          for (const r of rows) {
            const label = formatEntityDisplayLabel(r.name, r.code);
            const st = resolveCentreStatusLabel(r.status, r.lifecycle_state);
            registerLabel(result, result.costCentres, {
              id: r.id,
              kind: "cost_centre",
              name: r.name,
              code: r.code,
              label,
              statusLabel: st.statusLabel,
              displayLabelWithStatus: formatDisplayLabelWithStatus(
                label,
                st.statusLabel,
              ),
              isActive: st.isActive,
            });
          }
        }),
    );
  }

  if (pcIds.length > 0) {
    tasks.push(
      tx
        .execute<{
          id: string;
          name: string;
          code: string | null;
          status: string;
          lifecycle_state: string;
        }>(
          sql`
          SELECT
            id::text AS id,
            name,
            code,
            status,
            ${caps.costCentreLifecycle ? sql`COALESCE(lifecycle_state, 'ACTIVE')` : sql`'ACTIVE'`} AS lifecycle_state
          FROM profit_centre
          WHERE company_id = ${companyId}::uuid
            AND id IN (${sql.join(
              pcIds.map((id) => sql`${id}::uuid`),
              sql`, `,
            )})
        `,
        )
        .then((rows) => {
          for (const r of rows) {
            const label = formatEntityDisplayLabel(r.name, r.code);
            const st = resolveCentreStatusLabel(r.status, r.lifecycle_state);
            registerLabel(result, result.profitCentres, {
              id: r.id,
              kind: "profit_centre",
              name: r.name,
              code: r.code,
              label,
              statusLabel: st.statusLabel,
              displayLabelWithStatus: formatDisplayLabelWithStatus(
                label,
                st.statusLabel,
              ),
              isActive: st.isActive,
            });
          }
        }),
    );
  }

  if (catIds.length > 0) {
    tasks.push(
      tx
        .execute<{
          id: string;
          name: string;
          code: string | null;
          active: boolean;
        }>(
          sql`
          SELECT id::text AS id, name, code, active
          FROM cost_category
          WHERE company_id = ${companyId}::uuid
            AND id IN (${sql.join(
              catIds.map((id) => sql`${id}::uuid`),
              sql`, `,
            )})
        `,
        )
        .then((rows) => {
          for (const r of rows) {
            const label = formatEntityDisplayLabel(r.name, r.code);
            const statusLabel = r.active ? null : "Inactive";
            registerLabel(result, result.costCategories, {
              id: r.id,
              kind: "cost_category",
              name: r.name,
              code: r.code,
              label,
              statusLabel,
              displayLabelWithStatus: formatDisplayLabelWithStatus(
                label,
                statusLabel,
              ),
              isActive: Boolean(r.active),
            });
          }
        }),
    );
  }

  if (acctUnionIds.length > 0) {
    const acctIdSet = new Set(acctIds);
    const partyIdSet = new Set(partyIds);
    tasks.push(
      tx
        .execute<{
          id: string;
          name: string;
          code: string | null;
          is_archived: boolean;
          is_party: boolean;
        }>(
          sql`
          SELECT id::text AS id, name, code, is_archived, is_party
          FROM account
          WHERE company_id = ${companyId}::uuid
            AND id IN (${sql.join(
              acctUnionIds.map((id) => sql`${id}::uuid`),
              sql`, `,
            )})
        `,
        )
        .then((rows) => {
          for (const r of rows) {
            const label = formatEntityDisplayLabel(r.name, r.code);
            const isActive = !r.is_archived;
            const statusLabel = isActive ? null : "Inactive";
            const displayLabelWithStatus = formatDisplayLabelWithStatus(
              label,
              statusLabel,
            );
            if (acctIdSet.has(r.id)) {
              registerLabel(result, result.accounts, {
                id: r.id,
                kind: "account",
                name: r.name,
                code: r.code,
                label,
                statusLabel,
                displayLabelWithStatus,
                isActive,
              });
            }
            if (partyIdSet.has(r.id) || r.is_party) {
              registerLabel(result, result.parties, {
                id: r.id,
                kind: "party",
                name: r.name,
                code: r.code,
                label,
                statusLabel,
                displayLabelWithStatus,
                isActive,
              });
            }
          }
        }),
    );
  }

  if (agIds.length > 0) {
    tasks.push(
      tx
        .execute<{
          id: string;
          name: string;
          code: string | null;
          archived_at: string | null;
        }>(
          sql`
          SELECT id::text AS id, name, code, archived_at::text
          FROM account_group
          WHERE company_id = ${companyId}::uuid
            AND id IN (${sql.join(
              agIds.map((id) => sql`${id}::uuid`),
              sql`, `,
            )})
        `,
        )
        .then((rows) => {
          for (const r of rows) {
            const label = formatEntityDisplayLabel(r.name, r.code);
            const isActive = r.archived_at == null;
            const statusLabel = isActive ? null : "Inactive";
            registerLabel(result, result.accountGroups, {
              id: r.id,
              kind: "account_group",
              name: r.name,
              code: r.code,
              label,
              statusLabel,
              displayLabelWithStatus: formatDisplayLabelWithStatus(
                label,
                statusLabel,
              ),
              isActive,
            });
          }
        }),
    );
  }

  if (vIds.length > 0) {
    tasks.push(
      tx
        .execute<{
          id: string;
          voucher_number: string;
          voucher_type: string;
          status: string;
          is_cancelled: boolean;
        }>(
          sql`
          SELECT id::text AS id, voucher_number, voucher_type, status, is_cancelled
          FROM voucher
          WHERE company_id = ${companyId}::uuid
            AND id IN (${sql.join(
              vIds.map((id) => sql`${id}::uuid`),
              sql`, `,
            )})
        `,
        )
        .then((rows) => {
          for (const r of rows) {
            const num = r.voucher_number?.trim() || "Draft";
            const typeLabel = formatVoucherType(r.voucher_type, "ca_pro");
            const label = formatEntityDisplayLabel(num, typeLabel);
            const isActive = !r.is_cancelled && r.status !== "cancelled";
            const statusLabel = isActive ? null : "Cancelled";
            registerLabel(result, result.vouchers, {
              id: r.id,
              kind: "voucher",
              name: num,
              code: typeLabel,
              label,
              statusLabel,
              displayLabelWithStatus: formatDisplayLabelWithStatus(
                label,
                statusLabel,
              ),
              isActive,
            });
          }
        }),
    );
  }

  if (siIds.length > 0) {
    tasks.push(
      tx
        .execute<{
          id: string;
          name: string;
          sku: string | null;
          is_active: boolean;
          status: string;
        }>(
          sql`
          SELECT id::text AS id, name, sku, is_active, status
          FROM stock_item
          WHERE company_id = ${companyId}::uuid
            AND id IN (${sql.join(
              siIds.map((id) => sql`${id}::uuid`),
              sql`, `,
            )})
        `,
        )
        .then((rows) => {
          for (const r of rows) {
            const label = formatEntityDisplayLabel(r.name, r.sku);
            const isActive = r.is_active && r.status !== "inactive";
            const statusLabel = isActive ? null : "Inactive";
            registerLabel(result, result.stockItems, {
              id: r.id,
              kind: "stock_item",
              name: r.name,
              code: r.sku,
              label,
              statusLabel,
              displayLabelWithStatus: formatDisplayLabelWithStatus(
                label,
                statusLabel,
              ),
              isActive,
            });
          }
        }),
    );
  }

  if (sgIds.length > 0) {
    tasks.push(
      tx
        .execute<{
          id: string;
          name: string;
          is_active: boolean;
        }>(
          sql`
          SELECT id::text AS id, name, is_active
          FROM stock_group
          WHERE company_id = ${companyId}::uuid
            AND id IN (${sql.join(
              sgIds.map((id) => sql`${id}::uuid`),
              sql`, `,
            )})
        `,
        )
        .then((rows) => {
          for (const r of rows) {
            const label = r.name.trim();
            const statusLabel = r.is_active ? null : "Inactive";
            registerLabel(result, result.stockGroups, {
              id: r.id,
              kind: "stock_group",
              name: r.name,
              code: null,
              label,
              statusLabel,
              displayLabelWithStatus: formatDisplayLabelWithStatus(
                label,
                statusLabel,
              ),
              isActive: Boolean(r.is_active),
            });
          }
        }),
    );
  }

  if (gdIds.length > 0) {
    tasks.push(
      tx
        .execute<{
          id: string;
          name: string;
          code: string | null;
          is_active: boolean;
        }>(
          sql`
          SELECT id::text AS id, name, code, is_active
          FROM godown
          WHERE company_id = ${companyId}::uuid
            AND id IN (${sql.join(
              gdIds.map((id) => sql`${id}::uuid`),
              sql`, `,
            )})
        `,
        )
        .then((rows) => {
          for (const r of rows) {
            const label = formatEntityDisplayLabel(r.name, r.code);
            const statusLabel = r.is_active ? null : "Inactive";
            registerLabel(result, result.godowns, {
              id: r.id,
              kind: "godown",
              name: r.name,
              code: r.code,
              label,
              statusLabel,
              displayLabelWithStatus: formatDisplayLabelWithStatus(
                label,
                statusLabel,
              ),
              isActive: Boolean(r.is_active),
            });
          }
        }),
    );
  }

  if (dbUserIds.length > 0) {
    tasks.push(
      tx
        .execute<{
          id: string;
          name: string | null;
          email: string;
        }>(
          sql`
          SELECT id, name, email
          FROM "user"
          WHERE id IN (${sql.join(
            dbUserIds.map((id) => sql`${id}`),
            sql`, `,
          )})
        `,
        )
        .then((rows) => {
          for (const r of rows) {
            const displayName =
              r.name?.trim() || r.email?.trim() || "Team member";
            registerLabel(result, result.users, {
              id: r.id,
              kind: "user",
              name: displayName,
              code: null,
              label: displayName,
              statusLabel: null,
              displayLabelWithStatus: displayName,
              isActive: true,
            });
          }
        }),
    );
  }

  if (segIds.length > 0 && hasReportingSegmentTable) {
    tasks.push(
      tx
        .execute<{
          id: string;
          name: string;
          code: string | null;
          active: boolean;
        }>(
          sql`
          SELECT id::text AS id, name, code, active
          FROM reporting_segment
          WHERE company_id = ${companyId}::uuid
            AND id IN (${sql.join(
              segIds.map((id) => sql`${id}::uuid`),
              sql`, `,
            )})
        `,
        )
        .then((rows) => {
          for (const r of rows) {
            const label = formatEntityDisplayLabel(r.name, r.code);
            const statusLabel = r.active ? null : "Inactive";
            registerLabel(result, result.segments, {
              id: r.id,
              kind: "segment",
              name: r.name,
              code: r.code,
              label,
              statusLabel,
              displayLabelWithStatus: formatDisplayLabelWithStatus(
                label,
                statusLabel,
              ),
              isActive: Boolean(r.active),
            });
          }
        }),
    );
  }

  if (ioIds.length > 0 && caps.hasInternalOrderTable) {
    tasks.push(
      tx
        .execute<{
          id: string;
          name: string;
          code: string | null;
          status: string;
        }>(
          sql`
          SELECT id::text AS id, name, code, status
          FROM cpc_internal_order
          WHERE company_id = ${companyId}::uuid
            AND id IN (${sql.join(
              ioIds.map((id) => sql`${id}::uuid`),
              sql`, `,
            )})
        `,
        )
        .then((rows) => {
          for (const r of rows) {
            const label = formatEntityDisplayLabel(r.name, r.code);
            const upper = (r.status ?? "ACTIVE").toUpperCase();
            const isActive = upper === "ACTIVE";
            const statusLabel = isActive
              ? null
              : upper === "CLOSED" || upper === "SETTLED"
                ? "Closed"
                : "Inactive";
            registerLabel(result, result.internalOrders, {
              id: r.id,
              kind: "internal_order",
              name: r.name,
              code: r.code,
              label,
              statusLabel,
              displayLabelWithStatus: formatDisplayLabelWithStatus(
                label,
                statusLabel,
              ),
              isActive,
            });
          }
        }),
    );
  }

  if (atIds.length > 0 && caps.hasActivityTypeTable) {
    tasks.push(
      tx
        .execute<{
          id: string;
          name: string;
          code: string | null;
          is_active: boolean;
        }>(
          sql`
          SELECT id::text AS id, name, code, is_active
          FROM cpc_activity_type
          WHERE company_id = ${companyId}::uuid
            AND id IN (${sql.join(
              atIds.map((id) => sql`${id}::uuid`),
              sql`, `,
            )})
        `,
        )
        .then((rows) => {
          for (const r of rows) {
            const label = formatEntityDisplayLabel(r.name, r.code);
            const statusLabel = r.is_active ? null : "Inactive";
            registerLabel(result, result.activityTypes, {
              id: r.id,
              kind: "activity_type",
              name: r.name,
              code: r.code,
              label,
              statusLabel,
              displayLabelWithStatus: formatDisplayLabelWithStatus(
                label,
                statusLabel,
              ),
              isActive: Boolean(r.is_active),
            });
          }
        }),
    );
  }

  if (tplIds.length > 0) {
    tasks.push(
      tx
        .execute<{
          id: string;
          name: string;
          is_active: boolean;
        }>(
          sql`
          SELECT id::text AS id, name, is_active
          FROM allocation_template
          WHERE company_id = ${companyId}::uuid
            AND id IN (${sql.join(
              tplIds.map((id) => sql`${id}::uuid`),
              sql`, `,
            )})
        `,
        )
        .then((rows) => {
          for (const r of rows) {
            const label = r.name.trim();
            const statusLabel = r.is_active ? null : "Inactive";
            registerLabel(result, result.splitTemplates, {
              id: r.id,
              kind: "split_template",
              name: r.name,
              code: null,
              label,
              statusLabel,
              displayLabelWithStatus: formatDisplayLabelWithStatus(
                label,
                statusLabel,
              ),
              isActive: Boolean(r.is_active),
            });
          }
        }),
    );
  }

  await Promise.all(tasks);
  return result;
}

/**
 * Replaces raw UUIDs in display text using a resolved ID->label map, or a clean fallback.
 */
export function stripOrResolveUuidsForDisplay(
  text: string,
  resolvedMap?: Map<string, string>,
  fallback = "Unresolved reference",
): string {
  if (!text) return text;
  const re = new RegExp(UUID_REGEX.source, "gi");
  return text.replace(re, (match) => {
    const direct =
      resolvedMap?.get(match) ?? resolvedMap?.get(match.toLowerCase());
    return direct ?? fallback;
  });
}

/**
 * Sanitizes error/warning strings so raw database UUIDs never leak to users.
 */
export function formatUuidSafeErrorText(
  msg: string,
  resolvedMap?: Map<string, string>,
): string {
  if (!msg) return msg;
  return stripOrResolveUuidsForDisplay(msg, resolvedMap, "referenced record");
}
