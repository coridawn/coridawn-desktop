# INDISOFTPRO — PHASE PROMPT PACK (v7.2)

## How to use

1. One sub-phase = one fresh agent session = one branch (`phase-X-Y-topic`). Paste the **COMMON HEADER** first, then the sub-phase prompt.
2. Do not start a sub-phase until the previous gate is PASS (or PARTIAL with every open item written down and owner-accepted) with real output.
3. Merge to `master` yourself after review. Agents never push and never touch PRODUCTION databases or secrets. They may use the owner's separate SUPABASE_DEV project through the guarded runner (see COMMON HEADER).
4. Use your strongest model for 1-A, 4-A, 4-B, 4-D, 5-B, 5-B2, 7-A, 8-E.
5. CA/CMA inputs: the owner has authorised AI-verified engineering baselines for DEVELOPMENT (v7.2 owner amendment). Agents continue building against them, never label them CA-approved, never enable production rate rows, and keep a PENDING list in docs/ca-signoff.md. Production release is blocked until real CA/CMA review is recorded (Phase 10-C).
6. The v7.2 order of work from the current repo state is the CURRENT QUEUE below. Phases already finished are marked DONE; do not redo them.

---

## COMMON HEADER (paste at the top of every session)

```
Repo: D:\indisoftpro-accounting (Windows PowerShell). Read AGENTS.md first and obey it (v7 constitution: brownfield rules, engine rules E1–E12, UX rules U1–U4, scope guard AS AMENDED by "Owner scope amendment" in docs/Indisoftpro_Phase_Prompts_v7_2.md).
Rules for this session:
- Work on the branch named in the prompt. Create it from the current branch if absent. Never git reset/clean/checkout-over/force-push. Never stage or revert files you did not change. Commit small at green; never push.
- Secrets: never read, print or copy .env values; compare env NAMES only; never print a connection string with credentials (host/db/user only).
- DATABASE TARGETS (three tiers, enforced by src/server/db/target-guard):
  1. LOCAL_DOCKER (127.0.0.1, database name ends _test): ALL automated tests, resets, benchmarks, fixtures-with-cleanup, property/concurrency tests, Playwright.
  2. SUPABASE_DEV (the owner's separate dev project, identified by project ref in config/db-targets.json): allowed for running the app on localhost with real data, UI checks, and migrations through the guarded `db:migrate:dev` runner only. Never run test suites, resets, truncates, benchmarks or bulk deletes against it. Data created there is clearly labelled.
  3. PRODUCTION Supabase/Upstash/Cashfree live: forbidden for agents. The guard refuses any ref in the production denylist or not on the allowlist.
- No new code may use Prisma or NextAuth. Do not add dependencies outside the target stack without stating why.
- Scope: follow the amended scope guard. If a task touches an ambiguous accounting/tax rule that the repo cannot settle: isolate THAT question, document it in docs/ca-signoff.md, continue unrelated work. Never invent rates, sections, effective dates or rounding rules.
- Status vocabulary (never interchange): AI-verified · engineering-verified · owner-authorised-for-development · CA/CMA-reviewed · production-approved. Never write "CA-approved/certified" unless a real review is recorded.
- Evidence: every claimed check shows the exact command, exit code and relevant output. Anything not run is "NOT RUN" with the reason. Never redefine a gate to pass it. Never weaken a kernel invariant (posted-voucher immutability, balance trigger, RLS, audit append-only) to make a test pass.
- Same test failing three times: stop, write docs/diagnosis/<topic>.md.
- Final report sections: A Verdict (PASS / PARTIAL / FAIL) · B Changes (files + reason) · C Gate results table · D Risks & unresolved · E Owner actions · F Git state (branch, HEAD, status, diff --check). Then STOP. Do not start the next sub-phase.
```

## DATABASE CREDENTIALS

Never store project URLs, credentials, or keys in this prompt pack. The owner
creates a separate Supabase DEV project and supplies its project ref and URLs
privately as described in S-1. No production project or credential is an agent
target.

## OWNER SCOPE AMENDMENT (v7.2)

Goal: a complete replacement for Vyapar / Busy / TallyPrime for Indian small businesses, with high automation and AI assistance, and a kernel that is rigorously accurate and very fast. The owner authorises the agent to update the AGENTS.md scope guard accordingly:

- IN SCOPE (add): quotations, sales/purchase orders, delivery challans, proforma invoices, recurring documents, bank reconciliation, GSTR-1/3B data and offline-JSON exports, GSTR-2B matching, batch/serial/expiry and multi-godown stock, TDS/TCS hooks, fixed-asset register, PWA/mobile-first, e-invoice and e-way bill via a GSP (post-launch, credentials + CA required), AI bookkeeping copilot.
- STILL OUT (defer to post-launch): payroll, manufacturing/BOM, multi-branch consolidation, multi-currency.
- Statutory formats and schemas (GST portal JSON, e-invoice schema) must be taken from the official published schema and cited; never reconstructed from memory.

## QUALITY BARS (apply to every phase touching the kernel, documents or reports)

- Money: decimal strings / numeric(18,2) only, zero floats. Property tests (fast-check) default 1,000 runs locally, 10,000 in nightly CI.
- Invariants enforced in the database: balanced vouchers, immutability after posting, reversal-only corrections, company/FY isolation, gapless numbering, append-only audit.
- Proposed performance targets (the agent MEASURES and reports; it never claims a target it did not measure): single voucher post p95 < 50 ms; 100 concurrent posters with no deadlock and no numbering gap; trial balance / P&L / day book p95 < 500 ms at 500k lines and < 2 s at 5M lines; ledger statement p95 < 50 ms; statement timeouts and deadlock-retry in the kernel.
- Integrity job (nightly, per company): total debit = total credit; projection = recomputation from lines (drift = 0); numbering gaps = 0; no POSTED voucher without an audit row. Failures raise a visible alert, never auto-fix silently.
- Every new feature ships with: unit + property tests, a real-DB test, a cross-tenant denial test, i18n keys (en/hi), keyboard + 390px + axe checks.

---

# CURRENT QUEUE (run in this order, one sub-phase per session)

