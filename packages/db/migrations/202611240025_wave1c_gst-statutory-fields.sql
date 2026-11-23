-- Wave 1C: Indian GST Statutory Engine, Sec. 17(5) Blocked ITC & GSTR-1/2B/3B schema additions

ALTER TABLE "gst_document"
  ADD COLUMN IF NOT EXISTS "supply_type" text NOT NULL DEFAULT 'regular',
  ADD COLUMN IF NOT EXISTS "place_of_supply_state_code" text,
  ADD COLUMN IF NOT EXISTS "blocked_itc_cgst" numeric(18, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "blocked_itc_sgst" numeric(18, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "blocked_itc_igst" numeric(18, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "blocked_itc_cess" numeric(18, 2) NOT NULL DEFAULT 0;

ALTER TABLE "gst_document_line"
  ADD COLUMN IF NOT EXISTS "itc_eligibility" text NOT NULL DEFAULT 'eligible',
  ADD COLUMN IF NOT EXISTS "unit_symbol" text;

ALTER TABLE "gstr2b_reconciliation_line"
  ADD COLUMN IF NOT EXISTS "doc_type" text NOT NULL DEFAULT 'B2B';
