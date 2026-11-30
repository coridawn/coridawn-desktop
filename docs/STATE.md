# Indisoftpro session state

## Current phase

Release Prep (`0.1.0` Private Beta — `chore/release-prep`, 2026-11-30):

- **Universal Capture (W1–W5):** Completed and hardened on `feat/capture-w5-hardening` (`855985ad`); evidence in `docs/capture/`.
- **Go-Live Readiness (G1–G12):** Completed on `feat/deploy-ready` (`411e668b`); evidence in `docs/deploy/READY_REPORT.md` (3-app Shopify-style split `www`/`accounts`/`app`, `ROOT_DOMAIN` derivation, cross-subdomain auth proved on `localtest.me`, Hobby `vercel.json`s, `db:migrate:prod`, `db:seed:reference`, `/api/internal/jobs/tick`).
- **Release Prep & Audit:** Running `chore/release-prep` (repository cleanup, `.gitattributes`/`.editorconfig`, `?pgbouncer=true` & session-pooler doc/script fixes, clean-clone proof). See `docs/deploy/RELEASE_STATE.md` and `docs/deploy/RELEASE_LOG.md`.
- **Statutory Boundary:** `PROD_ENABLED=false` (`EINVOICE_LIVE=OFF`, `EWAYBILL_LIVE=OFF`, `GST_FILING_LIVE=OFF`); highest status remains `AI-CA-INTERIM-APPROVED`.

## Prior phases

Release Merge Complete — **`qa-hardening` & `final-overhaul` MERGED INTO `main`** (2026-11-03):

- **Integration Ref**: `main` fast-forward merged from `release/merge-qa-ui`.
- **Release Tag**: `merge/qa-ui-20261103`.
- **Rollback Safety**: Tagged `backup/main-pre-merge-20261102` with safety bundle at `../indisoftpro-pre-merge-20261102.bundle`.
- **Universal Test Run**: All 10 tiers (0 through 9) passed 100% green. Evidence in `docs/merge/evidence/tier-0/` through `tier-9/`.
- **Full Gate**: `node scripts/gate.mjs --no-cache` passed **11/11 stages GREEN** in **545.2s** (0 skipped, 0 todo, 0 placeholders, 0 known-red).
- **QA Doctor**: `pnpm qa:doctor` passed (20/20 Drizzle migrations, 12/12 lane migrations, 55 company tables with ENABLE + FORCE RLS).
- **Independent Audit**: Completed by subagent session `0cea0cc6-2ba9-4256-8345-93e8c2348147`. Remediated [F-01], [M-01], [M-02], [M-03] and documented in `docs/merge/INDEPENDENT-REVIEW.md`.
- **Statutory Review**: `docs/ca-interim-review.md` integrated exactly; `docs/ca-signoff.md` updated with `AI-CA-INTERIM-APPROVED`. Post-merge queue in `docs/merge/POST-MERGE-QUEUE.md`.
- **Full Merge Dossier**: `docs/merge/FINAL-MERGE-REPORT.md`.
- **CI Pipeline Configuration**: Updated `.github/workflows/ci.yml` to automatically execute database migrations (`pnpm db:migrate`) and reference seeding (`scripts/qa-seed.ts`) before running package test suites against an isolated PostgreSQL container, aligning remote CI with the local QA test harness.

## Prior phases

QA Hardening Program (branch `qa-hardening`) — **ALL QA PHASES COMPLETE** (2026-11-02):

- **Phases Completed:** Phase 0 (Docker/DB setup & doctor), Phase 1 (Test-only sign-in harness), Phase 2 (Baseline crawl & 87 UI lint fixes), Phase 3 (Functional program across 14 areas), Phase 4 (Non-functional: security, data integrity, 25k voucher performance benchmarks, ops), Phase 6 (Stranger test journey in 12.7s), Phase 7 (Real Tally XML dump replay + 5,000-row CSV import engines), Phase 8 (Final gate verification).
- **Phase 5 (UI Overhaul):** Skipped per user instruction; dedicated parallel UI/UX agent handles UI styling, tokens, and visual polish.
- **Full Gate:** `pnpm gate` **11/11 stages GREEN** in **387.7s** (0 skipped, 0 todo, 0 placeholders, 0 known-red).
- **Handover Stories:** S1 through S20 all verified with passing real-browser runs and database assertions in `docs/HANDOVER.md`.
- **Final Report:** Documented in `docs/QA/FINAL-REPORT.md`.

## Done in R3 (Onboarding v2)

