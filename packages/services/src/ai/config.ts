import { sql } from "drizzle-orm";
import { createSql, withTenantTx } from "@indisoftpro/db";
import type { ReportScope } from "@indisoftpro/contracts";

const client = createSql();

export type AiConfig = {
  hostedEnabled: boolean;
  hostedDailyCap: number;
  localModel: string | null;
  consentAt: string | null;
  consentBy: string | null;
};

type Row = {
  hosted_enabled: boolean;
  hosted_daily_cap: number;
  local_model: string | null;
  consent_at: string | null;
  consent_by: string | null;
};

const DEFAULT_CONFIG: AiConfig = {
  hostedEnabled: false,
  hostedDailyCap: 20,
  localModel: null,
  consentAt: null,
  consentBy: null,
};

export interface AiConfigStore {
  get(scope: ReportScope): Promise<AiConfig>;
  /** The owner has to consent before a hosted model is ever called. */
  consent(
    scope: ReportScope,
    input: { hostedEnabled: boolean; localModel?: string | null },
  ): Promise<AiConfig>;
}

export function createAiConfigStore(): AiConfigStore {
  return {
    async get(scope) {
      const rows = await withTenantTx(client, scope.companyId, scope.userId, (tx) =>
        tx.execute<Row>(sql`
          SELECT hosted_enabled, hosted_daily_cap, local_model,
                 consent_at::text, consent_by
          FROM ai_config WHERE company_id = ${scope.companyId}::uuid`),
      );
      const row = rows[0];
      if (!row) return DEFAULT_CONFIG;
      return {
        hostedEnabled: row.hosted_enabled,
        hostedDailyCap: Number(row.hosted_daily_cap),
        localModel: row.local_model,
        consentAt: row.consent_at,
        consentBy: row.consent_by,
      };
    },

    async consent(scope, input) {
      const rows = await withTenantTx(client, scope.companyId, scope.userId, (tx) =>
        tx.execute<Row>(sql`
          INSERT INTO ai_config (company_id, hosted_enabled, local_model, consent_at, consent_by)
          VALUES (${scope.companyId}::uuid, ${input.hostedEnabled},
                  ${input.localModel ?? null},
                  ${input.hostedEnabled ? sql`NOW()` : sql`NULL`},
                  ${input.hostedEnabled ? scope.userId : null})
          ON CONFLICT (company_id) DO UPDATE SET
            hosted_enabled = EXCLUDED.hosted_enabled,
            local_model = EXCLUDED.local_model,
            consent_at = EXCLUDED.consent_at,
            consent_by = EXCLUDED.consent_by,
            updated_at = NOW()
          RETURNING hosted_enabled, hosted_daily_cap, local_model,
                    consent_at::text, consent_by`),
      );
      const row = rows[0]!;
      return {
        hostedEnabled: row.hosted_enabled,
        hostedDailyCap: Number(row.hosted_daily_cap),
        localModel: row.local_model,
        consentAt: row.consent_at,
        consentBy: row.consent_by,
      };
    },
  };
}
