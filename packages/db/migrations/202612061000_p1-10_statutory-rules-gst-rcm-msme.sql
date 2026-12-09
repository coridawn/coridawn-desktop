-- Phase 1.10: Statutory TDS/TCS Rules (DEC-01), Sec 197 Certificates, RCM ITC Deferral (DEC-04),
-- e-Invoice AATO & 24h cancel timestamp (DEC-10), Sec 34(2) GSTR-9 date & commercial_only (DEC-06),
-- and MSME 43B(h) written-agreement flag (DEC-11).
-- Additive & idempotent.
BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

-- 1. Company prior-FY turnover & individual/HUF small-payer TDS exemption flag (DEC-01)
ALTER TABLE "company"
  ADD COLUMN IF NOT EXISTS "prior_fy_turnover" numeric(18, 2),
  ADD COLUMN IF NOT EXISTS "small_payer_tds_exempt" boolean NOT NULL DEFAULT false;

-- 2. Tenant GST Settings: RCM ITC timing (DEC-04), AATO band (DEC-10), GSTR-9 date (DEC-06)
ALTER TABLE "gst_settings"
  ADD COLUMN IF NOT EXISTS "rcm_itc_recognition" text NOT NULL DEFAULT 'on_payment',
  ADD COLUMN IF NOT EXISTS "aato_band" text NOT NULL DEFAULT 'below_5cr',
  ADD COLUMN IF NOT EXISTS "gstr9_filing_date" date;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'gst_settings_rcm_itc_recognition_chk'
  ) THEN
    ALTER TABLE "gst_settings"
      ADD CONSTRAINT "gst_settings_rcm_itc_recognition_chk"
      CHECK ("rcm_itc_recognition" IN ('on_payment', 'on_posting')) NOT VALID;
    ALTER TABLE "gst_settings"
      VALIDATE CONSTRAINT "gst_settings_rcm_itc_recognition_chk";
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'gst_settings_aato_band_chk'
  ) THEN
    ALTER TABLE "gst_settings"
      ADD CONSTRAINT "gst_settings_aato_band_chk"
      CHECK ("aato_band" IN ('below_5cr', '5cr_to_10cr', '10cr_and_above')) NOT VALID;
    ALTER TABLE "gst_settings"
      VALIDATE CONSTRAINT "gst_settings_aato_band_chk";
  END IF;
END $$;

-- 3. GST Document treatment (DEC-06) & e-Invoice acknowledgment timestamp (DEC-10)
ALTER TABLE "gst_document"
  ADD COLUMN IF NOT EXISTS "gst_treatment" text NOT NULL DEFAULT 'gst_adjusted',
  ADD COLUMN IF NOT EXISTS "note_reason_code" text,
  ADD COLUMN IF NOT EXISTS "original_invoice_links" jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS "recipient_must_reverse_itc" boolean NOT NULL DEFAULT false;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'gst_document_gst_treatment_chk'
  ) THEN
    ALTER TABLE "gst_document"
      ADD CONSTRAINT "gst_document_gst_treatment_chk"
      CHECK ("gst_treatment" IN ('gst_adjusted', 'commercial_only')) NOT VALID;
    ALTER TABLE "gst_document"
      VALIDATE CONSTRAINT "gst_document_gst_treatment_chk";
  END IF;
END $$;

ALTER TABLE "e_invoice"
  ADD COLUMN IF NOT EXISTS "acknowledged_at" timestamptz;

-- 4. Voucher GST payment challan fields (DEC-04) & Account MSME written-agreement flag (DEC-11)
ALTER TABLE "voucher"
  ADD COLUMN IF NOT EXISTS "challan_no" text,
  ADD COLUMN IF NOT EXISTS "challan_date" date,
  ADD COLUMN IF NOT EXISTS "rcm_source_voucher_ids" jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE "account"
  ADD COLUMN IF NOT EXISTS "has_written_msme_agreement" boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS "voucher_subtype_date_idx"
  ON "voucher" ("company_id", "voucher_subtype", "date")
  WHERE "voucher_subtype" IS NOT NULL;

CREATE INDEX IF NOT EXISTS "account_msme_creditor_idx"
  ON "account" ("company_id", "party_type", "msme_category")
  WHERE "is_party" = true AND "party_type" = 'creditor';