| #                | Sub-phase                                                           | Status                                                                                                       |
| ---------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| —                | Phases 0–4-C, 5-A                                                   | DONE (4-C and 5-A: PASS on engineering baseline; CA/CMA review PENDING)                                      |
| 5-B              | Tax engine, development slice                                       | DONE as PARTIAL (route-crawl/axe PASS in S-1; CA/CMA review PENDING)                                         |
| S-1              | Environments, DB targets, merge hygiene                             | PARTIAL — local gates PASS; `db:migrate:dev` BLOCKED awaiting owner-created DEV project ref and private URLs |
| 4-D              | Kernel performance and integrity certification                      | after S-1                                                                                                    |
| 5-B2             | Tax data: HSN/rate resolver, place of supply, cess, rounding config | after 4-D                                                                                                    |
| 5-C              | Documents and stock                                                 |                                                                                                              |
| 5-D              | Invoice UX and sharing                                              |                                                                                                              |
| 5-E              | Order pipeline (quotation → order → challan → invoice)              |                                                                                                              |
| 5-F              | Inventory advanced                                                  |                                                                                                              |
| 6-A, 6-B, 6-C    | Reports UI, Today, Accountant pack                                  |                                                                                                              |
| 6-D              | GST returns data and 2B matching                                    |                                                                                                              |
| 6-E              | Banking and reconciliation                                          |                                                                                                              |
| 6-F              | Fixed assets and TDS/TCS hooks                                      |                                                                                                              |
| 7-A, 7-B, 7-C    | Tally, reconciliation, Excel/Busy/Vyapar migration                  |                                                                                                              |
| 8-A … 8-E        | Automation, AI chat, scan, commands, bookkeeping copilot            |                                                                                                              |
| 9-A, 9-B         | Entitlements, Cashfree                                              |                                                                                                              |
| 10-A, 10-B, 10-C | Security, reliability, launch (CA sign-off gate)                    |                                                                                                              |
| 11-A, 11-B       | Retail pack                                                         |                                                                                                              |
| 12-A, 12-B       | PWA/offline drafts; e-invoice and e-way bill via GSP                |                                                                                                              |

---

# CATCH-UP PHASES (new in v7.2)

## S-1 — Environments, DB targets, merge hygiene (branch `phase-s1-env`)

```
OBJECTIVE: Make local development smooth without ever putting production at risk, and close the 5-B gaps that were NOT RUN.
TASKS
1. DB target guard: src/server/db/target-guard.ts + config/db-targets.json (allowlist of SUPABASE_DEV project ref(s); denylist of production refs; the owner fills refs; the agent never reads secret values). Every DB entrypoint (app client, migrate runner, scripts, tests) classifies its URL as LOCAL_DOCKER / SUPABASE_DEV / BLOCKED and refuses BLOCKED. Test suites and destructive scripts additionally refuse anything but LOCAL_DOCKER. Unit-test the guard with hosted-looking, prod-ref and lookalike URLs.
2. `npm run db:migrate:dev`: applies SQL migrations to SUPABASE_DEV only (direct URL, checksum table, same runner as local). Print host/db/user only. Document in docs/local-dev.md: runtime uses the transaction pooler with `prepare:false`; migrations use the direct URL; Data API disabled; the app role is non-superuser without BYPASSRLS; the RLS meta-test may run against SUPABASE_DEV in READ-ONLY mode (catalog queries only).
3. `npm run dev:local` (Docker data) and `npm run dev:dev` (SUPABASE_DEV data) so the owner picks the data source explicitly; the shell shows a visible "DEV DATA" badge for SUPABASE_DEV and "LOCAL DOCKER" for Docker.
4. Docker pain: make db:up idempotent and fast; add `restart: unless-stopped` to the compose service; add a `predev:local` check that starts the container if Docker is running and prints a clear one-line message if Docker Desktop is not. Document "Docker Desktop → Settings → Start Docker Desktop when you sign in".
5. Make `npm run test:e2e:production` SELF-CONTAINED: it sets every required env name itself for LOCAL_DOCKER (no dependence on the owner's shell) and fails with a clear message if Docker is down. Then RUN route-crawl, tab-sync, masters, data-management, error-boundary and axe on the production build and report real output (these were NOT RUN in 5-B).
6. Fixture hygiene: tests/golden/invoices-1.json lacks a `round_off_enabled` input on some cases. Add it as an ADDITIVE input field (never change expected values), document it in the fixture README, update the tax-engine test to read it.
7. Git hygiene: review the uncommitted .env.example diff (names only; commit separately if intended); decide whether docs/diagnosis/*.png screenshots belong in the repo (propose .gitignore or Git LFS; do not commit binaries blindly). Produce docs/merge-plan.md: the exact order and commands the owner should use to review and merge phase-4c-reports → phase-4c-stabilize → phase-5a-masters → phase-5b-tax into master, with the gate evidence for each.
8. Fix check:signoff so it FAILS under NODE_ENV=production when docs/ca-signoff.md has any PENDING release-blocking item or any prod_enabled=true rate row; it passes in development. Unit-test both.
GATES: guard tests (including prod-ref lookalikes); db:migrate:dev dry-run output OR BLOCKED with the exact missing owner input; self-contained e2e green with real output; axe zero serious/critical; check:signoff fails in a simulated production run; merge-plan exists; diff --check.
```

## 4-D — Kernel performance and integrity certification (branch `phase-4d-kernel-hardening`) [strongest model]

```
OBJECTIVE: Prove the kernel is accurate under stress and fast, BEFORE documents and stock are built on it. No new features.
TASKS
1. Load fixture generator (LOCAL_DOCKER only): 5M voucher lines across 20 tenants, balanced by construction, in a disposable DB.
2. Benchmarks with EXPLAIN (ANALYZE, BUFFERS): post (single and batch), reverse, amend, trial balance, P&L, balance sheet, day book, ledger statement. Report p50/p95/p99 and compare with the Quality Bars. Add or adjust indexes (partial/covering), statement timeouts and prepared-query paths where the evidence supports it. Evaluate declarative partitioning of voucher_line by company/FY as a DESIGN note only.
3. Concurrency: 100–200 concurrent posts per company and across companies: no deadlock (retry policy documented), gapless numbering, projections equal recomputation, idempotency keys honour replays.
4. Property and fuzz tests: random balanced vouchers always accepted; any perturbation rejected; reverse returns exact prior balances; amend = reverse + repost; period locks respected; TZ=Asia/Kolkata and UTC.
5. Integrity job `src/server/jobs/integrity-check` (nightly via QStash-ready handler, locally invokable): the four checks in the Quality Bars, per company, with a visible result record.
6. Hot-path hygiene: no N+1 inside the kernel, single round-trip validation where possible, no float anywhere (grep proof).
GATES: all measured numbers in docs/diagnosis/kernel-perf-<date>.md with commands; targets met or each miss explained with a fix plan; concurrency and property suites green; integrity job green on generated data and RED on a deliberately corrupted copy.
```

## 5-B2 — Tax data and resolver (branch `phase-5b2-tax-data`) [strongest model]

