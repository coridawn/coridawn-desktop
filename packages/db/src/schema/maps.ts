import {
  date,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { company } from "./company";

/** Per-tenant daily Google Maps Platform API call counter for hard budget guards. */
export const mapsUsageDaily = pgTable(
  "maps_usage_daily",
  {
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    usageDate: date("usage_date").notNull(),
    operation: text("operation").notNull().default("all"),
    callCount: integer("call_count").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.companyId, t.usageDate, t.operation] }),
    index("maps_usage_daily_date_idx").on(t.usageDate),
  ],
);
