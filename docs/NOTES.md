# docs/NOTES.md — official library/API references consulted

Pinned versions and sources (accessed 27 Oct 2026):

- PostgreSQL 17 (docker `postgres:17-alpine`, matches `packages/db` target):
  - Row Security Policies incl. `FORCE ROW LEVEL SECURITY`, superuser/BYPASSRLS bypass: https://www.postgresql.org/docs/17/ddl-rowsecurity.html
  - `set_config(name, value, is_local)` / `current_setting(name, missing_ok)`: https://www.postgresql.org/docs/17/functions-admin.html
    - `is_local = true` applies only during the current transaction (SET LOCAL semantics); reset at commit/rollback. `current_setting(..., true)` returns NULL when missing.
- postgres.js 3.4.9 (`packages/db` dependency): https://github.com/porsager/postgres
  - `sql.begin()` runs the callback on a single checked-out connection for the transaction; tenant context must be set inside that same transaction.
- Better Auth 1.7.12:
  - Next.js integration (catch-all route, handler): https://better-auth.com/docs/integrations/next
  - basePath option: https://github.com/better-auth/better-auth/blob/next/docs/content/docs/reference/options.mdx
  - trustedOrigins (CSRF protection, open redirect prevention): https://github.com/better-auth/better-auth/blob/next/docs/content/docs/reference/security.mdx
  - Cross-subdomain cookies: https://github.com/better-auth/better-auth/blob/next/docs/content/docs/concepts/cookies.mdx
  - Email OTP plugin: https://better-auth.com/docs/plugins/email-otp
  - Organization plugin: https://better-auth.com/docs/plugins/organization
- Drizzle ORM 0.45.4 / drizzle-kit 0.30.1: https://orm.drizzle.team/

## Decisions

### Better Auth organization plugin
**Decision: NOT adopted.** The Better Auth organization plugin creates its own tables (`organization`, `organizationMember`, `organizationRole`, optionally `team` and `teamMember`) which would create a parallel tenant model to our existing `company` and `membership` tables. This would introduce:
- Data duplication and synchronization complexity
- Conflicting source of truth for tenancy
- Migration overhead to maintain two systems
- Confusion in the codebase about which model to use

Our existing model (`company` + `membership` with role field) already serves the same purpose and is the source of truth for our domain. We will continue using our own model and build plan/entitlement logic on top of it.
