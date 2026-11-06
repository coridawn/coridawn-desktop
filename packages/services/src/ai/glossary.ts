import { sql } from "drizzle-orm";
import { createSql, withTenantTx } from "@indisoftpro/db";
import type { ReportScope } from "@indisoftpro/contracts";

const client = createSql();

export type GlossaryKind = "party" | "item" | "category";

export type GlossaryEntry = {
  id: string;
  kind: GlossaryKind;
  term: string;
  label: string;
  targetId: string;
};

type Row = {
  id: string;
  kind: GlossaryKind;
  term: string;
  label: string;
  target_id: string;
};

function toEntry(row: Row): GlossaryEntry {
  return {
    id: row.id,
    kind: row.kind,
    term: row.term,
    label: row.label,
    targetId: row.target_id,
  };
}

/**
 * What this company calls its parties and items. Written when a user corrects
 * a fuzzy match, read by the matcher before it falls back to a name search.
 */
export interface AiGlossary {
  remember(
    scope: ReportScope,
    entry: {
      kind: GlossaryKind;
      term: string;
      label: string;
      targetId: string;
    },
  ): Promise<void>;
  resolve(
    scope: ReportScope,
    kind: GlossaryKind,
    term: string,
  ): Promise<GlossaryEntry | null>;
  list(scope: ReportScope, kind?: GlossaryKind): Promise<GlossaryEntry[]>;
}

export function createAiGlossary(): AiGlossary {
  return {
    async remember(scope, entry) {
      await withTenantTx(client, scope.companyId, scope.userId, (tx) =>
        tx.execute(sql`
          INSERT INTO ai_glossary (company_id, kind, term, label, target_id, created_by)
          VALUES (${scope.companyId}::uuid, ${entry.kind},
                  ${entry.term.trim().toLowerCase().slice(0, 120)}, ${entry.label.slice(0, 120)},
                  ${entry.targetId}::uuid, ${scope.userId})
          ON CONFLICT (company_id, kind, term)
          DO UPDATE SET label = EXCLUDED.label, target_id = EXCLUDED.target_id`),
      );
    },

    async resolve(scope, kind, term) {
      const rows = await withTenantTx(
        client,
        scope.companyId,
        scope.userId,
        (tx) =>
          tx.execute<Row>(sql`
          SELECT id, kind, term, label, target_id
          FROM ai_glossary
          WHERE company_id = ${scope.companyId}::uuid AND kind = ${kind}
            AND term = ${term.trim().toLowerCase()}
          LIMIT 1`),
      );
      const row = rows[0];
      return row ? toEntry(row) : null;
    },

    async list(scope, kind) {
      const rows = await withTenantTx(
        client,
        scope.companyId,
        scope.userId,
        (tx) =>
          tx.execute<Row>(sql`
          SELECT id, kind, term, label, target_id
          FROM ai_glossary
          WHERE company_id = ${scope.companyId}::uuid
            ${kind ? sql`AND kind = ${kind}` : sql``}
          ORDER BY term`),
      );
      return rows.map(toEntry);
    },
  };
}
