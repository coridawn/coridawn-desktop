import {
  boolean,
  doublePrecision,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { company } from "./company";

export const aiAdaptationSetting = pgTable(
  "ai_adaptation_setting",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull(),
    learningEnabled: boolean("learning_enabled").notNull().default(true),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("uq_ai_adaptation_setting_company_user").on(
      t.companyId,
      t.userId,
    ),
  ],
);

export const aiAdaptationSignal = pgTable(
  "ai_adaptation_signal",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull(),
    signalKind: text("signal_kind").notNull(), // 'party_default' | 'item_pattern' | 'workflow_habit' | 'suggestion_feedback'
    subjectKey: text("subject_key").notNull(),
    featureKey: text("feature_key").notNull(),
    candidateValue: text("candidate_value").notNull(),
    candidateLabel: text("candidate_label").notNull(),
    outcome: text("outcome").notNull(), // 'observed' | 'accepted' | 'edited' | 'dismissed'
    weight: doublePrecision("weight").notNull().default(1.0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("idx_ai_adaptation_signal_lookup").on(
      t.companyId,
      t.userId,
      t.subjectKey,
      t.featureKey,
      t.createdAt,
    ),
  ],
);

export const aiAdaptationProfile = pgTable(
  "ai_adaptation_profile",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull(),
    signalKind: text("signal_kind").notNull(),
    subjectKey: text("subject_key").notNull(),
    featureKey: text("feature_key").notNull(),
    candidateValue: text("candidate_value").notNull(),
    candidateLabel: text("candidate_label").notNull(),
    acceptCount: integer("accept_count").notNull().default(0),
    editCount: integer("edit_count").notNull().default(0),
    dismissCount: integer("dismiss_count").notNull().default(0),
    observeCount: integer("observe_count").notNull().default(0),
    score: doublePrecision("score").notNull().default(0),
    confidence: doublePrecision("confidence").notNull().default(0.5),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("uq_ai_adaptation_profile_key").on(
      t.companyId,
      t.userId,
      t.signalKind,
      t.subjectKey,
      t.featureKey,
      t.candidateValue,
    ),
    index("idx_ai_adaptation_profile_rank").on(t.companyId, t.userId, t.score),
  ],
);