```
OBJECTIVE: Turn the development tax engine into a data-driven, effective-dated system without inventing any rule.
TASKS
1. Tables (SQL migrations + RLS where tenant-scoped): tax_rate, tax_rule (condition → rate row), effective-dated, with rule_source, verification_status, dev_enabled, prod_enabled (default false). Company settings: round-off enablement and rule.
2. HSN/SAC → rate resolver reading ONLY rows whose rule_source cites an official notification/tariff reference. If you can fetch the official GST rate schedule or notifications, import rows WITH citations and mark verification_status accordingly; anything you cannot cite stays out and is listed in docs/ca-signoff.md.
3. Place of supply: implement the documented decision table for goods/services between registered/unregistered parties, SEZ and export; unspecified cases return UNRESOLVED (never a guess).
4. Cess (ad valorem and specific) as DATA-driven fields; reverse charge as a flag with rule rows; composition-scheme and exempt/nil/non-GST treatments as explicit treatments.
5. Rate-change boundary tests, FY boundary tests, golden invoices still exact, property tests that totals equal the sum of lines under the company round-off rule.
GATES: no hard-coded rates (grep); every dev row cites a source; production rows remain disabled; UNRESOLVED paths return explicit errors and are tested; typecheck/unit/db/security/build green.
```

---

# PHASE 0 — CLOSEOUT AND BASELINE (DONE)

## 0-A — Git, CI, secrets (branch `phase-0a-baseline`)

```
OBJECTIVE: Preserve all P0-A work safely and give the repo a gating CI.
TASKS
1. Record git status/branch/HEAD/diff --stat. Create branch phase-0a-baseline. Commit the P0-A work in logical commits (auth/tenant, tally routes+worker, bridge Go+tests, tests, docs, .env.example). Do NOT commit .env, build outputs, node_modules. Leave CLAUDE.md deletion as its own explicit commit "chore: remove CLAUDE.md" only if the owner's AGENTS.md/roadmap says it is intended; otherwise leave it unstaged and report.
2. Decide on the tracked bridge .exe: report its size; propose (do not execute) moving binaries to GitHub Releases/Git LFS; add a docs/bridge-release.md with build, hash, and smoke-test steps. Keep the current binary tracked for now.
3. Secrets: run a history scan for committed secrets with a tool already available offline (or a documented regex scan) and report file/commit/type ONLY, never values. Add .gitignore checks. List credentials that need owner rotation (BRIDGE_SECRET and anything that ever appeared in transcripts).
4. CI (.github/workflows/ci.yml) on pull_request and push: Node version pinned from package.json engines/.nvmrc (add .nvmrc matching CI), npm ci, prisma generate, typecheck (tsc --noEmit), eslint on changed files + baseline-allowed list documented in docs/lint-baseline.md, npm run test:security, go vet + go test -race ./... in bridge/, git diff --check. Fix the Windows release workflow to call an existing script (electron:build) — do not otherwise touch Electron.
5. Add scripts: "typecheck", "test", "test:go". Keep existing ones.
GATES: CI workflow file validates (actionlint if available, else yaml parse); local run of every CI step with exit codes; git log shows the commits; secret scan report with zero values printed.
```

## 0-B — Docker Postgres, test DB, characterization (branch `phase-0b-testdb`)

```
OBJECTIVE: A disposable local Postgres 16 and a safe test harness; characterize behaviour we will replace.
TASKS
1. docker-compose.yml: postgres:16 (port 54329, named volume, healthcheck), plus a second logical DB for tests. Add scripts: db:up, db:down, db:reset:test (test DB only). Document in docs/local-dev.md. Verify Docker Desktop is running before use; if not, report BLOCKED.
2. Add Vitest (+ @vitest/coverage-v8) and fast-check as devDependencies. Create vitest config for unit and "db" projects. Keep existing node:test security suite running (do not delete it).
3. Safety guard tests/helpers/assertTestDb.ts: refuse to run if DATABASE URL host is not localhost/127.0.0.1/docker host, or DB name does not end in _test, or URL contains "supabase". Every db test imports it.
4. Apply existing Prisma migrations to the EMPTY test DB (prisma migrate deploy against the test URL only) and report whether replay succeeds from zero. Record failures in docs/diagnosis/prisma-replay.md — do not fix the schema.
5. Characterization tests against the real test DB using the existing Prisma code for: user+company creation/onboarding, membership lookup with isActive, company switching, Tally staged ingest idempotency (same sync twice → no duplicate rows), sync lock. These tests document CURRENT behaviour; mark known-wrong behaviour (e.g. trial balance filter defect) as it.fails with a comment, not fixed.
6. Add a real-DB cross-tenant test: user A requests company B data through the actual membership helper → denied.
GATES: db:up healthy; migrate-from-empty exit code; vitest db project green; assertTestDb refusal test passes for a hosted-looking URL; no Supabase contact.
```

---

# PHASE 1 — DATA-LAYER REBUILD (Drizzle + RLS)

## 1-A — Schema decision and baseline design (branch `phase-1a-schema`) [strongest model]

```
OBJECTIVE: Decide the new slim schema. DESIGN ONLY — no code migration yet.
INPUTS: prisma/schema.prisma (89 models), the audit, the roadmap.
TASKS
1. Classify every Prisma model: KEEP / REDESIGN / DROP / DEFER-HOOK, with one-line reason. Out-of-scope features (payroll, manufacturing, multi-branch, desktop tokens, etc.) are DROP or DEFER-HOOK per AGENTS.md scope guard. No production data exists, so we RE-BASELINE, not migrate data.
2. Produce docs/data-model.md with an ER diagram (mermaid) for: identity (Better Auth tables kept in their own schema `auth`), tenancy (company, membership with role+is_active, fiscal_year, financial_period lock), masters (account_group, ledger/account, contact, item, tax_rate data tables, uom, state), kernel (voucher, voucher_line, numbering_sequence, audit_log), documents (invoice, bill, payment, allocation, credit/debit notes, stock_movement), projections (account_balance, party_outstanding, stock_balance), Tally staging (kept: raw objects, sync, stage, lock; per-company GUID uniqueness; numeric AlterID), billing (plan, subscription, entitlement, webhook_event), ops (idempotency_key, job, notification).
3. For every tenant table specify: company_id NOT NULL, composite UNIQUE (id, company_id), composite FKs on money edges, RLS policy shape, and which role may write. Specify the three DB roles: migrator (owner), app (non-superuser, NO BYPASSRLS), readonly_report.
4. Decide Supabase-pooler rules: runtime uses transaction pooler with postgres.js `prepare: false`; every request runs inside one transaction that does `SELECT set_config('app.company_id', $1, true)` and `app.user_id` (SET LOCAL semantics); migrations use direct URL. Data API disabled.
5. List every non-ORM object (triggers, functions, policies, extensions) to be tracked in docs/raw-sql-objects.md.
6. Open-questions list for the owner (naming, role semantics: owner/admin/accountant/staff/viewer permission matrix). STOP on ambiguous accounting questions.
GATES: documents exist; every Prisma model has a disposition; no code changes; owner approval requested for the permission matrix and DROP list.
```

