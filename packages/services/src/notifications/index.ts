import { sql } from "drizzle-orm";
import { createSql, withTenantTx } from "@indisoftpro/db";
import type { ReportScope } from "@indisoftpro/contracts";
import {
  actOnPoApproval,
  type PoApprovalState,
} from "../procurement/release-strategy";
import {
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_CATEGORY_LABELS,
  type EmailDeliveryMode,
  type NotificationActionPayload,
  type NotificationCategory,
  type NotificationCounts,
  type NotificationFeedItem,
  type NotificationFilter,
  type NotificationPreferenceItem,
  type NotificationSeverity,
} from "./types";

export * from "./types";
export * from "./events";

const pgClient = createSql();

interface RawNotificationRow extends Record<string, unknown> {
  id: string;
  kind: string;
  category: string;
  severity: string;
  title: string;
  body: string | null;
  link: string | null;
  entity_type: string | null;
  entity_id: string | null;
  action_type: string | null;
  action_payload: NotificationActionPayload | null;
  action_resolved_at: string | null;
  action_resolution: string | null;
  archived_at: string | null;
  read_at: string | null;
  created_at: string;
}

function mapNotificationRow(row: RawNotificationRow): NotificationFeedItem {
  const category = (NOTIFICATION_CATEGORIES as readonly string[]).includes(
    row.category,
  )
    ? (row.category as NotificationCategory)
    : "system";
  const severity: NotificationSeverity =
    row.severity === "success" ||
    row.severity === "warning" ||
    row.severity === "error"
      ? row.severity
      : "info";

  return {
    id: row.id,
    kind: row.kind,
    category,
    severity,
    title: row.title,
    body: row.body,
    link: row.link,
    entityType: row.entity_type,
    entityId: row.entity_id,
    actionType: row.action_type,
    actionPayload: row.action_payload ?? null,
    actionResolvedAt: row.action_resolved_at,
    actionResolution: row.action_resolution,
    archivedAt: row.archived_at,
    readAt: row.read_at,
    createdAt: row.created_at,
  };
}

export async function listNotifications(
  scope: Pick<ReportScope, "companyId" | "userId">,
  options: {
    filter?: NotificationFilter;
    category?: NotificationCategory | "all";
    limit?: number;
  } = {},
): Promise<NotificationFeedItem[]> {
  const filter = options.filter ?? "all";
  const limit = Math.min(Math.max(options.limit ?? 100, 1), 200);

  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const filterSql =
      filter === "archived"
        ? sql`AND n.archived_at IS NOT NULL`
        : filter === "unread"
          ? sql`AND n.archived_at IS NULL AND n.read_at IS NULL`
          : filter === "approvals"
            ? sql`AND n.archived_at IS NULL AND n.action_type = 'po_approval' AND n.action_resolved_at IS NULL`
            : sql`AND n.archived_at IS NULL`;

    const categorySql =
      options.category && options.category !== "all"
        ? sql`AND n.category = ${options.category}`
        : sql``;

    const rows = await tx.execute<RawNotificationRow>(sql`
      SELECT
        n.id::text AS id,
        n.kind,
        n.category,
        n.severity,
        n.title,
        n.body,
        n.link,
        n.entity_type,
        n.entity_id,
        n.action_type,
        n.action_payload,
        n.action_resolved_at::text AS action_resolved_at,
        n.action_resolution,
        n.archived_at::text AS archived_at,
        n.read_at::timestamptz::text AS read_at,
        n.created_at::timestamptz::text AS created_at
      FROM notification n
      WHERE n.company_id = ${scope.companyId}::uuid
        AND (n.recipient_user_id IS NULL OR n.recipient_user_id = ${scope.userId})
        ${filterSql}
        ${categorySql}
      ORDER BY
        CASE WHEN n.action_type = 'po_approval' AND n.action_resolved_at IS NULL THEN 0 ELSE 1 END ASC,
        n.created_at DESC
      LIMIT ${limit}
    `);

    return rows.map(mapNotificationRow);
  });
}

export async function getNotificationCounts(
  scope: Pick<ReportScope, "companyId" | "userId">,
): Promise<NotificationCounts> {
  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const [row] = await tx.execute<{
      unread: string;
      pending_approvals: string;
      total: string;
    }>(sql`
      SELECT
        COUNT(*) FILTER (WHERE read_at IS NULL AND archived_at IS NULL)::text AS unread,
        COUNT(*) FILTER (WHERE action_type = 'po_approval' AND action_resolved_at IS NULL AND archived_at IS NULL)::text AS pending_approvals,
        COUNT(*) FILTER (WHERE archived_at IS NULL)::text AS total
      FROM notification
      WHERE company_id = ${scope.companyId}::uuid
        AND (recipient_user_id IS NULL OR recipient_user_id = ${scope.userId})
    `);

    return {
      unread: Number(row?.unread ?? 0),
      pendingApprovals: Number(row?.pending_approvals ?? 0),
      total: Number(row?.total ?? 0),
    };
  });
}

export async function markNotificationRead(
  scope: Pick<ReportScope, "companyId" | "userId">,
  notificationId: string,
): Promise<void> {
  await withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    await tx.execute(sql`
      UPDATE notification
      SET read_at = COALESCE(read_at, NOW())
      WHERE id = ${notificationId}::uuid
        AND company_id = ${scope.companyId}::uuid
        AND (recipient_user_id IS NULL OR recipient_user_id = ${scope.userId})
    `);
  });
}

