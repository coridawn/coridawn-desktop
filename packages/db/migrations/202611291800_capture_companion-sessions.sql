-- Universal Capture Wave 2: Phone Companion Sessions, Events, and Blobs
-- All company-scoped tables enforce ENABLE + FORCE ROW LEVEL SECURITY.
-- Public pairing / write-only bearer resolution uses SECURITY DEFINER functions
-- with SET search_path = '' and explicit EXECUTE grants to `app`.

CREATE TABLE IF NOT EXISTS public.capture_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.company(id) ON DELETE CASCADE,
  user_id text NOT NULL,
  token_hash text NOT NULL UNIQUE,
  bearer_hash text UNIQUE,
  pin_hash text NOT NULL,
  pin_lookup text NOT NULL,
  masked_company_label text NOT NULL,
  target_context text NOT NULL DEFAULT 'inbox'
    CHECK (target_context IN ('inbox', 'voucher', 'item', 'stock_count')),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'paired', 'revoked', 'expired')),
  paired_at timestamptz,
  paired_device_label text,
  paired_ua_hash text,
  expires_at timestamptz NOT NULL,
  max_expires_at timestamptz NOT NULL,
  unclaimed_expires_at timestamptz NOT NULL,
  last_activity_at timestamptz NOT NULL DEFAULT now(),
  failed_attempts integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_capture_sessions_company_created
  ON public.capture_sessions (company_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_capture_sessions_pin_lookup
  ON public.capture_sessions (pin_lookup)
  WHERE status = 'pending';

CREATE TABLE IF NOT EXISTS public.capture_blobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.company(id) ON DELETE CASCADE,
  session_id uuid REFERENCES public.capture_sessions(id) ON DELETE SET NULL,
  sha256 text NOT NULL,
  mime text NOT NULL,
  bytes integer NOT NULL CHECK (bytes > 0 AND bytes <= 5242880),
  data bytea NOT NULL,
  exif_stripped boolean NOT NULL DEFAULT false,
  scan_status text NOT NULL DEFAULT 'clean'
    CHECK (scan_status IN ('clean', 'rejected', 'purged')),
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_capture_blobs_company_created
  ON public.capture_blobs (company_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.capture_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seq bigserial NOT NULL,
  session_id uuid NOT NULL REFERENCES public.capture_sessions(id) ON DELETE CASCADE,
  company_id uuid NOT NULL REFERENCES public.company(id) ON DELETE CASCADE,
  idempotency_key text NOT NULL,
  type text NOT NULL
    CHECK (type IN ('barcode', 'tax_qr', 'document', 'label_image')),
  source text NOT NULL
    CHECK (source IN ('companion_scan', 'companion_photo', 'gst_qr')),
  payload_text text
    CHECK (payload_text IS NULL OR char_length(payload_text) <= 8192),
  blob_id uuid REFERENCES public.capture_blobs(id) ON DELETE SET NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (session_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_capture_events_company_created
  ON public.capture_events (company_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_capture_events_session_seq
  ON public.capture_events (session_id, seq ASC);

ALTER TABLE public.capture_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.capture_sessions FORCE ROW LEVEL SECURITY;

ALTER TABLE public.capture_blobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.capture_blobs FORCE ROW LEVEL SECURITY;

ALTER TABLE public.capture_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.capture_events FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation ON public.capture_sessions;
CREATE POLICY tenant_isolation ON public.capture_sessions
  FOR ALL
  USING (company_id::text = current_setting('app.company_id', true))
  WITH CHECK (company_id::text = current_setting('app.company_id', true));

DROP POLICY IF EXISTS tenant_isolation ON public.capture_blobs;
CREATE POLICY tenant_isolation ON public.capture_blobs
  FOR ALL
  USING (company_id::text = current_setting('app.company_id', true))
  WITH CHECK (company_id::text = current_setting('app.company_id', true));

DROP POLICY IF EXISTS tenant_isolation ON public.capture_events;
CREATE POLICY tenant_isolation ON public.capture_events
  FOR ALL
  USING (company_id::text = current_setting('app.company_id', true))
  WITH CHECK (company_id::text = current_setting('app.company_id', true));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.capture_sessions TO app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.capture_blobs TO app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.capture_events TO app;
    GRANT USAGE, SELECT ON SEQUENCE public.capture_events_seq_seq TO app;
  END IF;
END $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- SECURITY DEFINER pairing, rate-limiting, and write-only bearer resolution
-- ─────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.consume_capture_pair_rate_limit(
  p_ip_hash TEXT,
  p_session_lookup TEXT DEFAULT NULL
)
RETURNS TABLE (
  allowed BOOLEAN,
  retry_after_seconds INTEGER,
  global_delay_ms INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_now TIMESTAMPTZ := pg_catalog.clock_timestamp();
  v_ip_attempts INTEGER := 0;
  v_ip_window TIMESTAMPTZ;
  v_sess_attempts INTEGER := 0;
  v_sess_window TIMESTAMPTZ;
  v_global_attempts INTEGER := 0;
  v_global_window TIMESTAMPTZ;
  v_retry_after INTEGER := 0;
  v_delay_ms INTEGER := 0;
BEGIN
  IF p_ip_hash IS NULL OR p_ip_hash !~ '^[a-f0-9]{64}$' THEN
    RAISE EXCEPTION 'Invalid rate-limit identity';
  END IF;

  INSERT INTO public.api_rate_limit_bucket AS bucket
    (bucket_key, window_started_at, attempts)
  VALUES ('capture-pair:ip:' || p_ip_hash, v_now, 1)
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

  IF p_session_lookup IS NOT NULL AND p_session_lookup ~ '^[a-f0-9]{64}$' THEN
    INSERT INTO public.api_rate_limit_bucket AS bucket
      (bucket_key, window_started_at, attempts)
    VALUES ('capture-pair:sess:' || p_session_lookup, v_now, 1)
    ON CONFLICT (bucket_key) DO UPDATE SET
      window_started_at = CASE
        WHEN bucket.window_started_at <= v_now - INTERVAL '15 minutes' THEN v_now
        ELSE bucket.window_started_at
      END,
      attempts = CASE
        WHEN bucket.window_started_at <= v_now - INTERVAL '15 minutes' THEN 1
        ELSE bucket.attempts + 1
      END
    RETURNING attempts, window_started_at INTO v_sess_attempts, v_sess_window;
  END IF;

  INSERT INTO public.api_rate_limit_bucket AS bucket
    (bucket_key, window_started_at, attempts)
  VALUES ('capture-pair:global', v_now, 1)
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
    WHERE bucket_key <> 'capture-pair:global'
      AND bucket_key LIKE 'capture-pair:%'
      AND window_started_at < v_now - INTERVAL '24 hours';
  END IF;

  IF v_global_attempts > 60 THEN
    v_delay_ms := LEAST(2000, (v_global_attempts - 60) * 15);
  END IF;

  v_retry_after := GREATEST(
    CASE
      WHEN v_ip_attempts > 10 THEN GREATEST(
        1,
        CEIL(EXTRACT(EPOCH FROM (v_ip_window + INTERVAL '15 minutes' - v_now)))::INTEGER
      )
      ELSE 0
    END,
    CASE
      WHEN v_sess_attempts > 5 THEN GREATEST(
        1,
        CEIL(EXTRACT(EPOCH FROM (v_sess_window + INTERVAL '15 minutes' - v_now)))::INTEGER
      )
      ELSE 0
    END,
    CASE
      WHEN v_global_attempts > 300 THEN GREATEST(
        1,
        CEIL(EXTRACT(EPOCH FROM (v_global_window + INTERVAL '1 minute' - v_now)))::INTEGER
      )
      ELSE 0
    END
  );

  RETURN QUERY SELECT
    (v_ip_attempts <= 10 AND v_sess_attempts <= 5 AND v_global_attempts <= 300),
    v_retry_after,
    v_delay_ms;
END;
$$;

REVOKE ALL ON FUNCTION public.consume_capture_pair_rate_limit(TEXT, TEXT) FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app') THEN
    GRANT EXECUTE ON FUNCTION public.consume_capture_pair_rate_limit(TEXT, TEXT) TO app;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.claim_capture_session_by_pin(
  p_pin_lookup TEXT,
  p_pin_hash TEXT,
  p_bearer_hash TEXT,
  p_device_label TEXT,
  p_ua_hash TEXT
)
RETURNS TABLE (
  ok BOOLEAN,
  session_id UUID,
  company_id UUID,
  user_id TEXT,
  masked_company_label TEXT,
  target_context TEXT,
  expires_at TIMESTAMPTZ,
  locked_out BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_now TIMESTAMPTZ := pg_catalog.clock_timestamp();
  v_sess public.capture_sessions%ROWTYPE;
  v_new_exp TIMESTAMPTZ;
BEGIN
  SELECT * INTO v_sess
  FROM public.capture_sessions
  WHERE pin_lookup = p_pin_lookup
  ORDER BY created_at DESC
  LIMIT 1
  FOR UPDATE SKIP LOCKED;

  IF NOT FOUND THEN
    RETURN QUERY SELECT false, NULL::UUID, NULL::UUID, NULL::TEXT, NULL::TEXT, NULL::TEXT, NULL::TIMESTAMPTZ, false;
    RETURN;
  END IF;

  IF v_sess.status <> 'pending'
     OR v_sess.unclaimed_expires_at <= v_now
     OR v_sess.max_expires_at <= v_now
     OR v_sess.failed_attempts >= 5 THEN
    IF v_sess.status = 'pending' AND (v_sess.unclaimed_expires_at <= v_now OR v_sess.max_expires_at <= v_now) THEN
      UPDATE public.capture_sessions SET status = 'expired' WHERE id = v_sess.id;
    END IF;
    RETURN QUERY SELECT false, v_sess.id, v_sess.company_id, v_sess.user_id, NULL::TEXT, NULL::TEXT, NULL::TIMESTAMPTZ, (v_sess.failed_attempts >= 5);
    RETURN;
  END IF;

  IF v_sess.pin_hash <> p_pin_hash THEN
    UPDATE public.capture_sessions
    SET failed_attempts = failed_attempts + 1,
        status = CASE WHEN failed_attempts + 1 >= 5 THEN 'revoked' ELSE status END
    WHERE id = v_sess.id;
    RETURN QUERY SELECT false, v_sess.id, v_sess.company_id, v_sess.user_id, NULL::TEXT, NULL::TEXT, NULL::TIMESTAMPTZ, (v_sess.failed_attempts + 1 >= 5);
    RETURN;
  END IF;

  v_new_exp := LEAST(v_now + INTERVAL '30 minutes', v_sess.max_expires_at);

  UPDATE public.capture_sessions
  SET status = 'paired',
      paired_at = v_now,
      paired_device_label = LEFT(COALESCE(NULLIF(BTRIM(p_device_label), ''), 'Phone Companion'), 80),
      paired_ua_hash = p_ua_hash,
      bearer_hash = p_bearer_hash,
      expires_at = v_new_exp,
      last_activity_at = v_now
  WHERE id = v_sess.id;

  RETURN QUERY SELECT
    true,
    v_sess.id,
    v_sess.company_id,
    v_sess.user_id,
    v_sess.masked_company_label,
    v_sess.target_context,
    v_new_exp,
    false;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_capture_session_by_pin(TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app') THEN
    GRANT EXECUTE ON FUNCTION public.claim_capture_session_by_pin(TEXT, TEXT, TEXT, TEXT, TEXT) TO app;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.claim_capture_session_by_token(
  p_token_hash TEXT,
  p_bearer_hash TEXT,
  p_device_label TEXT,
  p_ua_hash TEXT
)
RETURNS TABLE (
  ok BOOLEAN,
  session_id UUID,
  company_id UUID,
  user_id TEXT,
  masked_company_label TEXT,
  target_context TEXT,
  expires_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_now TIMESTAMPTZ := pg_catalog.clock_timestamp();
  v_sess public.capture_sessions%ROWTYPE;
  v_new_exp TIMESTAMPTZ;
BEGIN
  SELECT * INTO v_sess
  FROM public.capture_sessions
  WHERE token_hash = p_token_hash
  FOR UPDATE SKIP LOCKED;

  IF NOT FOUND THEN
    RETURN QUERY SELECT false, NULL::UUID, NULL::UUID, NULL::TEXT, NULL::TEXT, NULL::TEXT, NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  -- Single-device binding: refuse if already claimed or expired/revoked
  IF v_sess.status <> 'pending'
     OR v_sess.unclaimed_expires_at <= v_now
     OR v_sess.max_expires_at <= v_now THEN
    IF v_sess.status = 'pending' AND (v_sess.unclaimed_expires_at <= v_now OR v_sess.max_expires_at <= v_now) THEN
      UPDATE public.capture_sessions SET status = 'expired' WHERE id = v_sess.id;
    END IF;
    RETURN QUERY SELECT false, NULL::UUID, NULL::UUID, NULL::TEXT, NULL::TEXT, NULL::TEXT, NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  v_new_exp := LEAST(v_now + INTERVAL '30 minutes', v_sess.max_expires_at);

  UPDATE public.capture_sessions
  SET status = 'paired',
      paired_at = v_now,
      paired_device_label = LEFT(COALESCE(NULLIF(BTRIM(p_device_label), ''), 'Phone Companion'), 80),
      paired_ua_hash = p_ua_hash,
      bearer_hash = p_bearer_hash,
      expires_at = v_new_exp,
      last_activity_at = v_now
  WHERE id = v_sess.id;

  RETURN QUERY SELECT
    true,
    v_sess.id,
    v_sess.company_id,
    v_sess.user_id,
    v_sess.masked_company_label,
    v_sess.target_context,
    v_new_exp;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_capture_session_by_token(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app') THEN
    GRANT EXECUTE ON FUNCTION public.claim_capture_session_by_token(TEXT, TEXT, TEXT, TEXT) TO app;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.resolve_capture_session_bearer(
  p_bearer_hash TEXT,
  p_ua_hash TEXT
)
RETURNS TABLE (
  ok BOOLEAN,
  session_id UUID,
  company_id UUID,
  user_id TEXT,
  target_context TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_now TIMESTAMPTZ := pg_catalog.clock_timestamp();
  v_sess public.capture_sessions%ROWTYPE;
BEGIN
  SELECT * INTO v_sess
  FROM public.capture_sessions
  WHERE bearer_hash = p_bearer_hash
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN QUERY SELECT false, NULL::UUID, NULL::UUID, NULL::TEXT, NULL::TEXT;
    RETURN;
  END IF;

  IF v_sess.status <> 'paired'
     OR v_sess.expires_at <= v_now
     OR v_sess.max_expires_at <= v_now
     OR v_sess.paired_ua_hash IS DISTINCT FROM p_ua_hash THEN
    IF v_sess.status = 'paired' AND (v_sess.expires_at <= v_now OR v_sess.max_expires_at <= v_now) THEN
      UPDATE public.capture_sessions SET status = 'expired' WHERE id = v_sess.id;
    END IF;
    RETURN QUERY SELECT false, NULL::UUID, NULL::UUID, NULL::TEXT, NULL::TEXT;
    RETURN;
  END IF;

  -- Sliding 30-minute window capped at 4-hour max_expires_at
  UPDATE public.capture_sessions
  SET expires_at = LEAST(v_now + INTERVAL '30 minutes', max_expires_at),
      last_activity_at = v_now
  WHERE id = v_sess.id;

  RETURN QUERY SELECT
    true,
    v_sess.id,
    v_sess.company_id,
    v_sess.user_id,
    v_sess.target_context;
END;
$$;

REVOKE ALL ON FUNCTION public.resolve_capture_session_bearer(TEXT, TEXT) FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app') THEN
    GRANT EXECUTE ON FUNCTION public.resolve_capture_session_bearer(TEXT, TEXT) TO app;
  END IF;
END $$;
