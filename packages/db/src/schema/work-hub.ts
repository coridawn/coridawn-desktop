import {
  bigint,
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { company } from "./company";

export type WorkTaskSourceRef = {
  entityType: string;
  entityId: string;
  route: string;
  signalType: string;
  period?: string;
};

export const workTask = pgTable(
  "work_task",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    status: text("status").notNull().default("todo"), // 'todo' | 'doing' | 'review' | 'done'
    priority: text("priority").notNull().default("medium"), // 'low' | 'medium' | 'high' | 'urgent'
    assigneeId: text("assignee_id"),
    assigneeRole: text("assignee_role"),
    dueDate: date("due_date"),
    labels: jsonb("labels").$type<string[]>().notNull().default([]),
    source: text("source").notNull().default("manual"), // 'manual' | 'auto'
    sourceKey: text("source_key"),
    sourceRef: jsonb("source_ref").$type<WorkTaskSourceRef | null>(),
    position: numeric("position", { precision: 18, scale: 6 })
      .notNull()
      .default("1000.000000"),
    version: integer("version").notNull().default(1),
    createdBy: text("created_by").notNull(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("uq_work_task_auto_source_key")
      .on(t.companyId, t.sourceKey)
      .where(
        sql`"source" = 'auto' AND "source_key" IS NOT NULL AND "deleted_at" IS NULL`,
      ),
    index("idx_work_task_company_status_pos")
      .on(t.companyId, t.status, t.position)
      .where(sql`"deleted_at" IS NULL`),
  ],
);

export const workTaskComment = pgTable(
  "work_task_comment",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    taskId: uuid("task_id")
      .notNull()
      .references(() => workTask.id, { onDelete: "cascade" }),
    authorId: text("author_id").notNull(),
    body: text("body").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [
    index("idx_work_task_comment_task").on(t.companyId, t.taskId, t.createdAt),
  ],
);

export const workTaskEvent = pgTable(
  "work_task_event",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    seq: bigint("seq", { mode: "number" })
      .notNull()
      .default(sql`nextval('work_task_event_seq_seq')`),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    taskId: uuid("task_id").references(() => workTask.id, {
      onDelete: "cascade",
    }),
    actorId: text("actor_id").notNull(),
    eventType: text("event_type").notNull(),
    payload: jsonb("payload")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("idx_work_task_event_company_seq").on(t.companyId, t.seq),
    index("idx_work_task_event_task_created").on(
      t.companyId,
      t.taskId,
      t.createdAt,
    ),
  ],
);

export const taskRoutingRule = pgTable(
  "task_routing_rule",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    signalType: text("signal_type").notNull(),
    targetRole: text("target_role").notNull(), // 'owner' | 'admin' | 'accountant' | 'staff'
    targetUserId: text("target_user_id"),
    defaultPriority: text("default_priority").notNull().default("medium"),
    enabled: boolean("enabled").notNull().default(true),
    updatedBy: text("updated_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("uq_task_routing_rule_company_signal").on(
      t.companyId,
      t.signalType,
    ),
  ],
);

export const taskViewPref = pgTable(
  "task_view_pref",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull(),
    activeView: text("active_view").notNull().default("board"),
    filters: jsonb("filters")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [unique("uq_task_view_pref_company_user").on(t.companyId, t.userId)],
);