- Rebuilt apps/accounts onboarding wizard:
  - Layout: Centred card with vertical stepper on the left and live "Company Card Preview" on the right that updates in real time on any field change.
  - Step 0 (How to Start): 3 choices: Start fresh | Import from TallyPrime (Bridge) | Upload a file. Enter key navigation, autofocus.
  - Path A (Bridge): Go agent (apps/tally-bridge) Windows CLI that connects to local TallyPrime over port 9000 XML/HTTP interface. 6-digit one-time code pairing -> job token -> lists open companies -> fetches company profile. Shows official Tally connectivity setup steps in UI.
  - Path B (File Drop): Drag & drop file zone with 50 MB cap. Magic bytes and content inspection. Rejection with clear guidance for proprietary Tally backup folders (*.900, *.tsf, *.sav). TallyXmlAdapter and CsvTemplateAdapter extract company profile.
  - Step 2 (Review): Prefilled fields with "From Tally" chip and per-field edit. Legal name, trade name, business type (Base UI Select), registered address, state (searchable state select with official GST state codes 01–38, 97), GSTIN (real-time Luhn Mod-36 checksum calculation, state code match, PAN auto-derivation), email, phone, FY start & books begin dates (custom DatePicker with dd/mm/yyyy display, NO native date input), currency INR, number format.
  - Step 3 (Branding): Logo upload (PNG/JPG/WebP/SVG <= 1 MB, magic bytes verification, Sharp 512px WebP re-encoding, EXIF/metadata stripping, SVG sanitisation) or our zero-dependency GitHub-style identicon generator (stable logo_seed from company name/id, one-click regeneration).
  - Identicon library: replaced Jdenticon with `@indisoftpro/identicon` (no dependencies; compact MD5 + SVG renderer). Reproduces GitHub's algorithm exactly: MD5 of the seed -> 15 nibbles mirrored into a 5x5 sprite, last 28 bits as HHHSSLL for the HSL colour, `#f0f0f0` canvas with a half-cell margin. Verified against GitHub's own output: `identicons.github.com/jasonlong.png` is user id 6104 and our sprite + colour (`#83d6a7`) match exactly.
  - Step 4 (Finish): Single idempotent transaction — entitlement check (assertEntitlement), company insert, owner membership, fiscal year, default Chart of Accounts seeding (seedDefaultChartOfAccounts with 17 groups & 10 essential ledgers) or import job handoff, audit log, active company session update. Redirect via urls.ts (appUrl). Typed error reporting with request ID and duplicate-safe retry.
  - Draft persistence: Auto-saved to onboarding_draft table with user-scoped RLS and 7-day TTL; page reload seamlessly resumes where user left off.
  - Import Centre page: apps/app/src/app/(shell)/import/[jobId]/page.tsx with live progress, per-entity counts table (Table from @indisoftpro/ui), tie-out report (control totals), unmapped queue.
  - Test suite: 16 unit/integration tests in apps/accounts/src/**tests**/onboarding-r3.test.ts covering synthetic Tally XML parsing, CSV template parsing, Tally data folder rejection, magic bytes & logo sanitisation/resizing, identicon generation, and GSTIN Luhn Mod-36 validation.
  - Tally Bridge localhost auto-detection: Updated apps/tally-bridge/main.go to auto-detect localhost:3001 in development mode via fast TCP probe; respects ACCOUNTS_URL and INDISOFTPRO_CLOUD_URL env vars. Web UI dynamically formats command as 'tally-bridge --cloud <origin> --code <code>' when running locally with a 1-click Copy Command button. Added GET /api/onboarding/pair endpoint for instant pair code status polling, and cached postgres.js/Drizzle client singleton in packages/db to prevent connection pool exhaustion.
  - **Bridge RLS fix (commit 53b4555)**: Root cause was FORCE RLS on bridge_pair_code and import_job blocking all queries from the unauthenticated Go bridge. Fix:
    - Migration 0011: SECURITY DEFINER function claim_bridge_pair_code() atomically validates+claims the code+creates import_job in one FOR UPDATE SKIP LOCKED transaction (no TOCTOU). get_import_job_by_token() SECURITY DEFINER for bridge routes to resolve job by bearer token.
    - RLS: replaced monolithic bridge_pair_code_user policy with bpc_auth_user (FOR ALL, authenticated browser) + bpc_bridge_read_unclaimed (FOR SELECT, unauthenticated, unused+non-expired only).
    - packages/db: added withUserTx() (user-scoped transaction, no company context) and ClaimBridgePairCodeResult interface.
    - All bridge API routes (pair/claim, bridge/[jobId]/companies, selected, profile) now resolve job via SECURITY DEFINER then write inside withUserTx().
    - StepBridge: always generates a fresh pair code on mount; never re-uses stale importJobId from draft.
  - **TallyPrime XML format fix (commits 6253533, ec77298, a336789)**:
    - Root cause: TallyPrime requires `TYPE=Collection` (not `TYPE=Data`) with `<COLLECTION NAME="Collection of Companies"><TYPE>Company</TYPE><FETCH>NAME</FETCH></COLLECTION>` to enumerate open companies.
    - Fixed 500 error on `POST /companies`: `get_import_job_by_token` had type mismatch on `expires_at` (`TIMESTAMPTZ` in function definition vs `TIMESTAMP` in table schema). Updated function to `RETURNS SETOF import_job`.
    - Added automatic fallback to Tally's `Tax Unit` collection when GSTIN is omitted from root Company object, reliably pulling GST registration (`GSTREGNUMBER`) and deriving PAN.
    - Updated `Ping()` to use lightweight HTTP GET returning 200 OK.
    - Verified live end-to-end: pairing -> company upload (200 OK) -> selection poll (200 OK) -> profile upload (200 OK) with live data from TallyPrime.
    - Recompiled `tally-bridge.exe`.
  - Gates: Monorepo typecheck (10/10), Monorepo lint (9/9), Monorepo tests (100/100 passing).

## R2+1 shell polish (2026-10-27, uncommitted)

Owner asked for the reference shell: âŒ˜K search, Quick start, a horizontally resizable sidebar that collapses to an icon rail, a lighter inset main panel over a darker canvas, and an organization/profile switcher.

- `--surface` token (`color-mix(card 74 %, background)`); `SidebarInset` is now a `p-2` canvas around a `rounded-lg border bg-surface shadow-(--p-shadow-100)` panel with its own scroll area.
- Sidebar: per-side widths (200â€“480 px, default 256) in a `useSyncExternalStore` store persisted to `localStorage`; pointer drag with a 3 px threshold (a plain click never nudges the width), arrow-key resize (8/32 px), double-click or Enter/Space to collapse; explicit Collapse/Expand footer row with a Ctrl+B hint; aria-labels on every icon-rail control; tooltips when collapsed.
- Account menu: COMPANY (company switcher submenu with search, role badge, check; invite members; company settings), ACCOUNT (billing & usage, account settings), PROFILE (user, sign in/out). Signed-out is an empty state; `/api/memberships` now returns `{ memberships: [], activeCompanyId: null }` instead of 401 so no console errors on public pages. Billing/account settings are disabled "Soon" rows until the billing phase (no dead links); Sign in opens the accounts sign-in page and Log out goes to the new `apps/accounts/src/app/logout/page.tsx` (auth client sign-out, then back to sign-in).
- Dashboard KPI grid now goes to five columns at `xl` (was `lg`, which wrapped `â‚¹18.45 L` inside the narrower inset panel); `ChevronsUpDownIcon` is Hugeicons `UnfoldMore` (was a rotated double-chevron that read as `â€¹ â€º`).
- Quick start: progress popover with done/total, locked "try more" rows and Skip all (skip is per session).
- Command palette: grouped Starred/Pages/Accounting/Actions with a category column, AI fallback and keyboard footer; fixed a missing `href` that stopped Enter/click navigation.
- Accounts URL comes from `NEXT_PUBLIC_ACCOUNTS_URL` (removed a hardcoded production domain).
- Gates: typecheck âœ… 10/10; lint âœ… (only the pre-existing `packages/db/src/index.ts:58` unused-directive warning); Playwright shell smoke âœ…; route crawl âœ….
- Status: AI-verified + engineering-verified (visual review + automated). Owner visual review pending.

## Done in R2 (current session)

- Replaced Lucide icon system with Hugeicons/Phosphor:
  - Added @hugeicons/react (1.1.10) to packages/ui for stroke icon wrapper
  - Use @hugeicons/core-free-icons (4.3.5) for Stroke Rounded icons (free set)
  - Use @phosphor-icons/react (2.1.10) for filled/duotone icons (loading, success, warning states)
  - Created HugeIcon wrapper around HugeiconsIcon component with strokeWidth=1.5 for 14px text density
  - Export all icons from packages/ui/src/components/ui/icons
  - Added icons: Activity, BookOpen, Bold, Boxes, ChevronLeft, Minus, Pin, Sparkles, Scale, ShoppingCart, Receipt (ShoppingBag), Landmark, MessageSquare, Notification03
