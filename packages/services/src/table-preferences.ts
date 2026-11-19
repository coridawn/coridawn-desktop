import { sql } from "drizzle-orm";
import { z } from "zod";
import { createSql, withTenantTx } from "@indisoftpro/db";
import type { ReportScope } from "@indisoftpro/contracts";

const pgClient = createSql();

export const savedViewColumnStateSchema = z.object({
  id: z.string().min(1).max(80),
  label: z.string().min(1).max(80),
  visibleColumns: z.array(z.string()).optional(),
  columnOrder: z.array(z.string()).optional(),
  columnWidths: z
    .record(z.string(), z.number().int().min(48).max(960))
    .optional(),
  pinFirstColumn: z.boolean().optional(),
  groupId: z.string().uuid().nullable().optional(),
  includeSubgroups: z.boolean().optional(),
  search: z.string().max(400).optional(),
});

export const tablePreferenceConfigSchema = z.object({
  visibleColumns: z.array(z.string()).optional(),
  columnOrder: z.array(z.string()).optional(),
  columnWidths: z
    .record(z.string(), z.number().int().min(48).max(960))
    .optional(),
  pinFirstColumn: z.boolean().optional(),
  groupId: z.string().uuid().nullable().optional(),
  includeSubgroups: z.boolean().optional(),
  savedViews: z.array(savedViewColumnStateSchema).optional(),
});

export type SavedViewColumnState = z.infer<typeof savedViewColumnStateSchema>;
export type TablePreferenceConfig = z.infer<typeof tablePreferenceConfigSchema>;

export async function getTablePreference(
  scope: ReportScope,
  tableKey: string,
): Promise<TablePreferenceConfig | null> {
  const key = tableKey.trim();
  if (!key) return null;

  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const rows = await tx.execute<{ config: unknown }>(sql`
      SELECT config
      FROM user_table_preference
      WHERE company_id = ${scope.companyId}::uuid
        AND user_id = ${scope.userId}
        AND table_key = ${key}
      LIMIT 1
    `);
    const raw = rows[0]?.config;
    if (!raw || typeof raw !== "object") return null;
    const parsed = tablePreferenceConfigSchema.safeParse(raw);
    return parsed.success ? parsed.data : null;
  });
}

export async function saveTablePreference(
  scope: ReportScope,
  tableKey: string,
  config: TablePreferenceConfig,
): Promise<TablePreferenceConfig> {
  const key = tableKey.trim();
  if (!key) throw new Error("Table key is required.");
  const validated = tablePreferenceConfigSchema.parse(config);

  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    await tx.execute(sql`
      INSERT INTO user_table_preference (company_id, user_id, table_key, config)
      VALUES (
        ${scope.companyId}::uuid,
        ${scope.userId},
        ${key},
        ${JSON.stringify(validated)}::jsonb
      )
      ON CONFLICT (company_id, user_id, table_key)
      DO UPDATE SET
        config = EXCLUDED.config,
        updated_at = NOW()
    `);
    return validated;
  });
}

export async function resetTablePreference(
  scope: ReportScope,
  tableKey: string,
): Promise<void> {
  const key = tableKey.trim();
  if (!key) return;

  await withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    await tx.execute(sql`
      DELETE FROM user_table_preference
      WHERE company_id = ${scope.companyId}::uuid
        AND user_id = ${scope.userId}
        AND table_key = ${key}
    `);
  });
}
