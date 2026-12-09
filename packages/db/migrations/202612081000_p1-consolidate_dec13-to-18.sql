-- Phase 1 Consolidation (DEC-13 through DEC-18):
--   DEC-13: Default stock_config.unknown_cost_policy = 'provisional', allow 'provisional' in CHECK,
--           and add voucher_stock_line.is_free_of_cost.
--   DEC-15: Unify p1-3's audit_event DB triggers & timeline columns into single SHA-256 chained `audit_log`,
--           ordered strictly by monotonic `seq`, and drop parallel `audit_event`.
--   DEC-16: Keep stock_movement strictly append-only (valuation outputs reside in stock_valuation_event).
--   DEC-17: Align fn_protect_posted_voucher transitions and add migration-role-only fn_repair_voucher_status()
--           which repairs inconsistent rows and writes an audit_log entry per repaired voucher.
--   DEC-18: Enforce FORCE RLS on statutory_rule, ensure audited SECURITY DEFINER RPCs pin search_path,
--           REVOKE from PUBLIC/report_reader, and keep GRANT EXECUTE to app/indisoftpro_app.

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

-- ============================================================================
-- 0. Safe Rollout Flag: company.enforce_note_link ('warn' default | 'enforce')
-- ============================================================================
ALTER TABLE "company"
  ADD COLUMN IF NOT EXISTS "enforce_note_link" text NOT NULL DEFAULT 'warn';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'company_enforce_note_link_chk'
  ) THEN
    ALTER TABLE "company"
      ADD CONSTRAINT "company_enforce_note_link_chk"
      CHECK ("enforce_note_link" IN ('warn', 'enforce')) NOT VALID;
    ALTER TABLE "company"
      VALIDATE CONSTRAINT "company_enforce_note_link_chk";
  END IF;
END $$;

-- ============================================================================
-- 1. DEC-13: unknown_cost_policy default 'provisional' & FOC purchase flag
-- ============================================================================
ALTER TABLE "stock_config"
  DROP CONSTRAINT IF EXISTS "chk_stock_config_unknown_cost_policy";

ALTER TABLE "stock_config"
  ADD CONSTRAINT "chk_stock_config_unknown_cost_policy"
  CHECK ("unknown_cost_policy" IN ('provisional', 'block', 'last_purchase_cost', 'standard_cost')) NOT VALID;
ALTER TABLE "stock_config"
  VALIDATE CONSTRAINT "chk_stock_config_unknown_cost_policy";

ALTER TABLE "stock_config"
  ALTER COLUMN "unknown_cost_policy" SET DEFAULT 'provisional';

UPDATE "stock_config"
SET "unknown_cost_policy" = 'provisional'
WHERE "unknown_cost_policy" = 'block';

ALTER TABLE "voucher_stock_line"
  ADD COLUMN IF NOT EXISTS "is_free_of_cost" boolean NOT NULL DEFAULT false;

-- ============================================================================
-- 2. DEC-15: Consolidate audit_event -> single tamper-evident `audit_log`
-- ============================================================================
DO $$
DECLARE
  tbl text;
  old_audit_tables text[] := ARRAY[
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
  FOREACH tbl IN ARRAY old_audit_tables LOOP
    IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = tbl) THEN
      EXECUTE format('DROP TRIGGER IF EXISTS trg_audit_event_%I ON public.%I', tbl, tbl);
    END IF;
  END LOOP;
END $$;

ALTER TABLE "audit_log"
  ADD COLUMN IF NOT EXISTS "seq" bigserial,
  ADD COLUMN IF NOT EXISTS "request_id" text,
  ADD COLUMN IF NOT EXISTS "reason" text,
  ADD COLUMN IF NOT EXISTS "before_data" jsonb,
  ADD COLUMN IF NOT EXISTS "after_data" jsonb;

ALTER TABLE "audit_log"
  ALTER COLUMN "created_at" SET DEFAULT clock_timestamp();

