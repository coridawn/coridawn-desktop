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
  primaryKey,
  unique,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";
import { company } from "./company";
import { voucher } from "./kernel";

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

/** Date-versioned global statutory TDS/TCS rules (DEC-01: ITA 1961 vs ITA 2025). */
export const statutoryRule = pgTable(
  "statutory_rule",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    regime: text("regime").notNull(), // 'ita1961' | 'ita2025'
    kind: text("kind").notNull(), // 'tds' | 'tcs'
    sectionCode: text("section_code").notNull(),
    legacySection: text("legacy_section").notNull(),
    newRef: text("new_ref").notNull(),
    paymentCode: text("payment_code"),
    nature: text("nature").notNull(),
    thresholdKind: text("threshold_kind").notNull(), // 'per_payment' | 'per_month' | 'annual_aggregate' | 'single_and_aggregate'
    singleThreshold: numeric("single_threshold", { precision: 18, scale: 2 })
      .notNull()
      .default("0.00"),
    threshold: numeric("threshold", { precision: 18, scale: 2 })
      .notNull()
      .default("0.00"),
    ratesByPayee: jsonb("rates_by_payee")
      .$type<{
        individual_huf: string;
        others: string;
        no_pan: string;
      }>()
      .notNull()
      .default({ individual_huf: "0.00", others: "0.00", no_pan: "20.00" }),
    smallPayerExemptible: boolean("small_payer_exemptible")
      .notNull()
      .default(false),
    turnoverGate: numeric("turnover_gate", { precision: 18, scale: 2 }),
    isRepealed: boolean("is_repealed").notNull().default(false),
    effectiveFrom: date("effective_from").notNull(),
    effectiveTo: date("effective_to"),
    verificationStatus: text("verification_status")
      .notNull()
      .default("pending-source"), // 'official-source-verified' | 'pending-source'
    sourceUrl: text("source_url").notNull(),
    verifiedOn: date("verified_on"),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("statutory_rule_regime_code_from_uq").on(
      table.regime,
      table.sectionCode,
      table.effectiveFrom,
    ),
    index("statutory_rule_lookup_idx").on(
      table.sectionCode,
      table.regime,
      table.effectiveFrom,
      table.effectiveTo,
    ),
  ],
);

/** Tenant Sec. 197 Lower / Nil Deduction Certificate registry (DEC-01). */
export const sec197Certificate = pgTable(
  "sec197_certificate",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    partyAccountId: uuid("party_account_id").notNull(),
    partyPan: text("party_pan").notNull(),
    certificateNumber: text("certificate_number").notNull(),
    sectionCode: text("section_code").notNull(),
    lowerRatePercent: numeric("lower_rate_percent", { precision: 6, scale: 4 })
      .notNull()
      .default("0.0000"),
    maxAmount: numeric("max_amount", { precision: 18, scale: 2 }),
    utilizedAmount: numeric("utilized_amount", { precision: 18, scale: 2 })
      .notNull()
      .default("0.00"),
    validFrom: date("valid_from").notNull(),
    validTo: date("valid_to").notNull(),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("sec197_cert_company_no_uq").on(
      table.companyId,
      table.certificateNumber,
    ),
    index("sec197_cert_lookup_idx").on(
      table.companyId,
      table.partyPan,
      table.sectionCode,
      table.isActive,
      table.validFrom,
      table.validTo,
    ),
  ],
);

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
    voucherId: uuid("voucher_id")
      .notNull()
      .references(() => voucher.id, { onDelete: "cascade" }),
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

export const gstDocumentLine = pgTable(
  "gst_document_line",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    documentId: uuid("document_id")
      .notNull()
      .references(() => gstDocument.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    hsnSac: text("hsn_sac"),
    rate: numeric("rate", { precision: 5, scale: 2 }).notNull().default("0"),
    quantity: numeric("quantity", { precision: 18, scale: 4 }),
    taxableValue: numeric("taxable_value", { precision: 18, scale: 2 })
      .notNull()
      .default("0"),
    cgst: numeric("cgst", { precision: 18, scale: 2 }).notNull().default("0"),
    sgst: numeric("sgst", { precision: 18, scale: 2 }).notNull().default("0"),
    igst: numeric("igst", { precision: 18, scale: 2 }).notNull().default("0"),
    cess: numeric("cess", { precision: 18, scale: 2 }).notNull().default("0"),
    itcEligibility: text("itc_eligibility").notNull().default("eligible"),
    unitSymbol: text("unit_symbol"),
  },
  (table) => [
    index("gst_document_line_document").on(table.companyId, table.documentId),
  ],
);

export const eInvoice = pgTable(
  "e_invoice",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    voucherId: uuid("voucher_id")
      .notNull()
      .references(() => voucher.id, { onDelete: "cascade" }),
    status: text("status").notNull().default("ready"),
    provider: text("provider").notNull().default("mock"),
    irn: text("irn"),
    ackNo: text("ack_no"),
    ackDate: date("ack_date"),
    qrPayload: text("qr_payload"),
    payload: jsonb("payload"),
    cancelReason: text("cancel_reason"),
    error: text("error"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    unique("e_invoice_voucher").on(table.companyId, table.voucherId),
    index("e_invoice_status").on(table.companyId, table.status),
  ],
);

export const eWayBill = pgTable(
  "e_way_bill",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    voucherId: uuid("voucher_id")
      .notNull()
      .references(() => voucher.id, { onDelete: "cascade" }),
    status: text("status").notNull().default("ready"),
    provider: text("provider").notNull().default("mock"),
    ewbNo: text("ewb_no"),
    validUntil: date("valid_until"),
    transporterName: text("transporter_name"),
    vehicleNumber: text("vehicle_number"),
    payload: jsonb("payload"),
    error: text("error"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    unique("e_way_bill_voucher").on(table.companyId, table.voucherId),
  ],
);

export const publicLookupCache = pgTable(
  "public_lookup_cache",
  {
    entityType: text("entity_type").notNull(),
    identifier: text("identifier").notNull(),
    status: text("status").notNull().default("unknown"),
    provider: text("provider").notNull().default("manual"),
    isMock: boolean("is_mock").notNull().default(false),
    normalizedPayload: jsonb("normalized_payload").notNull().default({}),
    rawResponse: jsonb("raw_response"),
    fetchedAt: timestamp("fetched_at").notNull().defaultNow(),
    expiresAt: timestamp("expires_at").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.entityType, table.identifier] }),
    index("public_lookup_cache_expires_idx").on(
      table.entityType,
      table.expiresAt,
    ),
  ],
);