## 1-B — Drizzle foundation (branch `phase-1b-drizzle`)

```
OBJECTIVE: Stand up Drizzle + postgres.js + SQL migrations + tenant transaction wrapper, with RLS proven on real Postgres.
TASKS
1. Add drizzle-orm, drizzle-kit, postgres (postgres.js), decimal.js. Create src/server/db/{client.ts,schema/*,tenant.ts}. DB access ONLY under src/server/**.
2. withTenantTx(ctx, fn): opens a transaction, sets app.company_id and app.user_id via set_config(...,true), runs fn, commits. Provide withUserTx for user-scoped tables. Fail loudly if companyId is missing.
3. Migrations: SQL files in db/migrations/*.sql (drizzle-kit generate for DDL, hand-written SQL for roles, RLS, FORCE RLS, triggers). A custom runner scripts/db-migrate.ts applies them in order with a checksum table. No `db push` anywhere. Apply from an EMPTY DB in CI.
4. Implement the schema from docs/data-model.md for identity-adjacent + tenancy + staged Tally tables only (accounting tables come in Phase 4). Enable and FORCE RLS on every company_id table with policies using current_setting('app.company_id', true).
5. App role: non-superuser, NO BYPASSRLS. Tests connect as the app role.
6. Meta-test: a DB test enumerates all tables with a company_id column and fails unless relrowsecurity AND relforcerowsecurity are true and at least one policy exists.
7. Real-DB tests: company A context cannot SELECT/INSERT/UPDATE/DELETE company B rows; missing context returns zero rows; composite FK rejects cross-company references; migrations replay from empty twice.
8. Write docs/raw-sql-objects.md.
GATES: db:migrate from empty exit 0; vitest db project green incl. RLS meta-test; typecheck; Prisma untouched.
```

## 1-C — Port modules to Drizzle (strangler) (branch `phase-1c-port`)

```
OBJECTIVE: Move every Prisma caller to Drizzle, module by module, with parity tests.
ORDER: (1) company-access/membership + company switching, (2) onboarding, (3) Tally staged ingest/persist/sync lock/status/manifest, (4) dashboard/report reads that remain, (5) tasks, (6) everything else that imports @/lib/prisma.
RULES
- For each module: parity test first (the Phase 0-B characterization test), implement Drizzle version in src/server/<module>, switch callers, run parity tests, then delete the Prisma path for that module. Never run both ORMs against the same table within one request.
- Introduce defineRoute() and defineAction() in src/server/http: session → requireCompanyAccess(action) from DB (membership + isActive + company active + role permission) → Zod input → idempotency key (where mutating) → audit → handler inside withTenantTx. Convert all existing route handlers and server actions to them. QStash worker routes use defineWorker(): signature verification first, then payload zod (carries companyId), idempotent.
- Money in staged Tally imports: numeric strings + decimal.js, no parseFloat.
- Keep P0-A behaviour: bounded bodies, local worker secret, loopback-only diagnostics. Existing handler tests must keep passing (rewrite their mocks to the new layer; keep every denied-access case).
GATES: all migrated-module parity tests green on real DB; handler-boundary tests green; typecheck; grep shows zero imports of @prisma/client in migrated modules; cross-tenant real-DB tests green.
```

## 1-D — Remove Prisma (branch `phase-1d-remove-prisma`)

```
OBJECTIVE: Delete Prisma completely.
TASKS: confirm grep for "@prisma/client|prisma" in src/ is empty except docs; remove prisma/ directory, @prisma/client, prisma, @auth/prisma-adapter (only after Phase 2-C if NextAuth still uses the adapter — if so, STOP and report that 1-D must wait or use a temporary Auth adapter test plan); remove "postinstall: prisma generate"; update CI, Dockerfile/standalone config, electron-builder extraResources references (do not otherwise touch Electron); update docs.
GATES: npm ci from lockfile; typecheck; lint; full test suite; migrate-from-empty; build exit 0; grep proof.
NOTE: NextAuth currently depends on the Prisma adapter, so 1-D is only possible after 2-B. Run 2-A/2-B first if the dependency blocks.
```

---

# PHASE 2 — BETTER AUTH

## 2-A — Server setup (branch `phase-2a-betterauth`)

```
OBJECTIVE: Better Auth running beside NextAuth on Drizzle, database-backed sessions.
TASKS
1. Install better-auth. Use the Drizzle adapter with tables in the `auth` schema (generated via the Better Auth CLI, then reviewed and converted to our SQL migrations). Mount at /api/auth/[...all]. Env: BETTER_AUTH_SECRET, BETTER_AUTH_URL (names only in .env.example).
2. Providers: Google OAuth and email+password with email OTP/verification via Resend. Rate limiting through existing Upstash helpers (Redis holds counters only). Secure cookies, trusted origins, CSRF defaults confirmed.
3. src/server/auth/session.ts: getSession() for defineRoute/defineAction. Session revocation = deleting the session row; add a test that deleting the row denies the next request. Membership deactivation test: next request denied with no JWT staleness.
4. Account linking policy: same verified email links Google to the password account only after verification; document.
5. Do not delete NextAuth yet. Make no UI change beyond a feature flag AUTH_PROVIDER=better|next defaulting to next.
GATES: real-DB tests: sign-up, sign-in, Google callback with mocked provider, OTP verify, wrong OTP lockout, revocation, deactivated membership denied; typecheck.
```

## 2-B — Flows and cutover (branch `phase-2b-auth-flows`)

```
OBJECTIVE: Switch every caller from NextAuth to Better Auth keeping current sign-in UI look.
TASKS: reskin nothing — wire the existing sign-in/sign-up/OTP/error pages to Better Auth; onboarding first-company flow; company switcher stores active company server-side (user_preference table or session field written ONLY after DB membership validation); proxy/middleware uses cookie presence only as a UX redirect (never authorization); desktop-auth routes are frozen—leave them compiling, flagged for deletion; password reset; sign-out everywhere; "active sessions" list in settings.
GATES: Playwright flows (sign-up, Google mocked, OTP, wrong company, revoked session) green; handler tests updated; typecheck; zero authorization decisions based on client-supplied company IDs.
```

