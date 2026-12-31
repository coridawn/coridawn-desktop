-- Phase 2 Transparent Annual Pricing Sync (Additive & Idempotent)
-- Aligns database `plan` badges and `plan_price` rows to canonical annual-first pricing:
-- Starter ₹99/mo (₹1,188/yr), Growth ₹249/mo (₹2,988/yr, Most popular),
-- Pro ₹499/mo (₹5,988/yr), Scale ₹999/mo (₹11,988/yr). Eliminates intro promo amounts.

UPDATE plan
SET
  badge = CASE name
    WHEN 'growth' THEN 'Most popular'
    WHEN 'scale' THEN 'Full suite'
    ELSE NULL
  END,
  promo_amount = NULL,
  updated_at = NOW()
WHERE name IN ('starter', 'growth', 'pro', 'scale');

DELETE FROM plan_price
WHERE plan_id IN (SELECT id FROM plan WHERE name IN ('starter', 'growth', 'pro', 'scale'));

INSERT INTO plan_price (plan_id, interval, amount, currency, is_tax_inclusive)
SELECT id, 'monthly',
  CASE name
    WHEN 'starter' THEN 99.00
    WHEN 'growth' THEN 249.00
    WHEN 'pro' THEN 499.00
    ELSE 999.00
  END,
  'INR', false
FROM plan WHERE name IN ('starter', 'growth', 'pro', 'scale')
UNION ALL
SELECT id, 'yearly',
  CASE name
    WHEN 'starter' THEN 1188.00
    WHEN 'growth' THEN 2988.00
    WHEN 'pro' THEN 5988.00
    ELSE 11988.00
  END,
  'INR', false
FROM plan WHERE name IN ('starter', 'growth', 'pro', 'scale');
