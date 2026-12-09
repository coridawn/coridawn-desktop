-- Phase 1.9 Security & Tenant Isolation (S0-06, S0-07, I11, I16, DEC-08):
-- 1) Dedicated NOBYPASSRLS Report Studio role (`report_reader`), security_invoker on all views,
--    and REVOKE EXECUTE on every SECURITY DEFINER RPC from PUBLIC and `report_reader`.
-- 2) Tamper-evident `audit_log` hash chain (`prev_hash`, `row_hash`), trigger, verifier RPC, and REVOKE UPDATE/DELETE.
-- 3) Legal status-transition guard on `voucher` + immutability on `stock_movement`.
-- 4) ENABLE + FORCE RLS + policies on `idempotency_key`, `user_totp`, `billing_promo_redemption`, `sandbox_token_cache`.
-- 5) DEC-08 hashed AI report share links (`share_token_hash`, TTL, revocation, last_accessed_at, kill switch).

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

-- ============================================================================
-- 1. Dedicated read-only NOBYPASSRLS role `report_reader` for Report Studio
--    Tolerant DO block handles managed DB roles without CREATEROLE privilege.
-- ============================================================================
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'report_reader') THEN
    CREATE ROLE report_reader NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
  ELSE
    ALTER ROLE report_reader NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app') THEN
    GRANT report_reader TO "app";
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'indisoftpro_app') THEN
    GRANT report_reader TO "indisoftpro_app";
  END IF;
EXCEPTION
  WHEN insufficient_privilege THEN
    RAISE NOTICE 'report_reader requires manual DBA provisioning (see docs/release/MANUAL-DB-STEPS.md)';
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'report_reader') THEN
    REVOKE ALL ON SCHEMA public FROM report_reader;
    REVOKE ALL ON ALL TABLES IN SCHEMA public FROM report_reader;
    REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM report_reader;

    GRANT USAGE ON SCHEMA reporting TO report_reader;
    GRANT SELECT ON ALL TABLES IN SCHEMA reporting TO report_reader;

    -- Underlying reporting views invoke caller privileges (security_invoker = true); grant SELECT
    -- strictly on the base tables projected by `reporting.rpt_*`, all protected by FORCE RLS.
    GRANT USAGE ON SCHEMA public TO report_reader;
    GRANT SELECT ON TABLE
      public.voucher,
      public.voucher_line,
      public.account,
      public.account_group,
      public.stock_item,
      public.cost_centre,
      public.budget,
      public.budget_line
    TO report_reader;
  END IF;
EXCEPTION
  WHEN insufficient_privilege THEN
    RAISE NOTICE 'report_reader table/schema grants require manual DBA execution (see docs/release/MANUAL-DB-STEPS.md)';
END $$;

-- ============================================================================
-- 2. Enforce `WITH (security_invoker = true)` on EVERY active view (I16)
-- ============================================================================
ALTER VIEW IF EXISTS public.account_ledger_view SET (security_invoker = true);
ALTER VIEW IF EXISTS public.posting_cost_allocations SET (security_invoker = true);
ALTER VIEW IF EXISTS reporting.rpt_vouchers SET (security_invoker = true);
ALTER VIEW IF EXISTS reporting.rpt_ledger_entries SET (security_invoker = true);
ALTER VIEW IF EXISTS reporting.rpt_invoices SET (security_invoker = true);
ALTER VIEW IF EXISTS reporting.rpt_bills SET (security_invoker = true);
ALTER VIEW IF EXISTS reporting.rpt_parties SET (security_invoker = true);
ALTER VIEW IF EXISTS reporting.rpt_items_stock SET (security_invoker = true);
ALTER VIEW IF EXISTS reporting.rpt_cost_centres SET (security_invoker = true);
ALTER VIEW IF EXISTS reporting.rpt_budgets SET (security_invoker = true);