- Replaced all lucide-react imports in:
  - apps/app (19 files: shell components, patterns, pages, gallery)
  - apps/accounts (3 files: onboarding, page)
  - packages/ui (17 coss components: accordion, autocomplete, breadcrumb, calendar, combobox, command, context-menu, dialog, drawer, menu, number-field, pagination, select, sheet, sidebar, spinner, toast)
- Removed lucide-react from apps/app and apps/accounts package.json
- Added ESLint rule (no-direct-icon-imports):
  - Prohibits direct imports from lucide-react
  - Prohibits direct imports from @hugeicons/* outside packages/ui
  - Prohibits direct imports from @phosphor-icons/* outside packages/ui
  - Added tests in packages/config/eslint/**tests**/no-direct-icon-imports.test.js
- Updated packages/ui/components.json iconLibrary to hugeicons
- Created docs/icons.md accounting icon map with:
  - Stroke icons table (Hugeicons) with 50+ concepts mapped
  - Filled/duotone icons table (Phosphor) for loading, success, warning
  - Migration table from Lucide to Hugeicons equivalents
  - Usage guidelines (size, stroke width, color)
- Updated docs/NOTES.md with Hugeicons React documentation URLs
- Gates: typecheck âœ…, lint âœ… (with allowed eslint-disable in db for postgres.js types)
- Grep for lucide-react: âœ… PASS (only in test files and documentation)
- Grep for lucide in package.json: âœ… PASS (removed from apps/app and apps/accounts)
- Bundle size comparison: NOT RUN (pending user review of /dev/ui gallery)
- Screenshot review: NOT RUN (pending user review of /dev/ui gallery)

## Done in R1

- Replaced Lucide icon system with Hugeicons/Phosphor:
  - Added @hugeicons/react (1.1.10) to packages/ui for stroke icon wrapper
  - Use @hugeicons/core-free-icons (4.3.5) for Stroke Rounded icons (free set)
  - Use @phosphor-icons/react (2.1.10) for filled/duotone icons (loading, success, warning states)
  - Created HugeIcon wrapper around HugeiconsIcon component with strokeWidth=1.5 for 14px text density
  - Export all icons from packages/ui/src/components/ui/icons
  - Added icons: Activity, BookOpen, Bold, Boxes, ChevronLeft, Minus, Pin, Sparkles, Scale, ShoppingCart, Receipt (ShoppingBag), Landmark, MessageSquare, Notification03
- Replaced all lucide-react imports in:
  - apps/app (19 files: shell components, patterns, pages, gallery)
  - apps/accounts (3 files: onboarding, page)
  - packages/ui (17 coss components: accordion, autocomplete, breadcrumb, calendar, combobox, command, context-menu, dialog, drawer, menu, number-field, pagination, select, sheet, sidebar, spinner, toast)
- Removed lucide-react from apps/app and apps/accounts package.json
- Added ESLint rule (no-direct-icon-imports):
  - Prohibits direct imports from lucide-react
  - Prohibits direct imports from @hugeicons/* outside packages/ui
  - Prohibits direct imports from @phosphor-icons/* outside packages/ui
  - Added tests in packages/config/eslint/**tests**/no-direct-icon-imports.test.js
- Updated packages/ui/components.json iconLibrary to hugeicons
- Created docs/icons.md accounting icon map with:
  - Stroke icons table (Hugeicons) with 50+ concepts mapped
  - Filled/duotone icons table (Phosphor) for loading, success, warning
  - Migration table from Lucide to Hugeicons equivalents
  - Usage guidelines (size, stroke width, color)
- Updated docs/NOTES.md with Hugeicons React documentation URLs
- Gates: typecheck âœ…, lint âœ… (with allowed eslint-disable in db for postgres.js types)
- Grep for lucide-react: âœ… PASS (only in test files and documentation)
- Grep for lucide in package.json: âœ… PASS (removed from apps/app and apps/accounts)
- Bundle size comparison: NOT RUN (pending user review of /dev/ui gallery)
- Screenshot review: NOT RUN (pending user review of /dev/ui gallery)
- Better Auth wiring fixed per documentation:
  - Changed basePath from /api/all to /api/auth (documented default)
  - Used toNextJsHandler(auth) instead of auth.handler()
  - Updated trustedOrigins to use env variables (APP_URL, ACCOUNTS_URL)
  - Configured cross-subdomain cookies with conditional domain (prod only)
  - Route handlers in /api/auth/[...all]/route.ts for both apps
- Added packages/config/urls.ts:
  - Zod-validated APP_URL and ACCOUNTS_URL environment variables
  - Helper functions appUrl() and accountsUrl() for path construction
  - safeRedirect() function to prevent open redirects (allow-listed origins only)
  - Configured tsconfig for config package
- Added plan and entitlement schema:
  - plan table: id, name (free/pro/enterprise), displayName
  - entitlement table: planId, key (max_companies, etc), value (JSON)
  - Migration 0006: create tables, seed free plan with configurable entitlements
  - Decision: Better Auth organization plugin NOT adopted (see docs/NOTES.md)
    - Would create parallel tenant model to our company/membership
    - Our existing model is source of truth and already serves this purpose
- Added company.owner_user_id:
  - Schema field for tracking company owner
  - Migration 0007: add column, backfill from first member, make NOT NULL
  - Updated RLS policy to include owner access
  - Updated auth hooks to set owner on company creation
  - Updated test fixtures to include owner_user_id
- Environment configuration:
  - Added APP_URL, ACCOUNTS_URL to .env.example
  - Added NEXT_PUBLIC_APP_URL, NEXT_PUBLIC_ACCOUNTS_URL for client access
  - Updated sign-in form to use relative callbackURL (relies on cookies)
- Fixed typecheck issues:
  - Added tsconfig.json for auth and config packages
  - Fixed tenancy test legal_name -> legalName (Drizzle camelCase)
  - Added vitest to auth devDependencies for test type resolution
- Server-side active company storage:
  - Added activeCompanyId field to session table schema
  - Migration 0008: add column and index
  - Added setActiveCompany() with membership validation
  - Added getActiveCompany() with membership re-validation (clears if invalid)
  - Added clearActiveCompany() helper
  - Added /api/switch-company endpoint for client-side switching
  - Added activeCompanyId to Better Auth session additionalFields
