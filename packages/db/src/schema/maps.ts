import {
  date,
  index,
  integer,
  pgTable,
  primaryKey,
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
    callCount: integer("call_count").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.companyId, t.usageDate] }),
    index("maps_usage_daily_date_idx").on(t.usageDate),
  ],
);