-- ============================================================================
-- 3. audit_log append-only privileges, SHA-256 hash chain, and verify RPC (S0-07 / I11)
-- ============================================================================
REVOKE UPDATE, DELETE ON TABLE "audit_log" FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'report_reader') THEN
    REVOKE UPDATE, DELETE ON TABLE "audit_log" FROM report_reader;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app') THEN
    REVOKE UPDATE, DELETE ON TABLE "audit_log" FROM "app";
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'indisoftpro_app') THEN
    REVOKE UPDATE, DELETE ON TABLE "audit_log" FROM "indisoftpro_app";
  END IF;
EXCEPTION
  WHEN insufficient_privilege THEN
    RAISE NOTICE 'audit_log REVOKE requires manual DBA execution (see docs/release/MANUAL-DB-STEPS.md)';
END $$;

ALTER TABLE "audit_log"
  ADD COLUMN IF NOT EXISTS "prev_hash" text,
  ADD COLUMN IF NOT EXISTS "row_hash" text;

CREATE INDEX IF NOT EXISTS "audit_log_company_created_idx"
  ON "audit_log" ("company_id", "created_at" ASC, "id" ASC);

CREATE OR REPLACE FUNCTION fn_compute_audit_log_hash(
  p_prev_hash text,
  p_id uuid,
  p_company_id uuid,
  p_user_id text,
  p_action text,
  p_entity_type text,
  p_entity_id text,
  p_changes jsonb
)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT encode(
    sha256(
      convert_to(
        COALESCE(p_prev_hash, 'GENESIS') || '|' ||
        COALESCE(p_id::text, '') || '|' ||
        COALESCE(p_company_id::text, '') || '|' ||
        COALESCE(p_user_id, '') || '|' ||
        COALESCE(p_action, '') || '|' ||
        COALESCE(p_entity_type, '') || '|' ||
        COALESCE(p_entity_id, '') || '|' ||
        COALESCE(p_changes::text, '{}'),
        'UTF8'
      )
    ),
    'hex'
  );
