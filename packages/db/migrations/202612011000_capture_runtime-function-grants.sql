-- Capture pairing SECURITY DEFINER RPCs must be callable by the actual runtime
-- login as well as the local `app` role. The runtime login is not a member of
-- `app`, so grant only these four required functions to each known app role.
REVOKE ALL ON FUNCTION public.consume_capture_pair_rate_limit(TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.claim_capture_session_by_pin(TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.claim_capture_session_by_token(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.resolve_capture_session_bearer(TEXT, TEXT) FROM PUBLIC;

DO $$
DECLARE
  app_role text;
BEGIN
  FOREACH app_role IN ARRAY ARRAY['app', 'indisoftpro_app']
  LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = app_role) THEN
      EXECUTE format(
        'GRANT EXECUTE ON FUNCTION public.consume_capture_pair_rate_limit(TEXT, TEXT) TO %I',
        app_role
      );
      EXECUTE format(
        'GRANT EXECUTE ON FUNCTION public.claim_capture_session_by_pin(TEXT, TEXT, TEXT, TEXT, TEXT) TO %I',
        app_role
      );
      EXECUTE format(
        'GRANT EXECUTE ON FUNCTION public.claim_capture_session_by_token(TEXT, TEXT, TEXT, TEXT) TO %I',
        app_role
      );
      EXECUTE format(
        'GRANT EXECUTE ON FUNCTION public.resolve_capture_session_bearer(TEXT, TEXT) TO %I',
        app_role
      );
    END IF;
  END LOOP;
END $$;
