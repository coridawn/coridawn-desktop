-- Additive migration: allow 'rejected' status for discarded staged Bridge v2 batches
DO $$
DECLARE
  c RECORD;
BEGIN
  FOR c IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.bridge_sync_batch'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%superseded%'
  LOOP
    EXECUTE format('ALTER TABLE public.bridge_sync_batch DROP CONSTRAINT IF EXISTS %I', c.conname);
  END LOOP;

  ALTER TABLE public.bridge_sync_batch
    ADD CONSTRAINT bridge_sync_batch_status_check
    CHECK (status IN ('validating', 'needs_fixes', 'ready_for_approval', 'approving', 'committed', 'undone', 'failed', 'superseded', 'rejected'));
END $$;
