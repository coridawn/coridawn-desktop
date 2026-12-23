# Lane B Additive DB Migration Requests (AI Capture, Cost Router & Playbooks)

Per Parallel-Safety Rule #1, Lane B did **not** modify `packages/db/migrations/**`.
Please add the following additive, reversible migrations with `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY` using the standard Coridawn tenant isolation policy (`company_id = current_setting('app.current_company_id', true)::uuid`).

---

## 1. `user_action_preferences` (P7-01 Adaptive Action Ranker)

Stores per-user, per-company action usage frequency, recency, and pin state to drive habit-based action ranking across roles (`billing_clerk`, `warehouse_staff`, `accountant`, `founder`, `member`).

```sql
CREATE TABLE IF NOT EXISTS user_action_preferences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  user_id text NOT NULL,
  action_id text NOT NULL,
  context_route text NOT NULL DEFAULT '/',
  role_key text NOT NULL DEFAULT 'member',
  usage_count integer NOT NULL DEFAULT 0 CHECK (usage_count >= 0),
  pinned boolean NOT NULL DEFAULT false,
  last_used_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, user_id, action_id, context_route)
);

CREATE INDEX IF NOT EXISTS idx_user_action_prefs_lookup
  ON user_action_preferences (company_id, user_id, context_route, last_used_at DESC);

ALTER TABLE user_action_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_action_preferences FORCE ROW LEVEL SECURITY;

CREATE POLICY user_action_prefs_tenant_isolation
  ON user_action_preferences
  USING (company_id = current_setting('app.current_company_id', true)::uuid)
  WITH CHECK (company_id = current_setting('app.current_company_id', true)::uuid);
```

---

## 2. `ai_credit_ledger` (P7-03 4-Tier Cost Router & Atomic Credit Guard)

Append-only tenant credit ledger recording grants, atomic `debit_reservation` entries, settlements, and refunds with idempotency protection. Credits and INR cost estimates use exact `numeric(18,4)` (no floats).

```sql
CREATE TABLE IF NOT EXISTS ai_credit_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  idempotency_key text NOT NULL,
  entry_type text NOT NULL CHECK (
    entry_type IN ('grant', 'debit_reservation', 'debit_settlement', 'refund')
  ),
  tier smallint NOT NULL CHECK (tier BETWEEN 0 AND 3),
  model_id text NOT NULL,
  amount_credits numeric(18,4) NOT NULL,
  estimated_cost_inr numeric(18,4) NOT NULL DEFAULT 0.0000,
  reference_type text,
  reference_id text,
  reason text,
  created_by_user_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_ai_credit_ledger_company_created
  ON ai_credit_ledger (company_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ai_credit_ledger_tier
  ON ai_credit_ledger (company_id, tier, entry_type);

ALTER TABLE ai_credit_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_credit_ledger FORCE ROW LEVEL SECURITY;

CREATE POLICY ai_credit_ledger_tenant_isolation
  ON ai_credit_ledger
  USING (company_id = current_setting('app.current_company_id', true)::uuid)
  WITH CHECK (company_id = current_setting('app.current_company_id', true)::uuid);
```

---

## 3. `erp_playbook_rule` (P7-04 No-Code ERP Playbook Engine)

Stores tenant-configurable `Trigger -> Condition -> Draft Action` rules. Playbooks are strictly prohibited from auto-posting (`auto_post_allowed` is constrained to `false`).

```sql
CREATE TABLE IF NOT EXISTS erp_playbook_rule (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  rule_key text NOT NULL,
  name text NOT NULL,
  description text,
  enabled boolean NOT NULL DEFAULT true,
  trigger_event text NOT NULL CHECK (
    trigger_event IN (
      'inventory.low_stock',
      'payable.msme_aging',
      'settlement.cashfree_received',
      'voucher.draft_created',
      'custom.event'
    )
  ),
  conditions_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  action_kind text NOT NULL CHECK (
    action_kind IN (
      'purchase_order_draft',
      'msme_43bh_warning_draft',
      'receipt_voucher_draft',
      'payment_reminder_draft',
      'journal_review_draft'
    )
  ),
  action_title_template text NOT NULL,
  target_route text NOT NULL,
  severity text NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warning', 'critical')),
  auto_post_allowed boolean NOT NULL DEFAULT false CHECK (auto_post_allowed = false),
  created_by_user_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, rule_key)
);

CREATE INDEX IF NOT EXISTS idx_erp_playbook_rule_trigger
  ON erp_playbook_rule (company_id, trigger_event, enabled);

ALTER TABLE erp_playbook_rule ENABLE ROW LEVEL SECURITY;
ALTER TABLE erp_playbook_rule FORCE ROW LEVEL SECURITY;

CREATE POLICY erp_playbook_rule_tenant_isolation
  ON erp_playbook_rule
  USING (company_id = current_setting('app.current_company_id', true)::uuid)
  WITH CHECK (company_id = current_setting('app.current_company_id', true)::uuid);
```
