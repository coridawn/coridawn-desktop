CREATE TABLE public.api_rate_limit_bucket (
  bucket_key TEXT PRIMARY KEY,
  window_started_at TIMESTAMPTZ NOT NULL,
  attempts INTEGER NOT NULL CHECK (attempts > 0)
);

CREATE INDEX api_rate_limit_bucket_window_idx
  ON public.api_rate_limit_bucket (window_started_at);

REVOKE ALL ON TABLE public.api_rate_limit_bucket FROM PUBLIC, app;

CREATE FUNCTION public.consume_pair_claim_rate_limit(p_identity_hash TEXT)
RETURNS TABLE (allowed BOOLEAN, retry_after_seconds INTEGER)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_now TIMESTAMPTZ := clock_timestamp();
  v_ip_attempts INTEGER;
  v_ip_window TIMESTAMPTZ;
  v_global_attempts INTEGER;
  v_global_window TIMESTAMPTZ;
  v_retry_after INTEGER;
BEGIN
  IF p_identity_hash IS NULL OR p_identity_hash !~ '^[a-f0-9]{64}$' THEN
    RAISE EXCEPTION 'Invalid rate-limit identity';
  END IF;

  INSERT INTO public.api_rate_limit_bucket AS bucket
    (bucket_key, window_started_at, attempts)
  VALUES ('pair-claim:ip:' || p_identity_hash, v_now, 1)
  ON CONFLICT (bucket_key) DO UPDATE SET
    window_started_at = CASE
      WHEN bucket.window_started_at <= v_now - INTERVAL '15 minutes' THEN v_now
      ELSE bucket.window_started_at
    END,
    attempts = CASE
      WHEN bucket.window_started_at <= v_now - INTERVAL '15 minutes' THEN 1
      ELSE bucket.attempts + 1
    END
  RETURNING attempts, window_started_at INTO v_ip_attempts, v_ip_window;

  INSERT INTO public.api_rate_limit_bucket AS bucket
    (bucket_key, window_started_at, attempts)
  VALUES ('pair-claim:global', v_now, 1)
  ON CONFLICT (bucket_key) DO UPDATE SET
    window_started_at = CASE
      WHEN bucket.window_started_at <= v_now - INTERVAL '1 minute' THEN v_now
      ELSE bucket.window_started_at
    END,
    attempts = CASE
      WHEN bucket.window_started_at <= v_now - INTERVAL '1 minute' THEN 1
      ELSE bucket.attempts + 1
    END
  RETURNING attempts, window_started_at INTO v_global_attempts, v_global_window;

  IF v_global_attempts % 100 = 0 THEN
    DELETE FROM public.api_rate_limit_bucket
    WHERE bucket_key <> 'pair-claim:global'
      AND window_started_at < v_now - INTERVAL '24 hours';
  END IF;

  v_retry_after := greatest(
    CASE
      WHEN v_ip_attempts > 10 THEN greatest(
        1,
        ceil(extract(epoch FROM (v_ip_window + INTERVAL '15 minutes' - v_now)))::INTEGER
      )
      ELSE 0
    END,
    CASE
      WHEN v_global_attempts > 600 THEN greatest(
        1,
        ceil(extract(epoch FROM (v_global_window + INTERVAL '1 minute' - v_now)))::INTEGER
      )
      ELSE 0
    END
  );

  RETURN QUERY SELECT v_ip_attempts <= 10 AND v_global_attempts <= 600, v_retry_after;
END;
$$;

REVOKE ALL ON FUNCTION public.consume_pair_claim_rate_limit(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.consume_pair_claim_rate_limit(TEXT) TO app;
