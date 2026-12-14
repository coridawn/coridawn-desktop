-- Additive, reversible migration for Pre-CA-Handover Polish:
-- 1. Master schema version invalidation on cpc_ai_rule_cache
-- 2. Tenant behavioral pattern memory (cpc_behavior_pattern) for Tier 1 zero-LLM suggestions
-- 3. Tenant daily AI suggestion call quota guardrail (cpc_ai_usage_daily)
-- 4. Unified causal event timeline (cpc_timeline_event) for zero-gap causal sequencing

ALTER TABLE cpc_ai_rule_cache
  ADD COLUMN IF NOT EXISTS master_schema_version text;

CREATE TABLE IF NOT EXISTS cpc_behavior_pattern (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  entity_scope text NOT NULL DEFAULT 'voucher_line',
  voucher_type text NOT NULL DEFAULT '*',
  party_account_id uuid,
  account_id uuid,
  stock_item_id uuid,
  stock_group_id uuid,
  keyword_token text NOT NULL DEFAULT '',
  suggested_field text NOT NULL CHECK (
    suggested_field IN (
      'cost_centre',
      'profit_centre',
      'split_template',
      'ledger',
      'godown',
      'stock_group',
      'uom',
      'payment_terms'
    )
  ),
  suggested_target_id text NOT NULL,
  suggested_label text NOT NULL,
  hit_count integer NOT NULL DEFAULT 1,
  override_count integer NOT NULL DEFAULT 0,
  last_used_at timestamp NOT NULL DEFAULT now(),
  created_at timestamp NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_cpc_behavior_pattern_key
  ON cpc_behavior_pattern (
    company_id,
    entity_scope,
    voucher_type,
    COALESCE(party_account_id, '00000000-0000-0000-0000-000000000000'::uuid),
    COALESCE(account_id, '00000000-0000-0000-0000-000000000000'::uuid),
    COALESCE(stock_group_id, '00000000-0000-0000-0000-000000000000'::uuid),
    keyword_token,
    suggested_field,
    suggested_target_id
  );

CREATE INDEX IF NOT EXISTS idx_cpc_behavior_pattern_lookup
  ON cpc_behavior_pattern (
    company_id,
    entity_scope,
    suggested_field,
    hit_count DESC,
    last_used_at DESC
  );

ALTER TABLE cpc_behavior_pattern ENABLE ROW LEVEL SECURITY;
ALTER TABLE cpc_behavior_pattern FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cpc_behavior_pattern_tenant_isolation ON cpc_behavior_pattern;
CREATE POLICY cpc_behavior_pattern_tenant_isolation ON cpc_behavior_pattern
  USING (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);

CREATE TABLE IF NOT EXISTS cpc_ai_usage_daily (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  usage_date date NOT NULL DEFAULT CURRENT_DATE,
  call_count integer NOT NULL DEFAULT 0,
  token_estimate integer NOT NULL DEFAULT 0,
  daily_call_limit integer NOT NULL DEFAULT 250,
  updated_at timestamp NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_cpc_ai_usage_daily_company_date
  ON cpc_ai_usage_daily (company_id, usage_date);

ALTER TABLE cpc_ai_usage_daily ENABLE ROW LEVEL SECURITY;
ALTER TABLE cpc_ai_usage_daily FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cpc_ai_usage_daily_tenant_isolation ON cpc_ai_usage_daily;
CREATE POLICY cpc_ai_usage_daily_tenant_isolation ON cpc_ai_usage_daily
  USING (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);

CREATE TABLE IF NOT EXISTS cpc_timeline_event (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  correlation_id text NOT NULL,
  causal_seq integer NOT NULL DEFAULT 100,
  event_type text NOT NULL,
  category text NOT NULL CHECK (
    category IN ('transaction', 'allocation', 'governance', 'budget', 'intelligence')
  ),
  event_at timestamp NOT NULL DEFAULT now(),
  event_date date,
  voucher_id uuid,
  cost_centre_id uuid,
  profit_centre_id uuid,
  summary text NOT NULL,
  pnl_impact_status text,
  entity_refs_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  diff_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  actor_id text,
  actor_type text NOT NULL DEFAULT 'user' CHECK (actor_type IN ('user', 'system', 'ai')),
  created_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cpc_timeline_company_feed
  ON cpc_timeline_event (company_id, event_at DESC, causal_seq ASC);

CREATE INDEX IF NOT EXISTS idx_cpc_timeline_cc_lookup
  ON cpc_timeline_event (company_id, cost_centre_id, event_at DESC)
  WHERE cost_centre_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_cpc_timeline_pc_lookup
  ON cpc_timeline_event (company_id, profit_centre_id, event_at DESC)
  WHERE profit_centre_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_cpc_timeline_voucher_lookup
  ON cpc_timeline_event (company_id, voucher_id, causal_seq ASC)
  WHERE voucher_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_cpc_timeline_correlation
  ON cpc_timeline_event (company_id, correlation_id, causal_seq ASC);

ALTER TABLE cpc_timeline_event ENABLE ROW LEVEL SECURITY;
ALTER TABLE cpc_timeline_event FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cpc_timeline_event_tenant_isolation ON cpc_timeline_event;
CREATE POLICY cpc_timeline_event_tenant_isolation ON cpc_timeline_event
  USING (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);
