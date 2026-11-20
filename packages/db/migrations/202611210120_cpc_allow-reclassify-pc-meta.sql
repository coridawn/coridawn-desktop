-- Forward-only migration: allow CPC reclassification to update ONLY non-financial
-- analysis columns (`profit_centre_id`, `profit_centre_source`, `cost_centre_name`)
-- on posted voucher lines when `cpc.allow_line_meta_update = 'on'` is set in the tx.

CREATE OR REPLACE FUNCTION fn_protect_posted_voucher_line()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_status text;
  v_company uuid;
  v_num text;
BEGIN
  SELECT status, company_id, voucher_number
    INTO v_status, v_company, v_num
    FROM voucher
   WHERE id = COALESCE(OLD.voucher_id, NEW.voucher_id);

  IF v_status IN ('posted', 'reversed', 'amended') THEN
    IF TG_OP = 'DELETE' AND NOT EXISTS (SELECT 1 FROM company WHERE id = v_company) THEN
      RETURN OLD;
    END IF;
    IF TG_OP = 'UPDATE'
      AND NEW.voucher_id = OLD.voucher_id
      AND NEW.account_id = OLD.account_id
      AND NEW.debit = OLD.debit
      AND NEW.credit = OLD.credit
      AND NEW.narration IS NOT DISTINCT FROM OLD.narration
      AND NEW.is_party = OLD.is_party
      AND NEW.ledger_name IS NOT DISTINCT FROM OLD.ledger_name
      AND current_setting('cpc.allow_line_meta_update', true) = 'on' THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Lines on finalized voucher % (%) are immutable.', v_num, v_status;
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;
