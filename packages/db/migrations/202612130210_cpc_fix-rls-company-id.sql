-- Fix tenant RLS policies on all Wave 1 & Wave 2 CPC tables to use app.company_id
-- (matching Coridawn's standard withTenantTx GUC parameter).
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'cpc_derivation_rule',
    'cpc_ai_rule_cache',
    'cc_pc_master_version',
    'cc_pc_master_audit_log',
    'cpc_alt_hierarchy',
    'cpc_alt_hierarchy_node',
    'cpc_custom_attribute_def',
    'cost_category_group_rule',
    'inter_pc_transfer_rule',
    'cpc_activity_type',
    'cpc_activity_output',
    'cpc_internal_order',
    'cpc_internal_order_settlement',
    'cpc_rule'
  ]
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I', tbl || '_tenant_isolation', tbl);
    EXECUTE format(
      'CREATE POLICY %I ON %I USING (company_id = NULLIF(current_setting(''app.company_id'', true), '''')::uuid) WITH CHECK (company_id = NULLIF(current_setting(''app.company_id'', true), '''')::uuid)',
      tbl || '_tenant_isolation',
      tbl
    );
  END LOOP;
END $$;
