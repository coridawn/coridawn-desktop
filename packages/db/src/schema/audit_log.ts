import { pgTable, text, timestamp, uuid, jsonb } from "drizzle-orm/pg-core";
import { company } from "./company";

export const auditLog = pgTable("audit_log", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id")
    .notNull()
    .references(() => company.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull(),
  action: text("action").notNull(), // e.g., "create", "update", "delete"
  entityType: text("entity_type").notNull(), // e.g., "voucher", "party"
  entityId: text("entity_id").notNull(),
  changes: jsonb("changes").notNull(), // JSON representation of changes
  prevHash: text("prev_hash"),
  rowHash: text("row_hash"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const auditEvent = pgTable("audit_event", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id")
    .notNull()
    .references(() => company.id, { onDelete: "cascade" }),
  entityType: text("entity_type").notNull(),
  entityId: text("entity_id").notNull(),
  action: text("action").notNull(),
  actorUserId: text("actor_user_id").notNull().default("system"),
  requestId: text("request_id"),
  reason: text("reason"),
  beforeData: jsonb("before_data"),
  afterData: jsonb("after_data"),
  diffData: jsonb("diff_data"),
  prevHash: text("prev_hash").notNull(),
  eventHash: text("event_hash").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});
