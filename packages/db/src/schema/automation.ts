import {
  pgTable,
  text,
  timestamp,
  uuid,
  jsonb,
  boolean,
  integer,
  date,
  unique,
  index,
} from "drizzle-orm/pg-core";
import { company } from "./company";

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
export const notification = pgTable(
  "notification",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    title: text("title").notNull(),
    body: text("body"),
    link: text("link"),
    dedupeKey: text("dedupe_key").notNull(),
    readAt: timestamp("read_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    unique("notification_dedupe").on(table.companyId, table.dedupeKey),
    index("notification_feed").on(table.companyId, table.createdAt),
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
