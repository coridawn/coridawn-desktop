import {
  boolean,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { company } from "./company";

export const userNavFavorite = pgTable(
  "user_nav_favorites",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull(),
    targetType: text("target_type").notNull(),
    targetKey: text("target_key").notNull(),
    customLabel: text("custom_label"),
    position: integer("position").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => ({
    companyUserTargetUnique: uniqueIndex("uq_user_nav_favorites_target").on(
      table.companyId,
      table.userId,
      table.targetKey,
    ),
    companyUserPositionIdx: index("idx_user_nav_favorites_position").on(
      table.companyId,
      table.userId,
      table.position,
    ),
  }),
);

export const userNavPreference = pgTable(
  "user_nav_preferences",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull(),
    gotoShortcutsEnabled: boolean("goto_shortcuts_enabled")
      .notNull()
      .default(true),
    dismissedFirstStarNudge: boolean("dismissed_first_star_nudge")
      .notNull()
      .default(false),
    dismissedShortcutNudge: boolean("dismissed_shortcut_nudge")
      .notNull()
      .default(false),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => ({
    companyUserUnique: uniqueIndex("uq_user_nav_preferences_user").on(
      table.companyId,
      table.userId,
    ),
  }),
);
