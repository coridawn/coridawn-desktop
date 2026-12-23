import {
  pgTable,
  text,
  timestamp,
  uuid,
  date,
  boolean,
  integer,
  jsonb,
  numeric,
  primaryKey,
  foreignKey,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { company } from "./company";
import { fiscalYear } from "./fiscal_year";

export const accountGroup = pgTable("account_group", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id")
    .notNull()
    .references(() => company.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  code: text("code"),
  parentId: uuid("parent_id"),
  nature: text("nature").notNull(), // 'asset', 'liability', 'equity', 'income', 'expense'
  tallyGuid: text("tally_guid"),
  parentName: text("parent_name"),
  alias: text("alias"),
  description: text("description"),
  isPredefined: boolean("is_predefined").notNull().default(false),
  isPrimary: boolean("is_primary").notNull().default(false),
  isPartyGroup: boolean("is_party_group").notNull().default(false),
  affectsGrossProfit: boolean("affects_gross_profit").notNull().default(false),
  scheduleIiiHead: text("schedule_iii_head"),
  normalBalance: text("normal_balance"), // 'Dr' | 'Cr' | null for either-side groups
  sortOrder: integer("sort_order").notNull().default(0),
  reservedKey: text("reserved_key"), // stable immutable key for predefined groups; null for user groups
  costCentreMode: text("cost_centre_mode").notNull().default("none"), // 'none' | 'optional' | 'mandatory'
  profitCentreMode: text("profit_centre_mode").notNull().default("none"), // 'none' | 'optional' | 'mandatory'
  ccApplicability: text("cc_applicability").default("optional"), // 'required' | 'optional' | 'not_applicable' | 'excluded' | 'inherited_strict'
  pcApplicability: text("pc_applicability").default("optional"), // 'required' | 'optional' | 'derived_from_item' | 'excluded'
  defaultCostCentreId: uuid("default_cost_centre_id"),
  defaultProfitCentreId: uuid("default_profit_centre_id"),
  importJobId: uuid("import_job_id"),
  archivedAt: timestamp("archived_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const userTablePreference = pgTable(
  "user_table_preference",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull(),
    tableKey: text("table_key").notNull(),
    config: jsonb("config").notNull().default({}),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => ({
    companyUserTableUnique: uniqueIndex(
      "user_table_preference_company_user_table_uq",
    ).on(table.companyId, table.userId, table.tableKey),
  }),
);

export const account = pgTable("account", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id")
    .notNull()
    .references(() => company.id, { onDelete: "cascade" }),
  accountGroupId: uuid("account_group_id")
    .notNull()
    .references(() => accountGroup.id),
  name: text("name").notNull(),
  code: text("code"),
  isSystem: boolean("is_system").notNull().default(false),
  openingBalance: numeric("opening_balance", { precision: 18, scale: 2 })
    .notNull()
    .default("0.00"),
  openingBalanceType: text("opening_balance_type").notNull().default("Dr"), // 'Dr' or 'Cr'
  tallyGuid: text("tally_guid"),
  parentGroupName: text("parent_group_name"),
  alias: text("alias"),
  isPredefined: boolean("is_predefined").notNull().default(false),
  ledgerKind: text("ledger_kind").notNull().default("general"), // 'general' | 'customer' | 'supplier'
  isParty: boolean("is_party").notNull().default(false),
  partyType: text("party_type"), // 'debtor' | 'creditor' | null
  gstin: text("gstin"),
  gstinVerifiedAt: timestamp("gstin_verified_at"),
  gstinStatus: text("gstin_status"),
  gstTaxpayerType: text("gst_taxpayer_type"),
  gstConstitution: text("gst_constitution"),
  gstReturnStatus: jsonb("gst_return_status"),
  pan: text("pan"),
  panVerifiedAt: timestamp("pan_verified_at"),
  panStatus: text("pan_status"),
  aadhaarSeedingStatus: text("aadhaar_seeding_status"),
  msmeNumber: text("msme_number"),
  msmeCategory: text("msme_category"),
  msmeVerifiedAt: timestamp("msme_verified_at"),
  hasWrittenMsmeAgreement: boolean("has_written_msme_agreement")
    .notNull()
    .default(false),
  defaultTdsSection: text("default_tds_section"),
  defaultTcsSection: text("default_tcs_section"),
  entityStatus: text("entity_status"),
  stateCode: text("state_code"),
  gstRegistrationType: text("gst_registration_type"),
  billWiseEnabled: boolean("bill_wise_enabled").notNull().default(false),
  creditPeriodDays: integer("credit_period_days"),
  creditLimit: numeric("credit_limit", { precision: 18, scale: 2 }),
  address: text("address"),
  addressLine1: text("address_line1"),
  addressLine2: text("address_line2"),
  city: text("city"),
  pincode: text("pincode"),
  country: text("country").default("India"),
  placeId: text("place_id"),
  latitude: numeric("latitude", { precision: 9, scale: 6 }),
  longitude: numeric("longitude", { precision: 9, scale: 6 }),
  geoRefreshedAt: timestamp("geo_refreshed_at", { withTimezone: true }),
  geocodePrecision: text("geocode_precision"),
  phoneExtractedReview: boolean("phone_extracted_review")
    .notNull()
    .default(false),
  email: text("email"),
  phone: text("phone"),
  contactPerson: text("contact_person"),
  bankName: text("bank_name"),
  bankAccountNumber: text("bank_account_number"),
  bankIfsc: text("bank_ifsc"),
  bankBranch: text("bank_branch"),
  bankAccountVerifiedAt: timestamp("bank_account_verified_at"),
  bankBeneficiaryName: text("bank_beneficiary_name"),
  closingBalanceSource: numeric("closing_balance_source", {
    precision: 18,
    scale: 2,
  }),
  currencyName: text("currency_name"),
  description: text("description"),
  isArchived: boolean("is_archived").notNull().default(false),
  scheduleIiiHead: text("schedule_iii_head"),
  costCentreModeOverride: text("cost_centre_mode_override"), // null = inherit | 'none' | 'optional' | 'mandatory'
  profitCentreModeOverride: text("profit_centre_mode_override"), // null = inherit | 'none' | 'optional' | 'mandatory'
  ccApplicabilityOverride: text("cc_applicability_override"),
  pcApplicabilityOverride: text("pc_applicability_override"),
  defaultCostCentreId: uuid("default_cost_centre_id"),
  defaultProfitCentreId: uuid("default_profit_centre_id"),
  defaultGodownId: uuid("default_godown_id"),
  defaultSalesperson: text("default_salesperson"),
  defaultSplitTemplateId: uuid("default_split_template_id"),
  defaultExpenseLedgerId: uuid("default_expense_ledger_id"),
  importJobId: uuid("import_job_id"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const numberingSequence = pgTable(
  "numbering_sequence",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    fiscalYearId: uuid("fiscal_year_id"),
    voucherType: text("voucher_type").notNull(),
    prefix: text("prefix").notNull(),
    currentValue: integer("current_value").notNull().default(0),
    suffix: text("suffix"),
    padding: integer("padding").notNull().default(5),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => ({
    companyTypeFiscalYearUnique: uniqueIndex(
      "numbering_sequence_company_type_fiscal_year_unique",
    ).on(table.companyId, table.voucherType, table.fiscalYearId),
    companyFiscalYearForeignKey: foreignKey({
      name: "numbering_sequence_company_fiscal_year_fkey",
      columns: [table.companyId, table.fiscalYearId],
      foreignColumns: [fiscalYear.companyId, fiscalYear.id],
    }).onDelete("cascade"),
  }),
);

export const periodLock = pgTable("period_lock", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id")
    .notNull()
    .references(() => company.id, { onDelete: "cascade" }),
  lockedUptoDate: date("locked_upto_date").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const voucher = pgTable(
  "voucher",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    voucherType: text("voucher_type").notNull(), // 'sales', 'purchase', 'receipt', 'payment', 'journal', 'contra', 'credit_note', 'debit_note'
    voucherNumber: text("voucher_number").notNull(),
    draftRef: text("draft_ref"),
    customVoucherNumber: boolean("custom_voucher_number")
      .notNull()
      .default(false),
    date: date("date").notNull(),
    narration: text("narration"),
    status: text("status").notNull().default("draft"), // 'draft', 'posted', 'reversed', 'cancelled', 'amended'
    reversalReason: text("reversal_reason"),
    cancelReason: text("cancel_reason"),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    cancelledBy: text("cancelled_by"),
    noteReasonCode: text("note_reason_code"),
    originalInvoiceLinks: jsonb("original_invoice_links")
      .notNull()
      .default([]),
    referenceId: uuid("reference_id"),
    sourceVoucherId: uuid("source_voucher_id"),
    createdBy: text("created_by").notNull(),
    sourceGuid: text("source_guid"),
    voucherTypeName: text("voucher_type_name"),
    voucherSubtype: text("voucher_subtype"),
    partyName: text("party_name"),
    partyGstin: text("party_gstin"),
    placeOfSupply: text("place_of_supply"),
    effectiveDate: date("effective_date"),
    referenceNo: text("reference_no"),
    referenceDate: date("reference_date"),
    totalAmount: numeric("total_amount", { precision: 18, scale: 2 })
      .notNull()
      .default("0.00"),
    roundOff: numeric("round_off", { precision: 18, scale: 2 })
      .notNull()
      .default("0.00"),
    isInvoice: boolean("is_invoice").notNull().default(false),
    isCancelled: boolean("is_cancelled").notNull().default(false),
    isOptional: boolean("is_optional").notNull().default(false),
    isPostDated: boolean("is_post_dated").notNull().default(false),
    source: text("source").notNull().default("manual"),
    sourceRef: text("source_ref"),
    sourceConfidence: text("source_confidence"),
    supplierDupKey: text("supplier_dup_key"),
    fyKey: text("fy_key"),
    duplicateOverrideReason: text("duplicate_override_reason"),
    importJobId: uuid("import_job_id"),
    purchaseOrderId: uuid("purchase_order_id"),
    grnId: uuid("grn_id"),
    creditDays: integer("credit_days"),
    dueDate: date("due_date"),
    dueDateSource: text("due_date_source"),
    isServiceVoucher: boolean("is_service_voucher").notNull().default(false),
    isReverseCharge: boolean("is_reverse_charge").notNull().default(false),
    challanNo: text("challan_no"),
    challanDate: date("challan_date"),
    rcmSourceVoucherIds: jsonb("rcm_source_voucher_ids")
      .$type<string[]>()
      .notNull()
      .default([]),
    serviceBillingMode: text("service_billing_mode"),
    serviceMilestoneLabel: text("service_milestone_label"),
    defaultCostCentreId: uuid("default_cost_centre_id"),
    defaultProfitCentreId: uuid("default_profit_centre_id"),
    customDocumentTypeId: uuid("custom_document_type_id"),
    customFieldsJson: jsonb("custom_fields_json"),
    poNumber: text("po_number"),
    terms: text("terms"),
    supplyCategory: text("supply_category"),
    placeOfSupplyStateCode: text("place_of_supply_state_code"),
    billingAddress: text("billing_address"),
    shippingAddress: text("shipping_address"),
    transportDetails: jsonb("transport_details"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => ({
    postedNumberUnique: uniqueIndex("uq_voucher_company_type_number_posted")
      .on(t.companyId, t.voucherType, t.voucherNumber)
      .where(sql`"status" = 'posted' AND "is_cancelled" = false`),
    purchaseDupGuardUnique: uniqueIndex("ux_voucher_purchase_dup_guard")
      .on(t.companyId, t.supplierDupKey, t.fyKey)
      .where(
        sql`"voucher_type" = 'purchase' AND "status" = 'posted' AND "is_cancelled" = false AND "supplier_dup_key" IS NOT NULL AND "fy_key" IS NOT NULL AND "duplicate_override_reason" IS NULL`,
      ),
    sourceVoucherIdx: index("idx_voucher_company_source_voucher").on(
      t.companyId,
      t.sourceVoucherId,
    ),
  }),
);

export const voucherLine = pgTable("voucher_line", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id")
    .notNull()
    .references(() => company.id, { onDelete: "cascade" }),
  voucherId: uuid("voucher_id")
    .notNull()
    .references(() => voucher.id, { onDelete: "cascade" }),
  accountId: uuid("account_id")
    .notNull()
    .references(() => account.id),
  debit: numeric("debit", { precision: 18, scale: 2 })
    .notNull()
    .default("0.00"),
  credit: numeric("credit", { precision: 18, scale: 2 })
    .notNull()
    .default("0.00"),
  narration: text("narration"),
  ledgerName: text("ledger_name"),
  isParty: boolean("is_party").notNull().default(false),
  isDeemedPositive: boolean("is_deemed_positive"),
  gstRate: numeric("gst_rate", { precision: 5, scale: 2 }),
  taxAmount: numeric("tax_amount", { precision: 18, scale: 2 }),
  costCentreName: text("cost_centre_name"),
  profitCentreId: uuid("profit_centre_id"),
  profitCentreSource: text("profit_centre_source"), // 'user' | 'rule' | 'default' | 'suggestion'
  internalOrderId: uuid("internal_order_id"),
  costCategoryValuesJson: jsonb("cost_category_values_json"),
  godownId: uuid("godown_id"),
  itcEligibility: text("itc_eligibility"),
  tdsSection: text("tds_section"),
  tdsRate: numeric("tds_rate", { precision: 5, scale: 2 }),
  discountAmount: numeric("discount_amount", { precision: 18, scale: 2 }),
  discountPercent: numeric("discount_percent", { precision: 7, scale: 4 }),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const accountBalance = pgTable(
  "account_balance",
  {
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    accountId: uuid("account_id")
      .notNull()
      .references(() => account.id),
    debitTotal: numeric("debit_total", { precision: 18, scale: 2 })
      .notNull()
      .default("0.00"),
    creditTotal: numeric("credit_total", { precision: 18, scale: 2 })
      .notNull()
      .default("0.00"),
    netBalance: numeric("net_balance", { precision: 18, scale: 2 })
      .notNull()
      .default("0.00"),
    netBalanceType: text("net_balance_type").notNull().default("Dr"),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.companyId, t.accountId] }),
  }),
);
