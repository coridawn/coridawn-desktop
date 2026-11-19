-- v11 Phase 6: PO Approval Workflow & Configurable Release Strategy (S8)

CREATE TABLE IF NOT EXISTS po_release_strategy (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT 'Default PO Release Strategy',
  is_active BOOLEAN NOT NULL DEFAULT true,
  allow_self_approval BOOLEAN NOT NULL DEFAULT false,
  active_version INTEGER NOT NULL DEFAULT 1,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_po_release_strategy_company UNIQUE (company_id)
);

CREATE TABLE IF NOT EXISTS po_release_strategy_version (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  strategy_id UUID NOT NULL REFERENCES po_release_strategy(id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  slabs_json JSONB NOT NULL,
  allow_self_approval BOOLEAN NOT NULL DEFAULT false,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_po_release_strategy_version UNIQUE (strategy_id, version)
);

ALTER TABLE purchase_order
  ADD COLUMN IF NOT EXISTS release_strategy_version_id UUID REFERENCES po_release_strategy_version(id);

ALTER TABLE purchase_order
  ADD COLUMN IF NOT EXISTS current_approval_step INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS purchase_order_revision (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  purchase_order_id UUID NOT NULL REFERENCES purchase_order(id) ON DELETE CASCADE,
  revision_no INTEGER NOT NULL,
  snapshot_json JSONB NOT NULL,
  diff_json JSONB NOT NULL,
  edited_by TEXT NOT NULL,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_po_revision_no UNIQUE (purchase_order_id, revision_no)
);

CREATE TABLE IF NOT EXISTS purchase_order_approval (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  purchase_order_id UUID NOT NULL REFERENCES purchase_order(id) ON DELETE CASCADE,
  strategy_version_id UUID REFERENCES po_release_strategy_version(id),
  step_order INTEGER NOT NULL,
  step_label TEXT NOT NULL,
  approver_role TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'returned', 'cancelled', 'skipped')),
  acted_by TEXT,
  acted_at TIMESTAMPTZ,
  comment TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS purchase_order_approval_event (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  purchase_order_id UUID NOT NULL REFERENCES purchase_order(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  step_order INTEGER,
  actor_user_id TEXT NOT NULL,
  comment TEXT,
  metadata_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_po_approval_company_po
  ON purchase_order_approval (company_id, purchase_order_id, step_order);

CREATE INDEX IF NOT EXISTS idx_po_approval_event_company_po
  ON purchase_order_approval_event (company_id, purchase_order_id, created_at);

-- Enable and force RLS on all new Phase 6 tables
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'po_release_strategy',
    'po_release_strategy_version',
    'purchase_order_revision',
    'purchase_order_approval',
    'purchase_order_approval_event'
  ]
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies WHERE tablename = tbl AND policyname = tbl || '_tenant_isolation'
    ) THEN
      EXECUTE format(
        'CREATE POLICY %I ON %I USING (company_id = current_setting(''app.company_id'', true)::uuid) WITH CHECK (company_id = current_setting(''app.company_id'', true)::uuid)',
        tbl || '_tenant_isolation',
        tbl
      );
    END IF;
  END LOOP;
END $$;
