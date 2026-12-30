# Lane A Schema & Wiring Requests (`feat/auth-billing-foundation`)

Assigned Backlog IDs: **P1-04**, **P6-05**
Owner: Lane A (Auth, Cross-Subdomain Sync, RBAC, Cashfree Billing & Maker-Checker)

> Per Parallel-Safety Law #1, Lane A did **not** edit `packages/db/migrations/**` or `packages/services/**`.
> The Coordinator should apply the additive, reversible migrations below during merge and wire the storage adapter interface exposed in `apps/app/src/features/billing/storage.ts`.

---

## 1. `billing_webhook_event` (Cashfree Idempotency & Audit Log)

```sql
CREATE TABLE IF NOT EXISTS billing_webhook_event (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  idempotency_key text NOT NULL UNIQUE,
  provider text NOT NULL DEFAULT 'cashfree',
  event_type text NOT NULL,
  provider_event_id text NOT NULL,
  order_id text,
  company_id uuid REFERENCES company(id) ON DELETE SET NULL,
  signature_verified boolean NOT NULL,
  payload_hash text NOT NULL,
  raw_payload text NOT NULL,
  status text NOT NULL CHECK (status IN ('received', 'processed', 'ignored', 'failed')),
  received_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_billing_webhook_event_company_received
  ON billing_webhook_event (company_id, received_at DESC);
CREATE INDEX IF NOT EXISTS idx_billing_webhook_event_order_id
  ON billing_webhook_event (order_id) WHERE order_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_billing_webhook_event_status
  ON billing_webhook_event (status);

ALTER TABLE billing_webhook_event ENABLE ROW LEVEL SECURITY;
ALTER TABLE billing_webhook_event FORCE ROW LEVEL SECURITY;

-- Service webhook ingest writes via scoped handler; tenant reads restricted to matching company_id
CREATE POLICY billing_webhook_event_tenant_read ON billing_webhook_event
  FOR SELECT
  USING (company_id = current_setting('app.company_id', true)::uuid);
```

---

## 2. `ai_credit_ledger` Billing Hooks (AI Boosters: ₹499 / 2,500 credits)

Wire `BillingWebhookStorageAdapter.appendCreditLedgerIntent()` to insert atomically into `ai_credit_ledger` with `UNIQUE (idempotency_key)` so duplicate Cashfree retries can never double-credit a tenant.

Recommended columns (if not yet present on `ai_credit_ledger`):

- `idempotency_key text NOT NULL UNIQUE`
- `company_id uuid NOT NULL REFERENCES company(id)`
- `source text NOT NULL CHECK (source IN ('cashfree_booster_purchase', 'subscription_grant', 'usage_debit', 'refund_adjustment'))`
- `credits_delta integer NOT NULL`
- `amount_inr numeric(18,2) NOT NULL DEFAULT '0.00'`
- `reference_id text NOT NULL`
- `tier_id text`
- `created_at timestamptz NOT NULL DEFAULT now()`

Ensure:

```sql
ALTER TABLE ai_credit_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_credit_ledger FORCE ROW LEVEL SECURITY;

CREATE POLICY ai_credit_ledger_tenant_isolation ON ai_credit_ledger
  USING (company_id = current_setting('app.company_id', true)::uuid)
  WITH CHECK (company_id = current_setting('app.company_id', true)::uuid);
```

---

## 3. `approval_policy` (P6-05 Maker-Checker Rules)

```sql
CREATE TABLE IF NOT EXISTS approval_policy (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  name text NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  priority integer NOT NULL DEFAULT 0,
  voucher_types jsonb,
  min_amount_inr numeric(18,2),
  backdated_days_threshold integer,
  require_on_credit_debit_notes boolean NOT NULL DEFAULT false,
  require_on_bank_or_cashfree_payments boolean NOT NULL DEFAULT false,
  steps jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_approval_policy_company_enabled
  ON approval_policy (company_id, enabled, priority DESC);

ALTER TABLE approval_policy ENABLE ROW LEVEL SECURITY;
ALTER TABLE approval_policy FORCE ROW LEVEL SECURITY;

CREATE POLICY approval_policy_tenant_isolation ON approval_policy
  USING (company_id = current_setting('app.company_id', true)::uuid)
  WITH CHECK (company_id = current_setting('app.company_id', true)::uuid);
```

---

## 4. `approval_request` (P6-05 Approval Inbox State Machine)

```sql
CREATE TABLE IF NOT EXISTS approval_request (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  voucher_id uuid NOT NULL,
  voucher_type text NOT NULL,
  amount_inr numeric(18,2) NOT NULL,
  maker_user_id text NOT NULL,
  status text NOT NULL CHECK (status IN ('pending', 'approved', 'rejected', 'changes_requested', 'escalated')),
  current_level integer NOT NULL DEFAULT 1,
  steps jsonb NOT NULL,
  matched_policy_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  reasons jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_approval_request_company_status
  ON approval_request (company_id, status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_approval_request_voucher
  ON approval_request (company_id, voucher_id);

ALTER TABLE approval_request ENABLE ROW LEVEL SECURITY;
ALTER TABLE approval_request FORCE ROW LEVEL SECURITY;

CREATE POLICY approval_request_tenant_isolation ON approval_request
  USING (company_id = current_setting('app.company_id', true)::uuid)
  WITH CHECK (company_id = current_setting('app.company_id', true)::uuid);
```

---

## 5. `approval_action_log` (P6-05 Immutable Audit Trail)

```sql
CREATE TABLE IF NOT EXISTS approval_action_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id text NOT NULL UNIQUE,
  company_id uuid NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  request_id uuid NOT NULL REFERENCES approval_request(id) ON DELETE RESTRICT,
  voucher_id uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('approve', 'reject', 'request_changes', 'escalate')),
  from_status text NOT NULL,
  to_status text NOT NULL,
  level integer NOT NULL,
  actor_user_id text NOT NULL,
  actor_role text NOT NULL,
  maker_user_id text NOT NULL,
  comment text,
  payload_hash text NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_approval_action_log_company_request
  ON approval_action_log (company_id, request_id, occurred_at ASC);

ALTER TABLE approval_action_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE approval_action_log FORCE ROW LEVEL SECURITY;

CREATE POLICY approval_action_log_tenant_read ON approval_action_log
  FOR SELECT
  USING (company_id = current_setting('app.company_id', true)::uuid);

CREATE POLICY approval_action_log_tenant_insert ON approval_action_log
  FOR INSERT
  WITH CHECK (company_id = current_setting('app.company_id', true)::uuid);
-- Intentionally NO UPDATE or DELETE policy (append-only immutable log).
```

---

## Wiring Notes for Coordinator

1. Implement `BillingWebhookStorageAdapter` (`apps/app/src/features/billing/storage.ts`) backed by Drizzle (`billing_webhook_event`, `ai_credit_ledger`, `subscription`) and pass it to `createCashfreeWebhookHandler({ storage })` in `apps/app/src/app/api/webhooks/cashfree/route.ts`.
2. Ensure `apps/app/src/lib/tenant-gate.ts` optionally adopts `assertRolePermission` / `RbacForbiddenError` from `@coridawn/auth/rbac` to unify the 4 canonical roles (`owner`, `accountant`, `staff`, `external_ca`).
3. Note on `apps/app/src/app/api/billing/webhook/cashfree/route.ts`: existing route delegates to `@coridawn/services` and remains untouched to avoid cross-lane breakage.
