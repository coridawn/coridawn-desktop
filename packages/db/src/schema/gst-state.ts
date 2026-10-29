import { pgTable, text, timestamp, boolean } from "drizzle-orm/pg-core";

/** Global GST state/UT reference table (CBIC codes 01-38 plus 97). Not tenant-scoped:
 *  the same master applies to every company. Legacy codes (25 Daman and Diu,
 *  28 pre-bifurcation Andhra Pradesh) are kept for import matching but are not
 *  active for new registrations (CAS-002, AI-VERIFIED). Code 99 is valid in a GSTIN
 *  pattern but is not a company state; it is intentionally absent here. */
export const gstState = pgTable("gst_state", {
  code: text("code").primaryKey(),
  name: text("name").notNull(),
  active: boolean("active").notNull().default(true),
  legacy: boolean("legacy").notNull().default(false),
  seedSource: text("seed_source").notNull().default("cbic"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});
