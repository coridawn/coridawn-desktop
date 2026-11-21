-- Phase 3: Launch Plans (Starter, Growth, Pro, Scale), Setup/Trial/Grace/Locked Lifecycle,
-- Promo Abuse Guards, and Demo Scale Entitlements.

ALTER TABLE plan
  ADD COLUMN IF NOT EXISTS badge text,
  ADD COLUMN IF NOT EXISTS description text,
  ADD COLUMN IF NOT EXISTS promo_amount numeric(18, 2),
  ADD COLUMN IF NOT EXISTS sort_order integer NOT NULL DEFAULT 0;

ALTER TABLE subscription
  ADD COLUMN IF NOT EXISTS setup_ends_at timestamptz,
  ADD COLUMN IF NOT EXISTS locked_at timestamptz,
  ADD COLUMN IF NOT EXISTS cancelled_at timestamptz,
  ADD COLUMN IF NOT EXISTS promo_applied boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS promo_plan_name text,
  ADD COLUMN IF NOT EXISTS payment_method_fingerprint text,
  ADD COLUMN IF NOT EXISTS upi_vpa_hash text;

ALTER TABLE billing_invoice
  ADD COLUMN IF NOT EXISTS promo_applied boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS gstin text,
  ADD COLUMN IF NOT EXISTS plan_name text,
  ADD COLUMN IF NOT EXISTS payment_method text;