CREATE UNIQUE INDEX IF NOT EXISTS "audit_log_company_seq_uidx"
  ON "audit_log" ("company_id", "seq");

CREATE OR REPLACE FUNCTION fn_audit_log_hash_chain()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_prev_hash text;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('audit:' || NEW.company_id::text));

  IF NEW.id IS NULL THEN
    NEW.id := gen_random_uuid();
  END IF;

  -- Re-draw seq AFTER acquiring the per-company advisory lock so seq order matches
  -- hash-chain lock acquisition order even when column DEFAULT already called nextval().
  NEW.seq := nextval(pg_get_serial_sequence('public.audit_log', 'seq'));

  SELECT al.row_hash INTO v_prev_hash
  FROM public.audit_log al
  WHERE al.company_id = NEW.company_id
  ORDER BY al.seq DESC
  LIMIT 1;

  NEW.prev_hash := COALESCE(v_prev_hash, 'GENESIS');
  NEW.row_hash := public.fn_compute_audit_log_hash(
    NEW.prev_hash,
    NEW.id,
    NEW.company_id,
    NEW.user_id,
    NEW.action,
    NEW.entity_type,
    NEW.entity_id,
    NEW.changes
  );
  RETURN NEW;
END;
$$;

-- Batched re-sequence of existing audit_log chain hashes deterministically by seq ASC
DO $$
DECLARE
  co_rec RECORD;
  row_rec RECORD;
  v_prev text;
  v_hash text;
  v_done integer := 0;
BEGIN
  ALTER TABLE public.audit_log DISABLE TRIGGER trg_block_audit_log_mutation;
  FOR co_rec IN
    SELECT DISTINCT company_id FROM public.audit_log
  LOOP
    v_prev := NULL;
    FOR row_rec IN
      SELECT id, company_id, user_id, action, entity_type, entity_id, changes, prev_hash, row_hash
      FROM public.audit_log
      WHERE company_id = co_rec.company_id
      ORDER BY seq ASC
    LOOP
      v_prev := COALESCE(v_prev, 'GENESIS');
      v_hash := public.fn_compute_audit_log_hash(
        v_prev,
        row_rec.id,
        row_rec.company_id,
        row_rec.user_id,
        row_rec.action,
        row_rec.entity_type,
        row_rec.entity_id,
        row_rec.changes
      );
      IF row_rec.prev_hash IS DISTINCT FROM v_prev OR row_rec.row_hash IS DISTINCT FROM v_hash THEN
        UPDATE public.audit_log
        SET prev_hash = v_prev,
            row_hash = v_hash
        WHERE id = row_rec.id;
        v_done := v_done + 1;
      END IF;
      v_prev := v_hash;
    END LOOP;
  END LOOP;
  ALTER TABLE public.audit_log ENABLE TRIGGER trg_block_audit_log_mutation;
  IF v_done > 0 THEN
    RAISE NOTICE 'audit_log hash re-sequence updated % rows', v_done;
  END IF;
END $$;

-- Migrate any leftover rows from audit_event into audit_log before dropping audit_event
DO $$
DECLARE
  ev RECORD;
BEGIN
  IF to_regclass('public.audit_event') IS NOT NULL THEN
    FOR ev IN
      SELECT company_id, entity_type, entity_id, action, actor_user_id,
             request_id, reason, before_data, after_data, diff_data, created_at
      FROM public.audit_event
      ORDER BY created_at ASC, id ASC
    LOOP
      INSERT INTO public.audit_log (
        company_id, user_id, action, entity_type, entity_id, changes,
        request_id, reason, before_data, after_data, created_at
      ) VALUES (
        ev.company_id,
        ev.actor_user_id,
        ev.action,
        ev.entity_type,
        ev.entity_id,
        COALESCE(ev.diff_data, '{}'::jsonb),
        ev.request_id,
        ev.reason,
        ev.before_data,
        ev.after_data,
        ev.created_at
      );
    END LOOP;
  END IF;
