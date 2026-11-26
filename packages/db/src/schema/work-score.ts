import {
  boolean,
  date,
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

export const workXpLedger = pgTable(
  "work_xp_ledger",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull(),
    eventKey: text("event_key").notNull(),
    sourceType: text("source_type").notNull(),
    sourceRef: text("source_ref").notNull(),
    xp: integer("xp").notNull(),
    awardedIstDate: date("awarded_ist_date").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("uq_work_xp_ledger_company_user_event").on(
      t.companyId,
      t.userId,
      t.eventKey,
    ),
    index("idx_work_xp_ledger_company_user_date").on(
      t.companyId,
      t.userId,
      t.awardedIstDate,
    ),
  ],
);

export const workBadgeAward = pgTable(
  "work_badge_award",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull(),
    badgeKey: text("badge_key").notNull(),
    unlockedAt: timestamp("unlocked_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("uq_work_badge_award_company_user_badge").on(
      t.companyId,
      t.userId,
      t.badgeKey,
    ),
    index("idx_work_badge_award_company_user").on(t.companyId, t.userId),
  ],
);

export const workHealthSnapshot = pgTable(
  "work_health_snapshot",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    formulaVersion: text("formula_version").notNull().default("v1"),
    score: integer("score"),
    band: text("band").notNull(),
    isBuildingHistory: boolean("is_building_history").notNull().default(false),
    isGstRegistered: boolean("is_gst_registered").notNull().default(false),
    pillars: jsonb("pillars").$type<Record<string, unknown>>().notNull(),
    opportunities: jsonb("opportunities")
      .$type<Array<Record<string, unknown>>>()
      .notNull(),
    computedAt: timestamp("computed_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("idx_work_health_snapshot_company_computed").on(
      t.companyId,
      t.computedAt,
    ),
  ],
);

export const workScorePref = pgTable(
  "work_score_pref",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull(),
    showXpUi: boolean("show_xp_ui").notNull().default(true),
    pulseOptIn: boolean("pulse_opt_in").notNull().default(false),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("uq_work_score_pref_company_user").on(t.companyId, t.userId),
    index("idx_work_score_pref_company_user").on(t.companyId, t.userId),
  ],
);

export type WorkXpLedgerRow = typeof workXpLedger.$inferSelect;
export type WorkBadgeAwardRow = typeof workBadgeAward.$inferSelect;
export type WorkHealthSnapshotRow = typeof workHealthSnapshot.$inferSelect;
export type WorkScorePrefRow = typeof workScorePref.$inferSelect;