$$;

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

  SELECT al.row_hash INTO v_prev_hash
  FROM audit_log al
  WHERE al.company_id = NEW.company_id
  ORDER BY al.created_at DESC, al.id DESC
  LIMIT 1;

  NEW.prev_hash := COALESCE(v_prev_hash, 'GENESIS');
  NEW.row_hash := fn_compute_audit_log_hash(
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

DROP TRIGGER IF EXISTS trg_audit_log_hash_chain ON audit_log;
CREATE TRIGGER trg_audit_log_hash_chain
  BEFORE INSERT ON audit_log
  FOR EACH ROW
  EXECUTE FUNCTION fn_audit_log_hash_chain();

CREATE OR REPLACE FUNCTION fn_block_audit_log_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  -- Allow cascading company teardown for ephemeral tests; forbid all direct row tampering.
  IF TG_OP = 'DELETE' AND NOT EXISTS (SELECT 1 FROM company WHERE id = OLD.company_id) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'audit_log is strictly append-only; % operations are prohibited.', TG_OP;
END;
$$;

DROP TRIGGER IF EXISTS trg_block_audit_log_mutation ON audit_log;
CREATE TRIGGER trg_block_audit_log_mutation
  BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW
  EXECUTE FUNCTION fn_block_audit_log_mutation();

-- Batched, resumable backfill for pre-existing audit_log rows (processes NULL row_hash in chunks)
DO $$
DECLARE
  co_rec RECORD;
  row_rec RECORD;
  v_prev text;
  v_hash text;
  v_batch_count integer;
  v_total integer := 0;
BEGIN
  ALTER TABLE audit_log DISABLE TRIGGER trg_block_audit_log_mutation;
  FOR co_rec IN
    SELECT DISTINCT company_id FROM audit_log WHERE row_hash IS NULL
  LOOP
    SELECT al.row_hash INTO v_prev
    FROM audit_log al
    WHERE al.company_id = co_rec.company_id
      AND al.row_hash IS NOT NULL
    ORDER BY al.created_at DESC, al.id DESC
    LIMIT 1;

    LOOP
      v_batch_count := 0;
      FOR row_rec IN
        SELECT id, company_id, user_id, action, entity_type, entity_id, changes
        FROM audit_log
        WHERE company_id = co_rec.company_id
          AND row_hash IS NULL
        ORDER BY created_at ASC, id ASC
        LIMIT 1000
      LOOP
        v_prev := COALESCE(v_prev, 'GENESIS');
        v_hash := fn_compute_audit_log_hash(
          v_prev,
          row_rec.id,
          row_rec.company_id,
          row_rec.user_id,
          row_rec.action,
          row_rec.entity_type,
          row_rec.entity_id,
          row_rec.changes
        );
        UPDATE audit_log
        SET prev_hash = v_prev,
            row_hash = v_hash
        WHERE id = row_rec.id;
        v_prev := v_hash;
        v_batch_count := v_batch_count + 1;
        v_total := v_total + 1;
      END LOOP;
      EXIT WHEN v_batch_count = 0;
    END LOOP;
  END LOOP;
  ALTER TABLE audit_log ENABLE TRIGGER trg_block_audit_log_mutation;
  IF v_total > 0 THEN
    RAISE NOTICE 'audit_log hash backfill completed % rows', v_total;
  END IF;
END $$;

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
    FROM audit_log
    WHERE company_id = p_company_id
    ORDER BY created_at ASC, id ASC
  LOOP
    v_count := v_count + 1;
    IF rec.prev_hash IS DISTINCT FROM v_expected_prev THEN
      RETURN QUERY SELECT false, v_count, rec.id, 'prev_hash mismatch (broken chain link)';
      RETURN;
    END IF;
    v_recomputed := fn_compute_audit_log_hash(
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

-- ============================================================================
-- 4. Voucher legal status transitions & immutability guard (S0-07 / I11)
-- ============================================================================
CREATE OR REPLACE FUNCTION fn_protect_posted_voucher()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status IN ('posted', 'reversed', 'amended', 'cancelled') THEN
      IF EXISTS (SELECT 1 FROM company WHERE id = OLD.company_id) THEN
        RAISE EXCEPTION 'Finalized voucher % (%) cannot be deleted; reverse it instead.', OLD.voucher_number, OLD.id;
      END IF;
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    -- Enforce legal status state machine strictly:
    --   draft -> draft | posted | cancelled
    --   posted -> posted | reversed | amended | cancelled
    --   reversed | amended | cancelled -> terminal (no status change allowed)
    IF NEW.status IS DISTINCT FROM OLD.status THEN
      IF OLD.status = 'draft' AND NEW.status IN ('posted', 'cancelled') THEN
        NULL;
      ELSIF OLD.status = 'posted' AND NEW.status IN ('reversed', 'amended', 'cancelled') THEN
        NULL;
      ELSE
        RAISE EXCEPTION 'Illegal voucher status transition (% -> %) on voucher %.', OLD.status, NEW.status, OLD.voucher_number;
      END IF;
    END IF;

    IF OLD.status IN ('posted', 'reversed', 'amended', 'cancelled') THEN
      IF NEW.company_id IS DISTINCT FROM OLD.company_id
         OR NEW.voucher_type IS DISTINCT FROM OLD.voucher_type
         OR NEW.voucher_number IS DISTINCT FROM OLD.voucher_number
         OR NEW.date IS DISTINCT FROM OLD.date
         OR NEW.total_amount IS DISTINCT FROM OLD.total_amount THEN
        RAISE EXCEPTION 'Core accounting fields on finalized voucher % cannot be edited; reverse or amend it instead.', OLD.voucher_number;
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION fn_protect_posted_stock_movement()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' AND NOT EXISTS (SELECT 1 FROM company WHERE id = OLD.company_id) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'stock_movement is append-only; % operations are prohibited (record a counter-movement instead).', TG_OP;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_posted_stock_movement ON stock_movement;
CREATE TRIGGER trg_protect_posted_stock_movement
  BEFORE UPDATE OR DELETE ON stock_movement
  FOR EACH ROW
  EXECUTE FUNCTION fn_protect_posted_stock_movement();

REVOKE UPDATE, DELETE ON TABLE "stock_movement" FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'report_reader') THEN
    REVOKE UPDATE, DELETE ON TABLE "stock_movement" FROM report_reader;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app') THEN
    REVOKE UPDATE, DELETE ON TABLE "stock_movement" FROM "app";
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'indisoftpro_app') THEN
    REVOKE UPDATE, DELETE ON TABLE "stock_movement" FROM "indisoftpro_app";
  END IF;
