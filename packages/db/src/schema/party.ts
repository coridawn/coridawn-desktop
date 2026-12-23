import {
  boolean,
  index,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { company } from "./company";
import { account } from "./kernel";

/** Structured billing, shipping, and branch addresses for a party ledger account. */
export const partyAddress = pgTable(
  "party_address",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    accountId: uuid("account_id")
      .notNull()
      .references(() => account.id, { onDelete: "cascade" }),
    addressType: text("address_type").notNull().default("billing"),
    label: text("label"),
    attention: text("attention"),
    line1: text("line1").notNull(),
    line2: text("line2"),
    city: text("city"),
    stateCode: text("state_code"),
    stateName: text("state_name"),
    postalCode: text("postal_code"),
    country: text("country").notNull().default("India"),
    gstin: text("gstin"),
    isDefault: boolean("is_default").notNull().default(false),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("party_address_company_account_idx").on(t.companyId, t.accountId),
    index("party_address_company_type_idx").on(t.companyId, t.addressType),
  ],
);

/** Structured contact persons (phone, email, WhatsApp, role) for a party ledger account. */
export const partyContact = pgTable(
  "party_contact",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    accountId: uuid("account_id")
      .notNull()
      .references(() => account.id, { onDelete: "cascade" }),
    fullName: text("full_name").notNull(),
    designation: text("designation"),
    department: text("department"),
    email: text("email"),
    phone: text("phone"),
    whatsappPhone: text("whatsapp_phone"),
    isPrimary: boolean("is_primary").notNull().default(false),
    isActive: boolean("is_active").notNull().default(true),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("party_contact_company_account_idx").on(t.companyId, t.accountId),
    index("party_contact_company_email_idx").on(t.companyId, t.email),
  ],
);

export type PartyAddress = typeof partyAddress.$inferSelect;
export type NewPartyAddress = typeof partyAddress.$inferInsert;
export type PartyContact = typeof partyContact.$inferSelect;
export type NewPartyContact = typeof partyContact.$inferInsert;
