import {
  pgTable,
  text,
  timestamp,
  uuid,
  date,
  boolean,
  jsonb,
  numeric,
  integer,
  unique,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";
import { company } from "./company";

/** HSN/SAC master with effective-dated rates. Global reference table. */
export const hsnSacMaster = pgTable(
  "hsn_sac_master",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    code: text("code").notNull(), // HSN (goods) or SAC (services) code
    description: text("description").notNull(),
    unit: text("unit"), // UQC code for goods
    isService: boolean("is_service").notNull().default(false),
    // Effective-dated rates (CGST, SGST/UTGST, IGST, Cess, Compensation Cess)
    cgstRate: numeric("cgst_rate", { precision: 5, scale: 2 })
      .notNull()
      .default("0.00"),
    sgstRate: numeric("sgst_rate", { precision: 5, scale: 2 })
      .notNull()
      .default("0.00"),
    igstRate: numeric("igst_rate", { precision: 5, scale: 2 })
      .notNull()
      .default("0.00"),
    cessRate: numeric("cess_rate", { precision: 5, scale: 2 })
      .notNull()
      .default("0.00"),
    compensationCessRate: numeric("compensation_cess_rate", {
      precision: 5,
      scale: 2,
    })
      .notNull()
      .default("0.00"),
    // Effective dating
    effectiveFrom: date("effective_from").notNull(),
    effectiveTo: date("effective_to"),
    // Source reference
    notificationRef: text("notification_ref"),
    notificationDate: date("notification_date"),
    // Status
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    unique("hsn_sac_master_code_effective_from_key").on(
      table.code,
      table.effectiveFrom,
    ),
    index("hsn_sac_master_code_idx").on(table.code),
    index("hsn_sac_master_effective_idx").on(
      table.effectiveFrom,
      table.effectiveTo,
    ),
    index("hsn_sac_master_active_idx").on(table.isActive),
  ],
);

/** GST Rate Schedule with effective dating and notification references. */
export const gstRateSchedule = pgTable(
  "gst_rate_schedule",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    hsnSacPrefix: text("hsn_sac_prefix").notNull(),
    description: text("description").notNull(),
    isService: boolean("is_service").notNull().default(false),
    cgstRate: numeric("cgst_rate", { precision: 5, scale: 2 })
      .notNull()
      .default("0.00"),
    sgstRate: numeric("sgst_rate", { precision: 5, scale: 2 })
      .notNull()
      .default("0.00"),
    igstRate: numeric("igst_rate", { precision: 5, scale: 2 })
      .notNull()
      .default("0.00"),
    cessRate: numeric("cess_rate", { precision: 5, scale: 2 })
      .notNull()
      .default("0.00"),
    effectiveFrom: date("effective_from").notNull(),
    effectiveTo: date("effective_to"),
    notificationRef: text("notification_ref"),
    verified: boolean("verified").notNull().default(true),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    index("gst_rate_schedule_prefix_idx").on(table.hsnSacPrefix),
    index("gst_rate_schedule_effective_idx").on(
      table.effectiveFrom,
      table.effectiveTo,
    ),
  ],
);

/** Tax rate table with effective-dated rates per company (GST rates). */
export const taxRate = pgTable(
  "tax_rate",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    hsnSac: text("hsn_sac"),
    rate: numeric("rate", { precision: 5, scale: 2 }).notNull().default("0"),
    cess: numeric("cess", { precision: 5, scale: 2 }).notNull().default("0"),
    effectiveFrom: date("effective_from").notNull().defaultNow(),
    effectiveTo: date("effective_to"),
    sourceUrl: text("source_url"),
    verified: boolean("verified").notNull().default(false),
    devPlaceholder: boolean("dev_placeholder").notNull().default(true),
    isReverseCharge: boolean("is_reverse_charge").notNull().default(false),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    index("tax_rate_company_lookup").on(
      table.companyId,
      table.isActive,
      table.effectiveFrom,
    ),
  ],
);

