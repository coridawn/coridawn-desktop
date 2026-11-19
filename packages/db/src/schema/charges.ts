import {
  boolean,
  index,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { company } from "./company";
import { account, voucher } from "./kernel";

export const chargeMaster = pgTable(
  "charge_master",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    normalizedName: text("normalized_name").notNull(),
    direction: text("direction").notNull().default("both"),
    accountId: uuid("account_id")
      .notNull()
      .references(() => account.id),
    gstHandling: text("gst_handling").notNull().default("follow_principal"),
    sacCode: text("sac_code"),
    gstRate: numeric("gst_rate", { precision: 5, scale: 2 })
      .notNull()
      .default("0.00"),
    affectsLandedCost: boolean("affects_landed_cost").notNull().default(false),
    landedCostBasis: text("landed_cost_basis").notNull().default("value"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => ({
    companyNormUnique: uniqueIndex("uq_charge_master_company_norm").on(
      table.companyId,
      table.normalizedName,
    ),
    companyIdx: index("charge_master_company_idx").on(
      table.companyId,
      table.isActive,
    ),
  }),
);

export const voucherChargeLine = pgTable(
  "voucher_charge_line",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    voucherId: uuid("voucher_id")
      .notNull()
      .references(() => voucher.id, { onDelete: "cascade" }),
    chargeMasterId: uuid("charge_master_id").references(() => chargeMaster.id, {
      onDelete: "set null",
    }),
    label: text("label").notNull(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => account.id),
    amount: numeric("amount", { precision: 18, scale: 2 })
      .notNull()
      .default("0.00"),
    gstHandling: text("gst_handling").notNull().default("follow_principal"),
    sacCode: text("sac_code"),
    gstRate: numeric("gst_rate", { precision: 5, scale: 2 })
      .notNull()
      .default("0.00"),
    cgst: numeric("cgst", { precision: 18, scale: 2 })
      .notNull()
      .default("0.00"),
    sgst: numeric("sgst", { precision: 18, scale: 2 })
      .notNull()
      .default("0.00"),
    igst: numeric("igst", { precision: 18, scale: 2 })
      .notNull()
      .default("0.00"),
    affectsLandedCost: boolean("affects_landed_cost").notNull().default(false),
    landedCostBasis: text("landed_cost_basis").notNull().default("value"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => ({
    voucherIdx: index("voucher_charge_line_voucher_idx").on(
      table.companyId,
      table.voucherId,
    ),
  }),
);

export const voucherTdsTcsLine = pgTable(
  "voucher_tds_tcs_line",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    voucherId: uuid("voucher_id")
      .notNull()
      .references(() => voucher.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    direction: text("direction").notNull(),
    sectionCode: text("section_code").notNull(),
    statutoryRef: text("statutory_ref").notNull(),
    baseAmount: numeric("base_amount", { precision: 18, scale: 2 })
      .notNull()
      .default("0.00"),
    rate: numeric("rate", { precision: 5, scale: 2 }).notNull().default("0.00"),
    taxAmount: numeric("tax_amount", { precision: 18, scale: 2 })
      .notNull()
      .default("0.00"),
    panMissing: boolean("pan_missing").notNull().default(false),
    partyPan: text("party_pan"),
    accountId: uuid("account_id")
      .notNull()
      .references(() => account.id),
    isRcm: boolean("is_rcm").notNull().default(false),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => ({
    voucherIdx: index("voucher_tds_tcs_voucher_idx").on(
      table.companyId,
      table.voucherId,
    ),
    sectionIdx: index("voucher_tds_tcs_section_idx").on(
      table.companyId,
      table.kind,
      table.sectionCode,
    ),
  }),
);
