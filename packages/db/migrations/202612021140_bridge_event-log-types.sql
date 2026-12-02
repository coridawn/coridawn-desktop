-- Additive migration: allow 'job_failed' and 'batch_rejected' in bridge_event_log.event_type
DO $$
DECLARE
  c RECORD;
BEGIN
  FOR c IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.bridge_event_log'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%event_type%'
  LOOP
    EXECUTE format('ALTER TABLE public.bridge_event_log DROP CONSTRAINT IF EXISTS %I', c.conname);
  END LOOP;

  ALTER TABLE public.bridge_event_log
    ADD CONSTRAINT bridge_event_log_event_type_check
    CHECK (event_type IN (
      'pair_created',
      'pair_claimed',
      'heartbeat',
      'status_changed',
      'revoked',
      'auth_rejected',
      'job_failed',
      'batch_rejected'
    ));
END $$;