END $$;

DROP TRIGGER IF EXISTS trg_block_audit_event_mutation ON audit_event;
DROP TABLE IF EXISTS "audit_event";
DROP FUNCTION IF EXISTS public.fn_verify_audit_event_chain(uuid);
DROP FUNCTION IF EXISTS public.fn_capture_audit_event();
DROP FUNCTION IF EXISTS public.fn_block_audit_event_mutation();
DROP FUNCTION IF EXISTS public.fn_compute_audit_event_hash(text, uuid, text, text, text, text, text, text, jsonb, jsonb, jsonb, timestamptz);

CREATE OR REPLACE FUNCTION fn_verify_audit_log_chain(p_company_id uuid)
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
    SELECT id, company_id, user_id, action, entity_type, entity_id, changes, prev_hash, row_hash
    FROM public.audit_log
    WHERE company_id = p_company_id
    ORDER BY seq ASC
  LOOP
    v_count := v_count + 1;
    IF rec.prev_hash IS DISTINCT FROM v_expected_prev THEN
      RETURN QUERY SELECT false, v_count, rec.id, 'prev_hash mismatch (broken chain link)';
      RETURN;
    END IF;
    v_recomputed := public.fn_compute_audit_log_hash(
      rec.prev_hash,
      rec.id,
      rec.company_id,
      rec.user_id,
      rec.action,
      rec.entity_type,
      rec.entity_id,
      rec.changes
    );
    IF rec.row_hash IS DISTINCT FROM v_recomputed THEN
      RETURN QUERY SELECT false, v_count, rec.id, 'row_hash mismatch (payload tampered)';
      RETURN;
    END IF;
    v_expected_prev := rec.row_hash;
  END LOOP;

  RETURN QUERY SELECT true, v_count, NULL::uuid, NULL::text;
END;
$$;

-- Trigger capturing financial/master changes directly into unified `audit_log`.
-- Trigger-only SECURITY DEFINER so initial company creation & owner writes bypass RLS
-- while direct EXECUTE is revoked from PUBLIC & report_reader (and never granted to app).
CREATE OR REPLACE FUNCTION public.fn_capture_audit_log()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_before jsonb := CASE WHEN TG_OP IN ('UPDATE', 'DELETE') THEN pg_catalog.to_jsonb(OLD) ELSE NULL END;
  v_after jsonb := CASE WHEN TG_OP IN ('INSERT', 'UPDATE') THEN pg_catalog.to_jsonb(NEW) ELSE NULL END;
  v_company_id uuid;
  v_entity_id text;
  v_actor text;
  v_request_id text;
  v_reason text;
  v_diff jsonb;
  v_action text := TG_OP;
BEGIN
  IF TG_TABLE_NAME = 'company' THEN
    v_company_id := COALESCE((v_after ->> 'id')::uuid, (v_before ->> 'id')::uuid);
  ELSE
    v_company_id := COALESCE((v_after ->> 'company_id')::uuid, (v_before ->> 'company_id')::uuid);
  END IF;

  IF v_company_id IS NULL THEN
    RETURN NULL;
  END IF;

  IF TG_OP = 'DELETE' THEN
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
    NULLIF(pg_catalog.current_setting('app.user_id', true), ''),
    NULLIF(v_after ->> 'cancelled_by', ''),
    NULLIF(v_after ->> 'created_by', ''),
    NULLIF(v_after ->> 'owner_user_id', ''),
    'system'
  );
  v_request_id := NULLIF(pg_catalog.current_setting('app.request_id', true), '');
  v_reason := COALESCE(
    NULLIF(pg_catalog.current_setting('app.audit_reason', true), ''),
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

  INSERT INTO public.audit_log (
    company_id, user_id, action, entity_type, entity_id, changes,
    request_id, reason, before_data, after_data, created_at
  ) VALUES (
    v_company_id, v_actor, v_action, TG_TABLE_NAME, v_entity_id, COALESCE(v_diff, '{}'::jsonb),
    v_request_id, v_reason, v_before, v_after, pg_catalog.clock_timestamp()
  );

  RETURN NULL;
END;
$$;

DO $$
BEGIN
  REVOKE ALL ON FUNCTION public.fn_capture_audit_log() FROM PUBLIC;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'report_reader') THEN
    REVOKE ALL ON FUNCTION public.fn_capture_audit_log() FROM report_reader;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app') THEN
    REVOKE ALL ON FUNCTION public.fn_capture_audit_log() FROM "app";
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'indisoftpro_app') THEN
    REVOKE ALL ON FUNCTION public.fn_capture_audit_log() FROM "indisoftpro_app";
  END IF;
