import {
  pgTable,
  text,
  timestamp,
  uuid,
  date,
  boolean,
  integer,
  numeric,
} from "drizzle-orm/pg-core";
import { company } from "./company";
import { account } from "./kernel";
import { voucher, voucherLine } from "./kernel";

/** Unit of measure. Simple (Nos, Kg) or compound (Doz of 12 Nos). */
export const unit = pgTable("unit", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id")
    .notNull()
    .references(() => company.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  symbol: text("symbol"),
  originalName: text("original_name"),
  isSimple: boolean("is_simple").notNull().default(true),
  decimalPlaces: integer("decimal_places").notNull().default(0),
  baseUnit: text("base_unit"),
  additionalUnit: text("additional_unit"),
  conversion: numeric("conversion", { precision: 18, scale: 6 }),
  tallyGuid: text("tally_guid"),
  importJobId: uuid("import_job_id"),
  seedSource: text("seed_source"), // 'product_default' for seeded units; null for user/imported units
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const stockGroup = pgTable("stock_group", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id")
    .notNull()
    .references(() => company.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  parentId: uuid("parent_id"),
  parentName: text("parent_name"),
  alias: text("alias"),
  tallyGuid: text("tally_guid"),
  isPrimary: boolean("is_primary").notNull().default(false),
  importJobId: uuid("import_job_id"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const stockCategory = pgTable("stock_category", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id")
    .notNull()
    .references(() => company.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  parentName: text("parent_name"),
  alias: text("alias"),
  tallyGuid: text("tally_guid"),
  importJobId: uuid("import_job_id"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const godown = pgTable("godown", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id")
    .notNull()
    .references(() => company.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  parentName: text("parent_name"),
  alias: text("alias"),
  tallyGuid: text("tally_guid"),
  importJobId: uuid("import_job_id"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const stockItem = pgTable("stock_item", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id")
    .notNull()
    .references(() => company.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  alias: text("alias"),
  description: text("description"),
  stockGroupId: uuid("stock_group_id").references(() => stockGroup.id),
  stockGroupName: text("stock_group_name"),
  stockCategoryId: uuid("stock_category_id").references(() => stockCategory.id),
  stockCategoryName: text("stock_category_name"),
  unitId: uuid("unit_id").references(() => unit.id),
  baseUnit: text("base_unit"),
  altUnit: text("alt_unit"),
  altConversion: numeric("alt_conversion", { precision: 18, scale: 6 }),
  hsnSac: text("hsn_sac"),
  gstRate: numeric("gst_rate", { precision: 5, scale: 2 }),
  gstSupplyType: text("gst_supply_type"),
  mrp: numeric("mrp", { precision: 18, scale: 2 }),
  reorderLevel: numeric("reorder_level", { precision: 18, scale: 4 }),
  minimumOrderQty: numeric("minimum_order_qty", { precision: 18, scale: 4 }),
  openingQuantity: numeric("opening_quantity", { precision: 18, scale: 4 })
    .notNull()
    .default("0.0000"),
  openingRate: numeric("opening_rate", { precision: 18, scale: 2 })
    .notNull()
    .default("0.00"),
  openingValue: numeric("opening_value", { precision: 18, scale: 2 })
    .notNull()
    .default("0.00"),
  isBatchWise: boolean("is_batch_wise").notNull().default(false),
  isSerialWise: boolean("is_serial_wise").notNull().default(false),
  isActive: boolean("is_active").notNull().default(true),
  standardCost: numeric("standard_cost", { precision: 18, scale: 2 }),
  standardSellingPrice: numeric("standard_selling_price", {
    precision: 18,
    scale: 2,
  }),
  tallyGuid: text("tally_guid"),
  importJobId: uuid("import_job_id"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const stockOpening = pgTable("stock_opening", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id")
    .notNull()
    .references(() => company.id, { onDelete: "cascade" }),
  stockItemId: uuid("stock_item_id")
    .notNull()
    .references(() => stockItem.id, { onDelete: "cascade" }),
  godownId: uuid("godown_id").references(() => godown.id),
  godownName: text("godown_name"),
  batchName: text("batch_name"),
  serialNumber: text("serial_number"),
  quantity: numeric("quantity", { precision: 18, scale: 4 })
    .notNull()
    .default("0.0000"),
  rate: numeric("rate", { precision: 18, scale: 2 }).notNull().default("0.00"),
  value: numeric("value", { precision: 18, scale: 2 })
    .notNull()
    .default("0.00"),
  manufacturingDate: date("manufacturing_date"),
  expiryDate: date("expiry_date"),
  importJobId: uuid("import_job_id"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const priceList = pgTable("price_list", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id")
    .notNull()
    .references(() => company.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  applicableFrom: date("applicable_from"),
  isActive: boolean("is_active").notNull().default(true),
  tallyGuid: text("tally_guid"),
  importJobId: uuid("import_job_id"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const priceListLine = pgTable("price_list_line", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id")
    .notNull()
    .references(() => company.id, { onDelete: "cascade" }),
  priceListId: uuid("price_list_id")
    .notNull()
    .references(() => priceList.id, { onDelete: "cascade" }),
  stockItemId: uuid("stock_item_id").references(() => stockItem.id, {
    onDelete: "cascade",
  }),
  stockItemName: text("stock_item_name"),
  rate: numeric("rate", { precision: 18, scale: 2 }).notNull().default("0.00"),
  discountPercent: numeric("discount_percent", { precision: 9, scale: 2 }),
  applicableFrom: date("applicable_from"),
  importJobId: uuid("import_job_id"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const costCentre = pgTable("cost_centre", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id")
    .notNull()
    .references(() => company.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  parentName: text("parent_name"),
  alias: text("alias"),
  tallyGuid: text("tally_guid"),
  importJobId: uuid("import_job_id"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const currencyMaster = pgTable("currency_master", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id")
    .notNull()
    .references(() => company.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  symbol: text("symbol"),
  formalName: text("formal_name"),
  decimalPlaces: integer("decimal_places").notNull().default(2),
  isBase: boolean("is_base").notNull().default(false),
  tallyGuid: text("tally_guid"),
  importJobId: uuid("import_job_id"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const voucherType = pgTable("voucher_type", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id")
    .notNull()
    .references(() => company.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  parentName: text("parent_name"),
  baseType: text("base_type"),
  isActive: boolean("is_active").notNull().default(true),
  isPredefined: boolean("is_predefined").notNull().default(false),
  numberingPrefix: text("numbering_prefix"),
  numberingSuffix: text("numbering_suffix"),
  numberingStart: integer("numbering_start"),
  numberingPadding: integer("numbering_padding"),
  tallyGuid: text("tally_guid"),
  importJobId: uuid("import_job_id"),
  abbreviation: text("abbreviation"),
  numberingMethod: text("numbering_method").notNull().default("automatic"),
  optionalByDefault: boolean("optional_by_default").notNull().default(false),
  allowZeroValue: boolean("allow_zero_value").notNull().default(false),
  restartOnFy: boolean("restart_on_fy").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const accountOpeningBill = pgTable("account_opening_bill", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id")
    .notNull()
    .references(() => company.id, { onDelete: "cascade" }),
  accountId: uuid("account_id")
    .notNull()
    .references(() => account.id, { onDelete: "cascade" }),
  billName: text("bill_name").notNull(),
  billType: text("bill_type"),
  amount: numeric("amount", { precision: 18, scale: 2 })
    .notNull()
    .default("0.00"),
  balanceType: text("balance_type").notNull().default("Dr"),
  dueDate: date("due_date"),
  creditPeriodDays: integer("credit_period_days"),
  importJobId: uuid("import_job_id"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const billAllocation = pgTable("bill_allocation", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id")
    .notNull()
    .references(() => company.id, { onDelete: "cascade" }),
  voucherId: uuid("voucher_id")
    .notNull()
    .references(() => voucher.id, { onDelete: "cascade" }),
  voucherLineId: uuid("voucher_line_id").references(() => voucherLine.id, {
    onDelete: "cascade",
  }),
  accountId: uuid("account_id").references(() => account.id),
  billName: text("bill_name").notNull(),
  billType: text("bill_type"),
  amount: numeric("amount", { precision: 18, scale: 2 })
    .notNull()
    .default("0.00"),
  dueDate: date("due_date"),
  creditPeriodDays: integer("credit_period_days"),
  importJobId: uuid("import_job_id"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const costCentreAllocation = pgTable("cost_centre_allocation", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id")
    .notNull()
    .references(() => company.id, { onDelete: "cascade" }),
  voucherId: uuid("voucher_id")
    .notNull()
    .references(() => voucher.id, { onDelete: "cascade" }),
  voucherLineId: uuid("voucher_line_id").references(() => voucherLine.id, {
    onDelete: "cascade",
  }),
  costCentreId: uuid("cost_centre_id").references(() => costCentre.id),
  costCentreName: text("cost_centre_name"),
  amount: numeric("amount", { precision: 18, scale: 2 })
    .notNull()
    .default("0.00"),
  importJobId: uuid("import_job_id"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const voucherStockLine = pgTable("voucher_stock_line", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id")
    .notNull()
    .references(() => company.id, { onDelete: "cascade" }),
  voucherId: uuid("voucher_id")
    .notNull()
    .references(() => voucher.id, { onDelete: "cascade" }),
  stockItemId: uuid("stock_item_id").references(() => stockItem.id),
  stockItemName: text("stock_item_name").notNull(),
  godownId: uuid("godown_id").references(() => godown.id),
  godownName: text("godown_name"),
  batchName: text("batch_name"),
  serialNumber: text("serial_number"),
  quantity: numeric("quantity", { precision: 18, scale: 4 })
    .notNull()
    .default("0.0000"),
  billedQuantity: numeric("billed_quantity", { precision: 18, scale: 4 })
    .notNull()
    .default("0.0000"),
  unitSymbol: text("unit_symbol"),
  rate: numeric("rate", { precision: 18, scale: 2 }).notNull().default("0.00"),
  amount: numeric("amount", { precision: 18, scale: 2 })
    .notNull()
    .default("0.00"),
  discount: numeric("discount", { precision: 18, scale: 2 })
    .notNull()
    .default("0.00"),
  hsnSac: text("hsn_sac"),
  gstRate: numeric("gst_rate", { precision: 5, scale: 2 }),
  isDeemedPositive: boolean("is_deemed_positive"),
  narration: text("narration"),
  importJobId: uuid("import_job_id"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const voucherTaxLine = pgTable("voucher_tax_line", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id")
    .notNull()
    .references(() => company.id, { onDelete: "cascade" }),
  voucherId: uuid("voucher_id")
    .notNull()
    .references(() => voucher.id, { onDelete: "cascade" }),
  ledgerName: text("ledger_name").notNull(),
  taxType: text("tax_type"),
  rate: numeric("rate", { precision: 5, scale: 2 }),
  taxableValue: numeric("taxable_value", { precision: 18, scale: 2 })
    .notNull()
    .default("0.00"),
  amount: numeric("amount", { precision: 18, scale: 2 })
    .notNull()
    .default("0.00"),
  isDeemedPositive: boolean("is_deemed_positive"),
  importJobId: uuid("import_job_id"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});
