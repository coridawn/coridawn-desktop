-- Fix fn_validate_cost_allocation_sum to compute v_line_paise from voucher_line(debit, credit)
CREATE OR REPLACE FUNCTION fn_validate_cost_allocation_sum()
RETURNS TRIGGER AS $$
DECLARE
  v_line_id uuid;
  v_posting_type text;
  v_line_paise bigint;
  v_sum_paise bigint;
  v_cat_id uuid;
BEGIN
  v_line_id := COALESCE(NEW.voucher_line_id, OLD.voucher_line_id);
  IF v_line_id IS NULL THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  v_posting_type := COALESCE(NEW.posting_type, OLD.posting_type, 'REAL');
  v_cat_id := COALESCE(NEW.cost_category_id, OLD.cost_category_id);

  SELECT GREATEST(ROUND(ABS(debit) * 100), ROUND(ABS(credit) * 100))::bigint
  INTO v_line_paise
  FROM voucher_line
  WHERE id = v_line_id;

  IF v_line_paise IS NULL THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  IF v_cat_id IS NOT NULL THEN
    SELECT COALESCE(SUM(COALESCE(amount_paise, ROUND(amount * 100)::bigint)), 0)
    INTO v_sum_paise
    FROM cost_centre_allocation
    WHERE voucher_line_id = v_line_id
      AND cost_category_id = v_cat_id
      AND posting_type = v_posting_type
      AND superseded_by IS NULL;
  ELSE
    SELECT COALESCE(SUM(COALESCE(amount_paise, ROUND(amount * 100)::bigint)), 0)
    INTO v_sum_paise
    FROM cost_centre_allocation
    WHERE voucher_line_id = v_line_id
      AND cost_category_id IS NULL
      AND posting_type = v_posting_type
      AND superseded_by IS NULL;
  END IF;

  IF v_sum_paise > v_line_paise THEN
    RAISE EXCEPTION 'Cost allocation sum (% paise) exceeds voucher line amount (% paise) for line % (%)',
      v_sum_paise, v_line_paise, v_line_id, v_posting_type;
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;