/** Tax category for grouping (e.g., "GST 18%", "GST 12%", "Exempt", "Nil Rated"). */
export const taxCategory = pgTable("tax_category", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id")
    .notNull()
    .references(() => company.id, { onDelete: "cascade" }),
  name: text("name").notNull(), // e.g., "GST 18% Intra-State", "Export Zero Rated"
  description: text("description"),
  // Whether this is a system/default category
  isSystem: boolean("is_system").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

/** Tax template - readable names built from rates, not typed. */
export const taxTemplate = pgTable(
  "tax_template",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    name: text("name").notNull(), // e.g., "GST 18% Intra-State", "RCM Services 18%"
    categoryId: uuid("category_id").references(() => taxCategory.id),
    // Template lines defining which tax rates apply
    // For intra-state: CGST + SGST; Inter-state: IGST; RCM: applicable rates
    cgstRate: numeric("cgst_rate", { precision: 5, scale: 2 })
      .notNull()
      .default("0.00"),
    sgstRate: numeric("sgst_rate", { precision: 5, scale: 2 })
      .notNull()
      .default("0.00"),
    igstRate: numeric("igst_rate", { precision: 5, scale: 2 })
      .notNull()
      .default("0.00"),
    cessRate: numeric("cess_rate", { precision: 5, scale: 2 })
      .notNull()
      .default("0.00"),
    compensationCessRate: numeric("compensation_cess_rate", {
      precision: 5,
      scale: 2,
    })
      .notNull()
      .default("0.00"),
    isReverseCharge: boolean("is_reverse_charge").notNull().default(false),
    itcEligibility: text("itc_eligibility").notNull().default("eligible"),
    // Applicability
    transactionNature: text("transaction_nature").notNull().default("goods"),
    placeOfSupply: text("place_of_supply").notNull().default("intra_state"),
    registrationType: text("registration_type")
      .notNull()
      .default("regular_to_regular"),
    // Effective dating
    effectiveFrom: date("effective_from").notNull(),
    effectiveTo: date("effective_to"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    index("tax_template_company_idx").on(table.companyId),
    index("tax_template_effective_idx").on(
      table.effectiveFrom,
      table.effectiveTo,
    ),
  ],
);

/** Company GST registration details. */
export const companyGstRegistration = pgTable(
  "company_gst_registration",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    gstin: text("gstin").notNull(),
    legalName: text("legal_name").notNull(),
    tradeName: text("trade_name"),
    stateCode: text("state_code").notNull(), // FK to gst_state.code
    // Registration type: regular, composition, unregistered, sez, ecommerce_operator, isd
    registrationType: text("registration_type").notNull().default("regular"),
    // Composition scheme details
    compositionCategory: text("composition_category"), // manufacturer, trader, restaurant, other
    // Effective dates
    effectiveFrom: date("effective_from").notNull(),
    effectiveTo: date("effective_to"),
    // Status
    isActive: boolean("is_active").notNull().default(true),
    isPrimary: boolean("is_primary").notNull().default(true), // Primary GSTIN for the company
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    unique("company_gst_registration_company_gstin_key").on(
      table.companyId,
      table.gstin,
    ),
    index("company_gst_registration_company_idx").on(table.companyId),
    index("company_gst_registration_state_idx").on(table.stateCode),
    index("company_gst_registration_effective_idx").on(
      table.effectiveFrom,
      table.effectiveTo,
    ),
  ],
);

/** Item or HSN-level tax rule overrides. */
export const itemTaxRule = pgTable(
  "item_tax_rule",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    // Either itemId or hsnSacCode must be set
    itemId: uuid("item_id"),
    hsnSacCode: text("hsn_sac_code"),
    // Override rates (if null, use tax_rate table lookup)
    cgstRate: numeric("cgst_rate", { precision: 5, scale: 2 }),
    sgstRate: numeric("sgst_rate", { precision: 5, scale: 2 }),
    igstRate: numeric("igst_rate", { precision: 5, scale: 2 }),
    cessRate: numeric("cess_rate", { precision: 5, scale: 2 }),
    compensationCessRate: numeric("compensation_cess_rate", {
      precision: 5,
      scale: 2,
    }),
    isReverseCharge: boolean("is_reverse_charge"),
    itcEligibility: text("itc_eligibility"),
    // Transaction nature override
    transactionNature: text("transaction_nature"),
    // Effective dating
    effectiveFrom: date("effective_from").notNull(),
    effectiveTo: date("effective_to"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    index("item_tax_rule_company_idx").on(table.companyId),
    index("item_tax_rule_item_idx").on(table.itemId),
    index("item_tax_rule_hsn_idx").on(table.hsnSacCode),
  ],
);

