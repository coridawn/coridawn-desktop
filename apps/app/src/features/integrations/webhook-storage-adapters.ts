import { sql } from "drizzle-orm";
import { createSql, withTenantTx } from "@coridawn/db";
import type { StagedDraftEnvelope } from "@coridawn/connectors";
import type {
  WhatsAppInboundDraftPayload,
  WhatsAppWebhookStorageAdapter,
} from "@coridawn/connectors/whatsapp";
import type { MetaCommerceOrderDraftPayload } from "@coridawn/connectors/meta";
import type { MetaCommerceWebhookStorageAdapter } from "./meta-commerce-webhook";
import type {
  ChatApprovalCallbackAdapter,
  ChatApprovalCallbackEvent,
} from "./chat-approvals-webhook";

const pgClient = createSql();
const SYSTEM_WEBHOOK_USER = "connector-webhook";

/**
 * Resolves a Meta `phone_number_id` or `page_id` to a tenant `company_id` from
 * `connector_connection.config` (non-secret metadata only).
 */
async function resolveCompanyByConfigKey(
  kind: string,
  jsonKey: string,
  value: string,
): Promise<string | null> {
  const rows = (await pgClient`
    SELECT company_id::text
    FROM connector_connection
    WHERE kind = ${kind}
      AND status = 'connected'
      AND config->>${jsonKey} = ${value}
    LIMIT 1
  `) as Array<{ company_id: string }>;
  return rows[0]?.company_id ?? null;
}

/**
 * Persists a verified connector webhook event idempotently into `connector_webhook_event`
 * and stages a reviewable draft row into `ai_staged_changes` (strictly draft-only,
 * never auto-posting).
 */
async function persistConnectorDraftEvent(params: {
  companyId: string;
  sourceConnector: string;
  externalEventId: string;
  idempotencyKey: string;
  entityHint: string;
  label: string;
  summary: string;
  routeHint: string;
  payload: unknown;
  mediaObjectKey?: string | null;
}): Promise<"staged" | "duplicate"> {
  return withTenantTx(
    pgClient,
    params.companyId,
    SYSTEM_WEBHOOK_USER,
    async (tx) => {
      const inserted = await tx.execute<{ id: string }>(sql`
        INSERT INTO connector_webhook_event (
          company_id, source_connector, external_event_id, idempotency_key,
          entity_hint, payload, media_object_key, status
        )
        VALUES (
          ${params.companyId}::uuid,
          ${params.sourceConnector},
          ${params.externalEventId},
          ${params.idempotencyKey},
          ${params.entityHint},
          ${JSON.stringify(params.payload ?? {})}::jsonb,
          ${params.mediaObjectKey ?? null},
          'received'
        )
        ON CONFLICT (idempotency_key) DO NOTHING
        RETURNING id::text
      `);

      if (!inserted[0]) {
        return "duplicate";
      }

      const eventId = inserted[0].id;
      const staged = await tx.execute<{ id: string }>(sql`
        INSERT INTO ai_staged_changes (
          company_id, user_id, idempotency_key, entity_type, status,
          label, summary, route_hint, staged_payload, validation_warnings
        )
        VALUES (
          ${params.companyId}::uuid,
          ${SYSTEM_WEBHOOK_USER},
          ${params.idempotencyKey},
          ${params.entityHint},
          'pending_review',
          ${params.label},
          ${params.summary},
          ${params.routeHint},
          ${JSON.stringify(params.payload ?? {})}::jsonb,
          '[]'::jsonb
        )
        ON CONFLICT (company_id, idempotency_key) DO NOTHING
        RETURNING id::text
      `);

      if (staged[0]) {
        await tx.execute(sql`
          UPDATE connector_webhook_event
          SET status = 'staged',
              staged_change_id = ${staged[0].id}::uuid
          WHERE id = ${eventId}::uuid
            AND company_id = ${params.companyId}::uuid
        `);
      }

      return "staged";
    },
  );
}

