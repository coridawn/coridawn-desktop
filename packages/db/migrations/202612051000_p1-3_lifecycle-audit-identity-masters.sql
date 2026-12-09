-- Phase 1.3: Lifecycle State Machine, Numbering, Audit Event Hash Chain,
-- Tenant Identity (`company_profile`), Credit/Debit Note Linking, and Party/Godown Masters.

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

-- ============================================================================
-- 1. Voucher lifecycle columns, draft_ref separation, and strict transitions
-- ============================================================================
ALTER TABLE "voucher"
  ADD COLUMN IF NOT EXISTS "draft_ref" text,
  ADD COLUMN IF NOT EXISTS "reversal_reason" text,
  ADD COLUMN IF NOT EXISTS "cancel_reason" text,
  ADD COLUMN IF NOT EXISTS "cancelled_at" timestamptz,
  ADD COLUMN IF NOT EXISTS "cancelled_by" text,
  ADD COLUMN IF NOT EXISTS "note_reason_code" text,
  ADD COLUMN IF NOT EXISTS "original_invoice_links" jsonb NOT NULL DEFAULT '[]'::jsonb;

CREATE INDEX IF NOT EXISTS "voucher_draft_ref_idx"
  ON "voucher" ("company_id", "draft_ref")
  WHERE "draft_ref" IS NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'voucher_status_valid'
  ) THEN
    ALTER TABLE "voucher"
      ADD CONSTRAINT "voucher_status_valid"
      CHECK ("status" IN ('draft', 'posted', 'reversed', 'cancelled', 'amended')) NOT VALID;
    ALTER TABLE "voucher"
      VALIDATE CONSTRAINT "voucher_status_valid";
  END IF;
END $$;

CREATE OR REPLACE FUNCTION fn_protect_posted_voucher()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status IN ('posted', 'reversed', 'cancelled', 'amended') THEN
      IF EXISTS (SELECT 1 FROM company WHERE id = OLD.company_id) THEN
        RAISE EXCEPTION 'Voucher % in status "%" cannot be deleted; reverse or cancel it instead.', OLD.voucher_number, OLD.status;
      END IF;
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.status IS DISTINCT FROM OLD.status THEN
      IF OLD.status = 'draft' AND NEW.status IN ('posted', 'cancelled') THEN
        NULL;
      ELSIF OLD.status = 'posted' AND NEW.status IN ('reversed', 'cancelled', 'amended') THEN
        NULL;
      ELSE
        RAISE EXCEPTION 'Illegal voucher status transition (% -> %) on voucher %.', OLD.status, NEW.status, OLD.voucher_number;
      END IF;
    END IF;

    IF NEW.status IN ('posted', 'reversed', 'amended')
       OR (OLD.status = 'posted' AND NEW.status = 'cancelled') THEN
      IF NEW.voucher_number IS NULL OR btrim(NEW.voucher_number) = '' OR upper(btrim(NEW.voucher_number)) = 'DRAFT' THEN
        RAISE EXCEPTION 'Finalized voucher (%) must hold a permanent allocated voucher_number.', NEW.id;
      END IF;
    END IF;

    IF OLD.status IN ('posted', 'reversed', 'cancelled', 'amended') THEN
      IF NEW.company_id IS DISTINCT FROM OLD.company_id
         OR NEW.voucher_type IS DISTINCT FROM OLD.voucher_type
         OR NEW.voucher_number IS DISTINCT FROM OLD.voucher_number
         OR NEW.date IS DISTINCT FROM OLD.date
         OR NEW.total_amount IS DISTINCT FROM OLD.total_amount THEN
        RAISE EXCEPTION 'Finalized voucher % (%) is immutable and retains its allocated number.', OLD.voucher_number, OLD.status;
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_posted_voucher ON voucher;
CREATE TRIGGER trg_protect_posted_voucher
  BEFORE UPDATE OR DELETE ON voucher
  FOR EACH ROW
  EXECUTE FUNCTION fn_protect_posted_voucher();

-- Keep cancelled/reversed documents out of draft status and retain their serials
UPDATE "voucher"
SET "status" = 'cancelled',
    "updated_at" = NOW()
WHERE "is_cancelled" = true
  AND "status" = 'posted';

-- ============================================================================
-- 2. Credit/Debit Note Linking & DEC-06 Sec. 34(2) Commercial-Only Treatment
-- ============================================================================
ALTER TABLE "gst_settings"
  ADD COLUMN IF NOT EXISTS "gstr9_filing_date" date;

