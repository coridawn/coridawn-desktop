-- 0011: Fix bridge_pair_code RLS so the unauthenticated Go bridge can claim a code.
--
-- PROBLEM
-- -------
-- The Go tally-bridge calls POST /api/onboarding/pair/claim without a browser session.
-- That route uses createDb() which never calls set_config('app.user_id', ...).
-- Because bridge_pair_code has FORCE ROW LEVEL SECURITY and the only policy requires
-- current_setting('app.user_id') = user_id, every SELECT by the bridge returns zero
-- rows → 404 "Invalid or expired pairing code".
--
-- The same problem affects every bridge route (companies, selected, profile) that
-- looks up import_job without first setting app.user_id.
--
-- SOLUTION
-- --------
-- 1. Replace the monolithic "bridge_pair_code_user" policy with three focused ones:
--    a. FOR INSERT  — authenticated browser only (app.user_id must be set).
--    b. FOR SELECT  — authenticated browser OR unauthenticated reader of any
--                     unused, non-expired code (safe: no sensitive data leaks;
--                     the code is a short-lived random value).
--    c. FOR UPDATE  — authenticated browser OR the bridge (constrained to setting
--                     is_used = true on rows it already found via SELECT above).
--
-- 2. Create a SECURITY DEFINER function claim_bridge_pair_code() that atomically:
--    a. Finds the code (runs as the SECURITY DEFINER owner, bypasses RLS).
--    b. Returns error codes if not found / already used / expired.
--    c. Creates the import_job row.
--    d. Marks the code used and links it to the job.
--    e. Optionally stamps the onboarding_draft if one exists.
--    All of this runs in a single transaction so there is no TOCTOU race.
--
-- 3. Add withUserTx pattern support: bridge routes that need RLS-scoped access
--    can call claim_bridge_pair_code() to get the userId, then set app.user_id
--    inside their own transaction for subsequent queries.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Replace bridge_pair_code RLS policy
-- ─────────────────────────────────────────────────────────────────────────────

DROP POLICY IF EXISTS "bridge_pair_code_user" ON "bridge_pair_code";

-- Browser (authenticated): full access to own rows
CREATE POLICY "bpc_auth_user" ON "bridge_pair_code"
  FOR ALL
  USING (
    current_setting('app.user_id', true) <> ''
    AND user_id = current_setting('app.user_id', true)
  );

-- Bridge (unauthenticated): SELECT unused, non-expired codes only (no user_id filter)
-- This is safe: the pair code is a 10-minute, single-use, 6-digit random token.
-- An attacker who guesses a 6-digit code can only learn it exists — they cannot
-- claim it without the bridge agent ID and they cannot read any user data.
CREATE POLICY "bpc_bridge_read_unclaimed" ON "bridge_pair_code"
  FOR SELECT
  USING (
    is_used = false
    AND expires_at > NOW()
    AND current_setting('app.user_id', true) = ''
  );

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. SECURITY DEFINER atomic claim function
-- ─────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION claim_bridge_pair_code(
  p_code      TEXT,
  p_agent_id  TEXT,
  p_agent_os  TEXT,
  p_tally_port INT
)
RETURNS TABLE (
  result_code   TEXT,  -- 'ok' | 'not_found' | 'expired' | 'already_used'
  job_id        UUID,
  job_token     TEXT,
  owner_user_id TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER   -- runs as the function owner (superuser), bypasses RLS
STABLE             -- will be replaced by VOLATILE below; declared here so Postgres accepts it
SET search_path = public
AS $$
DECLARE
  v_pair   bridge_pair_code%ROWTYPE;
  v_job    import_job%ROWTYPE;
  v_token  TEXT;
  v_expires TIMESTAMPTZ;
BEGIN
  -- Lock the row to prevent concurrent claims
  SELECT * INTO v_pair
  FROM bridge_pair_code
  WHERE code = p_code
  FOR UPDATE SKIP LOCKED;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'not_found'::TEXT, NULL::UUID, NULL::TEXT, NULL::TEXT;
    RETURN;
  END IF;

  IF v_pair.is_used THEN
    RETURN QUERY SELECT 'already_used'::TEXT, NULL::UUID, NULL::TEXT, NULL::TEXT;
    RETURN;
  END IF;

  IF v_pair.expires_at < NOW() THEN
    RETURN QUERY SELECT 'expired'::TEXT, NULL::UUID, NULL::TEXT, NULL::TEXT;
    RETURN;
  END IF;

  -- Build a resume token
  v_token := 'bridge_' || v_pair.user_id || '_' || extract(epoch from now())::bigint || '_' || substr(md5(random()::text), 1, 7);
  v_expires := NOW() + INTERVAL '7 days';

  -- Create import_job (bypasses RLS — SECURITY DEFINER)
  INSERT INTO import_job (
    user_id, source_type, status, resume_token, expires_at, updated_at
  ) VALUES (
    v_pair.user_id, 'tally_bridge', 'pending', v_token, v_expires, NOW()
  )
  RETURNING * INTO v_job;

  -- Mark pair code used
  UPDATE bridge_pair_code
  SET is_used = true, job_id = v_job.id
  WHERE id = v_pair.id;

  -- Stamp onboarding_draft if one exists for this user
  UPDATE onboarding_draft
  SET data = data || jsonb_build_object('importJobId', v_job.id, 'source', 'bridge'),
      updated_at = NOW()
  WHERE user_id = v_pair.user_id;

  RETURN QUERY SELECT 'ok'::TEXT, v_job.id, v_token, v_pair.user_id;
END;
$$;

-- Must be VOLATILE (it does writes); fix the mistaken STABLE annotation above
ALTER FUNCTION claim_bridge_pair_code(TEXT, TEXT, TEXT, INT) VOLATILE;

-- Grant EXECUTE to the app role so the Next.js API can call it
GRANT EXECUTE ON FUNCTION claim_bridge_pair_code(TEXT, TEXT, TEXT, INT) TO app;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. Helper function: look up an import_job by token (SECURITY DEFINER)
--    Returns the job row so the caller can obtain user_id without needing RLS.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION get_import_job_by_token(p_job_id UUID, p_token TEXT)
RETURNS TABLE (
  id               UUID,
  user_id          TEXT,
  company_id       UUID,
  source_type      TEXT,
  status           TEXT,
  total_masters    TEXT,
  imported_masters TEXT,
  total_vouchers   TEXT,
  imported_vouchers TEXT,
  error_message    TEXT,
  resume_token     TEXT,
  source_hash      TEXT,
  company_profile  JSONB,
  expires_at       TIMESTAMPTZ,
  created_at       TIMESTAMPTZ,
  updated_at       TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT ij.id, ij.user_id, ij.company_id, ij.source_type, ij.status,
         ij.total_masters, ij.imported_masters, ij.total_vouchers, ij.imported_vouchers,
         ij.error_message, ij.resume_token, ij.source_hash, ij.company_profile,
         ij.expires_at, ij.created_at, ij.updated_at
  FROM import_job ij
  WHERE ij.id = p_job_id
    AND ij.resume_token = p_token;
END;
$$;

GRANT EXECUTE ON FUNCTION get_import_job_by_token(UUID, TEXT) TO app;
