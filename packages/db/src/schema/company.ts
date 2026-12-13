import {
  boolean,
  date,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

export const company = pgTable("company", {
  id: uuid("id").primaryKey().defaultRandom(),
  legalName: text("legal_name").notNull(),
  tradeName: text("trade_name"),
  handle: text("handle")
    .notNull()
    .unique()
    .$defaultFn(() => `co-${globalThis.crypto.randomUUID().slice(0, 8)}`),
  previousHandles: jsonb("previous_handles")
    .$type<string[]>()
    .notNull()
    .default([]),
  onboardingCompletedAt: timestamp("onboarding_completed_at"),
  ownerUserId: text("owner_user_id").notNull(),
  // Extended onboarding fields
  businessType: text("business_type"), // 'proprietorship' | 'partnership' | 'llp' | 'pvt_ltd' | 'public_ltd' | 'opc' | 'huf' | 'others'
  constitutionOther: text("constitution_other"),
  multiGodownEnabled: boolean("multi_godown_enabled").notNull().default(false),
  priorFyTurnover: numeric("prior_fy_turnover", { precision: 18, scale: 2 }),
  smallPayerTdsExempt: boolean("small_payer_tds_exempt")
    .notNull()
    .default(false),
  gstin: text("gstin"), // validated 15-char GSTIN
  pan: text("pan"), // derived from GSTIN or separately entered
  stateCode: text("state_code"), // 2-digit GST state code
  address: text("address"),
  city: text("city"),
  pincode: text("pincode"),
  website: text("website"),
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
  // Banking, UPI and business profile
  gstRegistrationType: text("gst_registration_type"),
  bankName: text("bank_name"),
  bankAccountHolder: text("bank_account_holder"),
  bankAccountNumber: text("bank_account_number"),
  bankIfsc: text("bank_ifsc"),
  bankBranch: text("bank_branch"),
  upiId: text("upi_id"),
  signatoryName: text("signatory_name"),
  signatoryImageUrl: text("signatory_image_url"),
  defaultTerms: text("default_terms"),
  defaultNotes: text("default_notes"),
  invoicePrefix: text("invoice_prefix"),
  ewayThreshold: numeric("eway_threshold"),
  defaultDocumentStyle: jsonb("default_document_style"),
  invoiceBeginnerMode: text("invoice_beginner_mode"),
  invoiceCoachDismissed: boolean("invoice_coach_dismissed"),
  poApprovalEnabled: boolean("po_approval_enabled").notNull().default(false),
  poApprovalThreshold: numeric("po_approval_threshold", {
    precision: 18,
    scale: 2,
  })
    .notNull()
    .default("50000.00"),
  grnAccrualEnabled: boolean("grn_accrual_enabled").notNull().default(false),
  threeWayMatchQtyTolerancePct: numeric("three_way_match_qty_tolerance_pct", {
    precision: 5,
    scale: 2,
  })
    .notNull()
    .default("0.00"),
  threeWayMatchRateTolerancePct: numeric("three_way_match_rate_tolerance_pct", {
    precision: 5,
    scale: 2,
  })
    .notNull()
    .default("0.00"),
  uiLocale: text("ui_locale").notNull().default("en"),
  aiLanguage: text("ai_language").notNull().default("en"),
  deletedAt: timestamp("deleted_at"),
  purgeAfter: timestamp("purge_after"),
  deleteRequestedBy: text("delete_requested_by"),
  customDomain: text("custom_domain"),
  domainVerifyToken: text("domain_verify_token"),
  domainVerifiedAt: timestamp("domain_verified_at"),
  costProfitCentresEnabled: boolean("cost_profit_centres_enabled")
    .notNull()
    .default(false),
  trackCostCentres: boolean("track_cost_centres").notNull().default(false),
  trackProfitCentres: boolean("track_profit_centres").notNull().default(false),
  trackCostCategories: boolean("track_cost_categories")
    .notNull()
    .default(false),
  cpcApplyFromDate: date("cpc_apply_from_date"),
  defaultProfitCentreId: uuid("default_profit_centre_id"),
  allowMultiCentreSplits: boolean("allow_multi_centre_splits")
    .notNull()
    .default(true),
  budgetControlMode: text("budget_control_mode").notNull().default("off"),
  cpcDerivationOrder: jsonb("cpc_derivation_order").$type<string[]>(),
  cpcSplitRoundingRule: text("cpc_split_rounding_rule")
    .notNull()
    .default("largest_remainder"),
  enforceNoteLink: text("enforce_note_link").notNull().default("warn"),
  cpcTier: text("cpc_tier").notNull().default("essentials"),
  cpcBudgetWarnPct: numeric("cpc_budget_warn_pct", { precision: 5, scale: 2 })
    .notNull()
    .default("80.00"),
  cpcDocSplitEnabled: boolean("cpc_doc_split_enabled")
    .notNull()
    .default(false),
  cpcEnabledModulesJson: jsonb("cpc_enabled_modules_json")
    .$type<Record<string, boolean>>()
    .notNull()
    .default({}),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});
