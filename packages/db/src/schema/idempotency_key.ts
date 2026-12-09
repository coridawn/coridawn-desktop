import {
  index,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { company } from "./company";

export const idempotencyKey = pgTable(
  "idempotency_key",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    key: text("key").unique(),
    companyId: uuid("company_id").references(() => company.id, {
      onDelete: "cascade",
    }),
    operation: text("operation").notNull().default("post"),
    idempotencyKey: text("idempotency_key"),
    status: text("status").notNull().default("completed"), // 'pending' | 'completed'
    response: text("response").notNull().default("{}"), // JSON string of the response
    expiresAt: timestamp("expires_at").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    unique("idempotency_key_company_op_key_uq").on(
      t.companyId,
      t.operation,
      t.idempotencyKey,
    ),
    index("idempotency_key_lookup_idx").on(
      t.companyId,
      t.operation,
      t.idempotencyKey,
    ),
    index("idempotency_key_company_idx").on(t.companyId, t.key),
    index("idempotency_key_expires_idx").on(t.expiresAt),
  ],
);
