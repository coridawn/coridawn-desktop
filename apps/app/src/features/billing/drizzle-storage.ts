import { sql } from "drizzle-orm";
import { createSql, withTenantTx } from "@coridawn/db";
import type {
  AiCreditLedgerIntent,
  BillingWebhookEventRecord,
  BillingWebhookStorageAdapter,
  SubscriptionSyncIntent,
} from "./storage";

const pgClient = createSql();
const SYSTEM_BILLING_USER = "cashfree-webhook";

/**
 * Drizzle-backed `BillingWebhookStorageAdapter` using:
 * - `billing_webhook_event` (Pass 3) for Cashfree idempotency & audit log
 * - `ai_credit_ledger` (Pass 1) for atomic AI booster credit grants
 */
export function createDrizzleBillingWebhookStorage(): BillingWebhookStorageAdapter {
  return {
    async hasProcessedEvent(idempotencyKey: string): Promise<boolean> {
      const rows = (await pgClient`
        SELECT status
        FROM billing_webhook_event
        WHERE idempotency_key = ${idempotencyKey}
        LIMIT 1
      `) as Array<{ status: string }>;
      return rows[0]?.status === "processed";
    },

    async recordWebhookEvent(
      event: BillingWebhookEventRecord,
    ): Promise<{ inserted: boolean }> {
      const rows = (await pgClient<{ id: string }[]>`
        INSERT INTO billing_webhook_event (
          idempotency_key, provider, event_type, provider_event_id, order_id,
          company_id, signature_verified, payload_hash, raw_payload, status
        )
        VALUES (
          ${event.idempotencyKey},
          ${event.provider},
          ${event.eventType},
          ${event.providerEventId},
          ${event.orderId},
          ${event.companyId},
          ${event.signatureVerified},
          ${event.payloadHash},
          ${event.rawPayload},
          ${event.status}
        )
        ON CONFLICT (idempotency_key) DO NOTHING
        RETURNING id::text
      `) as Array<{ id: string }>;
      return { inserted: rows.length > 0 };
    },

    async appendCreditLedgerIntent(
      intent: AiCreditLedgerIntent,
    ): Promise<{ applied: boolean }> {
      return withTenantTx(
        pgClient,
        intent.companyId,
        SYSTEM_BILLING_USER,
        async (tx) => {
          const inserted = await tx.execute<{ id: string }>(sql`
            INSERT INTO ai_credit_ledger (
              company_id, idempotency_key, entry_type, tier, model_id,
              amount_credits, estimated_cost_inr, reference_type, reference_id,
              reason, created_by_user_id
            )
            VALUES (
              ${intent.companyId}::uuid,
              ${intent.idempotencyKey},
              'grant',
              0,
              ${intent.tierId ?? "billing-grant"},
              ${String(intent.creditsDelta)}::numeric,
              ${intent.amountInr}::numeric,
              ${intent.source},
              ${intent.referenceId},
              ${intent.source === "cashfree_booster_purchase" ? "Cashfree AI Booster purchase" : "Subscription credit grant"},
              ${SYSTEM_BILLING_USER}
            )
            ON CONFLICT (company_id, idempotency_key) DO NOTHING
            RETURNING id::text
          `);
          return { applied: inserted.length > 0 };
        },
      );
    },

    async syncSubscriptionIntent(
      intent: SubscriptionSyncIntent,
    ): Promise<{ applied: boolean }> {
      await withTenantTx(
        pgClient,
        intent.companyId,
        SYSTEM_BILLING_USER,
        async (tx) => {
          await tx.execute(sql`
            UPDATE subscription
            SET status = ${intent.status},
                updated_at = now()
            WHERE company_id = ${intent.companyId}::uuid
          `);
        },
      );
      return { applied: true };
    },

    async markEventStatus(
      idempotencyKey: string,
      status: BillingWebhookEventRecord["status"],
    ): Promise<void> {
      await pgClient`
        UPDATE billing_webhook_event
        SET status = ${status},
            updated_at = now()
        WHERE idempotency_key = ${idempotencyKey}
      `;
    },
  };
}
