import { pgTable, text, timestamp, uuid, boolean } from "drizzle-orm/pg-core";
import { company } from "./company";

export const membership = pgTable("membership", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id")
    .notNull()
    .references(() => company.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull(),
  role: text("role").notNull(), // e.g., "owner", "admin", "accountant", "staff", "viewer"
  isActive: boolean("is_active").notNull().default(true),
  defaultCostCentreId: uuid("default_cost_centre_id"),
  defaultProfitCentreId: uuid("default_profit_centre_id"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const companyInvitation = pgTable("company_invitation", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id")
    .notNull()
    .references(() => company.id, { onDelete: "cascade" }),
  email: text("email").notNull(),
  role: text("role").notNull(),
  isExternalAccountant: boolean("is_external_accountant")
    .notNull()
    .default(false),
  invitedByUserId: text("invited_by_user_id").notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: timestamp("expires_at").notNull(),
  acceptedAt: timestamp("accepted_at"),
  acceptedByUserId: text("accepted_by_user_id"),
  revokedAt: timestamp("revoked_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});
