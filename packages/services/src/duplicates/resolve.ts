import { sql } from "drizzle-orm";
import type { ReportScope } from "@coridawn/contracts";
import {
  createDb,
  createSql,
  recordAuditLogInTx,
  withTenantTx,
} from "@coridawn/db";
import { mergeLedgers } from "../accounts/index";
import { getDuplicatePolicy } from "./duplicate-policy";
import { enforceDuplicatesInTx } from "./guard";
import { normalizeIdentifierKey, normalizeMasterNameKey } from "./normalize";
import type {
  DuplicateEntityType,
  DuplicateGroupEntry,
  ResolveDuplicateInput,
} from "./types";

const pgClient = createSql();
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(val: string | null | undefined): val is string {
  return typeof val === "string" && UUID_RE.test(val);
}

export async function listCompanyDuplicates(
  scope: Pick<ReportScope, "companyId" | "userId">,
  companyHandle?: string | null,
): Promise<{
  groups: DuplicateGroupEntry[];
  indexStatuses: Array<{
    indexName: string;
    entity: string;
    status: string;
    duplicateGroupCount: number;
  }>;
}> {
  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const groups: DuplicateGroupEntry[] = [];

    const groupByNorm = <
      T extends {
        id: string;
        label: string;
        subLabel?: string | null;
        normKey: string;
        scopeKey?: string;
        usageCount?: number;
      },
    >(
      entity: DuplicateEntityType,
      keyField: string,
      rows: T[],
    ) => {
      const buckets = new Map<string, T[]>();
      for (const r of rows) {
        if (!r.normKey) continue;
        const k = `${r.scopeKey ?? "company"}::${r.normKey}`;
        const arr = buckets.get(k) ?? [];
        arr.push(r);
        buckets.set(k, arr);
      }
      const policy = getDuplicatePolicy(entity);
      for (const [, list] of buckets) {
        if (list.length > 1) {
          groups.push({
            groupKey: `${entity}:${keyField}:${list[0]!.normKey}:${list[0]!.scopeKey ?? "company"}`,
            entity,
            keyField,
            normalizedValue: list[0]!.normKey,
            records: list.map((r) => ({
              id: r.id,
              label: r.label,
              subLabel: r.subLabel ?? null,
              href: policy.buildHref(r.id, companyHandle),
              usageCount: r.usageCount,
            })),
          });
        }
      }
    };

    const units = await tx.execute<{
      id: string;
      name: string;
      symbol: string | null;
      usage_count: number;
    }>(sql`
      SELECT u.id::text, u.name, u.symbol,
             (SELECT count(*)::int FROM stock_item si WHERE si.unit_id = u.id) AS usage_count
      FROM unit u
      WHERE u.company_id = ${scope.companyId}::uuid AND COALESCE(u.is_active, true) = true
      ORDER BY u.created_at ASC
    `);
    groupByNorm(
      "unit",
      "name",
      units.map((u) => ({
        id: u.id,
        label: u.name,
        subLabel: u.symbol,
        normKey: normalizeMasterNameKey(u.name),
        usageCount: u.usage_count,
      })),
    );
    groupByNorm(
      "unit",
      "symbol",
      units
        .filter((u) => u.symbol)
        .map((u) => ({
          id: u.id,
          label: u.name,
          subLabel: `Symbol: ${u.symbol}`,
          normKey: normalizeIdentifierKey(u.symbol),
          usageCount: u.usage_count,
        })),
    );

    const items = await tx.execute<{
      id: string;
      name: string;
      sku: string | null;
      barcode: string | null;
    }>(sql`
      SELECT id::text, name, sku, barcode
      FROM stock_item
      WHERE company_id = ${scope.companyId}::uuid AND COALESCE(is_active, true) = true
      ORDER BY created_at ASC
    `);
    groupByNorm(
      "stock_item",
      "name",
      items.map((i) => ({
        id: i.id,
        label: i.name,
        subLabel: i.sku ? `SKU: ${i.sku}` : null,
        normKey: normalizeMasterNameKey(i.name),
      })),
    );
    groupByNorm(
      "stock_item",
      "sku",
      items
        .filter((i) => i.sku)
        .map((i) => ({
          id: i.id,
          label: i.name,
          subLabel: `SKU: ${i.sku}`,
          normKey: normalizeIdentifierKey(i.sku),
        })),
    );

    const stockGroups = await tx.execute<{
      id: string;
      name: string;
      parent_id: string | null;
    }>(sql`
      SELECT id::text, name, parent_id::text
      FROM stock_group
      WHERE company_id = ${scope.companyId}::uuid AND COALESCE(is_active, true) = true
    `);
    groupByNorm(
      "stock_group",
      "name",
      stockGroups.map((g) => ({
        id: g.id,
        label: g.name,
        normKey: normalizeMasterNameKey(g.name),
        scopeKey: g.parent_id ?? "root",
      })),
    );

    const godowns = await tx.execute<{
      id: string;
      name: string;
      code: string | null;
    }>(sql`
      SELECT id::text, name, code FROM godown
      WHERE company_id = ${scope.companyId}::uuid AND COALESCE(is_active, true) = true
    `);
    groupByNorm(
      "godown",
      "name",
      godowns.map((g) => ({
        id: g.id,
        label: g.name,
        subLabel: g.code,
        normKey: normalizeMasterNameKey(g.name),
      })),
    );

    const accounts = await tx.execute<{
      id: string;
      name: string;
      is_party: boolean;
      gstin: string | null;
    }>(sql`
      SELECT id::text, name, COALESCE(is_party, false) AS is_party, gstin
      FROM account
      WHERE company_id = ${scope.companyId}::uuid AND COALESCE(is_archived, false) = false
    `);
    groupByNorm(
      "party",
      "name",
      accounts.map((a) => ({
        id: a.id,
        label: a.name,
        subLabel: a.gstin
          ? `GSTIN: ${a.gstin}`
          : a.is_party
            ? "Party"
            : "Ledger",
        normKey: normalizeMasterNameKey(a.name),
      })),
    );

    const indexStatuses = await tx.execute<{
      indexName: string;
      entity: string;
      status: string;
      duplicateGroupCount: number;
    }>(sql`
      SELECT index_name AS "indexName", entity, status, duplicate_group_count AS "duplicateGroupCount"
      FROM duplicate_index_status
      ORDER BY index_name
    `);

    return { groups, indexStatuses };
  });
}

