import {
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uuid,
  index,
} from "drizzle-orm/pg-core";
import { company } from "./company";

/** Append-only log whenever a user explicitly acknowledges and overrides a duplicate or anomaly alert. */
export const duplicateOverrideLog = pgTable(
  "duplicate_override_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull(),
    entity: text("entity").notNull(),
    createdRecordId: uuid("created_record_id"),
    candidateLabel: text("candidate_label").notNull(),
    matchedIds: text("matched_ids").array().notNull(),
    maxScore: numeric("max_score", { precision: 5, scale: 4 }).notNull(),
    reasons: jsonb("reasons").$type<string[]>().notNull().default([]),
    overrideType: text("override_type").notNull().default("SOFT_WARNING"),
    userReason: text("user_reason"),
    importBatchId: uuid("import_batch_id"),
    metadata: jsonb("metadata")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("idx_dup_override_log_company_entity").on(
      t.companyId,
      t.entity,
      t.createdAt,
    ),
  ],
);

/** Tracks partial unique hard-key index status (active vs pending_cleanup when pre-existing duplicates exist). */
export const duplicateIndexStatus = pgTable("duplicate_index_status", {
  indexName: text("index_name").primaryKey(),
  entity: text("entity").notNull(),
  status: text("status").notNull(), // 'active' | 'pending_cleanup'
  duplicateGroupCount: integer("duplicate_group_count").notNull().default(0),
  checkedAt: timestamp("checked_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});
