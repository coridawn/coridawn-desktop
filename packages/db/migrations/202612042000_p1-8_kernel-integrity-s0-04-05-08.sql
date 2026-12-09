-- Phase 1.8 (S0-04, S0-05, S0-08): Kernel Integrity, Non-Destructive Cancellation & Atomic Idempotency
BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

-- ============================================================================
-- 1. S0-04: Align DB balanced-voucher triggers
--    - memorandum stays excluded from GL balance checks
--    - stock_journal may have 0 GL lines (pure stock movement / godown transfer)
--      but ANY stock_journal that carries GL lines MUST satisfy Dr = Cr
--    - all other posted active voucher types MUST have >=1 non-zero balanced lines
-- ============================================================================
CREATE OR REPLACE FUNCTION fn_enforce_posted_voucher_balanced()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_id uuid;
  v_status text;
  v_cancelled boolean;
  v_type text;
  v_dr numeric(18, 2);
  v_cr numeric(18, 2);
  v_cnt integer;
BEGIN
  v_id := COALESCE(NEW.voucher_id, OLD.voucher_id);
  IF v_id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT status, is_cancelled, voucher_type
    INTO v_status, v_cancelled, v_type
  FROM voucher
  WHERE id = v_id;

  IF NOT FOUND OR v_status <> 'posted' OR COALESCE(v_cancelled, false) THEN
    RETURN NULL;
  END IF;

  IF v_type = 'memorandum' THEN
    RETURN NULL;
  END IF;

  SELECT COALESCE(SUM(debit), 0), COALESCE(SUM(credit), 0), COUNT(*)
    INTO v_dr, v_cr, v_cnt
  FROM voucher_line
  WHERE voucher_id = v_id;

  IF v_type = 'stock_journal' THEN
    IF v_cnt > 0 AND v_dr <> v_cr THEN
      RAISE EXCEPTION 'DB Invariant Violation: posted stock_journal % with GL lines must be balanced (Dr % <> Cr %).', v_id, v_dr, v_cr;
    END IF;
    RETURN NULL;
  END IF;

  IF v_cnt = 0 OR v_dr <= 0 OR v_dr <> v_cr THEN
    RAISE EXCEPTION 'DB Invariant Violation: posted voucher % must be balanced (Dr % <> Cr %, lines %).', v_id, v_dr, v_cr, v_cnt;
  END IF;

  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION fn_enforce_posted_voucher_header_balanced()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_dr numeric(18, 2);
  v_cr numeric(18, 2);
  v_cnt integer;
BEGIN
  IF NEW.status <> 'posted' OR COALESCE(NEW.is_cancelled, false) THEN
    RETURN NULL;
  END IF;

  IF NEW.voucher_type = 'memorandum' THEN
    RETURN NULL;
  END IF;

  SELECT COALESCE(SUM(debit), 0), COALESCE(SUM(credit), 0), COUNT(*)
    INTO v_dr, v_cr, v_cnt
  FROM voucher_line
  WHERE voucher_id = NEW.id;

  IF NEW.voucher_type = 'stock_journal' THEN
    IF v_cnt > 0 AND v_dr <> v_cr THEN
      RAISE EXCEPTION 'DB Invariant Violation: posted stock_journal % (%) with GL lines must be balanced (Dr % <> Cr %).', NEW.voucher_number, NEW.id, v_dr, v_cr;
    END IF;
    RETURN NULL;
  END IF;

  IF v_cnt = 0 OR v_dr <= 0 OR v_dr <> v_cr THEN
    RAISE EXCEPTION 'DB Invariant Violation: posted voucher % (%) must be balanced (Dr % <> Cr %, lines %).', NEW.voucher_number, NEW.id, v_dr, v_cr, v_cnt;
  END IF;

  RETURN NULL;
END;
$$;

-- ============================================================================
-- 2. S0-05: Non-destructive cancellation on gst_document & audit-safe reversal
--    tracking on purchase_bill_match (DEC-05 / I10 / I11)
-- ============================================================================
ALTER TABLE "gst_document"
  ADD COLUMN IF NOT EXISTS "status" text NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS "cancelled_at" timestamp with time zone,
  ADD COLUMN IF NOT EXISTS "cancelled_by" text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'gst_document_status_check'
  ) THEN
    ALTER TABLE "gst_document"
      ADD CONSTRAINT "gst_document_status_check"
      CHECK ("status" IN ('active', 'cancelled')) NOT VALID;
    ALTER TABLE "gst_document"
      VALIDATE CONSTRAINT "gst_document_status_check";
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "gst_document_company_status_date_idx"
  ON "gst_document" ("company_id", "status", "document_date");