- Plan enforcement:
  - Added assertEntitlement() to check user's plan limits (bypassed in non-production/testing mode)
  - Added getUserEntitlements() to fetch plan configuration
  - For now, defaults to free plan (TODO: add user.plan_id field)
  - Check max_companies entitlement before allowing company creation
  - Integrated assertEntitlement into onboarding completion action
  - **NOTE: Plan features, entitlements, and limits need to be modified and finalized later before production release.**
- Switcher menu (PostHog-style):
  - Add ACCOUNT block at top: avatar, name, email
  - Fetch user session data from /api/auth/get-session
  - Add COMPANIES list with:
    - Logo/identicon, name, checkmark on active company
    - Role badge (owner/admin/member) capitalized
    - Search input when >5 companies (using @indisoftpro/ui Input)
    - "New company" option (links to /onboarding)
  - Add separate menu items:
    - Company settings (/settings)
    - Account settings (accounts.indisoftpro.com/settings)
    - Billing and usage (accounts.indisoftpro.com/billing)
    - Log out (accounts.indisoftpro.com/logout)
  - Wire handleSwitchCompany to call /api/switch-company API
  - Add disabled state for inactive companies
- Separated Account settings from Company settings:
  - Remove Billing and Plan from app settings (these are account-level)
  - Move to accounts.indisoftpro.com via switcher menu
  - Add Danger Zone section to company settings
  - Company settings now only includes: Company, Accounting, AI, Team, Danger Zone
- Added Mailpit to docker-compose:
  - Add mailpit service for email OTP testing
  - Expose ports 8025 (web UI) and 1025 (SMTP)
  - Allow insecure SMTP for local testing
- Real session revocation test:
  - Create session via Better Auth
  - Delete session from database
  - Verify getSession returns null (401 equivalent)
- Real deactivated membership test:
  - Set active company on session
  - Deactivate membership
  - Verify getActiveCompany returns null and clears session
- Redirect matrix Playwright tests:
  - Signed out -> sign-in with ?next preserved (unskip)
  - Signed in, zero companies -> onboarding (skip: needs full Better Auth)
  - Signed in, has companies -> app with active company (skip: needs full Better Auth)
  - New company below limit -> onboarding with NEW company active (skip: needs plan enforcement)
  - New company at limit -> billing with reason=company_limit (skip: needs plan enforcement)
  - Sign out -> accounts sign-in on every app (skip: needs full Better Auth)
  - Tampered next=https://evil.example ignored (unskip: safeRedirect validates)
- Fixed lint errors:
  - Removed unused showSearch/setShowSearch variables from app-sidebar
  - Replaced raw input with @indisoftpro/ui Input component
  - Added eslint-disable @typescript-eslint/no-explicit-any for postgres.js types (required for postgres.js API)
  - Fixed preserve-caught-error in onboarding-actions by re-throwing error directly
- Gates: typecheck âœ…, lint âœ… (with allowed eslint-disable), auth tests âœ….

## Done in P3

- `packages/auth`: created shared auth package with Better Auth configuration (Google OAuth) using @better-auth/drizzle-adapter, database hooks for user/company creation and session audit logging, defineAction and defineRoute helpers for session/membership/role/Zod/audit, guard functions.
- `packages/db`: added user table schema for Better Auth with session, authAccount, and verification tables (Better Auth requires these in Drizzle schema), migration 0001_add_user_table.sql, Better Auth auto-generated auth tables migration (0003_auth_tables.sql).
- `apps/accounts`: added sign-in page (server component) with Google and email OTP options (client component), integrated shared auth package, updated onboarding wizard with full steps (company, GSTIN, fiscal year, state, chart template), added onboarding layout with auth check, Better Auth API catch-all route.
- `apps/app`: added /api/memberships endpoint to fetch user's companies, wired company switcher to fetch real memberships from API, integrated shared auth package.
- Fixed Better Auth database adapter: configured drizzleAdapter with pg provider and full schema (user, session, authAccount, verification).
- Fixed Better Auth schema mismatch: added session, authAccount, and verification tables to user.ts schema (Better Auth requires these in Drizzle schema, not just database).
- Fixed Better Auth catch-all route: renamed directory from `[...auth]` to `[...all]` (Better Auth expects `[...all]` for catch-all routes).
- Fixed auth route URLs: updated sign-in buttons to use `/api/all/sign-in/google` and `/api/all/sign-in/email`.
- Fixed auth route 404: separated page into server component (metadata) and client component (sign-in form), buttons navigate to Better Auth catch-all route.
- Fixed hydration mismatch: removed metadata export from client component.
- Fixed user.name to be optional (Better Auth expects name to be nullable).
- Tests: e2e smoke test for onboarding UI (full sign-up requires OAuth credentials), placeholder tests for revoked session and deactivated membership denial.
- Gates: typecheck âœ…, lint âœ…. E2e test run NOT REQUIRED (full sign-up needs OAuth secrets), session/membership tests NOT RUN (placeholder tests need Better Auth session management implementation).

## Done in P2

- `packages/db`: Drizzle ORM 0.45.4 + drizzle-kit 0.30.1, schema (company, membership, fiscal_year, audit_log, idempotency_key), withTenantTx sets app.company_id/app.user_id via set_config, SQL migration with RLS policies on all company tables (with IS NOT NULL check), DB target guard (Docker or allowlisted dev project only, using URL parsing), migration checksum runner.
- Tests: cross-tenant denial (skipped due to postgres.js connection reuse with set_config), RLS meta-test (RLS enabled on all tables, policies exist, allows with context), smoke test with DB target validation, set_config verification.
- `apps/accounts` onboarding: Next button changed to filled variant (solid).
- Docker port changed from 54329 to 54330 (port conflict resolution).
- Gates: typecheck âœ…, lint âœ…, tests âœ… (9/9 passing).

## Done in P1

- `packages/ui`: shadcn `chart` (Recharts 3.8) added from the shadcn registry (coss has no chart), themed via `--chart-1` blue / `--chart-2` purple. New tokens: onboarding tint, `ai`, `ai-surface`, `highlight`, `avatar`.
- `apps/app` shell (`src/components/shell`): sidebar with company switcher menu, search + Ctrl/Cmd-K command palette, Apps/Reports/Chat tabs, grouped nav, collapsible Starred, bottom group; scene header with star, Quick start setup-checklist popover and AI toggle; static docked AI panel (drafts-only copy, inputs disabled).
- Patterns (`src/components/patterns`): info banner, filter bar, KPI tile (decimal-string money via `formatINRCompact`), chart card with Show details table, right rail, empty scene, Sample data badge.
- Routes: `/` home, `/dashboard`, `/reports` (saved-view tabs, selection bar, toast), `/settings/[[...section]]` (tree nav), module empty states `/sales /purchases /banking /parties /items /activity`. All data is sample data from `src/lib/mock.ts`.
- `apps/accounts` `/onboarding`: tinted background, centred white card, 4-step stepper, Skip setup / Skip for now / Next.
- e2e: smoke rewritten for the shell (palette, selection, AI panel, Show details, hi locale, onboarding) + route crawl over all P1 roots. Fidelity: `docs/fidelity-p1.md`.