EXCEPTION
  WHEN insufficient_privilege THEN
    RAISE NOTICE 'fn_capture_audit_log REVOKE requires manual DBA execution';
END $$;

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
      EXECUTE format('DROP TRIGGER IF EXISTS trg_audit_log_%I ON public.%I', tbl, tbl);
      EXECUTE format(
        'CREATE TRIGGER trg_audit_log_%I AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.fn_capture_audit_log()',
        tbl,
        tbl
      );
    END IF;
  END LOOP;
END $$;

-- ============================================================================
-- 3. DEC-17: Voucher status transition guard & migration-role-only repair fn
-- ============================================================================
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
      -- DEC-17: draft->posted, draft->cancelled, posted->(reversed|amended|cancelled);
      -- reversed/amended/cancelled are terminal; never ->draft. (draft->deleted uses DELETE)
      IF OLD.status = 'draft' AND NEW.status IN ('posted', 'cancelled') THEN
        NULL;
      ELSIF OLD.status = 'posted' AND NEW.status IN ('reversed', 'amended', 'cancelled') THEN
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
        RAISE EXCEPTION 'Finalized voucher % (%) cannot be edited; it is immutable and retains its allocated number.', OLD.voucher_number, OLD.status;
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

CREATE OR REPLACE FUNCTION public.fn_repair_voucher_status()
RETURNS integer
LANGUAGE plpgsql
AS $$
DECLARE
  rec RECORD;
  v_repaired integer := 0;
  v_next_draft_ref text;
  v_before jsonb;
BEGIN
  IF current_user IN ('app', 'indisoftpro_app', 'report_reader') THEN
    RAISE EXCEPTION 'fn_repair_voucher_status() may only run under the migration/owner role.';
  END IF;

  FOR rec IN
    SELECT id, company_id, status, COALESCE(is_cancelled, false) AS is_cancelled,
           voucher_number, draft_ref
    FROM public.voucher
    WHERE (status = 'posted' AND is_cancelled = true)
       OR (status = 'draft' AND (upper(btrim(voucher_number)) <> 'DRAFT' OR draft_ref IS NULL))
    ORDER BY created_at ASC
  LOOP
    v_before := jsonb_build_object(
      'status', rec.status,
      'is_cancelled', rec.is_cancelled,
      'voucher_number', rec.voucher_number,
      'draft_ref', rec.draft_ref
    );

    IF rec.status = 'posted' AND rec.is_cancelled THEN
      UPDATE public.voucher
      SET status = 'cancelled',
          cancelled_at = COALESCE(cancelled_at, NOW()),
          updated_at = NOW()
      WHERE id = rec.id AND company_id = rec.company_id;

      INSERT INTO public.audit_log (
        company_id, user_id, action, entity_type, entity_id, changes, reason
      ) VALUES (
        rec.company_id,
        'migration:fn_repair_voucher_status',
        'REPAIR_VOUCHER_STATUS',
        'voucher',
        rec.id::text,
        jsonb_build_object(
          'before', v_before,
          'after', jsonb_build_object('status', 'cancelled', 'voucher_number', rec.voucher_number)
        ),
        'DEC-17 lifecycle repair: posted+is_cancelled -> cancelled'
      );
      v_repaired := v_repaired + 1;
    ELSIF rec.status = 'draft' THEN
      v_next_draft_ref := COALESCE(
        rec.draft_ref,
        'DRF-' || upper(substr(replace(rec.id::text, '-', ''), 1, 6))
      );

      UPDATE public.voucher
      SET voucher_number = 'DRAFT',
          custom_voucher_number = false,
          draft_ref = v_next_draft_ref,
          updated_at = NOW()
      WHERE id = rec.id AND company_id = rec.company_id;

      INSERT INTO public.audit_log (
        company_id, user_id, action, entity_type, entity_id, changes, reason
      ) VALUES (
        rec.company_id,
        'migration:fn_repair_voucher_status',
        'REPAIR_VOUCHER_STATUS',
        'voucher',
        rec.id::text,
        jsonb_build_object(
          'before', v_before,
          'after', jsonb_build_object('status', 'draft', 'voucher_number', 'DRAFT', 'draft_ref', v_next_draft_ref)
        ),
        'DEC-17 lifecycle repair: draft cleared serial and assigned draft_ref'
      );
      v_repaired := v_repaired + 1;
    END IF;
  END LOOP;

  RETURN v_repaired;
