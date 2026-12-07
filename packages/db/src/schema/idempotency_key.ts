import { index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { company } from "./company";

export const idempotencyKey = pgTable(
  "idempotency_key",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id").references(() => company.id, {
      onDelete: "cascade",
    }),
    key: text("key").notNull().unique(),
    response: text("response").notNull(), // JSON string of the response
    expiresAt: timestamp("expires_at").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("idempotency_key_company_idx").on(table.companyId, table.key),
  ],
);
