-- WS-A & WS-B: Posted-voucher immutability triggers, company RBAC/maker-checker policy, and free TOTP 2FA storage.

-- 1. Protect posted/reversed/amended vouchers from silent tampering or deletion
CREATE OR REPLACE FUNCTION fn_protect_posted_voucher()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status IN ('posted', 'reversed', 'amended') THEN
      -- Allow ON DELETE CASCADE cleanup after parent company row is deleted; block direct deletion
      IF EXISTS (SELECT 1 FROM company WHERE id = OLD.company_id) THEN
        RAISE EXCEPTION 'Posted voucher % (%) cannot be deleted; reverse it instead.', OLD.voucher_number, OLD.id;
      END IF;
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.status IN ('posted', 'reversed', 'amended') THEN
    IF NEW.company_id IS DISTINCT FROM OLD.company_id
       OR NEW.voucher_type IS DISTINCT FROM OLD.voucher_type
       OR NEW.voucher_number IS DISTINCT FROM OLD.voucher_number
       OR NEW.date IS DISTINCT FROM OLD.date
       OR NEW.total_amount IS DISTINCT FROM OLD.total_amount THEN
      RAISE EXCEPTION 'Core accounting fields on posted voucher % cannot be edited; reverse or amend it instead.', OLD.voucher_number;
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

CREATE OR REPLACE FUNCTION fn_protect_posted_voucher_line()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_status text;
  v_company uuid;
  v_num text;
BEGIN
  SELECT status, company_id, voucher_number
    INTO v_status, v_company, v_num
    FROM voucher
   WHERE id = COALESCE(OLD.voucher_id, NEW.voucher_id);

  IF v_status IN ('posted', 'reversed', 'amended') THEN
    IF TG_OP = 'DELETE' AND NOT EXISTS (SELECT 1 FROM company WHERE id = v_company) THEN
      RETURN OLD;
    END IF;
    RAISE EXCEPTION 'Lines on finalized voucher % (%) are immutable.', v_num, v_status;
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_posted_voucher_line ON voucher_line;
CREATE TRIGGER trg_protect_posted_voucher_line
  BEFORE INSERT OR UPDATE OR DELETE ON voucher_line
  FOR EACH ROW
  EXECUTE FUNCTION fn_protect_posted_voucher_line();

-- 2. WS-B Free RFC 6238 TOTP 2FA factors per user
CREATE TABLE IF NOT EXISTS user_totp (
  user_id text PRIMARY KEY,
  secret_base32 text NOT NULL,
  enabled boolean NOT NULL DEFAULT false,
  backup_codes_hash jsonb NOT NULL DEFAULT '[]'::jsonb,
  verified_at timestamp,
  created_at timestamp NOT NULL DEFAULT NOW(),
  updated_at timestamp NOT NULL DEFAULT NOW()
);

-- 3. WS-B Per-company security, RBAC overrides, and Maker-Checker approval threshold
CREATE TABLE IF NOT EXISTS company_security_policy (
  company_id uuid PRIMARY KEY REFERENCES company(id) ON DELETE CASCADE,
  maker_checker_enabled boolean NOT NULL DEFAULT false,
  approval_threshold numeric(18, 2) NOT NULL DEFAULT 100000.00,
  role_overrides jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_by text,
  updated_at timestamp NOT NULL DEFAULT NOW()
);

ALTER TABLE company_security_policy ENABLE ROW LEVEL SECURITY;
ALTER TABLE company_security_policy FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS company_security_policy_tenant_isolation ON company_security_policy;
CREATE POLICY company_security_policy_tenant_isolation ON company_security_policy
  FOR ALL
  USING (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app') THEN
    EXECUTE 'GRANT SELECT, INSERT, UPDATE ON TABLE user_totp TO "app"';
    EXECUTE 'GRANT SELECT, INSERT, UPDATE ON TABLE company_security_policy TO "app"';
  END IF;
END
$$;
