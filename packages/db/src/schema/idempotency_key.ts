import { pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

export const idempotencyKey = pgTable("idempotency_key", {
  id: uuid("id").primaryKey().defaultRandom(),
  key: text("key").notNull().unique(),
  response: text("response").notNull(), // JSON string of the response
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});