-- 5. Sec. 197 Lower / Nil Deduction Certificates (tenant-scoped, DEC-01)
CREATE TABLE IF NOT EXISTS "sec197_certificate" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "party_account_id" uuid NOT NULL REFERENCES "account"("id") ON DELETE CASCADE,
  "party_pan" text NOT NULL,
  "certificate_number" text NOT NULL,
  "section_code" text NOT NULL,
  "lower_rate_percent" numeric(6, 4) NOT NULL DEFAULT 0.0000,
  "max_amount" numeric(18, 2),
  "utilized_amount" numeric(18, 2) NOT NULL DEFAULT 0.00,
  "valid_from" date NOT NULL,
  "valid_to" date NOT NULL,
  "is_active" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT NOW(),
  "updated_at" timestamptz NOT NULL DEFAULT NOW(),
  CONSTRAINT "sec197_cert_company_no_uq" UNIQUE ("company_id", "certificate_number")
);

CREATE INDEX IF NOT EXISTS "sec197_cert_lookup_idx"
  ON "sec197_certificate" ("company_id", "party_pan", "section_code", "is_active", "valid_from", "valid_to");

ALTER TABLE "sec197_certificate" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "sec197_certificate" FORCE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'sec197_certificate' AND policyname = 'tenant_isolation'
  ) THEN
    CREATE POLICY "tenant_isolation" ON "sec197_certificate"
      USING ("company_id"::text = current_setting('app.company_id', true))
      WITH CHECK ("company_id"::text = current_setting('app.company_id', true));
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "sec197_certificate" TO "app";
  END IF;
END $$;

-- 6. Date-versioned Global Statutory Rule Table (DEC-01)
CREATE TABLE IF NOT EXISTS "statutory_rule" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "regime" text NOT NULL CHECK ("regime" IN ('ita1961', 'ita2025')),
  "kind" text NOT NULL CHECK ("kind" IN ('tds', 'tcs')),
  "section_code" text NOT NULL,
  "legacy_section" text NOT NULL,
  "new_ref" text NOT NULL,
  "payment_code" text,
  "nature" text NOT NULL,
  "threshold_kind" text NOT NULL
    CHECK ("threshold_kind" IN ('per_payment', 'per_month', 'annual_aggregate', 'single_and_aggregate')),
  "single_threshold" numeric(18, 2) NOT NULL DEFAULT 0.00,
  "threshold" numeric(18, 2) NOT NULL DEFAULT 0.00,
  "rates_by_payee" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "small_payer_exemptible" boolean NOT NULL DEFAULT false,
  "turnover_gate" numeric(18, 2),
  "is_repealed" boolean NOT NULL DEFAULT false,
  "effective_from" date NOT NULL,
  "effective_to" date,
  "verification_status" text NOT NULL DEFAULT 'pending-source'
    CHECK ("verification_status" IN ('official-source-verified', 'pending-source')),
  "source_url" text NOT NULL,
  "verified_on" date,
  "notes" text,
  "created_at" timestamptz NOT NULL DEFAULT NOW(),
  "updated_at" timestamptz NOT NULL DEFAULT NOW(),
  CONSTRAINT "statutory_rule_regime_code_from_uq" UNIQUE ("regime", "section_code", "effective_from")
);

CREATE INDEX IF NOT EXISTS "statutory_rule_lookup_idx"
  ON "statutory_rule" ("section_code", "regime", "effective_from", "effective_to");

ALTER TABLE "statutory_rule" ENABLE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'statutory_rule' AND policyname = 'statutory_rule_read'
  ) THEN
    CREATE POLICY "statutory_rule_read" ON "statutory_rule"
      FOR SELECT USING (true);
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app') THEN
    GRANT SELECT ON "statutory_rule" TO "app";
  END IF;
END $$;