/** Party GST profile for customers/suppliers. */
export const partyGstProfile = pgTable(
  "party_gst_profile",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    // Reference to account/ledger
    accountId: uuid("account_id").notNull(),
    // GST details
    gstin: text("gstin"),
    registrationType: text("registration_type")
      .notNull()
      .default("unregistered"), // regular, composition, unregistered, sez, deemed_export, overseas
    stateCode: text("state_code"), // FK to gst_state.code
    isSez: boolean("is_sez").notNull().default(false),
    sezZone: text("sez_zone"),
    isExport: boolean("is_export").notNull().default(false),
    // For unregistered parties
    pan: text("pan"),
    // UIN for UN bodies, etc.
    uin: text("uin"),
    // TDS/TCS deductor details
    tdsDeductorTan: text("tds_deductor_tan"),
    tcsCollectorPan: text("tcs_collector_pan"),
    // Effective dating
    effectiveFrom: date("effective_from").notNull(),
    effectiveTo: date("effective_to"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    index("party_gst_profile_company_idx").on(table.companyId),
    index("party_gst_profile_account_idx").on(table.accountId),
    index("party_gst_profile_gstin_idx").on(table.gstin),
    index("party_gst_profile_state_idx").on(table.stateCode),
  ],
);

/** Tax calculation result for a document line. */
export const taxCalculationLine = pgTable(
  "tax_calculation_line",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    voucherId: uuid("voucher_id"),
    voucherLineId: uuid("voucher_line_id"),
    stockItemId: uuid("stock_item_id"),
    // Input values
    hsnSacCode: text("hsn_sac_code"),
    transactionNature: text("transaction_nature").notNull().default("goods"),
    taxableValue: numeric("taxable_value", { precision: 18, scale: 2 })
      .notNull()
      .default("0.00"),
    quantity: numeric("quantity", { precision: 18, scale: 4 }),
    discount: numeric("discount", { precision: 18, scale: 2 })
      .notNull()
      .default("0.00"),
    isTaxInclusive: boolean("is_tax_inclusive").notNull().default(false),
    // Calculated tax breakdown
    cgstRate: numeric("cgst_rate", { precision: 5, scale: 2 })
      .notNull()
      .default("0.00"),
    sgstRate: numeric("sgst_rate", { precision: 5, scale: 2 })
      .notNull()
      .default("0.00"),
    igstRate: numeric("igst_rate", { precision: 5, scale: 2 })
      .notNull()
      .default("0.00"),
    cessRate: numeric("cess_rate", { precision: 5, scale: 2 })
      .notNull()
      .default("0.00"),
    compensationCessRate: numeric("compensation_cess_rate", {
      precision: 5,
      scale: 2,
    })
      .notNull()
      .default("0.00"),
    cgstAmount: numeric("cgst_amount", { precision: 18, scale: 2 })
      .notNull()
      .default("0.00"),
    sgstAmount: numeric("sgst_amount", { precision: 18, scale: 2 })
      .notNull()
      .default("0.00"),
    igstAmount: numeric("igst_amount", { precision: 18, scale: 2 })
      .notNull()
      .default("0.00"),
    cessAmount: numeric("cess_amount", { precision: 18, scale: 2 })
      .notNull()
      .default("0.00"),
    compensationCessAmount: numeric("compensation_cess_amount", {
      precision: 18,
      scale: 2,
    })
      .notNull()
      .default("0.00"),
    // Reverse charge
    isReverseCharge: boolean("is_reverse_charge").notNull().default(false),
    // ITC eligibility
    itcEligibility: text("itc_eligibility").notNull().default("eligible"),
    // Explanation tree (JSON)
    explanation: text("explanation"),
    // Place of supply determination
    placeOfSupply: text("place_of_supply").notNull().default("intra_state"),
    supplierStateCode: text("supplier_state_code"),
    recipientStateCode: text("recipient_state_code"),
    // Source rate reference
    rateSourceId: uuid("rate_source_id"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("tax_calculation_line_voucher_idx").on(table.voucherId),
    index("tax_calculation_line_company_idx").on(table.companyId),
  ],
);

