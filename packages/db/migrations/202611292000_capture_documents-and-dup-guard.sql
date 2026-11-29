-- Universal Capture Wave 4: Document Capture Inbox, Immutable Posted Voucher Attachments (R11),
-- and Purchase Duplicate Invoice Guard (R4-R8, R12, R16, DEC-02)

CREATE OR REPLACE FUNCTION public.norm_purchase_invoice_no(raw text)
RETURNS text
LANGUAGE sql
IMMUTABLE
STRICT
AS $$
  SELECT regexp_replace(upper(btrim($1)), '[^A-Z0-9]', '', 'g');
$$;

ALTER TABLE public.voucher
  ADD COLUMN IF NOT EXISTS source_ref text,
  ADD COLUMN IF NOT EXISTS source_confidence text,
  ADD COLUMN IF NOT EXISTS supplier_dup_key text,
  ADD COLUMN IF NOT EXISTS fy_key text,
  ADD COLUMN IF NOT EXISTS duplicate_override_reason text;

CREATE UNIQUE INDEX IF NOT EXISTS ux_voucher_purchase_dup_guard
  ON public.voucher (company_id, supplier_dup_key, fy_key)
  WHERE voucher_type = 'purchase'
    AND status = 'posted'
    AND is_cancelled = false
    AND supplier_dup_key IS NOT NULL
    AND fy_key IS NOT NULL
    AND duplicate_override_reason IS NULL;

CREATE TABLE IF NOT EXISTS public.capture_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.company(id) ON DELETE CASCADE,
  source_channel text NOT NULL
    CHECK (source_channel IN ('upload', 'companion', 'share_target', 'scanner_qr')),
  source_ref text,
  source_confidence text,
  status text NOT NULL DEFAULT 'ready'
    CHECK (status IN ('pending', 'extracting', 'ready', 'confirmed', 'rejected', 'purged')),
  document_kind text NOT NULL DEFAULT 'purchase_bill'
    CHECK (document_kind IN ('purchase_bill', 'sales_invoice', 'expense', 'credit_note', 'debit_note', 'unknown')),
  file_name text,
  mime text,
  sha256 text,
  extracted_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  draft_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  warnings_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  itc_risk_flags_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  confirmed_voucher_id uuid REFERENCES public.voucher(id) ON DELETE SET NULL,
  retention_expires_at timestamptz DEFAULT (now() + interval '30 days'),
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_capture_documents_company_created
  ON public.capture_documents (company_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_capture_documents_company_status
  ON public.capture_documents (company_id, status, retention_expires_at);

CREATE TABLE IF NOT EXISTS public.capture_document_blobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.company(id) ON DELETE CASCADE,
  document_id uuid NOT NULL REFERENCES public.capture_documents(id) ON DELETE CASCADE,
  blob_id uuid NOT NULL REFERENCES public.capture_blobs(id) ON DELETE CASCADE,
  page_index integer NOT NULL DEFAULT 0 CHECK (page_index >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (document_id, blob_id)
);

CREATE INDEX IF NOT EXISTS idx_capture_document_blobs_company_created
  ON public.capture_document_blobs (company_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.voucher_attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.company(id) ON DELETE CASCADE,
  voucher_id uuid NOT NULL REFERENCES public.voucher(id) ON DELETE CASCADE,
  document_id uuid REFERENCES public.capture_documents(id) ON DELETE SET NULL,
  blob_id uuid NOT NULL REFERENCES public.capture_blobs(id) ON DELETE RESTRICT,
  sha256 text NOT NULL,
  mime text NOT NULL,
  bytes integer NOT NULL CHECK (bytes > 0 AND bytes <= 5242880),
  file_name text NOT NULL,
  attached_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_voucher_attachments_company_created
  ON public.voucher_attachments (company_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_voucher_attachments_voucher
  ON public.voucher_attachments (voucher_id);

-- R11: Posted voucher source attachments are immutable once the voucher is posted.
CREATE OR REPLACE FUNCTION public.prevent_posted_attachment_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_status text;
BEGIN
  SELECT v.status INTO v_status
  FROM public.voucher v
  WHERE v.id = OLD.voucher_id
    AND v.company_id = OLD.company_id;

  IF v_status = 'posted' THEN
    RAISE EXCEPTION 'Attachments on posted voucher % cannot be modified or deleted.', OLD.voucher_id;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_voucher_attachments_immutable ON public.voucher_attachments;
CREATE TRIGGER trg_voucher_attachments_immutable
  BEFORE UPDATE OR DELETE ON public.voucher_attachments
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_posted_attachment_mutation();

ALTER TABLE public.capture_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.capture_documents FORCE ROW LEVEL SECURITY;

ALTER TABLE public.capture_document_blobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.capture_document_blobs FORCE ROW LEVEL SECURITY;

ALTER TABLE public.voucher_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.voucher_attachments FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation ON public.capture_documents;
CREATE POLICY tenant_isolation ON public.capture_documents
  FOR ALL
  USING (company_id::text = current_setting('app.company_id', true))
  WITH CHECK (company_id::text = current_setting('app.company_id', true));

DROP POLICY IF EXISTS tenant_isolation ON public.capture_document_blobs;
CREATE POLICY tenant_isolation ON public.capture_document_blobs
  FOR ALL
  USING (company_id::text = current_setting('app.company_id', true))
  WITH CHECK (company_id::text = current_setting('app.company_id', true));

DROP POLICY IF EXISTS tenant_isolation ON public.voucher_attachments;
CREATE POLICY tenant_isolation ON public.voucher_attachments
  FOR ALL
  USING (company_id::text = current_setting('app.company_id', true))
  WITH CHECK (company_id::text = current_setting('app.company_id', true));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.capture_documents TO app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.capture_document_blobs TO app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.voucher_attachments TO app;
  END IF;
END $$;
