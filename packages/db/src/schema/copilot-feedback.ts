import {
  boolean,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { company } from "./company";

export const aiMessageFeedback = pgTable(
  "ai_message_feedback",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull(),
    conversationId: uuid("conversation_id"),
    messageId: text("message_id"),
    rating: text("rating").notNull(), // 'up' | 'down'
    reasonCode: text("reason_code"), // 'inaccurate_numbers' | 'wrong_action' | 'misunderstood' | 'too_wordy' | 'slow' | 'helpful' | 'other'
    comment: text("comment"),
    traceSnapshotJson: jsonb("trace_snapshot_json")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("idx_ai_msg_feedback_company_user").on(t.companyId, t.userId),
  ],
);

export const aiUserPreferenceMemory = pgTable(
  "ai_user_preference_memory",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull(),
    key: text("key").notNull(),
    value: text("value").notNull(),
    sourceFeedbackId: uuid("source_feedback_id").references(
      () => aiMessageFeedback.id,
      { onDelete: "set null" },
    ),
    isActive: boolean("is_active").notNull().default(true),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("idx_ai_user_pref_memory_company_user").on(
      t.companyId,
      t.userId,
      t.isActive,
    ),
  ],
);

export const aiEvalCandidate = pgTable(
  "ai_eval_candidate",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull(),
    feedbackId: uuid("feedback_id").references(() => aiMessageFeedback.id, {
      onDelete: "set null",
    }),
    question: text("question").notNull(),
    expectedBehavior: text("expected_behavior"),
    traceSnapshotJson: jsonb("trace_snapshot_json")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("idx_ai_eval_candidate_company").on(t.companyId)],
);