## 2-C — Cleanup (branch `phase-2c-remove-nextauth`)

```
OBJECTIVE: Remove NextAuth completely. Delete next-auth, adapter, auth.ts/auth.config.ts legacy, AUTH_* env names (update .env.example), legacy tables if any, docs. Re-run grep proof, all tests, build. If Phase 1-D was waiting, now remove Prisma too.
GATES: zero imports of next-auth; revocation test green; npm ci; build exit 0.
```

---

# PHASE 3 — UI SYSTEM EXTRACTION (look unchanged)

## 3-A — Tokens (branch `phase-3a-tokens`)

```
OBJECTIVE: Extract design tokens from the EXISTING screens. Do NOT restyle.
TASKS: audit current CSS/Tailwind usage (colors, radii, shadows, spacing, typography, z-index, motion durations/easings); produce src/ui/tokens/{colors,typography,spacing,radius,shadow,motion}.ts + CSS variables in globals.css (light and dark if dark exists), mapped into Tailwind v4 @theme. Write docs/design-system.md with before/after screenshots (Playwright) proving pixel-equivalence within tolerance on home, reports, data-management, sign-in. Add an ESLint rule or script that flags raw hex/magic px outside src/ui/tokens (warn first, list baseline).
GATES: visual diff within tolerance; typecheck; docs exist.
```

## 3-B — Components, tables, charts, motion (branch `phase-3b-components`)

```
OBJECTIVE: A consistent component layer on the existing look.
TASKS
- shadcn/ui components themed only through tokens: Button, Input, Select, Dialog, Sheet, Tabs, Toast (sonner), Tooltip, Skeleton, EmptyState (teaching), ErrorState, ForbiddenState, Badge, Card, DatePicker (FY-aware April–March), MoneyInput (decimal string in/out, lakh/crore display), GSTIN input with checksum, CommandPalette (cmdk).
- DataTable on TanStack Table + TanStack Virtual: sorting, column visibility, sticky header, keyboard navigation, selection, server pagination/cursor, export hook, density toggle, 390px card fallback.
- Charts on Recharts with token colors, INR compact formatter (₹ lakh/crore), accessible labels, empty/loading states.
- Motion: `motion` for page/panel transitions with a prefers-reduced-motion path; durations from tokens only.
- Storybook is optional; otherwise /dev/ui gallery route disabled in production.
- src/i18n with en + hi (+ Hinglish keys); no hard-coded strings in new components.
GATES: axe (serious/critical = 0) on the gallery; 390px screenshot pass; keyboard-only test on DataTable; typecheck.
```

## 3-C — Polish and live shell (branch `phase-3c-shell`)

```
OBJECTIVE: App shell on live data wiring points, mock data labelled.
TASKS: sidebar/topbar/company switcher/FY selector/command palette; loading.tsx/error.tsx/not-found/forbidden per route group; any screen still on mock data shows a visible "Sample data" banner (AGENTS.md rule 5) or is hidden; performance budget: LCP < 2.5s on dev-prod build of home, JS per route reported; route-crawl smoke with zero console/hydration errors.
GATES: build; start; crawl; axe; Lighthouse numbers reported as measured, not claimed.
```

---

# PHASE 4 — ACCOUNTING KERNEL

## 4-A — Schema and guards (branch `phase-4a-kernel-schema`) [strongest model]

```
PREREQUISITE: seeds/chart.json reviewed by the CA and tests/golden/company-1.json exist. If missing: STOP.
OBJECTIVE: Accounting tables with database-enforced invariants.
TASKS
1. Tables per docs/data-model.md: account_group (Indian default hierarchy from CA seed), account, fiscal_year (April–March), period lock, voucher (type, number, date, status DRAFT/POSTED/REVERSED, reversal_of), voucher_line (account_id, side, amount numeric(18,2) > 0, company_id), numbering_sequence (per company/FY/series, gapless on post), audit_log (append-only), idempotency_key.
2. Composite FKs (voucher_id, company_id) and (account_id, company_id) on every money edge.
3. Triggers (SQL, listed in raw-sql-objects.md): reject POSTED voucher where sum(debit) ≠ sum(credit) (deferred constraint trigger at commit); reject UPDATE/DELETE on POSTED rows except the reversal path; reject lines whose account company ≠ voucher company; reject posting into a locked period or outside the fiscal year; audit_log: revoke UPDATE/DELETE and add a trigger.
4. Only the kernel DB role/function path may write voucher tables: app role gets EXECUTE on kernel SQL functions or the writes flow through src/server/kernel only (boundary test via dependency-cruiser/eslint import rule).
5. DB tests (real Postgres): unbalanced rejected, cross-company rejected, mutated posted row rejected, delete rejected, locked period rejected, numbering gapless under 50 concurrent posts, RLS meta-test still green.
GATES: migrate from empty; DB test suite; fast-check property: any random set of balanced postings is accepted, any unbalanced is rejected.
```

## 4-B — Kernel (branch `phase-4b-kernel`) [strongest model]

```
OBJECTIVE: The single posting kernel in src/server/kernel.
TASKS: createDraft, validate, post, reverse, amend(=reverse+repost), all in one transaction with audit_log, idempotency key, numbering, and projection updates (E8) for account_balance. decimal.js only; amounts are strings at boundaries. Business dates via src/server/time (date type, no timezone drift); run tests with TZ=Asia/Kolkata and UTC. Preview endpoint returns the exact lines that WILL be posted without writing (U3). Voucher types in scope: sales, purchase, receipt, payment, journal, contra, credit note, debit note. No other module may import kernel write functions except documents (Phase 5) — enforce by eslint boundary rule.
GATES: property tests (fast-check) for balance, reversal returns balances to prior state, idempotent replay, concurrency; golden company-1 posts and ties out to CA's expected trial balance EXACTLY; 100% of kernel branches covered; typecheck.
```

## 4-C — Reports and projections (branch `phase-4c-reports`)

```
OBJECTIVE: Correct reports from the ledger (replaces the defective report-engine.ts).
TASKS: SQL (Drizzle sql`` or views) for trial balance, ledger statement, day book, P&L, balance sheet, cash/bank book — filters (company, FY, status=POSTED, date range) applied INSIDE the aggregation; opening balances handled explicitly. Reconcile queries: projection vs recomputed-from-lines must be identical (drift test). No Number/parseFloat. Results as numeric strings. EXPLAIN tests on a generated 500k-line dataset: report P95 targets reported as measured (propose <2s), indexes added. read-models use `use cache` ONLY in src/server/read-models with tags c:{companyId}:..., called after authorization; kernel posting calls updateTag.
GATES: engineering-baseline parity and trial-balance exclusion regressions pass; record EXPLAIN evidence. CA/CMA TB/P&L/BS expectations and original accounting sign-off remain PENDING, so do not claim the original professional-parity gate is met.
```

