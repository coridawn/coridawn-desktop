import {
  pgTable,
  text,
  timestamp,
  uuid,
  jsonb,
  boolean,
  integer,
  date,
  numeric,
  unique,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { company } from "./company";
import { account } from "./kernel";

/**
 * A job the software runs for the owner: a recurring entry or a reminder sweep.
 * Schedule and template are stored as JSON so the runner and the screen agree on
 * one shape; nothing about a job is inferred from code.
 */
export const scheduledJob = pgTable(
  "scheduled_job",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    kind: text("kind").notNull(), // 'recurring_entry' | 'reminder_sweep'
    schedule: jsonb("schedule").notNull(),
    template: jsonb("template").notNull(),
    mode: text("mode").notNull().default("draft"), // 'draft' | 'post'
    status: text("status").notNull().default("active"), // 'active' | 'paused'
    nextRunAt: timestamp("next_run_at").notNull(),
    lastRunAt: timestamp("last_run_at"),
    createdBy: text("created_by").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    index("scheduled_job_due").on(table.status, table.nextRunAt),
    unique("scheduled_job_name").on(table.companyId, table.name),
  ],
);

/**
 * One attempt to run a job for one due date. `dedupe_key` is the job id plus the
 * due date, so a retried runner cannot create a second voucher or a second
 * reminder batch for the same cycle.
 */
export const jobRun = pgTable(
  "job_run",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    jobId: uuid("job_id")
      .notNull()
      .references(() => scheduledJob.id, { onDelete: "cascade" }),
    dueOn: date("due_on").notNull(),
    attempt: integer("attempt").notNull().default(1),
    status: text("status").notNull(), // 'running' | 'success' | 'failed' | 'dead'
    dedupeKey: text("dedupe_key").notNull(),
    voucherId: uuid("voucher_id"),
    detail: jsonb("detail"),
    error: text("error"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    finishedAt: timestamp("finished_at"),
  },
  (table) => [
    unique("job_run_dedupe").on(table.companyId, table.dedupeKey),
    index("job_run_history").on(table.companyId, table.jobId, table.createdAt),
  ],
);

/**
 * The owner's reminder policy. A rule with party_account_id set is a per-customer
 * override that wins over the company-wide rule.
 */
export const reminderRule = pgTable(
  "reminder_rule",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    daysAfterDue: integer("days_after_due").notNull().default(7),
    channel: text("channel").notNull().default("email"),
    subject: text("subject"),
    body: text("body").notNull(),
    partyAccountId: uuid("party_account_id"),
    isActive: boolean("is_active").notNull().default(true),
    createdBy: text("created_by").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    index("reminder_rule_lookup").on(table.companyId, table.isActive),
  ],
);

/** A real event for the bell and the notifications page. */
export const notificationEvent = pgTable(
  "notification_event",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    eventType: text("event_type").notNull(),
    actorUserId: text("actor_user_id"),
    entityType: text("entity_type"),
    entityId: text("entity_id"),
    payload: jsonb("payload").notNull().default({}),
    dedupeKey: text("dedupe_key"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("idx_notification_event_company_created").on(
      table.companyId,
      table.createdAt,
    ),
  ],
);

export const notification = pgTable(
  "notification",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    recipientUserId: text("recipient_user_id"),
    kind: text("kind").notNull(),
    category: text("category").notNull().default("system"),
    severity: text("severity").notNull().default("info"),
    title: text("title").notNull(),
    body: text("body"),
    link: text("link"),
    entityType: text("entity_type"),
    entityId: text("entity_id"),
    actionType: text("action_type"),
    actionPayload: jsonb("action_payload"),
    actionResolvedAt: timestamp("action_resolved_at", { withTimezone: true }),
    actionResolution: text("action_resolution"),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    eventId: uuid("event_id").references(() => notificationEvent.id, {
      onDelete: "set null",
    }),
    dedupeKey: text("dedupe_key").notNull(),
    readAt: timestamp("read_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    unique("notification_dedupe").on(table.companyId, table.dedupeKey),
    index("notification_feed").on(table.companyId, table.createdAt),
    index("idx_notification_company_recipient_created").on(
      table.companyId,
      table.recipientUserId,
      table.createdAt,
    ),
    index("idx_notification_company_category_archived").on(
      table.companyId,
      table.category,
      table.archivedAt,
    ),
  ],
);

export const notificationPreference = pgTable(
  "notification_preference",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull(),
    category: text("category").notNull(),
    inAppEnabled: boolean("in_app_enabled").notNull().default(true),
    emailMode: text("email_mode").notNull().default("instant"),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_notification_preference").on(
      table.companyId,
      table.userId,
      table.category,
    ),
  ],
);

export const notificationDelivery = pgTable(
  "notification_delivery",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    notificationId: uuid("notification_id")
      .notNull()
      .references(() => notification.id, { onDelete: "cascade" }),
    channel: text("channel").notNull(),
    status: text("status").notNull().default("delivered"),
    error: text("error"),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("idx_notification_delivery_notification").on(
      table.companyId,
      table.notificationId,
    ),
  ],
);

/** An approved email template, so a reminder is never sent unseen. */
export const messageTemplate = pgTable(
  "message_template",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    channel: text("channel").notNull().default("email"),
    subject: text("subject"),
    body: text("body").notNull(),
    approvedAt: timestamp("approved_at"),
    approvedBy: text("approved_by"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [unique("message_template_name").on(table.companyId, table.name)],
);

/** Global dispatch-window lock/deduplication for /api/jobs/run cron/QStash triggers. */
export const jobDispatchRun = pgTable(
  "job_dispatch_run",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    job: text("job").notNull().default("due_jobs"),
    windowKey: text("window_key").notNull(),
    deliveryId: text("delivery_id"),
    status: text("status").notNull().default("running"),
    resultJson: jsonb("result_json"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (table) => [
    unique("job_dispatch_run_job_window_uq").on(table.job, table.windowKey),
    index("job_dispatch_run_created_idx").on(table.createdAt),
  ],
);

/** Outbound customer reminder drafts prepared by scheduler/rules for explicit approval. */
export const messageDraft = pgTable(
  "message_draft",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    partyAccountId: uuid("party_account_id").references(() => account.id, {
      onDelete: "cascade",
    }),
    channel: text("channel").notNull().default("whatsapp"),
    subject: text("subject"),
    body: text("body").notNull(),
    amountDue: numeric("amount_due", { precision: 18, scale: 2 }),
    status: text("status").notNull().default("draft"),
    createdBy: text("created_by").notNull(),
    dedupeKey: text("dedupe_key"),
    ruleId: uuid("rule_id").references(() => reminderRule.id, {
      onDelete: "set null",
    }),
    approvedAt: timestamp("approved_at"),
    approvedBy: text("approved_by"),
    sentAt: timestamp("sent_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("message_draft_party").on(table.companyId, table.partyAccountId),
    uniqueIndex("message_draft_dedupe")
      .on(table.companyId, table.dedupeKey)
      .where(sql`${table.dedupeKey} is not null`),
  ],
);
