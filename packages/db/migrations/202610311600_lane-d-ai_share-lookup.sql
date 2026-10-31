-- A shared report link has no session, so the token itself is the capability.
-- This function resolves only the two ids that own the token; the report and
-- its blocks are then read inside that tenant's own transaction, and no
-- accounting table is exposed on the shared path.

BEGIN;

CREATE OR REPLACE FUNCTION ai_share_lookup(token text)
RETURNS TABLE (company_id uuid, user_id text)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT r.company_id, r.user_id
  FROM ai_report r
  WHERE r.share_token = token
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION ai_share_lookup(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ai_share_lookup(text) TO "app";

COMMIT;
