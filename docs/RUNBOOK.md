# Operations runbook

**Status: engineering-verified for repository-local commands; not production-approved.**
Production deployment configuration and provider-side procedures are not represented in this
repository. Do not use this document as authorization to change production.

## Local development and isolated QA

- Install from the lockfile with `pnpm install --frozen-lockfile`.
- Start local apps with `pnpm dev` (app on port 3000, accounts on port 3001).
- Apply local schema and reference data with `pnpm db:migrate`; this includes the HSN/SAC
  master used by title-based item tax recommendations.
- Provision the checkout-owned QA database with `pnpm qa:up`, then check it with
  `pnpm qa:doctor`. The QA port and credentials are owned by `.qa/qa.env`; do not copy them into
  the root `.env`.
- `pnpm qa:reset` drops and recreates only this checkout's `hisab_qa` database. It requires the
  explicit reset authorization guard, then reapplies schema and global GST/HSN reference data. It
  is not part of routine startup or this runbook's normal gate.
- CI currently runs typecheck, lint, unit tests, build, and the Playwright suite in
  `.github/workflows/ci.yml`.

## Environment configuration inventory

`.env.example` lists the core application URL and integration variables. It contains placeholders,
not credentials; QA/test-only switches are intentionally excluded. The code validates `APP_URL` and
`ACCOUNTS_URL`, but there is not yet a complete runtime check that lists all missing required
variables. Treat this as an inventory, and do not deploy until the required values have been
confirmed in the deployment platform's secret store.

`BETTER_AUTH_SECRET` must be at least 32 characters and identical in both the accounts and app
runtime environments. In production, `COOKIE_DOMAIN` must be the shared parent domain of both
HTTPS app URLs. Startup validation rejects missing or mismatched cookie-domain configuration so
session verification cannot silently differ between apps.

| Purpose              | Variables                                                                                                                                                       |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Database             | `DATABASE_URL`                                                                                                                                                  |
| Auth and app origins | `BETTER_AUTH_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `COOKIE_DOMAIN`, `APP_URL`, `ACCOUNTS_URL`, `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_ACCOUNTS_URL` |
| Optional hosted AI   | `GEMINI_API_KEY`, `GEMINI_MODEL`                                                                                                                                |
| Optional email       | `RESEND_API_KEY`, `REMINDER_FROM_EMAIL`                                                                                                                         |
| Scheduled jobs       | `QSTASH_TOKEN`, `QSTASH_CURRENT_SIGNING_KEY`, optional `QSTASH_URL`; local-only `JOB_RUNNER_SECRET` and `JOB_RUNNER_URL`                                        |

`QA_MODE`, `QA_PORT`, and QA credentials are generated and validated by the QA scripts. Do not
set them for production.

## Deployment, migrations, and rollback

The repository defines CI but no deployment workflow or provider project configuration. Confirm
the app/accounts projects, domains, environment scopes, and rollback controls with the deployment
owner before release. Build and verify both apps in CI; do not treat `/api/health` as database
readiness.

The root `pnpm db:migrate` command runs Drizzle migrations and then the idempotent lane migration
runner. Drizzle schema migrations are in `packages/db/drizzle`; lane SQL is in
`packages/db/migrations` and is applied transactionally by filename. Review migration SQL and
take a verified backup before applying it to any persistent environment.

There is no down-migration command or repository-defined deployment rollback. Prefer a forward
corrective migration. Roll back application code only after checking that the current database
schema remains compatible with that version. Provider-specific release rollback steps must be
confirmed before production use.

## Backups and restores

No automated backup schedule or restore drill is defined in this repository. An authorized
operator should configure a protected `PGSERVICEFILE`/`PGPASSFILE`, store backups outside the
application host, and never put a database password in command arguments or logs. Example
commands use connection service names instead of embedding credentials:

```text
pg_dump --format=custom --no-owner --file "$BACKUP_FILE" "service=$SOURCE_PGSERVICE"
pg_restore --list "$BACKUP_FILE"
pg_restore --no-owner --dbname "service=$SCRATCH_PGSERVICE" "$BACKUP_FILE"
```

Restore only into a separately provisioned, empty scratch database, then run integrity checks
before recording restore timing. Never point `pg_restore` at the source database. This procedure
has not yet been executed as a QA backup/restore drill.

## Scheduled jobs and incidents

The production job endpoint is `POST /api/jobs/run`. It accepts a valid QStash signature or the
local `JOB_RUNNER_SECRET` bearer credential. Production scheduling should use QStash and its
signing key; the repository does not define the production schedule cadence. The local
`apps/app/scripts/jobs-runner.mjs` invokes the endpoint every minute and is for development only.

Both apps expose `/api/health` as a non-cacheable liveness endpoint; it does not check the
database, migrations, or scheduler. Structured request-ID logging and an error-boundary
“Copy details” workflow are not implemented yet. During an incident, avoid logging customer
content, credentials, or amounts; preserve timestamps and non-sensitive provider/request
identifiers, and pause the external schedule through its provider console if needed. Escalation
contacts and provider-specific incident procedures remain to be supplied by the service owner.