---

# PHASE 5 — MASTERS, GST, DOCUMENTS

## 5-A — Masters and search (branch `phase-5a-masters`)

```
PREREQUISITE: seeds/states.csv and seeds/uqc.csv copied from the official GST portal master list; tests/fixtures/gstin.json contains synthetic checksum vectors. These fixtures are unreviewed engineering data. Owner authorization permits non-production Phase 5-B development against existing development-enabled rate rows and documented P-10 arithmetic; professional review remains a production gate.
TASKS: contact (customer/vendor, GSTIN validated with checksum, state, credit terms), item (goods/service, HSN/SAC, UoM, tax class reference, opening stock hook), accounts UI (chart tree), bank accounts. Global search (Postgres pg_trgm + unaccent; no external service) across contacts/items/vouchers. CRUD through defineAction with preview, audit, soft delete. DataTable lists, forms with react-hook-form+zod.
GATES: GSTIN fixture tests; RLS meta-test; duplicate-detection; a11y; 390px.
```

## 5-B — Tax engine (branch `phase-5b-tax`) [strongest model]

```
PREREQUISITE: use only existing `dev_enabled` rate rows, preserving their provenance and verification status, and documented P-10 arithmetic. Keep every row `prod_enabled=false`; never invent rates or statutory rules (E7). A tax rate or classification unresolved by the available data stays explicit/unavailable; it does not block independent arithmetic work. CA/CMA review and authoritative references remain required before production use.
TASKS: implement pure `computeLineTax` and `computeDocumentTax` functions with decimal.js using an explicitly selected, effective-dated development row and explicit place-of-supply decision. Cover CGST/SGST/IGST, cess warning where the amount is not modeled, inclusive/exclusive pricing, discounts, and explicit document round-off enablement; do not infer HSN/SAC classifications from incomplete conditions. Keep reverse-charge behavior as a hook unless its rules are documented. Property tests: totals equal the sum of lines under the declared rounding rule; compare against `tests/golden/invoices-1.json` without changing its expected values, and document missing inputs/configuration.
GATES: fixture arithmetic and date-boundary checks pass; property tests pass; no hard-coded tax rates in implementation (grep); no production caller or production-enabled rate rows without CA/CMA sign-off.
```

## 5-C — Documents and stock (branch `phase-5c-documents`)

```
PREREQUISITE: 4-D green; tests/golden/stock-1.json (engineering-draft, hand-derivable).
TASKS: invoice/bill/credit-note/debit-note/receipt/payment as draft→preview→post workflows calling the kernel; allocation of receipts/payments to documents (partial, over, advance); party_outstanding projection; stock_movement + stock_balance projection with weighted-average valuation (FIFO/batches/serials are hooks only); negative-stock policy setting; numbering series; documents are the ONLY module besides kernel allowed to import kernel write functions.
ALSO: expense documents, journal/contra entry screens through the kernel, party statements, opening balances for parties and stock, bank/cash payment modes on receipts and payments, tax from 5-B/5-B2 only.
GATES: golden stock and invoices tie to ledger; outstanding projection drift test; allocation property tests; concurrency test on numbering and stock; kernel perf budgets from 4-D still met with documents enabled.
```

## 5-D — Invoice UX and sharing (branch `phase-5d-invoice-ux`)

```
OBJECTIVE: FreshBooks-simple daily loop on the existing look.
TASKS: invoice composer (keyboard-first line entry, live tax preview, save draft, post), customer list, record payment, expense quick-add, PDF generation server-side (private Supabase Storage, per-company prefix, signed URLs, E11), share link/email via Resend with expiring signed token, WhatsApp share as a wa.me text link only (no API). Industry templates from seeds/industry-templates.json.
GATES: Playwright end-to-end (create customer → invoice → post → PDF → record receipt → report updates); axe; 390px; PDF snapshot test.
```

## 5-E — Order pipeline (branch `phase-5e-orders`)

```
OBJECTIVE: Vyapar/Busy-style sales and purchase flow without touching the ledger until an invoice or bill is posted.
TASKS: quotation/estimate, sales order, purchase order, delivery challan, proforma invoice as NON-POSTING documents; conversion chain quotation → order → challan → invoice with partial fulfilment and remaining-quantity tracking; expiry/validity; stock reservation hook; numbering series per type; PDF/share through 5-D; status lifecycle (draft, sent, accepted, partly fulfilled, closed, cancelled) with audit; only the final invoice/bill posts through the kernel.
GATES: conversion property tests (quantities never exceed ordered), no ledger effect before posting (DB test), cross-tenant tests, Playwright flow quotation → invoice → receipt, axe, 390px.
```

## 5-F — Inventory advanced (branch `phase-5f-inventory`)

```
OBJECTIVE: Close the stock gap against Busy/Tally.
TASKS: batch and expiry, serial numbers, multi-godown (single company, several locations) with transfers, stock adjustments/write-offs with reasons, reorder levels and low-stock list, price lists and UoM conversions, optional FIFO valuation alongside weighted average (company setting, fixed per FY), negative-stock policy per item. Stock valuation always ties to the inventory ledger.
GATES: golden stock cases for each valuation method (hand-derivable, engineering-draft), stock value = inventory account (or documented variance), concurrency tests on stock and batches, drift test.
```

---

# PHASE 6 — LIVE REPORTS, DASHBOARD, TASKS

## 6-A — Reports UI (branch `phase-6a-reports-ui`)

```
TASKS: wire report pages to read-models; drill-down from any figure to ledger → voucher; period/FY selectors; export CSV/XLSX/PDF; remove inert buttons or implement them; print layouts. Aging (receivables/payables), GST summary (from tax data, no portal format), stock summary.
GATES: tie-out invariants: TB total debit = credit; P&L net = BS reserves movement; AR aging total = AR control account; stock value = inventory account (or documented variance). All tested on golden data.
```

## 6-B — Today, search, tasks (branch `phase-6b-today`)

```
TASKS: replace the mock dashboard with live KPIs (cash, receivables, payables, sales trend, overdue invoices), recent activity from audit_log, tasks/inbox (overdue follow-ups, unreconciled items) via QStash-scheduled generation (idempotent, signature-verified, carries companyId). Remove mock-data.ts and test-data imports.
GATES: grep proves no mock data on production routes; empty/loading/error states; crawl; axe; numbers equal the report layer.
```

