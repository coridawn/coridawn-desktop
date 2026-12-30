import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { company } from "./company";
import { aiStagedChanges } from "./ai";

/** External connector account/bridge configuration per company (no raw secrets stored). */
export const connectorConnection = pgTable(
  "connector_connection",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    status: text("status").notNull().default("disconnected"),
    direction: text("direction").notNull().default("pull"),
    config: jsonb("config").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("connector_connection_company_kind_idx").on(t.companyId, t.kind),
  ],
);

/** Idempotent inbound webhook log linking verified connector events to staged drafts. */
export const connectorWebhookEvent = pgTable(
  "connector_webhook_event",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    sourceConnector: text("source_connector").notNull(),
    externalEventId: text("external_event_id").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    entityHint: text("entity_hint").notNull(),
    payload: jsonb("payload").notNull(),
    mediaObjectKey: text("media_object_key"),
    status: text("status").notNull().default("received"),
    stagedChangeId: uuid("staged_change_id").references(
      () => aiStagedChanges.id,
      { onDelete: "set null" },
    ),
    receivedAt: timestamp("received_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("connector_webhook_event_idemp_uidx").on(t.idempotencyKey),
    index("connector_webhook_event_company_source_idx").on(
      t.companyId,
      t.sourceConnector,
      t.receivedAt,
    ),
  ],
);

/** Bidirectional sync execution log with transport and parity summary. */
export const connectorSyncLog = pgTable(
  "connector_sync_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    connectionId: uuid("connection_id")
      .notNull()
      .references(() => connectorConnection.id, { onDelete: "cascade" }),
    direction: text("direction").notNull(),
    transport: text("transport"),
    pulledCount: integer("pulled_count").notNull().default(0),
    pushedCount: integer("pushed_count").notNull().default(0),
    conflictCount: integer("conflict_count").notNull().default(0),
    parityReport: jsonb("parity_report"),
    startedAt: timestamp("started_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (t) => [
    index("connector_sync_log_company_conn_idx").on(
      t.companyId,
      t.connectionId,
      t.startedAt,
    ),
  ],
);

/** Multi-ERP staged migration batch (BUSY / Vyapaar / Marg / Zoho Books / TallyPrime). */
export const erpMigrationBatch = pgTable(
  "erp_migration_batch",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    source: text("source").notNull(),
    status: text("status").notNull().default("staged"),
    totals: jsonb("totals").notNull().default({}),
    parityReport: jsonb("parity_report"),
    warnings: jsonb("warnings").notNull().default([]),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("erp_migration_batch_company_source_idx").on(
      t.companyId,
      t.source,
      t.createdAt,
    ),
  ],
);

/** Signed Maker-Checker approval callbacks received from Slack/Teams/Telegram/Discord. */
export const connectorApprovalCallback = pgTable(
  "connector_approval_callback",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    platform: text("platform").notNull(),
    approvalId: text("approval_id").notNull(),
    action: text("action").notNull(),
    actorExternalId: text("actor_external_id").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("connector_approval_callback_idemp_uidx").on(t.idempotencyKey),
    index("connector_approval_callback_company_approval_idx").on(
      t.companyId,
      t.approvalId,
    ),
  ],
);

/** Tenant-scoped outbound webhook subscriptions (secret references only). */
export const outboundWebhookSubscription = pgTable(
  "outbound_webhook_subscription",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    targetUrl: text("target_url").notNull(),
    eventTypes: jsonb("event_types").notNull().default([]),
    secretRef: text("secret_ref").notNull(),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("outbound_webhook_subscription_company_active_idx").on(
      t.companyId,
      t.isActive,
    ),
  ],
);

/** Delivery and retry queue for signed outbound webhooks. */
export const outboundWebhookDelivery = pgTable(
  "outbound_webhook_delivery",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    subscriptionId: uuid("subscription_id")
      .notNull()
      .references(() => outboundWebhookSubscription.id, {
        onDelete: "cascade",
      }),
    deliveryId: text("delivery_id").notNull(),
    eventType: text("event_type").notNull(),
    attempt: integer("attempt").notNull().default(0),
    nextRetryAt: timestamp("next_retry_at", { withTimezone: true }),
    httpStatus: integer("http_status"),
    status: text("status").notNull().default("pending"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("outbound_webhook_delivery_id_uidx").on(t.deliveryId),
    index("outbound_webhook_delivery_company_status_idx").on(
      t.companyId,
      t.status,
      t.nextRetryAt,
    ),
  ],
);
