-- Universal Capture Wave 3: Stock Item Provenance, Pack Barcodes, and Scan Stock-Count Drafts (R9, R10, R15)

ALTER TABLE public.stock_item
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'manual',
  ADD COLUMN IF NOT EXISTS source_ref text,
  ADD COLUMN IF NOT EXISTS verified boolean NOT NULL DEFAULT true;

ALTER TABLE public.item_unit_conversion
  ADD COLUMN IF NOT EXISTS barcode text;

CREATE INDEX IF NOT EXISTS idx_item_unit_conversion_company_barcode
  ON public.item_unit_conversion (company_id, public.norm_dup_id(barcode))
  WHERE barcode IS NOT NULL AND public.norm_dup_id(barcode) <> '';

CREATE TABLE IF NOT EXISTS public.capture_stock_count_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.company(id) ON DELETE CASCADE,
  godown_id uuid REFERENCES public.godown(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'posted', 'discarded')),
  posted_voucher_id uuid REFERENCES public.voucher(id) ON DELETE SET NULL,
  notes text,
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_capture_stock_count_sessions_company_created
  ON public.capture_stock_count_sessions (company_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.capture_stock_count_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.capture_stock_count_sessions(id) ON DELETE CASCADE,
  company_id uuid NOT NULL REFERENCES public.company(id) ON DELETE CASCADE,
  stock_item_id uuid NOT NULL REFERENCES public.stock_item(id) ON DELETE RESTRICT,
  batch_number text,
  expected_qty numeric(18,4) NOT NULL DEFAULT 0.0000,
  counted_qty numeric(18,4) NOT NULL DEFAULT 0.0000,
  unit_rate numeric(18,4) NOT NULL DEFAULT 0.0000,
  variance_qty numeric(18,4) NOT NULL DEFAULT 0.0000,
  variance_value numeric(18,2) NOT NULL DEFAULT 0.00,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_capture_stock_count_lines_company_created
  ON public.capture_stock_count_lines (company_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_capture_stock_count_lines_session
  ON public.capture_stock_count_lines (session_id);

ALTER TABLE public.capture_stock_count_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.capture_stock_count_sessions FORCE ROW LEVEL SECURITY;

ALTER TABLE public.capture_stock_count_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.capture_stock_count_lines FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation ON public.capture_stock_count_sessions;
CREATE POLICY tenant_isolation ON public.capture_stock_count_sessions
  FOR ALL
  USING (company_id::text = current_setting('app.company_id', true))
  WITH CHECK (company_id::text = current_setting('app.company_id', true));

DROP POLICY IF EXISTS tenant_isolation ON public.capture_stock_count_lines;
CREATE POLICY tenant_isolation ON public.capture_stock_count_lines
  FOR ALL
  USING (company_id::text = current_setting('app.company_id', true))
  WITH CHECK (company_id::text = current_setting('app.company_id', true));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.capture_stock_count_sessions TO app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.capture_stock_count_lines TO app;
  END IF;
END $$;
