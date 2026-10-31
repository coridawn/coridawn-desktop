-- Lane E: GST rates, the documents the summary is built from, and the two
-- provider-boundary records (e-invoice and e-way bill).
--
-- D4: a rate is a row the owner picks, never a constant in code. The shipped
-- rows are dev placeholders until a human marks them verified; `verified` and
-- `dev_placeholder` are what the UI reads to say "Rates not verified".
--
-- Money stays numeric(18,2) and rates numeric(5,2); no rate or amount is ever
-- a float. gst_document/gst_document_line are written once per posted voucher
-- and read by the summary; e_invoice/e_way_bill hold only what the provider
-- returned, and both are visibly MOCK while the mock provider is in use.
--
-- RLS: the same default-deny tenant policy as every other company table
-- (202610302114), on every table below.

BEGIN;

CREATE TABLE IF NOT EXISTS "tax_rate" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "label" text NOT NULL,
  "hsn_sac" text,
  "rate" numeric(5, 2) NOT NULL DEFAULT 0,
  "cess" numeric(5, 2) NOT NULL DEFAULT 0,
  "effective_from" date NOT NULL DEFAULT CURRENT_DATE,
  "effective_to" date,
  "source_url" text,
  "verified" boolean NOT NULL DEFAULT false,
  "dev_placeholder" boolean NOT NULL DEFAULT true,
  "is_reverse_charge" boolean NOT NULL DEFAULT false,
  "is_active" boolean NOT NULL DEFAULT true,
  "created_at" timestamp NOT NULL DEFAULT NOW(),
  "updated_at" timestamp NOT NULL DEFAULT NOW(),
  CONSTRAINT "tax_rate_rate_range" CHECK ("rate" >= 0 AND "rate" <= 100),
  CONSTRAINT "tax_rate_cess_range" CHECK ("cess" >= 0 AND "cess" <= 100)
);

CREATE INDEX IF NOT EXISTS "tax_rate_company_lookup"
  ON "tax_rate" ("company_id", "is_active", "effective_from");

CREATE TABLE IF NOT EXISTS "gst_settings" (
  "company_id" uuid PRIMARY KEY REFERENCES "company"("id") ON DELETE CASCADE,
  "einvoice_applicable" boolean NOT NULL DEFAULT false,
  "einvoice_threshold" numeric(18, 2),
  "eway_applicable" boolean NOT NULL DEFAULT false,
  "eway_threshold" numeric(18, 2),
  "threshold_source" text,
  "updated_at" timestamp NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "gst_document" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "voucher_id" uuid NOT NULL REFERENCES "voucher"("id") ON DELETE CASCADE,
  "document_type" text NOT NULL
    CHECK ("document_type" IN ('sales', 'purchase', 'credit_note', 'debit_note')),
  "document_date" date NOT NULL,
  "party_name" text,
  "party_gstin" text,
  "party_state_code" text,
  "place_of_supply" text NOT NULL DEFAULT 'intra_state'
    CHECK ("place_of_supply" IN ('intra_state', 'inter_state')),
  "is_b2b" boolean NOT NULL DEFAULT false,
  "is_reverse_charge" boolean NOT NULL DEFAULT false,
  "taxable_value" numeric(18, 2) NOT NULL DEFAULT 0,
  "cgst" numeric(18, 2) NOT NULL DEFAULT 0,
  "sgst" numeric(18, 2) NOT NULL DEFAULT 0,
  "igst" numeric(18, 2) NOT NULL DEFAULT 0,
  "cess" numeric(18, 2) NOT NULL DEFAULT 0,
  "grand_total" numeric(18, 2) NOT NULL DEFAULT 0,
  "has_unverified_rates" boolean NOT NULL DEFAULT false,
  "created_at" timestamp NOT NULL DEFAULT NOW(),
  CONSTRAINT "gst_document_voucher" UNIQUE ("company_id", "voucher_id")
);

CREATE INDEX IF NOT EXISTS "gst_document_period"
  ON "gst_document" ("company_id", "document_date", "document_type");

CREATE TABLE IF NOT EXISTS "gst_document_line" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "document_id" uuid NOT NULL REFERENCES "gst_document"("id") ON DELETE CASCADE,
  "position" integer NOT NULL,
  "hsn_sac" text,
  "rate" numeric(5, 2) NOT NULL DEFAULT 0,
  "quantity" numeric(18, 4),
  "taxable_value" numeric(18, 2) NOT NULL DEFAULT 0,
  "cgst" numeric(18, 2) NOT NULL DEFAULT 0,
  "sgst" numeric(18, 2) NOT NULL DEFAULT 0,
  "igst" numeric(18, 2) NOT NULL DEFAULT 0,
  "cess" numeric(18, 2) NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS "gst_document_line_document"
  ON "gst_document_line" ("company_id", "document_id");

