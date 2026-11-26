import {
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { company } from "./company";

export const aiAssistLog = pgTable(
  "ai_assist_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull(),
    fieldKey: text("field_key").notNull(),
    inputHash: text("input_hash").notNull(),
    mode: text("mode").notNull(), // 'local' | 'hosted'
    tokensUsed: integer("tokens_used").notNull().default(0),
    latencyMs: integer("latency_ms").notNull().default(0),
    outcome: text("outcome").notNull(), // 'shown' | 'accepted' | 'dismissed' | 'muted' | 'undone' | 'error' | 'skipped'
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("idx_ai_assist_log_company_created").on(t.companyId, t.createdAt),
  ],
);

export const userAssistPref = pgTable(
  "user_assist_pref",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull(),
    assistLevel: text("assist_level").notNull().default("quiet"), // 'off' | 'quiet' | 'helpful'
    mutedKeys: jsonb("muted_keys").$type<string[]>().notNull().default([]),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("uq_user_assist_pref_company_user").on(t.companyId, t.userId),
    index("idx_user_assist_pref_company_user").on(t.companyId, t.userId),
  ],
);

export type AiAssistLogRow = typeof aiAssistLog.$inferSelect;
export type UserAssistPrefRow = typeof userAssistPref.$inferSelect;
