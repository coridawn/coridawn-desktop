-- Fix grn_purchase_order RLS policy to match withTenantTx's app.company_id setting
-- and ensure non-BYPASSRLS `app` role has full CRUD grants.
DO $$
BEGIN
  IF to_regclass('public.grn_purchase_order') IS NOT NULL THEN
    ALTER TABLE grn_purchase_order ENABLE ROW LEVEL SECURITY;
    ALTER TABLE grn_purchase_order FORCE ROW LEVEL SECURITY;

    DROP POLICY IF EXISTS grn_purchase_order_tenant_isolation ON grn_purchase_order;
    DROP POLICY IF EXISTS tenant_isolation ON grn_purchase_order;

    CREATE POLICY tenant_isolation
      ON grn_purchase_order
      USING (company_id::text = current_setting('app.company_id', true))
      WITH CHECK (company_id::text = current_setting('app.company_id', true));

    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app') THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE grn_purchase_order TO "app";
    END IF;
  END IF;
END $$;