export async function resolveCompanyDuplicate(
  scope: ReportScope,
  input: ResolveDuplicateInput,
): Promise<{ ok: true; message: string }> {
  if (!isUuid(input.targetId)) {
    throw new Error("Invalid target record ID.");
  }

  if (input.action === "merge") {
    if (!isUuid(input.sourceId) || input.sourceId === input.targetId) {
      throw new Error("Select a different source record to merge.");
    }
    if (input.entity === "party" || input.entity === "ledger") {
      await mergeLedgers(scope, {
        keepAccountId: input.targetId,
        mergeAccountId: input.sourceId,
      });
      return {
        ok: true,
        message: "Merged duplicate account references safely.",
      };
    }

    await withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
      if (input.entity === "unit") {
        await tx.execute(sql`
          UPDATE stock_item
          SET unit_id = ${input.targetId}::uuid
          WHERE company_id = ${scope.companyId}::uuid AND unit_id = ${input.sourceId}::uuid
        `);
        await tx.execute(sql`
          UPDATE stock_item
          SET alternate_unit_id = ${input.targetId}::uuid
          WHERE company_id = ${scope.companyId}::uuid AND alternate_unit_id = ${input.sourceId}::uuid
        `);
        await tx.execute(sql`
          UPDATE unit SET is_active = false, updated_at = now()
          WHERE company_id = ${scope.companyId}::uuid AND id = ${input.sourceId}::uuid
        `);
      } else if (input.entity === "stock_group") {
        await tx.execute(sql`
          UPDATE stock_item SET stock_group_id = ${input.targetId}::uuid
          WHERE company_id = ${scope.companyId}::uuid AND stock_group_id = ${input.sourceId}::uuid
        `);
        await tx.execute(sql`
          UPDATE stock_group SET is_active = false, updated_at = now()
          WHERE company_id = ${scope.companyId}::uuid AND id = ${input.sourceId}::uuid AND COALESCE(is_primary, false) = false
        `);
      } else if (input.entity === "stock_category") {
        await tx.execute(sql`
          UPDATE stock_item SET stock_category_id = ${input.targetId}::uuid
          WHERE company_id = ${scope.companyId}::uuid AND stock_category_id = ${input.sourceId}::uuid
        `);
        await tx.execute(sql`
          UPDATE stock_category SET is_active = false, updated_at = now()
          WHERE company_id = ${scope.companyId}::uuid AND id = ${input.sourceId}::uuid
        `);
      } else if (input.entity === "godown") {
        await tx.execute(sql`
          UPDATE stock_item SET default_godown_id = ${input.targetId}::uuid
          WHERE company_id = ${scope.companyId}::uuid AND default_godown_id = ${input.sourceId}::uuid
        `);
        await tx.execute(sql`
          UPDATE godown SET is_active = false, updated_at = now()
          WHERE company_id = ${scope.companyId}::uuid AND id = ${input.sourceId}::uuid AND COALESCE(is_default, false) = false
        `);
      } else if (input.entity === "stock_item") {
        await tx.execute(sql`
          UPDATE voucher_stock_line SET stock_item_id = ${input.targetId}::uuid
          WHERE company_id = ${scope.companyId}::uuid AND stock_item_id = ${input.sourceId}::uuid
        `);
        await tx.execute(sql`
          UPDATE stock_item SET is_active = false, updated_at = now()
          WHERE company_id = ${scope.companyId}::uuid AND id = ${input.sourceId}::uuid
        `);
      }
      await recordAuditLogInTx(tx, {
        companyId: scope.companyId,
        userId: scope.userId,
        action: "duplicate_merge",
        entityType: input.entity,
        entityId: input.targetId,
        changes: {
          keepId: input.targetId,
          deactivatedSourceId: input.sourceId,
        },
      });
    });
    return {
      ok: true,
      message:
        "Merged duplicate references and deactivated the redundant record.",
    };
  }

  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    if (input.action === "rename") {
      const nextName = input.newName?.trim();
      if (!nextName) throw new Error("Enter a new unique name.");
      await enforceDuplicatesInTx(
        tx,
        scope,
        input.entity,
        { name: nextName },
        { excludeId: input.targetId, enforceSoftAck: false },
      );
      if (input.entity === "stock_item") {
        await tx.execute(
          sql`UPDATE stock_item SET name = ${nextName}, updated_at = now() WHERE company_id = ${scope.companyId}::uuid AND id = ${input.targetId}::uuid`,
        );
      } else if (input.entity === "unit") {
        await tx.execute(
          sql`UPDATE unit SET name = ${nextName}, updated_at = now() WHERE company_id = ${scope.companyId}::uuid AND id = ${input.targetId}::uuid`,
        );
      } else if (input.entity === "stock_group") {
        await tx.execute(
          sql`UPDATE stock_group SET name = ${nextName}, updated_at = now() WHERE company_id = ${scope.companyId}::uuid AND id = ${input.targetId}::uuid`,
        );
      } else if (input.entity === "stock_category") {
        await tx.execute(
          sql`UPDATE stock_category SET name = ${nextName}, updated_at = now() WHERE company_id = ${scope.companyId}::uuid AND id = ${input.targetId}::uuid`,
        );
      } else if (input.entity === "godown") {
        await tx.execute(
          sql`UPDATE godown SET name = ${nextName}, updated_at = now() WHERE company_id = ${scope.companyId}::uuid AND id = ${input.targetId}::uuid`,
        );
      } else if (input.entity === "party" || input.entity === "ledger") {
        await tx.execute(
          sql`UPDATE account SET name = ${nextName}, updated_at = now() WHERE company_id = ${scope.companyId}::uuid AND id = ${input.targetId}::uuid`,
        );
      } else if (input.entity === "cost_centre") {
        await tx.execute(
          sql`UPDATE cost_centre SET name = ${nextName}, updated_at = now() WHERE company_id = ${scope.companyId}::uuid AND id = ${input.targetId}::uuid`,
        );
      } else if (input.entity === "profit_centre") {
        await tx.execute(
          sql`UPDATE profit_centre SET name = ${nextName}, updated_at = now() WHERE company_id = ${scope.companyId}::uuid AND id = ${input.targetId}::uuid`,
        );
      }
      await recordAuditLogInTx(tx, {
        companyId: scope.companyId,
        userId: scope.userId,
        action: "duplicate_rename",
        entityType: input.entity,
        entityId: input.targetId,
        changes: { newName: nextName },
      });
      return { ok: true, message: `Renamed record to "${nextName}".` };
    }

    if (input.entity === "stock_item") {
      await tx.execute(
        sql`UPDATE stock_item SET is_active = false, updated_at = now() WHERE company_id = ${scope.companyId}::uuid AND id = ${input.targetId}::uuid`,
      );
    } else if (input.entity === "unit") {
      await tx.execute(
        sql`UPDATE unit SET is_active = false, updated_at = now() WHERE company_id = ${scope.companyId}::uuid AND id = ${input.targetId}::uuid`,
      );
    } else if (input.entity === "stock_group") {
      await tx.execute(
        sql`UPDATE stock_group SET is_active = false, updated_at = now() WHERE company_id = ${scope.companyId}::uuid AND id = ${input.targetId}::uuid AND COALESCE(is_primary, false) = false`,
      );
    } else if (input.entity === "stock_category") {
      await tx.execute(
        sql`UPDATE stock_category SET is_active = false, updated_at = now() WHERE company_id = ${scope.companyId}::uuid AND id = ${input.targetId}::uuid`,
      );
    } else if (input.entity === "godown") {
      await tx.execute(
        sql`UPDATE godown SET is_active = false, updated_at = now() WHERE company_id = ${scope.companyId}::uuid AND id = ${input.targetId}::uuid AND COALESCE(is_default, false) = false`,
      );
    } else if (input.entity === "party" || input.entity === "ledger") {
      await tx.execute(
        sql`UPDATE account SET is_archived = true, updated_at = now() WHERE company_id = ${scope.companyId}::uuid AND id = ${input.targetId}::uuid AND COALESCE(is_system, false) = false`,
      );
    } else if (input.entity === "cost_centre") {
      await tx.execute(
        sql`UPDATE cost_centre SET status = 'closed', updated_at = now() WHERE company_id = ${scope.companyId}::uuid AND id = ${input.targetId}::uuid`,
      );
    } else if (input.entity === "profit_centre") {
      await tx.execute(
        sql`UPDATE profit_centre SET status = 'closed', updated_at = now() WHERE company_id = ${scope.companyId}::uuid AND id = ${input.targetId}::uuid`,
      );
    }
    await recordAuditLogInTx(tx, {
      companyId: scope.companyId,
      userId: scope.userId,
      action: "duplicate_deactivate",
      entityType: input.entity,
      entityId: input.targetId,
      changes: { isActive: false },
    });
    return { ok: true, message: "Deactivated redundant duplicate record." };
  });
}

type Tx = ReturnType<typeof createDb>;
// Keep CreateDb type referenced cleanly
export type { Tx as DuplicateResolveTx };
export { createDb };