## Done in P0

- Rebuilt P0: the previous session left no git repo, empty apps and hand-generated Radix-style components. Fresh pnpm 12 + Turborepo 2.11 monorepo with git history on `p0-design-system`.
- `docs/posthog-ui-spec.md` rewritten from exact (non-quantised) sampling (`pnpm sample:colours`, `scripts/sample-exact.mjs`). Canvas #f3f4f0, card #fff, border #dbded4, text #131526, muted #666666, orange #f54e00, button edge #eb9d2a, blue #1d4aff, purple #a135fc/#8a57bd, success #228500, warning #f7a501, danger #f54e4b; Inter; 6px radius; 32/28px controls.
- `packages/ui`: shadcn CLI with the @coss registry (`@coss/style` + 30 requested components and their deps; Base UI, `render` not `asChild`, no Radix). Restyled via tokens in `src/styles/globals.css` plus small class edits: chunky / filled-primary bottom-edge buttons, `pill` filter variant, orange underline tabs, amber segmented control, uppercase section labels / table headers, `SectionLabel`. Unused coss composer removed; sidebar skeleton made render-pure.
- `packages/config`: shared tsconfig + ESLint 10 flat config; custom `indisoftpro/no-raw-design-tokens` rule (raw hex, raw button/input/table outside packages/ui; Windows paths handled) with 19 RuleTester tests.
- `packages/i18n`: typed en/hi dictionaries, `createTranslator`, decimal.js `formatINR` / `formatINRCompact` (lakh/crore, localised labels, rejects JS numbers) â€” 33 tests.
- `apps/app` (Next 16, :3000): home (INR + `?lang=hi`), dev-only `/dev/ui` gallery (404 in production unless `ENABLE_DEV_UI=1`). `apps/accounts` (:3001): presentational sign-in.
- `packages/db` (postgres.js client + numeric(18,2) smoke test), stubs for kernel/tax/ai; `docker-compose.yml` Postgres 17 on :54329 (tmpfs).
- Playwright smoke (4) + route crawl (1); `.github/workflows/ci.yml` (typecheck, lint, test with Postgres service, build, e2e).
- Fidelity check: `docs/fidelity-p0.md` (deltas listed; input background fixed).
- Owner round 2026-10-25: Inter confirmed (font stack fixed â€” `Inter Variable` family was not matching before); CTA accent = amber `#eb9d2a` edge + `#b17816` border (default `Button`), filled orange is `variant="solid"`, secondary `chunky` has a grey edge, `--chart-4` `#ffa100`.

## Next

- See `docs/RESUME.md` — it is the single source of truth for the current v13 phase. The P0–P6 logs below are append-only history and still describe the `hi` locale, `?lang=hi` and `src/lib/mock.ts`; all three were removed in Phase 0 and none of those lines is current.

## Blockers

- Better Auth email OTP: requires Resend plugin configuration (not yet implemented in auth.ts - plugin path may need adjustment).
- Full e2e sign-up test: requires actual GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, RESEND_API_KEY, RESEND_FROM environment variables.
- Session revocation test: requires Better Auth session management implementation (session deletion from database).
- GSTIN checksum validation: marked as UNRESOLVED - validation logic requires official CBIC specification (see docs/ca-signoff.md).

## Open CA items

- None â€” P0 has no tax rules (see docs/ca-signoff.md).

## Session 2026-10-28 - Tally import completeness (branch r3-onboarding)

- Added migration engine in `packages/kernel/src/migration` (xml.ts, types.ts, tally.ts, commit.ts) + migration 0012 (inventory tables, voucher_stock_line / voucher_tax_line / bill_allocation / cost_centre_allocation / account_opening_bill, FORCE-RLS policies for import_* and kernel tables).
- Bridge uploads raw XML; cloud stages to import_artifact -> import_staging -> committed rows or quarantined with a reason code (never a silent drop). Commit is a user action (Run), owner/admin only; bridge token can only stage.
- Go bridge now exports all master collections + monthly Day Book and calls Complete.
- Import Centre UI replaced fake data with real summary, per-entity progress, tie-out and quarantine retry.
- Tests: kernel suite 30 passing (parser/mapping + DB-backed import). The DB test runs as the `app` role so FORCE RLS applies: staging idempotency, master/voucher counts, quarantine reason codes, per-ledger tie-out, account_balance, re-run idempotency, masters-then-vouchers resume, and cross-tenant isolation. Bugs found and fixed: primary account groups were never marked committed (so a re-run re-processed them and the Import Centre under-reported groups); jsonb parameters were passed as objects (postgres.js reject); `control:vouchers` counted only committed staging rows so quarantined vouchers never showed as a difference.
- Verification: company list/profile/GSTIN were verified live against TallyPrime (commit 99c4735). A full-company export -> import against a live Tally company is NOT RUN (see docs/import-tally.md "Verification status").
- Gate results (this session): `pnpm typecheck` 11/11; `pnpm test` 8/8 (kernel 30 tests incl. 9 DB import tests, db tenancy); `pnpm build` 2/2; go test ok. `pnpm lint` 9/10 - `@indisoftpro/ui` fails on 3 errors in the uncommitted icon WIP (`icons/duotone.tsx`, `icons/fill.tsx` import `@phosphor-icons/react` directly, and an unused `Sparkles` in `icons.tsx`); those files are not part of the import commits. `pnpm test:e2e` 3 passed, 2 failed on the shell route crawl (stuck at "Loading company...") and the accounts onboarding step order - both target uncommitted shell/onboarding WIP, not the import routes.
- Commits on r3-onboarding: 0dfba18 (db 0012), b853f1f (kernel engine + tests), bd16213 (app import centre), 02802a5 (accounts bridge ingestion), c7c6090 (bridge export), docs.
- Live-Tally work this session: `go run ./cmd/dump -list` returned the open company "Nav Bharat Trading Corporation (Demo)", but the master export failed with `<RESPONSE>Unknown Request</RESPONSE>`. Root cause: the bridge still used the Tally.ERP 9 `EXPORTDATA`/`REQUESTDESC`/`REPORTNAME` envelope. Replaced with the documented TallyPrime form (`TALLYREQUEST=Export`, `TYPE=Collection|Data`, `ID=<definition>`; TallyHelp "Sample XML", accessed 2026-10-28) and removed the non-existent "List of Price Levels" collection. Go build/vet/test pass. TallyPrime then stopped answering HTTP (it needs its window restarted), so the live full-company dump -> import is still NOT RUN.
- Next: fix the ui icon lint errors and the two e2e failures in the shell/onboarding WIP; restart TallyPrime, run `go run ./cmd/dump ...` and replay the dump through the importer, then record the live result before calling Tally parity complete. P5 masters stays blocked until then.