ALTER TABLE "gst_document"
  ADD COLUMN IF NOT EXISTS "gst_treatment" text NOT NULL DEFAULT 'gst_adjusted',
  ADD COLUMN IF NOT EXISTS "note_reason_code" text,
  ADD COLUMN IF NOT EXISTS "original_invoice_links" jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS "recipient_must_reverse_itc" boolean NOT NULL DEFAULT false;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'gst_document_treatment_valid'
  ) THEN
    ALTER TABLE "gst_document"
      ADD CONSTRAINT "gst_document_treatment_valid"
      CHECK ("gst_treatment" IN ('gst_adjusted', 'commercial_only')) NOT VALID;
    ALTER TABLE "gst_document"
      VALIDATE CONSTRAINT "gst_document_treatment_valid";
  END IF;
END $$;

-- ============================================================================
-- 3. Tenant Identity View (`company_profile`) & Party/Godown Master Extensions
-- ============================================================================
CREATE OR REPLACE VIEW public.company_profile
WITH (security_invoker = true) AS
SELECT
  c.id,
  c.legal_name,
  c.trade_name,
  c.business_type,
  c.gstin,
  c.pan,
  c.state_code,
  c.address,
  c.city,
  c.pincode,
  c.email,
  c.phone,
  c.bank_name,
  c.bank_account_holder,
  c.bank_account_number,
  c.bank_ifsc,
  c.bank_branch,
  c.upi_id,
  c.logo_url,
  c.signatory_name,
  c.signatory_image_url,
  c.default_terms,
  c.default_notes,
  c.multi_godown_enabled,
  c.grn_accrual_enabled
FROM public.company c;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app') THEN
    GRANT SELECT ON public.company_profile TO "app";
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'indisoftpro_app') THEN
    GRANT SELECT ON public.company_profile TO "indisoftpro_app";
  END IF;
END $$;

ALTER TABLE "account"
  ADD COLUMN IF NOT EXISTS "address_line1" text,
  ADD COLUMN IF NOT EXISTS "address_line2" text,
  ADD COLUMN IF NOT EXISTS "city" text,
  ADD COLUMN IF NOT EXISTS "pincode" text,
  ADD COLUMN IF NOT EXISTS "phone_extracted_review" boolean NOT NULL DEFAULT false;

ALTER TABLE "godown"
  ADD COLUMN IF NOT EXISTS "gstin" text;

UPDATE "godown"
SET "gstin" = "branch_gstin"
WHERE "gstin" IS NULL AND "branch_gstin" IS NOT NULL;

ALTER TABLE "stock_movement"
  ADD COLUMN IF NOT EXISTS "is_inter_gstin_transfer" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "taxable_transfer" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "source_gstin" text,
  ADD COLUMN IF NOT EXISTS "dest_gstin" text;

-- ============================================================================
-- 4. Append-Only Cryptographic Hash-Chained `audit_event` Table & DB Triggers
-- ============================================================================
CREATE TABLE IF NOT EXISTS "audit_event" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "entity_type" text NOT NULL,
  "entity_id" text NOT NULL,
  "action" text NOT NULL,
  "actor_user_id" text NOT NULL DEFAULT 'system',
  "request_id" text,
  "reason" text,
  "before_data" jsonb,
  "after_data" jsonb,
  "diff_data" jsonb,
  "prev_hash" text NOT NULL,
  "event_hash" text NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS "audit_event_company_created_idx"
  ON "audit_event" ("company_id", "created_at" ASC, "id" ASC);

CREATE INDEX IF NOT EXISTS "audit_event_entity_timeline_idx"
  ON "audit_event" ("company_id", "entity_type", "entity_id", "created_at" ASC);

