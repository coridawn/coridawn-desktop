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