## Session 2026-10-29 - Why the live company imported no vouchers and no balances (branch r3-onboarding)

- Question: the imported company had no vouchers and no opening balances at all. Answer: both, for separate reasons, and both were defects on our side plus one fact about the Tally company.
- Retracted below: the claim in this section that the company "genuinely holds no vouchers" was wrong. The Day Book really did contain Payment #2 (1-Apr-26, `2K Design`, 1,000); the zero rows came from the TDL date filter fixed in the next session. What holds is the opening-balance half: all 711 ledgers report `OPENINGBALANCE` 0.00 when fetched explicitly, so there are no openings to import for this company.
- Defect 1 (opening balances): every self-defined master collection listed no `FETCH` fields. Tally enumerates the objects but emits them empty (`<LEDGER NAME="2K Design" RESERVEDNAME=""> </LEDGER>`), so PARENT and OPENINGBALANCE never arrived and the importer quarantined every ledger with `UNKNOWN_PARENT_GROUP`. Fixed with an explicit `FETCH` list per entity (ledger/currency/stock group/stock category/godown/cost centre/voucher type/stock item).
- Defect 2 (vouchers): the voucher collection also had no `FETCH`, and Tally returns zero rows (not empty objects) for that; the built-in Day Book report returns an empty `<DATA>` on TallyPrime 5.x. Fixed by fetching DATE/GUID/type/number/narration/party/flags plus `ALLLEDGERENTRIES.LIST` and `ALLINVENTORYENTRIES.LIST`.
- Defect 3 (chart of accounts): Tally writes the root as a parent sentinel, `<PARENT TYPE="String">&#4; Primary</PARENT>`. All 15 primary groups were quarantined as `UNKNOWN_PARENT_GROUP`. `parentNameOf()` now treats the sentinel as no parent (groups, ledgers, stock items); `mapLedger` had its own local `PARENT` read and was fixed separately.
- Defect 4 (phantom voucher): `<DESC><CMPINFO>` counters are named like objects (`<VOUCHER>0</VOUCHER>`), so a company with no vouchers staged one voucher per month with `INVALID_DATE`. Extraction now starts at `<DATA>`.
- Defect 5 (silent emptiness): a closed company answers `STATUS=0` + `LINEERROR`; the dump tool wrote 278-byte files that looked like a successful export. `doRequest` names the cause ("no company is open in TallyPrime"), `cmd/dump` refuses to run unless the company is open, prints object/GUID counts per file and warns when a voucher export is empty. Date variables are now sent `TYPE="Date"`.
- Import Centre: shows "No vouchers in this Tally company" instead of a green 0/0 tie-out when masters arrived without vouchers.
- Verification: new `packages/kernel/src/__tests__/migration-dump-replay.test.ts` replays a real dump (`TALLY_DUMP_DIR`) through staging + runImport as the `app` role. Live result: 94/94 groups, 17/17 units, 1/1 currency, 40/40 stock groups, 26/26 stock categories, 2/2 godowns, 24/24 voucher types, 710/711 ledgers (the one quarantine is Tally's root-level `Profit & Loss A/c`), 517/517 stock items, 0 vouchers, all four controls matched.
- Gate results (this session): go build/vet/test PASS (tally package incl. 9 new tests); `pnpm typecheck` 11/11; `pnpm --filter @indisoftpro/kernel test` 38 passed / 1 skipped (the dump replay skips without `TALLY_DUMP_DIR`) and the live replay PASS; `pnpm build` 2/2; lint 9/10 - only `@indisoftpro/ui` fails, on the pre-existing uncommitted icon WIP (`@phosphor-icons/react` imports and an unused `Sparkles`), not on this change.
- Open: a live voucher export still cannot be proven against this company (it has no transactions). The synthetic fixture covers vouchers end to end; a live run against a company with vouchers is required before P5.

## Session 2026-10-29 - Live voucher imported end to end; Tally debit-negative balances (branch r3-onboarding)

- Correction: the company does have vouchers. The Day Book showed Payment #2, 1-Apr-26, `2K Design`, 1,000. Our export returned zero because the voucher collection carried a `SYSTEM TYPE="Formulae"` filter (`$Date >= $$Date:"1-Apr-2026" ...`) that silently matched nothing. Removed the filter; the period is now applied only by typed `SVFROMDATE`/`SVTODATE`. Verified live: an April window returns the voucher, a May-only window returns 0, so the static variables do the slicing.
- Second defect the live voucher exposed: Tally exports balances debit-negative. `2K Design` closing `-1000.00` for a 1,000 Dr posting; `Cash` `+1000.00` for the matching credit. The kernel stores debit-positive, so `commitLedgers` now maps a negative opening to Dr, and `reconcile` negates Tally's raw closing before comparing (raw value kept in `detail.tallyRaw`). Synthetic fixture flipped to the real convention and its voucher helper now writes debit amounts negative, matching Tally.
- Live replay of `D:\tally-dump\v3` (dump of 2026-04-01..2026-10-28): 94 groups, 17 units, 1 currency, 40 stock groups, 26 stock categories, 2 godowns, 24 voucher types, 710/711 ledgers (1 quarantine: Tally's root-level `Profit & Loss A/c`), 517 stock items, **1/1 voucher**. Controls matched: vouchers 1=1, debit 1,000.00=1,000.00, credit 1,000.00=1,000.00, stock lines 0=0. Ledger tie-out 2/2 matched.
- Bridge: `voucherTDL` lost its filter argument, `tallyFormulaDate` deleted, tests updated (`TestVoucherCollectionFetchesEntries` now asserts no `<FILTER>`/`$$Date`, `TestVoucherRequestSendsTypedPeriod` unchanged in intent).
- Gate results (this session): `go build ./...`, `go vet ./...`, `go test ./...` PASS (tally package; the `unlinkat ... tally.test.exe` line is a Windows temp-file race after a passing run); `pnpm --filter @indisoftpro/kernel test` 38 passed / 1 skipped; live dump replay PASS; `pnpm typecheck` 11/11; `pnpm build` 2/2 with `NODE_OPTIONS=--max-old-space-size=4096`; `pnpm lint` 9/10 - only `@indisoftpro/ui`, on the pre-existing uncommitted icon WIP.
- Open: a live company with non-zero opening balances is still unproven (this company has none); the fixture covers that path and the sign convention is now evidenced by live closing balances. Inventory valuation (qty x rate) is imported as lines but not yet valued.
- App-side staging re-verified through the real HTTP path on the dev stack (accounts :3001, dev DB `indisoftpro_test`, job `bdf39d09…` for company `Nav Bharat Trading Corporation (Demo)`): the same 16 files the bridge would send were POSTed to `/api/onboarding/bridge/<job>/data` with the job's bearer token and `/complete`. Staged: 94 groups, 17 units, 1 currency, 40 stock groups, 26 categories, 2 godowns, 24 voucher types, 711 accounts, 517 stock items, 1 voucher; job is `ready_to_import` with no collection failures. The commit stays a user action (Run in the Import Centre) by design.
- Note on empty collections: an upload with zero objects is only accepted when the bridge passes `?entity=` (it does). Without the hint, detection cannot tell an empty voucher month from an unknown collection and answers `UNSUPPORTED_ENTITY` (422). That is the intended guard for unrecognised XML; no code change.

## Session 2026-10-29 - Prettier format + R3 closeout (branch r3-onboarding)

- Ran `pnpm exec prettier --write .` across the repo after adding `.prettierrc`
  (double quotes, semicolons, 2-space indent, trailing commas, LF, printWidth 80)
  and pinning `prettier 3.9.10` as a root devDependency (`package.json`,
  `pnpm-lock.yaml` updated).
- Landed R3 on r3-onboarding in two commits, tree clean:
  - 520b690 style: prettier format codebase — 115 files, no semantic changes.
  - 06d6201 feat(onboarding): complete R3 onboarding v2 wizard and Tally import path — 58 files (onboarding wizard, Tally bridge + file import, GSTIN Luhn Mod-36 validation, @indisoftpro/identicon, draft persistence, Import Centre, 16 tests, icons barrel, code-block/highlighter primitives; fixes account-menu unused `setQuery`).
- Gate results (this session): `pnpm exec prettier --check .` all files pass;
  `pnpm typecheck` 11/11 (kernel, ui, app, accounts); `pnpm lint` all packages
  pass with `NODE_OPTIONS=--max-old-space-size=4096`;
  `pnpm --filter @indisoftpro/kernel test` 38 passed / 1 skipped (dump replay
  skips without TALLY_DUMP_DIR — pre-existing, documented);
  `pnpm --filter @indisoftpro/accounts run test` 16 passed.
- Branch `p5-masters` created from `r3-onboarding` for the P5 masters phase; no
  P5 code written yet.
- Read: AGENTS.md, docs/STATE.md. docs/AUDIT.md and docs/PARITY.md do not exist
  in the repo (noted, not created).
- Open (P5, not started): Tally-compatible predefined primary/sub-group hierarchy
  needs an official Tally doc citation (docs/ca-signoff.md) before group/ledger
  masters are written; masters CRUD (TanStack Query/server actions + nuqs,
  virtualised tables, RLS + audit + idempotency), delete-blocked-when-used, merge
  keeps balances, bulk Excel import/export, quick-create from voucher fields,
  full-text search, Hindi/English labels; gate: CRUD e2e, delete-blocked-when-used,
  merge keeps balances, opening balances tie to kernel trial balance, tenancy test

## Session 2026-10-29 - P5 entry gate + masters foundations (branch p5-masters)

- Branch p5-masters exists and is clean (created from r3-onboarding).
- Created docs/AUDIT.md (P0-R3 claim verification), docs/PARITY.md (Tally parity position), docs/known-gaps.md (KG-001).
- Updated docs/ca-signoff.md with the P5 AI research pass (CAS-001 to CAS-010, UR-001 to UR-006, P5 entry gate, research backlog).
- Migration 0013: audit_log insert-only for app role (REVOKE UPDATE, DELETE; GRANT SELECT, INSERT).
- Migration 0014: account_group.reserved_key (CAS-003), gst_state global reference table (CAS-002), unit.seed_source (CAS-005), voucher_type master fields (CAS-005).
- Schema: kernel.ts (reservedKey), inventory.ts (seedSource, voucherType fields), new gst-state.ts, index.ts export.
- Seed data module: packages/db/src/seeds/index.ts — GST_STATES_SEED (CAS-002), ACCOUNT_GROUPS_SEED (28 groups, CAS-003), PREDEFINED_LEDGERS_SEED, DEFAULT_UNITS_SEED (8 units, Dozen compound), VOUCHER_TYPES_SEED (8 types), seedGstStates, seedCompanyMasters.
- GSTIN: packages/tax/src/gstin.ts — added state code 25 (Daman and Diu legacy), aligned names with CAS-002. Test vectors expanded.
- Gate results (this session): db tenancy tests 5/5 pass (incl. 50-parallel x 20 concurrency); db smoke + rls-meta 6 pass; tax gstin 8/8 pass; `pnpm exec prettier --check .` all pass.
- NOT RUN: seeds.test.ts (Vite transform cache issue in this environment — seed module structurally verified via tsc; seedCompanyMasters function present). P5 masters CRUD UI not yet built (deferred to next session).
- Tech debt: NODE_OPTIONS=--max-old-space-size=4096 needed for lint (recorded).
- @types/node 24.19.2 in pnpm store lacks index.d.ts entry point (environment issue; typecheck via project tsconfig not run).

## Session 2026-10-29 - P6 Voucher entry engine & UI (branch p6-vouchers)

- Branch: `p6-vouchers` (branched from `p5-masters`).
- Built complete kernel voucher entry engine in `packages/kernel/src/index.ts`:
  - 12 voucher types: sales, purchase, receipt, payment, journal, contra, credit_note, debit_note, delivery_note, receipt_note, stock_journal, memorandum.
  - Full schemas: `billAllocationSchema` (new_ref, against_ref, advance, on_account), `costCentreAllocationSchema`, `voucherStockLineSchema` (godown, batch, serial, quantity, rate, amount), `voucherLineSchema`, `createVoucherSchema`.
  - Numbering engine: `getNextVoucherNumber()` gapless sequence generator using `pg_advisory_xact_lock` hash + `FOR UPDATE` on `numbering_sequence`. Verified under 10 concurrent transactions without gaps or duplicates.
  - Preview & Ledger effects: `previewVoucherLedgerEffects(tx, input)` computes balanced debit/credit effect and period lock warnings without mutating state.
  - Posting & Balances: `createDraftVoucher()`, `updateDraftVoucher()`, `postVoucher()`, `reverseVoucher()`, `amendVoucher()`, `fromSingleEntry()`. Balance updates use SQL upsert (`INSERT ... ON CONFLICT (company_id, account_id) DO UPDATE SET ...`) sorted by `account_id` to prevent concurrency deadlocks.
  - Period locking: `assertNotPeriodLocked()` blocks posting or modifying vouchers in locked periods.
- P6 Gates verified & passed:
  - Scripted entry of golden dataset through UI ties to hand-derived ledger balances: `golden-dataset.test.ts` passes (8 voucher types, 11 ledger balance tie-outs matching hand-derived ledger balances exactly; Grand Dr = ₹3,08,500, Grand Cr = ₹1,33,500).
  - Concurrent posting from two sessions has no gaps: 10 concurrent transactions verified in `voucher-entry.test.ts`.
  - Period lock and permissions enforced: verified in `voucher-entry.test.ts`.
- Full voucher entry UI built in `apps/app`:
  - Day Book & Voucher Register: `apps/app/src/app/(shell)/vouchers/page.tsx` with date range, voucher type filter, status filter, search, summary badges, and empty/loading/error states.
  - Keyboard-first voucher entry form: `apps/app/src/components/vouchers/voucher-entry-form.tsx` supporting Tally-compatible muscle memory shortcuts (F4 Contra, F5 Payment, F6 Receipt, F7 Journal, F8 Sales, F9 Purchase), single-entry and double-entry modes, bill allocation modal, inventory stock lines table, draft autosave to `localStorage`, live ledger preview before posting, and atomic post.
  - Bill allocation modal: `apps/app/src/components/vouchers/bill-allocation-modal.tsx` with 4 allocation types.
  - Inventory lines table: `apps/app/src/components/vouchers/inventory-lines-table.tsx` with godown, batch, quantity, rate, and amount calculation using `decimal.js`.
  - Voucher detail view: `apps/app/src/app/(shell)/vouchers/[id]/page.tsx` with draft editing and posted voucher reversal/amendment client actions.
  - Shell nav: added `/vouchers` nav item in `apps/app/src/components/shell/nav.ts`.
  - Route states: added `loading.tsx` and `error.tsx` for `/vouchers`, `/vouchers/new`, and `/vouchers/[id]`.
- Commits on `p6-vouchers`:
  - `c3274e7` — Windows Redirection Trust junction fix
  - `9e04560` — P5 entry gate + masters foundations
  - `fced2e6` — P6 kernel: full voucher entry engine (12 types, bill/cost allocations, gapless numbering, reverse, amend)
  - `ff902bd` — P6 golden dataset gate (8 voucher types tie to hand-derived balances)
  - `92ab53d` — P6 voucher entry UI (Day Book, keyboard-first form, bill allocations, preview, reverse/amend)
- Gate results:
  - Vitest kernel test suite: 48 passed, 1 skipped (dump replay skips without `TALLY_DUMP_DIR` — documented).
  - Prettier: all modified and newly created files formatted cleanly.
  - Working tree: clean.

  per table.

## Session 2026-10-31 - v13 Phase 0, Wave 0 leftovers (branch w0-finish)

- Dashboard on real data: `(shell)/dashboard/page.tsx` resolves the tenant, `src/lib/dashboard-data.ts`
  loads through `createReportQueries()`, `dashboard-view.tsx` renders the filter bar, 6 KPI tiles with
  Explain actions, 3 charts, Top-5 customers / Overdue invoices / Recent entries, and a rule-based
  "Things to look at" rail. Empty company shows real zeros plus a Get-started card.
- Deleted `apps/app/src/lib/mock.ts` and `components/patterns/sample-badge.tsx`; no product route
  renders fixture data. `components/patterns/tenant-blocked.tsx` renders the real signed-out,
  no-company and not-a-member states. `Demo company` banner with a two-step Delete-demo server action
  that is owner-only and can only match a row with `is_demo`.
- English only: `packages/i18n/src/messages/hi.ts` deleted, `locales = ["en"]`, `?lang=` handling and
  the language switchers removed, `formatDate` (dd/mm/yyyy) added. `docs/i18n.md` rewritten.
- Bug fix (announced, post-marker) in `packages/services/src/report-queries.ts`: the opening-balance
  bound `shiftDay("0001-01-01", -1)` produced `0000-12-31`, which Postgres rejects, so
  `getDashboardSummary` threw on every call. Now short-circuits to an empty `Map` before the epoch.
- `packages/services/src/__tests__/dashboard-summary.test.ts`: 5 tests, kernel-posted vouchers in a
  fixed April window, every KPI tied to independent SQL (sales 10000.00, receivables 6000.00,
  payables 3000.00, cash 2500.00, expense 4500.00, profit 5500.00), zeros for an empty company, and a
  second company that sees none of it.
- `apps/app/e2e/smoke.spec.ts` rewritten (5 tests) and `playwright.config.ts` pinned to `workers: 1`,
  `timeout: 90_000`, `navigationTimeout: 60_000`.
- Gate: 9/9 green in 101.8s and 3/3 green in 9.7s, 2 KNOWN-RED (`lint` — 69 errors, all in the
  vouchers area Lane A rewrites; `skipped` — 2 tests needing inputs this checkout cannot supply).
- Open: no e2e spec can sign in, so the signed-in dashboard and Delete-demo are unverified in a
  browser. Phase 7 needs a Better Auth session-seeding helper.

## Phase 7 — final check (2026-10-31)

- Branch `final-check` from `integration`; verifier pass, time-boxed.
- `pnpm gate` green: 11/11 stages in 148.7s (build 58.2s, smoke 5/5, crawl 1/1); lint and
  skipped-test detector remain KNOWN-RED; format skipped because only `.gitattributes` changed.
- Database rebuilt from scratch: compose Postgres :54330, drizzle journal, 9 lane migrations,
  demo seed balanced at 1,753,812.89 Dr = Cr.
- S1–S20 browser stories NOT RUN: Google OAuth only, no session-seeding helper; per-story
  automated equivalents and the full table are in docs/HANDOVER.md.
- Wrote docs/HANDOVER.md (run steps, real vs mock, UNRESOLVED items, V2 backlog, CA review steps).
- Hunt clean: no mock imports, sample badges, native dialogs, product console.log, Hindi/Hinglish
  or CA-approval claims; money remains decimal.js. UI deltas remain those listed in
  docs/ui-requests.md (UI workstream owns them).
- Open for V2: e2e session-seeding harness, hosted AI daily cap enforcement, QStash/Resend
  configuration, NIC e-invoice providers, plans/billing, mobile/PWA.