/** Tax calculation result for a document (voucher). */
export const taxCalculationDocument = pgTable(
  "tax_calculation_document",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    voucherId: uuid("voucher_id").notNull(),
    voucherType: text("voucher_type").notNull(),
    voucherDate: date("voucher_date").notNull(),
    // Totals
    totalTaxableValue: numeric("total_taxable_value", {
      precision: 18,
      scale: 2,
    })
      .notNull()
      .default("0.00"),
    totalCgst: numeric("total_cgst", { precision: 18, scale: 2 })
      .notNull()
      .default("0.00"),
    totalSgst: numeric("total_sgst", { precision: 18, scale: 2 })
      .notNull()
      .default("0.00"),
    totalIgst: numeric("total_igst", { precision: 18, scale: 2 })
      .notNull()
      .default("0.00"),
    totalCess: numeric("total_cess", { precision: 18, scale: 2 })
      .notNull()
      .default("0.00"),
    totalCompensationCess: numeric("total_compensation_cess", {
      precision: 18,
      scale: 2,
    })
      .notNull()
      .default("0.00"),
    totalTax: numeric("total_tax", { precision: 18, scale: 2 })
      .notNull()
      .default("0.00"),
    roundOff: numeric("round_off", { precision: 18, scale: 2 })
      .notNull()
      .default("0.00"),
    grandTotal: numeric("grand_total", { precision: 18, scale: 2 })
      .notNull()
      .default("0.00"),
    // Document-level flags
    hasReverseCharge: boolean("has_reverse_charge").notNull().default(false),
    hasExport: boolean("has_export").notNull().default(false),
    hasSez: boolean("has_sez").notNull().default(false),
    // Explanation tree (JSON)
    explanation: text("explanation"),
    // Rounding policy used
    roundingPolicy: text("rounding_policy")
      .notNull()
      .default("round_half_up_document"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("tax_calculation_document_voucher_idx").on(table.voucherId),
    index("tax_calculation_document_company_idx").on(table.companyId),
  ],
);

export const statutoryVerificationCache = pgTable(
  "statutory_verification_cache",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    entityType: text("entity_type").notNull(),
    identifier: text("identifier").notNull(),
    status: text("status").notNull().default("unknown"),
    provider: text("provider").notNull().default("sandbox"),
    isMock: boolean("is_mock").notNull().default(false),
    normalizedPayload: jsonb("normalized_payload").notNull().default({}),
    rawResponse: jsonb("raw_response"),
    verifiedAt: timestamp("verified_at").notNull().defaultNow(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("statutory_verification_cache_company_type_id_uq").on(
      table.companyId,
      table.entityType,
      table.identifier,
    ),
  ],
);

export const gstinLookupCache = pgTable(
  "gstin_lookup_cache",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    gstin: text("gstin").notNull(),
    legalName: text("legal_name"),
    tradeName: text("trade_name"),
    status: text("status").notNull().default("unknown"),
    taxpayerType: text("taxpayer_type"),
    stateCode: text("state_code"),
    stateName: text("state_name"),
    pan: text("pan"),
    entityType: text("entity_type"),
    registrationDate: text("registration_date"),
    addressJson: text("address_json"),
    provider: text("provider").notNull().default("manual"),
    isMock: boolean("is_mock").notNull().default(false),
    fetchedAt: timestamp("fetched_at").notNull().defaultNow(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("gstin_lookup_cache_company_gstin_uq").on(
      table.companyId,
      table.gstin,
    ),
  ],
);

