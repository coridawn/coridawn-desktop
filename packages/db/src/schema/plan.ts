import { pgTable, text, timestamp, uuid, jsonb } from "drizzle-orm/pg-core";

export const plan = pgTable("plan", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull().unique(), // e.g., "free", "pro", "enterprise"
  displayName: text("display_name").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const entitlement = pgTable("entitlement", {
  id: uuid("id").primaryKey().defaultRandom(),
  planId: uuid("plan_id")
    .notNull()
    .references(() => plan.id, { onDelete: "cascade" }),
  key: text("key").notNull(), // e.g., "max_companies", "max_members_per_company", "ai_queries_per_day"
  value: jsonb("value").notNull(), // Configurable values (stored as JSON to support different types)
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});
