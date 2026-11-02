import { sql } from "drizzle-orm";
import { createSql, withTenantTx } from "@indisoftpro/db";
import type { ReportScope } from "@indisoftpro/contracts";

const client = createSql();

export type AiConfig = {
  hostedEnabled: boolean;
  hostedDailyCap: number;
  hostedDailyCount: number;
  hostedDailyDate: string | null;
  localModel: string | null;
  consentAt: string | null;
  consentBy: string | null;
};

export type HostedCallReservation =
  "allowed" | "disabled" | "consent_required" | "cap_exceeded";

type Row = {
  hosted_enabled: boolean;
  hosted_daily_cap: number;
  hosted_daily_count: number;
  hosted_daily_date: string | null;
  local_model: string | null;
  consent_at: string | null;
  consent_by: string | null;
};

const DEFAULT_CONFIG: AiConfig = {
  hostedEnabled: false,
  hostedDailyCap: 20,
  hostedDailyCount: 0,
  hostedDailyDate: null,
  localModel: null,
  consentAt: null,
  consentBy: null,
};

export function indiaCalendarDate(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((entry) => entry.type === type)?.value;
  const year = part("year");
  const month = part("month");
  const day = part("day");
  if (!year || !month || !day) {
    throw new Error("Could not determine the India calendar date.");
  }
  return `${year}-${month}-${day}`;
}

export interface AiConfigStore {
  get(scope: ReportScope): Promise<AiConfig>;
  reserveHostedCall(
    scope: ReportScope,
    indiaDate: string,
  ): Promise<HostedCallReservation>;
  /** The owner has to consent before a hosted model is ever called. */
  consent(
    scope: ReportScope,
    input: { hostedEnabled: boolean; localModel?: string | null },
  ): Promise<AiConfig>;
}

export function createAiConfigStore(): AiConfigStore {
  return {
    async get(scope) {
      const rows = await withTenantTx(
        client,
        scope.companyId,
        scope.userId,
        (tx) =>
          tx.execute<Row>(sql`
          SELECT hosted_enabled, hosted_daily_cap, hosted_daily_count,
                 hosted_daily_date::text, local_model,
                 consent_at::text, consent_by
          FROM ai_config WHERE company_id = ${scope.companyId}::uuid`),
      );
      const row = rows[0];
      if (!row) return DEFAULT_CONFIG;
      return {
        hostedEnabled: row.hosted_enabled,
        hostedDailyCap: Number(row.hosted_daily_cap),
        hostedDailyCount: Number(row.hosted_daily_count),
        hostedDailyDate: row.hosted_daily_date,
        localModel: row.local_model,
        consentAt: row.consent_at,
        consentBy: row.consent_by,
      };
    },

    async reserveHostedCall(scope, indiaDate) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(indiaDate)) {
        throw new Error("Hosted AI usage date must be an ISO calendar date.");
      }

      return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
        const reserved = await tx.execute<{ hosted_daily_count: number }>(sql`
          UPDATE ai_config
          SET hosted_daily_count = CASE
                WHEN hosted_daily_date = ${indiaDate}::date
                  THEN hosted_daily_count + 1
                ELSE 1
              END,
              hosted_daily_date = ${indiaDate}::date,
              updated_at = NOW()
          WHERE company_id = ${scope.companyId}::uuid
            AND hosted_enabled
            AND consent_at IS NOT NULL
            AND consent_by IS NOT NULL
            AND (
              hosted_daily_date IS DISTINCT FROM ${indiaDate}::date
              OR hosted_daily_count < hosted_daily_cap
            )
          RETURNING hosted_daily_count`);
        if (reserved.length > 0) return "allowed";

        const rows = await tx.execute<{
          hosted_enabled: boolean;
          hosted_daily_cap: number;
          hosted_daily_count: number;
          hosted_daily_date: string | null;
          local_model: string | null;
          consent_at: string | null;
          consent_by: string | null;
        }>(sql`
          SELECT hosted_enabled, hosted_daily_cap, hosted_daily_count,
                 hosted_daily_date::text, local_model,
                 consent_at::text, consent_by
          FROM ai_config WHERE company_id = ${scope.companyId}::uuid`);
        const row = rows[0];
        if (!row?.hosted_enabled) return "disabled";
        if (!row.consent_at || !row.consent_by) return "consent_required";
        return "cap_exceeded";
      });
    },

    async consent(scope, input) {
      return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
        const rows = await tx.execute<Row>(sql`
          INSERT INTO ai_config (
            company_id, hosted_enabled, local_model, consent_at, consent_by
          )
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
          RETURNING hosted_enabled, hosted_daily_cap, hosted_daily_count,
                    hosted_daily_date::text, local_model,
                    consent_at::text, consent_by`);
        const row = rows[0]!;
        await tx.execute(sql`
          INSERT INTO audit_log (
            company_id, user_id, action, entity_type, entity_id, changes
          )
          VALUES (
            ${scope.companyId}::uuid, ${scope.userId}, 'update', 'ai_config',
            ${scope.companyId},
            ${JSON.stringify({
              after: {
                hostedEnabled: row.hosted_enabled,
                consentAt: row.consent_at,
                consentBy: row.consent_by,
              },
            })}::jsonb
          )`);
        return {
          hostedEnabled: row.hosted_enabled,
          hostedDailyCap: Number(row.hosted_daily_cap),
          hostedDailyCount: Number(row.hosted_daily_count),
          hostedDailyDate: row.hosted_daily_date,
          localModel: row.local_model,
          consentAt: row.consent_at,
          consentBy: row.consent_by,
        };
      });
    },
  };
}