export const gstr2bReconciliationRun = pgTable("gstr2b_reconciliation_run", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id")
    .notNull()
    .references(() => company.id, { onDelete: "cascade" }),
  returnPeriod: text("return_period").notNull(),
  gstin: text("gstin"),
  fileName: text("file_name"),
  totalRecords: integer("total_records").notNull().default(0),
  matchedCount: integer("matched_count").notNull().default(0),
  mismatchCount: integer("mismatch_count").notNull().default(0),
  missingInBooksCount: integer("missing_in_books_count").notNull().default(0),
  missingIn2bCount: integer("missing_in_2b_count").notNull().default(0),
  eligibleItc: numeric("eligible_itc", { precision: 18, scale: 2 })
    .notNull()
    .default("0.00"),
  atRiskItc: numeric("at_risk_itc", { precision: 18, scale: 2 })
    .notNull()
    .default("0.00"),
  createdBy: text("created_by").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const gstr2bReconciliationLine = pgTable("gstr2b_reconciliation_line", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id")
    .notNull()
    .references(() => company.id, { onDelete: "cascade" }),
  runId: uuid("run_id")
    .notNull()
    .references(() => gstr2bReconciliationRun.id, { onDelete: "cascade" }),
  supplierGstin: text("supplier_gstin").notNull(),
  supplierName: text("supplier_name"),
  invoiceNo: text("invoice_no").notNull(),
  invoiceDate: text("invoice_date"),
  taxableValue: numeric("taxable_value", { precision: 18, scale: 2 })
    .notNull()
    .default("0.00"),
  igst: numeric("igst", { precision: 18, scale: 2 }).notNull().default("0.00"),
  cgst: numeric("cgst", { precision: 18, scale: 2 }).notNull().default("0.00"),
  sgst: numeric("sgst", { precision: 18, scale: 2 }).notNull().default("0.00"),
  cess: numeric("cess", { precision: 18, scale: 2 }).notNull().default("0.00"),
  booksTaxableValue: numeric("books_taxable_value", {
    precision: 18,
    scale: 2,
  }),
  booksTaxTotal: numeric("books_tax_total", { precision: 18, scale: 2 }),
  differenceAmount: numeric("difference_amount", { precision: 18, scale: 2 })
    .notNull()
    .default("0.00"),
  matchStatus: text("match_status").notNull(),
  docType: text("doc_type").notNull().default("B2B"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

/** Per-company GST statutory settings & IRP/E-Way configuration. */
export const gstSettings = pgTable("gst_settings", {
  companyId: uuid("company_id")
    .primaryKey()
    .references(() => company.id, { onDelete: "cascade" }),
  einvoiceApplicable: boolean("einvoice_applicable").notNull().default(false),
  einvoiceThreshold: numeric("einvoice_threshold", { precision: 18, scale: 2 }),
  ewayApplicable: boolean("eway_applicable").notNull().default(false),
  ewayThreshold: numeric("eway_threshold", { precision: 18, scale: 2 }),
  thresholdSource: text("threshold_source"),
  irpUsername: text("irp_username"),
  irpPasswordEnc: text("irp_password_enc"),
  irpGstin: text("irp_gstin"),
  ewayUsername: text("eway_username"),
  ewayPasswordEnc: text("eway_password_enc"),
  sandboxMode: text("sandbox_mode").notNull().default("auto"),
  tdsDeductorTan: text("tds_deductor_tan"),
  tcsCollectorPan: text("tcs_collector_pan"),
  gstr9FilingDate: date("gstr9_filing_date"),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

/** Posted GST summary document per voucher (used for GSTR-1 / GSTR-3B / Sec. 34). */
export const gstDocument = pgTable(
  "gst_document",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    voucherId: uuid("voucher_id").notNull(),
    documentType: text("document_type").notNull(),
    documentDate: date("document_date").notNull(),
    partyName: text("party_name"),
    partyGstin: text("party_gstin"),
    partyStateCode: text("party_state_code"),
    placeOfSupply: text("place_of_supply").notNull().default("intra_state"),
    isB2b: boolean("is_b2b").notNull().default(false),
    isReverseCharge: boolean("is_reverse_charge").notNull().default(false),
    taxableValue: numeric("taxable_value", { precision: 18, scale: 2 })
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
    cess: numeric("cess", { precision: 18, scale: 2 })
      .notNull()
      .default("0.00"),
    grandTotal: numeric("grand_total", { precision: 18, scale: 2 })
      .notNull()
      .default("0.00"),
    hasUnverifiedRates: boolean("has_unverified_rates")
      .notNull()
      .default(false),
    supplyType: text("supply_type").notNull().default("regular"),
    placeOfSupplyStateCode: text("place_of_supply_state_code"),
    blockedItcCgst: numeric("blocked_itc_cgst", { precision: 18, scale: 2 })
      .notNull()
      .default("0.00"),
    blockedItcSgst: numeric("blocked_itc_sgst", { precision: 18, scale: 2 })
      .notNull()
      .default("0.00"),
    blockedItcIgst: numeric("blocked_itc_igst", { precision: 18, scale: 2 })
      .notNull()
      .default("0.00"),
    blockedItcCess: numeric("blocked_itc_cess", { precision: 18, scale: 2 })
      .notNull()
      .default("0.00"),
    gstTreatment: text("gst_treatment").notNull().default("gst_adjusted"),
    noteReasonCode: text("note_reason_code"),
    originalInvoiceLinks: jsonb("original_invoice_links")
      .notNull()
      .default([]),
    recipientMustReverseItc: boolean("recipient_must_reverse_itc")
      .notNull()
      .default(false),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    unique("gst_document_voucher").on(table.companyId, table.voucherId),
    index("gst_document_period").on(
      table.companyId,
      table.documentDate,
      table.documentType,
    ),
  ],
);
