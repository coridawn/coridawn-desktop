import {
  pgTable,
  text,
  timestamp,
  uuid,
  boolean,
  numeric,
  jsonb,
  primaryKey,
} from "drizzle-orm/pg-core";
import { company } from "./company";
import { gstState } from "./gst-state";
import { account, voucher } from "./kernel";

/** Party master - unified customer/supplier/other entity */
export const party = pgTable("party", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id")
    .notNull()
    .references(() => company.id, { onDelete: "cascade" }),
  /** Display name (trade name) */
  name: text("name").notNull(),
  /** Legal name (for compliance) */
  legalName: text("legal_name"),
  /** Party roles: customer, supplier, both, other */
  role: text("role", { enum: ["customer", "supplier", "both", "other"] })
    .notNull()
    .default("customer"),
  /** Customer category (FK to customer_category) */
  customerCategoryId: uuid("customer_category_id"),
  /** Supplier category (FK to supplier_category) */
  supplierCategoryId: uuid("supplier_category_id"),
  /** Region (FK to region) */
  regionId: uuid("region_id"),
  /** Salesperson (FK to salesperson) */
  salespersonId: uuid("salesperson_id"),
  /** Price list (FK to price_list) */
  priceListId: uuid("price_list_id"),
  /** Credit terms template (FK to credit_terms) */
  creditTermsId: uuid("credit_terms_id"),
  /** PAN */
  pan: text("pan"),
  /** MSME/Udyam number */
  msmeNumber: text("msme_number"),
  /** TDS/TCS flags */
  tdsApplicable: boolean("tds_applicable").notNull().default(false),
  tcsApplicable: boolean("tcs_applicable").notNull().default(false),
  /** Opening outstanding by bill (JSON array of bill references) */
  openingOutstanding: jsonb("opening_outstanding"),
  /** Notes */
  notes: text("notes"),
  /** Portal access flag */
  portalAccess: boolean("portal_access").notNull().default(false),
  /** Tags (analysis dimensions) */
  tags: jsonb("tags"),
  /** Is active */
  isActive: boolean("is_active").notNull().default(true),
  /** Import job ID for audit trail */
  importJobId: uuid("import_job_id"),
  gstinVerifiedAt: timestamp("gstin_verified_at"),
  gstinStatus: text("gstin_status"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

/** Party addresses - multiple addresses per party */
export const partyAddress = pgTable("party_address", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id")
    .notNull()
    .references(() => company.id, { onDelete: "cascade" }),
  partyId: uuid("party_id")
    .notNull()
    .references(() => party.id, { onDelete: "cascade" }),
  /** Address type: billing, shipping, other */
  type: text("type", { enum: ["billing", "shipping", "other"] })
    .notNull()
    .default("billing"),
  /** Address line 1 */
  line1: text("line1").notNull(),
  /** Address line 2 */
  line2: text("line2"),
  /** City */
  city: text("city"),
  /** State (FK to gst_state) */
  stateCode: text("state_code").references(() => gstState.code),
  /** PIN code */
  pinCode: text("pin_code"),
  /** Country */
  country: text("country").notNull().default("India"),
  /** Is default for this type */
  isDefault: boolean("is_default").notNull().default(false),
  /** GSTIN at this address */
  gstin: text("gstin"),
  /** GST registration type at this address */
  gstRegistrationType: text("gst_registration_type"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

/** Party contacts - multiple contacts per party */
export const partyContact = pgTable("party_contact", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id")
    .notNull()
    .references(() => company.id, { onDelete: "cascade" }),
  partyId: uuid("party_id")
    .notNull()
    .references(() => party.id, { onDelete: "cascade" }),
  /** Contact name */
  name: text("name").notNull(),
  /** Designation */
  designation: text("designation"),
  /** Phone (E.164 format) */
  phone: text("phone"),
  /** Mobile (E.164 format) */
  mobile: text("mobile"),
  /** Email */
  email: text("email"),
  /** Is primary contact */
  isPrimary: boolean("is_primary").notNull().default(false),
  /** Is WhatsApp contact */
  isWhatsApp: boolean("is_whatsapp").notNull().default(false),
  /** Department */
  department: text("department"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

/** Party bank details */
export const partyBankDetail = pgTable("party_bank_detail", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id")
    .notNull()
    .references(() => company.id, { onDelete: "cascade" }),
  partyId: uuid("party_id")
    .notNull()
    .references(() => party.id, { onDelete: "cascade" }),
  /** Account holder name */
  accountHolderName: text("account_holder_name").notNull(),
  /** Account number */
  accountNumber: text("account_number").notNull(),
  /** IFSC code */
  ifsc: text("ifsc").notNull(),
  /** Bank name */
  bankName: text("bank_name"),
  /** Branch */
  branch: text("branch"),
  /** Is default */
  isDefault: boolean("is_default").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

/** Customer categories */
export const customerCategory = pgTable("customer_category", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id")
    .notNull()
    .references(() => company.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  parentId: uuid("parent_id"),
  alias: text("alias"),
  isActive: boolean("is_active").notNull().default(true),
  importJobId: uuid("import_job_id"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

/** Supplier categories */
export const supplierCategory = pgTable("supplier_category", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id")
    .notNull()
    .references(() => company.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  parentId: uuid("parent_id"),
  alias: text("alias"),
  isActive: boolean("is_active").notNull().default(true),
  importJobId: uuid("import_job_id"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

/** Regions (territories) */
export const region = pgTable("region", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id")
    .notNull()
    .references(() => company.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  parentId: uuid("parent_id"),
  alias: text("alias"),
  isActive: boolean("is_active").notNull().default(true),
  importJobId: uuid("import_job_id"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

/** Salespeople */
export const salesperson = pgTable("salesperson", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id")
    .notNull()
    .references(() => company.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  code: text("code"),
  email: text("email"),
  phone: text("phone"),
  target: numeric("target", { precision: 18, scale: 2 }),
  isActive: boolean("is_active").notNull().default(true),
  importJobId: uuid("import_job_id"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

/** Tags (analysis dimensions) */
export const tag = pgTable("tag", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id")
    .notNull()
    .references(() => company.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  /** Tag group (e.g., branch, department, project) */
  group: text("group"),
  /** Applicable to: account, voucher, party, item, etc. */
  applicableTo: text("applicable_to").array(),
  /** Is mandatory for applicable entities */
  isMandatory: boolean("is_mandatory").notNull().default(false),
  isActive: boolean("is_active").notNull().default(true),
  importJobId: uuid("import_job_id"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

/** Party - Tag many-to-many */
export const partyTag = pgTable(
  "party_tag",
  {
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    partyId: uuid("party_id")
      .notNull()
      .references(() => party.id, { onDelete: "cascade" }),
    tagId: uuid("tag_id")
      .notNull()
      .references(() => tag.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.companyId, t.partyId, t.tagId] }),
  }),
);

/** Account - Tag many-to-many (for cost centre applicability) */
export const accountTag = pgTable(
  "account_tag",
  {
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    accountId: uuid("account_id")
      .notNull()
      .references(() => account.id, { onDelete: "cascade" }),
    tagId: uuid("tag_id")
      .notNull()
      .references(() => tag.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.companyId, t.accountId, t.tagId] }),
  }),
);

/** Voucher - Tag many-to-many */
export const voucherTag = pgTable(
  "voucher_tag",
  {
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    voucherId: uuid("voucher_id")
      .notNull()
      .references(() => voucher.id, { onDelete: "cascade" }),
    tagId: uuid("tag_id")
      .notNull()
      .references(() => tag.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.companyId, t.voucherId, t.tagId] }),
  }),
);
