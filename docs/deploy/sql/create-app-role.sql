-- Least-privilege application runtime role for Supabase / Postgres.
-- Run this once as Postgres owner in Supabase SQL Editor, then set DATABASE_URL
-- in Vercel to connect as `indisoftpro_app` via Supavisor transaction pooler (:6543).
--
-- SECURITY REQUIREMENTS:
--   - NEVER grant SUPERUSER or BYPASSRLS to this runtime role.
--   - Replace the placeholder password immediately via:
--       ALTER ROLE indisoftpro_app WITH PASSWORD '<STRONG_RANDOM_PASSWORD>';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'indisoftpro_app') THEN
    CREATE ROLE indisoftpro_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOREPLICATION;
  END IF;
END
$$;

ALTER ROLE indisoftpro_app WITH NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOREPLICATION;
ALTER ROLE indisoftpro_app SET statement_timeout = '30s';
ALTER ROLE indisoftpro_app SET idle_in_transaction_session_timeout = '60s';

GRANT USAGE ON SCHEMA public TO indisoftpro_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO indisoftpro_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO indisoftpro_app;

-- Ensure future tables/sequences created by migrations are also accessible to the runtime role
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO indisoftpro_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO indisoftpro_app;