ALTER TABLE "audit_event" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "audit_event" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_isolation" ON "audit_event";
CREATE POLICY "tenant_isolation" ON "audit_event"
  FOR ALL
  USING ("company_id" = NULLIF(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK ("company_id" = NULLIF(current_setting('app.company_id', true), '')::uuid);

REVOKE ALL ON TABLE "audit_event" FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app') THEN
    REVOKE ALL ON TABLE "audit_event" FROM "app";
    GRANT SELECT ON TABLE "audit_event" TO "app";
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'indisoftpro_app') THEN
    REVOKE ALL ON TABLE "audit_event" FROM "indisoftpro_app";
    GRANT SELECT ON TABLE "audit_event" TO "indisoftpro_app";
  END IF;
END $$;

CREATE OR REPLACE FUNCTION fn_compute_audit_event_hash(
  p_prev_hash text,
  p_company_id uuid,
  p_entity_type text,
  p_entity_id text,
  p_action text,
  p_actor_user_id text,
  p_request_id text,
  p_reason text,
  p_before_data jsonb,
  p_after_data jsonb,
  p_diff_data jsonb,
  p_created_at timestamptz
)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT encode(
    sha256(
      convert_to(
        COALESCE(p_prev_hash, 'GENESIS') || '|' ||
        COALESCE(p_company_id::text, '') || '|' ||
        COALESCE(p_entity_type, '') || '|' ||
        COALESCE(p_entity_id, '') || '|' ||
        COALESCE(p_action, '') || '|' ||
        COALESCE(p_actor_user_id, 'system') || '|' ||
        COALESCE(p_request_id, '') || '|' ||
        COALESCE(p_reason, '') || '|' ||
        COALESCE(p_before_data::text, 'null') || '|' ||
        COALESCE(p_after_data::text, 'null') || '|' ||
        COALESCE(p_diff_data::text, 'null') || '|' ||
        to_char(p_created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
        'UTF8'
      )
    ),
    'hex'
  );
$$;

CREATE OR REPLACE FUNCTION fn_jsonb_diff(p_before jsonb, p_after jsonb)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT COALESCE(
    (
      SELECT jsonb_object_agg(
        k,
        jsonb_build_object(
          'before', p_before -> k,
          'after', p_after -> k
        )
      )
      FROM (
        SELECT key AS k FROM jsonb_object_keys(COALESCE(p_before, '{}'::jsonb)) AS key
        UNION
        SELECT key AS k FROM jsonb_object_keys(COALESCE(p_after, '{}'::jsonb)) AS key
      ) keys
      WHERE (p_before -> k) IS DISTINCT FROM (p_after -> k)
    ),
    '{}'::jsonb
  );
$$;

CREATE OR REPLACE FUNCTION fn_block_audit_event_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' AND NOT EXISTS (SELECT 1 FROM company WHERE id = OLD.company_id) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'audit_event is strictly append-only; % operations are prohibited.', TG_OP;
END;
$$;

DROP TRIGGER IF EXISTS trg_block_audit_event_mutation ON audit_event;
CREATE TRIGGER trg_block_audit_event_mutation
  BEFORE UPDATE OR DELETE ON audit_event
  FOR EACH ROW
  EXECUTE FUNCTION fn_block_audit_event_mutation();

CREATE OR REPLACE FUNCTION fn_capture_audit_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_before jsonb := CASE WHEN TG_OP IN ('UPDATE', 'DELETE') THEN to_jsonb(OLD) ELSE NULL END;
  v_after jsonb := CASE WHEN TG_OP IN ('INSERT', 'UPDATE') THEN to_jsonb(NEW) ELSE NULL END;
  v_company_id uuid;
  v_entity_id text;
  v_actor text;
  v_request_id text;
  v_reason text;
  v_diff jsonb;
  v_action text := TG_OP;
  v_prev_hash text;
  v_ts timestamptz := clock_timestamp();
  v_hash text;
BEGIN
  IF TG_TABLE_NAME = 'company' THEN
    v_company_id := COALESCE((v_after ->> 'id')::uuid, (v_before ->> 'id')::uuid);
  ELSE
    v_company_id := COALESCE((v_after ->> 'company_id')::uuid, (v_before ->> 'company_id')::uuid);
  END IF;

  IF v_company_id IS NULL THEN
    RETURN NULL;
  END IF;

  IF TG_OP = 'DELETE' AND TG_TABLE_NAME <> 'company' THEN
    IF NOT EXISTS (SELECT 1 FROM public.company c WHERE c.id = v_company_id) THEN
      RETURN NULL;
    END IF;
  END IF;

  v_entity_id := COALESCE(
    (v_after ->> 'id'),
    (v_before ->> 'id'),
    COALESCE((v_after ->> 'company_id'), (v_before ->> 'company_id'), '')
  );

  v_actor := COALESCE(
    NULLIF(current_setting('app.user_id', true), ''),
    NULLIF(v_after ->> 'cancelled_by', ''),
    NULLIF(v_after ->> 'created_by', ''),
    NULLIF(v_after ->> 'owner_user_id', ''),
    'system'
  );
  v_request_id := NULLIF(current_setting('app.request_id', true), '');
  v_reason := COALESCE(
    NULLIF(current_setting('app.audit_reason', true), ''),
    CASE
      WHEN TG_TABLE_NAME = 'voucher' THEN COALESCE(NULLIF(v_after ->> 'cancel_reason', ''), NULLIF(v_after ->> 'reversal_reason', ''))
      ELSE NULL
    END
  );

  IF TG_TABLE_NAME = 'voucher' AND TG_OP = 'UPDATE' THEN
    IF (v_after ->> 'status') IS DISTINCT FROM (v_before ->> 'status') THEN
      IF (v_after ->> 'status') = 'posted' THEN
        v_action := 'POST';
      ELSIF (v_after ->> 'status') = 'reversed' THEN
        v_action := 'REVERSE';
      ELSIF (v_after ->> 'status') = 'cancelled' THEN
        v_action := 'CANCEL';
      ELSIF (v_after ->> 'status') = 'amended' THEN
        v_action := 'AMEND';
      END IF;
    END IF;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    v_diff := public.fn_jsonb_diff(v_before, v_after);
    IF v_diff = '{}'::jsonb THEN
      RETURN NULL;
    END IF;
  ELSIF TG_OP = 'INSERT' THEN
    v_diff := v_after;
  ELSE
    v_diff := v_before;
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('audit_event:' || v_company_id::text));

  SELECT ae.event_hash INTO v_prev_hash
  FROM public.audit_event ae
  WHERE ae.company_id = v_company_id
  ORDER BY ae.created_at DESC, ae.id DESC
  LIMIT 1;

  v_prev_hash := COALESCE(v_prev_hash, 'GENESIS');
  v_hash := public.fn_compute_audit_event_hash(
    v_prev_hash,
    v_company_id,
    TG_TABLE_NAME,
    v_entity_id,
    v_action,
    v_actor,
    v_request_id,
    v_reason,
    v_before,
    v_after,
    v_diff,
    v_ts
  );

  INSERT INTO public.audit_event (
    company_id, entity_type, entity_id, action, actor_user_id,
    request_id, reason, before_data, after_data, diff_data,
    prev_hash, event_hash, created_at
  ) VALUES (
    v_company_id, TG_TABLE_NAME, v_entity_id, v_action, v_actor,
    v_request_id, v_reason, v_before, v_after, v_diff,
    v_prev_hash, v_hash, v_ts
  );

  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_capture_audit_event() FROM PUBLIC;

DO $$
DECLARE
  tbl text;
  audited_tables text[] := ARRAY[
    'voucher',
    'voucher_line',
    'bill_allocation',
    'gst_document',
    'stock_movement',
    'account',
    'stock_item',
    'godown',
    'company',
    'fiscal_year'
  ];
BEGIN
  FOREACH tbl IN ARRAY audited_tables LOOP
    IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = tbl) THEN
      EXECUTE format('DROP TRIGGER IF EXISTS trg_audit_event_%I ON public.%I', tbl, tbl);
      EXECUTE format(
        'CREATE TRIGGER trg_audit_event_%I AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.fn_capture_audit_event()',
        tbl,
        tbl
      );
    END IF;
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION fn_verify_audit_event_chain(p_company_id uuid)
RETURNS TABLE (
  ok boolean,
  checked_rows bigint,
  first_broken_id uuid,
  reason text
)
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  rec RECORD;
  v_expected_prev text := 'GENESIS';
  v_recomputed text;
  v_count bigint := 0;
