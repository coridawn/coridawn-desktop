-- Bridge v2 Phase B2: Sync Settings, Sync Jobs, Staging Batches/Items, Entity Map & Transient Chunks
-- All company-scoped tables enforce ENABLE + FORCE ROW LEVEL SECURITY and GRANT ... TO app.

CREATE TABLE IF NOT EXISTS public.bridge_company_settings (
  company_id uuid PRIMARY KEY REFERENCES public.company(id) ON DELETE CASCADE,
  approval_mode text NOT NULL DEFAULT 'manual'
    CHECK (approval_mode IN ('manual', 'auto_valid', 'auto_per_entity')),
  auto_approve_value_cap numeric(18,2) NOT NULL DEFAULT 1000000.00
    CHECK (auto_approve_value_cap >= 0),
  entity_rules jsonb NOT NULL DEFAULT '{}'::jsonb,
  initial_import_max_mb integer NOT NULL DEFAULT 50
    CHECK (initial_import_max_mb BETWEEN 1 AND 500),
  poll_interval_seconds integer NOT NULL DEFAULT 60
    CHECK (poll_interval_seconds BETWEEN 60 AND 3600),
  quiet_hours_start text,
  quiet_hours_end text,
  writeback_enabled boolean NOT NULL DEFAULT false,
  entitlement_bypass boolean NOT NULL DEFAULT false,
  updated_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.bridge_sync_job (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.company(id) ON DELETE CASCADE,
  device_id uuid REFERENCES public.bridge_device(id) ON DELETE SET NULL,
  kind text NOT NULL
    CHECK (kind IN ('initial', 'incremental', 'file_upload', 'reconcile_deletes')),
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'claimed', 'uploading', 'validating', 'staged', 'committed', 'failed', 'cancelled')),
  from_date date,
  to_date date,
  cursor_before bigint,
  cursor_after bigint,
  total_bytes bigint NOT NULL DEFAULT 0,
  chunks_received integer NOT NULL DEFAULT 0,
  claimed_at timestamptz,
  completed_at timestamptz,
  last_error text,
  requested_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_bridge_sync_job_company_status_created
  ON public.bridge_sync_job (company_id, status, created_at);

CREATE INDEX IF NOT EXISTS idx_bridge_sync_job_device_status
  ON public.bridge_sync_job (device_id, status);