## 6-C — Accountant pack (branch `phase-6c-accountant`)

```
PREREQUISITE: seeds/compliance_calendar.csv from the CA.
TASKS: accountant role/invite (expiring one-use token, permission matrix tests), export pack (TB, ledgers, day book, GST summary, as a signed-URL zip), period lock UI, audit trail viewer, compliance calendar reminders.
GATES: role matrix tests per route; lock enforcement test; export contents tie to reports.
```

## 6-D — GST returns data and 2B matching (branch `phase-6d-gst-returns`)

```
PREREQUISITE: official published offline-tool JSON schema versions for GSTR-1 and GSTR-3B, cited in docs (do not reconstruct from memory). If unavailable, STOP this sub-phase and report.
TASKS: outward-supply tables (B2B, B2CL, B2CS, CDNR, exports, HSN summary, document series) and a GSTR-3B summary computed from posted data with drill-down; offline JSON export per the cited schema; GSTR-2B JSON import and invoice-level matching against purchase bills (exact, tolerance, missing, extra) with a review screen; return-period lock integration.
GATES: summary totals tie to the ledger; export validates against the cited schema; matching tests with seeded mismatches; CA review item recorded as PENDING.
```

## 6-E — Banking and reconciliation (branch `phase-6e-banking`)

```
TASKS: bank statement CSV/XLS import (templates for common Indian banks, user-mappable), duplicate-line protection, reconciliation workspace (match statement lines to vouchers, create missing entries as drafts), cheque/PDC register, UPI QR on invoices (static QR from the company's UPI ID, no gateway dependency), cash book and bank book tie-outs.
GATES: reconciled balance = bank ledger balance (or listed variance); idempotent re-import; drafts only from suggestions; a11y; 390px.
```

## 6-F — Fixed assets and TDS/TCS hooks (branch `phase-6f-assets-tds`)

```
PREREQUISITE: depreciation methods and rates are DATA with cited sources; unspecified rates stay unavailable.
TASKS: fixed-asset register, additions/disposals, depreciation run as a draft journal through the kernel, schedule report; TDS/TCS section and rate tables as data with sources, deduction hooks on vendor bills and payments, outstanding-TDS report. Nothing is enabled for production without CA/CMA review.
GATES: depreciation property tests, ledger tie-out, cross-tenant tests, PENDING items recorded in docs/ca-signoff.md.
```

---

# PHASE 7 — TALLY AND EXCEL MIGRATION

## 7-A — Full Tally import (branch `phase-7a-tally-import`) [strongest model]

```
PREREQUISITE: three anonymised Tally company exports from the owner/CA.
TASKS: extend the existing staged pipeline (keep raw capture, hashes, stages, QStash, locks, the Go bridge) with groups, ledgers, stock items/units, vouchers (all in-scope types), opening balances, bill-wise details. Map Tally → our chart with a mapping table and visible exceptions list. Voucher import goes through the kernel as POSTED-by-import with source_guid, per-company GUID uniqueness, numeric AlterID; idempotent re-import and interrupted-resume. Unsupported voucher types go to an "unmapped" queue, never silently dropped. No parseFloat; amounts as strings.
GATES: import each fixture twice → zero duplicates; source TB equals our TB exactly or every difference is listed as an exception; kill-and-resume test; cross-tenant import denied.
```

## 7-B — Reconciliation and export (branch `phase-7b-reconcile`)

```
TASKS: reconciliation report (Tally trial balance, stock summary, bills receivable/payable vs ours; difference table); sign-off record in audit_log; export back to Tally-importable XML for vouchers/masters (documented supported versions); incremental sync design implemented only if 7-A is green.
GATES: reconciliation on all three fixtures = 0 unexplained difference; exported XML parses with the project's XML schema checks.
```

## 7-C — Excel/CSV and wizard (branch `phase-7c-excel`)

```
TASKS: Busy/Vyapar/Excel templates for masters, opening balances, items, invoices; upload to private Storage; column mapper UI with preview and per-row errors; chunked idempotent import via QStash through the kernel; downloadable error report; one "Switch from Tally/Busy/Vyapar" wizard shell.
GATES: round-trip fixtures; malformed-file tests; 50k-row import within memory/time budget reported as measured.
```

---

# PHASE 8 — AUTOMATION AND AI

(Boundary rule E9: src/server/ai and src/server/automation must NOT import kernel write functions; an eslint/dependency-cruiser test enforces it. AI creates DRAFTS only.)

## 8-A — Automation (branch `phase-8a-automation`)

```
TASKS: recurring invoices, payment reminders (Resend), due-date schedules, bank-statement CSV import with rule-based matching suggestions (no bank feeds), all producing drafts/suggestions with preview and approval. Jobs: QStash, signed, idempotent, per-company, visible dead-letter list. Rate limits and per-plan quotas hook.
GATES: replay-safe tests; boundary test; user approval required before any posting.
```

## 8-B — AI chat (branch `phase-8b-ai-chat`)

```
TASKS: Vercel AI SDK + Gemini behind an AiProvider interface (swappable, mockable). Read-only agent whose tools are named report functions only (TB, P&L, aging, stock summary, search). Redaction layer before any customer data leaves; consent screen; paid-tier key required for customer data (free tier disabled for company data); every answer cites the report/tool + period used; evals: 50 golden questions with numeric exactness thresholds measured against the report layer; prompt-injection tests via invoice text fields.
GATES: eval pass rate reported with thresholds agreed with the owner; zero write tools (test); redaction tests.
```

## 8-C — Scan-to-draft (branch `phase-8c-scan`)

```
TASKS: upload bill/receipt image/PDF → extraction (structured JSON via AiProvider, strict zod) → DRAFT bill/expense with confidence flags → human review screen with preview before posting. Store originals privately. Duplicate-bill detection.
GATES: extraction eval on a labelled fixture set; draft-only boundary test; malicious-file tests; size/type limits.
```

## 8-D — Voice and commands (branch `phase-8d-commands`)

```
TASKS: command palette natural-language commands ("invoice Sharma ₹5000 for 3 days") → parsed into a draft with preview; Hindi/Hinglish parsing; optional voice input via browser speech API; never auto-post.
GATES: parse eval set; drafts only; i18n keys complete.
```

## 8-E — AI bookkeeping copilot (branch `phase-8e-copilot`) [strongest model]

