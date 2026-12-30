import {
  bigint,
  boolean,
  date,
  index,
  integer,
  numeric,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { company } from "./company";
import { account } from "./kernel";
import { voucher, voucherLine } from "./kernel";
import { sql } from "drizzle-orm";

/** Unit of measure. Simple (Nos, Kg) or compound (Doz of 12 Nos). */
export const unit = pgTable("unit", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id")
    .notNull()
    .references(() => company.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  symbol: text("symbol"),
  uqc: text("uqc"),
  originalName: text("original_name"),
  isSimple: boolean("is_simple").notNull().default(true),
  decimalPlaces: integer("decimal_places").notNull().default(0),
  baseUnit: text("base_unit"),
  additionalUnit: text("additional_unit"),
  baseUnitId: uuid("base_unit_id"),
  secondaryUnitId: uuid("secondary_unit_id"),
  conversion: numeric("conversion", { precision: 18, scale: 6 }),
  isActive: boolean("is_active").notNull().default(true),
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
  hierarchyPath: text("hierarchy_path").notNull().default(""),
  depth: integer("depth").notNull().default(1),
  alias: text("alias"),
  tallyGuid: text("tally_guid"),
  isPrimary: boolean("is_primary").notNull().default(false),
  shouldQuantitiesBeAdded: boolean("should_quantities_be_added")
    .notNull()
    .default(true),
  defaultHsnSac: text("default_hsn_sac"),
  defaultGstTaxability: text("default_gst_taxability"),
  defaultGstRate: numeric("default_gst_rate", { precision: 5, scale: 2 }),
  defaultValuationMethod: text("default_valuation_method"),
  stockAccountId: uuid("stock_account_id").references(() => account.id),
  cogsAccountId: uuid("cogs_account_id").references(() => account.id),
  adjustmentAccountId: uuid("adjustment_account_id").references(
    () => account.id,
  ),
  ppvAccountId: uuid("ppv_account_id").references(() => account.id),
  grirAccountId: uuid("grir_account_id").references(() => account.id),
  isActive: boolean("is_active").notNull().default(true),
  defaultCostCentreId: uuid("default_cost_centre_id"),
  defaultProfitCentreId: uuid("default_profit_centre_id"),
  defaultGodownId: uuid("default_godown_id"),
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
  parentId: uuid("parent_id"),
  parentName: text("parent_name"),
  hierarchyPath: text("hierarchy_path").notNull().default(""),
  depth: integer("depth").notNull().default(1),
  description: text("description"),
  alias: text("alias"),
  isActive: boolean("is_active").notNull().default(true),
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
  code: text("code"),
  parentId: uuid("parent_id"),
  hierarchyPath: text("hierarchy_path").notNull().default(""),
  depth: integer("depth").notNull().default(1),
  isDefault: boolean("is_default").notNull().default(false),
  isPrimary: boolean("is_primary").notNull().default(false),
  godownType: text("godown_type").notNull().default("standard"),
  allowDirectStock: boolean("allow_direct_stock").notNull().default(true),
  includeInStockReports: boolean("include_in_stock_reports")
    .notNull()
    .default(true),
  includeInAvailableStock: boolean("include_in_available_stock")
    .notNull()
    .default(true),
  rollupToParentReports: boolean("rollup_to_parent_reports")
    .notNull()
    .default(true),
  branchGstinId: uuid("branch_gstin_id"),
  branchGstin: text("branch_gstin"),
  gstin: text("gstin"),
  address: text("address"),
  city: text("city"),
  stateCode: text("state_code"),
  pincode: text("pincode"),
  placeId: text("place_id"),
  latitude: numeric("latitude", { precision: 9, scale: 6 }),
  longitude: numeric("longitude", { precision: 9, scale: 6 }),
  geoRefreshedAt: timestamp("geo_refreshed_at", { withTimezone: true }),
  geocodePrecision: text("geocode_precision"),
  managerName: text("manager_name"),
  contactPhone: text("contact_phone"),
  isActive: boolean("is_active").notNull().default(true),
  parentName: text("parent_name"),
  alias: text("alias"),
  tallyGuid: text("tally_guid"),
  defaultCostCentreId: uuid("default_cost_centre_id"),
  defaultProfitCentreId: uuid("default_profit_centre_id"),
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
  sku: text("sku"),
  alias: text("alias"),
  description: text("description"),
  stockGroupId: uuid("stock_group_id").references(() => stockGroup.id),
  stockGroupName: text("stock_group_name"),
  stockCategoryId: uuid("stock_category_id").references(() => stockCategory.id),
  stockCategoryName: text("stock_category_name"),
  defaultGodownId: uuid("default_godown_id").references(() => godown.id),
  unitId: uuid("unit_id").references(() => unit.id),
  baseUnit: text("base_unit"),
  altUnit: text("alt_unit"),
  alternateUnitId: uuid("alternate_unit_id").references(() => unit.id),
  altConversion: numeric("alt_conversion", { precision: 18, scale: 6 }),
  altUnitNumerator: numeric("alt_unit_numerator", { precision: 18, scale: 6 }),
  altUnitDenominator: numeric("alt_unit_denominator", {
    precision: 18,
    scale: 6,
  }),
  altRatioNumerator: bigint("alt_ratio_numerator", { mode: "number" }),
  altRatioDenominator: bigint("alt_ratio_denominator", { mode: "number" }),
  hsnSac: text("hsn_sac"),
  hsnDescription: text("hsn_description"),
  taxCalculationType: text("tax_calculation_type")
    .notNull()
    .default("on_value"),
  gstRate: numeric("gst_rate", { precision: 5, scale: 2 }),
  gstSupplyType: text("gst_supply_type"),
  mrp: numeric("mrp", { precision: 18, scale: 2 }),
  reorderLevel: numeric("reorder_level", { precision: 18, scale: 6 }),
  reorderQty: numeric("reorder_qty", { precision: 18, scale: 6 }),
  minStockLevel: numeric("min_stock_level", { precision: 18, scale: 6 }),
  maxStockLevel: numeric("max_stock_level", { precision: 18, scale: 6 }),
  minimumOrderQty: numeric("minimum_order_qty", { precision: 18, scale: 6 }),
  reorderMinOrderQty: numeric("reorder_min_order_qty", {
    precision: 18,
    scale: 6,
  }),
  reorderMaxOrderQty: numeric("reorder_max_order_qty", {
    precision: 18,
    scale: 6,
  }),
  openingQuantity: numeric("opening_quantity", { precision: 18, scale: 6 })
    .notNull()
    .default("0.000000"),
  openingRate: numeric("opening_rate", { precision: 18, scale: 6 })
    .notNull()
    .default("0.000000"),
  openingValue: numeric("opening_value", { precision: 18, scale: 2 })
    .notNull()
    .default("0.00"),
  openingDate: date("opening_date"),
  isBatchWise: boolean("is_batch_wise").notNull().default(false),
  trackExpiry: boolean("track_expiry").notNull().default(false),
  shelfLifeDays: integer("shelf_life_days"),
  expiryAlertDays: integer("expiry_alert_days").notNull().default(30),
  isSerialWise: boolean("is_serial_wise").notNull().default(false),
  isActive: boolean("is_active").notNull().default(true),
  standardCost: numeric("standard_cost", { precision: 18, scale: 6 }),
  standardSellingPrice: numeric("standard_selling_price", {
    precision: 18,
    scale: 6,
  }),
  taxInclusive: boolean("tax_inclusive").notNull().default(false),
  isTaxInclusivePurchase: boolean("is_tax_inclusive_purchase")
    .notNull()
    .default(false),
  isNonGst: boolean("is_non_gst").notNull().default(false),
  isNilRated: boolean("is_nil_rated").notNull().default(false),
  isExempt: boolean("is_exempt").notNull().default(false),
  reverseCharge: boolean("reverse_charge").notNull().default(false),
  itcEligibility: text("itc_eligibility").notNull().default("eligible"),
  cessRate: numeric("cess_rate", { precision: 5, scale: 2 })
    .notNull()
    .default("0.00"),
  cessPerUnitPaise: bigint("cess_per_unit_paise", { mode: "number" })
    .notNull()
    .default(0),
  taxEffectiveFrom: date("tax_effective_from"),
  status: text("status").notNull().default("active"),
  itemType: text("item_type").notNull().default("stock"),
  vendor: text("vendor"),
  invoiceTemplate: text("invoice_template").default("standard"),
  tags: text("tags").array(),
  media: text("media").array(),
  barcode: text("barcode"),
  eanUpc: text("ean_upc"),
  asin: text("asin"),
  mpn: text("mpn"),
  brand: text("brand"),
  countryOfOrigin: text("country_of_origin"),
  customsTariffDuty: numeric("customs_tariff_duty", { precision: 5, scale: 2 }),
  eInvoiceApplicable: boolean("e_invoice_applicable").notNull().default(true),
  eWayBillThresholdOverride: numeric("e_way_bill_threshold_override", {
    precision: 18,
    scale: 2,
  }),
  mrpBasedTax: boolean("mrp_based_tax").notNull().default(false),
  abatementRate: numeric("abatement_rate", { precision: 5, scale: 2 })
    .notNull()
    .default("0.00"),
  isBomActive: boolean("is_bom_active").notNull().default(false),
  productionUnit: text("production_unit").default("1 Unit"),
  byProducts: text("by_products"),
  valuationMethod: text("valuation_method").default("weighted_average"),
  incomeAccountId: uuid("income_account_id").references(() => account.id),
  expenseAccountId: uuid("expense_account_id").references(() => account.id),
  assetAccountId: uuid("asset_account_id").references(() => account.id),
  stockAccountId: uuid("stock_account_id").references(() => account.id),
  cogsAccountId: uuid("cogs_account_id").references(() => account.id),
  adjustmentAccountId: uuid("adjustment_account_id").references(
    () => account.id,
  ),
  ppvAccountId: uuid("ppv_account_id").references(() => account.id),
  grirAccountId: uuid("grir_account_id").references(() => account.id),
  allowNegativeStock: boolean("allow_negative_stock").notNull().default(false),
  sellOutOfStock: boolean("sell_out_of_stock").notNull().default(false),
  minSalesQty: numeric("min_sales_qty", { precision: 18, scale: 6 }),
  maxSalesQty: numeric("max_sales_qty", { precision: 18, scale: 6 }),
  salesDescription: text("sales_description"),
  purchaseDescription: text("purchase_description"),
  leadTimeDays: integer("lead_time_days"),
  defaultSalesUnit: text("default_sales_unit"),
  defaultPurchaseUnit: text("default_purchase_unit"),
  defaultSalesUnitId: uuid("default_sales_unit_id").references(() => unit.id, {
    onDelete: "set null",
  }),
  defaultPurchaseUnitId: uuid("default_purchase_unit_id").references(
    () => unit.id,
    { onDelete: "set null" },
  ),
  customFields: text("custom_fields"),
  notes: text("notes"),
  preferredSupplierId: uuid("preferred_supplier_id"),
  supplierPartNumber: text("supplier_part_number"),
  taxability: text("taxability", {
    enum: ["taxable", "exempt", "nil_rated", "non_gst"],
  })
    .notNull()
    .default("taxable"),
  salespersonId: uuid("salesperson_id"),
  salesGroupId: uuid("sales_group_id"),
  purchasingGroupId: uuid("purchasing_group_id"),
  version: integer("version").notNull().default(1),
  attachments: text("attachments")
    .array()
    .default(sql`'{}'`),
  tallyGuid: text("tally_guid"),
  importJobId: uuid("import_job_id"),
  openingPoId: uuid("opening_po_id"),
  openingGrnId: uuid("opening_grn_id"),
  defaultCostCentreId: uuid("default_cost_centre_id"),
  defaultProfitCentreId: uuid("default_profit_centre_id"),
  defaultTdsSection: text("default_tds_section"),
  unitWeight: numeric("unit_weight", { precision: 12, scale: 4 }),
  source: text("source").notNull().default("manual"),
  sourceRef: text("source_ref"),
  verified: boolean("verified").notNull().default(true),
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
  branchGstinId: uuid("branch_gstin_id"),
  branchLabel: text("branch_label"),
  godownId: uuid("godown_id").references(() => godown.id),
  godownName: text("godown_name"),
  batchName: text("batch_name"),
  serialNumber: text("serial_number"),
  quantity: numeric("quantity", { precision: 18, scale: 6 })
    .notNull()
    .default("0.000000"),
  rate: numeric("rate", { precision: 18, scale: 6 })
    .notNull()
    .default("0.000000"),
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
  rate: numeric("rate", { precision: 18, scale: 6 })
    .notNull()
    .default("0.000000"),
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
  categoryId: uuid("category_id"),
  parentId: uuid("parent_id"),
  code: text("code"),
  name: text("name").notNull(),
  parentName: text("parent_name"),
  alias: text("alias"),
  type: text("type").notNull().default("other"), // 'production' | 'service' | 'administration' | 'selling' | 'project' | 'other'
  ownerUserId: text("owner_user_id"),
  defaultProfitCentreId: uuid("default_profit_centre_id"),
  validFrom: date("valid_from"),
  validTo: date("valid_to"),
  status: text("status").notNull().default("active"), // 'active' | 'blocked' | 'closed'
  path: text("path").notNull().default(""),
  depth: integer("depth").notNull().default(1),
  sortOrder: integer("sort_order").notNull().default(0),
  budgetControlMode: text("budget_control_mode"), // null | 'off' | 'warn' | 'block'
  notes: text("notes"),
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
  billRefId: uuid("bill_ref_id"),
  side: text("side"),
  allocDate: date("alloc_date"),
  amountPaise: bigint("amount_paise", { mode: "number" }),
  createdBy: text("created_by"),
  notes: text("notes"),
  dueDate: date("due_date"),
  creditDays: integer("credit_days"),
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
  costCategoryId: uuid("cost_category_id"),
  costCentreId: uuid("cost_centre_id").references(() => costCentre.id),
  costCentreName: text("cost_centre_name"),
  amount: numeric("amount", { precision: 18, scale: 2 })
    .notNull()
    .default("0.00"),
  amountPaise: bigint("amount_paise", { mode: "number" }).notNull().default(0),
  sharePercent: numeric("share_percent", { precision: 9, scale: 4 }),
  shareBasis: text("share_basis").notNull().default("amount"), // 'amount' | 'percent' | 'equal' | 'derived'
  source: text("source").notNull().default("user"), // 'user' | 'rule' | 'default' | 'suggestion'
  version: integer("version").notNull().default(1),
  supersededBy: uuid("superseded_by"),
  reclassifyReason: text("reclassify_reason"),
  createdBy: text("created_by"),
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
  manufacturingDate: date("manufacturing_date"),
  expiryDate: date("expiry_date"),
  quantity: numeric("quantity", { precision: 18, scale: 6 })
    .notNull()
    .default("0.000000"),
  billedQuantity: numeric("billed_quantity", { precision: 18, scale: 6 })
    .notNull()
    .default("0.000000"),
  unitSymbol: text("unit_symbol"),
  enteredQty: numeric("entered_qty", { precision: 18, scale: 6 }),
  enteredUnitId: uuid("entered_unit_id").references(() => unit.id, {
    onDelete: "set null",
  }),
  enteredUnitSymbol: text("entered_unit_symbol"),
  conversionFactor: numeric("conversion_factor", { precision: 18, scale: 6 })
    .notNull()
    .default("1.000000"),
  baseQty: numeric("base_qty", { precision: 18, scale: 6 }),
  ratePerEnteredUnit: numeric("rate_per_entered_unit", {
    precision: 18,
    scale: 6,
  }),
  rate: numeric("rate", { precision: 18, scale: 6 })
    .notNull()
    .default("0.000000"),
  amount: numeric("amount", { precision: 18, scale: 2 })
    .notNull()
    .default("0.00"),
  discount: numeric("discount", { precision: 18, scale: 2 })
    .notNull()
    .default("0.00"),
  hsnSac: text("hsn_sac"),
  gstRate: numeric("gst_rate", { precision: 5, scale: 2 }),
  isDeemedPositive: boolean("is_deemed_positive"),
  isFreeOfCost: boolean("is_free_of_cost").notNull().default(false),
  narration: text("narration"),
  accountId: uuid("account_id"),
  profitCentreId: uuid("profit_centre_id"),
  costCentreId: uuid("cost_centre_id"),
  internalOrderId: uuid("internal_order_id"),
  itcEligibility: text("itc_eligibility"),
  tdsSection: text("tds_section"),
  tdsRate: numeric("tds_rate", { precision: 5, scale: 2 }),
  discountPercent: numeric("discount_percent", { precision: 7, scale: 4 }),
  discountType: text("discount_type"),
  discountValue: numeric("discount_value", { precision: 18, scale: 4 }),
  freeQty: numeric("free_qty", { precision: 18, scale: 4 })
    .notNull()
    .default("0.0000"),
  sourceOrderLineId: uuid("source_order_line_id"),
  sourceGrnLineId: uuid("source_grn_line_id"),
  sourceChallanLineId: uuid("source_challan_line_id"),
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

/** Autosaved draft for item creation/editing per user and company. */
export const itemFormDraft = pgTable(
  "item_form_draft",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull(),
    draftKey: text("draft_key").notNull(),
    payload: text("payload").notNull(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    unique("item_form_draft_company_user_key").on(
      table.companyId,
      table.userId,
      table.draftKey,
    ),
    index("item_form_draft_company_idx").on(table.companyId, table.userId),
  ],
);

/** User view preferences for item creation (mode and active views). */
export const itemViewPreference = pgTable(
  "item_view_preference",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull(),
    mode: text("mode").notNull().default("standard"),
    activeViews: text("active_views")
      .array()
      .notNull()
      .default(sql`'{}'`),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    unique("item_view_pref_company_user_key").on(table.companyId, table.userId),
    index("item_view_pref_company_idx").on(table.companyId, table.userId),
  ],
);

/** Item variants (color, size, etc.) */
export const itemVariant = pgTable(
  "item_variant",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    stockItemId: uuid("stock_item_id")
      .notNull()
      .references(() => stockItem.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    optionValues: text("option_values").notNull(), // JSON
    sku: text("sku"),
    barcode: text("barcode"),
    sellingPrice: numeric("selling_price", { precision: 18, scale: 2 }),
    buyingPrice: numeric("buying_price", { precision: 18, scale: 2 }),
    openingQuantity: numeric("opening_quantity", { precision: 18, scale: 4 })
      .notNull()
      .default("0.0000"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    index("item_variant_company_stock_idx").on(
      table.companyId,
      table.stockItemId,
    ),
  ],
);

/** Bill of Materials lines for manufactured items */
export const itemBomLine = pgTable(
  "item_bom_line",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    parentItemId: uuid("parent_item_id")
      .notNull()
      .references(() => stockItem.id, { onDelete: "cascade" }),
    componentItemId: uuid("component_item_id")
      .notNull()
      .references(() => stockItem.id, { onDelete: "cascade" }),
    quantity: numeric("quantity", { precision: 18, scale: 4 }).notNull(),
    scrapPercent: numeric("scrap_percent", { precision: 5, scale: 2 })
      .notNull()
      .default("0.00"),
    unitName: text("unit_name"),
    notes: text("notes"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("item_bom_line_company_parent_idx").on(
      table.companyId,
      table.parentItemId,
    ),
  ],
);

/** Item Supplier join table for multi-supplier tracking */
export const itemSupplier = pgTable(
  "item_supplier",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    stockItemId: uuid("stock_item_id")
      .notNull()
      .references(() => stockItem.id, { onDelete: "cascade" }),
    supplierPartyId: uuid("supplier_party_id"),
    supplierPartNumber: text("supplier_part_number"),
    leadTimeDays: integer("lead_time_days"),
    purchaseCost: numeric("purchase_cost", { precision: 18, scale: 2 }),
    isPreferred: boolean("is_preferred").notNull().default(false),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    index("item_supplier_company_stock_idx").on(
      table.companyId,
      table.stockItemId,
    ),
  ],
);

/** Normalized alternate unit conversions per item: 1 alt_unit = factor * base_unit */
export const itemUnitConversion = pgTable(
  "item_unit_conversion",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    itemId: uuid("item_id")
      .notNull()
      .references(() => stockItem.id, { onDelete: "cascade" }),
    altUnitId: uuid("alt_unit_id")
      .notNull()
      .references(() => unit.id, { onDelete: "restrict" }),
    baseUnitId: uuid("base_unit_id")
      .notNull()
      .references(() => unit.id, { onDelete: "restrict" }),
    parentUnitId: uuid("parent_unit_id").references(() => unit.id, {
      onDelete: "set null",
    }),
    parentFactor: numeric("parent_factor", { precision: 18, scale: 6 }),
    purchaseRate: numeric("purchase_rate", { precision: 18, scale: 2 }),
    salesRate: numeric("sales_rate", { precision: 18, scale: 2 }),
    factor: numeric("factor", { precision: 18, scale: 6 }).notNull(),
    numerator: bigint("numerator", { mode: "number" }),
    denominator: bigint("denominator", { mode: "number" }),
    role: text("role", {
      enum: ["both", "purchase", "sales", "packaging"],
    })
      .notNull()
      .default("both"),
    barcode: text("barcode"),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    index("idx_item_unit_conversion_company_item").on(
      table.companyId,
      table.itemId,
      table.sortOrder,
    ),
    unique("uq_item_unit_conversion_company_item_alt").on(
      table.companyId,
      table.itemId,
      table.altUnitId,
    ),
  ],
);

/** Value/rate-slab GST schedule for items priced on MRP or unit rate slabs. */
export const itemTaxSlab = pgTable(
  "item_tax_slab",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    stockItemId: uuid("stock_item_id")
      .notNull()
      .references(() => stockItem.id, { onDelete: "cascade" }),
    minRatePaise: bigint("min_rate_paise", { mode: "number" })
      .notNull()
      .default(0),
    maxRatePaise: bigint("max_rate_paise", { mode: "number" }),
    gstRate: numeric("gst_rate", { precision: 5, scale: 2 })
      .notNull()
      .default("0.00"),
    cessRate: numeric("cess_rate", { precision: 5, scale: 2 })
      .notNull()
      .default("0.00"),
    effectiveFrom: date("effective_from"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("idx_item_tax_slab_company_item").on(
      table.companyId,
      table.stockItemId,
    ),
  ],
);

export const stockConfig = pgTable("stock_config", {
  companyId: uuid("company_id")
    .primaryKey()
    .references(() => company.id, { onDelete: "cascade" }),
  inventoryEnabled: boolean("inventory_enabled").notNull().default(true),
  inventoryAccountingMode: text("inventory_accounting_mode")
    .notNull()
    .default("perpetual"),
  negativeStock: text("negative_stock").notNull().default("warn"),
  valuation: text("valuation").notNull().default("weighted_average"),
  stockAccountId: uuid("stock_account_id").references(() => account.id),
  cogsAccountId: uuid("cogs_account_id").references(() => account.id),
  openingAccountId: uuid("opening_account_id").references(() => account.id),
  differenceAccountId: uuid("difference_account_id").references(
    () => account.id,
  ),
  ppvAccountId: uuid("ppv_account_id").references(() => account.id),
  grirAccountId: uuid("grir_account_id").references(() => account.id),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

/** Physical stock ledger (qty/date/item/godown/direction immutable; valuation outputs in stock_valuation_event). */
export const stockMovement = pgTable(
  "stock_movement",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    stockItemId: uuid("stock_item_id")
      .notNull()
      .references(() => stockItem.id),
    godownId: uuid("godown_id").references(() => godown.id),
    direction: text("direction").notNull(),
    kind: text("kind").notNull(),
    quantity: numeric("quantity", { precision: 18, scale: 4 }).notNull(),
    enteredQty: numeric("entered_qty", { precision: 18, scale: 6 }),
    enteredUnitId: uuid("entered_unit_id").references(() => unit.id, {
      onDelete: "set null",
    }),
    enteredUnitSymbol: text("entered_unit_symbol"),
    conversionFactor: numeric("conversion_factor", { precision: 18, scale: 6 })
      .notNull()
      .default("1.000000"),
    baseQty: numeric("base_qty", { precision: 18, scale: 6 }),
    ratePerEnteredUnit: numeric("rate_per_entered_unit", {
      precision: 18,
      scale: 6,
    }),
    rate: numeric("rate", { precision: 18, scale: 6 })
      .notNull()
      .default("0.000000"),
    value: numeric("value", { precision: 18, scale: 2 })
      .notNull()
      .default("0.00"),
    occurredOn: date("occurred_on").notNull(),
    voucherId: uuid("voucher_id").references(() => voucher.id, {
      onDelete: "cascade",
    }),
    purchaseOrderId: uuid("purchase_order_id"),
    grnId: uuid("grn_id"),
    deliveryNoteId: uuid("delivery_note_id"),
    batchName: text("batch_name"),
    serialNumber: text("serial_number"),
    manufacturingDate: date("manufacturing_date"),
    expiryDate: date("expiry_date"),
    referenceNote: text("reference_note"),
    idempotencyKey: text("idempotency_key").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    unique("stock_movement_idempotent").on(
      table.companyId,
      table.idempotencyKey,
    ),
    index("stock_movement_item_date").on(
      table.companyId,
      table.stockItemId,
      table.occurredOn,
    ),
    index("stock_movement_date").on(table.companyId, table.occurredOn),
    index("stock_movement_godown").on(table.companyId, table.godownId),
    index("idx_stock_movement_voucher_id").on(table.voucherId),
    index("idx_stock_movement_po_id").on(table.purchaseOrderId),
    index("idx_stock_movement_grn_id").on(table.grnId),
    index("idx_stock_movement_dn_id").on(table.deliveryNoteId),
  ],
);

export const stockValuationEvent = pgTable(
  "stock_valuation_event",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    stockItemId: uuid("stock_item_id")
      .notNull()
      .references(() => stockItem.id, { onDelete: "cascade" }),
    godownId: uuid("godown_id").references(() => godown.id),
    movementId: uuid("movement_id").references(() => stockMovement.id, {
      onDelete: "cascade",
    }),
    occurredOn: date("occurred_on").notNull(),
    seqOrder: bigint("seq_order", { mode: "number" }).notNull().default(0),
    eventKind: text("event_kind").notNull(),
    direction: text("direction").notNull(),
    quantity: numeric("quantity", { precision: 18, scale: 4 })
      .notNull()
      .default("0.0000"),
    unitCost: numeric("unit_cost", { precision: 18, scale: 6 })
      .notNull()
      .default("0.000000"),
    value: numeric("value", { precision: 18, scale: 2 })
      .notNull()
      .default("0.00"),
    runningQty: numeric("running_qty", { precision: 18, scale: 4 })
      .notNull()
      .default("0.0000"),
    runningValue: numeric("running_value", { precision: 18, scale: 2 })
      .notNull()
      .default("0.00"),
    costVariance: numeric("cost_variance", { precision: 18, scale: 2 })
      .notNull()
      .default("0.00"),
    layerRef: text("layer_ref"),
    replayGeneration: bigint("replay_generation", { mode: "number" })
      .notNull()
      .default(1),
    idempotencyKey: text("idempotency_key").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("stock_valuation_event_idempotent").on(
      table.companyId,
      table.idempotencyKey,
    ),
    index("stock_valuation_event_stream_idx").on(
      table.companyId,
      table.stockItemId,
      table.godownId,
      table.occurredOn,
      table.seqOrder,
    ),
    index("stock_valuation_event_movement_idx").on(
      table.companyId,
      table.movementId,
    ),
  ],
);