CREATE TABLE IF NOT EXISTS public.bridge_sync_batch (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.company(id) ON DELETE CASCADE,
  job_id uuid NOT NULL REFERENCES public.bridge_sync_job(id) ON DELETE CASCADE,
  import_job_id uuid REFERENCES public.import_job(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'validating'
    CHECK (status IN ('validating', 'needs_fixes', 'ready_for_approval', 'approving', 'committed', 'undone', 'failed', 'superseded')),
  approval_mode_applied text NOT NULL DEFAULT 'manual',
  total_items integer NOT NULL DEFAULT 0,
  valid_items integer NOT NULL DEFAULT 0,
  quarantined_items integer NOT NULL DEFAULT 0,
  noop_items integer NOT NULL DEFAULT 0,
  conflict_items integer NOT NULL DEFAULT 0,
  total_voucher_value numeric(18,2) NOT NULL DEFAULT 0.00,
  opening_difference numeric(18,2) NOT NULL DEFAULT 0.00,
  summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  approved_by text,
  approved_at timestamptz,
  undone_by text,
  undone_at timestamptz,
  undo_reason text,
  raw_purged_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_bridge_sync_batch_company_created
  ON public.bridge_sync_batch (company_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_bridge_sync_batch_job
  ON public.bridge_sync_batch (job_id);

CREATE INDEX IF NOT EXISTS idx_bridge_sync_batch_import_job
  ON public.bridge_sync_batch (import_job_id);

CREATE TABLE IF NOT EXISTS public.bridge_sync_item (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.company(id) ON DELETE CASCADE,
  batch_id uuid NOT NULL REFERENCES public.bridge_sync_batch(id) ON DELETE CASCADE,
  entity_type text NOT NULL,
  tally_guid text NOT NULL,
  tally_alter_id bigint,
  source_name text NOT NULL,
  operation text NOT NULL
    CHECK (operation IN ('create', 'update', 'cancel', 'delete', 'noop')),
  validation_status text NOT NULL DEFAULT 'valid'
    CHECK (validation_status IN ('valid', 'invalid', 'conflict', 'noop')),
  reason_code text,
  reason_detail text,
  suggested_fix jsonb,
  resolution text NOT NULL DEFAULT 'pending'
    CHECK (resolution IN ('pending', 'use_tally', 'keep_coridawn', 'manual_override', 'approved', 'undone')),
  amount numeric(18,2) NOT NULL DEFAULT 0.00,
  payload_hash text NOT NULL,
  staged_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  diff_summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  kernel_entity_id uuid,
  reversal_voucher_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_bridge_sync_item_batch_status
  ON public.bridge_sync_item (batch_id, validation_status);

CREATE INDEX IF NOT EXISTS idx_bridge_sync_item_company_guid
  ON public.bridge_sync_item (company_id, tally_guid);

CREATE INDEX IF NOT EXISTS idx_bridge_sync_item_company_created
  ON public.bridge_sync_item (company_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.bridge_entity_map (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.company(id) ON DELETE CASCADE,
  entity_type text NOT NULL,
  tally_guid text NOT NULL,
  tally_alter_id bigint NOT NULL DEFAULT 0,
  tally_remote_id text,
  coridawn_id uuid NOT NULL,
  last_payload_hash text NOT NULL,
  last_coridawn_updated_at timestamptz,
  last_synced_at timestamptz NOT NULL DEFAULT now(),
  is_deleted_in_tally boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, entity_type, tally_guid)
);

CREATE INDEX IF NOT EXISTS idx_bridge_entity_map_company_coridawn
  ON public.bridge_entity_map (company_id, coridawn_id);

CREATE TABLE IF NOT EXISTS public.bridge_sync_artifact (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.company(id) ON DELETE CASCADE,
  job_id uuid NOT NULL REFERENCES public.bridge_sync_job(id) ON DELETE CASCADE,
  entity text NOT NULL,
  chunk_index integer NOT NULL,
  content_sha256 text NOT NULL,
  byte_length integer NOT NULL CHECK (byte_length >= 0),
  encoding text NOT NULL DEFAULT 'utf8'
    CHECK (encoding IN ('utf8', 'gzip+utf8', 'gzip+aes-256-gcm')),
  payload_bytes bytea NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (job_id, entity, chunk_index)
);

CREATE INDEX IF NOT EXISTS idx_bridge_sync_artifact_company_job
  ON public.bridge_sync_artifact (company_id, job_id);

CREATE INDEX IF NOT EXISTS idx_bridge_sync_artifact_expires
  ON public.bridge_sync_artifact (expires_at);

ALTER TABLE public.bridge_company_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bridge_company_settings FORCE ROW LEVEL SECURITY;

ALTER TABLE public.bridge_sync_job ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bridge_sync_job FORCE ROW LEVEL SECURITY;

ALTER TABLE public.bridge_sync_batch ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bridge_sync_batch FORCE ROW LEVEL SECURITY;

ALTER TABLE public.bridge_sync_item ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bridge_sync_item FORCE ROW LEVEL SECURITY;

ALTER TABLE public.bridge_entity_map ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bridge_entity_map FORCE ROW LEVEL SECURITY;

ALTER TABLE public.bridge_sync_artifact ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bridge_sync_artifact FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation ON public.bridge_company_settings;
CREATE POLICY tenant_isolation ON public.bridge_company_settings
  FOR ALL
  USING (company_id::text = current_setting('app.company_id', true))
  WITH CHECK (company_id::text = current_setting('app.company_id', true));

DROP POLICY IF EXISTS tenant_isolation ON public.bridge_sync_job;
CREATE POLICY tenant_isolation ON public.bridge_sync_job
  FOR ALL
  USING (company_id::text = current_setting('app.company_id', true))
  WITH CHECK (company_id::text = current_setting('app.company_id', true));

DROP POLICY IF EXISTS tenant_isolation ON public.bridge_sync_batch;
CREATE POLICY tenant_isolation ON public.bridge_sync_batch
  FOR ALL
  USING (company_id::text = current_setting('app.company_id', true))
  WITH CHECK (company_id::text = current_setting('app.company_id', true));

DROP POLICY IF EXISTS tenant_isolation ON public.bridge_sync_item;
CREATE POLICY tenant_isolation ON public.bridge_sync_item
  FOR ALL
  USING (company_id::text = current_setting('app.company_id', true))
  WITH CHECK (company_id::text = current_setting('app.company_id', true));

DROP POLICY IF EXISTS tenant_isolation ON public.bridge_entity_map;
CREATE POLICY tenant_isolation ON public.bridge_entity_map
  FOR ALL
  USING (company_id::text = current_setting('app.company_id', true))
  WITH CHECK (company_id::text = current_setting('app.company_id', true));

DROP POLICY IF EXISTS tenant_isolation ON public.bridge_sync_artifact;
CREATE POLICY tenant_isolation ON public.bridge_sync_artifact
  FOR ALL
  USING (company_id::text = current_setting('app.company_id', true))
  WITH CHECK (company_id::text = current_setting('app.company_id', true));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.bridge_company_settings TO app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.bridge_sync_job TO app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.bridge_sync_batch TO app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.bridge_sync_item TO app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.bridge_entity_map TO app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.bridge_sync_artifact TO app;
  END IF;
END $$;