ALTER TABLE "purchase_bill_match"
  ADD COLUMN IF NOT EXISTS "is_reversed" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "reversed_at" timestamp with time zone,
  ADD COLUMN IF NOT EXISTS "reversed_by" text,
  ADD COLUMN IF NOT EXISTS "reversal_voucher_id" uuid REFERENCES "voucher"("id") ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS "purchase_bill_match_active_idx"
  ON "purchase_bill_match" ("company_id", "purchase_voucher_id", "is_reversed");

-- ============================================================================
-- 3. S0-08: Table-backed atomic idempotency (INSERT ... ON CONFLICT first)
--    Supports both tenant-scoped (company_id, operation, idempotency_key) and
--    pre-tenant onboarding keys (company_id IS NULL, key UNIQUE).
-- ============================================================================
CREATE TABLE IF NOT EXISTS "idempotency_key" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "key" text,
  "company_id" uuid REFERENCES "company"("id") ON DELETE CASCADE,
  "operation" text NOT NULL DEFAULT 'post',
  "idempotency_key" text,
  "status" text NOT NULL DEFAULT 'completed',
  "response" text NOT NULL DEFAULT '{}',
  "expires_at" timestamp NOT NULL DEFAULT (NOW() + INTERVAL '24 hours'),
  "created_at" timestamp NOT NULL DEFAULT NOW()
);

ALTER TABLE "idempotency_key"
  ALTER COLUMN "key" DROP NOT NULL;

ALTER TABLE "idempotency_key"
  ADD COLUMN IF NOT EXISTS "company_id" uuid REFERENCES "company"("id") ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS "operation" text NOT NULL DEFAULT 'post',
  ADD COLUMN IF NOT EXISTS "idempotency_key" text,
  ADD COLUMN IF NOT EXISTS "status" text NOT NULL DEFAULT 'completed';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'idempotency_key_key_unique'
  ) AND NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'idempotency_key_key_key'
  ) THEN
    ALTER TABLE "idempotency_key"
      ADD CONSTRAINT "idempotency_key_key_unique" UNIQUE ("key");
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'idempotency_key_company_op_key_uq'
  ) THEN
    ALTER TABLE "idempotency_key"
      ADD CONSTRAINT "idempotency_key_company_op_key_uq"
      UNIQUE ("company_id", "operation", "idempotency_key");
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'idempotency_key_status_check'
  ) THEN
    ALTER TABLE "idempotency_key"
      ADD CONSTRAINT "idempotency_key_status_check"
      CHECK ("status" IN ('pending', 'completed')) NOT VALID;
    ALTER TABLE "idempotency_key"
      VALIDATE CONSTRAINT "idempotency_key_status_check";
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "idempotency_key_lookup_idx"
  ON "idempotency_key" ("company_id", "operation", "idempotency_key");
CREATE INDEX IF NOT EXISTS "idempotency_key_expires_idx"
  ON "idempotency_key" ("expires_at");

ALTER TABLE "idempotency_key" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "idempotency_key" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "tenant_or_global_onboarding" ON "idempotency_key";
CREATE POLICY "tenant_or_global_onboarding" ON "idempotency_key"
  FOR ALL
  USING (
    ("company_id" IS NULL AND NULLIF(current_setting('app.company_id', true), '') IS NULL)
    OR ("company_id"::text = current_setting('app.company_id', true))
  )
  WITH CHECK (
    ("company_id" IS NULL AND NULLIF(current_setting('app.company_id', true), '') IS NULL)
    OR ("company_id"::text = current_setting('app.company_id', true))
  );

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "idempotency_key" TO "app";
  END IF;
END $$;

-- ============================================================================
-- 4. S0-08: Persistent dispatch deduplication for /api/jobs/run (replaces Set)
-- ============================================================================
CREATE TABLE IF NOT EXISTS "job_dispatch_run" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "job" text NOT NULL DEFAULT 'due_jobs',
  "window_key" text NOT NULL,
  "delivery_id" text,
  "status" text NOT NULL DEFAULT 'running'
    CHECK ("status" IN ('running', 'completed', 'failed')),
  "result_json" jsonb,
  "created_at" timestamp with time zone NOT NULL DEFAULT NOW(),
  "finished_at" timestamp with time zone,
  CONSTRAINT "job_dispatch_run_job_window_uq" UNIQUE ("job", "window_key")
);

CREATE INDEX IF NOT EXISTS "job_dispatch_run_created_idx"
  ON "job_dispatch_run" ("created_at" DESC);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "job_dispatch_run" TO "app";
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "billing_event" TO "app";
  END IF;
END $$;

COMMIT;
