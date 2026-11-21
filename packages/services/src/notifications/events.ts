import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { createDb, createSql, withTenantTx } from "@indisoftpro/db";
import type { ReportScope } from "@indisoftpro/contracts";
import type { EmailDeliveryMode, EmitNotificationEventInput } from "./types";

type Tx = ReturnType<typeof createDb>;
const pgClient = createSql();

const MEMBER_ROLE_RANK: Record<string, number> = {
  viewer: 0,
  ca_auditor: 1,
  staff: 1,
  accountant: 2,
  admin: 3,
  owner: 4,
};

function resolveRecipients(
  members: Array<{ user_id: string; role: string }>,
  input: EmitNotificationEventInput,
): string[] {
  const excluded = input.excludeUserId ? new Set([input.excludeUserId]) : null;
  if (input.targetUserIds && input.targetUserIds.length > 0) {
    const activeIds = new Set(members.map((m) => m.user_id));
    return Array.from(
      new Set(
        input.targetUserIds.filter(
          (id) => activeIds.has(id) && (!excluded || !excluded.has(id)),
        ),
      ),
    );
  }
  const minRank = input.targetMinRole
    ? (MEMBER_ROLE_RANK[input.targetMinRole] ?? 0)
    : 0;
  return Array.from(
    new Set(
      members
        .filter((m) => (MEMBER_ROLE_RANK[m.role] ?? 0) >= minRank)
        .map((m) => m.user_id)
        .filter((id) => !excluded || !excluded.has(id)),
    ),
  );
}

/**
 * Emits a notification_event idempotently and fans out in-app notification
 * rows (plus delivery logs) inside an active tenant transaction.
 */