-- Platform-wide promo redemption deduplication across companies / users / cards / UPI / GSTINs.
CREATE TABLE IF NOT EXISTS billing_promo_redemption (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  redeemed_by_company_id uuid REFERENCES company(id) ON DELETE SET NULL,
  user_id text NOT NULL,
  plan_name text NOT NULL,
  payment_method_fingerprint text,
  upi_vpa_hash text,
  gstin text,
  promo_amount numeric(18, 2) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS billing_promo_redemption_fp_uidx
  ON billing_promo_redemption (payment_method_fingerprint)
  WHERE payment_method_fingerprint IS NOT NULL AND payment_method_fingerprint <> '';

CREATE UNIQUE INDEX IF NOT EXISTS billing_promo_redemption_upi_uidx
  ON billing_promo_redemption (upi_vpa_hash)
  WHERE upi_vpa_hash IS NOT NULL AND upi_vpa_hash <> '';

CREATE UNIQUE INDEX IF NOT EXISTS billing_promo_redemption_gstin_uidx
  ON billing_promo_redemption (UPPER(gstin))
  WHERE gstin IS NOT NULL AND gstin <> '';

-- Upsert canonical plans: starter, growth, pro, scale
INSERT INTO plan (name, display_name, badge, description, promo_amount, sort_order)
VALUES
  ('starter', 'Starter', NULL, 'Solo traders & micro-businesses: unlimited vouchers, GST returns & stock.', 20.00, 1),
  ('growth', 'Growth', NULL, 'Growing shops & distributors adding e-Invoicing, e-Way bills, banking & AI.', 99.00, 2),
  ('pro', 'Pro', 'Most popular', 'Multi-branch businesses with Cost/Profit Centres, Budgets, Approvals & Visual Reports.', 199.00, 3),
  ('scale', 'Scale', 'Full suite', 'Groups & CFO teams with Guarded SQL Report Studio, consolidation & priority exports.', 399.00, 4)
ON CONFLICT (name) DO UPDATE SET
  display_name = EXCLUDED.display_name,
  badge = EXCLUDED.badge,
  description = EXCLUDED.description,
  promo_amount = EXCLUDED.promo_amount,
  sort_order = EXCLUDED.sort_order,
  updated_at = now();

-- Re-point any legacy enterprise subscriptions to scale before removing legacy name
DO $$
DECLARE
  scale_id uuid;
  ent_id uuid;
BEGIN
  SELECT id INTO scale_id FROM plan WHERE name = 'scale' LIMIT 1;
  SELECT id INTO ent_id FROM plan WHERE name = 'enterprise' LIMIT 1;
  IF ent_id IS NOT NULL AND scale_id IS NOT NULL THEN
    UPDATE subscription SET plan_id = scale_id, updated_at = now() WHERE plan_id = ent_id;
    DELETE FROM plan WHERE id = ent_id;
  END IF;
END $$;

-- Refresh canonical monthly + annual (10x monthly) prices, limits & features
DELETE FROM plan_price WHERE plan_id IN (SELECT id FROM plan WHERE name IN ('starter', 'growth', 'pro', 'scale'));
INSERT INTO plan_price (plan_id, interval, amount, currency, is_tax_inclusive)
SELECT id, 'monthly',
  CASE name
    WHEN 'starter' THEN 299.00
    WHEN 'growth' THEN 799.00
    WHEN 'pro' THEN 1799.00
    ELSE 3999.00
  END,
  'INR', false
FROM plan WHERE name IN ('starter', 'growth', 'pro', 'scale')
UNION ALL
SELECT id, 'yearly',
  CASE name
    WHEN 'starter' THEN 2990.00
    WHEN 'growth' THEN 7990.00
    WHEN 'pro' THEN 17990.00
    ELSE 39990.00
  END,
  'INR', false
FROM plan WHERE name IN ('starter', 'growth', 'pro', 'scale');

DELETE FROM plan_limit WHERE plan_id IN (SELECT id FROM plan WHERE name IN ('starter', 'growth', 'pro', 'scale'));
INSERT INTO plan_limit (plan_id, key, value)
SELECT id, 'max_companies',
  CASE name WHEN 'starter' THEN 1 WHEN 'growth' THEN 2 WHEN 'pro' THEN 5 ELSE 15 END
FROM plan WHERE name IN ('starter', 'growth', 'pro', 'scale')
UNION ALL
SELECT id, 'max_users',
  CASE name WHEN 'starter' THEN 2 WHEN 'growth' THEN 5 WHEN 'pro' THEN 15 ELSE 50 END
FROM plan WHERE name IN ('starter', 'growth', 'pro', 'scale')
UNION ALL
SELECT id, 'free_ca_seats',
  CASE name WHEN 'starter' THEN 1 WHEN 'growth' THEN 1 WHEN 'pro' THEN 2 ELSE 5 END
FROM plan WHERE name IN ('starter', 'growth', 'pro', 'scale');

DELETE FROM plan_feature WHERE plan_id IN (SELECT id FROM plan WHERE name IN ('starter', 'growth', 'pro', 'scale'));
WITH feats(plan_name, key, enabled) AS (
  VALUES
    -- Starter
    ('starter', 'basic_accounting', true),
    ('starter', 'gst_reports', true),
    ('starter', 'stock_inventory', true),
    ('starter', 'einvoice', false),
    ('starter', 'ewaybill', false),
    ('starter', 'reminders', false),
    ('starter', 'ai_assistant', false),
    ('starter', 'bank_matching', false),
    ('starter', 'cost_centres', false),
    ('starter', 'profit_centres', false),
    ('starter', 'budgets', false),
    ('starter', 'cost_allocation', false),
    ('starter', 'multi_godown', false),
    ('starter', 'po_approvals', false),
    ('starter', 'recurring', false),
    ('starter', 'visual_report_studio', false),
    ('starter', 'ca_audit_export', false),
    ('starter', 'sql_report_studio', false),
    ('starter', 'multi_company_consolidated', false),
    ('starter', 'priority_audit_exports', false),
    -- Growth
    ('growth', 'basic_accounting', true),
    ('growth', 'gst_reports', true),
    ('growth', 'stock_inventory', true),
    ('growth', 'einvoice', true),
    ('growth', 'ewaybill', true),
    ('growth', 'reminders', true),
    ('growth', 'ai_assistant', true),
    ('growth', 'bank_matching', true),
    ('growth', 'cost_centres', false),
    ('growth', 'profit_centres', false),
    ('growth', 'budgets', false),
    ('growth', 'cost_allocation', false),
    ('growth', 'multi_godown', false),
    ('growth', 'po_approvals', false),
    ('growth', 'recurring', false),
    ('growth', 'visual_report_studio', false),
    ('growth', 'ca_audit_export', false),
    ('growth', 'sql_report_studio', false),
    ('growth', 'multi_company_consolidated', false),
    ('growth', 'priority_audit_exports', false),
    -- Pro
    ('pro', 'basic_accounting', true),
    ('pro', 'gst_reports', true),
    ('pro', 'stock_inventory', true),
    ('pro', 'einvoice', true),
    ('pro', 'ewaybill', true),
    ('pro', 'reminders', true),
    ('pro', 'ai_assistant', true),
    ('pro', 'bank_matching', true),
    ('pro', 'cost_centres', true),
    ('pro', 'profit_centres', true),
    ('pro', 'budgets', true),
    ('pro', 'cost_allocation', true),
    ('pro', 'multi_godown', true),
    ('pro', 'po_approvals', true),
    ('pro', 'recurring', true),
    ('pro', 'visual_report_studio', true),
    ('pro', 'ca_audit_export', true),
    ('pro', 'sql_report_studio', false),
    ('pro', 'multi_company_consolidated', false),
    ('pro', 'priority_audit_exports', false),
    -- Scale
    ('scale', 'basic_accounting', true),
    ('scale', 'gst_reports', true),
    ('scale', 'stock_inventory', true),
    ('scale', 'einvoice', true),
    ('scale', 'ewaybill', true),
    ('scale', 'reminders', true),
    ('scale', 'ai_assistant', true),
    ('scale', 'bank_matching', true),
    ('scale', 'cost_centres', true),
    ('scale', 'profit_centres', true),
    ('scale', 'budgets', true),
    ('scale', 'cost_allocation', true),
    ('scale', 'multi_godown', true),
    ('scale', 'po_approvals', true),
    ('scale', 'recurring', true),
    ('scale', 'visual_report_studio', true),
    ('scale', 'ca_audit_export', true),
    ('scale', 'sql_report_studio', true),
    ('scale', 'multi_company_consolidated', true),
    ('scale', 'priority_audit_exports', true)
)
INSERT INTO plan_feature (plan_id, key, enabled)
SELECT p.id, f.key, f.enabled
FROM feats f
JOIN plan p ON p.name = f.plan_name;

-- Ensure existing demo companies have an active Scale subscription row.
DO $$
DECLARE
  scale_id uuid;
  c_rec RECORD;
BEGIN
  SELECT id INTO scale_id FROM plan WHERE name = 'scale' LIMIT 1;
  IF scale_id IS NOT NULL THEN
    FOR c_rec IN SELECT id FROM company WHERE is_demo = true LOOP
      PERFORM set_config('app.company_id', c_rec.id::text, true);
      UPDATE subscription
      SET plan_id = scale_id,
          status = 'active',
          interval = 'yearly',
          current_period_start = COALESCE(current_period_start, now()),
          current_period_end = COALESCE(current_period_end, now() + interval '365 days'),
          updated_at = now()
      WHERE company_id = c_rec.id;

      IF NOT FOUND THEN
        INSERT INTO subscription (
          company_id, plan_id, interval, status,
          current_period_start, current_period_end
        ) VALUES (
          c_rec.id, scale_id, 'yearly', 'active',
          now(), now() + interval '365 days'
        );
      END IF;
    END LOOP;
  END IF;
END $$;