EXCEPTION
  WHEN insufficient_privilege THEN
    RAISE NOTICE 'stock_movement REVOKE requires manual DBA execution (see docs/release/MANUAL-DB-STEPS.md)';
END $$;

-- ============================================================================
-- 5. ENABLE + FORCE RLS + Policies on S0-07 exposed tables
-- ============================================================================
-- 5a. idempotency_key: scope strictly by company_id
ALTER TABLE "idempotency_key"
  ADD COLUMN IF NOT EXISTS "company_id" uuid
    DEFAULT NULLIF(current_setting('app.company_id', true), '')::uuid
    REFERENCES "company"("id") ON DELETE CASCADE;

UPDATE "idempotency_key"
SET "company_id" = split_part("key", ':', 1)::uuid
WHERE "company_id" IS NULL
  AND split_part("key", ':', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';

CREATE INDEX IF NOT EXISTS "idempotency_key_company_idx"
  ON "idempotency_key" ("company_id", "key");

ALTER TABLE "idempotency_key" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "idempotency_key" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "idempotency_key_tenant_isolation" ON "idempotency_key";
CREATE POLICY "idempotency_key_tenant_isolation" ON "idempotency_key"
  FOR ALL
  USING (
    "company_id" = NULLIF(current_setting('app.company_id', true), '')::uuid
  )
  WITH CHECK (
    "company_id" = NULLIF(current_setting('app.company_id', true), '')::uuid
  );

-- 5b. user_totp: strict owner user_id isolation
REVOKE ALL ON TABLE "user_totp" FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'report_reader') THEN
    REVOKE ALL ON TABLE "user_totp" FROM report_reader;
  END IF;
EXCEPTION
  WHEN insufficient_privilege THEN
    RAISE NOTICE 'user_totp REVOKE from report_reader requires manual DBA execution';
END $$;
ALTER TABLE "user_totp" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "user_totp" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "user_totp_owner_isolation" ON "user_totp";
CREATE POLICY "user_totp_owner_isolation" ON "user_totp"
  FOR ALL
  USING ("user_id" = NULLIF(current_setting('app.user_id', true), ''))
  WITH CHECK ("user_id" = NULLIF(current_setting('app.user_id', true), ''));

-- 5c. billing_promo_redemption: tenant/user scoped
ALTER TABLE "billing_promo_redemption" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "billing_promo_redemption" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "billing_promo_redemption_tenant_isolation" ON "billing_promo_redemption";
CREATE POLICY "billing_promo_redemption_tenant_isolation" ON "billing_promo_redemption"
  FOR ALL
  USING (
    "redeemed_by_company_id" = NULLIF(current_setting('app.company_id', true), '')::uuid
    OR (
      NULLIF(current_setting('app.user_id', true), '') IS NOT NULL
      AND "user_id" = current_setting('app.user_id', true)
    )
  )
  WITH CHECK (
    "redeemed_by_company_id" = NULLIF(current_setting('app.company_id', true), '')::uuid
    OR (
      NULLIF(current_setting('app.user_id', true), '') IS NOT NULL
      AND "user_id" = current_setting('app.user_id', true)
    )
  );

