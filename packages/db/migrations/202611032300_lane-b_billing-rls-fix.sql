-- Fix RLS on billing tables
ALTER TABLE IF EXISTS subscription ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS subscription FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS subscription_tenant_isolation ON subscription;
CREATE POLICY subscription_tenant_isolation ON subscription
  FOR ALL
  USING (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);

ALTER TABLE IF EXISTS billing_invoice ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS billing_invoice FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS billing_invoice_tenant_isolation ON billing_invoice;
CREATE POLICY billing_invoice_tenant_isolation ON billing_invoice
  FOR ALL
  USING (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);