-- Seed date-versioned DEC-01 rules (ITA 1961 up to 2026-03-31; ITA 2025 from 2026-04-01).
-- Payment codes kept NULL + status 'pending-source' until verified against official CBDT/incometax.gov.in PDFs (DEC-01).
INSERT INTO "statutory_rule" (
  "regime", "kind", "section_code", "legacy_section", "new_ref", "payment_code",
  "nature", "threshold_kind", "single_threshold", "threshold", "rates_by_payee",
  "small_payer_exemptible", "turnover_gate", "is_repealed",
  "effective_from", "effective_to", "verification_status", "source_url", "verified_on", "notes"
)
VALUES
  -- 194A Interest other than securities (Bank / Co-op non-senior Rs 50k; Senior Rs 1L; Others Rs 10k)
  ('ita1961', 'tds', '194A_BANK', '194A(1)(i)', 'Sec. 194A(1)(i) ITA 1961', NULL,
   'Interest from Banking Co. / Co-op Society / Post Office (Non-Senior)', 'annual_aggregate', 0.00, 50000.00,
   '{"individual_huf":"10.00","others":"10.00","no_pan":"20.00"}'::jsonb, false, NULL, false,
   '2025-04-01', '2026-03-31', 'pending-source', 'https://www.incometax.gov.in/', NULL, 'Finance Act 2025 threshold Rs 50,000; payment_code pending CBDT official table'),
  ('ita2025', 'tds', '194A_BANK', '194A(1)(i)', 'Sec. 393(1) Table Sl. No. 5 ITA 2025', NULL,
   'Interest from Banking Co. / Co-op Society / Post Office (Non-Senior)', 'annual_aggregate', 0.00, 50000.00,
   '{"individual_huf":"10.00","others":"10.00","no_pan":"20.00"}'::jsonb, false, NULL, false,
   '2026-04-01', NULL, 'pending-source', 'https://www.incometax.gov.in/', NULL, 'ITA 2025 equivalent; payment_code pending official CBDT chart'),
  ('ita1961', 'tds', '194A_SENIOR', '194A(1)(i)', 'Sec. 194A (Senior Citizen) ITA 1961', NULL,
   'Interest from Banking Co. / Co-op / Post Office (Senior Citizen)', 'annual_aggregate', 0.00, 100000.00,
   '{"individual_huf":"10.00","others":"10.00","no_pan":"20.00"}'::jsonb, false, NULL, false,
   '2025-04-01', '2026-03-31', 'pending-source', 'https://www.incometax.gov.in/', NULL, 'Senior citizen Rs 1,00,000 limit from FY 2025-26'),
  ('ita2025', 'tds', '194A_SENIOR', '194A(1)(i)', 'Sec. 393(1) Table Sl. No. 5 (Senior) ITA 2025', NULL,
   'Interest from Banking Co. / Co-op / Post Office (Senior Citizen)', 'annual_aggregate', 0.00, 100000.00,
   '{"individual_huf":"10.00","others":"10.00","no_pan":"20.00"}'::jsonb, false, NULL, false,
   '2026-04-01', NULL, 'pending-source', 'https://www.incometax.gov.in/', NULL, 'Senior citizen Rs 1,00,000 limit; payment_code pending CBDT official table'),
  ('ita1961', 'tds', '194A', '194A', 'Sec. 194A (Others) ITA 1961', NULL,
   'Interest other than securities (Non-Bank)', 'annual_aggregate', 0.00, 10000.00,
   '{"individual_huf":"10.00","others":"10.00","no_pan":"20.00"}'::jsonb, true, NULL, false,
   '2025-04-01', '2026-03-31', 'pending-source', 'https://www.incometax.gov.in/', NULL, 'Threshold raised to Rs 10,000 w.e.f. FY 2025-26'),
  ('ita2025', 'tds', '194A', '194A', 'Sec. 393(1) Table Sl. No. 5 ITA 2025', NULL,
   'Interest other than securities (Non-Bank)', 'annual_aggregate', 0.00, 10000.00,
   '{"individual_huf":"10.00","others":"10.00","no_pan":"20.00"}'::jsonb, true, NULL, false,
   '2026-04-01', NULL, 'pending-source', 'https://www.incometax.gov.in/', NULL, 'Threshold Rs 10,000; payment_code pending CBDT official table'),

  -- 194C Contractors (Rs 30,000 single / Rs 1,00,000 aggregate)
  ('ita1961', 'tds', '194C_IND', '194C', 'Sec. 194C (Individual / HUF) ITA 1961', NULL,
   'Payments to Contractors (Individual / HUF)', 'single_and_aggregate', 30000.00, 100000.00,
   '{"individual_huf":"1.00","others":"1.00","no_pan":"20.00"}'::jsonb, true, NULL, false,
   '2025-04-01', '2026-03-31', 'pending-source', 'https://www.incometax.gov.in/', NULL, 'payment_code pending CBDT official table'),
  ('ita2025', 'tds', '194C_IND', '194C', 'Sec. 393(1) Table Sl. No. 6(i) ITA 2025', NULL,
   'Payments to Contractors (Individual / HUF)', 'single_and_aggregate', 30000.00, 100000.00,
   '{"individual_huf":"1.00","others":"1.00","no_pan":"20.00"}'::jsonb, true, NULL, false,
   '2026-04-01', NULL, 'pending-source', 'https://www.incometax.gov.in/', NULL, 'payment_code pending CBDT official table'),
  ('ita1961', 'tds', '194C_OTH', '194C', 'Sec. 194C (Company / Firm / Others) ITA 1961', NULL,
   'Payments to Contractors (Company / Firm / Others)', 'single_and_aggregate', 30000.00, 100000.00,
   '{"individual_huf":"2.00","others":"2.00","no_pan":"20.00"}'::jsonb, true, NULL, false,
   '2025-04-01', '2026-03-31', 'pending-source', 'https://www.incometax.gov.in/', NULL, 'payment_code pending CBDT official table'),
  ('ita2025', 'tds', '194C_OTH', '194C', 'Sec. 393(1) Table Sl. No. 6(i) ITA 2025', NULL,
   'Payments to Contractors (Company / Firm / Others)', 'single_and_aggregate', 30000.00, 100000.00,
   '{"individual_huf":"2.00","others":"2.00","no_pan":"20.00"}'::jsonb, true, NULL, false,
   '2026-04-01', NULL, 'pending-source', 'https://www.incometax.gov.in/', NULL, 'payment_code pending CBDT official table'),

  -- 194H Commission/Brokerage (Rs 20,000)
  ('ita1961', 'tds', '194H', '194H', 'Sec. 194H ITA 1961', NULL,
   'Commission or Brokerage', 'annual_aggregate', 0.00, 20000.00,
   '{"individual_huf":"2.00","others":"2.00","no_pan":"20.00"}'::jsonb, true, NULL, false,
   '2025-04-01', '2026-03-31', 'pending-source', 'https://www.incometax.gov.in/', NULL, 'payment_code pending CBDT official table'),
  ('ita2025', 'tds', '194H', '194H', 'Sec. 393(1) Table Sl. No. 1 ITA 2025', NULL,
   'Commission or Brokerage', 'annual_aggregate', 0.00, 20000.00,
   '{"individual_huf":"2.00","others":"2.00","no_pan":"20.00"}'::jsonb, true, NULL, false,
   '2026-04-01', NULL, 'pending-source', 'https://www.incometax.gov.in/', NULL, 'payment_code pending CBDT official table'),

  -- 194I Rent (Rs 50,000 PER MONTH)
  ('ita1961', 'tds', '194I_PM', '194I(a)', 'Sec. 194I(a) ITA 1961', NULL,
   'Rent of Plant, Machinery or Equipment', 'per_month', 0.00, 50000.00,
   '{"individual_huf":"2.00","others":"2.00","no_pan":"20.00"}'::jsonb, true, NULL, false,
   '2025-04-01', '2026-03-31', 'pending-source', 'https://www.tdscpc.gov.in/', NULL, 'Monthly threshold Rs 50,000 from FY 2025-26'),
  ('ita2025', 'tds', '194I_PM', '194I(a)', 'Sec. 393(1) Table Sl. No. 2 ITA 2025', NULL,
   'Rent of Plant, Machinery or Equipment', 'per_month', 0.00, 50000.00,
   '{"individual_huf":"2.00","others":"2.00","no_pan":"20.00"}'::jsonb, true, NULL, false,
   '2026-04-01', NULL, 'pending-source', 'https://www.tdscpc.gov.in/', NULL, 'Monthly threshold Rs 50,000'),
  ('ita1961', 'tds', '194I_LB', '194I(b)', 'Sec. 194I(b) ITA 1961', NULL,
   'Rent of Land, Building or Furniture', 'per_month', 0.00, 50000.00,
   '{"individual_huf":"10.00","others":"10.00","no_pan":"20.00"}'::jsonb, true, NULL, false,
   '2025-04-01', '2026-03-31', 'pending-source', 'https://www.tdscpc.gov.in/', NULL, 'Monthly threshold Rs 50,000 from FY 2025-26'),
  ('ita2025', 'tds', '194I_LB', '194I(b)', 'Sec. 393(1) Table Sl. No. 2 ITA 2025', NULL,
   'Rent of Land, Building or Furniture', 'per_month', 0.00, 50000.00,
   '{"individual_huf":"10.00","others":"10.00","no_pan":"20.00"}'::jsonb, true, NULL, false,
   '2026-04-01', NULL, 'pending-source', 'https://www.tdscpc.gov.in/', NULL, 'Monthly threshold Rs 50,000'),

  -- 194J Fees for Technical / Professional Services (Rs 50,000)
  ('ita1961', 'tds', '194J_TECH', '194J(1)(a)/(b)', 'Sec. 194J(1)(a) ITA 1961', NULL,
   'Fees for Technical Services / Call Centre / Royalty', 'annual_aggregate', 0.00, 50000.00,
   '{"individual_huf":"2.00","others":"2.00","no_pan":"20.00"}'::jsonb, true, NULL, false,
   '2025-04-01', '2026-03-31', 'pending-source', 'https://www.tdscpc.gov.in/', NULL, 'Threshold Rs 50,000 from FY 2025-26'),
  ('ita2025', 'tds', '194J_TECH', '194J(1)(a)/(b)', 'Sec. 393(1) Table Sl. No. 6(iii) ITA 2025', NULL,
   'Fees for Technical Services / Call Centre / Royalty', 'annual_aggregate', 0.00, 50000.00,
   '{"individual_huf":"2.00","others":"2.00","no_pan":"20.00"}'::jsonb, true, NULL, false,
   '2026-04-01', NULL, 'pending-source', 'https://www.tdscpc.gov.in/', NULL, 'payment_code pending CBDT official table'),
  ('ita1961', 'tds', '194J_PROF', '194J(1)(a)/(ba)', 'Sec. 194J(1)(b) ITA 1961', NULL,
   'Professional Fees / Director Remuneration', 'annual_aggregate', 0.00, 50000.00,
   '{"individual_huf":"10.00","others":"10.00","no_pan":"20.00"}'::jsonb, true, NULL, false,
   '2025-04-01', '2026-03-31', 'pending-source', 'https://www.tdscpc.gov.in/', NULL, 'Threshold Rs 50,000 from FY 2025-26'),
  ('ita2025', 'tds', '194J_PROF', '194J(1)(a)/(ba)', 'Sec. 393(1) Table Sl. No. 6(iii) ITA 2025', NULL,
   'Professional Fees / Director Remuneration', 'annual_aggregate', 0.00, 50000.00,
   '{"individual_huf":"10.00","others":"10.00","no_pan":"20.00"}'::jsonb, true, NULL, false,
   '2026-04-01', NULL, 'pending-source', 'https://www.tdscpc.gov.in/', NULL, 'payment_code pending CBDT official table'),

  -- 194Q Purchase of Goods (> Rs 50L; turnover > Rs 10 Cr), 194T Partner Payments (Rs 20k)
  ('ita1961', 'tds', '194Q', '194Q', 'Sec. 194Q ITA 1961', NULL,
   'Purchase of Goods above Rs 50 Lakh', 'annual_aggregate', 0.00, 5000000.00,
   '{"individual_huf":"0.10","others":"0.10","no_pan":"5.00"}'::jsonb, false, 100000000.00, false,
   '2025-04-01', '2026-03-31', 'pending-source', 'https://www.incometax.gov.in/', NULL, 'Applies when buyer prior-FY turnover > Rs 10 Cr'),
  ('ita2025', 'tds', '194Q', '194Q', 'Sec. 393(1) Table Purchase of Goods ITA 2025', NULL,
   'Purchase of Goods above Rs 50 Lakh', 'annual_aggregate', 0.00, 5000000.00,
   '{"individual_huf":"0.10","others":"0.10","no_pan":"5.00"}'::jsonb, false, 100000000.00, false,
   '2026-04-01', NULL, 'pending-source', 'https://www.incometax.gov.in/', NULL, 'payment_code & Table Sl. No. pending official CBDT verification'),
  ('ita1961', 'tds', '194T', '194T', 'Sec. 194T ITA 1961', NULL,
   'Payments to Partners (Salary / Bonus / Commission / Interest)', 'annual_aggregate', 0.00, 20000.00,
   '{"individual_huf":"10.00","others":"10.00","no_pan":"20.00"}'::jsonb, false, NULL, false,
   '2025-04-01', '2026-03-31', 'pending-source', 'https://www.incometax.gov.in/', NULL, 'Effective 1 Apr 2025 per Finance Act 2024'),
  ('ita2025', 'tds', '194T', '194T', 'Sec. 393(3) Partner Payments ITA 2025', NULL,
   'Payments to Partners (Salary / Bonus / Commission / Interest)', 'annual_aggregate', 0.00, 20000.00,
   '{"individual_huf":"10.00","others":"10.00","no_pan":"20.00"}'::jsonb, false, NULL, false,
   '2026-04-01', NULL, 'pending-source', 'https://www.incometax.gov.in/', NULL, 'payment_code pending CBDT official table'),

  -- 194D, 194G, 193, 194 Dividend, 194B, 194IB, 194M, 206C
  ('ita1961', 'tds', '194D_IND', '194D', 'Sec. 194D (Ind/HUF) ITA 1961', NULL,
   'Insurance Commission (Individual/HUF)', 'annual_aggregate', 0.00, 20000.00,
   '{"individual_huf":"2.00","others":"2.00","no_pan":"20.00"}'::jsonb, false, NULL, false,
   '2025-04-01', '2026-03-31', 'pending-source', 'https://www.tdscpc.gov.in/', NULL, NULL),
  ('ita2025', 'tds', '194D_IND', '194D', 'Sec. 393(1) ITA 2025', NULL,
   'Insurance Commission (Individual/HUF)', 'annual_aggregate', 0.00, 20000.00,
   '{"individual_huf":"2.00","others":"2.00","no_pan":"20.00"}'::jsonb, false, NULL, false,
   '2026-04-01', NULL, 'pending-source', 'https://www.tdscpc.gov.in/', NULL, NULL),
  ('ita1961', 'tds', '194D_OTH', '194D', 'Sec. 194D (Company/Others) ITA 1961', NULL,
   'Insurance Commission (Company/Others)', 'annual_aggregate', 0.00, 20000.00,
   '{"individual_huf":"10.00","others":"10.00","no_pan":"20.00"}'::jsonb, false, NULL, false,
   '2025-04-01', '2026-03-31', 'pending-source', 'https://www.tdscpc.gov.in/', NULL, NULL),
  ('ita2025', 'tds', '194D_OTH', '194D', 'Sec. 393(1) ITA 2025', NULL,
   'Insurance Commission (Company/Others)', 'annual_aggregate', 0.00, 20000.00,
   '{"individual_huf":"10.00","others":"10.00","no_pan":"20.00"}'::jsonb, false, NULL, false,
   '2026-04-01', NULL, 'pending-source', 'https://www.tdscpc.gov.in/', NULL, NULL),
  ('ita1961', 'tds', '194G', '194G', 'Sec. 194G ITA 1961', NULL,
   'Commission on Sale of Lottery Tickets', 'annual_aggregate', 0.00, 20000.00,
   '{"individual_huf":"2.00","others":"2.00","no_pan":"20.00"}'::jsonb, false, NULL, false,
   '2025-04-01', '2026-03-31', 'pending-source', 'https://www.incometax.gov.in/', NULL, NULL),
  ('ita2025', 'tds', '194G', '194G', 'Sec. 393(1) ITA 2025', NULL,
   'Commission on Sale of Lottery Tickets', 'annual_aggregate', 0.00, 20000.00,
   '{"individual_huf":"2.00","others":"2.00","no_pan":"20.00"}'::jsonb, false, NULL, false,
   '2026-04-01', NULL, 'pending-source', 'https://www.incometax.gov.in/', NULL, NULL),
  ('ita1961', 'tds', '193', '193', 'Sec. 193 ITA 1961', NULL,
   'Interest on Securities', 'annual_aggregate', 0.00, 10000.00,
   '{"individual_huf":"10.00","others":"10.00","no_pan":"20.00"}'::jsonb, false, NULL, false,
   '2025-04-01', '2026-03-31', 'pending-source', 'https://www.incometax.gov.in/', NULL, NULL),
  ('ita2025', 'tds', '193', '193', 'Sec. 393(1) ITA 2025', NULL,
   'Interest on Securities', 'annual_aggregate', 0.00, 10000.00,
   '{"individual_huf":"10.00","others":"10.00","no_pan":"20.00"}'::jsonb, false, NULL, false,
   '2026-04-01', NULL, 'pending-source', 'https://www.incometax.gov.in/', NULL, NULL),
  ('ita1961', 'tds', '194', '194', 'Sec. 194 (Dividends) ITA 1961', NULL,
   'Dividends', 'annual_aggregate', 0.00, 10000.00,
   '{"individual_huf":"10.00","others":"10.00","no_pan":"20.00"}'::jsonb, false, NULL, false,
   '2025-04-01', '2026-03-31', 'pending-source', 'https://www.incometax.gov.in/', NULL, NULL),
  ('ita2025', 'tds', '194', '194', 'Sec. 393(1) ITA 2025', NULL,
   'Dividends', 'annual_aggregate', 0.00, 10000.00,
   '{"individual_huf":"10.00","others":"10.00","no_pan":"20.00"}'::jsonb, false, NULL, false,
   '2026-04-01', NULL, 'pending-source', 'https://www.incometax.gov.in/', NULL, NULL),
  ('ita1961', 'tds', '194B', '194B', 'Sec. 194B ITA 1961', NULL,
   'Winnings from Lottery / Crossword / Game', 'per_payment', 0.00, 10000.00,
   '{"individual_huf":"30.00","others":"30.00","no_pan":"30.00"}'::jsonb, false, NULL, false,
   '2025-04-01', '2026-03-31', 'pending-source', 'https://www.incometax.gov.in/', NULL, 'Per-transaction threshold Rs 10,000'),
  ('ita2025', 'tds', '194B', '194B', 'Sec. 393(1) ITA 2025', NULL,
   'Winnings from Lottery / Crossword / Game', 'per_payment', 0.00, 10000.00,
   '{"individual_huf":"30.00","others":"30.00","no_pan":"30.00"}'::jsonb, false, NULL, false,
   '2026-04-01', NULL, 'pending-source', 'https://www.incometax.gov.in/', NULL, 'Per-transaction threshold Rs 10,000'),
  ('ita1961', 'tds', '194IB', '194-IB', 'Sec. 194-IB ITA 1961', NULL,
   'Rent Paid by Certain Individuals / HUF (> Rs 50,000/month)', 'per_month', 0.00, 50000.00,
   '{"individual_huf":"2.00","others":"2.00","no_pan":"20.00"}'::jsonb, false, NULL, false,
   '2025-04-01', '2026-03-31', 'pending-source', 'https://www.incometax.gov.in/', NULL, 'Not exempt under small-payer turnover exclusion'),
  ('ita2025', 'tds', '194IB', '194-IB', 'Sec. 393(1) ITA 2025', NULL,
   'Rent Paid by Certain Individuals / HUF (> Rs 50,000/month)', 'per_month', 0.00, 50000.00,
   '{"individual_huf":"2.00","others":"2.00","no_pan":"20.00"}'::jsonb, false, NULL, false,
   '2026-04-01', NULL, 'pending-source', 'https://www.incometax.gov.in/', NULL, 'Not exempt under small-payer turnover exclusion'),
  ('ita1961', 'tds', '194M', '194M', 'Sec. 194M ITA 1961', NULL,
   'Payments by Individuals/HUF for Contract/Commission/Professional (> Rs 50L)', 'annual_aggregate', 0.00, 5000000.00,
   '{"individual_huf":"2.00","others":"2.00","no_pan":"20.00"}'::jsonb, false, NULL, false,
   '2025-04-01', '2026-03-31', 'pending-source', 'https://www.incometax.gov.in/', NULL, 'Not exempt under small-payer turnover exclusion'),
  ('ita2025', 'tds', '194M', '194M', 'Sec. 393(1) ITA 2025', NULL,
   'Payments by Individuals/HUF for Contract/Commission/Professional (> Rs 50L)', 'annual_aggregate', 0.00, 5000000.00,
   '{"individual_huf":"2.00","others":"2.00","no_pan":"20.00"}'::jsonb, false, NULL, false,
   '2026-04-01', NULL, 'pending-source', 'https://www.incometax.gov.in/', NULL, 'Not exempt under small-payer turnover exclusion'),
  ('ita1961', 'tcs', '206C_1H', '206C(1H)', 'Sec. 206C(1H) ITA 1961 (Withdrawn w.e.f. 2025-04-01)', NULL,
   'TCS on Sale of Goods (Inactive on/after 2025-04-01)', 'annual_aggregate', 0.00, 5000000.00,
   '{"individual_huf":"0.00","others":"0.00","no_pan":"0.00"}'::jsonb, false, NULL, true,
   '2020-10-01', '2025-03-31', 'pending-source', 'https://www.incometax.gov.in/', NULL, 'Omitted by Finance Act 2025 w.e.f. 2025-04-01')
ON CONFLICT ("regime", "section_code", "effective_from") DO NOTHING;

COMMIT;