-- 5d. sandbox_token_cache: deny all access to app/report_reader; owner/service context only
REVOKE ALL ON TABLE "sandbox_token_cache" FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'report_reader') THEN
    REVOKE ALL ON TABLE "sandbox_token_cache" FROM report_reader;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app') THEN
    REVOKE ALL ON TABLE "sandbox_token_cache" FROM "app";
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'indisoftpro_app') THEN
    REVOKE ALL ON TABLE "sandbox_token_cache" FROM "indisoftpro_app";
  END IF;
EXCEPTION
  WHEN insufficient_privilege THEN
    RAISE NOTICE 'sandbox_token_cache REVOKE requires manual DBA execution';
END $$;
ALTER TABLE "sandbox_token_cache" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "sandbox_token_cache" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "sandbox_token_cache_service_only" ON "sandbox_token_cache";
CREATE POLICY "sandbox_token_cache_service_only" ON "sandbox_token_cache"
  FOR ALL
  USING (current_user NOT IN ('app', 'indisoftpro_app', 'report_reader'))
  WITH CHECK (current_user NOT IN ('app', 'indisoftpro_app', 'report_reader'));

-- ============================================================================
-- 6. DEC-08 Share Link Hashing, TTL, Revocation & Tenant Kill Switch
-- ============================================================================
ALTER TABLE "ai_report"
  ADD COLUMN IF NOT EXISTS "share_token_hash" text,
  ADD COLUMN IF NOT EXISTS "share_expires_at" timestamptz,
  ADD COLUMN IF NOT EXISTS "share_last_accessed_at" timestamptz,
  ADD COLUMN IF NOT EXISTS "share_revoked_at" timestamptz;

UPDATE "ai_report"
SET "share_token_hash" = encode(sha256(convert_to("share_token", 'UTF8')), 'hex'),
    "share_expires_at" = COALESCE("share_expires_at", "updated_at" + INTERVAL '30 days'),
    "share_token" = NULL
WHERE "share_token" IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "ai_report_share_token_hash_uidx"
  ON "ai_report" ("share_token_hash")
  WHERE "share_token_hash" IS NOT NULL;

ALTER TABLE "company_security_policy"
  ADD COLUMN IF NOT EXISTS "ai_share_links_enabled" boolean NOT NULL DEFAULT true;

CREATE OR REPLACE FUNCTION ai_share_lookup(token text)
RETURNS TABLE (company_id uuid, user_id text)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT r.company_id, r.user_id
  FROM ai_report r
  WHERE r.share_token_hash = token
    AND r.share_revoked_at IS NULL
    AND (r.share_expires_at IS NULL OR r.share_expires_at > NOW())
    AND COALESCE(
      (
        SELECT csp.ai_share_links_enabled
        FROM company_security_policy csp
        WHERE csp.company_id = r.company_id
        LIMIT 1
      ),
      true
    ) = true
  LIMIT 1;
$$;

-- ============================================================================
-- 7. REVOKE EXECUTE on EVERY SECURITY DEFINER function from PUBLIC & report_reader (S0-06/S0-07)
-- ============================================================================
DO $$
DECLARE
  fn_sig text;
  has_rr boolean;
BEGIN
  SELECT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'report_reader') INTO has_rr;
  FOR fn_sig IN
    SELECT p.oid::regprocedure::text
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname IN ('public', 'reporting')
      AND p.prosecdef = true
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', fn_sig);
    IF has_rr THEN
      BEGIN
        EXECUTE format('REVOKE ALL ON FUNCTION %s FROM report_reader', fn_sig);
      EXCEPTION
        WHEN insufficient_privilege THEN
          RAISE NOTICE 'REVOKE ON % FROM report_reader requires manual DBA execution', fn_sig;
      END;
    END IF;
  END LOOP;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app') THEN
    GRANT EXECUTE ON FUNCTION ai_share_lookup(text) TO "app";
  END IF;
END $$;

COMMIT;