BEGIN
  FOR rec IN
    SELECT id, company_id, entity_type, entity_id, action, actor_user_id,
           request_id, reason, before_data, after_data, diff_data,
           prev_hash, event_hash, created_at
    FROM public.audit_event
    WHERE company_id = p_company_id
    ORDER BY created_at ASC, id ASC
  LOOP
    v_count := v_count + 1;
    IF rec.prev_hash IS DISTINCT FROM v_expected_prev THEN
      RETURN QUERY SELECT false, v_count, rec.id, 'prev_hash mismatch (broken chain link)';
      RETURN;
    END IF;
    v_recomputed := public.fn_compute_audit_event_hash(
      rec.prev_hash,
      rec.company_id,
      rec.entity_type,
      rec.entity_id,
      rec.action,
      rec.actor_user_id,
      rec.request_id,
      rec.reason,
      rec.before_data,
      rec.after_data,
      rec.diff_data,
      rec.created_at
    );
    IF rec.event_hash IS DISTINCT FROM v_recomputed THEN
      RETURN QUERY SELECT false, v_count, rec.id, 'event_hash mismatch (payload tampered)';
      RETURN;
    END IF;
    v_expected_prev := rec.event_hash;
  END LOOP;

  RETURN QUERY SELECT true, v_count, NULL::uuid, NULL::text;
END;
$$;

COMMIT;