/** Drizzle-backed storage adapter for Meta WhatsApp Business Cloud API webhooks (P9-03). */
export function createDrizzleWhatsAppWebhookAdapter(): WhatsAppWebhookStorageAdapter {
  return {
    async resolveCompanyId(phoneNumberId: string): Promise<string | null> {
      return resolveCompanyByConfigKey(
        "whatsapp_cloud",
        "phoneNumberId",
        phoneNumberId,
      );
    },
    async persistDrafts(
      drafts: readonly StagedDraftEnvelope<WhatsAppInboundDraftPayload>[],
    ) {
      let stagedCount = 0;
      let duplicateCount = 0;

      for (const draft of drafts) {
        if (!draft.companyId) {
          duplicateCount += 1;
          continue;
        }
        const outcome = await persistConnectorDraftEvent({
          companyId: draft.companyId,
          sourceConnector: draft.sourceConnector,
          externalEventId: draft.externalEventId,
          idempotencyKey: draft.idempotencyKey,
          entityHint: draft.entityHint,
          label: `WhatsApp ${draft.payload.messageType} from ${draft.payload.fromPhone}`,
          summary: draft.payload.textBody
            ? draft.payload.textBody.slice(0, 180)
            : "Inbound WhatsApp media staged for draft review.",
          routeHint: "/capture",
          payload: draft.payload,
          mediaObjectKey:
            draft.payload.mediaDescriptor?.suggestedObjectKey ?? null,
        });
        if (outcome === "staged") stagedCount += 1;
        else duplicateCount += 1;
      }

      return { stagedCount, duplicateCount };
    },
  };
}

/** Drizzle-backed storage adapter for Meta Commerce order webhooks (P9-04). */
export function createDrizzleMetaCommerceWebhookAdapter(): MetaCommerceWebhookStorageAdapter {
  return {
    async persistOrderDrafts(
      drafts: readonly StagedDraftEnvelope<MetaCommerceOrderDraftPayload>[],
    ) {
      let stagedCount = 0;
      let duplicateCount = 0;

      for (const draft of drafts) {
        if (!draft.companyId) {
          duplicateCount += 1;
          continue;
        }
        const outcome = await persistConnectorDraftEvent({
          companyId: draft.companyId,
          sourceConnector: draft.sourceConnector,
          externalEventId: draft.externalEventId,
          idempotencyKey: draft.idempotencyKey,
          entityHint: draft.entityHint,
          label: `Meta Commerce Order ${draft.payload.orderId}`,
          summary: `${draft.payload.channel} order staged for Sales Order review (${draft.payload.currency} ${draft.payload.totalAmount}).`,
          routeHint: "/sales/orders",
          payload: draft.payload,
        });
        if (outcome === "staged") stagedCount += 1;
        else duplicateCount += 1;
      }

      return { stagedCount, duplicateCount };
    },
  };
}

/** Drizzle-backed storage adapter for signed chat approval callbacks (P9-05). */
export function createDrizzleChatApprovalsAdapter(): ChatApprovalCallbackAdapter {
  return {
    async recordCallback(event: ChatApprovalCallbackEvent) {
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(event.rawBody) as Record<string, unknown>;
      } catch {
        return { accepted: false };
      }

      const companyId =
        typeof parsed.companyId === "string" ? parsed.companyId : null;
      const approvalId =
        typeof parsed.approvalId === "string" ? parsed.approvalId : null;
      const action =
        parsed.action === "approve" || parsed.action === "reject"
          ? parsed.action
          : null;
      const actorExternalId =
        typeof parsed.actorExternalId === "string"
          ? parsed.actorExternalId
          : "unknown";
      const idempotencyKey =
        typeof parsed.idempotencyKey === "string" && parsed.idempotencyKey
          ? parsed.idempotencyKey
          : approvalId && action
            ? `${event.platform}:${approvalId}:${action}:${actorExternalId}`
            : null;

      if (!companyId || !approvalId || !action || !idempotencyKey) {
        return { accepted: false };
      }

      await withTenantTx(
        pgClient,
        companyId,
        SYSTEM_WEBHOOK_USER,
        async (tx) => {
          await tx.execute(sql`
          INSERT INTO connector_approval_callback (
            company_id, platform, approval_id, action, actor_external_id, idempotency_key
          )
          VALUES (
            ${companyId}::uuid,
            ${event.platform},
            ${approvalId},
            ${action},
            ${actorExternalId},
            ${idempotencyKey}
          )
          ON CONFLICT (idempotency_key) DO NOTHING
        `);
        },
      );

      return { accepted: true };
    },
  };
}
