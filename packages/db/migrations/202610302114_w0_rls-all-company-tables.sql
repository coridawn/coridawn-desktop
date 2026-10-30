-- W0: close the tenancy hole.
--
-- 21 company-scoped tables (all of kernel, masters and inventory: account,
-- account_group, account_balance, voucher, voucher_line, numbering_sequence,
-- period_lock, unit, stock_*, price_list*, godown, cost_centre, currency_master,
-- voucher_type, bill_allocation, cost_centre_allocation, voucher_stock_line,
-- voucher_tax_line, account_opening_bill) were created by 0002/0014 with no row
-- level security at all, so a query on the `app` role could read every company.
--
-- Non-negotiable rule: every company table has RLS and every query runs inside
-- withTenantTx. This block is default-deny: no app.company_id context means no rows.
--
-- Idempotent, and it discovers tables from information_schema so re-running picks
-- up anything added since. Lanes adding a company_id table still ship their own
-- denial test; the rls-meta test asserts coverage dynamically.

DO $$
DECLARE
  t text;
BEGIN
  -- 1. Enable RLS + a tenant policy on every company_id table that lacks one.
  FOR t IN
    SELECT c.table_name
    FROM information_schema.columns c
    WHERE c.table_schema = 'public'
      AND c.column_name = 'company_id'
      AND NOT EXISTS (
        SELECT 1
        FROM pg_class p
        JOIN pg_namespace n ON n.oid = p.relnamespace
        WHERE n.nspname = 'public'
          AND p.relname = c.table_name
          AND p.relrowsecurity
      )
    ORDER BY c.table_name
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I
         USING (company_id::text = current_setting(''app.company_id'', true))
         WITH CHECK (company_id::text = current_setting(''app.company_id'', true))',
      t
    );
  END LOOP;

  -- 2. Tables that already had RLS may not have had FORCE; the owner must be
  --    subject to its own policies so a pooled connection cannot leak a tenant.
  FOR t IN
    SELECT p.relname
    FROM pg_class p
    JOIN pg_namespace n ON n.oid = p.relnamespace
    WHERE n.nspname = 'public'
      AND p.relkind = 'r'
      AND p.relrowsecurity
      AND NOT p.relforcerowsecurity
      AND EXISTS (
        SELECT 1 FROM information_schema.columns c
        WHERE c.table_schema = 'public'
          AND c.table_name = p.relname
          AND c.column_name = 'company_id'
      )
  LOOP
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
  END LOOP;

  -- 3. Lane tables created after 0005 must be reachable by the app role without
  --    a new GRANT migration each time.
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app') THEN
    ALTER DEFAULT PRIVILEGES IN SCHEMA public
      GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public
      GRANT USAGE, SELECT ON SEQUENCES TO app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO app;
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO app;
  END IF;
END $$;