END;
$$;

DO $$
BEGIN
  REVOKE ALL ON FUNCTION public.fn_repair_voucher_status() FROM PUBLIC;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'report_reader') THEN
    REVOKE ALL ON FUNCTION public.fn_repair_voucher_status() FROM report_reader;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app') THEN
    REVOKE ALL ON FUNCTION public.fn_repair_voucher_status() FROM "app";
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'indisoftpro_app') THEN
    REVOKE ALL ON FUNCTION public.fn_repair_voucher_status() FROM "indisoftpro_app";
  END IF;
EXCEPTION
  WHEN insufficient_privilege THEN
    RAISE NOTICE 'fn_repair_voucher_status REVOKE requires manual DBA execution';
END $$;

SELECT public.fn_repair_voucher_status();

-- ============================================================================
-- 4. DEC-18: FORCE RLS on statutory_rule & explicit app grants for 12 RPCs
-- ============================================================================
ALTER TABLE "statutory_rule" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "statutory_rule" FORCE ROW LEVEL SECURITY;

DO $$
DECLARE
  app_role text;
  has_rr boolean;
BEGIN
  SELECT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'report_reader') INTO has_rr;
  REVOKE ALL ON FUNCTION claim_bridge_pair_code(TEXT, TEXT, TEXT, INT) FROM PUBLIC;
  REVOKE ALL ON FUNCTION get_import_job_by_token(UUID, TEXT) FROM PUBLIC;
  REVOKE ALL ON FUNCTION public.consume_pair_claim_rate_limit(TEXT) FROM PUBLIC;
  REVOKE ALL ON FUNCTION ai_share_lookup(text) FROM PUBLIC;
  REVOKE ALL ON FUNCTION resolve_payment_link_by_token(text) FROM PUBLIC;
  REVOKE ALL ON FUNCTION work_hub_company_members(uuid) FROM PUBLIC;
  REVOKE ALL ON FUNCTION public.consume_capture_pair_rate_limit(TEXT, TEXT) FROM PUBLIC;
  REVOKE ALL ON FUNCTION public.claim_capture_session_by_pin(TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
  REVOKE ALL ON FUNCTION public.claim_capture_session_by_token(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
  REVOKE ALL ON FUNCTION public.resolve_capture_session_bearer(TEXT, TEXT) FROM PUBLIC;
  REVOKE ALL ON FUNCTION public.claim_bridge_v2_pair_session(text, text, text, text, text, text, text, text, integer) FROM PUBLIC;
  REVOKE ALL ON FUNCTION public.resolve_bridge_device_auth(uuid) FROM PUBLIC;

  IF has_rr THEN
    BEGIN
      REVOKE ALL ON FUNCTION claim_bridge_pair_code(TEXT, TEXT, TEXT, INT) FROM report_reader;
      REVOKE ALL ON FUNCTION get_import_job_by_token(UUID, TEXT) FROM report_reader;
      REVOKE ALL ON FUNCTION public.consume_pair_claim_rate_limit(TEXT) FROM report_reader;
      REVOKE ALL ON FUNCTION ai_share_lookup(text) FROM report_reader;
      REVOKE ALL ON FUNCTION resolve_payment_link_by_token(text) FROM report_reader;
      REVOKE ALL ON FUNCTION work_hub_company_members(uuid) FROM report_reader;
      REVOKE ALL ON FUNCTION public.consume_capture_pair_rate_limit(TEXT, TEXT) FROM report_reader;
      REVOKE ALL ON FUNCTION public.claim_capture_session_by_pin(TEXT, TEXT, TEXT, TEXT, TEXT) FROM report_reader;
      REVOKE ALL ON FUNCTION public.claim_capture_session_by_token(TEXT, TEXT, TEXT, TEXT) FROM report_reader;
      REVOKE ALL ON FUNCTION public.resolve_capture_session_bearer(TEXT, TEXT) FROM report_reader;
      REVOKE ALL ON FUNCTION public.claim_bridge_v2_pair_session(text, text, text, text, text, text, text, text, integer) FROM report_reader;
      REVOKE ALL ON FUNCTION public.resolve_bridge_device_auth(uuid) FROM report_reader;
    EXCEPTION
      WHEN insufficient_privilege THEN
        RAISE NOTICE 'RPC REVOKE from report_reader requires manual DBA execution (see docs/release/MANUAL-DB-STEPS.md)';
    END;
  END IF;

  FOREACH app_role IN ARRAY ARRAY['app', 'indisoftpro_app']
  LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = app_role) THEN
      EXECUTE format('GRANT USAGE ON SCHEMA public TO %I', app_role);
      EXECUTE format('GRANT EXECUTE ON FUNCTION claim_bridge_pair_code(TEXT, TEXT, TEXT, INT) TO %I', app_role);
      EXECUTE format('GRANT EXECUTE ON FUNCTION get_import_job_by_token(UUID, TEXT) TO %I', app_role);
      EXECUTE format('GRANT EXECUTE ON FUNCTION public.consume_pair_claim_rate_limit(TEXT) TO %I', app_role);
      EXECUTE format('GRANT EXECUTE ON FUNCTION ai_share_lookup(text) TO %I', app_role);
      EXECUTE format('GRANT EXECUTE ON FUNCTION resolve_payment_link_by_token(text) TO %I', app_role);
      EXECUTE format('GRANT EXECUTE ON FUNCTION work_hub_company_members(uuid) TO %I', app_role);
      EXECUTE format('GRANT EXECUTE ON FUNCTION public.consume_capture_pair_rate_limit(TEXT, TEXT) TO %I', app_role);
      EXECUTE format('GRANT EXECUTE ON FUNCTION public.claim_capture_session_by_pin(TEXT, TEXT, TEXT, TEXT, TEXT) TO %I', app_role);
      EXECUTE format('GRANT EXECUTE ON FUNCTION public.claim_capture_session_by_token(TEXT, TEXT, TEXT, TEXT) TO %I', app_role);
      EXECUTE format('GRANT EXECUTE ON FUNCTION public.resolve_capture_session_bearer(TEXT, TEXT) TO %I', app_role);
      EXECUTE format('GRANT EXECUTE ON FUNCTION public.claim_bridge_v2_pair_session(text, text, text, text, text, text, text, text, integer) TO %I', app_role);
      EXECUTE format('GRANT EXECUTE ON FUNCTION public.resolve_bridge_device_auth(uuid) TO %I', app_role);
      EXECUTE format('GRANT USAGE, SELECT ON SEQUENCE public.audit_log_seq_seq TO %I', app_role);
    END IF;
  END LOOP;
END $$;

COMMIT;
