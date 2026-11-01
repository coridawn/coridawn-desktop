import {
  pgTable,
  text,
  timestamp,
  uuid,
  date,
  boolean,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { company } from "./company";

export const fiscalYear = pgTable(
  "fiscal_year",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    name: text("name").notNull(), // e.g., "FY 2024-25"
    startDate: date("start_date").notNull(), // April 1st
    endDate: date("end_date").notNull(), // March 31st
    isClosed: boolean("is_closed").notNull().default(false),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => ({
    companyIdIdUnique: uniqueIndex("fiscal_year_company_id_id_unique").on(
      table.companyId,
      table.id,
    ),
  }),
);
