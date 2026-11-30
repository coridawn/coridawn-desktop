-- Universal Capture W5 Hardening (T2 R8 Invoice Normalization + T9 DPDP Company Erasure Trigger Safety)
-- Strictly additive/function-level; NEVER deletes or rewrites existing voucher/company rows.

-- T2 (R8): Trim, collapse internal whitespace, case-fold ONLY — preserve leading zeros, slashes, hyphens.
CREATE OR REPLACE FUNCTION public.norm_purchase_invoice_no(raw text)
RETURNS text
LANGUAGE sql
IMMUTABLE
STRICT
AS $$
  SELECT lower(regexp_replace(btrim($1), '\s+', ' ', 'g'));
$$;

ALTER TABLE public.voucher
  DROP CONSTRAINT IF EXISTS chk_voucher_dup_override_nonempty;
ALTER TABLE public.voucher
  ADD CONSTRAINT chk_voucher_dup_override_nonempty
  CHECK (duplicate_override_reason IS NULL OR btrim(duplicate_override_reason) <> '') NOT VALID;

-- T9: Keep R11 posted-attachment immutability absolute while the company exists,
-- while allowing full company deletion (DPDP erasure / QA resetCompany) to cascade cleanly.
CREATE OR REPLACE FUNCTION public.prevent_posted_attachment_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_status text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF current_setting('app.allow_erasure', true) = 'on'
       OR NOT EXISTS (SELECT 1 FROM public.company c WHERE c.id = OLD.company_id) THEN
      RETURN OLD;
    END IF;
  END IF;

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

-- Protect capture_blobs referenced by voucher_attachments while the company exists,
-- but allow FK cascade order during full company deletion (DPDP erasure).
ALTER TABLE public.voucher_attachments
  DROP CONSTRAINT IF EXISTS voucher_attachments_blob_id_fkey;
ALTER TABLE public.voucher_attachments
  ADD CONSTRAINT voucher_attachments_blob_id_fkey
  FOREIGN KEY (blob_id) REFERENCES public.capture_blobs(id) ON DELETE CASCADE;

CREATE OR REPLACE FUNCTION public.prevent_attached_blob_delete()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF current_setting('app.allow_erasure', true) = 'on'
     OR NOT EXISTS (SELECT 1 FROM public.company c WHERE c.id = OLD.company_id) THEN
    RETURN OLD;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.voucher_attachments va
    WHERE va.blob_id = OLD.id
      AND va.company_id = OLD.company_id
  ) THEN
    RAISE EXCEPTION 'Blob % is linked to an immutable voucher attachment and cannot be deleted.', OLD.id;
  END IF;

  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_capture_blobs_protect_attached ON public.capture_blobs;
CREATE TRIGGER trg_capture_blobs_protect_attached
  BEFORE DELETE ON public.capture_blobs
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_attached_blob_delete();
