-- Bridge v2 Phase B6: Flagged Coridawn -> Desktop Accounting Software Write-Back Queue
-- Requires FORCE ROW LEVEL SECURITY + tenant_isolation + explicit GRANT ... TO app.

CREATE TABLE IF NOT EXISTS public.bridge_writeback_item (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.company(id) ON DELETE CASCADE,
  device_id uuid REFERENCES public.bridge_device(id) ON DELETE SET NULL,
  entity_type text NOT NULL
    CHECK (entity_type IN ('account', 'stock_item', 'voucher')),
  coridawn_id uuid NOT NULL,
  remote_id text NOT NULL,
  action text NOT NULL
    CHECK (action IN ('Create', 'Alter', 'Cancel')),
  target_company_name text NOT NULL,
  payload_hash text NOT NULL,
  xml_payload text NOT NULL,
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'claimed', 'succeeded', 'failed', 'cancelled')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  tally_guid text,
  tally_alter_id bigint,
  last_error text,
  requested_by text,
  claimed_at timestamptz,
  acknowledged_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_bridge_writeback_item_company_status_created
  ON public.bridge_writeback_item (company_id, status, created_at);

CREATE INDEX IF NOT EXISTS idx_bridge_writeback_item_device_status
  ON public.bridge_writeback_item (device_id, status);

CREATE INDEX IF NOT EXISTS idx_bridge_writeback_item_company_remote
  ON public.bridge_writeback_item (company_id, remote_id);

ALTER TABLE public.bridge_writeback_item ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bridge_writeback_item FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation ON public.bridge_writeback_item;
CREATE POLICY tenant_isolation ON public.bridge_writeback_item
  FOR ALL
  USING (company_id::text = current_setting('app.company_id', true))
  WITH CHECK (company_id::text = current_setting('app.company_id', true));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.bridge_writeback_item TO app;
  END IF;
END $$;
