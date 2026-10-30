import { boolean, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

export const company = pgTable("company", {
  id: uuid("id").primaryKey().defaultRandom(),
  legalName: text("legal_name").notNull(),
  tradeName: text("trade_name"),
  ownerUserId: text("owner_user_id").notNull(),
  // Extended onboarding fields
  businessType: text("business_type"), // 'sole_proprietorship' | 'partnership' | 'pvt_ltd' | 'public_ltd' | 'llp' | 'huf' | 'trust' | 'other'
  gstin: text("gstin"), // validated 15-char GSTIN
  pan: text("pan"), // derived from GSTIN or separately entered
  stateCode: text("state_code"), // 2-digit GST state code
  address: text("address"),
  email: text("email"),
  phone: text("phone"),
  currency: text("currency").notNull().default("INR"),
  numberFormat: text("number_format").notNull().default("indian"), // 'indian' | 'international'
  booksBeginDate: text("books_begin_date"), // ISO date YYYY-MM-DD
  logoUrl: text("logo_url"), // proxied/signed URL for stored logo
  logoSeed: text("logo_seed"), // stable seed for the GitHub-style identicon
  importSource: text("import_source"), // 'fresh' | 'tally_xml' | 'tally_bridge' | 'csv' — null = fresh
  /** True only for the synthetic company from `pnpm seed:demo`; drives the Demo banner. */
  isDemo: boolean("is_demo").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});