```
OBJECTIVE: Natural language, scanning and learning that save typing, while the kernel stays the only writer.
TASKS: (1) "Talk to your books": natural-language entry in English/Hindi/Hinglish ("got 5000 from Sharma by UPI", "paid electricity 2300 cash") parsed into a DRAFT voucher with preview; (2) smart ledger/category suggestions learned per company from posted history (deterministic features first, AI fallback, with confidence and one-click correction that feeds back); (3) duplicate and anomaly detection (duplicate bills, unusual amounts, odd-hour postings, GST mismatches) as suggestions; (4) bulk scan inbox: many bill/receipt images or PDFs become drafts with confidence flags (email-in or upload; no WhatsApp API); (5) cash-flow forecast and dues-collection suggestions from receivables ageing; (6) explain-this-number: any report figure drills down to a narrative citing vouchers.
RULES: E9 boundary (no kernel write imports), AI creates DRAFTS and suggestions only, redaction before any external call, per-plan quotas, provider behind AiProvider.
GATES: eval sets with numeric exactness against the report layer; parse accuracy reported per language; prompt-injection tests via invoice/narration text; zero write tools (test); latency and cost reported as measured.
```

---

# PHASE 9 — PLANS AND CASHFREE

## 9-A — Entitlements (branch `phase-9a-entitlements`)

```
TASKS: plan/entitlement tables (companies, users, invoices per month, AI credits, storage, accountant seats), seeded plans from owner-provided pricing (STOP if pricing missing), server-side enforcement helper requireEntitlement() inside defineAction (E10), graceful downgrade (read-only for over-limit data, never deletion), usage counters in Postgres (not Redis for authoritative numbers), upgrade prompts in UI.
GATES: limit-hit tests per entitlement; downgrade never deletes; UI-hidden control still blocked server-side.
```

## 9-B — Cashfree Subscriptions (branch `phase-9b-cashfree`)

```
TASKS: pin ONE Cashfree API version in code and docs; create plan/subscription via server only; hosted checkout redirect; webhook endpoint reads the RAW body, verifies signature + timestamp before parsing, stores webhook_event with unique event id (idempotent), handles out-of-order/duplicate events by state-machine; statuses: active, past_due/grace, cancelled, expired; renewal failure grace; reconciliation job against Cashfree API; GST invoice for the subscription itself via our own kernel NOT required—store a billing_invoice record and PDF. Sandbox only; keys from env names only.
GATES: tests with recorded sandbox-shaped fixtures: bad signature, replay, out-of-order, renewal failure, cancel; entitlement changes only from verified events; no secrets logged.
```

---

# PHASE 10 — HARDENING AND LAUNCH

## 10-A — Security (branch `phase-10a-security`)

```
TASKS: full route/action inventory test asserting every handler uses defineRoute/defineAction/defineWorker; SAST + dependency audit; secret-history scan (redacted output); SSRF/upload/rate-limit/header/CSRF tests; RLS meta-test + cross-tenant matrix across ALL routes with two real tenants; Storage private/prefix tests; CSP; remove diagnostic routes from production builds; Go bridge re-test (go test -race, smoke) and release doc.
GATES: zero high/critical; matrix green; inventory test green.
```

## 10-B — Reliability (branch `phase-10b-reliability`)

```
TASKS: pino structured logs with PII redaction; error tracking hook; health/readiness endpoints; job dead-letter visibility; backup/restore drill script (restore to an isolated DB, reconcile row counts and ledger balances — owner runs against Supabase); load test (k6 or autocannon) with representative dataset, reported as measured; migration rollback/forward-recovery doc.
GATES: restore drill output; load numbers; alert list documented.
```

## 10-C — Launch (branch `phase-10c-launch`)

```
TASKS: production env checklist (names only), Supabase prod checklist (Data API off, pooler vs direct, RLS verified by running the meta-test against a restored copy), legal page stubs, onboarding emails, status page, support inbox, customer-data export/delete flow, release checklist and rollback plan, final audit script docs/audit.md reproducing every gate.
ADD: production release is BLOCKED until docs/ca-signoff.md shows every release-blocking item as CA/CMA-REVIEWED with reviewer, date and scope; check:signoff must fail production builds otherwise; every prod_enabled rate row lists its review reference.
GATES: audit script green; owner sign-off list.
```

---

# PHASE 11 — RETAIL PACK (post-launch, optional)

## 11-A — Barcode, quick bill, thermal print (branch `phase-11a-retail`)

```
Barcode scan input, counter quick-bill screen, thermal (58/80mm) print CSS, GST retail invoice templates, returns. Drafts→post through documents module.
```

## 11-B — Counter and staff (branch `phase-11b-counter`)

```
Staff roles/PINs, cash drawer open/close reconciliation, day-end report, low-stock alerts. Stay inside scope guard.
```

---

# PHASE 12 — PLATFORM REACH (after launch)

## 12-A — PWA and offline drafts (branch `phase-12a-pwa`)

```
TASKS: installable PWA, mobile-first invoice and expense entry, offline DRAFT queue (IndexedDB) that syncs through idempotent defineAction calls; conflict rules documented; nothing posts offline.
GATES: offline/online Playwright tests, no duplicate drafts on retry, Lighthouse PWA numbers as measured.
```

## 12-B — E-invoice and e-way bill via GSP (branch `phase-12b-einvoice`)

```
PREREQUISITE: GSP/NIC sandbox credentials from the owner; official schema versions cited; CA review of applicability thresholds.
TASKS: IRN generation and cancellation, QR on invoice, e-way bill generation from invoices/challans, sandbox only, signed server-side calls, retry and reconciliation, status stored on the document.
GATES: sandbox-shaped fixtures for success, rejection, duplicate IRN, timeout; no secrets logged; production disabled until review.
```

---

## Owner actions between phases (no agent does these)

- Create a SEPARATE Supabase project for development (never reuse the production project), disable its Data API, add its project ref to config/db-targets.json, put its URLs only in your own `.env.local`, and list the production project ref in the denylist. Run the first `db:migrate:dev` yourself or approve the agent running it.
- Docker Desktop: enable "Start Docker Desktop when you sign in". Docker remains the only target for automated tests.
- Rotate BRIDGE_SECRET and any secret that appeared in a transcript; validate the rebuilt bridge on a real Windows machine with real TallyPrime.
- Arrange a practising CA/CMA to review the files listed in docs/ca-signoff.md (policies, rate rows, rounding, cess, reverse charge, TDS/TCS, depreciation) before 10-C; also a statutory-format check for 6-D and 12-B.
- Cashfree KYC/sandbox keys before 9-B; Gemini paid key before 8-B and 8-E; GSP/NIC sandbox credentials before 12-B.
- Merge to master yourself using docs/merge-plan.md after reviewing each branch's gate evidence.
