import { sql } from "drizzle-orm";
import { createSql, withTenantTx } from "@indisoftpro/db";
import type { ReportScope } from "@indisoftpro/contracts";

const pgClient = createSql();

export interface ResolvedEntity {
  id: string;
  name: string;
  secondary?: string | null;
}

export interface BatchedEntityLookupRequest {
  userIds?: string[];
  partyIds?: string[];
  accountIds?: string[];
  costCentreIds?: string[];
  profitCentreIds?: string[];
  itemIds?: string[];
  godownIds?: string[];
}

export interface BatchedEntityLookupResult {
  users: Record<string, ResolvedEntity>;
  parties: Record<string, ResolvedEntity>;
  accounts: Record<string, ResolvedEntity>;
  costCentres: Record<string, ResolvedEntity>;
  profitCentres: Record<string, ResolvedEntity>;
  items: Record<string, ResolvedEntity>;
  godowns: Record<string, ResolvedEntity>;
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function dedupUuids(ids?: string[]): string[] {
  if (!ids || ids.length === 0) return [];
  const seen = new Set<string>();
  for (const id of ids) {
    const t = id?.trim();
    if (t && UUID_RE.test(t)) seen.add(t);
  }
  return Array.from(seen);
}

function dedupStrings(ids?: string[]): string[] {
  if (!ids || ids.length === 0) return [];
  const seen = new Set<string>();
  for (const id of ids) {
    const t = id?.trim();
    if (t) seen.add(t);
  }
  return Array.from(seen);
}

/**
 * Resolves heterogeneous entity foreign keys in batched SQL queries (zero N+1 lookups)
 * strictly inside the tenant's RLS-enforced transaction context.
 */
export async function resolveEntitiesBatch(
  scope: ReportScope,
  req: BatchedEntityLookupRequest,
): Promise<BatchedEntityLookupResult> {
  const userIds = dedupStrings(req.userIds);
  const partyIds = dedupUuids(req.partyIds);
  const accountIds = dedupUuids(req.accountIds);
  const ccIds = dedupUuids(req.costCentreIds);
  const pcIds = dedupUuids(req.profitCentreIds);
  const itemIds = dedupUuids(req.itemIds);
  const godownIds = dedupUuids(req.godownIds);

  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const out: BatchedEntityLookupResult = {
      users: {},
      parties: {},
      accounts: {},
      costCentres: {},
      profitCentres: {},
      items: {},
      godowns: {},
    };

    const [
      userRows,
      partyRows,
      accountRows,
      ccRows,
      pcRows,
      itemRows,
      godownRows,
    ] = await Promise.all([
      userIds.length > 0
        ? tx.execute<{ id: string; name: string | null; email: string }>(sql`
            SELECT u.id, u.name, u.email
            FROM "user" u
            JOIN membership m ON m.user_id = u.id
            WHERE m.company_id = ${scope.companyId}::uuid
              AND u.id = ANY(${userIds}::text[])
          `)
        : Promise.resolve([]),
      partyIds.length > 0
        ? tx.execute<{ id: string; name: string; gstin: string | null }>(sql`
            SELECT id::text, name, gstin
            FROM party
            WHERE company_id = ${scope.companyId}::uuid
              AND id = ANY(${partyIds}::uuid[])
          `)
        : Promise.resolve([]),
      accountIds.length > 0
        ? tx.execute<{ id: string; name: string; code: string | null }>(sql`
            SELECT id::text, name, code
            FROM account
            WHERE company_id = ${scope.companyId}::uuid
              AND id = ANY(${accountIds}::uuid[])
          `)
        : Promise.resolve([]),
      ccIds.length > 0
        ? tx.execute<{ id: string; name: string; code: string | null }>(sql`
            SELECT id::text, name, code
            FROM cost_centre
            WHERE company_id = ${scope.companyId}::uuid
              AND id = ANY(${ccIds}::uuid[])
          `)
        : Promise.resolve([]),
      pcIds.length > 0
        ? tx.execute<{ id: string; name: string; code: string | null }>(sql`
            SELECT id::text, name, code
            FROM profit_centre
            WHERE company_id = ${scope.companyId}::uuid
              AND id = ANY(${pcIds}::uuid[])
          `)
        : Promise.resolve([]),
      itemIds.length > 0
        ? tx.execute<{ id: string; name: string; hsn_sac: string | null }>(sql`
            SELECT id::text, name, hsn_sac
            FROM stock_item
            WHERE company_id = ${scope.companyId}::uuid
              AND id = ANY(${itemIds}::uuid[])
          `)
        : Promise.resolve([]),
      godownIds.length > 0
        ? tx.execute<{ id: string; name: string; code: string | null }>(sql`
            SELECT id::text, name, code
            FROM godown
            WHERE company_id = ${scope.companyId}::uuid
              AND id = ANY(${godownIds}::uuid[])
          `)
        : Promise.resolve([]),
    ]);

    for (const r of userRows) {
      out.users[r.id] = {
        id: r.id,
        name: r.name?.trim() || r.email,
        secondary: r.name?.trim() ? r.email : null,
      };
    }
    for (const r of partyRows) {
      out.parties[r.id] = { id: r.id, name: r.name, secondary: r.gstin };
    }
    for (const r of accountRows) {
      out.accounts[r.id] = { id: r.id, name: r.name, secondary: r.code };
    }
    for (const r of ccRows) {
      out.costCentres[r.id] = { id: r.id, name: r.name, secondary: r.code };
    }
    for (const r of pcRows) {
      out.profitCentres[r.id] = { id: r.id, name: r.name, secondary: r.code };
    }
    for (const r of itemRows) {
      out.items[r.id] = { id: r.id, name: r.name, secondary: r.hsn_sac };
    }
    for (const r of godownRows) {
      out.godowns[r.id] = { id: r.id, name: r.name, secondary: r.code };
    }

    return out;
  });
}
