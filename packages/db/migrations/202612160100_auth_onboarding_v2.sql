-- Auth & Split-Canvas Onboarding v2 + Free Plan Integration
-- Additive, idempotent migration:
-- 1. Create `onboarding_drafts` with RLS + FORCE RLS + indexes
-- 2. Add `user.primary_role` and `user.onboarding_completed_at`
-- 3. Add `company.industry_tags`, `company.ai_presets`, `company.enable_batches`, `company.enable_serial_numbers`
-- 4. Upsert `free` tier in `plan`, `plan_price`, `plan_limit`, `plan_feature`

CREATE TABLE IF NOT EXISTS onboarding_drafts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  mode text NOT NULL DEFAULT 'initial',
  current_step integer NOT NULL DEFAULT 1,
  role_intent text,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  ai_tailor_result jsonb,
  selected_plan text,
  billing_interval text NOT NULL DEFAULT 'monthly',
  checkout_subscription_id text,
  checkout_status text,
  completed_company_id uuid,
  completed_at timestamptz,
  expires_at timestamptz NOT NULL DEFAULT (NOW() + INTERVAL '7 days'),
  created_at timestamptz NOT NULL DEFAULT NOW(),
  updated_at timestamptz NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_onboarding_drafts_user_active
  ON onboarding_drafts (user_id, mode, updated_at DESC)
  WHERE completed_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_onboarding_drafts_expires
  ON onboarding_drafts (expires_at)
  WHERE completed_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_onboarding_drafts_checkout_sub
  ON onboarding_drafts (checkout_subscription_id)
  WHERE checkout_subscription_id IS NOT NULL;

ALTER TABLE onboarding_drafts ENABLE ROW LEVEL SECURITY;
ALTER TABLE onboarding_drafts FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS onboarding_drafts_user ON onboarding_drafts;
CREATE POLICY onboarding_drafts_user ON onboarding_drafts
  FOR ALL USING (
    current_setting('app.user_id', true) IS NOT NULL
    AND user_id = current_setting('app.user_id', true)
  );

DO $$
DECLARE
  app_role text;
BEGIN
  FOREACH app_role IN ARRAY ARRAY['app', 'indisoftpro_app']
  LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = app_role) THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON onboarding_drafts TO %I', app_role);
    END IF;
  END LOOP;
END $$;

ALTER TABLE "user"
  ADD COLUMN IF NOT EXISTS primary_role text,
  ADD COLUMN IF NOT EXISTS onboarding_completed_at timestamptz;

ALTER TABLE company
  ADD COLUMN IF NOT EXISTS industry_tags jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS ai_presets jsonb,
  ADD COLUMN IF NOT EXISTS enable_batches boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS enable_serial_numbers boolean NOT NULL DEFAULT false;

-- Register canonical Free tier alongside starter/growth/pro/scale
INSERT INTO plan (name, display_name, badge, description, promo_amount, sort_order)
VALUES (
  'free',
  'Free',
  NULL,
  'Core GST accounting, invoicing & stock ledger for single-company Indian businesses.',
  0.00,
  0
)
ON CONFLICT (name) DO UPDATE SET
  display_name = EXCLUDED.display_name,
  description = EXCLUDED.description,
  promo_amount = EXCLUDED.promo_amount,
  sort_order = EXCLUDED.sort_order,
  updated_at = NOW();

DELETE FROM plan_price WHERE plan_id IN (SELECT id FROM plan WHERE name = 'free');
INSERT INTO plan_price (plan_id, interval, amount, currency, is_tax_inclusive)
SELECT id, 'monthly', 0.00, 'INR', false FROM plan WHERE name = 'free'
UNION ALL
SELECT id, 'yearly', 0.00, 'INR', false FROM plan WHERE name = 'free';

DELETE FROM plan_limit WHERE plan_id IN (SELECT id FROM plan WHERE name = 'free');
INSERT INTO plan_limit (plan_id, key, value)
SELECT id, 'max_companies', 1 FROM plan WHERE name = 'free'
UNION ALL
SELECT id, 'max_users', 1 FROM plan WHERE name = 'free'
UNION ALL
SELECT id, 'free_ca_seats', 1 FROM plan WHERE name = 'free';

DELETE FROM plan_feature WHERE plan_id IN (SELECT id FROM plan WHERE name = 'free');
WITH free_feats(key, enabled) AS (
  VALUES
    ('basic_accounting', true),
    ('gst_reports', true),
    ('stock_inventory', true),
    ('billwise_core', true),
    ('voice_call', true),
    ('einvoice', false),
    ('ewaybill', false),
    ('reminders', false),
    ('ai_assistant', false),
    ('bank_matching', false),
    ('cost_centres', false),
    ('profit_centres', false),
    ('budgets', false),
    ('cost_allocation', false),
    ('multi_godown', false),
    ('po_approvals', false),
    ('recurring', false),
    ('visual_report_studio', false),
    ('ca_audit_export', false),
    ('sql_report_studio', false),
    ('multi_company_consolidated', false),
    ('priority_audit_exports', false)
)
INSERT INTO plan_feature (plan_id, key, enabled)
SELECT p.id, f.key, f.enabled
FROM free_feats f
JOIN plan p ON p.name = 'free';