export async function markAllNotificationsRead(
  scope: Pick<ReportScope, "companyId" | "userId">,
): Promise<void> {
  await withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    await tx.execute(sql`
      UPDATE notification
      SET read_at = NOW()
      WHERE company_id = ${scope.companyId}::uuid
        AND (recipient_user_id IS NULL OR recipient_user_id = ${scope.userId})
        AND read_at IS NULL
        AND archived_at IS NULL
    `);
  });
}

export async function archiveNotification(
  scope: Pick<ReportScope, "companyId" | "userId">,
  notificationId: string,
): Promise<void> {
  await withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    await tx.execute(sql`
      UPDATE notification
      SET archived_at = NOW(),
          read_at = COALESCE(read_at, NOW())
      WHERE id = ${notificationId}::uuid
        AND company_id = ${scope.companyId}::uuid
        AND (recipient_user_id IS NULL OR recipient_user_id = ${scope.userId})
    `);
  });
}

export async function resolveInlineNotificationApproval(
  scope: ReportScope,
  input: {
    notificationId: string;
    action: "approve" | "return";
    comment?: string | null;
  },
): Promise<{
  approvalState: PoApprovalState;
  resolution: "approved" | "returned";
}> {
  const notice = await withTenantTx(
    pgClient,
    scope.companyId,
    scope.userId,
    async (tx) => {
      const [row] = await tx.execute<{
        id: string;
        entity_id: string | null;
        action_type: string | null;
        action_payload: NotificationActionPayload | null;
        action_resolved_at: string | null;
      }>(sql`
        SELECT
          id::text AS id,
          entity_id,
          action_type,
          action_payload,
          action_resolved_at::text AS action_resolved_at
        FROM notification
        WHERE id = ${input.notificationId}::uuid
          AND company_id = ${scope.companyId}::uuid
          AND (recipient_user_id IS NULL OR recipient_user_id = ${scope.userId})
        LIMIT 1
      `);
      return row ?? null;
    },
  );

  if (!notice) {
    throw new Error("Notification not found.");
  }
  if (notice.action_type !== "po_approval") {
    throw new Error("This notification does not carry an inline approval.");
  }
  if (notice.action_resolved_at) {
    throw new Error("This approval item has already been resolved.");
  }

  const poId = notice.entity_id ?? notice.action_payload?.poId;
  if (!poId) {
    throw new Error("Missing purchase order reference on notification.");
  }

  const expectedVersion =
    typeof notice.action_payload?.version === "number"
      ? notice.action_payload.version
      : undefined;

  const approvalState = await actOnPoApproval(scope, poId, {
    action: input.action,
    comment:
      input.comment?.trim() ||
      (input.action === "return"
        ? "Returned from notification inbox."
        : "Approved from notification inbox."),
    expectedVersion,
  });

  const resolution = input.action === "approve" ? "approved" : "returned";

  await withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    await tx.execute(sql`
      UPDATE notification
      SET action_resolved_at = NOW(),
          action_resolution = ${resolution},
          read_at = COALESCE(read_at, NOW())
      WHERE company_id = ${scope.companyId}::uuid
        AND (id = ${notice.id}::uuid OR (entity_type = 'purchase_order' AND entity_id = ${poId} AND action_type = 'po_approval' AND action_resolved_at IS NULL))
    `);
  });

  return { approvalState, resolution };
}

export async function getNotificationPreferences(
  scope: Pick<ReportScope, "companyId" | "userId">,
): Promise<NotificationPreferenceItem[]> {
  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const rows = await tx.execute<{
      category: string;
      in_app_enabled: boolean;
      email_mode: EmailDeliveryMode;
    }>(sql`
      SELECT category, in_app_enabled, email_mode
      FROM notification_preference
      WHERE company_id = ${scope.companyId}::uuid
        AND user_id = ${scope.userId}
    `);

    const byCat = new Map(rows.map((r) => [r.category, r]));
    return NOTIFICATION_CATEGORIES.map((category) => {
      const saved = byCat.get(category);
      return {
        category,
        label: NOTIFICATION_CATEGORY_LABELS[category],
        inAppEnabled: saved ? Boolean(saved.in_app_enabled) : true,
        emailMode: saved ? saved.email_mode : "instant",
      };
    });
  });
}

export async function updateNotificationPreference(
  scope: Pick<ReportScope, "companyId" | "userId">,
  input: {
    category: NotificationCategory;
    inAppEnabled: boolean;
    emailMode: EmailDeliveryMode;
  },
): Promise<NotificationPreferenceItem> {
  await withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    await tx.execute(sql`
      INSERT INTO notification_preference (
        company_id, user_id, category, in_app_enabled, email_mode, updated_at
      )
      VALUES (
        ${scope.companyId}::uuid,
        ${scope.userId},
        ${input.category},
        ${input.inAppEnabled},
        ${input.emailMode},
        NOW()
      )
      ON CONFLICT (company_id, user_id, category)
      DO UPDATE SET
        in_app_enabled = EXCLUDED.in_app_enabled,
        email_mode = EXCLUDED.email_mode,
        updated_at = NOW()
    `);
  });

  return {
    category: input.category,
    label: NOTIFICATION_CATEGORY_LABELS[input.category],
    inAppEnabled: input.inAppEnabled,
    emailMode: input.emailMode,
  };
}
