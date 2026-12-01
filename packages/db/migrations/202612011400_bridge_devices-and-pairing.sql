-- Bridge v2 Phase B1: Devices, Crockford Pairing Sessions, Bindings, Request Nonces, Event Log
-- All company-scoped tables enforce ENABLE + FORCE ROW LEVEL SECURITY.
-- Unauthenticated pairing claim and key lookup use SECURITY DEFINER functions
-- with SET search_path = '' and explicit EXECUTE grants to `app`.

CREATE TABLE IF NOT EXISTS public.bridge_device (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.company(id) ON DELETE CASCADE,
  user_id text NOT NULL,
  device_name text NOT NULL,
  os text NOT NULL,
  arch text NOT NULL DEFAULT 'amd64',
  agent_version text NOT NULL DEFAULT '2.0.0',
  public_key_spki text NOT NULL UNIQUE,
  key_fingerprint text NOT NULL,
  tally_port integer NOT NULL DEFAULT 9000 CHECK (tally_port BETWEEN 1 AND 65535),
  status text NOT NULL DEFAULT 'paired'
    CHECK (status IN ('paired', 'online', 'tally_offline', 'wrong_company', 'paused', 'revoked')),
  active_tally_company text,
  last_seen_at timestamptz,
  last_error text,
  revoked_at timestamptz,
  revoked_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_bridge_device_company_created
  ON public.bridge_device (company_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_bridge_device_company_status
  ON public.bridge_device (company_id, status);

CREATE TABLE IF NOT EXISTS public.bridge_pair_session (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.company(id) ON DELETE CASCADE,
  user_id text NOT NULL,
  code_lookup text NOT NULL UNIQUE,
  code_hint text NOT NULL,
  masked_company_label text NOT NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'claimed', 'expired', 'cancelled')),
  failed_attempts integer NOT NULL DEFAULT 0,
  claimed_device_id uuid REFERENCES public.bridge_device(id) ON DELETE SET NULL,
  claimed_at timestamptz,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_bridge_pair_session_company_created
  ON public.bridge_pair_session (company_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_bridge_pair_session_claimed_device
  ON public.bridge_pair_session (claimed_device_id);

CREATE TABLE IF NOT EXISTS public.bridge_company_binding (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.company(id) ON DELETE CASCADE,
  device_id uuid NOT NULL REFERENCES public.bridge_device(id) ON DELETE CASCADE,
  tally_company_name text NOT NULL,
  tally_company_guid text,
  tally_books_from date,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, device_id)
);

CREATE INDEX IF NOT EXISTS idx_bridge_company_binding_device
  ON public.bridge_company_binding (device_id);

CREATE TABLE IF NOT EXISTS public.bridge_request_nonce (
  company_id uuid NOT NULL REFERENCES public.company(id) ON DELETE CASCADE,
  device_id uuid NOT NULL REFERENCES public.bridge_device(id) ON DELETE CASCADE,
  nonce text NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (device_id, nonce)
);

CREATE INDEX IF NOT EXISTS idx_bridge_request_nonce_company
  ON public.bridge_request_nonce (company_id);

CREATE INDEX IF NOT EXISTS idx_bridge_request_nonce_expires
  ON public.bridge_request_nonce (expires_at);

CREATE TABLE IF NOT EXISTS public.bridge_event_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.company(id) ON DELETE CASCADE,
  device_id uuid REFERENCES public.bridge_device(id) ON DELETE SET NULL,
  event_type text NOT NULL
    CHECK (event_type IN ('pair_created', 'pair_claimed', 'heartbeat', 'status_changed', 'revoked', 'auth_rejected')),
  severity text NOT NULL DEFAULT 'info'
    CHECK (severity IN ('info', 'warn', 'error')),
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_bridge_event_log_company_created
  ON public.bridge_event_log (company_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_bridge_event_log_device_created
  ON public.bridge_event_log (device_id, created_at DESC);

ALTER TABLE public.bridge_device ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bridge_device FORCE ROW LEVEL SECURITY;

ALTER TABLE public.bridge_pair_session ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bridge_pair_session FORCE ROW LEVEL SECURITY;

ALTER TABLE public.bridge_company_binding ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bridge_company_binding FORCE ROW LEVEL SECURITY;

ALTER TABLE public.bridge_request_nonce ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bridge_request_nonce FORCE ROW LEVEL SECURITY;

ALTER TABLE public.bridge_event_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bridge_event_log FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation ON public.bridge_device;
CREATE POLICY tenant_isolation ON public.bridge_device
  FOR ALL
  USING (company_id::text = current_setting('app.company_id', true))
  WITH CHECK (company_id::text = current_setting('app.company_id', true));

DROP POLICY IF EXISTS tenant_isolation ON public.bridge_pair_session;
CREATE POLICY tenant_isolation ON public.bridge_pair_session
  FOR ALL
  USING (company_id::text = current_setting('app.company_id', true))
  WITH CHECK (company_id::text = current_setting('app.company_id', true));

DROP POLICY IF EXISTS tenant_isolation ON public.bridge_company_binding;
CREATE POLICY tenant_isolation ON public.bridge_company_binding
  FOR ALL
  USING (company_id::text = current_setting('app.company_id', true))
  WITH CHECK (company_id::text = current_setting('app.company_id', true));

DROP POLICY IF EXISTS tenant_isolation ON public.bridge_request_nonce;
CREATE POLICY tenant_isolation ON public.bridge_request_nonce
  FOR ALL
  USING (company_id::text = current_setting('app.company_id', true))
  WITH CHECK (company_id::text = current_setting('app.company_id', true));

DROP POLICY IF EXISTS tenant_isolation ON public.bridge_event_log;
CREATE POLICY tenant_isolation ON public.bridge_event_log
  FOR ALL
  USING (company_id::text = current_setting('app.company_id', true))
  WITH CHECK (company_id::text = current_setting('app.company_id', true));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.bridge_device TO app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.bridge_pair_session TO app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.bridge_company_binding TO app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.bridge_request_nonce TO app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.bridge_event_log TO app;
  END IF;
END $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- SECURITY DEFINER unauthenticated pairing claim + signed-request key lookup
-- ─────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.claim_bridge_v2_pair_session(
  p_code_lookup text,
  p_ip_hash text,
  p_device_name text,
  p_os text,
  p_arch text,
  p_agent_version text,
  p_public_key_spki text,
  p_key_fingerprint text,
  p_tally_port integer
)
RETURNS TABLE (
  result_code text,
  device_id uuid,
  company_id uuid,
  user_id text,
  masked_company_label text,
  retry_after_seconds integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_now timestamptz := pg_catalog.clock_timestamp();
  v_ip_attempts integer := 0;
  v_ip_window timestamptz;
  v_retry_after integer := 0;
  v_pair public.bridge_pair_session%ROWTYPE;
  v_device_id uuid;
BEGIN
  IF p_ip_hash IS NULL OR p_ip_hash !~ '^[a-f0-9]{64}$' THEN
    RAISE EXCEPTION 'Invalid IP hash';
  END IF;

  INSERT INTO public.api_rate_limit_bucket AS bucket
    (bucket_key, window_started_at, attempts)
  VALUES ('bridge-pair:ip:' || p_ip_hash, v_now, 1)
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

  IF v_ip_attempts > 15 THEN
    v_retry_after := GREATEST(
      1,
      CEIL(EXTRACT(EPOCH FROM (v_ip_window + INTERVAL '15 minutes' - v_now)))::integer
    );
    RETURN QUERY SELECT 'rate_limited'::text, NULL::uuid, NULL::uuid, NULL::text, NULL::text, v_retry_after;
    RETURN;
  END IF;

  SELECT * INTO v_pair
  FROM public.bridge_pair_session
  WHERE code_lookup = p_code_lookup
  FOR UPDATE SKIP LOCKED;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'not_found'::text, NULL::uuid, NULL::uuid, NULL::text, NULL::text, 0;
    RETURN;
  END IF;

  IF v_pair.status <> 'pending' THEN
    RETURN QUERY SELECT 'already_used'::text, NULL::uuid, NULL::uuid, NULL::text, NULL::text, 0;
    RETURN;
  END IF;

  IF v_pair.expires_at <= v_now THEN
    UPDATE public.bridge_pair_session
    SET status = 'expired'
    WHERE id = v_pair.id;
    RETURN QUERY SELECT 'expired'::text, NULL::uuid, NULL::uuid, NULL::text, NULL::text, 0;
    RETURN;
  END IF;

  INSERT INTO public.bridge_device (
    company_id,
    user_id,
    device_name,
    os,
    arch,
    agent_version,
    public_key_spki,
    key_fingerprint,
    tally_port,
    status,
    last_seen_at
  ) VALUES (
    v_pair.company_id,
    v_pair.user_id,
    pg_catalog.left(pg_catalog.btrim(p_device_name), 120),
    pg_catalog.left(pg_catalog.btrim(p_os), 32),
    pg_catalog.left(pg_catalog.btrim(p_arch), 32),
    pg_catalog.left(pg_catalog.btrim(p_agent_version), 32),
    p_public_key_spki,
    p_key_fingerprint,
    LEAST(65535, GREATEST(1, COALESCE(p_tally_port, 9000))),
    'paired',
    v_now
  )
  RETURNING id INTO v_device_id;

  UPDATE public.bridge_pair_session
  SET status = 'claimed',
      claimed_device_id = v_device_id,
      claimed_at = v_now
  WHERE id = v_pair.id;

  INSERT INTO public.bridge_event_log (company_id, device_id, event_type, severity, detail)
  VALUES (
    v_pair.company_id,
    v_device_id,
    'pair_claimed',
    'info',
    pg_catalog.jsonb_build_object('os', p_os, 'arch', p_arch, 'agent_version', p_agent_version)
  );

  RETURN QUERY SELECT
    'ok'::text,
    v_device_id,
    v_pair.company_id,
    v_pair.user_id,
    v_pair.masked_company_label,
    0;
END;
$$;

CREATE OR REPLACE FUNCTION public.resolve_bridge_device_auth(
  p_device_id uuid
)
RETURNS TABLE (
  device_id uuid,
  company_id uuid,
  user_id text,
  public_key_spki text,
  status text,
  revoked_at timestamptz,
  expected_tally_company text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    d.id AS device_id,
    d.company_id,
    d.user_id,
    d.public_key_spki,
    d.status,
    d.revoked_at,
    b.tally_company_name AS expected_tally_company
  FROM public.bridge_device d
  LEFT JOIN public.bridge_company_binding b
    ON b.device_id = d.id AND b.company_id = d.company_id AND b.is_active = true
  WHERE d.id = p_device_id
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.claim_bridge_v2_pair_session(text, text, text, text, text, text, text, text, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.resolve_bridge_device_auth(uuid) FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app') THEN
    GRANT EXECUTE ON FUNCTION public.claim_bridge_v2_pair_session(text, text, text, text, text, text, text, text, integer) TO app;
    GRANT EXECUTE ON FUNCTION public.resolve_bridge_device_auth(uuid) TO app;
  END IF;
END $$;
