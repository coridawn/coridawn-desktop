import { pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

export const company = pgTable("company", {
  id: uuid("id").primaryKey().defaultRandom(),
  legalName: text("legal_name").notNull(),
  tradeName: text("trade_name"),
  ownerUserId: text("owner_user_id").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});