export async function emitNotificationEventInTx(
  tx: Tx,
  input: EmitNotificationEventInput,
): Promise<{ eventId: string | null; createdCount: number }> {
  const dedupeKey = input.dedupeKey?.trim() || null;

  let eventId: string | null;
  if (dedupeKey) {
    const insertedEvent = await tx.execute<{ id: string }>(sql`
      INSERT INTO notification_event (
        company_id, event_type, actor_user_id, entity_type, entity_id,
        payload, dedupe_key
      )
      VALUES (
        ${input.companyId}::uuid,
        ${input.eventType},
        ${input.actorUserId ?? null},
        ${input.entityType ?? null},
        ${input.entityId ?? null},
        ${JSON.stringify(input.actionPayload ?? {})}::jsonb,
        ${dedupeKey}
      )
      ON CONFLICT (company_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING
      RETURNING id::text AS id
    `);
    eventId = insertedEvent[0]?.id ?? null;
    if (!eventId) {
      return { eventId: null, createdCount: 0 };
    }
  } else {
    const insertedEvent = await tx.execute<{ id: string }>(sql`
      INSERT INTO notification_event (
        company_id, event_type, actor_user_id, entity_type, entity_id, payload
      )
      VALUES (
        ${input.companyId}::uuid,
        ${input.eventType},
        ${input.actorUserId ?? null},
        ${input.entityType ?? null},
        ${input.entityId ?? null},
        ${JSON.stringify(input.actionPayload ?? {})}::jsonb
      )
      RETURNING id::text AS id
    `);
    eventId = insertedEvent[0]?.id ?? null;
  }

  const members = await tx.execute<{ user_id: string; role: string }>(sql`
    SELECT user_id, role
    FROM membership
    WHERE company_id = ${input.companyId}::uuid
      AND is_active = true
  `);

  const recipients = resolveRecipients(members, input);

  // Fallback to a company-wide broadcast row when requested or no targeted users resolved
  if (recipients.length === 0) {
    if (
      input.broadcastIfNoTargetMatch === false &&
      ((input.targetUserIds && input.targetUserIds.length > 0) ||
        input.targetMinRole)
    ) {
      return { eventId, createdCount: 0 };
    }
    const rowDedupe = dedupeKey ?? `evt:${eventId ?? randomUUID()}:broadcast`;
    const inserted = await tx.execute<{ id: string }>(sql`
      INSERT INTO notification (
        company_id, recipient_user_id, kind, category, severity,
        title, body, link, entity_type, entity_id,
        action_type, action_payload, event_id, dedupe_key
      )
      VALUES (
        ${input.companyId}::uuid,
        NULL,
        ${input.eventType},
        ${input.category},
        ${input.severity ?? "info"},
        ${input.title},
        ${input.body ?? null},
        ${input.link ?? null},
        ${input.entityType ?? null},
        ${input.entityId ?? null},
        ${input.actionType ?? null},
        ${input.actionPayload ? sql`${JSON.stringify(input.actionPayload)}::jsonb` : sql`NULL`},
        ${eventId}::uuid,
        ${rowDedupe}
      )
      ON CONFLICT (company_id, dedupe_key) DO NOTHING
      RETURNING id::text AS id
    `);
    const createdId = inserted[0]?.id;
    if (createdId) {
      await tx.execute(sql`
        INSERT INTO notification_delivery (
          company_id, notification_id, channel, status, delivered_at
        )
        VALUES (
          ${input.companyId}::uuid, ${createdId}::uuid, 'in_app', 'delivered', NOW()
        )
      `);
      return { eventId, createdCount: 1 };
    }
    return { eventId, createdCount: 0 };
  }

  const prefRows = await tx.execute<{
    user_id: string;
    in_app_enabled: boolean;
    email_mode: EmailDeliveryMode;
  }>(sql`
    SELECT user_id, in_app_enabled, email_mode
    FROM notification_preference
    WHERE company_id = ${input.companyId}::uuid
      AND category = ${input.category}
      AND user_id IN (${sql.join(
        recipients.map((u) => sql`${u}`),
        sql`, `,
      )})
  `);

  const prefMap = new Map(
    prefRows.map((p) => [
      p.user_id,
      { inAppEnabled: Boolean(p.in_app_enabled), emailMode: p.email_mode },
    ]),
  );

  let createdCount = 0;
  for (const userId of recipients) {
    const pref = prefMap.get(userId) ?? {
      inAppEnabled: true,
      emailMode: "instant" as EmailDeliveryMode,
    };
    if (!pref.inAppEnabled) continue;

    const rowDedupe = dedupeKey
      ? `${dedupeKey}::u:${userId}`
      : `evt:${eventId ?? randomUUID()}:u:${userId}`;

    const inserted = await tx.execute<{ id: string }>(sql`
      INSERT INTO notification (
        company_id, recipient_user_id, kind, category, severity,
        title, body, link, entity_type, entity_id,
        action_type, action_payload, event_id, dedupe_key
      )
      VALUES (
        ${input.companyId}::uuid,
        ${userId},
        ${input.eventType},
        ${input.category},
        ${input.severity ?? "info"},
        ${input.title},
        ${input.body ?? null},
        ${input.link ?? null},
        ${input.entityType ?? null},
        ${input.entityId ?? null},
        ${input.actionType ?? null},
        ${input.actionPayload ? sql`${JSON.stringify(input.actionPayload)}::jsonb` : sql`NULL`},
        ${eventId}::uuid,
        ${rowDedupe}
      )
      ON CONFLICT (company_id, dedupe_key) DO NOTHING
      RETURNING id::text AS id
    `);

    const notificationId = inserted[0]?.id;
    if (!notificationId) continue;
    createdCount++;

    await tx.execute(sql`
      INSERT INTO notification_delivery (
        company_id, notification_id, channel, status, delivered_at
      )
      VALUES (
        ${input.companyId}::uuid, ${notificationId}::uuid, 'in_app', 'delivered', NOW()
      )
    `);
  }

  return { eventId, createdCount };
}

export async function emitNotificationEvent(
  scope: Pick<ReportScope, "companyId" | "userId">,
  input: Omit<EmitNotificationEventInput, "companyId">,
): Promise<{ eventId: string | null; createdCount: number }> {
  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) =>
    emitNotificationEventInTx(tx, {
      ...input,
      companyId: scope.companyId,
      actorUserId: input.actorUserId ?? scope.userId,
    }),
  );
}
