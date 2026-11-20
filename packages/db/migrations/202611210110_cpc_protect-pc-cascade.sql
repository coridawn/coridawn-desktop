-- Allow ON DELETE CASCADE from company deletion while still blocking direct deletion of "Unassigned"
CREATE OR REPLACE FUNCTION fn_protect_system_profit_centre()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.is_system AND EXISTS (SELECT 1 FROM company WHERE id = OLD.company_id) THEN
      RAISE EXCEPTION 'System profit centre "Unassigned" cannot be deleted.';
    END IF;
    RETURN OLD;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.is_system THEN
    IF NEW.status <> 'active' OR NEW.name <> OLD.name OR NEW.is_system = false THEN
      RAISE EXCEPTION 'System profit centre "Unassigned" cannot be renamed, blocked, or closed.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
