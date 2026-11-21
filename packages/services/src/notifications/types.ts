export const NOTIFICATION_CATEGORIES = [
  "approvals",
  "gst_compliance",
  "banking",
  "budgets_cpc",
  "team_security",
  "billing",
  "system",
] as const;

export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];

export const NOTIFICATION_CATEGORY_LABELS: Record<
  NotificationCategory,
  string
> = {
  approvals: "Approvals",
  gst_compliance: "GST & Compliance",
  banking: "Banking & Recon",
  budgets_cpc: "Budgets & Cost Centres",
  team_security: "Team & Security",
  billing: "Billing & Plan",
  system: "System",
};

export type NotificationSeverity = "info" | "success" | "warning" | "error";

export type NotificationFilter = "all" | "unread" | "approvals" | "archived";

export type EmailDeliveryMode = "instant" | "daily_digest" | "off";

export interface NotificationActionPayload extends Record<string, unknown> {
  poId?: string;
  poNumber?: string;
  totalAmount?: string;
  stepOrder?: number;
  stepLabel?: string;
  approverRole?: string;
  version?: number;
}

export interface NotificationFeedItem {
  id: string;
  kind: string;
  category: NotificationCategory;
  severity: NotificationSeverity;
  title: string;
  body: string | null;
  link: string | null;
  entityType: string | null;
  entityId: string | null;
  actionType: string | null;
  actionPayload: NotificationActionPayload | null;
  actionResolvedAt: string | null;
  actionResolution: string | null;
  archivedAt: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationCounts {
  unread: number;
  pendingApprovals: number;
  total: number;
}

export interface NotificationPreferenceItem {
  category: NotificationCategory;
  label: string;
  inAppEnabled: boolean;
  emailMode: EmailDeliveryMode;
}

export interface EmitNotificationEventInput {
  companyId: string;
  actorUserId?: string | null;
  eventType: string;
  category: NotificationCategory;
  severity?: NotificationSeverity;
  title: string;
  body?: string | null;
  link?: string | null;
  entityType?: string | null;
  entityId?: string | null;
  actionType?: string | null;
  actionPayload?: Record<string, unknown> | null;
  dedupeKey?: string | null;
  targetUserIds?: string[];
  targetMinRole?: "staff" | "accountant" | "admin" | "owner";
  excludeUserId?: string | null;
  broadcastIfNoTargetMatch?: boolean;
}