CREATE TABLE IF NOT EXISTS "e_invoice" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "voucher_id" uuid NOT NULL REFERENCES "voucher"("id") ON DELETE CASCADE,
  "status" text NOT NULL DEFAULT 'ready'
    CHECK ("status" IN ('not_required', 'ready', 'generated', 'cancelled', 'failed')),
  "provider" text NOT NULL DEFAULT 'mock' CHECK ("provider" IN ('mock', 'nic')),
  "irn" text,
  "ack_no" text,
  "ack_date" date,
  "qr_payload" text,
  "payload" jsonb,
  "cancel_reason" text,
  "error" text,
  "created_at" timestamp NOT NULL DEFAULT NOW(),
  "updated_at" timestamp NOT NULL DEFAULT NOW(),
  CONSTRAINT "e_invoice_voucher" UNIQUE ("company_id", "voucher_id")
);

CREATE INDEX IF NOT EXISTS "e_invoice_status"
  ON "e_invoice" ("company_id", "status");

CREATE TABLE IF NOT EXISTS "e_way_bill" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "voucher_id" uuid NOT NULL REFERENCES "voucher"("id") ON DELETE CASCADE,
  "status" text NOT NULL DEFAULT 'ready'
    CHECK ("status" IN ('not_required', 'ready', 'generated', 'cancelled', 'failed')),
  "provider" text NOT NULL DEFAULT 'mock' CHECK ("provider" IN ('mock', 'nic')),
  "ewb_no" text,
  "valid_until" date,
  "transporter_name" text,
  "vehicle_number" text,
  "payload" jsonb,
  "error" text,
  "created_at" timestamp NOT NULL DEFAULT NOW(),
  "updated_at" timestamp NOT NULL DEFAULT NOW(),
  CONSTRAINT "e_way_bill_voucher" UNIQUE ("company_id", "voucher_id")
);

ALTER TABLE "tax_rate" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "gst_settings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "gst_document" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "gst_document_line" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "e_invoice" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "e_way_bill" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "tax_rate" FORCE ROW LEVEL SECURITY;
ALTER TABLE "gst_settings" FORCE ROW LEVEL SECURITY;
ALTER TABLE "gst_document" FORCE ROW LEVEL SECURITY;
ALTER TABLE "gst_document_line" FORCE ROW LEVEL SECURITY;
ALTER TABLE "e_invoice" FORCE ROW LEVEL SECURITY;
ALTER TABLE "e_way_bill" FORCE ROW LEVEL SECURITY;

CREATE POLICY "tenant_isolation" ON "tax_rate"
  USING (company_id::text = current_setting('app.company_id', true))
  WITH CHECK (company_id::text = current_setting('app.company_id', true));
CREATE POLICY "tenant_isolation" ON "gst_settings"
  USING (company_id::text = current_setting('app.company_id', true))
  WITH CHECK (company_id::text = current_setting('app.company_id', true));
CREATE POLICY "tenant_isolation" ON "gst_document"
  USING (company_id::text = current_setting('app.company_id', true))
  WITH CHECK (company_id::text = current_setting('app.company_id', true));
CREATE POLICY "tenant_isolation" ON "gst_document_line"
  USING (company_id::text = current_setting('app.company_id', true))
  WITH CHECK (company_id::text = current_setting('app.company_id', true));
CREATE POLICY "tenant_isolation" ON "e_invoice"
  USING (company_id::text = current_setting('app.company_id', true))
  WITH CHECK (company_id::text = current_setting('app.company_id', true));
CREATE POLICY "tenant_isolation" ON "e_way_bill"
  USING (company_id::text = current_setting('app.company_id', true))
  WITH CHECK (company_id::text = current_setting('app.company_id', true));

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "tax_rate" TO "app";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "gst_settings" TO "app";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "gst_document" TO "app";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "gst_document_line" TO "app";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "e_invoice" TO "app";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "e_way_bill" TO "app";

-- Dev placeholder rows for companies that already exist. 0% is a nil rate and
-- 18% is the common slab; both are placeholders, not claims. Every row is
-- `verified = false` and the UI says "Rates not verified" until a human edits
-- it. New companies get the same rows through the GST service.
INSERT INTO "tax_rate" ("company_id", "label", "rate", "source_url", "verified", "dev_placeholder")
SELECT c."id", 'No GST (0%)', 0, 'https://cbic-gst.gov.in/', false, true
FROM "company" c
WHERE NOT EXISTS (
  SELECT 1 FROM "tax_rate" t WHERE t."company_id" = c."id" AND t."label" = 'No GST (0%)'
);

INSERT INTO "tax_rate" ("company_id", "label", "rate", "source_url", "verified", "dev_placeholder")
SELECT c."id", 'GST 18% (dev placeholder)', 18, 'https://cbic-gst.gov.in/', false, true
FROM "company" c
WHERE NOT EXISTS (
  SELECT 1 FROM "tax_rate" t WHERE t."company_id" = c."id" AND t."label" = 'GST 18% (dev placeholder)'
);

COMMIT;
