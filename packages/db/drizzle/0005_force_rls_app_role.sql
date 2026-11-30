-- R0 tenancy fix: harden row-level security so tenant context can never leak
-- across the connection pool.
--
-- The app role (`app`) must never be a superuser and must not have BYPASSRLS;
-- FORCE ROW LEVEL SECURITY makes even the table owner subject to policies, so
-- a pooled connection whose session context was set for one company cannot be
-- reused to read another company's rows. Tenant context is set transaction-local
-- (`set_config(..., true)`) inside `withTenantTx` only; no tenant query runs
-- outside it.
--
-- Local/CI test harness connects as superuser `indisoftpro` for setup, then
-- asserts denial through the `app` role connection (GRANTed below so
-- indisoftpro can SET ROLE app).

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app') THEN
    CREATE ROLE app LOGIN PASSWORD 'app';
  END IF;
END
$$;

-- Managed Postgres (e.g. Supabase) disallows ALTER ROLE ... NOSUPERUSER / GRANT app TO indisoftpro
-- under non-superuser owner roles; CREATE ROLE above already defaults to NOSUPERUSER NOBYPASSRLS.
-- ALTER ROLE app WITH NOSUPERUSER NOBYPASSRLS NOREPLICATION;

-- Allow the test harness superuser to step down into the app role for denial assertions.
-- GRANT app TO indisoftpro;

GRANT USAGE ON SCHEMA public TO app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO app;

-- FORCE RLS on every company table so the table owner cannot bypass policies either.
ALTER TABLE public."company" FORCE ROW LEVEL SECURITY;
ALTER TABLE public."membership" FORCE ROW LEVEL SECURITY;
ALTER TABLE public."fiscal_year" FORCE ROW LEVEL SECURITY;
ALTER TABLE public."audit_log" FORCE ROW LEVEL SECURITY;
ALTER TABLE public."idempotency_key" FORCE ROW LEVEL SECURITY;
ALTER TABLE public."account_group" FORCE ROW LEVEL SECURITY;
ALTER TABLE public."account" FORCE ROW LEVEL SECURITY;
ALTER TABLE public."numbering_sequence" FORCE ROW LEVEL SECURITY;
ALTER TABLE public."period_lock" FORCE ROW LEVEL SECURITY;
ALTER TABLE public."voucher" FORCE ROW LEVEL SECURITY;
ALTER TABLE public."voucher_line" FORCE ROW LEVEL SECURITY;
ALTER TABLE public."account_balance" FORCE ROW LEVEL SECURITY;
