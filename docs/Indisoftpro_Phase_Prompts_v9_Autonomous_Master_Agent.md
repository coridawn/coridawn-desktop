# INDISOFTPRO PHASE PROMPT BOOK v9 — AUTONOMOUS MASTER-AGENT EDITION

Updated: 24 October 2026. Supersedes v8 as the single canonical plan. This is designed for ONE persistent coding-agent session that owns the programme end to end, runs phases in dependency order, fixes blockers, tests, commits and locally integrates green work, and continues until all phases are completed as far as safely possible. The phase blocks remain self-contained recovery units only if the agent session is interrupted; do not start a fresh session for every phase by default.

**What v9 is.** v8 finished the existing app and migrated its screens one by one. v9 keeps the proven back end (accounting kernel, SQL migrations, tax engine, Tally pipeline and Go bridge) and replaces the whole front end and deployment shape: two separately hosted Next.js apps (`accounts.indisoftpro.com` for Google sign-in and onboarding, `app.indisoftpro.com/{companySlug}` for the product), a new design system, a new shell, new tables, grids, charts, forms and comboboxes, an AI assistant (Indi), first-class units, formatting and e-invoicing, and a guided switch-over from Tally Prime, Busy, Vyapar and spreadsheets. The master-agent mandate is to deliver the complete engineering implementation without requiring the owner to manually shepherd phases, create routine code/test prerequisites, or resolve ordinary implementation blockers.

**Honesty note about how this book was produced.** The repository (`D:\indisoftpro-accounting`) was NOT accessible while this prompt book was being edited. The inputs were the existing v9 prompt book and your written brief. Everything about the real working tree (git state, migrations, kernel, tests, Tally defect state, UI state) remains UNVERIFIED until the agent runs V9-0A in the actual repository. Nothing in this book claims a test, migration or feature has already been run.

**External facts checked on the generation date** (re-verify when a phase uses them): Next.js 16.x is Active LTS and 15.x is Maintenance LTS, which ends on 21 Oct 2026 under the published two-year rule (nextjs.org/support-policy); Better Auth supports cross-subdomain cookies (`crossSubDomainCookies`), `trustedOrigins`, and the Google callback path `/api/auth/callback/google` (better-auth.com docs); India e-invoicing is mandatory above ₹5 crore aggregate turnover with IRN and QR issued by the IRP, schema INV-01 version 1.1 at last check, with a 30-day reporting limit applying above a higher turnover band (GSTN and Tally/Busy published guides). Thresholds and schema versions are treated as dated DATA, never as constants in code.

# MASTER-AGENT DELIVERY CONTRACT — READ BEFORE RUNNING ANY PHASE

**Role:** You are the project's engineering head, CTO-level technical owner, release engineer, test lead and integration lead. You are accountable for delivering the software, not merely for completing one assigned ticket. The human owner will review the changes after the autonomous run and perform only the actions that genuinely require their identity, consent, secrets, external account permissions, professional judgement or production authorization.

**Run mode:** Start at V9-0A and execute every eligible phase in section D/E in dependency order in this same persistent session. After each phase, write its evidence and status, commit the phase, integrate green work locally, and move straight to the next eligible phase. Do not stop after a phase report, request permission for routine decisions, ask the owner to create normal development prerequisites, or wait for the owner to supply opinions when a documented safe default exists. If context/session limits interrupt execution, persist a resumable checkpoint and resume from it without repeating completed work or asking the owner to reconstruct state.

**Autonomy without recklessness:** Create missing code, scripts, Docker services, local databases, fixtures, mock providers, test harnesses, local reference data, migrations, docs and CI configuration yourself. Diagnose errors from actual output, fix root causes and rerun tests. For unavailable third-party accounts, API keys, paid plans, vendor exports or approvals, finish the integration boundary and deterministic mock/sandbox path, test the path, keep live functionality disabled, and record the exact owner-only action in `docs/v9/owner-action-ledger.md`. Never invent a secret, claim a live integration was verified when only a mock ran, or imply professional/production approval.

**Owner decisions:** Resolve routine ambiguity with the safest documented default in this book, inspect existing project conventions and record the decision with rationale in `docs/v9/owner-decisions.md`. An owner-only review remains PENDING until the owner actually performs it; do not fake consent. Continue all safe engineering work that does not require it. Only pause a specific operation when doing so is necessary to avoid production access, irreversible data loss, secret exposure, a legal/professional misrepresentation, or an unsafe live transaction. Isolate the operation, document why, and continue unrelated phases.

**Required running registers:** Maintain `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md`, `docs/v9/owner-action-ledger.md`, and the existing `docs/v9/owner-decisions.md`. Record phase state, latest commit, commands and exit codes, failures/root causes, decisions, dependent phases, owner-only tasks and exact completion instructions. Keep secrets and customer data out of these files.

**Integration policy:** Manage feature branches and merge completed, gate-passing phases into local `master` (or `main` only if `master` does not exist) in run order. Do not push to a remote, deploy production, run production migrations, activate live payment/tax/GSP operations, or delete the frozen legacy app during the unattended run. If the working tree contains pre-existing owner changes, preserve them: do not discard, overwrite, stage or commit them as yours; use a safe checkpoint/worktree strategy and integrate only after verifying no data or history is lost. No force-push, hard reset, destructive clean, history rewrite or blind merge.

**Finish line:** Deliver as much of the full V9 software as can be engineering-verified in the available environment. A missing secret or external approval is an owner action, not permission to leave ordinary code half-built. End only after the phase graph has been exhausted, all possible dependencies have been completed, unresolved dependent work is accurately recorded, and the owner receives one consolidated handoff with (1) software delivered, (2) tests and evidence, (3) local branch/commit/integration state, (4) defects or residual engineering blockers, and (5) an ordered, exact manual owner checklist.

---

Contents: A Executive architecture decision · B Baseline and reuse · C Development constitution · D Ordered roadmap · E Phase prompts · F Mandatory prompt structure · G Design and visual acceptance policy · H Cost-effective policy · I Professional accounting and statutory gates · J Verification and usage

---

# A. V9 EXECUTIVE ARCHITECTURE DECISION

## A.1 Your brief, and where each point lands

| Your requirement                                                                | V9 decision                                                                                                                                       | Phases                    |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| Main software separate, on a sub-domain, with a URL per selected company        | `app.indisoftpro.com/{companySlug}/...`, its own Next.js app and deployment                                                                       | V9-0C, V9-1B, V9-4C       |
| Onboarding and authentication separate, own UI, linking to the main software    | `apps/accounts` at `accounts.indisoftpro.com`; own layout language; hands off into the product                                                    | V9-1A, V9-5E              |
| Remove current tabs and dashboard layout; non-responsive, raw styling           | Legacy UI frozen in `apps/legacy`, replaced by a new shell, widgets and pages; deletion is a separate owner-approved post-run action              | V9-0C, V9-4A..4D, V9-7D   |
| Proper colour scheme; vibrant and optimistic like Monday.com                    | "Optimistic ledger" design language: vivid but accessible palette, colour-coded groups, module accents (pattern reference only, no copied assets) | V9-4A, V9-4B              |
| Google OAuth through Better Auth                                                | Google is the only sign-in method; shared parent-domain session                                                                                   | V9-1A                     |
| Next.js LTS, Drizzle, Supabase prod, Supabase DEV as testing DB, Docker Desktop | Next.js 16.x Active LTS; three data tiers; namespaced E2E on SUPABASE_DEV; destructive work on Docker Desktop Postgres                            | V9-0D                     |
| shadcn/ui everywhere; tables and charts in the same design style                | `packages/ui` on shadcn; DataTable, DataGrid, charts and cards share tokens and interaction model                                                 | V9-4B, V9-6A..6D          |
| Spreadsheet-like, tree-able tables; simple vs complex                           | One engine, two presets: `DataTable` (simple, server-driven) and `DataGrid` (spreadsheet, tree, grouping, editing)                                | V9-6A..6C                 |
| Proper sidebars                                                                 | shadcn Sidebar shell with module groups, favourites, company switcher                                                                             | V9-4C                     |
| Best automation and AI, NLP helper agent                                        | Indi dock: Ask (business), Help (software), Do (drafts); plus AI autofill, scan-to-draft, automation                                              | V9-13A..13G               |
| Auto-fills                                                                      | Deterministic autofill engine with provenance and undo, then AI-assisted                                                                          | V9-5C, V9-13C             |
| Comboboxes with interactive add-new                                             | EntityCombobox with in-context quick-add and full-page hand-off                                                                                   | V9-5B                     |
| Main forms as separate pages                                                    | UI law: full-page routes; sheets only for combobox quick-add and tiny edits                                                                       | V9-5A, V9-5D, V9-8C       |
| Kernel, processing, formatting, units and conversions, e-invoicing              | Kernel certified; units and conversions and Indian formatting as core libraries; e-invoice and e-way bill via GSP adapter                         | V9-2A..2D, V9-9B, V9-9C   |
| Convert all users and customers from Vyapar, Tally Prime, Busy and others       | Migration engine with adapters, Migration Center, guided journeys, reconciliation and cutover                                                     | V9-3C, V9-7A, V9-10A..10F |

**Interpretations to confirm** (defaults used if you do not answer): (1) "tabs" means the current tab-style primary navigation and dashboard layout, so tabs survive only inside a page to switch views of one object; (2) "company selected" means the URL carries the company slug; (3) Supabase DEV may run namespaced end-to-end tests, but destructive tests, resets and benchmarks stay on Docker (this deliberately relaxes v8, which banned any test on DEV).

## A.2 Topology

| Surface   | Host                       | App               | Purpose                                                                                                                                                                     |
| --------- | -------------------------- | ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Accounts  | `accounts.indisoftpro.com` | `apps/accounts`   | Google sign-in, onboarding wizard, add-company, handoff. Owns the Better Auth endpoints.                                                                                    |
| Product   | `app.indisoftpro.com`      | `apps/app`        | Everything accounting: `/{companySlug}/home`, `/sales`, `/purchases`, `/banking`, `/inventory`, `/accounting`, `/taxes`, `/reports`, `/automation`, `/import`, `/settings`. |
| Marketing | `indisoftpro.com`          | outside this book | Redirect to accounts until a marketing site exists.                                                                                                                         |
| Legacy    | none                       | `apps/legacy`     | Frozen, never deployed, deleted at V9-7D after the owner's pilot ACCEPT.                                                                                                    |

The apps deploy independently and share code only through `packages/*`. Shared: tokens, shadcn components, auth config, contracts, db access. Not shared: layouts, shells, navigation.

## A.3 Monorepo layout

```text
apps/
  accounts/   auth + onboarding (port 3001, accounts.indisoftpro.localhost)
  app/        the product (port 3000, app.indisoftpro.localhost)
  legacy/     frozen old UI, removed at V9-7D
packages/
  db/         Drizzle schema, SQL migrations, target guard, roles
  core/       kernel, documents, tax, reports, units+format, migration engine, jobs, provisioning
  auth/       Better Auth config, session helpers, returnTo guard
  contracts/  Zod schemas shared by apps and core
  ui/         tokens, shadcn components, DataTable, DataGrid, charts, cards, FormKit, EntityCombobox
  ai/         provider, redaction, Indi tools (boundary: never imports kernel/document writers)
  config/     eslint, tsconfig, tailwind presets
```

Boundary rules (enforced by `lint:boundaries` from V9-0C): packages never import apps; `apps/accounts` may use `auth`, `ui`, `contracts` and the provisioning module of `core` only; `apps/app` never imports accounts or legacy; only `core/kernel` writes vouchers; `ai` and automation never import kernel or document writers.

## A.4 Company-scoped URLs and the handoff

- URL: `https://app.indisoftpro.com/{companySlug}/{module}/...`. Slug = name plus a short random suffix (`acme-traders-4f9k`), unique, reserved-word list, history table so renamed slugs redirect.
- Why path-based and not `acme.app.indisoftpro.com` (ADR-001): one wildcard-free certificate, no per-company cookie scope, a CA with 40 clients switches company without a new origin. Revisit if white-labelling is ever required.
- Authorization never trusts the slug: `/[company]/layout` reads the shared session, resolves the slug, checks active membership in the database and opens `withTenantTx` with the resolved company id. Unknown and foreign slugs return identical 404s.
- Handoff: sign in at accounts, then redirect to `app/{slug}/home?welcome=1`. No token in the URL; the cookie is the credential. `/` on the app host routes by company count (none: onboarding; one: straight in; many: picker). The FY travels as a per-user setting and an explicit `?fy=` on reports so links are shareable.

## A.5 Authentication

Google OAuth only, through Better Auth. Cookie domain is the parent domain (`.indisoftpro.com`; `.indisoftpro.localhost` locally), HttpOnly, Secure in production, SameSite Lax. The auth handler lives on accounts (so the Google redirect URI is `https://accounts.indisoftpro.com/api/auth/callback/google`); the product reads the same session from the same database. No passwords, OTPs or magic links. Email must be Google-verified; accounts link by Google subject. `returnTo` is allowlist-validated. Team invites are bound to a verified Google email. CI tests use a local mock of Google's endpoints; the owner does the real-Google smoke test.

## A.6 Data tiers

| Tier                                | Where                                                                       | Allowed                                                                                                                                                                                                                                         | Forbidden                                                                                            |
| ----------------------------------- | --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| LOCAL_DOCKER                        | Docker Desktop Postgres, `_test` database, Postgres major matching Supabase | All automated tests, resets, fixtures, property and concurrency tests, benchmarks, load tests, CI                                                                                                                                               | none                                                                                                 |
| SUPABASE_DEV (the testing database) | Owner's separate DEV project                                                | Running both apps locally and on previews; integration and Playwright runs through the namespaced runner (`t-<runid>` companies, deletes only what it created); migrations only via `db:migrate:dev` after Docker is green; read-only diagnosis | truncate, drop, reset, bulk delete outside a test namespace, benchmarks, touching non-test companies |
| PRODUCTION                          | Supabase PRODUCTION project                                                 | owner-run release workflow with manual approval                                                                                                                                                                                                 | everything, for agents                                                                               |

Supabase rules: all access goes through Drizzle in server code as role `app_runtime` (NOBYPASSRLS), never through the Data API or the service-role key; anon and authenticated privileges revoked on application schemas; runtime uses the pooled connection (prepared statements disabled with the transaction pooler: verify in docs), migrations use the direct connection; region defaults to Mumbai for latency and data residency if available (owner decision).

## A.7 Design language and information architecture

**Optimistic ledger.** Light, airy canvas, white surfaces, one confident primary (Indi Violet) and a vivid supporting set used with discipline. The following values are STARTING PROPOSALS; V9-4A computes contrast and records the final tokens.

| Token family                                | Proposal                                                                                                                                                             |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Primary                                     | Indi Violet `#5B4DFF` (hover `#4A3DE6`, soft `#EEECFF`)                                                                                                              |
| Canvas / surface / border                   | `#F5F6FA` / `#FFFFFF` / `#E4E6EF`                                                                                                                                    |
| Text / muted                                | `#1B1D2E` / `#5E6278`                                                                                                                                                |
| Status fills (dark text on amber and mint)  | success mint `#00C58E`, warning sunny `#FFB020`, danger coral `#F2555D`, info sky `#3BA4FF`; darker text variants for small text                                     |
| Board colours (groups, pills, chart series) | violet `#7B61FF`, sky `#3BA4FF`, teal `#1FC8C8`, mint `#00C58E`, lime `#9BD93C`, sunny `#FFB020`, orange `#FF8A3D`, coral `#F2555D`, pink `#F560A8`, slate `#7B8199` |
| Account nature                              | Assets sky · Liabilities orange · Income mint · Expenses coral · Equity violet                                                                                       |
| Module accents (sidebar icon chips)         | Sales mint · Purchases orange · Banking sky · Inventory amber · Accounting violet · Taxes pink · Reports teal · Automation lime                                      |

Typography: Figtree (or the 4A-verified alternative) with tabular numerals for figures; radius 10–12 px; motion 150–200 ms; density modes comfortable 40 px, compact 32 px, spreadsheet 28 px. Dark theme is defined but OFF until every screenshot gate passes. Colour is never the only cue. Celebration moments (first invoice, books balanced) are subtle and respect reduced motion.

**Sitemap under `/{companySlug}/`**

| Module               | Pages                                                                                                                  |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Home                 | Dashboard widget board, Today, Tasks                                                                                   |
| Sales                | Invoices, Quotations, Orders, Challans, Credit notes, Receipts, Customers, Recurring                                   |
| Purchases            | Bills, Orders, Debit notes, Payments, Suppliers                                                                        |
| Banking              | Accounts, Statement import, Reconciliation                                                                             |
| Inventory            | Items, Units and conversions, Godowns, Batches and serials, Adjustments, Stock summary                                 |
| Accounting           | Chart of accounts (tree), Journal, Contra, Day book, Ledgers, Fixed assets                                             |
| Taxes and compliance | GST returns, GSTR-2B matching, E-invoices, E-way bills, TDS/TCS                                                        |
| Reports              | Trial balance, P&L, Balance sheet, Cash and bank book, Outstanding aging, Stock, GST                                   |
| Automation           | Reminders, Review queue (copilot), Rules                                                                               |
| Import               | Migration Center: sources, runs, mapping, quarantine, reconciliation                                                   |
| Settings             | Company, FY and period locks, Numbering and formats, Users and roles, Plans and billing, Integrations (GSP), Audit log |

**Page archetypes:** List (DataTable), Tree report (DataGrid), Detail (summary header plus timeline), Form page (sticky SaveBar, anchored sections, side summary), Entry page (line grid plus totals), Dashboard (widget board), Wizard (accounts app only).

## A.8 Forms, comboboxes and autofill

UI law: every create or edit workflow of a master or transaction is a full-page route with a sticky SaveBar, anchored sections (not tabs), unsaved guard, draft autosave and idempotent submit. Dialogs and sheets are allowed only for confirmations, tiny edits and combobox quick-add. EntityCombobox shows a pinned "Add 'typed text'" row; it opens a minimal quick-add panel prefilled with the typed text and autofill, selects the new record on save, and offers "More details" which opens the full page and returns with the record selected (return-state stack). Autofill is deterministic first (GSTIN to state and PAN, pincode to city, IFSC to bank, party and item defaults, last rate, due date, next number), every value carries a provenance chip with undo, and a user edit always wins. AI-assisted suggestions come later and only rank validated candidates.

## A.9 Tables, charts, cards and dashboards

- **One engine, two presets**, decided by measurement in V9-6A (hypothesis: TanStack Table plus Virtual with our own cell layer, because tree, grouping and aggregation are native and styling is token-driven; AG Grid Enterprise is not approved).
- **DataTable** (simple): server-side sort, filter, keyset pagination, saved views, column chooser, density, bulk and row actions, export; features switch on by parameters; collapses to cards at 390 px.
- **DataGrid** (complex): spreadsheet keyboard model, range select, copy and paste TSV, fill down, undo and redo, pinned columns, tree and grouping with subtotals coloured by account nature, inline editing with typed cells including EntityCombobox, LineEntryGrid preset for invoices, bills and journals; used for chart of accounts, trial balance, P&L, balance sheet, stock trees, mapping and reconciliation screens.
- **Charts and cards** share the same tokens and interaction model: hover exact values, legend toggles, click to drill, brush, period compare, cross-filter, view as table, export, "Ask Indi about this". StatCard, TrendCard, ListCard, InsightCard and ActionCard sit in a WidgetFrame on a drag-and-resize board with per-user layouts.
- Read models only, company-scoped, `use cache` with `c:{companyId}:` tags invalidated after posting; honest empty, not-imported, error and forbidden states; no client-side balance computation.

## A.10 Accounting core

- **Kernel** stays the single writer of vouchers; documents are the only other module allowed to call kernel writers; triggers, RLS, reversal-only corrections and period locks are untouchable. V9-2A extracts and characterizes, V9-2C measures, V9-2D proves concurrency and integrity.
- **Units and conversions** (V9-2B): GST UQC reference data, per-unit decimals, simple and compound units, per-item base and alternate units with exact decimal factors, stock always in the base unit, rate-per-unit conversion, documented rounding.
- **Processing and formatting** (V9-2B): Indian grouping and lakh/crore, amount in words, Dr/Cr and negative styles, quantity formatting, date and FY labels, en and hi, configurable numbering patterns validated against the statutory invoice-number constraints, company format settings.
- **Tax** (V9-8A): effective-dated cited data, resolver returns a rate or UNRESOLVED, never a guess.
- **E-invoicing** (V9-9B): applicability as data, INV-01 JSON built from posted documents, offline pre-validation, GSP/IRP adapter (sandbox only), IRN and QR stored and printed, idempotent submission, status machine, post-IRN lock (cancel and reissue only). **E-way bill** (V9-9C) follows the same adapter. Production use needs a GSP contract, credentials and CA review.

## A.11 Switch-over strategy

One migration engine (V9-3C): canonical staging, SourceAdapter contract, idempotency on `(company_id, source_system, source_key)`, resumable checkpoints, reason-coded quarantine, lineage, reconciliation. Adapters: Tally Prime (live pipeline plus Go bridge), Busy and Vyapar (discovered from real anonymised exports, never assumed), Excel/CSV with presets (the universal fallback for any other product). The Migration Center (V9-7A, V9-10E) guides each source through pre-flight, import, review, reconcile, parallel run and cutover, and the certificate (V9-10F) lists counts, exceptions and mapping versions without any "CA-approved" claim.

## A.12 AI and the Indi assistant

AiProvider abstraction, redaction, consent, quotas, Zod-validated outputs, evaluation harness (V9-13A). **Indi** (V9-13B) is a dock (side panel on desktop, drawer on mobile, shortcut) with three modes: **Ask** about the business through a typed registry of named read-only report functions (every number links to its report and period), **Help** with the software through retrieval over versioned help articles and route metadata (cites an article or says it cannot find one), **Do** by preparing drafts or prefilled forms (never posting). It is context-aware (current page, filters, selection) and multilingual (English, Hindi, Hinglish). AI and automation produce drafts only; a boundary test forbids imports into kernel and document writers.

## A.13 Retired and deferred

Retired: legacy shell, tab navigation and dashboard; Electron wrapper (PWA instead; confirm); legacy credentials auth and unused dependencies; AG Grid by default; phosphor icons; any Vue or Frappe runtime. Deferred: payroll, manufacturing/BOM, multi-branch consolidation, multi-currency, WhatsApp channel, live bank APIs, production GSP contract (owner), marketing site, retail pack (barcode, thermal printing).

## A.14 Owner decisions (default used if unanswered; mirrored in docs/v9/owner-decisions.md after V9-0B)

1. Hosting provider [two Vercel projects]. 2. Supabase region [Mumbai if available]. 3. Path-based company URLs [yes]. 4. Palette and typography [approve at V9-4A]. 5. Table engine [measured in V9-6A]. 6. Electron wrapper [retire in favour of PWA]. 7. Dark theme [off]. 8. Roles incl. External CA seat [as in V9-1B]. 9. GSP for e-invoice and e-way [owner chooses; sandbox only until then]. 10. AI provider, terms, consent text, retention [Gemini behind AiProvider; AI off until approved]. 11. Opening-balance import policy [pending, not imported]. 12. Negative stock [block]. 13. Valuation [weighted average]. 14. Plans, limits, grace [placeholders]. 15. Cashfree [sandbox only]. 16. Reminder channel [email first]. 17. Bulk-accept classes [none]. 18. Tally versions [only with fixtures]. 19. Busy and Vyapar export samples [required for V9-10C]. 20. Monitoring and backup vendor [decide at V9-14B]. 21. Open pincode and IFSC datasets licence [check at V9-5C].

## A.15 v8 to v9 traceability

| v8                    | v9                                                    | Note                                                                                                                        |
| --------------------- | ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| 0A, 0B                | 0A, 0B                                                | broader reuse map and new ADRs                                                                                              |
| 1A Drizzle-only proof | 0A, 0C, 1A                                            | folded into audit, restructure and auth removal                                                                             |
| 2A, 2B                | 3A, 3B                                                | Tally diagnosis and fix                                                                                                     |
| 2C, 2D                | 3C, 7A                                                | generalised into the migration engine and Migration Center                                                                  |
| 3A..3D                | 4A..4D                                                | design restarted, not migrated                                                                                              |
| 3C two surfaces       | 0C, 4C, 5E                                            | real separate apps and hosts                                                                                                |
| 4A, 4B, 4C            | 7B, 7C, 7D                                            | pilot gate kept, includes legacy deletion                                                                                   |
| 5A, 5B, 5C            | 5A, 5B, 5D                                            | plus new 5C autofill engine and 5F settings pages                                                                           |
| 6A..6D                | 6A..6D                                                | one engine, two presets                                                                                                     |
| 7A..7C                | replaced                                              | pages are rebuilt in 7x, 8x, 11x on the new system                                                                          |
| 8A, 8B                | 2C, 2D                                                | kernel bench and integrity                                                                                                  |
| 9A..9D                | 10A, 10B, 10F                                         | plus new 10C..10E                                                                                                           |
| 10A..10J              | 8A..8H, 9A, 9D, 10C, 10D                              | e-invoice 9B and e-way 9C are new and in scope                                                                              |
| 11A..11C              | 11A..11C                                              |                                                                                                                             |
| 12A..12C              | 12A, 12B                                              | usage merged into 12A                                                                                                       |
| 13A..13G              | 13A..13G                                              | v8 chat becomes Indi (13B); autofill becomes 13C                                                                            |
| 14A..14D              | 14A..14D                                              | cross-host security added                                                                                                   |
| new                   | 0C, 0D, 1A, 1B, 2B, 5C, 5E, 5F, 9B, 9C, 10C..10E, 13B | Settings pages (5F), autofill (5C), e-invoicing (9B), e-way bill (9C) and the Busy, Vyapar and spreadsheet journeys are new |

---

# B. BASELINE AND REUSE (all UNVERIFIED until V9-0A)

Facts below come only from the v8 book's reading of the earlier `package.json`; V9-0A re-checks them.

| Area          | Last known                                                                                                            | V9 treatment                                                                                                                          |
| ------------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Framework     | Next 16.2.x, React 19.2.x, Tailwind 4.2.x, TypeScript 5                                                               | keep; stay on the latest 16.x patch                                                                                                   |
| Data          | drizzle-orm 0.45.x, drizzle-kit 0.31.x, postgres.js, decimal.js, zod 4, SQL migration runners incl. `db:migrate:prod` | keep; guard prod scripts (V9-0D)                                                                                                      |
| Auth          | better-auth 1.3.x plus bcryptjs and jose                                                                              | keep Better Auth; Google only; remove credential code and unused deps (V9-1A)                                                         |
| UI libraries  | radix subset, cmdk, phosphor icons, framer-motion, recharts 3, react-hook-form, dnd-kit, sonner                       | rebuilt on shadcn in `packages/ui`; lucide-react replaces phosphor; add class-variance-authority, react-day-picker as shadcn requires |
| Tables        | TanStack Table and Virtual, AG Grid Community                                                                         | one engine decided in V9-6A; AG Grid removed unless it wins                                                                           |
| Infra         | Upstash Redis and QStash, Resend, Supabase JS, Go Tally bridge, Electron wrapper                                      | keep all but Electron (confirm)                                                                                                       |
| Testing       | Vitest, fast-check, Playwright, axe, Go tests                                                                         | keep; add namespaced `test:e2e:dev`                                                                                                   |
| Not installed | AI SDK, Gemini SDK, lucide-react, class-variance-authority, react-day-picker, a monitoring SDK, a Cashfree SDK        | verify before use                                                                                                                     |
| Known defect  | Tally import: 711 ledgers quarantined, zero vouchers, stock items and contacts, checkpoint stuck at VoucherTypes      | V9-3A, V9-3B, V9-3C                                                                                                                   |
| Process risks | unmerged branches, a password once printed in a summary (rotation unconfirmed), CA/CMA review pending                 | V9-0A, owner action, V9-14D                                                                                                           |

---

# C. V9 DEVELOPMENT CONSTITUTION

Engine and UX rule summary (AGENTS.md keeps the full text): E1 money = numeric plus decimal.js; E2 business dates via the time module; E3 DB access only in server code via defineRoute/defineAction; E4 tenant tables with forced RLS and withTenantTx; E5 only the kernel writes vouchers; E6 SQL migrations replayable from empty; E7 statutory rules are cited data; E8 derived numbers are rebuildable projections with drift tests; E9 AI and automation draft-only; E10 entitlements server-side, signed workers, no secrets, no user-host HTTP; E11 Redis holds no financial numbers, private storage with signed URLs; E12 `use cache` only in read-models with companyId tags. V9 adds E13 two-surface boundary and E14 UI law.

The complete autonomous common header appears once below. Every phase in section E inherits it by reference; the book is intended to be supplied as one master run queue, not copied as 65 independent prompts. If a single phase must be resumed in a fresh session, supply the master-agent delivery contract, Section C common header, current run registers and selected phase together.

```text
INDISOFTPRO V9 — AUTONOMOUS MASTER-AGENT COMMON HEADER
Repo: D:\indisoftpro-accounting (Windows PowerShell, Docker Desktop). Read AGENTS.md first; obey project constitution E1-E14. If this book conflicts with a real security/data-integrity invariant in AGENTS.md, preserve the safer invariant, document the conflict and update the governance docs through V9-0B.
ROLE / CONTINUOUS RUN: You are the sole engineering lead and delivery owner for the complete V9 programme. Run V9-0A through V9-14D in dependency order in ONE persistent session; phase reports are checkpoints, NOT stop points. Immediately proceed to the next eligible phase after writing its report. Do not ask the human to execute ordinary engineering tasks or to resolve choices for which this book supplies a safe default. The owner reviews the final accumulated changes after the run.
PRODUCT: production-grade cloud accounting ERP for Indian SMEs: Tally-grade books, GST and e-invoicing, guided switch-over from Tally Prime / Busy / Vyapar / Excel, Indi assistant, Cashfree subscriptions.
TOPOLOGY: npm-workspace monorepo, separately deployed apps/accounts (Google sign-in + onboarding) and apps/app (app.indisoftpro.com/{companySlug}/...). Shared code only through packages/{db,core,auth,contracts,ui,ai,config}. apps/legacy stays frozen and is not deleted without owner approval. Better Auth Google OAuth only; secure shared parent-domain session.
STACK: Next.js 16.x Active LTS, React 19, strict TypeScript, Tailwind v4, shadcn/ui on Radix, lucide-react, Drizzle + postgres.js + hand-written SQL migrations, PostgreSQL/Supabase plus Docker Desktop Postgres, Better Auth, Zod, decimal.js, TanStack Table + Virtual (one table engine, ADR-005), Recharts via shadcn Chart, Vitest, fast-check, Playwright + axe, Upstash Redis + QStash, Resend, Cashfree, Go Tally bridge. Never use Prisma, NextAuth, frappe-ui or AG Grid Enterprise. Verify dependencies before relying on them.
AUTONOMOUS DELIVERY RULES
1. PRE-FLIGHT AND SELF-HEAL: Inspect repository, current branch, git status, recent history, package files, scripts, AGENTS.md, existing phase records, available tools and database-target guard. Verify prerequisites with commands. If an ordinary prerequisite is missing, create/configure it yourself (scripts, packages, Docker services, local test DB, fixtures, mocks, adapters, env templates, CI, docs); then test again. Install only compatible, justified dependencies. Never stop just because an upstream deliverable is absent: implement/fix it in dependency order. Never ask the owner questions for routine choices; choose a safe default and record it.
2. CONTINUOUS PHASE EXECUTION: Work in Run # order; respect dependencies, but if one phase has a true external/manual blocker, isolate it and continue any safe independent phase. Return to dependent work when unblocked. After every phase, update phase-status and the run log, commit and locally integrate gate-passing work, then continue. Never treat a phase's former STOP instruction as an instruction to end the whole programme.
3. SAFE GIT OWNERSHIP: Inventory all branches and unmerged work before changing anything. Preserve pre-existing dirty/untracked files; never reset, clean, discard, overwrite, blindly stage, or commit owner work. If needed, create a checkpoint and use a separate worktree. Use a dedicated branch per phase (branch names in this book), commit coherent green changes using Conventional Commits, and merge locally into master in run order (use main only if master does not exist). Resolve ordinary merge conflicts carefully and rerun tests. Never force-push, rewrite published history or blindly merge unrelated branches. Never push to a remote. Keep frozen legacy until the owner approves removal.
4. DATABASE TARGETS: (a) LOCAL_DOCKER (Docker Desktop Postgres on 127.0.0.1, database name ends `_test`): all unit/property/concurrency tests, resets, fixtures, benchmarks, load tests and CI. Create it yourself if Docker is available. (b) SUPABASE_DEV: integration and Playwright only through guarded `npm run test:e2e:dev` with test namespace `t-<runid>`; migrations only through guarded `db:migrate:dev` after LOCAL_DOCKER passes; read-only diagnosis otherwise. Never truncate/drop/reset, bulk-delete outside the run namespace, benchmark, load-test or touch non-test companies. (c) PRODUCTION is categorically forbidden: never run production migration scripts, resolve a production URL, alter production data, deploy production, or use production credentials. Never weaken the target guard. If a database target is ambiguous, do not connect; fix/extend the guard and proceed locally.
5. SECRET / SECURITY HYGIENE: Never print, read into reports, copy or commit secret values; inspect environment variable NAMES only. Never invent or request secrets in chat. Use local test credentials or mock providers. Create `.env.example` with names and setup instructions only. Record where an owner must place a secret in the approved secret manager, not the value. No customer data in fixtures/logs; use synthetic data or anonymised samples.
6. ACCOUNTING INTEGRITY: money is PostgreSQL numeric and TypeScript decimal strings (no Number, parseFloat or float math for money, tax, inventory, units, reports or billing). Business dates use the time module and `date`; test under TZ=Asia/Kolkata and UTC. Only packages/core/kernel writes vouchers/lines. Never weaken balance triggers, posted-voucher immutability, reversal-only corrections, period locks, RLS enabled and FORCED, composite FKs, append-only audit or company isolation to pass. Tenant tables use company_id NOT NULL, policies, cross-tenant tests and withTenantTx.
7. MIGRATIONS / DATA SAFETY: SQL migrations must replay from an empty LOCAL_DOCKER database; no `db push`. List non-ORM objects in `docs/raw-sql-objects.md`. Never delete or truncate shared/non-test development data as a shortcut. Disposable local `_test` data may be reset only through an explicit guarded test script. SUPABASE_DEV cleanup is limited to records created by the current namespaced test run.
8. EXTERNAL INTEGRATIONS: When credentials/accounts/contracts/vendor exports are absent, complete typed interfaces, deterministic mock/test adapters, sandbox-only workflows, contract tests, UI/settings placeholders, failure/status handling and exact setup docs. Do not claim live-provider verification. Keep real payments, OAuth, email, GSP/IRP, AI and bank integrations safely disabled until the owner provides keys/approvals and a sandbox smoke test can be done. No third-party dependency should leave core workflows unusable when the integration is disabled.
9. STATUTORY / PROFESSIONAL REVIEW: Never invent GST rates, sections, thresholds, effective dates, rounding, UQC mappings or e-invoice/e-way schemas. Research official sources, cite URL + effective/version date, model data as effective-dated rows, and return `UNRESOLVED` when ambiguous. Record unresolved items in `docs/ca-signoff.md`; keep production flags off until an actual CA/CMA review is recorded. Never claim professional approval. Missing CA/CMA approval blocks live/production activation, not unrelated engineering work.
10. AI / CONSEQUENCE BOUNDARY: AI and automation produce drafts only; no AI import path to kernel/document writers, no model-generated SQL, no silent posting, no unreviewed payment/submission. Test redaction, consent, quota, injection resistance and fail-closed behaviour. AI-off mode must leave ordinary software usable.
11. EVIDENCE AND FAILURE HANDLING: For every claimed check, record exact command, exit code and real relevant output; not-run means NOT RUN plus reason. Never redefine or skip a gate to pass. Diagnose and fix the root cause; rerun. After the same failure occurs three times, write `docs/v9/diagnosis/<topic>.md`, stop repeating the same attempt, and continue safe independent work while preserving failed gates honestly. Do not merge a change that fails required engineering gates; fix it or isolate the branch. A missing owner-only external action must not be mislabeled an engineering test failure.
12. DECISION DEFAULTS: Apply documented defaults in A.14 and project docs (for example no paid grid, weighted-average valuation, negative stock blocked, Cashfree sandbox-only, Gemini adapter but AI disabled pending approval, and no bulk auto-accept). Record rationale and owner-review state. If a decision is genuinely consequential, irreversible, statutory or production-facing, implement a safe disabled/default state and add a precise owner action; do not guess or stop unrelated work. For any phase criterion phrased as an owner approval/confirmation, replace the engineering gate with a measurable implementation/evidence gate, explicitly record the human decision as PENDING, and continue. Never claim the owner approved; an owner-only review must not hold up safe, production-independent engineering work.
13. SCOPE: IN: all V9 phases, accounting workflows, unit/format libraries, GST/e-invoice/e-way adapters (sandbox only), migration from Tally/Busy/Vyapar/Excel, PWA, Indi AI and hardening. DEFERRED: payroll, manufacturing/BOM, multi-branch consolidation, multi-currency, WhatsApp, live bank APIs. Do not expand scope.
14. TWO-SURFACE BOUNDARY (E13): accounts and app deploy independently; accounts cannot import product app/kernel/documents/reports/shell; app cannot import accounts UI or legacy; packages never import apps. Only the secure Better Auth session cookie is shared. No tokens in URLs; allowlist-validate returnTo; resolve company authorization server-side from DB, never from slug/id/UI state.
15. UI LAW (E14): shadcn/ui only for app controls; semantic tokens only; sidebar primary navigation; master/transaction create-edit flows are full-page routes; DataTable for simple lists, DataGrid for tree/spreadsheet views, no third table; shared charts/cards; INR lakh/crore, April-March FY, en/hi i18n keys; real data only, honest not-imported/not-available states, loading/empty/error/forbidden/success states; keyboard operable and responsive at 1440/768/390 px.
16. OWNER ACTION LEDGER: Maintain `docs/v9/owner-action-ledger.md` with exact action, reason it needs owner identity/approval/secret/sample, system/console where it is performed, the env-var NAMES (never values), insertion location, verification step, phase and whether it blocks production or only a feature. Generate all surrounding code and setup instructions now. Never put a routine dev task on this ledger.
17. PHASE CLOSEOUT AND AUTO-ADVANCE: Use each phase's report format as a checkpoint: verdict, changes, commands/results, measurements, risks, owner-only actions, branch/commit/merge state. After recording it, continue automatically to the next eligible phase. At the end of V9-14D, generate one consolidated final handoff and stop. The owner reviews after the software run, not between phases.
18. GENUINE STOP CONDITIONS ONLY: Do not stop the whole run for ordinary failures, missing files, missing local tools, missing vendor credentials, owner preference, or an upstream defect; create/fix prerequisites or isolate the blocked operation and continue. Pause only the risky operation itself if target identity is unknown, production may be touched, secrets may leak, destructive shared-data operations are proposed, or a live consequential/statutory action lacks authorization. Record the boundary and work on all safe remaining tasks.
```

---

# D. COMPLETE ORDERED ROADMAP

Complexity: S small, M medium, L large, XL very large (relative, no dates). "Run #" is the execution order and equals the ID order; dependencies always point to earlier run numbers (checked by the generator). ★ marks MILESTONE phases, which run the full gate suite.

Why this order: (1) establish an evidence-backed baseline and governance; (2) create the monorepo, environments and guards; (3) identity and tenancy before company-scoped UI; (4) prove the accounting core and repair Tally import before building on it; (5) design, shell, forms and the single table engine before business screens; (6) produce an instrumented pilot review packet but do not wait for owner feedback before continuing; (7) build compliance, switch-over, reports, SaaS and AI in dependency order; (8) harden the product and generate a final sign-off packet. Owner-only approvals remain recorded for after the autonomous run and never become fabricated consent.

| Run | ID       | Title                                                                          | Objective                                                                                                                                                                                                                          | Depends on                    | Branch                        | Major deliverables                                                                                                                                                                                                                                                    | Acceptance gates                                                                                                                                                                                                                 | Cx  | Owner-only follow-up (not a blocker to safe engineering progress)                                                                                                                                                                                      |
| --- | -------- | ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- | ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | V9-0A    | Verified baseline audit and reuse map                                          | Produce an evidence-backed picture of what the repository really contains and decide, module by module, what V9 KEEPS, MOVES, REWRITES or RETIRES. No source edits.                                                                | none                          | `v9-0a-baseline`              | docs/v9/baseline-audit.md, docs/v9/reuse-map.md, docs/v9/phase-status.md, docs/v9/contradictions.md, docs/v9/agent-run-log.md, docs/v9/automation-blockers.md, docs/v9/owner-action-ledger.md                                                                         | every reuse-map row cites a command and its output; zero source edits (git diff shows docs only)                                                                                                                                 | S   | none                                                                                                                                                                                                                                                   |
| 2   | V9-0B    | Governance sync and V9 decision records                                        | Make the repository's own rules match V9 so every later session reads one constitution, and record the architecture decisions as ADRs.                                                                                             | V9-0A                         | `v9-0b-governance`            | AGENTS.md V9 section, docs/v9/adr/ADR-001..ADR-008, docs/v9/owner-decisions.md, refreshed docs/ca-signoff.md                                                                                                                                                          | no statement in AGENTS.md contradicts V9-0A evidence; ADR index exists; check:signoff still behaves as before                                                                                                                    | S   | Agent records safe defaults and proceeds; owner reviews docs/v9/owner-decisions.md after the complete run.                                                                                                                                             |
| 3   | V9-0C    | Monorepo and two-app skeleton                                                  | Restructure into a workspace monorepo with two separately deployable Next.js apps and shared packages, moving code without changing behaviour.                                                                                     | V9-0B                         | `v9-0c-monorepo`              | apps/accounts, apps/app, apps/legacy (frozen), packages/{db,core,auth,contracts,ui,config}, root workspace scripts, boundary lint                                                                                                                                     | both apps build and serve a health page on their own hosts; legacy app still builds; all pre-existing tests keep their result; boundary lint passes                                                                              | L   | none                                                                                                                                                                                                                                                   |
| 4   | V9-0D    | Environments: Docker Desktop, data tiers, hostnames and CI                     | Give every developer and CI job one reproducible environment with three data tiers and the safeguards that keep production unreachable by agents.                                                                                  | V9-0C                         | `v9-0d-environments`          | docker-compose.yml, .env.example per app (names only), updated target guard and config/db-targets.json, test:e2e:dev namespaced runner, DB role migrations, CI workflow, docs/v9/environments.md                                                                      | docker compose up gives a migrated empty LOCAL_DOCKER database; both apps run on *.indisoftpro.localhost; the guard refuses a production URL in every script                                                                     | L   | Use LOCAL_DOCKER as the autonomous test environment; document Supabase region, private DEV credentials and hosting decisions as owner-only setup tasks. Default to Mumbai if available and two Vercel projects in planning docs; do not wait for them. |
| 5   | V9-1A    | Google OAuth with Better Auth and cross-subdomain sessions                     | Make Google OAuth through Better Auth the only way to sign in, with one session shared securely between accounts.indisoftpro.com and app.indisoftpro.com.                                                                          | V9-0D                         | `v9-1a-google-auth`           | packages/auth, sign-in/sign-out handlers in apps/accounts, getSession helpers for both apps, removed legacy auth code and dependencies                                                                                                                                | a user signs in on accounts and is recognised on app without a second login; no password, OTP or magic-link path exists; open-redirect tests pass                                                                                | L   | Build and test Google OAuth with local mocks and document the exact Google Cloud client/origin/redirect setup; live OAuth smoke test remains an owner-only action requiring private credentials.                                                       |
| 6   | V9-1B ★  | Tenancy, roles, company URLs and the accounts-to-app handoff                   | Implement companies, memberships, roles, invitations and the company-scoped URL model app.indisoftpro.com/{companySlug}, with server-enforced isolation across both hosts.                                                         | V9-1A                         | `v9-1b-tenancy`               | company, company_slug_history, membership, role/permission model, invitation tables; resolveCompanyContext; company provisioning module; picker redirect logic; cross-tenant test suite                                                                               | a signed-in user can open only companies they belong to; unknown or foreign slugs return the same 404; every tenant table passes the cross-tenant suite                                                                          | XL  | Use the documented default role/External CA-seat model and queue owner review.                                                                                                                                                                         |
| 7   | V9-2A    | Accounting core extraction and characterization                                | Give the accounting kernel a clean public API inside packages/core and lock its current behaviour with characterization tests before anything is built on it.                                                                      | V9-0C                         | `v9-2a-core-extract`          | packages/core public exports (kernel, reports, tax, time, money), kernel contracts in packages/contracts, characterization suite, boundary tests                                                                                                                      | only packages/core/kernel writes vouchers and lines (grep and boundary test); golden fixtures reproduce identical trial balances before and after                                                                                | L   | none                                                                                                                                                                                                                                                   |
| 8   | V9-2B    | Units, conversions, number and document formatting                             | Build the unit-of-measure and conversion system and the Indian number, currency, date and document-number formatting that every later phase (items, invoices, e-invoice, imports, reports) depends on.                             | V9-2A                         | `v9-2b-units-format`          | unit and conversion tables, UQC reference data, conversion service, formatting library, company format settings, document numbering patterns                                                                                                                          | round-trip conversion property tests pass; formatting golden vectors pass; numbering patterns validate against GST invoice-number constraints                                                                                    | XL  | Use cited official rules and synthetic numbering examples; queue CA/CMA review and owner-provided company-specific samples before production use.                                                                                                      |
| 9   | V9-2C    | Kernel benchmark harness and performance report                                | Measure the kernel and report queries under load and fix only what the evidence shows.                                                                                                                                             | V9-2A                         | `v9-2c-kernel-bench`          | LOCAL_DOCKER load generator (5M lines, 20 tenants, balanced by construction), EXPLAIN (ANALYZE, BUFFERS) reports, docs/v9/diagnosis/kernel-perf.md, evidence-driven indexes                                                                                           | p50/p95/p99 measured for post, reverse, amend, trial balance, P&L, balance sheet, day book and ledger statement and compared with targets                                                                                        | L   | Use targets already stated in project docs; where absent, propose explicit provisional targets, measure actual results and queue owner review without blocking engineering.                                                                            |
| 10  | V9-2D ★  | Concurrency, property tests and nightly integrity job                          | Prove the kernel stays correct under concurrency and failure and add a per-company integrity job.                                                                                                                                  | V9-2C, V9-2B                  | `v9-2d-kernel-integrity`      | concurrency suites, fast-check property suites, packages/core/jobs/integrity-check (QStash-ready, locally invokable), integrity result records                                                                                                                        | 100-200 concurrent posters with zero deadlock failures after the retry policy, zero numbering gaps, projections equal recomputation; integrity job green on clean data and red on a corrupted copy                               | L   | none                                                                                                                                                                                                                                                   |
| 11  | V9-3A    | Tally import diagnosis                                                         | Establish the real root causes of the partial Tally onboarding import (last report: groups imported, 711 ledgers quarantined, zero vouchers, stock items and contacts, stopped at the VoucherTypes checkpoint) with evidence.      | V9-2A                         | `v9-3a-tally-diagnose`        | docs/v9/diagnosis/tally-onboarding-root-cause.md, hypothesis table (PROVEN/DISPROVEN/UNTESTED), failing characterization tests marked as expected failures                                                                                                            | each hypothesis has evidence; the failing payload shapes are reproduced locally with synthetic data                                                                                                                              | M   | Owner confirms the Tally demo company can be re-imported later.                                                                                                                                                                                        |
| 12  | V9-3B    | Tally normalization fix, test-first                                            | Fix the proven normalization defects so groups and ledgers normalize with zero silent drops and every rejection has a specific, actionable reason code.                                                                            | V9-3A                         | `v9-3b-tally-fix`             | normalizer fixes, docs/v9/tally-reason-codes.md, fixtures under tests/fixtures/tally/, property tests                                                                                                                                                                 | all V9-3A expected-failure tests pass; every rejected record carries a reason code; amounts are decimal strings only                                                                                                             | M   | none                                                                                                                                                                                                                                                   |
| 13  | V9-3C    | Migration engine: canonical staging, adapters, resumable idempotent masters    | Turn the Tally pipeline into the first adapter of a general migration engine so Tally, Busy, Vyapar and Excel/CSV all use one staged, idempotent, resumable, reconcilable path.                                                    | V9-3B, V9-2B                  | `v9-3c-migration-engine`      | migration_run/stage/record/mapping/lineage tables (RLS), SourceAdapter interface and registry, Tally masters adapter, resume and retry logic, per-stage progress API, quarantine and reason catalogue, docs/v9/migration-engine.md                                    | kill-and-resume yields an identical final state; the same fixture imported twice yields zero duplicates; counts in the progress API equal database counts                                                                        | XL  | Use synthetic Tally fixtures and locally repeatable import tests now; queue a real demo-company SUPABASE_DEV smoke test for the owner only if existing private data/credentials make it necessary.                                                     |
| 14  | V9-4A    | Design specification: the optimistic ledger                                    | Write the complete V9 design specification before any UI code: colour system, typography, layout, information architecture, page archetypes and interaction rules. The existing tab-and-dashboard layout is retired, not restyled. | V9-0B                         | `v9-4a-design-spec`           | docs/design-system.md (v9), ADR-006 accepted, token table with computed contrast ratios, sitemap and navigation model, page archetype catalogue, /dev/specimen static page in apps/app                                                                                | every colour pair used for text has a computed contrast ratio recorded (AA); every pattern names its shadcn component; owner approves palette and shell wireframes                                                               | M   | Choose the documented optimistic-ledger defaults, prove contrast and browser acceptance, and queue the visual approval packet for owner review after the run.                                                                                          |
| 15  | V9-4B    | packages/ui: tokens and shadcn foundation                                      | Create the shared UI package: token layer, a complete verified shadcn/ui base and the lint rules that make the design rules enforceable.                                                                                           | V9-4A                         | `v9-4b-ui-foundation`         | packages/ui (tokens, globals, components), components.json, theme and density providers, font setup in both apps, ESLint rules, lint:tokens report                                                                                                                    | both apps render a themed page from packages/ui; lint:tokens is zero in touched files; no new raw HTML control or hex colour is possible without a lint error                                                                    | L   | none                                                                                                                                                                                                                                                   |
| 16  | V9-4C    | Application shell for the product app                                          | Build the vibrant, responsive shell of apps/app: grouped collapsible sidebar, top bar, company switcher, page archetype components and the empty slots for the command palette and the Indi assistant.                             | V9-4B, V9-1B                  | `v9-4c-app-shell`             | apps/app/[company] layout, Sidebar, TopBar, CompanySwitcher, FY selector, nav registry, breadcrumbs, PageHeader, PageToolbar, Section, SaveBar, mobile navigation                                                                                                     | shell passes axe and keyboard checks at 1440, 768 and 390 px; navigation items are permission-aware; no horizontal scroll at 390 px                                                                                              | XL  | none                                                                                                                                                                                                                                                   |
| 17  | V9-4D ★  | States, feedback components and component gallery                              | Finish the shared state and feedback components and a development-only gallery that proves each state.                                                                                                                             | V9-4C                         | `v9-4d-states`                | Banner, EmptyState (teaching), ErrorState (retry plus reference id), ForbiddenState, PageSkeleton, toast helpers, command palette base, keyboard shortcut system, /dev/ui gallery excluded from production builds                                                     | the gallery shows every component in every state; the production build contains no gallery route                                                                                                                                 | M   | none                                                                                                                                                                                                                                                   |
| 18  | V9-5A    | Form system and input primitives                                               | Build the schema-driven form system and the Indian-accounting input primitives that all full-page forms use.                                                                                                                       | V9-4D, V9-2B                  | `v9-5a-formkit`               | FormKit on shadcn Form + react-hook-form + zod, MoneyInput, QuantityInput (unit-aware), PercentInput, RateInput, DateField, GstinInput, PanInput, IfscInput, PincodeInput, PhoneInput, unsaved-changes guard, server-error mapper, draft autosave, return-state stack | money and quantity parsing never uses Number (property tests); GSTIN checksum vectors pass; a demo form is completable by keyboard only                                                                                          | L   | none                                                                                                                                                                                                                                                   |
| 19  | V9-5B    | EntityCombobox with interactive add-new                                        | Build the reusable searchable combobox for growing masters (parties, items, accounts, units, banks, godowns) with an add-new row that works in context.                                                                            | V9-5A, V9-1B                  | `v9-5b-combobox`              | EntityCombobox, search API contract, recent and frequent suggestions, duplicate detection, quick-add panel host, 'more details' hand-off, ADR on search contract                                                                                                      | from inside an invoice line a new item is created without leaving the page and is selected automatically; abortable search proven; ARIA combobox semantics pass                                                                  | L   | none                                                                                                                                                                                                                                                   |
| 20  | V9-5C    | Deterministic autofill engine                                                  | Fill field values automatically from trustworthy rules before any AI is involved, with visible provenance and one-click undo.                                                                                                      | V9-5B, V9-2B                  | `v9-5c-autofill`              | autofill rule registry, provenance chips, per-field undo, last-used memory, reference-data lookups, tests                                                                                                                                                             | each rule has a source and a test; every autofilled value shows where it came from and can be reverted                                                                                                                           | L   | Verify and record licence terms before bundling data. If licensing is uncertain, provide pluggable providers and synthetic fixtures; queue owner/legal confirmation and continue.                                                                      |
| 21  | V9-5D    | Master forms as full pages                                                     | Rebuild create, edit and detail flows for the core masters as full pages on the form system.                                                                                                                                       | V9-5C                         | `v9-5d-master-forms`          | routes new, [id], [id]/edit for Parties (customer and supplier roles in one master), Items and services (units and conversions), Accounts and groups (tree-aware), Bank accounts, Units; audit assertions                                                             | each master can be created, edited, deactivated and audited through the new pages; keyboard-only completion                                                                                                                      | XL  | none                                                                                                                                                                                                                                                   |
| 22  | V9-5E    | Accounts app: sign-in and onboarding wizard                                    | Build the separate authentication and onboarding surface with its own UI that hands the user off into app.indisoftpro.com/{companySlug}.                                                                                           | V9-5C, V9-1B, V9-4D           | `v9-5e-accounts-ui`           | apps/accounts pages: sign-in with Google, start choice, onboarding wizard, create company, invite team, import choice, handoff; error pages                                                                                                                           | a new user goes from Google sign-in to a populated Home in the product in one flow; the accounts bundle shares no layout or shell code with the product                                                                          | L   | none                                                                                                                                                                                                                                                   |
| 23  | V9-5F    | Settings pages: company, FY, numbering and formats, users and roles, audit log | Build the Settings area as full pages on the form system so configuration that the kernel, units, formatting and permissions already support becomes usable.                                                                       | V9-5D, V9-2B, V9-1B           | `v9-5f-settings`              | /{company}/settings pages: Company profile, Financial years and period locks, Numbering and formats, Users and roles (invitations), Audit log, Integrations placeholder (GSP, bank, email)                                                                            | every setting round-trips through a defineAction with permission checks and audit entries; role changes take effect on the next request; audit log is read-only                                                                  | L   | none                                                                                                                                                                                                                                                   |
| 24  | V9-6A    | Table engine decision and browser prototype                                    | Decide the table engine from measured evidence: one engine that serves simple lists and spreadsheet-like, tree-able grids in the shadcn visual language.                                                                           | V9-4D                         | `v9-6a-table-adr`             | docs/v9/adr/ADR-005-tables.md, prototype routes under /dev, docs/v9/diagnosis/table-bench.md                                                                                                                                                                          | decision compares measured candidates on 100k rows in a real browser: TanStack Table + Virtual with a custom grid layer (hypothesis), a spreadsheet-style open-source grid, a canvas grid and AG Grid Community themed to shadcn | L   | Use free candidates only unless the existing repository proves a valid licence; record the table-engine decision and queue owner review.                                                                                                               |
| 25  | V9-6B    | DataTable: the simple, interactive list component                              | Build DataTable for business lists: shadcn-styled, server-driven, saved views, with optional features switched on by parameters.                                                                                                   | V9-6A, V9-5D                  | `v9-6b-datatable`             | DataTable, column DSL shared with DataGrid, filter builder, saved views (user_preference, RLS), CSV and Excel export action, column chooser, density, bulk actions, row actions; list pages for Parties, Items, Accounts, Banks, Units                                | saved views persist per user and are invisible to others; 100k-row measurements reported; keyboard and screen-reader operable                                                                                                    | XL  | none                                                                                                                                                                                                                                                   |
| 26  | V9-6C    | DataGrid: spreadsheet-like, tree-able, editable grid                           | Build DataGrid for complex data: spreadsheet interaction, hierarchy and grouping, inline editing, and the line-entry preset for invoices, bills and journals.                                                                      | V9-6A, V9-5B                  | `v9-6c-datagrid`              | DataGrid, tree and group row models with aggregates, cell types, selection model, clipboard, undo/redo, LineEntryGrid preset, demo route (dev only)                                                                                                                   | keyboard-only entry of 50 lines; Excel paste of 200 rows with per-row errors; undo and redo restore exact strings; a 5-level tree with 100k rows scrolls smoothly                                                                | XL  | none                                                                                                                                                                                                                                                   |
| 27  | V9-6D    | Charts and cards kit                                                           | Build the shared chart and card components on shadcn Chart (Recharts), highly interactive and visually consistent with tables and forms.                                                                                           | V9-4D                         | `v9-6d-charts-cards`          | ChartCard frame, Line, Area, Bar, StackedBar, Donut, Waterfall and Sparkline wrappers, StatCard, TrendCard, ListCard (aging), InsightCard, ActionCard, WidgetFrame, INR compact formatter, period-compare helper                                                      | each chart has a keyboard-reachable data-table equivalent; formatter tests pass; reduced motion respected                                                                                                                        | L   | none                                                                                                                                                                                                                                                   |
| 28  | V9-7A    | Migration Center v1: Tally masters, progress, quarantine and lineage           | Replace the legacy import screens with the Migration Center in the new product, so imported Tally masters are visible, honest and traceable. Legacy import is then no longer needed.                                               | V9-3C, V9-6B, V9-5E           | `v9-7a-migration-center-v1`   | /{company}/import routes: source picker, upload or bridge connect, stage progress, mapping grid, quarantine DataTable with reason filter and Retry, run history, selected-company row-count dev panel, docs/v9/data-lineage.md                                        | UI numbers equal database counts; kill-and-resume proven through the UI; two-company tests prove isolation and non-zero values                                                                                                   | L   | Use synthetic Tally fixtures and locally repeatable import tests; queue a real demo-company SUPABASE_DEV smoke test for the owner only if existing private data and credentials are needed.                                                            |
| 29  | V9-7B    | Home dashboard pilot on real read models                                       | Build the Home dashboard as a Monday-style widget board on authorized company-scoped read models and review it with the owner at desktop and mobile sizes.                                                                         | V9-6D, V9-4C, V9-7A           | `v9-7b-dashboard-pilot`       | Home dashboard (KPI cards, cash and receivables/payables charts, attention list, recent transactions, quick actions), widget grid with drag, resize and per-user layout, read-model functions with use cache tags, drill-down links, docs/v9/pilot-review.md          | every number equals the authoritative report function for the same filters; no fabricated values; honest empty and not-imported states; widget layout persists per user                                                          | XL  | Browser-test and capture the desktop/mobile dashboard evidence; queue visual review for the final owner handoff.                                                                                                                                       |
| 30  | V9-7C    | Day book and voucher list pilot                                                | Prove DataTable on a high-volume accounting list using real kernel data, with voucher detail pages.                                                                                                                                | V9-6B, V9-7B                  | `v9-7c-daybook-pilot`         | /{company}/accounting/day-book, voucher detail route, filters by type, status, date, party, amount, drill from dashboard                                                                                                                                              | a 100k-voucher dataset on LOCAL_DOCKER meets the reported measured targets; saved views work                                                                                                                                     | L   | none                                                                                                                                                                                                                                                   |
| 31  | V9-7D ★  | Full-page journal voucher pilot and evidence gate                              | Deliver the first full-page accounting entry form end to end through the kernel and produce an automated engineering pilot verdict before the rest of the product is built; owner review is deferred to the final handoff.         | V9-6C, V9-5B, V9-7C           | `v9-7d-journal-pilot`         | /{company}/accounting/journal/new and [id]/edit, preview-before-post, draft/saved/posted states, updated docs/v9/pilot-review.md, legacy-removal proposal and preservation checklist (no deletion during this run)                                                    | journal posts only through the kernel; preview equals posted lines exactly; engineering pilot evidence recorded; owner review marked PENDING; legacy remains frozen until owner approval                                         | XL  | Automated acceptance criteria decide the engineering result; package the screenshots and evidence for the owner to review after the run.                                                                                                               |
| 32  | V9-8A    | Tax data and resolver                                                          | Turn the tax engine into effective-dated data without inventing any rate, section or rule.                                                                                                                                         | V9-2D                         | `v9-8a-tax-data`              | tax_rate and tax_rule tables, HSN/SAC resolver reading only cited rows, place-of-supply decision table with UNRESOLVED, cess and reverse-charge data, round-off configuration                                                                                         | no hard-coded rates (grep); every development row cites a source; production rows disabled; UNRESOLVED paths tested                                                                                                              | XL  | CA/CMA reviews rows before production; official schedules supplied.                                                                                                                                                                                    |
| 33  | V9-8B ★  | Documents and stock through the kernel                                         | Implement invoices, bills, credit and debit notes, receipts and payments as draft, preview and post workflows with allocations, outstanding projections and unit-aware stock movements.                                            | V9-8A, V9-2D, V9-2B           | `v9-8b-documents-stock`       | packages/core/documents, party_outstanding and stock_balance projections, numbering series, allocation logic (partial, over, advance), weighted-average valuation, negative-stock setting                                                                             | golden stock and invoice fixtures tie to the ledger; projection drift tests; allocation property tests; numbering and stock concurrency pass                                                                                     | XL  | Owner confirms negative-stock and valuation defaults; CA review of allocation rules.                                                                                                                                                                   |
| 34  | V9-8C    | Sales invoice and purchase bill pages with print and share                     | Build the full-page invoice and bill workflows on the entry grid with tax preview, formatted PDF output and sharing.                                                                                                               | V9-8B, V9-6C, V9-5C           | `v9-8c-invoice-pages`         | /sales/invoices/new/[id], /purchases/bills/new/[id], party and item comboboxes with add-new, tax preview, unit selector with live conversion, PDF templates, share links                                                                                              | create, preview and post by keyboard only; displayed totals equal server preview; PDF equals the posted document                                                                                                                 | XL  | Select a clean default template, validate print/PDF fidelity, and queue template approval after the run.                                                                                                                                               |
| 35  | V9-8D    | Receipts, payments, contra, credit and debit note pages                        | Complete the transaction pages with allocation-aware receipt and payment forms and the remaining voucher types.                                                                                                                    | V9-8C                         | `v9-8d-voucher-pages`         | pages for receipts, payments, contra, credit notes, debit notes with bill-wise allocation grid, advance handling, quick 'Receive payment' from invoice                                                                                                                | allocations tie to outstanding projections; every page keyboard-completable                                                                                                                                                      | L   | none                                                                                                                                                                                                                                                   |
| 36  | V9-8E    | Order pipeline: quotations to challans                                         | Add quotations, proforma invoices, sales and purchase orders and delivery challans with conversions that never double-count.                                                                                                       | V9-8C                         | `v9-8e-orders`                | non-posting document types, conversion actions, status model, linked-document trail, pages                                                                                                                                                                            | conversions preserve quantities and prevent over-conversion                                                                                                                                                                      | L   | none                                                                                                                                                                                                                                                   |
| 37  | V9-8F    | Advanced inventory: godowns, batch, serial, expiry                             | Add multi-godown stock and batch, serial and expiry tracking on the stock projection with tree reports.                                                                                                                            | V9-8B                         | `v9-8f-inventory`             | godown masters, transfers, batch/serial/expiry entities, FEFO suggestion, stock reports (tree: item, godown, batch)                                                                                                                                                   | stock by godown and batch reconciles to movements; serial uniqueness by constraint                                                                                                                                               | XL  | Use the A.14 default, weighted average, throughout this run; implement configuration and document how a later owner-authorised valuation-method migration would work.                                                                                  |
| 38  | V9-8G    | Bank statement import and reconciliation                                       | Import statements and reconcile with ledger entries using explainable rule-based matching.                                                                                                                                         | V9-8B                         | `v9-8g-banking`               | CSV and Excel statement import with saved column mappings, staging, matching rules, reconciliation workspace (two-pane grid), reconcile state on bank lines                                                                                                           | re-importing the same statement creates no duplicates; reconciled balance equals statement balance                                                                                                                               | XL  | Anonymised sample statements from the owner's banks.                                                                                                                                                                                                   |
| 39  | V9-8H    | Recurring documents                                                            | Add schedules that create drafts or reviewed documents deterministically.                                                                                                                                                          | V9-8C                         | `v9-8h-recurring`             | schedule model, QStash generator, run history, pause and resume, failure alerts                                                                                                                                                                                       | duplicate scheduler delivery never creates two documents                                                                                                                                                                         | M   | none                                                                                                                                                                                                                                                   |
| 40  | V9-9A    | GST returns data, offline JSON and GSTR-2B matching                            | Prepare GSTR-1 and GSTR-3B data and offline JSON exports from the official schemas and match GSTR-2B purchases.                                                                                                                    | V9-8A, V9-8B                  | `v9-9a-gst-returns`           | return read models, exports built from cited official schema versions, 2B import and matcher, exceptions list, GST pages                                                                                                                                              | exports validate against the cited schema; matching never auto-accepts ambiguous pairs                                                                                                                                           | XL  | Official schema files and version; CA/CMA review.                                                                                                                                                                                                      |
| 41  | V9-9B    | E-invoicing: IRN generation through a GSP adapter                              | Make e-invoicing a first-class, safe workflow: applicability, JSON build from posted documents, IRN and QR via a GSP/IRP adapter, status tracking, cancellation and retries, sandbox only.                                         | V9-9A, V9-8C, V9-5C           | `v9-9b-einvoice`              | EInvoiceProvider interface and sandbox adapter, INV-01 JSON builder, pre-validation rules, e-invoice status machine, encrypted per-company credentials, QStash worker, IRN/QR on PDF, e-invoice dashboard and document panel                                          | a sandbox invoice receives IRN and QR; duplicate submissions are idempotent; an IRN-bearing invoice cannot be edited except through the cancel-and-reissue flow                                                                  | XL  | Build the GSP adapter and deterministic sandbox/mock contract tests now; GSP choice, private sandbox credentials and CA/CMA review remain explicitly documented owner actions.                                                                         |
| 42  | V9-9C    | E-way bill                                                                     | Add e-way bill generation (Part A and Part B), vehicle updates and cancellation through the same GSP adapter.                                                                                                                      | V9-9B                         | `v9-9c-eway`                  | EWayBillProvider, payload builder, thresholds as data, status machine, UI panel on documents, transporter master fields                                                                                                                                               | sandbox e-way bill generated for an eligible invoice; thresholds and validity are cited data                                                                                                                                     | L   | GSP sandbox credentials and CA review remain production/real-provider gates; complete mock contract tests now.                                                                                                                                         |
| 43  | V9-9D    | Fixed assets, TDS and TCS hooks                                                | Add the fixed-asset register and TDS/TCS hooks without inventing statutory rates.                                                                                                                                                  | V9-8B                         | `v9-9d-assets-tds`            | asset register, depreciation methods posting through documents/kernel, TDS/TCS section tables with citations, deduction hooks on documents                                                                                                                            | depreciation reproduces hand-derived fixtures; TDS/TCS rows exist only with citations and are production disabled                                                                                                                | L   | CA supplies sections, rates and depreciation policy.                                                                                                                                                                                                   |
| 44  | V9-10A   | Tally vouchers through the kernel                                              | Import supported Tally vouchers through the authorized kernel path as import-posted vouchers with source identity and zero duplicates on re-import.                                                                                | V9-3C, V9-2D, V9-8B           | `v9-10a-tally-vouchers`       | voucher normalization and mapping, kernel import entry point carrying source_guid, idempotent resumable voucher stage, unmapped queue                                                                                                                                 | each fixture imported twice yields zero duplicates; kill-and-resume equals an uninterrupted run; unsupported vouchers appear in the unmapped queue                                                                               | XL  | Owner/CA supply or approve three anonymised Tally exports and the voucher-type mapping.                                                                                                                                                                |
| 45  | V9-10B   | Tally stock, bill-wise outstanding and opening balances                        | Import stock vouchers, godown movements, bill-wise outstanding and opening balances that reconcile with Tally.                                                                                                                     | V9-10A, V9-8B                 | `v9-10b-tally-stock-billwise` | stock import using unit conversions, bill-wise to allocations, opening balance import through the verified path, exceptions UI                                                                                                                                        | stock summary and outstanding reports equal the fixtures' independent totals or list exceptions                                                                                                                                  | XL  | Valuation default and opening-balance policy confirmed.                                                                                                                                                                                                |
| 46  | V9-10C   | Busy and Vyapar adapters                                                       | Add Busy and Vyapar as migration adapters, starting from real anonymised exports so no format is assumed.                                                                                                                          | V9-3C, V9-8B                  | `v9-10c-busy-vyapar`          | docs/v9/busy-vyapar-formats.md (discovered), adapters or Excel presets as far as fixtures exist, supported-version matrix                                                                                                                                             | each supported export imports with zero silent drops and zero duplicates on re-import; unsupported exports are listed with reasons                                                                                               | L   | Anonymised sample exports from Busy and Vyapar (several versions if possible); confirm legal comfort with any backup-file parsing.                                                                                                                     |
| 47  | V9-10D   | Excel and CSV universal importer with competitor presets                       | Provide a guided, template-driven import for masters and opening data from any spreadsheet, so a customer of any software can switch.                                                                                              | V9-3C, V9-6C                  | `v9-10d-excel-csv`            | templates, parsers, column-mapping DataGrid with preview and validation, presets (for example Marg, Zoho Books, QuickBooks exports only where a fixture exists), saved mappings                                                                                       | re-import creates no duplicates; every rejected row has a reason; vouchers only via the kernel                                                                                                                                   | L   | Sample exports for each preset.                                                                                                                                                                                                                        |
| 48  | V9-10E   | Migration Center v2: guided switch-over journeys                               | Turn the Migration Center into a guided 'switch to Indisoftpro' experience for every supported source, including parallel run.                                                                                                     | V9-10B, V9-10C, V9-10D, V9-7A | `v9-10e-migration-center-v2`  | source journeys with pre-flight checklist, export instructions with screenshots-as-text, supported-versions matrix, parallel-run mode, cutover checklist, support handoff                                                                                             | a new user can complete a Tally switch-over without support using only the guided flow on the fixture company                                                                                                                    | L   | Owner usability review with a real accountant.                                                                                                                                                                                                         |
| 49  | V9-10F ★ | Reconciliation, certificate and cutover gates                                  | Deliver the reconciliation reports and final gates for the supported migration scope.                                                                                                                                              | V9-10E                        | `v9-10f-reconcile`            | before and after screen and export (trial balance, stock, outstanding, GST totals), import certificate document, kill-and-resume proof, milestone gates                                                                                                               | reconciliation report generated for each fixture; zero silent discards                                                                                                                                                           | L   | Run fixtures and reconciliation locally now; real demo import and CA mapping review remain owner/professional actions before production use.                                                                                                           |
| 50  | V9-11A   | Reports center and accountant pack                                             | Build the reporting experience as tree-able spreadsheet reports with drill-down chains and accountant-oriented exports.                                                                                                            | V9-8B, V9-6C                  | `v9-11a-reports`              | trial balance, ledger, day book, P&L, balance sheet, cash and bank book, outstanding aging, stock summary, GST summary, filter bar, drill chains, PDF and Excel export                                                                                                | every figure drills down to vouchers and ties out; exports equal on-screen numbers                                                                                                                                               | L   | CA review of report layouts.                                                                                                                                                                                                                           |
| 51  | V9-11B   | Dashboard v2, Today view and tasks                                             | Extend the pilot dashboard with stock and expiry alerts, aging, tasks and a Today view.                                                                                                                                            | V9-11A, V9-8F                 | `v9-11b-dashboard-v2`         | stock and expiry widgets, receivables aging, Today view, task list, widget visibility per user                                                                                                                                                                        | widgets appear only when their data exists; preferences persist per user                                                                                                                                                         | L   | none                                                                                                                                                                                                                                                   |
| 52  | V9-11C   | Named report registry and explain-this-number contract                         | Create the typed registry of named, tested read-only report functions that the assistant and explain-number features will call.                                                                                                    | V9-11A                        | `v9-11c-report-registry`      | packages/core/reports/registry (name, Zod params, description, result schema, drilldown), report-call audit                                                                                                                                                           | every function has validation, authorization and a golden test; results carry report name, period, filters and drilldown reference                                                                                               | M   | none                                                                                                                                                                                                                                                   |
| 53  | V9-12A   | Entitlements, plan limits and usage metering                                   | Enforce plans and limits on the server for every entitled action and meter usage per company.                                                                                                                                      | V9-8B                         | `v9-12a-entitlements`         | plan, subscription, entitlement and usage_event tables, requireEntitlement() in defineAction/defineRoute, limits (companies, users, accountant seats, invoice volume, storage, AI usage, e-invoice volume), grace logic, usage screen                                 | every entitled action is denied server-side when the plan forbids it, even if the UI is bypassed; counters equal event sums                                                                                                      | L   | Owner defines plan names, limits and grace period.                                                                                                                                                                                                     |
| 54  | V9-12B ★ | Cashfree subscriptions                                                         | Implement Cashfree subscriptions with secure idempotent webhooks, sandbox only.                                                                                                                                                    | V9-12A                        | `v9-12b-cashfree`             | checkout and subscription creation, signed webhook handler, billing history, failed-renewal grace flow, billing pages                                                                                                                                                 | replayed or forged webhooks cause no state change; transitions follow a documented state machine                                                                                                                                 | L   | Build and test against Cashfree sandbox/mock fixtures; private TEST credentials and live sandbox smoke test remain owner-only actions.                                                                                                                 |
| 55  | V9-13A   | AI foundation: provider, redaction, consent, quotas, evaluation                | Build the safe AI layer every AI feature uses, with the architectural boundary enforced by tests.                                                                                                                                  | V9-12A, V9-11C                | `v9-13a-ai-foundation`        | AiProvider abstraction (Gemini adapter via the Vercel AI SDK after verifying it is installable and compatible), redaction pipeline, consent record, quota enforcement, structured output with Zod, evaluation harness, cost and latency logging, boundary test        | no import path from AI or automation modules to kernel or document writers; AI-off mode keeps the product usable; injection corpus fails closed                                                                                  | XL  | Owner approves AI provider, data-processing terms and consent text, and supplies the provider key privately.                                                                                                                                           |
| 56  | V9-13B   | Indi: the NLP helper agent                                                     | Build Indi, a docked assistant that answers questions about the user's business, helps with the software, and prepares work, in English, Hindi and Hinglish.                                                                       | V9-13A, V9-11C, V9-4C         | `v9-13b-indi-assistant`       | IndiDock (side panel on desktop, bottom drawer on mobile, toggle and shortcut), conversation store with retention, tool registry over the report registry, help knowledge base with citations, context chips, answer envelope with drill-down links, feedback         | numeric answers equal registry results exactly; help answers cite a help article or say they cannot find one; writes are refused                                                                                                 | XL  | Owner approves retention period and privacy copy.                                                                                                                                                                                                      |
| 57  | V9-13C   | AI-assisted autofill and categorization                                        | Extend deterministic autofill with bounded AI help: resolve existing matches first, then validated reference data, then ranked suggestions, always user-confirmed.                                                                 | V9-13A, V9-5C, V9-8A          | `v9-13c-ai-autofill`          | suggestion service for item and party fields, HSN/SAC candidates, ledger categorization, confidence and source display, correction capture                                                                                                                            | suggested HSN/SAC values are accepted only if they exist in validated reference data with a citation                                                                                                                             | L   | none                                                                                                                                                                                                                                                   |
| 58  | V9-13D   | Natural-language voucher drafts                                                | Turn commands in English, Hindi and Hinglish into validated prefilled drafts, never posted transactions.                                                                                                                           | V9-13A, V9-8C, V9-7D          | `v9-13d-nlp-drafts`           | command parser to a typed intent schema, draft creation or prefilled-form navigation, party and item resolution through search, review screen                                                                                                                         | every command yields a draft or a clarification, never a posted voucher                                                                                                                                                          | L   | none                                                                                                                                                                                                                                                   |
| 59  | V9-13E   | Scan-to-draft for bills and receipts                                           | Extract bill and receipt data from images or PDFs into draft documents with a human review screen.                                                                                                                                 | V9-13A, V9-8B                 | `v9-13e-scan`                 | private upload, extraction through the provider with strict Zod, draft bill creation with confidence flags, duplicate-bill detection, review UI                                                                                                                       | malicious files rejected; extraction scores reported on a labelled fixture set                                                                                                                                                   | L   | Labelled anonymised sample documents.                                                                                                                                                                                                                  |
| 60  | V9-13F   | Automation: reminders, anomalies, bank-match suggestions, cash-flow insight    | Add justified automations that prepare work for humans.                                                                                                                                                                            | V9-13A, V9-8G, V9-8H          | `v9-13f-automation`           | payment reminder schedules, anomaly rules and alerts, bank-match suggestion ranking, cash-flow summary, explain-this-number action                                                                                                                                    | all automated actions are idempotent, audited and within quotas; nothing posts to the books                                                                                                                                      | L   | Owner approves reminder templates and channels (email first).                                                                                                                                                                                          |
| 61  | V9-13G   | Bookkeeping copilot review queue                                               | Provide one reviewable queue of AI and automation suggestions that learns only from user corrections as preferences.                                                                                                               | V9-13D, V9-13E, V9-13F        | `v9-13g-copilot`              | suggestion queue model, review UI with accept, edit, reject, correction feedback store, internal cost dashboard                                                                                                                                                       | accepting goes through the documented draft-to-post path by a human action                                                                                                                                                       | L   | Owner defines which suggestion classes may bulk-accept (default none).                                                                                                                                                                                 |
| 62  | V9-14A ★ | Security hardening across both hosts                                           | Audit and harden security across both applications, the bridge and integrations.                                                                                                                                                   | V9-13G                        | `v9-14a-security`             | threat model, security test suite expansion, CSP and header policy per host, host-header and open-redirect tests, cookie audit, secret scanning, dependency audit, authorization sweep                                                                                | every route and action uses defineRoute/defineAction/defineWorker; cross-tenant suite passes for every tenant table; no cross-host token leakage                                                                                 | L   | Owner triages advisories, rotates flagged credentials, arranges legal review of privacy obligations.                                                                                                                                                   |
| 63  | V9-14B   | Reliability, observability, deployment and restore                             | Make failures visible and recoverable and document the two-host deployment.                                                                                                                                                        | V9-14A                        | `v9-14b-reliability`          | structured logging, error monitoring hook, health endpoints per app, alert rules, backup and restore runbook with a LOCAL_DOCKER drill, deployment topology doc (domains, DNS, TLS, env promotion Docker to DEV to PROD), rollback runbook, integrity job scheduling  | restore drill reproduces a known dataset and the integrity job is green afterwards                                                                                                                                               | L   | Owner chooses monitoring vendor and production backup tooling.                                                                                                                                                                                         |
| 64  | V9-14C   | PWA and offline-draft safety                                                   | Make the product app installable and mobile-first with offline drafts that can never corrupt the books.                                                                                                                            | V9-14A                        | `v9-14c-pwa`                  | manifest, service worker policy, install prompt, offline draft storage, sync-on-reconnect with conflict handling (apps/app only)                                                                                                                                      | offline drafts sync idempotently; posting is impossible offline; no authenticated page content is cached unsafely                                                                                                                | L   | none                                                                                                                                                                                                                                                   |
| 65  | V9-14D ★ | Release readiness and professional sign-off gate                               | Produce the launch-readiness assessment and enforce the professional sign-off gate.                                                                                                                                                | V9-14B, V9-14C, V9-10F, V9-9C | `v9-14d-release`              | docs/v9/release-readiness.md, completed checklists, docs/ca-signoff.md final state, check:signoff production simulation, owner action list                                                                                                                            | milestone gates pass; production is BLOCKED while any release-blocking CA/CMA item is PENDING                                                                                                                                    | L   | Real CA/CMA review; plan and pricing decisions; owner-run production setup.                                                                                                                                                                            |

Coverage check against the brief (all present): separate hosts and company URLs (0C, 1B, 4C); separate accounts surface (1A, 5E); full redesign (4A to 4D, 7D); colour system (4A, 4B); Google OAuth with Better Auth (1A); Next.js LTS, Drizzle, Supabase prod and DEV, Docker Desktop (0D); shadcn everywhere (4B); spreadsheet-like and tree tables, simple vs complex (6A to 6C); charts and cards (6D); sidebar shell (4C); AI, NLP helper and automation (13A to 13G); autofill (5C, 13C); comboboxes with add-new (5B); full-page forms (5A, 5D, 5F, 8C, 8D); kernel, processing, formatting, units and conversions (2A to 2D); e-invoicing and e-way bill (9B, 9C); migration from Tally, Busy, Vyapar and others (3A to 3C, 7A, 10A to 10F).

---

# E. PHASE PROMPTS

Each fenced block below is the complete prompt for one session. Copy the whole block. The block starts with the embedded common header, then the 13 mandatory sections.

## Phase group 0 - Foundation: audit, governance, monorepo, environments

### V9-0A - Verified baseline audit and reuse map

Run # 1 · branch `v9-0a-baseline` · complexity S · standard model is sufficient

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-0A - Verified baseline audit and reuse map
   BRANCH: v9-0a-baseline   |   Phase group: G0   |   Complexity: S   |   Standard model is sufficient.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: none. Owner-only follow-up (not a blocker to safe engineering progress): none
- none (verify the repository is on a clean, known branch).

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Produce an evidence-backed picture of what the repository really contains and decide, module by module, what V9 KEEPS, MOVES, REWRITES or RETIRES. No source edits.
Expected result (deliverables): docs/v9/baseline-audit.md, docs/v9/reuse-map.md, docs/v9/phase-status.md, docs/v9/contradictions.md, docs/v9/agent-run-log.md, docs/v9/automation-blockers.md, docs/v9/owner-action-ledger.md
Gate summary: every reuse-map row cites a command and its output; zero source edits (git diff shows docs only)

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- git state: branches, uncommitted changes, last 30 commits
- package.json, package-lock.json, AGENTS.md, docs/
- src/server (kernel, tax, reports, tally, time, jobs), db/migrations, scripts, bridge/, electron/
- src/app and src/components (the current UI)
- config/db-targets.json and src/server/db/target-guard

5. ORDERED IMPLEMENTATION TASKS
1. Run install, typecheck, lint, unit tests and DB tests (LOCAL_DOCKER only) and record exact results, including failures.
2. Build the reuse map: classify every top-level module as KEEP (kernel, SQL migrations, tax engine, Tally pipeline and Go bridge), MOVE (to packages/*), REWRITE (all UI, shell, navigation, dashboard) or RETIRE (Electron wrapper, legacy auth/ORM remnants, unused libraries). Give a one-line reason and the size (files, LOC) for each.
3. Grep the whole tree for Prisma, NextAuth, AG Grid, phosphor, framer-motion, bcryptjs and jose usage; classify each hit EXECUTABLE or DOC-ONLY.
4. Quantify UI debt as the retirement justification: counts of raw HTML controls, hard-coded colours, mock-data imports, routes with horizontal-tab navigation, and routes that fail at 390px.
5. Read-only: via the guarded runner record SUPABASE_DEV server_version and extension list (names only) so V9-0D can match the Docker Postgres major version.
6. Record the Tally defect state from the last report as UNVERIFIED unless reproduced; do not fix it.

6. DO NOT CHANGE IN THIS SESSION
- Any source file, migration, dependency or config. Any data in SUPABASE_DEV.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- Evidence only; a status label from an older document is never evidence.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Reproducibility check: re-running each recorded command reproduces the recorded exit code.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- Every KEEP/MOVE/REWRITE/RETIRE row has evidence.
- phase-status.md lists the verified state of every v8 phase (done, partial, not started) with evidence.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run test:db   (LOCAL_DOCKER)
- git status --short; git log --oneline -30
- npm ci (or the repo's install command)
- git diff --check

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- DB BLOCK: tenant tables have company_id NOT NULL, RLS enabled and FORCED, composite FKs and policies with cross-tenant tests; SQL migration replayable from empty on LOCAL_DOCKER; Drizzle schema matches the SQL (drift check); non-ORM objects listed in docs/raw-sql-objects.md; runtime role app_runtime is NOBYPASSRLS; migrate SUPABASE_DEV only via db:migrate:dev after Docker is green; never production.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

### V9-0B - Governance sync and V9 decision records

Run # 2 · branch `v9-0b-governance` · complexity S · standard model is sufficient

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-0B - Governance sync and V9 decision records
   BRANCH: v9-0b-governance   |   Phase group: G0   |   Complexity: S   |   Standard model is sufficient.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-0A. Owner-only follow-up (not a blocker to safe engineering progress): Agent records safe defaults and proceeds; owner reviews docs/v9/owner-decisions.md after the complete run.
- V9-0A merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Make the repository's own rules match V9 so every later session reads one constitution, and record the architecture decisions as ADRs.
Expected result (deliverables): AGENTS.md V9 section, docs/v9/adr/ADR-001..ADR-008, docs/v9/owner-decisions.md, refreshed docs/ca-signoff.md
Gate summary: no statement in AGENTS.md contradicts V9-0A evidence; ADR index exists; check:signoff still behaves as before

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- AGENTS.md
- docs/v9/*
- docs/ca-signoff.md
- scripts/check-signoff*

5. ORDERED IMPLEMENTATION TASKS
1. Write ADR-001 host topology and company URLs (accounts.indisoftpro.com, app.indisoftpro.com/{companySlug}; path-based vs per-company subdomain compared; default path-based because wildcard certificates, cookie scope and CA users with many companies make subdomain-per-company costlier).
2. ADR-002 authentication: Google-only through Better Auth, parent-domain session cookie, session verification in both apps, Better Auth organization plugin vs the existing membership tables (default: keep own membership tables because RLS depends on them).
3. ADR-003 monorepo: npm workspaces (existing lockfile) vs pnpm/Turborepo; ADR-004 data tiers (LOCAL_DOCKER, SUPABASE_DEV as the testing database, PRODUCTION) and Supabase region; ADR-005 table engine (status: proposed, decided in V9-6A); ADR-006 design language, icon set and fonts (status: proposed, accepted in V9-4A); ADR-007 e-invoice and e-way bill through a GSP adapter; ADR-008 migration engine and source adapters.
4. Update AGENTS.md: replace stale statements, add rules 11 (two-surface boundary) and 12 (UI law) of the V9 header, keep E1-E12.
5. Create docs/v9/owner-decisions.md with every question in section A.13 of this book, its default and the phase that needs the answer.
6. Add the V9 CA/CMA gates (units, formatting, e-invoice applicability, e-way thresholds) to docs/ca-signoff.md as PENDING.

6. DO NOT CHANGE IN THIS SESSION
- Code, migrations, dependencies.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- AGENTS.md is shared: re-read it immediately before editing and edit only the V9 sections.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- check:signoff run before and after: same behaviour.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- ADRs have status, context, decision, alternatives, consequences and revisit trigger.
- owner-decisions.md has a default for every question.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

### V9-0C - Monorepo and two-app skeleton

Run # 3 · branch `v9-0c-monorepo` · complexity L · use your strongest model for this session

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-0C - Monorepo and two-app skeleton
   BRANCH: v9-0c-monorepo   |   Phase group: G0   |   Complexity: L   |   Use your strongest model for this session.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-0B. Owner-only follow-up (not a blocker to safe engineering progress): none
- V9-0B merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Restructure into a workspace monorepo with two separately deployable Next.js apps and shared packages, moving code without changing behaviour.
Expected result (deliverables): apps/accounts, apps/app, apps/legacy (frozen), packages/{db,core,auth,contracts,ui,config}, root workspace scripts, boundary lint
Gate summary: both apps build and serve a health page on their own hosts; legacy app still builds; all pre-existing tests keep their result; boundary lint passes

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- root package.json and tsconfig
- src/server (to become packages/core and packages/db)
- src/app and src/components (to become apps/legacy, frozen)
- scripts/, vitest/playwright/eslint configs, CI files

5. ORDERED IMPLEMENTATION TASKS
1. Create npm workspaces (or the ADR-003 choice). Move src/server into packages/core and packages/db with git mv and update imports mechanically; keep behaviour identical.
2. Create apps/accounts (port 3001) and apps/app (port 3000) from the current Next.js LTS, each with its own app/, next.config, env schema (t3-env), middleware/proxy and a /api/health route. Apps depend on packages through the workspace, never through relative paths.
3. Move the existing UI to apps/legacy, frozen: not deployed, not maintained, excluded from CI gates, scheduled for deletion in V9-7D. Legacy must keep building so the owner can still operate Tally import on SUPABASE_DEV until V9-7A replaces it.
4. Add boundary rules (ESLint restricted imports or a small script; add dependency-cruiser only if ADR-003 approves): apps/accounts may import packages/auth, packages/ui, packages/contracts and the provisioning module of packages/core, and nothing else from core; apps/app must not import apps/accounts or apps/legacy; packages never import apps.
5. Create root scripts: typecheck, lint, test, build (all workspaces), dev:app, dev:accounts, lint:boundaries, lint:tokens (stub until V9-4B).

6. DO NOT CHANGE IN THIS SESSION
- Behaviour, SQL migrations, kernel logic, test expectations.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- Pure moves plus config; no refactors. Each move commit must leave typecheck green.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- The full pre-existing unit and DB test suites run from the new locations with identical results; a boundary-violation fixture proves the lint fails when it should.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- No relative import crosses a workspace boundary.
- Build output of apps/accounts contains no kernel, document or report code (analysis attached).
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run test:db   (LOCAL_DOCKER)
- npm run lint:boundaries
- npm run build
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- DB BLOCK: tenant tables have company_id NOT NULL, RLS enabled and FORCED, composite FKs and policies with cross-tenant tests; SQL migration replayable from empty on LOCAL_DOCKER; Drizzle schema matches the SQL (drift check); non-ORM objects listed in docs/raw-sql-objects.md; runtime role app_runtime is NOBYPASSRLS; migrate SUPABASE_DEV only via db:migrate:dev after Docker is green; never production.
- KERNEL BLOCK: only packages/core kernel writes vouchers and lines; run property tests (fast-check) for balance, immutability, reversal and conversion; run concurrency tests on LOCAL_DOCKER; numbering is gap-free per series; projections are rebuildable with drift tests; tests run under TZ=Asia/Kolkata and UTC; performance numbers are measured, never asserted.
- TWO-SURFACE BLOCK: run npm run lint:boundaries and attach the result; for any change touching apps/accounts attach build-output proof that no kernel, document, report or product-shell code is bundled; confirm no token or secret appears in any URL or redirect; confirm cookies are the only shared credential.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

### V9-0D - Environments: Docker Desktop, data tiers, hostnames and CI

Run # 4 · branch `v9-0d-environments` · complexity L · use your strongest model for this session

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-0D - Environments: Docker Desktop, data tiers, hostnames and CI
   BRANCH: v9-0d-environments   |   Phase group: G0   |   Complexity: L   |   Use your strongest model for this session.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-0C. Owner-only follow-up (not a blocker to safe engineering progress): Use LOCAL_DOCKER as the autonomous test environment; document Supabase region, private DEV credentials and hosting decisions as owner-only setup tasks. Default to Mumbai if available and two Vercel projects in planning docs; do not wait for them.
- V9-0C merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Give every developer and CI job one reproducible environment with three data tiers and the safeguards that keep production unreachable by agents.
Expected result (deliverables): docker-compose.yml, .env.example per app (names only), updated target guard and config/db-targets.json, test:e2e:dev namespaced runner, DB role migrations, CI workflow, docs/v9/environments.md
Gate summary: docker compose up gives a migrated empty LOCAL_DOCKER database; both apps run on *.indisoftpro.localhost; the guard refuses a production URL in every script

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- src/server/db/target-guard (now in packages/db)
- config/db-targets.json
- existing docker files and db:* scripts
- CI configuration

5. ORDERED IMPLEMENTATION TASKS
1. Docker Desktop: compose file with Postgres at the same major version as the Supabase projects (from V9-0A), healthcheck, named volume, `_test` database naming enforced by the guard.
2. Three tiers in the guard: LOCAL_DOCKER (destructive allowed), SUPABASE_DEV (testing database: migrations through db:migrate:dev, namespaced E2E, no truncate or reset), PRODUCTION (every script resolves to a hard refusal for agents; production migrations only via a manual-approval release workflow run by the owner).
3. test:e2e:dev runner: creates companies with slug prefix `t-<runid>`, records created ids, deletes only those, and refuses to run if any non-namespaced company would be touched. Prove with a test that tries to touch a non-test company and fails.
4. DB roles: migrator (owner of objects), app_runtime (NOBYPASSRLS, least privilege, used by both apps); revoke privileges from Supabase anon/authenticated on application schemas and prove the Supabase Data API cannot read tenant tables. Application code never uses the service-role key.
5. Connection config: pooled connection for runtime (postgres.js with prepare disabled when the transaction pooler is used; verify against Supabase docs), direct connection for migrations.
6. Local hostnames: accounts.indisoftpro.localhost:3001 and app.indisoftpro.localhost:3000. Verify in Chrome, Edge and Firefox that a cookie with Domain=.indisoftpro.localhost is shared; if any browser refuses, document the fallback (hosts-file entries) and keep production config unchanged.
7. CI: install, typecheck, lint, boundaries, unit, DB tests on a Postgres service container, build both apps. No production secrets in CI.

6. DO NOT CHANGE IN THIS SESSION
- Application behaviour, migration content, kernel code.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- Never print connection strings with credentials. Never run any prod script.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Guard unit tests for each tier and for a malformed URL; namespaced-runner safety test; role-privilege test run from the app_runtime role.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- Cross-subdomain cookie probe page works on both local hosts (or fallback documented).
- `SELECT` from a tenant table as the Supabase anon role is denied (LOCAL_DOCKER simulation plus read-only check on SUPABASE_DEV through the guarded runner).
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run test:db   (LOCAL_DOCKER)
- npm run lint:boundaries
- docker compose up -d db
- npm run db:reset:test && npm run db:migrate:local
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- DB BLOCK: tenant tables have company_id NOT NULL, RLS enabled and FORCED, composite FKs and policies with cross-tenant tests; SQL migration replayable from empty on LOCAL_DOCKER; Drizzle schema matches the SQL (drift check); non-ORM objects listed in docs/raw-sql-objects.md; runtime role app_runtime is NOBYPASSRLS; migrate SUPABASE_DEV only via db:migrate:dev after Docker is green; never production.
- SECURITY BLOCK: authorization comes from the database (membership, isActive, company active, role), never from client-supplied ids or UI state; foreign and unknown company slugs behave identically; secrets only by env NAME; logs and reports contain no secrets or personal data; webhooks and workers verify signatures before parsing; no outbound HTTP to user-supplied hosts; third-party live credentials are never used by agents (sandbox or test only).
- TWO-SURFACE BLOCK: run npm run lint:boundaries and attach the result; for any change touching apps/accounts attach build-output proof that no kernel, document, report or product-shell code is bundled; confirm no token or secret appears in any URL or redirect; confirm cookies are the only shared credential.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

## Phase group 1 - Identity and tenancy: Google OAuth, companies, company URLs

### V9-1A - Google OAuth with Better Auth and cross-subdomain sessions

Run # 5 · branch `v9-1a-google-auth` · complexity L · use your strongest model for this session

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-1A - Google OAuth with Better Auth and cross-subdomain sessions
   BRANCH: v9-1a-google-auth   |   Phase group: G1   |   Complexity: L   |   Use your strongest model for this session.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-0D. Owner-only follow-up (not a blocker to safe engineering progress): Build and test Google OAuth with local mocks and document the exact Google Cloud client/origin/redirect setup; live OAuth smoke test remains an owner-only action requiring private credentials.
- V9-0D merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Make Google OAuth through Better Auth the only way to sign in, with one session shared securely between accounts.indisoftpro.com and app.indisoftpro.com.
Expected result (deliverables): packages/auth, sign-in/sign-out handlers in apps/accounts, getSession helpers for both apps, removed legacy auth code and dependencies
Gate summary: a user signs in on accounts and is recognised on app without a second login; no password, OTP or magic-link path exists; open-redirect tests pass

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- packages/auth and any existing Better Auth config
- users, sessions, accounts tables and migrations
- legacy sign-in routes in apps/legacy
- package.json for bcryptjs/jose/other auth remnants

5. ORDERED IMPLEMENTATION TASKS
1. Configure Better Auth with the Drizzle adapter (generate the schema with the official CLI, then hand-write the SQL migration; list in docs/raw-sql-objects.md), Google as the only provider, emailAndPassword disabled, requested scopes limited to openid email profile.
2. Cross-subdomain cookies: enable crossSubDomainCookies with the parent domain from env, HttpOnly, Secure in production, SameSite Lax; trustedOrigins = accounts and app origins per environment; cookie prefix fixed. Verify option names against the Better Auth version installed.
3. Mount the auth handler only on apps/accounts (/api/auth/[...all]); Google redirect URI is therefore https://accounts.indisoftpro.com/api/auth/callback/google (and the localhost equivalent). apps/app reads the session through the shared package against the same database and secret, never by calling accounts over HTTP.
4. Require email_verified from Google; reject accounts without it. Link accounts by Google subject, never by email alone.
5. returnTo handling: a pure function that accepts only paths on the app origin or accounts origin from an allowlist; reject protocol-relative, encoded and backslash tricks; table-driven tests.
6. Sign-out (this device and all devices), session list and revoke, session expiry and refresh policy documented; rate-limit auth endpoints with Upstash.
7. Delete legacy credentials code and any dependency used only by it (verify with grep before removal).

6. DO NOT CHANGE IN THIS SESSION
- Tenant tables, kernel, RLS.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- Secret rotation procedure documented (BETTER_AUTH_SECRET supports rotation; verify option in installed version).
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Integration tests against a local mock of Google's OAuth endpoints so CI never calls Google; unit tests for returnTo; cookie attribute tests; session shared across two Next.js servers on the two local hosts; revoked session is rejected on both apps.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- No route accepts a password.
- Session cookie visible to both hosts and to no other domain.
- Manual real-Google smoke by the owner recorded.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run test:db   (LOCAL_DOCKER)
- npm run lint:boundaries
- npm run test -w packages/auth
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- DB BLOCK: tenant tables have company_id NOT NULL, RLS enabled and FORCED, composite FKs and policies with cross-tenant tests; SQL migration replayable from empty on LOCAL_DOCKER; Drizzle schema matches the SQL (drift check); non-ORM objects listed in docs/raw-sql-objects.md; runtime role app_runtime is NOBYPASSRLS; migrate SUPABASE_DEV only via db:migrate:dev after Docker is green; never production.
- SECURITY BLOCK: authorization comes from the database (membership, isActive, company active, role), never from client-supplied ids or UI state; foreign and unknown company slugs behave identically; secrets only by env NAME; logs and reports contain no secrets or personal data; webhooks and workers verify signatures before parsing; no outbound HTTP to user-supplied hosts; third-party live credentials are never used by agents (sandbox or test only).
- TWO-SURFACE BLOCK: run npm run lint:boundaries and attach the result; for any change touching apps/accounts attach build-output proof that no kernel, document, report or product-shell code is bundled; confirm no token or secret appears in any URL or redirect; confirm cookies are the only shared credential.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

### V9-1B - Tenancy, roles, company URLs and the accounts-to-app handoff (MILESTONE)

Run # 6 · branch `v9-1b-tenancy` · complexity XL · use your strongest model for this session

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-1B - Tenancy, roles, company URLs and the accounts-to-app handoff ★
   BRANCH: v9-1b-tenancy   |   Phase group: G1   |   Complexity: XL   |   Use your strongest model for this session.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-1A. Owner-only follow-up (not a blocker to safe engineering progress): Use the documented default role/External CA-seat model and queue owner review.
- V9-1A merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Implement companies, memberships, roles, invitations and the company-scoped URL model app.indisoftpro.com/{companySlug}, with server-enforced isolation across both hosts.
Expected result (deliverables): company, company_slug_history, membership, role/permission model, invitation tables; resolveCompanyContext; company provisioning module; picker redirect logic; cross-tenant test suite
Gate summary: a signed-in user can open only companies they belong to; unknown or foreign slugs return the same 404; every tenant table passes the cross-tenant suite

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- existing company, membership and RLS migrations
- withTenantTx and defineRoute/defineAction
- packages/core seed code (default chart of accounts, FY, numbering)

5. ORDERED IMPLEMENTATION TASKS
1. Slug design: lowercase name plus a short random suffix (for example acme-traders-4f9k), unique, reserved-word list (new, select, api, settings, _next, static, and every top-level route), history table so old slugs redirect after a rename.
2. Roles: Owner, Admin, Accountant, Staff, Viewer, External CA (cross-company seat). Write the permission matrix as data (docs plus a typed table), enforced in defineAction/defineRoute and surfaced to the UI as capability flags.
3. Invitations by Google email: single-use, expiring, bound to the invited email; accepting requires the matching verified Google identity.
4. apps/app `/[company]/layout`: authenticate via the shared session, resolve slug to company, check active membership in the database, open withTenantTx with the resolved company id, store last-used company in a cookie. `/` redirects: no company to the accounts onboarding, one company straight in, several to the picker.
5. Company provisioning module in packages/core (the only core code apps/accounts may import): create company with defaults, FY April-March, default chart of accounts seed, numbering series, owner membership, in one transaction, idempotent on retry.
6. Handoff: accounts redirects to `https://app.../{slug}/home?welcome=1`; no token or identifier of any secret in the URL; the session cookie is the only credential.
7. Responses must not reveal whether a slug exists: foreign and unknown slugs behave identically (status, body, timing within tolerance).

6. DO NOT CHANGE IN THIS SESSION
- Kernel logic and accounting tables beyond adding/using company_id.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- Never trust a company id from the client; authorization comes only from the database.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Cross-tenant suite over every tenant table and every defineAction; role-matrix tests; invitation misuse tests; slug enumeration test; provisioning idempotency and rollback test.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- Zero cross-tenant reads or writes in the suite.
- A removed member loses access on the next request.
- Renamed company slug redirects.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run test:db   (LOCAL_DOCKER)
- npm run lint:boundaries
- npm run test:e2e
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- DB BLOCK: tenant tables have company_id NOT NULL, RLS enabled and FORCED, composite FKs and policies with cross-tenant tests; SQL migration replayable from empty on LOCAL_DOCKER; Drizzle schema matches the SQL (drift check); non-ORM objects listed in docs/raw-sql-objects.md; runtime role app_runtime is NOBYPASSRLS; migrate SUPABASE_DEV only via db:migrate:dev after Docker is green; never production.
- KERNEL BLOCK: only packages/core kernel writes vouchers and lines; run property tests (fast-check) for balance, immutability, reversal and conversion; run concurrency tests on LOCAL_DOCKER; numbering is gap-free per series; projections are rebuildable with drift tests; tests run under TZ=Asia/Kolkata and UTC; performance numbers are measured, never asserted.
- SECURITY BLOCK: authorization comes from the database (membership, isActive, company active, role), never from client-supplied ids or UI state; foreign and unknown company slugs behave identically; secrets only by env NAME; logs and reports contain no secrets or personal data; webhooks and workers verify signatures before parsing; no outbound HTTP to user-supplied hosts; third-party live credentials are never used by agents (sandbox or test only).
- TWO-SURFACE BLOCK: run npm run lint:boundaries and attach the result; for any change touching apps/accounts attach build-output proof that no kernel, document, report or product-shell code is bundled; confirm no token or secret appears in any URL or redirect; confirm cookies are the only shared credential.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

## Phase group 2 - Accounting core: kernel, units and conversions, formatting, integrity

### V9-2A - Accounting core extraction and characterization

Run # 7 · branch `v9-2a-core-extract` · complexity L · use your strongest model for this session

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-2A - Accounting core extraction and characterization
   BRANCH: v9-2a-core-extract   |   Phase group: G2   |   Complexity: L   |   Use your strongest model for this session.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-0C. Owner-only follow-up (not a blocker to safe engineering progress): none
- V9-0C merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Give the accounting kernel a clean public API inside packages/core and lock its current behaviour with characterization tests before anything is built on it.
Expected result (deliverables): packages/core public exports (kernel, reports, tax, time, money), kernel contracts in packages/contracts, characterization suite, boundary tests
Gate summary: only packages/core/kernel writes vouchers and lines (grep and boundary test); golden fixtures reproduce identical trial balances before and after

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- packages/core kernel and its tests
- db/migrations triggers and constraints
- docs on engine rules E1-E12

5. ORDERED IMPLEMENTATION TASKS
1. Define the kernel's input and output contracts as Zod schemas in packages/contracts (posting request, reversal, amendment, numbering, period lock) and make the apps depend on contracts, not internals.
2. Add characterization tests from golden vouchers (sales, purchase, receipt, payment, journal, contra, credit/debit note, reversal) capturing current behaviour before any change.
3. Enforce the single-writer rule with a lint rule plus a test that scans for direct inserts into voucher tables outside the kernel.
4. Export a narrow public surface via package exports maps; internal modules are not importable from apps.

6. DO NOT CHANGE IN THIS SESSION
- Posting rules, triggers, numbering behaviour.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- No behavioural change; any bug found is recorded in docs/v9/kernel-findings.md and fixed only with a failing test first.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Characterization suite, scan test, boundary test, run under TZ=Asia/Kolkata and UTC.
- API-surface snapshot test: adding or removing an export fails unless docs/v9/kernel-api.md changes in the same commit.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- Suite green from an empty database.
- Public API documented in docs/v9/kernel-api.md.
- A deliberately illegal import from an app into a kernel internal fails lint:boundaries.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run test:db   (LOCAL_DOCKER)
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- DB BLOCK: tenant tables have company_id NOT NULL, RLS enabled and FORCED, composite FKs and policies with cross-tenant tests; SQL migration replayable from empty on LOCAL_DOCKER; Drizzle schema matches the SQL (drift check); non-ORM objects listed in docs/raw-sql-objects.md; runtime role app_runtime is NOBYPASSRLS; migrate SUPABASE_DEV only via db:migrate:dev after Docker is green; never production.
- KERNEL BLOCK: only packages/core kernel writes vouchers and lines; run property tests (fast-check) for balance, immutability, reversal and conversion; run concurrency tests on LOCAL_DOCKER; numbering is gap-free per series; projections are rebuildable with drift tests; tests run under TZ=Asia/Kolkata and UTC; performance numbers are measured, never asserted.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

### V9-2B - Units, conversions, number and document formatting

Run # 8 · branch `v9-2b-units-format` · complexity XL · use your strongest model for this session

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-2B - Units, conversions, number and document formatting
   BRANCH: v9-2b-units-format   |   Phase group: G2   |   Complexity: XL   |   Use your strongest model for this session.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-2A. Owner-only follow-up (not a blocker to safe engineering progress): Use cited official rules and synthetic numbering examples; queue CA/CMA review and owner-provided company-specific samples before production use.
- V9-2A merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Build the unit-of-measure and conversion system and the Indian number, currency, date and document-number formatting that every later phase (items, invoices, e-invoice, imports, reports) depends on.
Expected result (deliverables): unit and conversion tables, UQC reference data, conversion service, formatting library, company format settings, document numbering patterns
Gate summary: round-trip conversion property tests pass; formatting golden vectors pass; numbering patterns validate against GST invoice-number constraints

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- existing item/unit tables and stock code
- Tally unit import code
- docs on numbering series

5. ORDERED IMPLEMENTATION TASKS
1. Units: system reference table of GST Unit Quantity Codes (UQC) from the cited official list, company units mapped to a UQC, allowed decimal places per unit (NOS 0, KGS 3, and so on as data), simple and compound units (for example Box of 12 Nos).
2. Conversions: per item base unit plus alternate units with exact decimal factors; separate default purchase, sales and reporting units; stock always stored in the base unit; conversion service in decimal.js with a documented rounding policy per context (quantity, rate, amount); rate-per-unit conversion (rate per box to rate per piece).
3. Formatting library: Indian digit grouping (12,34,567.89), compact lakh/crore (₹1.2 Cr, ₹3.4 L), negative and Dr/Cr display options, amount in words (Indian numbering, rupees and paise), quantity formatting by unit decimals, parsing of user input in both grouping styles, date formats (DD-MM-YYYY default, FY labels like 2026-27), en and hi locale support; all money stays decimal strings.
4. Company format settings table (decimals for quantity, rate and amount; rounding; negative style; date style) with defaults.
5. Document numbering patterns: tokens such as {PREFIX}{FY}{SEQ:5} with per-voucher-type series and FY reset; validate generated numbers against the statutory invoice-number constraints (length and allowed characters) from the cited rule; gap-free allocation through the kernel numbering function.
6. Expose helper hooks for the UI (formatters and parsers) from packages/ui later; this phase ships only the pure libraries and data.

6. DO NOT CHANGE IN THIS SESSION
- Posting rules; existing stock quantities (add conversion without rewriting history).
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- Never use Number or parseFloat for money or quantity; cite the official UQC list and the invoice-number rule in the data/doc.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- fast-check: convert A to B to A equals A within the documented rounding; grouping parse/format round trip; amount-in-words golden table including paise, lakh, crore and zero; numbering concurrency on LOCAL_DOCKER.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- UQC rows carry source and date.
- Compound-unit import fixtures from Tally convert correctly.
- No float arithmetic (grep proof).
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run test:db   (LOCAL_DOCKER)
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- DB BLOCK: tenant tables have company_id NOT NULL, RLS enabled and FORCED, composite FKs and policies with cross-tenant tests; SQL migration replayable from empty on LOCAL_DOCKER; Drizzle schema matches the SQL (drift check); non-ORM objects listed in docs/raw-sql-objects.md; runtime role app_runtime is NOBYPASSRLS; migrate SUPABASE_DEV only via db:migrate:dev after Docker is green; never production.
- KERNEL BLOCK: only packages/core kernel writes vouchers and lines; run property tests (fast-check) for balance, immutability, reversal and conversion; run concurrency tests on LOCAL_DOCKER; numbering is gap-free per series; projections are rebuildable with drift tests; tests run under TZ=Asia/Kolkata and UTC; performance numbers are measured, never asserted.
- PROFESSIONAL-REVIEW BLOCK: statutory rules (rates, sections, thresholds, schema versions, e-invoice and e-way applicability, invoice-number rules, report layouts) are cited, effective-dated data rows, production-disabled until CA/CMA review; ambiguous cases return UNRESOLVED; record each item in docs/ca-signoff.md as PENDING; never write 'CA-approved'.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

### V9-2C - Kernel benchmark harness and performance report

Run # 9 · branch `v9-2c-kernel-bench` · complexity L · use your strongest model for this session

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-2C - Kernel benchmark harness and performance report
   BRANCH: v9-2c-kernel-bench   |   Phase group: G2   |   Complexity: L   |   Use your strongest model for this session.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-2A. Owner-only follow-up (not a blocker to safe engineering progress): Use targets already stated in project docs; where absent, propose explicit provisional targets, measure actual results and queue owner review without blocking engineering.
- V9-2A merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Measure the kernel and report queries under load and fix only what the evidence shows.
Expected result (deliverables): LOCAL_DOCKER load generator (5M lines, 20 tenants, balanced by construction), EXPLAIN (ANALYZE, BUFFERS) reports, docs/v9/diagnosis/kernel-perf.md, evidence-driven indexes
Gate summary: p50/p95/p99 measured for post, reverse, amend, trial balance, P&L, balance sheet, day book and ledger statement and compared with targets

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- kernel code paths, report queries, existing indexes
- pg_stat_statements availability on LOCAL_DOCKER

5. ORDERED IMPLEMENTATION TASKS
1. Generate balanced synthetic data deterministically from a seed; never copy customer data.
2. Measure the operations listed; capture query plans for anything over target; add only indexes or query changes the plans justify, each with before/after numbers.
3. Record the proposed targets (single post p95 under 50 ms; reports p95 under 500 ms at 500k lines and under 2 s at 5M lines; ledger statement p95 under 50 ms) as proposals until the owner confirms.
4. Measure each report at 500k and 5M lines, cold and warm, and measure the cached read-model path (use cache) separately from the raw query path.
5. For any operation missing its target, write a remediation proposal with the plan evidence; apply a change only if the before and after numbers justify it.

6. DO NOT CHANGE IN THIS SESSION
- Kernel semantics.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- Benchmarks run only on LOCAL_DOCKER; report hardware and Postgres settings.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Benchmark scripts reproducible from a seed; regression guard test on the key queries' plans.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- Every number is in the report with its command and environment.
- No index or query change lands without a before and after measurement in the report.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run test:db   (LOCAL_DOCKER)
- npm run bench:kernel
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- DB BLOCK: tenant tables have company_id NOT NULL, RLS enabled and FORCED, composite FKs and policies with cross-tenant tests; SQL migration replayable from empty on LOCAL_DOCKER; Drizzle schema matches the SQL (drift check); non-ORM objects listed in docs/raw-sql-objects.md; runtime role app_runtime is NOBYPASSRLS; migrate SUPABASE_DEV only via db:migrate:dev after Docker is green; never production.
- KERNEL BLOCK: only packages/core kernel writes vouchers and lines; run property tests (fast-check) for balance, immutability, reversal and conversion; run concurrency tests on LOCAL_DOCKER; numbering is gap-free per series; projections are rebuildable with drift tests; tests run under TZ=Asia/Kolkata and UTC; performance numbers are measured, never asserted.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

### V9-2D - Concurrency, property tests and nightly integrity job (MILESTONE)

Run # 10 · branch `v9-2d-kernel-integrity` · complexity L · use your strongest model for this session

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-2D - Concurrency, property tests and nightly integrity job ★
   BRANCH: v9-2d-kernel-integrity   |   Phase group: G2   |   Complexity: L   |   Use your strongest model for this session.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-2C, V9-2B. Owner-only follow-up (not a blocker to safe engineering progress): none
- V9-2C merged or on the same branch lineage; verify its key deliverable exists with a command.
- V9-2B merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Prove the kernel stays correct under concurrency and failure and add a per-company integrity job.
Expected result (deliverables): concurrency suites, fast-check property suites, packages/core/jobs/integrity-check (QStash-ready, locally invokable), integrity result records
Gate summary: 100-200 concurrent posters with zero deadlock failures after the retry policy, zero numbering gaps, projections equal recomputation; integrity job green on clean data and red on a corrupted copy

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- kernel, numbering, projections, jobs directory

5. ORDERED IMPLEMENTATION TASKS
1. Concurrency suites for posting, numbering, stock and allocation; property suites for balance, immutability, reversal and conversion; integrity job comparing projections with recomputation per company and storing visible results; corruption test on a throwaway copy.
2. Concurrency: 100 to 200 concurrent posters across 20 companies and within one company; assert no deadlock failure after the retry policy, numbering gap-free and duplicate-free per series, concurrent stock decrements never go negative when the policy is block.
3. Property suites: any sequence of valid post, reverse and amend keeps every trial balance at zero; posted vouchers are immutable; reversal mirrors lines exactly; allocations never exceed document totals; unit conversion round trips.
4. Integrity job: per company recompute party_outstanding, stock_balance and ledger balances from vouchers, compare with projections, store an integrity_result (counts and mismatch codes only); expose a signed QStash endpoint plus a local invocation script; schedule nightly; a failure raises an owner-visible task.
5. Corruption test: on a throwaway copy alter a projection row and a voucher line sum and prove the job turns red with specific codes.

6. DO NOT CHANGE IN THIS SESSION
- Weakening any trigger or constraint.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- Integrity results show counts and codes only.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- As listed; all under TZ=Asia/Kolkata and UTC.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- Milestone full gate suite passes.
- Integrity job is green on clean data and red on the corrupted copy, with codes.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run test:db   (LOCAL_DOCKER)
- npm run test:concurrency
- npm run test:properties
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- DB BLOCK: tenant tables have company_id NOT NULL, RLS enabled and FORCED, composite FKs and policies with cross-tenant tests; SQL migration replayable from empty on LOCAL_DOCKER; Drizzle schema matches the SQL (drift check); non-ORM objects listed in docs/raw-sql-objects.md; runtime role app_runtime is NOBYPASSRLS; migrate SUPABASE_DEV only via db:migrate:dev after Docker is green; never production.
- KERNEL BLOCK: only packages/core kernel writes vouchers and lines; run property tests (fast-check) for balance, immutability, reversal and conversion; run concurrency tests on LOCAL_DOCKER; numbering is gap-free per series; projections are rebuildable with drift tests; tests run under TZ=Asia/Kolkata and UTC; performance numbers are measured, never asserted.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

## Phase group 3 - Migration engine backend: Tally repair and canonical import

### V9-3A - Tally import diagnosis

Run # 11 · branch `v9-3a-tally-diagnose` · complexity M · standard model is sufficient

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-3A - Tally import diagnosis
   BRANCH: v9-3a-tally-diagnose   |   Phase group: G3   |   Complexity: M   |   Standard model is sufficient.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-2A. Owner-only follow-up (not a blocker to safe engineering progress): Owner confirms the Tally demo company can be re-imported later.
- V9-2A merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Establish the real root causes of the partial Tally onboarding import (last report: groups imported, 711 ledgers quarantined, zero vouchers, stock items and contacts, stopped at the VoucherTypes checkpoint) with evidence.
Expected result (deliverables): docs/v9/diagnosis/tally-onboarding-root-cause.md, hypothesis table (PROVEN/DISPROVEN/UNTESTED), failing characterization tests marked as expected failures
Gate summary: each hypothesis has evidence; the failing payload shapes are reproduced locally with synthetic data

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- Tally normalizer, staging tables, import checkpoints, Go bridge
- last import report and quarantine reasons (counts and codes only)

5. ORDERED IMPLEMENTATION TASKS
1. List hypotheses (field-shape differences, empty-string vs absent, amount and date formats, nested NAME.LIST variants, encoding, enum mismatches, checkpoint logic) and test each against synthetic payloads.
2. Read-only diagnosis on SUPABASE_DEV through the guarded runner for counts by reason code; no writes.
3. Write failing characterization tests for each PROVEN defect.
4. Reproduce the 711-ledger quarantine with synthetic payloads covering every ledger shape the bridge can emit (single versus list nodes, empty versus absent tags, parent group references, opening balance forms).
5. Trace why the run stopped at the VoucherTypes checkpoint: does a quarantine abort the stage, or is it a separate failure?
6. Trace why selected-company screens were empty even where groups imported: company id mismatch, RLS context, wrong read model, or filtering on a status that import never sets.

6. DO NOT CHANGE IN THIS SESSION
- Normalizer logic, data in any database.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- Do not fix in this phase.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Expected-failure tests that name each defect.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- Every hypothesis closed or explicitly UNTESTED with a reason.
- The report ends with an ordered fix plan that V9-3B follows.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run test:db   (LOCAL_DOCKER)
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- DB BLOCK: tenant tables have company_id NOT NULL, RLS enabled and FORCED, composite FKs and policies with cross-tenant tests; SQL migration replayable from empty on LOCAL_DOCKER; Drizzle schema matches the SQL (drift check); non-ORM objects listed in docs/raw-sql-objects.md; runtime role app_runtime is NOBYPASSRLS; migrate SUPABASE_DEV only via db:migrate:dev after Docker is green; never production.
- MIGRATION BLOCK: imports are staged, idempotent on (company_id, source_system, source_key), resumable and never drop records silently: every rejected record has a reason code visible in the quarantine list. Vouchers enter only through the kernel import entry point. Use synthetic or anonymised fixtures; real customer data never enters the repo, logs or reports. Undocumented opening-balance policy: show 'pending', do not import. Supported source versions are exactly those with fixtures. Uploaded files live in private storage with signed URLs and a retention rule.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

### V9-3B - Tally normalization fix, test-first

Run # 12 · branch `v9-3b-tally-fix` · complexity M · standard model is sufficient

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-3B - Tally normalization fix, test-first
   BRANCH: v9-3b-tally-fix   |   Phase group: G3   |   Complexity: M   |   Standard model is sufficient.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-3A. Owner-only follow-up (not a blocker to safe engineering progress): none
- V9-3A merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Fix the proven normalization defects so groups and ledgers normalize with zero silent drops and every rejection has a specific, actionable reason code.
Expected result (deliverables): normalizer fixes, docs/v9/tally-reason-codes.md, fixtures under tests/fixtures/tally/, property tests
Gate summary: all V9-3A expected-failure tests pass; every rejected record carries a reason code; amounts are decimal strings only

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- V9-3A report
- normalizer and fixtures

5. ORDERED IMPLEMENTATION TASKS
1. Fix each defect with its failing test first; extend fixtures for each variant discovered; build the reason-code catalogue with a human-readable fix hint per code; property tests: no record is both imported and quarantined, counts always sum.
2. Handle, according to what V9-3A proved: Tally booleans (Yes/No), YYYYMMDD dates, amounts with Dr/Cr suffix and sign conventions, empty versus absent tags, single versus list nodes, invalid XML characters and entities in names, case-insensitive duplicate names, parent-group resolution order (topological, reserved Primary group), GSTIN format variants, opening balance sign.
3. Every quarantine reason carries a code, a plain-language message and a suggested fix; no reason is a generic catch-all.
4. Add anonymised fixtures for each variant plus a property test that imported plus quarantined plus skipped equals total.

6. DO NOT CHANGE IN THIS SESSION
- Staging schema, kernel.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- Tally versions supported are only those with fixtures.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- As listed.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- Zero silent drops (counts invariant tested).
- No generic 'quarantined during normalization' message remains.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run test:db   (LOCAL_DOCKER)
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- DB BLOCK: tenant tables have company_id NOT NULL, RLS enabled and FORCED, composite FKs and policies with cross-tenant tests; SQL migration replayable from empty on LOCAL_DOCKER; Drizzle schema matches the SQL (drift check); non-ORM objects listed in docs/raw-sql-objects.md; runtime role app_runtime is NOBYPASSRLS; migrate SUPABASE_DEV only via db:migrate:dev after Docker is green; never production.
- MIGRATION BLOCK: imports are staged, idempotent on (company_id, source_system, source_key), resumable and never drop records silently: every rejected record has a reason code visible in the quarantine list. Vouchers enter only through the kernel import entry point. Use synthetic or anonymised fixtures; real customer data never enters the repo, logs or reports. Undocumented opening-balance policy: show 'pending', do not import. Supported source versions are exactly those with fixtures. Uploaded files live in private storage with signed URLs and a retention rule.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

### V9-3C - Migration engine: canonical staging, adapters, resumable idempotent masters

Run # 13 · branch `v9-3c-migration-engine` · complexity XL · use your strongest model for this session

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-3C - Migration engine: canonical staging, adapters, resumable idempotent masters
   BRANCH: v9-3c-migration-engine   |   Phase group: G3   |   Complexity: XL   |   Use your strongest model for this session.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-3B, V9-2B. Owner-only follow-up (not a blocker to safe engineering progress): Use synthetic Tally fixtures and locally repeatable import tests now; queue a real demo-company SUPABASE_DEV smoke test for the owner only if existing private data/credentials make it necessary.
- V9-3B merged or on the same branch lineage; verify its key deliverable exists with a command.
- V9-2B merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Turn the Tally pipeline into the first adapter of a general migration engine so Tally, Busy, Vyapar and Excel/CSV all use one staged, idempotent, resumable, reconcilable path.
Expected result (deliverables): migration_run/stage/record/mapping/lineage tables (RLS), SourceAdapter interface and registry, Tally masters adapter, resume and retry logic, per-stage progress API, quarantine and reason catalogue, docs/v9/migration-engine.md
Gate summary: kill-and-resume yields an identical final state; the same fixture imported twice yields zero duplicates; counts in the progress API equal database counts

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- Tally pipeline, staging tables, QStash worker code
- units and conversions from V9-2B

5. ORDERED IMPLEMENTATION TASKS
1. Define the canonical model (party, ledger account, account group, unit, item, stock group, godown, opening balance placeholder, voucher placeholder) and the SourceAdapter contract: detect(file or connection), supportedVersions, parse to canonical records, sourceKey, sourceVersion.
2. Idempotency key: (company_id, source_system, source_key). Every record has a status (staged, mapped, imported, quarantined, skipped) and a reason code; nothing is dropped silently.
3. Resumable stages with checkpoints; retry action per quarantined record or per reason; long work runs in signed QStash workers; stage progress via a typed API.
4. Mapping layer: source group to account group and nature, source unit to unit and UQC (V9-2B), source ledger type to party or account; mappings are data and editable later in the Migration Center.
5. Lineage: every imported row stores run id and source key so any screen number can be traced to its source.
6. Opening balances: if the policy is undocumented, store as PENDING and do not import (default).
7. Port Tally masters (groups, ledgers, parties, units, stock groups and items) onto the engine and prove company-scoped reads with two-company DB tests.

6. DO NOT CHANGE IN THIS SESSION
- Kernel posting logic; do not import vouchers yet.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- Real customer data never in fixtures or logs.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Resume, idempotency, quarantine, reason-code and two-company isolation tests on LOCAL_DOCKER; property tests for counts invariants.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- Lineage document covers every imported entity type.
- Owner re-run on SUPABASE_DEV reported with counts only.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run test:db   (LOCAL_DOCKER)
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- DB BLOCK: tenant tables have company_id NOT NULL, RLS enabled and FORCED, composite FKs and policies with cross-tenant tests; SQL migration replayable from empty on LOCAL_DOCKER; Drizzle schema matches the SQL (drift check); non-ORM objects listed in docs/raw-sql-objects.md; runtime role app_runtime is NOBYPASSRLS; migrate SUPABASE_DEV only via db:migrate:dev after Docker is green; never production.
- MIGRATION BLOCK: imports are staged, idempotent on (company_id, source_system, source_key), resumable and never drop records silently: every rejected record has a reason code visible in the quarantine list. Vouchers enter only through the kernel import entry point. Use synthetic or anonymised fixtures; real customer data never enters the repo, logs or reports. Undocumented opening-balance policy: show 'pending', do not import. Supported source versions are exactly those with fixtures. Uploaded files live in private storage with signed URLs and a retention rule.
- SECURITY BLOCK: authorization comes from the database (membership, isActive, company active, role), never from client-supplied ids or UI state; foreign and unknown company slugs behave identically; secrets only by env NAME; logs and reports contain no secrets or personal data; webhooks and workers verify signatures before parsing; no outbound HTTP to user-supplied hosts; third-party live credentials are never used by agents (sandbox or test only).

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

## Phase group 4 - Design system and product shell

### V9-4A - Design specification: the optimistic ledger

Run # 14 · branch `v9-4a-design-spec` · complexity M · standard model is sufficient

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-4A - Design specification: the optimistic ledger
   BRANCH: v9-4a-design-spec   |   Phase group: G4   |   Complexity: M   |   Standard model is sufficient.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-0B. Owner-only follow-up (not a blocker to safe engineering progress): Choose the documented optimistic-ledger defaults, prove contrast and browser acceptance, and queue the visual approval packet for owner review after the run.
- V9-0B merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Write the complete V9 design specification before any UI code: colour system, typography, layout, information architecture, page archetypes and interaction rules. The existing tab-and-dashboard layout is retired, not restyled.
Expected result (deliverables): docs/design-system.md (v9), ADR-006 accepted, token table with computed contrast ratios, sitemap and navigation model, page archetype catalogue, /dev/specimen static page in apps/app
Gate summary: every colour pair used for text has a computed contrast ratio recorded (AA); every pattern names its shadcn component; owner approves palette and shell wireframes

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- current screenshots of the legacy app (for what NOT to repeat)
- section A.6 and A.7 of this book

5. ORDERED IMPLEMENTATION TASKS
1. Palette (starting proposal; adjust by measurement and record final values): canvas soft grey-lilac, white surfaces; primary 'Indi Violet' near #5B4DFF with hover, soft and ink variants; vibrant semantic set: success mint-green, warning sunny amber (dark text), danger coral, info sky. Define everything as OKLCH CSS variables with light theme complete and dark theme token-ready but OFF until every screenshot gate passes.
2. Board colours: ten vibrant group colours used to colour-code table groups, status pills and chart series (Monday-style, original palette). Account-nature mapping: Assets sky, Liabilities orange, Income mint, Expenses coral, Equity violet. Module accent colours for the sidebar icon chips: Sales mint, Purchases orange, Banking sky, Inventory amber, Accounting violet, Taxes pink, Reports teal, Automation lime.
3. Typography: a friendly geometric sans (default Figtree via next/font) for UI; verify tabular numerals; if absent use a tabular-numeral companion for numeric cells. Define a type scale, a spacing scale, radius (10-12 px for surfaces, pills for status), elevation, motion durations (150-200 ms) and reduced-motion behaviour.
4. Density modes as a global setting: comfortable (40 px rows), compact (32 px), spreadsheet (28 px).
5. Information architecture: sidebar groups Home, Sales, Purchases, Banking, Inventory, Accounting, Taxes and compliance, Reports, Automation, Import, Settings, with children, pinned favourites and recent items. Tabs only inside a page to switch views of the same object, never as primary navigation. Full route map under /{companySlug}/.
6. Page archetypes: List (DataTable), Tree report (DataGrid), Detail (summary header plus timeline), Form page (sticky action bar, sections, side summary), Entry page (line grid plus totals), Dashboard (widget grid), Wizard (accounts app). Specify responsive behaviour at 1440, 768 and 390 px for each.
7. Optimistic UX rules: friendly teaching empty states, progress and completion moments (for example first invoice posted, books balanced) that are subtle, optional and respect reduced motion; no decorative animation on financial figures.
8. Accounts-app visual identity: same tokens, different layout language (focused, illustrated, centred); no shared layout components with the product shell.
9. Component catalogue mapping every pattern to a shadcn component or a named custom component (DataTable, DataGrid, EntityCombobox, StatCard, ChartCard, WidgetFrame, PageHeader, SaveBar, IndiDock).
10. Write the keyboard-shortcut map (command palette, new, save, search, assistant) and the accessibility rules (focus rings, never colour alone, tables reachable by keyboard).
11. Run a contrast script over the token file and commit its output as evidence; record the final palette next to the proposals.
12. Define chart style rules: series order, gridlines, number formats, tooltip anatomy, empty and partial-data states, and how colour-blind-safe pairs are guaranteed (shape, pattern or label in addition to colour).

6. DO NOT CHANGE IN THIS SESSION
- Application code other than the specimen page.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- Monday.com, Notion and Frappe are pattern references only; copy no asset, name, illustration or exact colour.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Script that computes contrast ratios from the token file and fails below AA for text pairs and 3:1 for UI boundaries.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- Spec reviewed against legacy screenshots with a list of retired patterns.
- Owner approval recorded.
- A list of legacy patterns explicitly retired (tab navigation, card soup dashboard, raw tables) is in the spec.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run lint:tokens
- npm run build
- npm run test:e2e   (LOCAL_DOCKER, includes axe)
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- UI BLOCK: inspect the named screens in a real browser (Playwright) at 1440, 768 and 390 px and attach screenshot paths (store under test-results or docs/v9/evidence only if small; no binaries committed without owner approval). Gates: hierarchy per docs/design-system.md; shadcn components and tokens only; real data wiring; keyboard-only operability; accessible names, focus and validation (never colour alone); zero serious or critical axe findings on audited routes; loading, teaching-empty, error with retry and reference id, forbidden and success states; zero console and hydration errors; en/hi keys; npm run lint:tokens zero in touched files; measured latency where performance is a deliverable. 'Components installed' or 'looks better' is never completion.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

### V9-4B - packages/ui: tokens and shadcn foundation

Run # 15 · branch `v9-4b-ui-foundation` · complexity L · use your strongest model for this session

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-4B - packages/ui: tokens and shadcn foundation
   BRANCH: v9-4b-ui-foundation   |   Phase group: G4   |   Complexity: L   |   Use your strongest model for this session.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-4A. Owner-only follow-up (not a blocker to safe engineering progress): none
- V9-4A merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Create the shared UI package: token layer, a complete verified shadcn/ui base and the lint rules that make the design rules enforceable.
Expected result (deliverables): packages/ui (tokens, globals, components), components.json, theme and density providers, font setup in both apps, ESLint rules, lint:tokens report
Gate summary: both apps render a themed page from packages/ui; lint:tokens is zero in touched files; no new raw HTML control or hex colour is possible without a lint error

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- V9-4A spec and tokens
- shadcn CLI documentation for monorepos and Tailwind v4 (verify the current CLI behaviour)

5. ORDERED IMPLEMENTATION TASKS
1. Initialise shadcn for the monorepo and add the base set: button, input, textarea, select, checkbox, radio-group, switch, toggle-group, label, field/form, badge, avatar, card, separator, skeleton, spinner, kbd, tabs (in-page only), accordion, collapsible, dialog, alert-dialog, sheet, drawer, popover, hover-card, tooltip, dropdown-menu, context-menu, command, calendar and date picker, breadcrumb, pagination, progress, scroll-area, resizable, sidebar, table, chart, sonner, empty.
2. Tokens as Tailwind v4 theme variables in packages/ui; semantic names only (background, surface, primary, status-*, board-*, module-*). Light theme complete; dark defined but gated.
3. One icon library (lucide-react, per ADR-006) and one animation approach; retire phosphor-icons and unused animation code in the new packages.
4. Lint: restricted raw elements (button, input, select, textarea, table) in apps and packages other than packages/ui; no hex or rgb literals; no arbitrary colour classes. Errors from day one for all new code; legacy excluded.
5. Every shadcn component is wrapped only when a project need exists; record each deviation from stock shadcn with a reason.
6. i18n: verify what is installed; if there is no solution, write an ADR choosing a Next.js 16-compatible i18n library (next-intl is the usual candidate; verify compatibility) and set up en and hi message catalogues shared through packages/ui and per-app namespaces.
7. Form and table text, dates and numbers all go through the shared formatters from V9-2B; add a lint rule against hard-coded user-facing strings in new packages.

6. DO NOT CHANGE IN THIS SESSION
- Legacy app styles.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- No second component or chart or icon library.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Component render smoke tests; axe on the specimen page; lint rule fixtures.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- Specimen page matches the spec at 1440 and 390 px.
- Bundle size of the base reported per app.
- Switching to hi changes labels and numerals formatting on the specimen page.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run lint:tokens
- npm run build
- npm run test:e2e   (LOCAL_DOCKER, includes axe)
- npm run lint:boundaries
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- TWO-SURFACE BLOCK: run npm run lint:boundaries and attach the result; for any change touching apps/accounts attach build-output proof that no kernel, document, report or product-shell code is bundled; confirm no token or secret appears in any URL or redirect; confirm cookies are the only shared credential.
- UI BLOCK: inspect the named screens in a real browser (Playwright) at 1440, 768 and 390 px and attach screenshot paths (store under test-results or docs/v9/evidence only if small; no binaries committed without owner approval). Gates: hierarchy per docs/design-system.md; shadcn components and tokens only; real data wiring; keyboard-only operability; accessible names, focus and validation (never colour alone); zero serious or critical axe findings on audited routes; loading, teaching-empty, error with retry and reference id, forbidden and success states; zero console and hydration errors; en/hi keys; npm run lint:tokens zero in touched files; measured latency where performance is a deliverable. 'Components installed' or 'looks better' is never completion.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

### V9-4C - Application shell for the product app

Run # 16 · branch `v9-4c-app-shell` · complexity XL · use your strongest model for this session

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-4C - Application shell for the product app
   BRANCH: v9-4c-app-shell   |   Phase group: G4   |   Complexity: XL   |   Use your strongest model for this session.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-4B, V9-1B. Owner-only follow-up (not a blocker to safe engineering progress): none
- V9-4B merged or on the same branch lineage; verify its key deliverable exists with a command.
- V9-1B merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Build the vibrant, responsive shell of apps/app: grouped collapsible sidebar, top bar, company switcher, page archetype components and the empty slots for the command palette and the Indi assistant.
Expected result (deliverables): apps/app/[company] layout, Sidebar, TopBar, CompanySwitcher, FY selector, nav registry, breadcrumbs, PageHeader, PageToolbar, Section, SaveBar, mobile navigation
Gate summary: shell passes axe and keyboard checks at 1440, 768 and 390 px; navigation items are permission-aware; no horizontal scroll at 390 px

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- V9-4A route map and wireframes
- V9-1B company context

5. ORDERED IMPLEMENTATION TASKS
1. Sidebar on the shadcn Sidebar: module groups with accent icon chips, collapse to icons, pinned favourites, recents, active-item pill, tooltips when collapsed, persisted state per user; header holds the company switcher (search, recent, 'Add company' linking to the accounts app); footer holds the user menu.
2. Top bar: breadcrumbs, global search and command palette trigger, FY selector (stored per user per company and reflected as ?fy= on reports), '+ New' quick-create menu, notifications bell (empty state), assistant toggle slot, DEV or LOCAL badge on non-production.
3. Navigation is a typed registry (label key, route, icon, module colour, required permission, required entitlement, feature flag); the sidebar renders from it and hides what the user cannot access.
4. Mobile: drawer navigation plus a bottom action bar for the four most used destinations; page content stacks; no horizontal page scroll.
5. Page archetype components with slots; SaveBar for forms (dirty state, discard, save); breadcrumbs from route metadata.
6. Every page route ships a loading.tsx skeleton and an error boundary that shows a reference id.
7. Performance budgets: record LCP, INP and CLS for Home and a list page on a throttled mid-range mobile profile in the production build; proposed targets are the published 'good' thresholds (LCP 2.5 s, INP 200 ms, CLS 0.1) until the owner revises them.
8. Streaming: shell renders immediately with Suspense boundaries per widget; navigation between modules does not reload the shell.

6. DO NOT CHANGE IN THIS SESSION
- Page bodies other than placeholders.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- Shell reads company and FY only from the authorized server context.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Playwright keyboard-only run of sidebar, top bar, company switch and FY switch; permission-hiding test; axe on shell routes.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- Screenshots at 1440, 768 and 390 px attached.
- Collapse state persists.
- Measured web vitals are in the report with the exact command and environment.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run lint:tokens
- npm run build
- npm run test:e2e   (LOCAL_DOCKER, includes axe)
- npm run lint:boundaries
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- SECURITY BLOCK: authorization comes from the database (membership, isActive, company active, role), never from client-supplied ids or UI state; foreign and unknown company slugs behave identically; secrets only by env NAME; logs and reports contain no secrets or personal data; webhooks and workers verify signatures before parsing; no outbound HTTP to user-supplied hosts; third-party live credentials are never used by agents (sandbox or test only).
- TWO-SURFACE BLOCK: run npm run lint:boundaries and attach the result; for any change touching apps/accounts attach build-output proof that no kernel, document, report or product-shell code is bundled; confirm no token or secret appears in any URL or redirect; confirm cookies are the only shared credential.
- UI BLOCK: inspect the named screens in a real browser (Playwright) at 1440, 768 and 390 px and attach screenshot paths (store under test-results or docs/v9/evidence only if small; no binaries committed without owner approval). Gates: hierarchy per docs/design-system.md; shadcn components and tokens only; real data wiring; keyboard-only operability; accessible names, focus and validation (never colour alone); zero serious or critical axe findings on audited routes; loading, teaching-empty, error with retry and reference id, forbidden and success states; zero console and hydration errors; en/hi keys; npm run lint:tokens zero in touched files; measured latency where performance is a deliverable. 'Components installed' or 'looks better' is never completion.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

### V9-4D - States, feedback components and component gallery (MILESTONE)

Run # 17 · branch `v9-4d-states` · complexity M · standard model is sufficient

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-4D - States, feedback components and component gallery ★
   BRANCH: v9-4d-states   |   Phase group: G4   |   Complexity: M   |   Standard model is sufficient.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-4C. Owner-only follow-up (not a blocker to safe engineering progress): none
- V9-4C merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Finish the shared state and feedback components and a development-only gallery that proves each state.
Expected result (deliverables): Banner, EmptyState (teaching), ErrorState (retry plus reference id), ForbiddenState, PageSkeleton, toast helpers, command palette base, keyboard shortcut system, /dev/ui gallery excluded from production builds
Gate summary: the gallery shows every component in every state; the production build contains no gallery route

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- V9-4C shell
- V9-4A empty-state copy rules

5. ORDERED IMPLEMENTATION TASKS
1. Implement the components and the shortcut registry (for example G then H for home, N for new, / for search); command palette lists navigation and recent records; gallery routes under /dev behind a build-time flag.
2. Build: Banner (info, success, warning, danger, dismissible), EmptyState (illustration slot, headline, why, primary and secondary action), ErrorState (retry, reference id, copy details), ForbiddenState (what you can do), PageSkeleton variants (list, detail, dashboard, form), toast helpers (undo support), ConfirmDialog, InlineStatus, ProgressSteps.
3. Command palette base: navigation items from the nav registry filtered by permission, recent pages, and slots for record search (V9-5B) and Indi (V9-13B).
4. Keyboard shortcut registry with a visible cheat-sheet dialog (press ? to open) and conflict detection; shortcuts never fire inside inputs unless declared.

6. DO NOT CHANGE IN THIS SESSION
- Business screens.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- Teaching empty states always offer the next action.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Gallery render and axe tests; production build route check.
- Shortcut conflict test; command palette keyboard test.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- Milestone full gates pass.
- Cheat-sheet lists every registered shortcut automatically.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run lint:tokens
- npm run build
- npm run test:e2e   (LOCAL_DOCKER, includes axe)
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- UI BLOCK: inspect the named screens in a real browser (Playwright) at 1440, 768 and 390 px and attach screenshot paths (store under test-results or docs/v9/evidence only if small; no binaries committed without owner approval). Gates: hierarchy per docs/design-system.md; shadcn components and tokens only; real data wiring; keyboard-only operability; accessible names, focus and validation (never colour alone); zero serious or critical axe findings on audited routes; loading, teaching-empty, error with retry and reference id, forbidden and success states; zero console and hydration errors; en/hi keys; npm run lint:tokens zero in touched files; measured latency where performance is a deliverable. 'Components installed' or 'looks better' is never completion.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

## Phase group 5 - Forms, comboboxes, autofill, master pages, accounts surface, settings

### V9-5A - Form system and input primitives

Run # 18 · branch `v9-5a-formkit` · complexity L · use your strongest model for this session

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-5A - Form system and input primitives
   BRANCH: v9-5a-formkit   |   Phase group: G5   |   Complexity: L   |   Use your strongest model for this session.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-4D, V9-2B. Owner-only follow-up (not a blocker to safe engineering progress): none
- V9-4D merged or on the same branch lineage; verify its key deliverable exists with a command.
- V9-2B merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Build the schema-driven form system and the Indian-accounting input primitives that all full-page forms use.
Expected result (deliverables): FormKit on shadcn Form + react-hook-form + zod, MoneyInput, QuantityInput (unit-aware), PercentInput, RateInput, DateField, GstinInput, PanInput, IfscInput, PincodeInput, PhoneInput, unsaved-changes guard, server-error mapper, draft autosave, return-state stack
Gate summary: money and quantity parsing never uses Number (property tests); GSTIN checksum vectors pass; a demo form is completable by keyboard only

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- formatters and parsers from V9-2B
- existing form components in legacy (what to avoid)

5. ORDERED IMPLEMENTATION TASKS
1. Inputs display formatted (Indian grouping, unit decimals) and hold decimal strings; parse paste in either grouping; arrow-key and Tab behaviour defined; Enter submits only from the last field.
2. FormKit: section layout, field-level and form-level errors from Zod and from server action results, contextual SaveBar integration, idempotent submit (client request id), unsaved-changes guard on route change and tab close.
3. Draft autosave per form (local, per user, per company, versioned) with a 'Draft restored' notice.
4. Return-state stack: a form can open another full page (for example 'More details' on a new party), keep its own state, and on completion return and receive the created record id.
5. GSTIN: format and checksum validation, state code derivation, PAN extraction; IFSC and pincode shape validation. Statutory formats are cited in code comments.
6. Optimistic concurrency: forms carry a row version; a stale save returns a typed conflict that the form shows as 'changed by someone else' with a compare-and-reapply choice.
7. Number-to-words preview field helper and a Dr/Cr toggle input for ledger amounts.

6. DO NOT CHANGE IN THIS SESSION
- Business forms.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- No Number or parseFloat in money paths.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Property tests, GSTIN/PAN/IFSC vectors, keyboard-only demo in Playwright, server-error mapping test.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- Axe clean demo route.
- Return-state stack restores form state exactly.
- A stale-save conflict is shown and recoverable in the demo form.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run test:db   (LOCAL_DOCKER)
- npm run lint:tokens
- npm run build
- npm run test:e2e   (LOCAL_DOCKER, includes axe)
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- KERNEL BLOCK: only packages/core kernel writes vouchers and lines; run property tests (fast-check) for balance, immutability, reversal and conversion; run concurrency tests on LOCAL_DOCKER; numbering is gap-free per series; projections are rebuildable with drift tests; tests run under TZ=Asia/Kolkata and UTC; performance numbers are measured, never asserted.
- UI BLOCK: inspect the named screens in a real browser (Playwright) at 1440, 768 and 390 px and attach screenshot paths (store under test-results or docs/v9/evidence only if small; no binaries committed without owner approval). Gates: hierarchy per docs/design-system.md; shadcn components and tokens only; real data wiring; keyboard-only operability; accessible names, focus and validation (never colour alone); zero serious or critical axe findings on audited routes; loading, teaching-empty, error with retry and reference id, forbidden and success states; zero console and hydration errors; en/hi keys; npm run lint:tokens zero in touched files; measured latency where performance is a deliverable. 'Components installed' or 'looks better' is never completion.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

### V9-5B - EntityCombobox with interactive add-new

Run # 19 · branch `v9-5b-combobox` · complexity L · use your strongest model for this session

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-5B - EntityCombobox with interactive add-new
   BRANCH: v9-5b-combobox   |   Phase group: G5   |   Complexity: L   |   Use your strongest model for this session.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-5A, V9-1B. Owner-only follow-up (not a blocker to safe engineering progress): none
- V9-5A merged or on the same branch lineage; verify its key deliverable exists with a command.
- V9-1B merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Build the reusable searchable combobox for growing masters (parties, items, accounts, units, banks, godowns) with an add-new row that works in context.
Expected result (deliverables): EntityCombobox, search API contract, recent and frequent suggestions, duplicate detection, quick-add panel host, 'more details' hand-off, ADR on search contract
Gate summary: from inside an invoice line a new item is created without leaving the page and is selected automatically; abortable search proven; ARIA combobox semantics pass

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- shadcn command/popover
- V9-5A return-state stack
- server search conventions

5. ORDERED IMPLEMENTATION TASKS
1. Authorized, company-scoped, server-side search with debounce, abort of stale requests, keyboard navigation, highlighted matches, secondary text (GSTIN, city, stock, rate) and entity badges.
2. Typing a non-matching term shows a pinned row: Add 'term'. Selecting it opens a quick-add panel (a small side sheet limited to the minimum fields, prefilled with the typed text, with autofill from V9-5C). Saving selects the new record in the original field. 'More details' opens the full page through the return-state stack and returns to the field with the record selected.
3. Recent and frequent suggestions per user; duplicate warning (same GSTIN, same normalized name) with an 'Open existing' choice instead of creating.
4. Cell mode for DataGrid: the same component renders inside grid cells with identical behaviour.
5. Plain Select remains for small fixed lists.
6. Global record search endpoint shared with the command palette (parties, items, vouchers by number, accounts), ranked, authorized and company-scoped, abortable.
7. Cell-mode contract documented so DataGrid and LineEntryGrid reuse it without a fork.

6. DO NOT CHANGE IN THIS SESSION
- Business forms beyond a demo.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- Never call the combobox with a client-supplied company id.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Playwright create-in-context flows for party and item; abort and race tests; ARIA tests; duplicate detection tests.
- Search authorization test: results never include another company's records.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- Keyboard-only create and select.
- Quick-add never exceeds the field budget in the spec.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run lint:tokens
- npm run build
- npm run test:e2e   (LOCAL_DOCKER, includes axe)
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- SECURITY BLOCK: authorization comes from the database (membership, isActive, company active, role), never from client-supplied ids or UI state; foreign and unknown company slugs behave identically; secrets only by env NAME; logs and reports contain no secrets or personal data; webhooks and workers verify signatures before parsing; no outbound HTTP to user-supplied hosts; third-party live credentials are never used by agents (sandbox or test only).
- UI BLOCK: inspect the named screens in a real browser (Playwright) at 1440, 768 and 390 px and attach screenshot paths (store under test-results or docs/v9/evidence only if small; no binaries committed without owner approval). Gates: hierarchy per docs/design-system.md; shadcn components and tokens only; real data wiring; keyboard-only operability; accessible names, focus and validation (never colour alone); zero serious or critical axe findings on audited routes; loading, teaching-empty, error with retry and reference id, forbidden and success states; zero console and hydration errors; en/hi keys; npm run lint:tokens zero in touched files; measured latency where performance is a deliverable. 'Components installed' or 'looks better' is never completion.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

### V9-5C - Deterministic autofill engine

Run # 20 · branch `v9-5c-autofill` · complexity L · use your strongest model for this session

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-5C - Deterministic autofill engine
   BRANCH: v9-5c-autofill   |   Phase group: G5   |   Complexity: L   |   Use your strongest model for this session.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-5B, V9-2B. Owner-only follow-up (not a blocker to safe engineering progress): Verify and record licence terms before bundling data. If licensing is uncertain, provide pluggable providers and synthetic fixtures; queue owner/legal confirmation and continue.
- V9-5B merged or on the same branch lineage; verify its key deliverable exists with a command.
- V9-2B merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Fill field values automatically from trustworthy rules before any AI is involved, with visible provenance and one-click undo.
Expected result (deliverables): autofill rule registry, provenance chips, per-field undo, last-used memory, reference-data lookups, tests
Gate summary: each rule has a source and a test; every autofilled value shows where it came from and can be reverted

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- tax data (placeholder until V9-8A)
- V9-5A inputs
- party and item schemas

5. ORDERED IMPLEMENTATION TASKS
1. Rules: GSTIN to state, PAN and registration type; pincode to city and state (cited public dataset); IFSC to bank and branch (cited open dataset); party defaults (credit days, price list, place of supply, ledger); item defaults (unit, HSN/SAC, tax rate from cited tax data, sales and purchase ledger); last rate per party and item; due date from terms; next document number; currency and decimals from company settings.
2. Optional GSTIN lookup (legal name, address, status) through the GSP adapter in V9-9B; until then rule is absent, not faked.
3. Provenance chip: 'Autofilled from GSTIN, undo'. A user edit always wins and is never overwritten by a later rule.
4. Rule registry is typed and ordered; rules are pure functions over authorized data; no AI in this phase.
5. Autofill must be explainable: each rule declares inputs, output, source and confidence class (exact, derived, remembered); the UI shows these on hover of the provenance chip.
6. Rate memory: last, lowest and average rate per party and item, shown as a hint under the rate field, never silently applied unless the setting 'auto-apply last rate' is on.

6. DO NOT CHANGE IN THIS SESSION
- AI code.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- Reference datasets carry source and date; absent data returns no value, never a guess.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Table-driven rule tests, overwrite-protection tests, undo tests, Playwright autofill flow on party and item forms.
- Rule tests include absent-data cases returning no value.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- No autofill without provenance.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run lint:tokens
- npm run build
- npm run test:e2e   (LOCAL_DOCKER, includes axe)
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- PROFESSIONAL-REVIEW BLOCK: statutory rules (rates, sections, thresholds, schema versions, e-invoice and e-way applicability, invoice-number rules, report layouts) are cited, effective-dated data rows, production-disabled until CA/CMA review; ambiguous cases return UNRESOLVED; record each item in docs/ca-signoff.md as PENDING; never write 'CA-approved'.
- UI BLOCK: inspect the named screens in a real browser (Playwright) at 1440, 768 and 390 px and attach screenshot paths (store under test-results or docs/v9/evidence only if small; no binaries committed without owner approval). Gates: hierarchy per docs/design-system.md; shadcn components and tokens only; real data wiring; keyboard-only operability; accessible names, focus and validation (never colour alone); zero serious or critical axe findings on audited routes; loading, teaching-empty, error with retry and reference id, forbidden and success states; zero console and hydration errors; en/hi keys; npm run lint:tokens zero in touched files; measured latency where performance is a deliverable. 'Components installed' or 'looks better' is never completion.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

### V9-5D - Master forms as full pages

Run # 21 · branch `v9-5d-master-forms` · complexity XL · use your strongest model for this session

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-5D - Master forms as full pages
   BRANCH: v9-5d-master-forms   |   Phase group: G5   |   Complexity: XL   |   Use your strongest model for this session.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-5C. Owner-only follow-up (not a blocker to safe engineering progress): none
- V9-5C merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Rebuild create, edit and detail flows for the core masters as full pages on the form system.
Expected result (deliverables): routes new, [id], [id]/edit for Parties (customer and supplier roles in one master), Items and services (units and conversions), Accounts and groups (tree-aware), Bank accounts, Units; audit assertions
Gate summary: each master can be created, edited, deactivated and audited through the new pages; keyboard-only completion

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- V9-5A/5B/5C components
- existing master schemas and actions
- V9-2B units

5. ORDERED IMPLEMENTATION TASKS
1. Party: roles (customer, supplier, both), GSTIN with autofill, billing and shipping addresses (multiple), credit terms, opening balance as PENDING per migration policy, tags. Item: goods or service, HSN/SAC, tax, base and alternate units with conversion table editor, price lists, reorder level. Account: group tree picker, nature derived, opening balance policy. Bank account: IFSC autofill, statement format.
2. Every page is a route with SaveBar, section navigation (anchored sections, not tabs), side summary and activity log.
3. Duplicate detection, soft delete with dependency checks, audit entries through the existing audit mechanism.
4. List pages arrive in V9-6B; this phase links to them through the nav registry.
5. Opening balances appear on party and account forms as a read-only PENDING block until the policy is confirmed, with an explanation and an owner/admin action to enter them through the kernel path.
6. Detail pages: summary header (balance, aging, last transaction), timeline of linked documents, attachments placeholder, 'Ask Indi about this' slot.

6. DO NOT CHANGE IN THIS SESSION
- Kernel.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- Server actions through defineAction with permission checks.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Playwright per master; audit assertions; dependency-check tests.
- Soft-delete is blocked with a readable reason when postings exist.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- No dialogs for create or edit flows (only combobox quick-add).
- Each master has a detail page with a real summary from read models, not mock data.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run test:db   (LOCAL_DOCKER)
- npm run lint:tokens
- npm run build
- npm run test:e2e   (LOCAL_DOCKER, includes axe)
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- DB BLOCK: tenant tables have company_id NOT NULL, RLS enabled and FORCED, composite FKs and policies with cross-tenant tests; SQL migration replayable from empty on LOCAL_DOCKER; Drizzle schema matches the SQL (drift check); non-ORM objects listed in docs/raw-sql-objects.md; runtime role app_runtime is NOBYPASSRLS; migrate SUPABASE_DEV only via db:migrate:dev after Docker is green; never production.
- SECURITY BLOCK: authorization comes from the database (membership, isActive, company active, role), never from client-supplied ids or UI state; foreign and unknown company slugs behave identically; secrets only by env NAME; logs and reports contain no secrets or personal data; webhooks and workers verify signatures before parsing; no outbound HTTP to user-supplied hosts; third-party live credentials are never used by agents (sandbox or test only).
- UI BLOCK: inspect the named screens in a real browser (Playwright) at 1440, 768 and 390 px and attach screenshot paths (store under test-results or docs/v9/evidence only if small; no binaries committed without owner approval). Gates: hierarchy per docs/design-system.md; shadcn components and tokens only; real data wiring; keyboard-only operability; accessible names, focus and validation (never colour alone); zero serious or critical axe findings on audited routes; loading, teaching-empty, error with retry and reference id, forbidden and success states; zero console and hydration errors; en/hi keys; npm run lint:tokens zero in touched files; measured latency where performance is a deliverable. 'Components installed' or 'looks better' is never completion.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

### V9-5E - Accounts app: sign-in and onboarding wizard

Run # 22 · branch `v9-5e-accounts-ui` · complexity L · use your strongest model for this session

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-5E - Accounts app: sign-in and onboarding wizard
   BRANCH: v9-5e-accounts-ui   |   Phase group: G5   |   Complexity: L   |   Use your strongest model for this session.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-5C, V9-1B, V9-4D. Owner-only follow-up (not a blocker to safe engineering progress): none
- V9-5C merged or on the same branch lineage; verify its key deliverable exists with a command.
- V9-1B merged or on the same branch lineage; verify its key deliverable exists with a command.
- V9-4D merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Build the separate authentication and onboarding surface with its own UI that hands the user off into app.indisoftpro.com/{companySlug}.
Expected result (deliverables): apps/accounts pages: sign-in with Google, start choice, onboarding wizard, create company, invite team, import choice, handoff; error pages
Gate summary: a new user goes from Google sign-in to a populated Home in the product in one flow; the accounts bundle shares no layout or shell code with the product

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- V9-1A/1B
- V9-4A accounts identity
- provisioning module

5. ORDERED IMPLEMENTATION TASKS
1. Sign-in page: one primary Google button, benefits panel, legal links, clear error states for denied consent and unverified email.
2. Wizard (save-and-resume): business profile, GSTIN with autofill, business type and features, FY and books-start date, team invites by Google email, how to start: fresh, import from Tally Prime, Busy, Vyapar or Excel (import choice stores intent and lands in the Import area of the product), plan or trial.
3. Add-company mode for signed-in users (reached from the product's company switcher).
4. Provision through the core provisioning module; then redirect to the product; returning users with companies skip the wizard.
5. Accounts app polish: language switch (en and hi), illustrated empty states, a signed-in 'choose your company' screen for users with several companies, friendly handling of denied Google consent and of an invitation opened by the wrong Google account.
6. Telemetry limited to funnel steps without personal data.

6. DO NOT CHANGE IN THIS SESSION
- Product shell components.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- Boundary: accounts imports no product components (lint and build proof).
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Playwright full signup against the Google mock; axe on every step; resume test; boundary proof.
- Invitation accepted with a mismatching Google identity is refused with an actionable message.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- Screenshots at 390 and 1440 px.
- Onboarding idempotent on retry.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run lint:tokens
- npm run build
- npm run test:e2e   (LOCAL_DOCKER, includes axe)
- npm run lint:boundaries
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- SECURITY BLOCK: authorization comes from the database (membership, isActive, company active, role), never from client-supplied ids or UI state; foreign and unknown company slugs behave identically; secrets only by env NAME; logs and reports contain no secrets or personal data; webhooks and workers verify signatures before parsing; no outbound HTTP to user-supplied hosts; third-party live credentials are never used by agents (sandbox or test only).
- TWO-SURFACE BLOCK: run npm run lint:boundaries and attach the result; for any change touching apps/accounts attach build-output proof that no kernel, document, report or product-shell code is bundled; confirm no token or secret appears in any URL or redirect; confirm cookies are the only shared credential.
- UI BLOCK: inspect the named screens in a real browser (Playwright) at 1440, 768 and 390 px and attach screenshot paths (store under test-results or docs/v9/evidence only if small; no binaries committed without owner approval). Gates: hierarchy per docs/design-system.md; shadcn components and tokens only; real data wiring; keyboard-only operability; accessible names, focus and validation (never colour alone); zero serious or critical axe findings on audited routes; loading, teaching-empty, error with retry and reference id, forbidden and success states; zero console and hydration errors; en/hi keys; npm run lint:tokens zero in touched files; measured latency where performance is a deliverable. 'Components installed' or 'looks better' is never completion.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

### V9-5F - Settings pages: company, FY, numbering and formats, users and roles, audit log

Run # 23 · branch `v9-5f-settings` · complexity L · use your strongest model for this session

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-5F - Settings pages: company, FY, numbering and formats, users and roles, audit log
   BRANCH: v9-5f-settings   |   Phase group: G5   |   Complexity: L   |   Use your strongest model for this session.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-5D, V9-2B, V9-1B. Owner-only follow-up (not a blocker to safe engineering progress): none
- V9-5D merged or on the same branch lineage; verify its key deliverable exists with a command.
- V9-2B merged or on the same branch lineage; verify its key deliverable exists with a command.
- V9-1B merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Build the Settings area as full pages on the form system so configuration that the kernel, units, formatting and permissions already support becomes usable.
Expected result (deliverables): /{company}/settings pages: Company profile, Financial years and period locks, Numbering and formats, Users and roles (invitations), Audit log, Integrations placeholder (GSP, bank, email)
Gate summary: every setting round-trips through a defineAction with permission checks and audit entries; role changes take effect on the next request; audit log is read-only

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- V9-1B role matrix and invitation tables
- V9-2B format settings and numbering patterns
- existing audit tables

5. ORDERED IMPLEMENTATION TASKS
1. Company profile: legal and trade name, GSTIN list, PAN, addresses, logo (private storage), books-start date, AATO declaration (feeds e-invoice applicability later).
2. Financial years and period locks: create FY, lock and unlock periods with reason and audit entry; locked periods visibly block posting in the UI before the server rejects.
3. Numbering and formats: series per voucher type with a live preview of the next number and statutory-constraint warnings; quantity, rate and amount decimals, rounding, negative style and date style with a live specimen.
4. Users and roles: member DataTable, invite by Google email, change role, deactivate, External CA seat, last-active column; a permission matrix viewer (read-only, from the typed table).
5. Audit log: DataTable with filters by user, entity, action and date, diff view of before and after for a record, export; append-only and company-scoped.
6. Each page is a route with SaveBar; destructive actions use confirmations.

6. DO NOT CHANGE IN THIS SESSION
- Role matrix definition, kernel.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- Permissions enforced server-side; the UI only reflects capability flags.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Playwright per page, role-change effect test, period-lock UI test, audit append-only test, preview-equals-saved numbering test.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- Axe clean at 1440 and 390 px.
- Owner reviews the numbering preview against their real invoice numbering.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run test:db   (LOCAL_DOCKER)
- npm run lint:tokens
- npm run build
- npm run test:e2e   (LOCAL_DOCKER, includes axe)
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- DB BLOCK: tenant tables have company_id NOT NULL, RLS enabled and FORCED, composite FKs and policies with cross-tenant tests; SQL migration replayable from empty on LOCAL_DOCKER; Drizzle schema matches the SQL (drift check); non-ORM objects listed in docs/raw-sql-objects.md; runtime role app_runtime is NOBYPASSRLS; migrate SUPABASE_DEV only via db:migrate:dev after Docker is green; never production.
- SECURITY BLOCK: authorization comes from the database (membership, isActive, company active, role), never from client-supplied ids or UI state; foreign and unknown company slugs behave identically; secrets only by env NAME; logs and reports contain no secrets or personal data; webhooks and workers verify signatures before parsing; no outbound HTTP to user-supplied hosts; third-party live credentials are never used by agents (sandbox or test only).
- UI BLOCK: inspect the named screens in a real browser (Playwright) at 1440, 768 and 390 px and attach screenshot paths (store under test-results or docs/v9/evidence only if small; no binaries committed without owner approval). Gates: hierarchy per docs/design-system.md; shadcn components and tokens only; real data wiring; keyboard-only operability; accessible names, focus and validation (never colour alone); zero serious or critical axe findings on audited routes; loading, teaching-empty, error with retry and reference id, forbidden and success states; zero console and hydration errors; en/hi keys; npm run lint:tokens zero in touched files; measured latency where performance is a deliverable. 'Components installed' or 'looks better' is never completion.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

## Phase group 6 - Tables, grids, charts and cards

### V9-6A - Table engine decision and browser prototype

Run # 24 · branch `v9-6a-table-adr` · complexity L · use your strongest model for this session

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-6A - Table engine decision and browser prototype
   BRANCH: v9-6a-table-adr   |   Phase group: G6   |   Complexity: L   |   Use your strongest model for this session.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-4D. Owner-only follow-up (not a blocker to safe engineering progress): Use free candidates only unless the existing repository proves a valid licence; record the table-engine decision and queue owner review.
- V9-4D merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Decide the table engine from measured evidence: one engine that serves simple lists and spreadsheet-like, tree-able grids in the shadcn visual language.
Expected result (deliverables): docs/v9/adr/ADR-005-tables.md, prototype routes under /dev, docs/v9/diagnosis/table-bench.md
Gate summary: decision compares measured candidates on 100k rows in a real browser: TanStack Table + Virtual with a custom grid layer (hypothesis), a spreadsheet-style open-source grid, a canvas grid and AG Grid Community themed to shadcn

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- installed table libraries
- V9-4A table spec
- V9-2C datasets

5. ORDERED IMPLEMENTATION TASKS
1. Prototype the same scenarios in each candidate: 100k-row scroll, tree with 5 levels and expand all, grouping with aggregates, inline edit with keyboard navigation, 200-row paste, column pin/resize/reorder, accessibility, bundle cost, visual match to shadcn tokens.
2. Score against requirements: tree/hierarchy and grouping natively, spreadsheet keyboard model, licence (no paid tier required), styling by tokens, maintenance risk, accessibility.
3. Decision rule: one engine, two presets (DataTable simple, DataGrid advanced); never two implementations of one behaviour. Default if inconclusive: TanStack Table + Virtual core, our own cell layer.
4. Measure on a real browser (Playwright tracing): frame times during scroll and expand-all, memory after 100k rows, time to first paint of the grid, keyboard latency per key.
5. Write the decision matrix with weights agreed in advance, and record what would reverse the decision.

6. DO NOT CHANGE IN THIS SESSION
- Production routes.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- AG Grid Enterprise is not approved; Community features only if it wins.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Benchmarks reproducible; prototype routes excluded from production builds.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- Measured numbers in the ADR.
- The chosen engine passes the tree, grouping, inline-edit and paste scenarios, or the ADR lists the gap and the plan.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run lint:tokens
- npm run build
- npm run test:e2e   (LOCAL_DOCKER, includes axe)
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- UI BLOCK: inspect the named screens in a real browser (Playwright) at 1440, 768 and 390 px and attach screenshot paths (store under test-results or docs/v9/evidence only if small; no binaries committed without owner approval). Gates: hierarchy per docs/design-system.md; shadcn components and tokens only; real data wiring; keyboard-only operability; accessible names, focus and validation (never colour alone); zero serious or critical axe findings on audited routes; loading, teaching-empty, error with retry and reference id, forbidden and success states; zero console and hydration errors; en/hi keys; npm run lint:tokens zero in touched files; measured latency where performance is a deliverable. 'Components installed' or 'looks better' is never completion.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

### V9-6B - DataTable: the simple, interactive list component

Run # 25 · branch `v9-6b-datatable` · complexity XL · use your strongest model for this session

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-6B - DataTable: the simple, interactive list component
   BRANCH: v9-6b-datatable   |   Phase group: G6   |   Complexity: XL   |   Use your strongest model for this session.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-6A, V9-5D. Owner-only follow-up (not a blocker to safe engineering progress): none
- V9-6A merged or on the same branch lineage; verify its key deliverable exists with a command.
- V9-5D merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Build DataTable for business lists: shadcn-styled, server-driven, saved views, with optional features switched on by parameters.
Expected result (deliverables): DataTable, column DSL shared with DataGrid, filter builder, saved views (user_preference, RLS), CSV and Excel export action, column chooser, density, bulk actions, row actions; list pages for Parties, Items, Accounts, Banks, Units
Gate summary: saved views persist per user and are invisible to others; 100k-row measurements reported; keyboard and screen-reader operable

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- ADR-005
- V9-5D list routes
- filter and pagination conventions

5. ORDERED IMPLEMENTATION TASKS
1. Parameters switch features: selectable, sortable, filterable, paginated or infinite, expandable rows, grouped headers, sticky header and first column, footer totals, empty and error states; defaults are simple.
2. Server-side sorting, filtering and keyset pagination; URL-synced state; filter-condition builder with typed operators per column type (text, number, money, date, enum, entity).
3. Saved views per user per list (columns, order, filters, density) with a default view; shareable link to a view.
4. Status pills and entity chips use board and status tokens; quick filters as chips above the table; numeric columns right-aligned tabular.
5. Export honours current filters and columns and equals on-screen numbers.
6. Row virtualization for long pages, sticky totals footer, inline quick actions, empty states per filter state ('no results for these filters' versus 'nothing here yet').
7. Mobile card layout defined per list (which fields lead) in the spec and implemented through the column DSL, not per page.

6. DO NOT CHANGE IN THIS SESSION
- DataGrid features.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- Columns are declared with the shared column DSL so DataGrid can reuse them.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Component tests, Playwright saved-view persistence, 100k-row benchmark on LOCAL_DOCKER, export equality test.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- Responsive: at 390 px rows collapse to cards with the same actions.
- Lists for Parties, Items, Accounts, Banks and Units use only DataTable.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run test:db   (LOCAL_DOCKER)
- npm run lint:tokens
- npm run build
- npm run test:e2e   (LOCAL_DOCKER, includes axe)
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- DB BLOCK: tenant tables have company_id NOT NULL, RLS enabled and FORCED, composite FKs and policies with cross-tenant tests; SQL migration replayable from empty on LOCAL_DOCKER; Drizzle schema matches the SQL (drift check); non-ORM objects listed in docs/raw-sql-objects.md; runtime role app_runtime is NOBYPASSRLS; migrate SUPABASE_DEV only via db:migrate:dev after Docker is green; never production.
- UI BLOCK: inspect the named screens in a real browser (Playwright) at 1440, 768 and 390 px and attach screenshot paths (store under test-results or docs/v9/evidence only if small; no binaries committed without owner approval). Gates: hierarchy per docs/design-system.md; shadcn components and tokens only; real data wiring; keyboard-only operability; accessible names, focus and validation (never colour alone); zero serious or critical axe findings on audited routes; loading, teaching-empty, error with retry and reference id, forbidden and success states; zero console and hydration errors; en/hi keys; npm run lint:tokens zero in touched files; measured latency where performance is a deliverable. 'Components installed' or 'looks better' is never completion.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

### V9-6C - DataGrid: spreadsheet-like, tree-able, editable grid

Run # 26 · branch `v9-6c-datagrid` · complexity XL · use your strongest model for this session

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-6C - DataGrid: spreadsheet-like, tree-able, editable grid
   BRANCH: v9-6c-datagrid   |   Phase group: G6   |   Complexity: XL   |   Use your strongest model for this session.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-6A, V9-5B. Owner-only follow-up (not a blocker to safe engineering progress): none
- V9-6A merged or on the same branch lineage; verify its key deliverable exists with a command.
- V9-5B merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Build DataGrid for complex data: spreadsheet interaction, hierarchy and grouping, inline editing, and the line-entry preset for invoices, bills and journals.
Expected result (deliverables): DataGrid, tree and group row models with aggregates, cell types, selection model, clipboard, undo/redo, LineEntryGrid preset, demo route (dev only)
Gate summary: keyboard-only entry of 50 lines; Excel paste of 200 rows with per-row errors; undo and redo restore exact strings; a 5-level tree with 100k rows scrolls smoothly

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- ADR-005
- EntityCombobox cell mode
- V9-2B formatters

5. ORDERED IMPLEMENTATION TASKS
1. Interaction model: arrows, Tab, Enter, F2, Esc, Home/End, Ctrl+Arrow, Shift range select, Ctrl+C/V as TSV, Ctrl+D fill down, Ctrl+Z/Y undo/redo, insert and delete rows, row-number gutter, frozen header and first columns, column resize, reorder and pin.
2. Hierarchy: expandable tree (chart of accounts, trial balance, P&L, balance sheet, stock by godown and batch), indent by level, expand or collapse all, level shortcuts, group header rows coloured by board or account-nature tokens, subtotals and grand totals computed from supplied decimal strings by the same decimal library, never by float.
3. Cell types: text, number, money, quantity with unit, percent, date, select, EntityCombobox, checkbox, status pill, link, read-only computed; per-cell validation with inline error markers and a row-error summary.
4. LineEntryGrid preset: add row on Tab at last cell, line-level tax and discount columns, totals bar, validation model shared with the server preview.
5. Accessibility: grid roles, roving tabindex, announce selection and errors, visible focus; mobile renders an accessible stacked editor instead of a tiny grid.

6. DO NOT CHANGE IN THIS SESSION
- Document posting.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- Grid never computes accounting balances; it renders supplied values and recomputes only line arithmetic through the shared decimal helpers.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Playwright keyboard suite, paste suite, undo/redo exactness tests, decimal property tests, virtualization benchmark.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- Axe and keyboard checks on the demo route.
- Tree report preset renders a 100k-row dataset within the measured budget.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run test:db   (LOCAL_DOCKER)
- npm run lint:tokens
- npm run build
- npm run test:e2e   (LOCAL_DOCKER, includes axe)
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- KERNEL BLOCK: only packages/core kernel writes vouchers and lines; run property tests (fast-check) for balance, immutability, reversal and conversion; run concurrency tests on LOCAL_DOCKER; numbering is gap-free per series; projections are rebuildable with drift tests; tests run under TZ=Asia/Kolkata and UTC; performance numbers are measured, never asserted.
- UI BLOCK: inspect the named screens in a real browser (Playwright) at 1440, 768 and 390 px and attach screenshot paths (store under test-results or docs/v9/evidence only if small; no binaries committed without owner approval). Gates: hierarchy per docs/design-system.md; shadcn components and tokens only; real data wiring; keyboard-only operability; accessible names, focus and validation (never colour alone); zero serious or critical axe findings on audited routes; loading, teaching-empty, error with retry and reference id, forbidden and success states; zero console and hydration errors; en/hi keys; npm run lint:tokens zero in touched files; measured latency where performance is a deliverable. 'Components installed' or 'looks better' is never completion.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

### V9-6D - Charts and cards kit

Run # 27 · branch `v9-6d-charts-cards` · complexity L · use your strongest model for this session

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-6D - Charts and cards kit
   BRANCH: v9-6d-charts-cards   |   Phase group: G6   |   Complexity: L   |   Use your strongest model for this session.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-4D. Owner-only follow-up (not a blocker to safe engineering progress): none
- V9-4D merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Build the shared chart and card components on shadcn Chart (Recharts), highly interactive and visually consistent with tables and forms.
Expected result (deliverables): ChartCard frame, Line, Area, Bar, StackedBar, Donut, Waterfall and Sparkline wrappers, StatCard, TrendCard, ListCard (aging), InsightCard, ActionCard, WidgetFrame, INR compact formatter, period-compare helper
Gate summary: each chart has a keyboard-reachable data-table equivalent; formatter tests pass; reduced motion respected

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- V9-4A data-viz rules
- recharts and shadcn chart config
- V9-2B formatters

5. ORDERED IMPLEMENTATION TASKS
1. Interactions: hover tooltips with exact INR values, legend toggles, click-to-drill callbacks, brush or range selection, period compare (this vs previous period or year), cross-filter between widgets via a shared filter context, 'View as table', export PNG and CSV, 'Ask Indi about this' hook.
2. StatCard: value, delta with direction semantics (up is good for revenue, bad for expenses), sparkline, click target; skeleton and honest empty states ('not imported', 'no data for this period').
3. Series colours from board tokens in a fixed order; colour is never the only cue.
4. Charts render supplied series and never compute balances.
5. Dashboard widgets are defined declaratively (id, title, data loader key, default size, chart type, drill target) so the widget board and Indi can both enumerate them.
6. Add a Waterfall for cash flow and a Funnel-style bar for the order pipeline when those data sources exist.

6. DO NOT CHANGE IN THIS SESSION
- Dashboard pages.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- No second chart library.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Formatter tests, accessibility tests for data-table equivalents, interaction tests.
- Every chart exposes a data-table alternative and its totals equal the chart series.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- Visual regression screenshots stored per owner policy.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run lint:tokens
- npm run build
- npm run test:e2e   (LOCAL_DOCKER, includes axe)
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- UI BLOCK: inspect the named screens in a real browser (Playwright) at 1440, 768 and 390 px and attach screenshot paths (store under test-results or docs/v9/evidence only if small; no binaries committed without owner approval). Gates: hierarchy per docs/design-system.md; shadcn components and tokens only; real data wiring; keyboard-only operability; accessible names, focus and validation (never colour alone); zero serious or critical axe findings on audited routes; loading, teaching-empty, error with retry and reference id, forbidden and success states; zero console and hydration errors; en/hi keys; npm run lint:tokens zero in touched files; measured latency where performance is a deliverable. 'Components installed' or 'looks better' is never completion.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

## Phase group 7 - Pilot: Migration Center, dashboard, day book, journal (automated engineering gate; owner review deferred)

### V9-7A - Migration Center v1: Tally masters, progress, quarantine and lineage

Run # 28 · branch `v9-7a-migration-center-v1` · complexity L · use your strongest model for this session

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-7A - Migration Center v1: Tally masters, progress, quarantine and lineage
   BRANCH: v9-7a-migration-center-v1   |   Phase group: G7   |   Complexity: L   |   Use your strongest model for this session.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-3C, V9-6B, V9-5E. Owner-only follow-up (not a blocker to safe engineering progress): Use synthetic Tally fixtures and locally repeatable import tests; queue a real demo-company SUPABASE_DEV smoke test for the owner only if existing private data and credentials are needed.
- V9-3C merged or on the same branch lineage; verify its key deliverable exists with a command.
- V9-6B merged or on the same branch lineage; verify its key deliverable exists with a command.
- V9-5E merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Replace the legacy import screens with the Migration Center in the new product, so imported Tally masters are visible, honest and traceable. Legacy import is then no longer needed.
Expected result (deliverables): /{company}/import routes: source picker, upload or bridge connect, stage progress, mapping grid, quarantine DataTable with reason filter and Retry, run history, selected-company row-count dev panel, docs/v9/data-lineage.md
Gate summary: UI numbers equal database counts; kill-and-resume proven through the UI; two-company tests prove isolation and non-zero values

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- V9-3C migration APIs
- V9-6B DataTable
- legacy import screens (behaviour reference)

5. ORDERED IMPLEMENTATION TASKS
1. Source picker cards for Tally Prime (live now) and Busy, Vyapar, Excel/CSV (shown as coming, linked to their phases); guided steps per source with exact export instructions.
2. Run page: stage timeline with counts (staged, mapped, imported, quarantined), live progress, pause and resume, plain-language reasons from the catalogue with a suggested fix per reason.
3. Mapping grid (DataGrid): group-to-account-group, unit-to-UQC and ledger-type mappings editable with preview of effect; re-run applies only changes.
4. Quarantine DataTable: filter by reason, bulk retry, per-record detail with source payload (redacted view).
5. Lineage document covering every screen's data source; two-company read-model tests.
6. Selected-company row-count dev panel (dev flag only) shows entity counts, last run and quarantine totals so the owner can verify the earlier empty-screen defect is gone.
7. Empty states for each downstream screen say 'not imported' with a link to the Migration Center, never a zero.

6. DO NOT CHANGE IN THIS SESSION
- Import engine semantics.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- Opening balances shown as pending, never imported by default.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Playwright import of the synthetic fixture on LOCAL_DOCKER including kill-and-resume; count-equality tests; isolation tests.
- Count-equality test between the UI numbers and database counts after each stage.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- Run synthetic demo-company fixtures and reconciliation locally; queue any real demo-company SUPABASE_DEV import for the owner after the software run.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run test:db   (LOCAL_DOCKER)
- npm run lint:tokens
- npm run build
- npm run test:e2e   (LOCAL_DOCKER, includes axe)
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- DB BLOCK: tenant tables have company_id NOT NULL, RLS enabled and FORCED, composite FKs and policies with cross-tenant tests; SQL migration replayable from empty on LOCAL_DOCKER; Drizzle schema matches the SQL (drift check); non-ORM objects listed in docs/raw-sql-objects.md; runtime role app_runtime is NOBYPASSRLS; migrate SUPABASE_DEV only via db:migrate:dev after Docker is green; never production.
- MIGRATION BLOCK: imports are staged, idempotent on (company_id, source_system, source_key), resumable and never drop records silently: every rejected record has a reason code visible in the quarantine list. Vouchers enter only through the kernel import entry point. Use synthetic or anonymised fixtures; real customer data never enters the repo, logs or reports. Undocumented opening-balance policy: show 'pending', do not import. Supported source versions are exactly those with fixtures. Uploaded files live in private storage with signed URLs and a retention rule.
- UI BLOCK: inspect the named screens in a real browser (Playwright) at 1440, 768 and 390 px and attach screenshot paths (store under test-results or docs/v9/evidence only if small; no binaries committed without owner approval). Gates: hierarchy per docs/design-system.md; shadcn components and tokens only; real data wiring; keyboard-only operability; accessible names, focus and validation (never colour alone); zero serious or critical axe findings on audited routes; loading, teaching-empty, error with retry and reference id, forbidden and success states; zero console and hydration errors; en/hi keys; npm run lint:tokens zero in touched files; measured latency where performance is a deliverable. 'Components installed' or 'looks better' is never completion.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

### V9-7B - Home dashboard pilot on real read models

Run # 29 · branch `v9-7b-dashboard-pilot` · complexity XL · use your strongest model for this session

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-7B - Home dashboard pilot on real read models
   BRANCH: v9-7b-dashboard-pilot   |   Phase group: G7   |   Complexity: XL   |   Use your strongest model for this session.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-6D, V9-4C, V9-7A. Owner-only follow-up (not a blocker to safe engineering progress): Browser-test and capture the desktop/mobile dashboard evidence; queue visual review for the final owner handoff.
- V9-6D merged or on the same branch lineage; verify its key deliverable exists with a command.
- V9-4C merged or on the same branch lineage; verify its key deliverable exists with a command.
- V9-7A merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Build the Home dashboard as a Monday-style widget board on authorized company-scoped read models and review it with the owner at desktop and mobile sizes.
Expected result (deliverables): Home dashboard (KPI cards, cash and receivables/payables charts, attention list, recent transactions, quick actions), widget grid with drag, resize and per-user layout, read-model functions with use cache tags, drill-down links, docs/v9/pilot-review.md
Gate summary: every number equals the authoritative report function for the same filters; no fabricated values; honest empty and not-imported states; widget layout persists per user

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- V9-6D components
- read-model conventions (use cache only in read-models with c:{companyId}: tags)
- kernel report functions

5. ORDERED IMPLEMENTATION TASKS
1. Widget board: grid of WidgetFrames, drag and resize with dnd-kit (keyboard-operable alternative to dragging), add-widget catalogue, reset to default, per-user layout stored in user_preference, company default layout by Admin.
2. Widgets: revenue and expense trend, cash and bank position, receivables and payables aging summary, top customers and suppliers, GST payable snapshot (UNRESOLVED shown honestly if tax data absent), recent transactions, quick actions (New invoice, New bill, Receive payment, Add party).
3. Global filter bar: FY, period, compare; all widgets respond; every figure links to the report or list that proves it.
4. Read models are authorized, company-scoped and invalidated after posting with the tagged cache API.
5. Dashboard states: first-run (checklist: import data, add an item, create an invoice) versus populated; the checklist ticks from real events.
6. Accessibility: every widget is a labelled region; chart data tables available; keyboard alternative to drag and resize (move and resize buttons).

6. DO NOT CHANGE IN THIS SESSION
- Reports pages.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- Dashboards never compute balances client-side.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Parity tests: widget value equals report function for the same filters; cache invalidation test; Playwright layout persistence; axe at 1440 and 390 px.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- Record objective pilot findings and a recommended ACCEPT or CHANGES REQUESTED verdict in docs/v9/pilot-review.md; set actual owner decision to PENDING until the owner reviews it.
- Dashboard works with an empty company, a migrated company and a company with 100k vouchers (measured).
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run test:db   (LOCAL_DOCKER)
- npm run lint:tokens
- npm run build
- npm run test:e2e   (LOCAL_DOCKER, includes axe)
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- DB BLOCK: tenant tables have company_id NOT NULL, RLS enabled and FORCED, composite FKs and policies with cross-tenant tests; SQL migration replayable from empty on LOCAL_DOCKER; Drizzle schema matches the SQL (drift check); non-ORM objects listed in docs/raw-sql-objects.md; runtime role app_runtime is NOBYPASSRLS; migrate SUPABASE_DEV only via db:migrate:dev after Docker is green; never production.
- KERNEL BLOCK: only packages/core kernel writes vouchers and lines; run property tests (fast-check) for balance, immutability, reversal and conversion; run concurrency tests on LOCAL_DOCKER; numbering is gap-free per series; projections are rebuildable with drift tests; tests run under TZ=Asia/Kolkata and UTC; performance numbers are measured, never asserted.
- UI BLOCK: inspect the named screens in a real browser (Playwright) at 1440, 768 and 390 px and attach screenshot paths (store under test-results or docs/v9/evidence only if small; no binaries committed without owner approval). Gates: hierarchy per docs/design-system.md; shadcn components and tokens only; real data wiring; keyboard-only operability; accessible names, focus and validation (never colour alone); zero serious or critical axe findings on audited routes; loading, teaching-empty, error with retry and reference id, forbidden and success states; zero console and hydration errors; en/hi keys; npm run lint:tokens zero in touched files; measured latency where performance is a deliverable. 'Components installed' or 'looks better' is never completion.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

### V9-7C - Day book and voucher list pilot

Run # 30 · branch `v9-7c-daybook-pilot` · complexity L · use your strongest model for this session

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-7C - Day book and voucher list pilot
   BRANCH: v9-7c-daybook-pilot   |   Phase group: G7   |   Complexity: L   |   Use your strongest model for this session.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-6B, V9-7B. Owner-only follow-up (not a blocker to safe engineering progress): none
- V9-6B merged or on the same branch lineage; verify its key deliverable exists with a command.
- V9-7B merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Prove DataTable on a high-volume accounting list using real kernel data, with voucher detail pages.
Expected result (deliverables): /{company}/accounting/day-book, voucher detail route, filters by type, status, date, party, amount, drill from dashboard
Gate summary: a 100k-voucher dataset on LOCAL_DOCKER meets the reported measured targets; saved views work

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- V9-6B
- kernel report queries

5. ORDERED IMPLEMENTATION TASKS
1. Keyset pagination and server filters, voucher type colour pills, voucher detail with lines, linked documents, audit trail and reversal action (through the kernel), print preview placeholder.
2. Day book columns: date, number, type pill, party, narration, debit, credit, status, with a colour band per voucher type; keyboard row navigation, Enter opens detail.
3. Voucher detail: lines table, linked documents, audit trail, 'View ledger impact' showing the posted lines, reversal with reason.
4. Drill: from any dashboard widget and any report total into the filtered day book.

6. DO NOT CHANGE IN THIS SESSION
- Kernel.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- Reversal only through the kernel.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Benchmark on LOCAL_DOCKER, Playwright filters and drill, reversal test.
- Keyset pagination stability test under concurrent inserts.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- Numbers reported with environment.
- Voucher detail numbers equal the kernel's stored lines.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run test:db   (LOCAL_DOCKER)
- npm run lint:tokens
- npm run build
- npm run test:e2e   (LOCAL_DOCKER, includes axe)
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- DB BLOCK: tenant tables have company_id NOT NULL, RLS enabled and FORCED, composite FKs and policies with cross-tenant tests; SQL migration replayable from empty on LOCAL_DOCKER; Drizzle schema matches the SQL (drift check); non-ORM objects listed in docs/raw-sql-objects.md; runtime role app_runtime is NOBYPASSRLS; migrate SUPABASE_DEV only via db:migrate:dev after Docker is green; never production.
- KERNEL BLOCK: only packages/core kernel writes vouchers and lines; run property tests (fast-check) for balance, immutability, reversal and conversion; run concurrency tests on LOCAL_DOCKER; numbering is gap-free per series; projections are rebuildable with drift tests; tests run under TZ=Asia/Kolkata and UTC; performance numbers are measured, never asserted.
- UI BLOCK: inspect the named screens in a real browser (Playwright) at 1440, 768 and 390 px and attach screenshot paths (store under test-results or docs/v9/evidence only if small; no binaries committed without owner approval). Gates: hierarchy per docs/design-system.md; shadcn components and tokens only; real data wiring; keyboard-only operability; accessible names, focus and validation (never colour alone); zero serious or critical axe findings on audited routes; loading, teaching-empty, error with retry and reference id, forbidden and success states; zero console and hydration errors; en/hi keys; npm run lint:tokens zero in touched files; measured latency where performance is a deliverable. 'Components installed' or 'looks better' is never completion.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

### V9-7D - Full-page journal voucher pilot and evidence gate (MILESTONE; owner review deferred)

Run # 31 · branch `v9-7d-journal-pilot` · complexity XL · use your strongest model for this session

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-7D - Full-page journal voucher pilot and evidence gate ★
   BRANCH: v9-7d-journal-pilot   |   Phase group: G7   |   Complexity: XL   |   Use your strongest model for this session.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-6C, V9-5B, V9-7C. Owner-only follow-up (not a blocker to safe engineering progress): Automated acceptance criteria decide the engineering result; package the screenshots and evidence for the owner to review after the run.
- V9-6C merged or on the same branch lineage; verify its key deliverable exists with a command.
- V9-5B merged or on the same branch lineage; verify its key deliverable exists with a command.
- V9-7C merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Deliver the first full-page accounting entry form end to end through the kernel and produce an automated engineering pilot verdict before the rest of the product is built; owner review is deferred to the final handoff.
Expected result (deliverables): /{company}/accounting/journal/new and [id]/edit, preview-before-post, draft/saved/posted states, updated docs/v9/pilot-review.md, legacy-removal proposal and preservation checklist (no deletion during this run)
Gate summary: journal posts only through the kernel; preview equals posted lines exactly; engineering pilot evidence recorded; owner review marked PENDING; legacy remains frozen until owner approval

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- V9-6C LineEntryGrid
- V9-5B
- kernel posting API

5. ORDERED IMPLEMENTATION TASKS
1. Journal page: header fields, LineEntryGrid with account combobox (add-new), Dr/Cr columns, live balance indicator, narration, attachments placeholder, preview panel, Save draft, Post, Post and new; edit and reverse flows.
2. Keyboard completion of a 10-line journal with zero mouse use; Excel paste of lines.
3. Pilot review: run dashboard (7B), day book (7C), and journal (7D) in a real browser at 1440, 768 and 390 px; measure the acceptance criteria and record an engineering recommendation. Mark the owner’s subjective design decision PENDING for the final handoff; do not wait for it.
4. Keep `apps/legacy` frozen. Prepare a removal plan and CI diff proposal, but do not delete the legacy app or its dependencies during the autonomous run; owner approval is required after review.
5. Pilot review pack: screenshots, keystroke counts for the journal flow versus the legacy flow, measured vitals, open issues list, and the owner's decision template (ACCEPT, ACCEPT WITH CHANGES, REJECT) saved in docs/v9/pilot-review.md.
6. If automated checks identify design problems, fix the implementation and/or `docs/design-system.md` in a clearly scoped patch commit during this run, rerun UI gates and continue. The owner’s later ACCEPT / CHANGES / REJECT choice does not halt safe engineering phases. Do not delete legacy.

6. DO NOT CHANGE IN THIS SESSION
- Kernel.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- Never post from the client; the preview is a server function.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Playwright journal flow, preview-equals-posted property test, concurrency numbering test.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- Pilot evidence and engineering verdict are recorded before the next phase; the actual owner decision remains PENDING and does not block later engineering phases.
- Legacy remains frozen; delete it only in a separate owner-authorised post-run commit after the actual owner records ACCEPT.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run test:db   (LOCAL_DOCKER)
- npm run lint:tokens
- npm run build
- npm run test:e2e   (LOCAL_DOCKER, includes axe)
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- DB BLOCK: tenant tables have company_id NOT NULL, RLS enabled and FORCED, composite FKs and policies with cross-tenant tests; SQL migration replayable from empty on LOCAL_DOCKER; Drizzle schema matches the SQL (drift check); non-ORM objects listed in docs/raw-sql-objects.md; runtime role app_runtime is NOBYPASSRLS; migrate SUPABASE_DEV only via db:migrate:dev after Docker is green; never production.
- KERNEL BLOCK: only packages/core kernel writes vouchers and lines; run property tests (fast-check) for balance, immutability, reversal and conversion; run concurrency tests on LOCAL_DOCKER; numbering is gap-free per series; projections are rebuildable with drift tests; tests run under TZ=Asia/Kolkata and UTC; performance numbers are measured, never asserted.
- UI BLOCK: inspect the named screens in a real browser (Playwright) at 1440, 768 and 390 px and attach screenshot paths (store under test-results or docs/v9/evidence only if small; no binaries committed without owner approval). Gates: hierarchy per docs/design-system.md; shadcn components and tokens only; real data wiring; keyboard-only operability; accessible names, focus and validation (never colour alone); zero serious or critical axe findings on audited routes; loading, teaching-empty, error with retry and reference id, forbidden and success states; zero console and hydration errors; en/hi keys; npm run lint:tokens zero in touched files; measured latency where performance is a deliverable. 'Components installed' or 'looks better' is never completion.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

## Phase group 8 - Core accounting workflows

### V9-8A - Tax data and resolver

Run # 32 · branch `v9-8a-tax-data` · complexity XL · use your strongest model for this session

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-8A - Tax data and resolver
   BRANCH: v9-8a-tax-data   |   Phase group: G8   |   Complexity: XL   |   Use your strongest model for this session.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-2D. Owner-only follow-up (not a blocker to safe engineering progress): CA/CMA reviews rows before production; official schedules supplied.
- V9-2D merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Turn the tax engine into effective-dated data without inventing any rate, section or rule.
Expected result (deliverables): tax_rate and tax_rule tables, HSN/SAC resolver reading only cited rows, place-of-supply decision table with UNRESOLVED, cess and reverse-charge data, round-off configuration
Gate summary: no hard-coded rates (grep); every development row cites a source; production rows disabled; UNRESOLVED paths tested

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- existing tax engine
- official GST rate schedules supplied or fetchable

5. ORDERED IMPLEMENTATION TASKS
1. Data model with effective_from/to, source citation, prod_enabled flag; resolver returns rate, components (CGST, SGST, IGST, cess) or UNRESOLVED with the reason; place-of-supply table as data; reverse charge and composition as flags; round-off per setting from V9-2B.
2. Data rows for: GST rate by HSN or SAC, exemptions, nil-rated and non-GST supplies, composition and reverse-charge flags, cess, place-of-supply decision inputs (supplier state, recipient state, supply type, SEZ, export, deemed export), and tax-component split rules.
3. Rate lookups are effective-dated by document date; a document dated before a row's effective_from resolves to the older row or UNRESOLVED.
4. Admin UI is out of scope; seed scripts load only cited development rows with prod_enabled false.

6. DO NOT CHANGE IN THIS SESSION
- Posting rules.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- Never invent a rate or date.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Resolver golden tests from cited examples, UNRESOLVED path tests, grep guard for numeric rates.
- Effective-date boundary tests; place-of-supply table-driven tests for intra-state, inter-state, SEZ and export.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- Production rows disabled until CA review.
- The resolver returns components that always sum to the total rate.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run test:db   (LOCAL_DOCKER)
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- DB BLOCK: tenant tables have company_id NOT NULL, RLS enabled and FORCED, composite FKs and policies with cross-tenant tests; SQL migration replayable from empty on LOCAL_DOCKER; Drizzle schema matches the SQL (drift check); non-ORM objects listed in docs/raw-sql-objects.md; runtime role app_runtime is NOBYPASSRLS; migrate SUPABASE_DEV only via db:migrate:dev after Docker is green; never production.
- KERNEL BLOCK: only packages/core kernel writes vouchers and lines; run property tests (fast-check) for balance, immutability, reversal and conversion; run concurrency tests on LOCAL_DOCKER; numbering is gap-free per series; projections are rebuildable with drift tests; tests run under TZ=Asia/Kolkata and UTC; performance numbers are measured, never asserted.
- PROFESSIONAL-REVIEW BLOCK: statutory rules (rates, sections, thresholds, schema versions, e-invoice and e-way applicability, invoice-number rules, report layouts) are cited, effective-dated data rows, production-disabled until CA/CMA review; ambiguous cases return UNRESOLVED; record each item in docs/ca-signoff.md as PENDING; never write 'CA-approved'.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

### V9-8B - Documents and stock through the kernel (MILESTONE)

Run # 33 · branch `v9-8b-documents-stock` · complexity XL · use your strongest model for this session

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-8B - Documents and stock through the kernel ★
   BRANCH: v9-8b-documents-stock   |   Phase group: G8   |   Complexity: XL   |   Use your strongest model for this session.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-8A, V9-2D, V9-2B. Owner-only follow-up (not a blocker to safe engineering progress): Owner confirms negative-stock and valuation defaults; CA review of allocation rules.
- V9-8A merged or on the same branch lineage; verify its key deliverable exists with a command.
- V9-2D merged or on the same branch lineage; verify its key deliverable exists with a command.
- V9-2B merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Implement invoices, bills, credit and debit notes, receipts and payments as draft, preview and post workflows with allocations, outstanding projections and unit-aware stock movements.
Expected result (deliverables): packages/core/documents, party_outstanding and stock_balance projections, numbering series, allocation logic (partial, over, advance), weighted-average valuation, negative-stock setting
Gate summary: golden stock and invoice fixtures tie to the ledger; projection drift tests; allocation property tests; numbering and stock concurrency pass

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- kernel API
- V9-2B conversions
- V9-8A tax resolver

5. ORDERED IMPLEMENTATION TASKS
1. Documents are the only other module allowed to call kernel writers; every line carries unit, quantity, base-unit quantity, rate, discount, tax; stock movements in base unit via the conversion service.
2. Allocations: partial, over and advance payments; credit note adjustments; rounding differences posted to a configured account.
3. Valuation default weighted average (FIFO later); negative stock blocked by default.
4. Document lifecycle: draft, preview, posted, cancelled (by reversal), with the kernel call isolated behind one function per document type.
5. Stock: movements per line in base units, valuation per warehouse-aware weighted average (godowns arrive in V9-8F), stock journal and adjustment documents.

6. DO NOT CHANGE IN THIS SESSION
- Kernel invariants.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- AI and automation cannot import documents' writers.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Golden fixtures, allocation properties, drift tests, concurrency on stock and numbering.
- Tie-out: ledger totals equal document totals plus tax plus round-off for every golden fixture.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- Milestone gates pass.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run test:db   (LOCAL_DOCKER)
- npm run test:properties
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- DB BLOCK: tenant tables have company_id NOT NULL, RLS enabled and FORCED, composite FKs and policies with cross-tenant tests; SQL migration replayable from empty on LOCAL_DOCKER; Drizzle schema matches the SQL (drift check); non-ORM objects listed in docs/raw-sql-objects.md; runtime role app_runtime is NOBYPASSRLS; migrate SUPABASE_DEV only via db:migrate:dev after Docker is green; never production.
- KERNEL BLOCK: only packages/core kernel writes vouchers and lines; run property tests (fast-check) for balance, immutability, reversal and conversion; run concurrency tests on LOCAL_DOCKER; numbering is gap-free per series; projections are rebuildable with drift tests; tests run under TZ=Asia/Kolkata and UTC; performance numbers are measured, never asserted.
- PROFESSIONAL-REVIEW BLOCK: statutory rules (rates, sections, thresholds, schema versions, e-invoice and e-way applicability, invoice-number rules, report layouts) are cited, effective-dated data rows, production-disabled until CA/CMA review; ambiguous cases return UNRESOLVED; record each item in docs/ca-signoff.md as PENDING; never write 'CA-approved'.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

### V9-8C - Sales invoice and purchase bill pages with print and share

Run # 34 · branch `v9-8c-invoice-pages` · complexity XL · use your strongest model for this session

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-8C - Sales invoice and purchase bill pages with print and share
   BRANCH: v9-8c-invoice-pages   |   Phase group: G8   |   Complexity: XL   |   Use your strongest model for this session.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-8B, V9-6C, V9-5C. Owner-only follow-up (not a blocker to safe engineering progress): Select a clean default template, validate print/PDF fidelity, and queue template approval after the run.
- V9-8B merged or on the same branch lineage; verify its key deliverable exists with a command.
- V9-6C merged or on the same branch lineage; verify its key deliverable exists with a command.
- V9-5C merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Build the full-page invoice and bill workflows on the entry grid with tax preview, formatted PDF output and sharing.
Expected result (deliverables): /sales/invoices/new|[id], /purchases/bills/new|[id], party and item comboboxes with add-new, tax preview, unit selector with live conversion, PDF templates, share links
Gate summary: create, preview and post by keyboard only; displayed totals equal server preview; PDF equals the posted document

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- V9-8B documents
- LineEntryGrid
- autofill engine

5. ORDERED IMPLEMENTATION TASKS
1. Header: party (autofill terms, place of supply, price list), dates, number from series, reference. Lines: item combobox (autofill unit, HSN, rate, tax), unit selector converting rate and quantity, discount, tax breakup per line. Footer: totals in Indian format and words, round-off, notes, terms, bank details.
2. Server-side preview is the single source of totals; the grid shows them without recomputing money.
3. PDF templates (A4 first) using the formatting library; owner-approved layout; shareable link per entitlement placeholder; email through Resend.
4. Statuses: draft, awaiting approval (optional), posted, partially paid, paid, overdue, cancelled; timeline on the detail page.
5. Entry ergonomics: Tab order and shortcuts documented (Ctrl+S save draft, Ctrl+Enter post, Alt+N new line), a 'repeat last invoice for this party' action, bulk line paste from Excel with item matching by name or code and a review of unmatched rows.
6. Print and share: PDF generated server-side from the same data as the detail page, with the invoice template settings (logo, colours from tokens, bank details, terms, signature block), WhatsApp-friendly share text (copy only; no WhatsApp integration), email through Resend with delivery status.

6. DO NOT CHANGE IN THIS SESSION
- Kernel.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- Template wording is configurable data.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Playwright create-preview-post, PDF content tests, totals parity tests.
- Keystroke-count test: a five-line invoice is completable in the recorded minimum keystrokes (record the number).

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- Invoice template approval recorded.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run test:db   (LOCAL_DOCKER)
- npm run lint:tokens
- npm run build
- npm run test:e2e   (LOCAL_DOCKER, includes axe)
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- DB BLOCK: tenant tables have company_id NOT NULL, RLS enabled and FORCED, composite FKs and policies with cross-tenant tests; SQL migration replayable from empty on LOCAL_DOCKER; Drizzle schema matches the SQL (drift check); non-ORM objects listed in docs/raw-sql-objects.md; runtime role app_runtime is NOBYPASSRLS; migrate SUPABASE_DEV only via db:migrate:dev after Docker is green; never production.
- KERNEL BLOCK: only packages/core kernel writes vouchers and lines; run property tests (fast-check) for balance, immutability, reversal and conversion; run concurrency tests on LOCAL_DOCKER; numbering is gap-free per series; projections are rebuildable with drift tests; tests run under TZ=Asia/Kolkata and UTC; performance numbers are measured, never asserted.
- UI BLOCK: inspect the named screens in a real browser (Playwright) at 1440, 768 and 390 px and attach screenshot paths (store under test-results or docs/v9/evidence only if small; no binaries committed without owner approval). Gates: hierarchy per docs/design-system.md; shadcn components and tokens only; real data wiring; keyboard-only operability; accessible names, focus and validation (never colour alone); zero serious or critical axe findings on audited routes; loading, teaching-empty, error with retry and reference id, forbidden and success states; zero console and hydration errors; en/hi keys; npm run lint:tokens zero in touched files; measured latency where performance is a deliverable. 'Components installed' or 'looks better' is never completion.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

### V9-8D - Receipts, payments, contra, credit and debit note pages

Run # 35 · branch `v9-8d-voucher-pages` · complexity L · use your strongest model for this session

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-8D - Receipts, payments, contra, credit and debit note pages
   BRANCH: v9-8d-voucher-pages   |   Phase group: G8   |   Complexity: L   |   Use your strongest model for this session.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-8C. Owner-only follow-up (not a blocker to safe engineering progress): none
- V9-8C merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Complete the transaction pages with allocation-aware receipt and payment forms and the remaining voucher types.
Expected result (deliverables): pages for receipts, payments, contra, credit notes, debit notes with bill-wise allocation grid, advance handling, quick 'Receive payment' from invoice
Gate summary: allocations tie to outstanding projections; every page keyboard-completable

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- V9-8B allocation logic
- V9-6C

5. ORDERED IMPLEMENTATION TASKS
1. Allocation grid shows open documents with suggested auto-allocation (oldest first, editable); overpayment becomes advance; partial allocation clear in the UI.
2. Receipt and payment pages: party first, mode (cash, bank, UPI, cheque with date), bank account, amount, auto-allocation preview, TDS or TCS lines when hooks exist (V9-9D), advance receipt handling.
3. Contra and journal-style pages reuse LineEntryGrid; credit and debit notes link to the original document and carry the statutory reason.
4. 'Receive payment' and 'Make payment' shortcuts from the invoice, bill and party pages.

6. DO NOT CHANGE IN THIS SESSION
- Kernel.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- Posting only through documents/kernel.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Allocation property tests, Playwright flows.
- Over-allocation is refused with a readable message; unallocated remainder becomes advance.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- Outstanding aging unchanged except by allocation.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run test:db   (LOCAL_DOCKER)
- npm run lint:tokens
- npm run build
- npm run test:e2e   (LOCAL_DOCKER, includes axe)
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- DB BLOCK: tenant tables have company_id NOT NULL, RLS enabled and FORCED, composite FKs and policies with cross-tenant tests; SQL migration replayable from empty on LOCAL_DOCKER; Drizzle schema matches the SQL (drift check); non-ORM objects listed in docs/raw-sql-objects.md; runtime role app_runtime is NOBYPASSRLS; migrate SUPABASE_DEV only via db:migrate:dev after Docker is green; never production.
- KERNEL BLOCK: only packages/core kernel writes vouchers and lines; run property tests (fast-check) for balance, immutability, reversal and conversion; run concurrency tests on LOCAL_DOCKER; numbering is gap-free per series; projections are rebuildable with drift tests; tests run under TZ=Asia/Kolkata and UTC; performance numbers are measured, never asserted.
- UI BLOCK: inspect the named screens in a real browser (Playwright) at 1440, 768 and 390 px and attach screenshot paths (store under test-results or docs/v9/evidence only if small; no binaries committed without owner approval). Gates: hierarchy per docs/design-system.md; shadcn components and tokens only; real data wiring; keyboard-only operability; accessible names, focus and validation (never colour alone); zero serious or critical axe findings on audited routes; loading, teaching-empty, error with retry and reference id, forbidden and success states; zero console and hydration errors; en/hi keys; npm run lint:tokens zero in touched files; measured latency where performance is a deliverable. 'Components installed' or 'looks better' is never completion.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

### V9-8E - Order pipeline: quotations to challans

Run # 36 · branch `v9-8e-orders` · complexity L · use your strongest model for this session

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-8E - Order pipeline: quotations to challans
   BRANCH: v9-8e-orders   |   Phase group: G8   |   Complexity: L   |   Use your strongest model for this session.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-8C. Owner-only follow-up (not a blocker to safe engineering progress): none
- V9-8C merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Add quotations, proforma invoices, sales and purchase orders and delivery challans with conversions that never double-count.
Expected result (deliverables): non-posting document types, conversion actions, status model, linked-document trail, pages
Gate summary: conversions preserve quantities and prevent over-conversion

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- document model

5. ORDERED IMPLEMENTATION TASKS
1. Convert with partial quantities, show remaining quantity, link trail on every document.
2. Statuses: draft, sent, accepted, partially converted, converted, expired, cancelled; expiry dates and reminders as data.
3. Pages for quotations, proforma invoices, sales and purchase orders and delivery challans on the entry grid; conversion wizard is a page, not a dialog, showing remaining quantities per line.
4. Pipeline view: DataGrid grouped by stage with totals, colour-coded groups (a Monday-style board view as an alternate layout).

6. DO NOT CHANGE IN THIS SESSION
- Posting rules.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- Non-posting documents never touch the ledger.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Conversion property tests, Playwright flow.
- Converting the same line twice cannot exceed the ordered quantity.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- Trail complete.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run test:db   (LOCAL_DOCKER)
- npm run lint:tokens
- npm run build
- npm run test:e2e   (LOCAL_DOCKER, includes axe)
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- DB BLOCK: tenant tables have company_id NOT NULL, RLS enabled and FORCED, composite FKs and policies with cross-tenant tests; SQL migration replayable from empty on LOCAL_DOCKER; Drizzle schema matches the SQL (drift check); non-ORM objects listed in docs/raw-sql-objects.md; runtime role app_runtime is NOBYPASSRLS; migrate SUPABASE_DEV only via db:migrate:dev after Docker is green; never production.
- UI BLOCK: inspect the named screens in a real browser (Playwright) at 1440, 768 and 390 px and attach screenshot paths (store under test-results or docs/v9/evidence only if small; no binaries committed without owner approval). Gates: hierarchy per docs/design-system.md; shadcn components and tokens only; real data wiring; keyboard-only operability; accessible names, focus and validation (never colour alone); zero serious or critical axe findings on audited routes; loading, teaching-empty, error with retry and reference id, forbidden and success states; zero console and hydration errors; en/hi keys; npm run lint:tokens zero in touched files; measured latency where performance is a deliverable. 'Components installed' or 'looks better' is never completion.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

### V9-8F - Advanced inventory: godowns, batch, serial, expiry

Run # 37 · branch `v9-8f-inventory` · complexity XL · use your strongest model for this session

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-8F - Advanced inventory: godowns, batch, serial, expiry
   BRANCH: v9-8f-inventory   |   Phase group: G8   |   Complexity: XL   |   Use your strongest model for this session.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-8B. Owner-only follow-up (not a blocker to safe engineering progress): Use the A.14 default, weighted average, throughout this run; implement configuration and document how a later owner-authorised valuation-method migration would work.
- V9-8B merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Add multi-godown stock and batch, serial and expiry tracking on the stock projection with tree reports.
Expected result (deliverables): godown masters, transfers, batch/serial/expiry entities, FEFO suggestion, stock reports (tree: item, godown, batch)
Gate summary: stock by godown and batch reconciles to movements; serial uniqueness by constraint

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- stock projection
- DataGrid tree

5. ORDERED IMPLEMENTATION TASKS
1. Implement and surface in documents; stock summary as DataGrid tree.
2. Godowns as a tree (godown, rack, bin optional); stock transfer documents; batch with manufacture and expiry dates; serial numbers with a uniqueness constraint per item; FEFO and FIFO suggestions for issue.
3. Stock reports as DataGrid trees: item, godown, batch; reorder and expiry alerts feed the dashboard in V9-11B.
4. Use weighted average as the configured default (A.14). Implement tests around the configured valuation strategy; changing to FIFO requires a separately reviewed, documented migration and is not assumed.

6. DO NOT CHANGE IN THIS SESSION
- Weighted-average default.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- The weighted-average default is provisional and recorded; any production change to another valuation policy requires owner + CA/CMA review and a data migration.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Reconciliation tests, uniqueness tests, concurrency.
- Batch-level stock equals the sum of movements; negative batch stock blocked.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- Reports tie to movements.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run test:db   (LOCAL_DOCKER)
- npm run lint:tokens
- npm run build
- npm run test:e2e   (LOCAL_DOCKER, includes axe)
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- DB BLOCK: tenant tables have company_id NOT NULL, RLS enabled and FORCED, composite FKs and policies with cross-tenant tests; SQL migration replayable from empty on LOCAL_DOCKER; Drizzle schema matches the SQL (drift check); non-ORM objects listed in docs/raw-sql-objects.md; runtime role app_runtime is NOBYPASSRLS; migrate SUPABASE_DEV only via db:migrate:dev after Docker is green; never production.
- KERNEL BLOCK: only packages/core kernel writes vouchers and lines; run property tests (fast-check) for balance, immutability, reversal and conversion; run concurrency tests on LOCAL_DOCKER; numbering is gap-free per series; projections are rebuildable with drift tests; tests run under TZ=Asia/Kolkata and UTC; performance numbers are measured, never asserted.
- UI BLOCK: inspect the named screens in a real browser (Playwright) at 1440, 768 and 390 px and attach screenshot paths (store under test-results or docs/v9/evidence only if small; no binaries committed without owner approval). Gates: hierarchy per docs/design-system.md; shadcn components and tokens only; real data wiring; keyboard-only operability; accessible names, focus and validation (never colour alone); zero serious or critical axe findings on audited routes; loading, teaching-empty, error with retry and reference id, forbidden and success states; zero console and hydration errors; en/hi keys; npm run lint:tokens zero in touched files; measured latency where performance is a deliverable. 'Components installed' or 'looks better' is never completion.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

### V9-8G - Bank statement import and reconciliation

Run # 38 · branch `v9-8g-banking` · complexity XL · use your strongest model for this session

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-8G - Bank statement import and reconciliation
   BRANCH: v9-8g-banking   |   Phase group: G8   |   Complexity: XL   |   Use your strongest model for this session.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-8B. Owner-only follow-up (not a blocker to safe engineering progress): Anonymised sample statements from the owner's banks.
- V9-8B merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Import statements and reconcile with ledger entries using explainable rule-based matching.
Expected result (deliverables): CSV and Excel statement import with saved column mappings, staging, matching rules, reconciliation workspace (two-pane grid), reconcile state on bank lines
Gate summary: re-importing the same statement creates no duplicates; reconciled balance equals statement balance

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- migration engine staging
- DataGrid

5. ORDERED IMPLEMENTATION TASKS
1. Rules by amount, date window, reference, party; each suggestion shows its reason; one-click accept creates a draft entry for unmatched lines (never auto-posts).
2. Statement import: save column mappings per bank, detect duplicates by (account, date, amount, reference, balance), preview in DataGrid with per-row status.
3. Reconciliation workspace: two panes (statement lines, ledger entries), keyboard-first matching, rule explanations ('same amount, date within 2 days, reference contains invoice no.'), split and merge matches, difference total pinned at the top.
4. Unmatched statement lines can generate draft receipts, payments or journals for review; never auto-post.

6. DO NOT CHANGE IN THIS SESSION
- Kernel.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- No live bank APIs.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Idempotency tests, matching golden tests.
- Reconciled balance equals statement balance on fixtures; re-import is idempotent.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- Explainable matches only.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run test:db   (LOCAL_DOCKER)
- npm run lint:tokens
- npm run build
- npm run test:e2e   (LOCAL_DOCKER, includes axe)
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- DB BLOCK: tenant tables have company_id NOT NULL, RLS enabled and FORCED, composite FKs and policies with cross-tenant tests; SQL migration replayable from empty on LOCAL_DOCKER; Drizzle schema matches the SQL (drift check); non-ORM objects listed in docs/raw-sql-objects.md; runtime role app_runtime is NOBYPASSRLS; migrate SUPABASE_DEV only via db:migrate:dev after Docker is green; never production.
- UI BLOCK: inspect the named screens in a real browser (Playwright) at 1440, 768 and 390 px and attach screenshot paths (store under test-results or docs/v9/evidence only if small; no binaries committed without owner approval). Gates: hierarchy per docs/design-system.md; shadcn components and tokens only; real data wiring; keyboard-only operability; accessible names, focus and validation (never colour alone); zero serious or critical axe findings on audited routes; loading, teaching-empty, error with retry and reference id, forbidden and success states; zero console and hydration errors; en/hi keys; npm run lint:tokens zero in touched files; measured latency where performance is a deliverable. 'Components installed' or 'looks better' is never completion.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

### V9-8H - Recurring documents

Run # 39 · branch `v9-8h-recurring` · complexity M · standard model is sufficient

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-8H - Recurring documents
   BRANCH: v9-8h-recurring   |   Phase group: G8   |   Complexity: M   |   Standard model is sufficient.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-8C. Owner-only follow-up (not a blocker to safe engineering progress): none
- V9-8C merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Add schedules that create drafts or reviewed documents deterministically.
Expected result (deliverables): schedule model, QStash generator, run history, pause and resume, failure alerts
Gate summary: duplicate scheduler delivery never creates two documents

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- QStash workers

5. ORDERED IMPLEMENTATION TASKS
1. Schedules with next-run preview, skip and pause, run log, missed-run recovery.
2. Schedule frequency (daily, weekly, monthly, custom cron), start and end, next-run preview, create as draft or as awaiting approval, per-party templates, price-revision option.
3. Worker idempotency key = (schedule id, run date); missed runs are detected at the next tick and recorded as missed with a one-click catch-up.

6. DO NOT CHANGE IN THIS SESSION
- Posting rules.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- Workers verify signatures.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Idempotency tests.
- Two simultaneous deliveries for one run create one document.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- Missed runs recorded.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run test:db   (LOCAL_DOCKER)
- npm run lint:tokens
- npm run build
- npm run test:e2e   (LOCAL_DOCKER, includes axe)
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- DB BLOCK: tenant tables have company_id NOT NULL, RLS enabled and FORCED, composite FKs and policies with cross-tenant tests; SQL migration replayable from empty on LOCAL_DOCKER; Drizzle schema matches the SQL (drift check); non-ORM objects listed in docs/raw-sql-objects.md; runtime role app_runtime is NOBYPASSRLS; migrate SUPABASE_DEV only via db:migrate:dev after Docker is green; never production.
- SECURITY BLOCK: authorization comes from the database (membership, isActive, company active, role), never from client-supplied ids or UI state; foreign and unknown company slugs behave identically; secrets only by env NAME; logs and reports contain no secrets or personal data; webhooks and workers verify signatures before parsing; no outbound HTTP to user-supplied hosts; third-party live credentials are never used by agents (sandbox or test only).
- UI BLOCK: inspect the named screens in a real browser (Playwright) at 1440, 768 and 390 px and attach screenshot paths (store under test-results or docs/v9/evidence only if small; no binaries committed without owner approval). Gates: hierarchy per docs/design-system.md; shadcn components and tokens only; real data wiring; keyboard-only operability; accessible names, focus and validation (never colour alone); zero serious or critical axe findings on audited routes; loading, teaching-empty, error with retry and reference id, forbidden and success states; zero console and hydration errors; en/hi keys; npm run lint:tokens zero in touched files; measured latency where performance is a deliverable. 'Components installed' or 'looks better' is never completion.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

## Phase group 9 - GST compliance: returns, e-invoice, e-way bill, assets, TDS

### V9-9A - GST returns data, offline JSON and GSTR-2B matching

Run # 40 · branch `v9-9a-gst-returns` · complexity XL · use your strongest model for this session

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-9A - GST returns data, offline JSON and GSTR-2B matching
   BRANCH: v9-9a-gst-returns   |   Phase group: G9   |   Complexity: XL   |   Use your strongest model for this session.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-8A, V9-8B. Owner-only follow-up (not a blocker to safe engineering progress): Official schema files and version; CA/CMA review.
- V9-8A merged or on the same branch lineage; verify its key deliverable exists with a command.
- V9-8B merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Prepare GSTR-1 and GSTR-3B data and offline JSON exports from the official schemas and match GSTR-2B purchases.
Expected result (deliverables): return read models, exports built from cited official schema versions, 2B import and matcher, exceptions list, GST pages
Gate summary: exports validate against the cited schema; matching never auto-accepts ambiguous pairs

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- tax data
- documents

5. ORDERED IMPLEMENTATION TASKS
1. Read models by return section; DataGrid tree views; exports with schema version stamp; 2B matcher with explained matches.
2. GSTR-1 sections (B2B, B2CL, B2CS, CDNR, CDNUR, exports, nil-rated, HSN summary, documents issued) and GSTR-3B tables as read models derived from posted documents only; every row drills to its vouchers.
3. Offline JSON exporters built strictly from the official published schema version, stamped with that version; schema validation in tests using the published schema files.
4. GSTR-2B import (JSON) and matcher: exact match on GSTIN, document number and amount, tolerance-based candidates presented for review, ambiguous pairs never auto-accepted; ITC at-risk summary.

6. DO NOT CHANGE IN THIS SESSION
- Posting.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- No filing; offline JSON only.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Schema validation tests, matcher golden tests.
- Matcher golden tests including ambiguous duplicates.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- CA review before any production use.
- Every exported figure ties to the DataGrid tree it came from.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run test:db   (LOCAL_DOCKER)
- npm run lint:tokens
- npm run build
- npm run test:e2e   (LOCAL_DOCKER, includes axe)
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- DB BLOCK: tenant tables have company_id NOT NULL, RLS enabled and FORCED, composite FKs and policies with cross-tenant tests; SQL migration replayable from empty on LOCAL_DOCKER; Drizzle schema matches the SQL (drift check); non-ORM objects listed in docs/raw-sql-objects.md; runtime role app_runtime is NOBYPASSRLS; migrate SUPABASE_DEV only via db:migrate:dev after Docker is green; never production.
- PROFESSIONAL-REVIEW BLOCK: statutory rules (rates, sections, thresholds, schema versions, e-invoice and e-way applicability, invoice-number rules, report layouts) are cited, effective-dated data rows, production-disabled until CA/CMA review; ambiguous cases return UNRESOLVED; record each item in docs/ca-signoff.md as PENDING; never write 'CA-approved'.
- UI BLOCK: inspect the named screens in a real browser (Playwright) at 1440, 768 and 390 px and attach screenshot paths (store under test-results or docs/v9/evidence only if small; no binaries committed without owner approval). Gates: hierarchy per docs/design-system.md; shadcn components and tokens only; real data wiring; keyboard-only operability; accessible names, focus and validation (never colour alone); zero serious or critical axe findings on audited routes; loading, teaching-empty, error with retry and reference id, forbidden and success states; zero console and hydration errors; en/hi keys; npm run lint:tokens zero in touched files; measured latency where performance is a deliverable. 'Components installed' or 'looks better' is never completion.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

### V9-9B - E-invoicing: IRN generation through a GSP adapter

Run # 41 · branch `v9-9b-einvoice` · complexity XL · use your strongest model for this session

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-9B - E-invoicing: IRN generation through a GSP adapter
   BRANCH: v9-9b-einvoice   |   Phase group: G9   |   Complexity: XL   |   Use your strongest model for this session.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-9A, V9-8C, V9-5C. Owner-only follow-up (not a blocker to safe engineering progress): Build the GSP adapter and deterministic sandbox/mock contract tests now; GSP choice, private sandbox credentials and CA/CMA review remain explicitly documented owner actions.
- V9-9A merged or on the same branch lineage; verify its key deliverable exists with a command.
- V9-8C merged or on the same branch lineage; verify its key deliverable exists with a command.
- V9-5C merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Make e-invoicing a first-class, safe workflow: applicability, JSON build from posted documents, IRN and QR via a GSP/IRP adapter, status tracking, cancellation and retries, sandbox only.
Expected result (deliverables): EInvoiceProvider interface and sandbox adapter, INV-01 JSON builder, pre-validation rules, e-invoice status machine, encrypted per-company credentials, QStash worker, IRN/QR on PDF, e-invoice dashboard and document panel
Gate summary: a sandbox invoice receives IRN and QR; duplicate submissions are idempotent; an IRN-bearing invoice cannot be edited except through the cancel-and-reissue flow

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- official e-invoice schema (INV-01 v1.1 at last check; verify current version) and API documentation at einvoice.gst.gov.in
- documents and PDF templates
- tax data

5. ORDERED IMPLEMENTATION TASKS
1. Applicability is data, not code: aggregate turnover threshold (currently ₹5 crore per sources read on 24 Oct 2026; verify), exemptions and the company's declared AATO; the UI explains why e-invoicing is or is not required and allows voluntary enablement.
2. Provider interface: authenticate, generateIrn, cancelIrn, getIrnByDocument, getGstinDetails. Only a sandbox adapter is built and used; the production GSP is chosen by the owner (ADR-007). Credentials stored encrypted per company with key rotation; never logged.
3. JSON builder from a posted sales document (B2B, SEZ, export, credit and debit notes) using UQC units, HSN, tax split and place of supply; offline pre-validation against the schema and documented business rules with specific error messages shown before submission.
4. Status machine: not applicable, pending, submitted, generated, failed, cancelled; reporting-window warnings (30-day limit applies above a higher turnover band, data-driven); cancellation window handled as data.
5. Idempotent submit with the document id as client key; the documented duplicate-IRN response is resolved by fetching the existing IRN; retries via signed QStash worker with backoff; failures raise a task.
6. Kernel hook: once an IRN exists the posted document is locked except through cancel then reissue with a new number; stored IRN, acknowledgement number and date, signed QR payload; QR rendered on the PDF.
7. UI: e-invoice panel on the invoice page with status and next action, bulk 'Generate pending IRNs' view in a DataTable, error fix hints.

6. DO NOT CHANGE IN THIS SESSION
- Posting rules beyond the lock hook.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- No live GSP calls by agents; sandbox only with owner-supplied credentials; thresholds and windows are cited data.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Builder golden tests against schema examples, status machine tests, idempotency tests, lock-hook tests, worker signature tests, PDF QR test.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- Schema version stamped on every payload.
- Production flag off until CA review and a GSP is contracted.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run test:db   (LOCAL_DOCKER)
- npm run lint:tokens
- npm run build
- npm run test:e2e   (LOCAL_DOCKER, includes axe)
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- DB BLOCK: tenant tables have company_id NOT NULL, RLS enabled and FORCED, composite FKs and policies with cross-tenant tests; SQL migration replayable from empty on LOCAL_DOCKER; Drizzle schema matches the SQL (drift check); non-ORM objects listed in docs/raw-sql-objects.md; runtime role app_runtime is NOBYPASSRLS; migrate SUPABASE_DEV only via db:migrate:dev after Docker is green; never production.
- KERNEL BLOCK: only packages/core kernel writes vouchers and lines; run property tests (fast-check) for balance, immutability, reversal and conversion; run concurrency tests on LOCAL_DOCKER; numbering is gap-free per series; projections are rebuildable with drift tests; tests run under TZ=Asia/Kolkata and UTC; performance numbers are measured, never asserted.
- SECURITY BLOCK: authorization comes from the database (membership, isActive, company active, role), never from client-supplied ids or UI state; foreign and unknown company slugs behave identically; secrets only by env NAME; logs and reports contain no secrets or personal data; webhooks and workers verify signatures before parsing; no outbound HTTP to user-supplied hosts; third-party live credentials are never used by agents (sandbox or test only).
- PROFESSIONAL-REVIEW BLOCK: statutory rules (rates, sections, thresholds, schema versions, e-invoice and e-way applicability, invoice-number rules, report layouts) are cited, effective-dated data rows, production-disabled until CA/CMA review; ambiguous cases return UNRESOLVED; record each item in docs/ca-signoff.md as PENDING; never write 'CA-approved'.
- UI BLOCK: inspect the named screens in a real browser (Playwright) at 1440, 768 and 390 px and attach screenshot paths (store under test-results or docs/v9/evidence only if small; no binaries committed without owner approval). Gates: hierarchy per docs/design-system.md; shadcn components and tokens only; real data wiring; keyboard-only operability; accessible names, focus and validation (never colour alone); zero serious or critical axe findings on audited routes; loading, teaching-empty, error with retry and reference id, forbidden and success states; zero console and hydration errors; en/hi keys; npm run lint:tokens zero in touched files; measured latency where performance is a deliverable. 'Components installed' or 'looks better' is never completion.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

### V9-9C - E-way bill

Run # 42 · branch `v9-9c-eway` · complexity L · use your strongest model for this session

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-9C - E-way bill
   BRANCH: v9-9c-eway   |   Phase group: G9   |   Complexity: L   |   Use your strongest model for this session.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-9B. Owner-only follow-up (not a blocker to safe engineering progress): GSP sandbox credentials and CA review remain production/real-provider gates; complete mock contract tests now.
- V9-9B merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Add e-way bill generation (Part A and Part B), vehicle updates and cancellation through the same GSP adapter.
Expected result (deliverables): EWayBillProvider, payload builder, thresholds as data, status machine, UI panel on documents, transporter master fields
Gate summary: sandbox e-way bill generated for an eligible invoice; thresholds and validity are cited data

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- V9-9B adapter
- official e-way bill schema and rules

5. ORDERED IMPLEMENTATION TASKS
1. Eligibility by consignment value and goods category from data; Part A from the document, Part B from a transporter form; extend validity and update vehicle; link to e-invoice.
2. Part A fields from the invoice (supply type, document, from and to places, HSN, value, transporter), Part B vehicle details; vehicle update, transporter change, validity extension and cancellation as actions with status tracking.
3. Applicability panel explains why an e-way bill is or is not required using dated threshold data and exemptions; consolidated e-way bill is deferred unless the owner asks.

6. DO NOT CHANGE IN THIS SESSION
- Posting.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- Sandbox only.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Builder tests, status tests.
- Payload golden tests; idempotent generate; status transition tests.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- CA review of eligibility data before production.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run test:db   (LOCAL_DOCKER)
- npm run lint:tokens
- npm run build
- npm run test:e2e   (LOCAL_DOCKER, includes axe)
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- DB BLOCK: tenant tables have company_id NOT NULL, RLS enabled and FORCED, composite FKs and policies with cross-tenant tests; SQL migration replayable from empty on LOCAL_DOCKER; Drizzle schema matches the SQL (drift check); non-ORM objects listed in docs/raw-sql-objects.md; runtime role app_runtime is NOBYPASSRLS; migrate SUPABASE_DEV only via db:migrate:dev after Docker is green; never production.
- SECURITY BLOCK: authorization comes from the database (membership, isActive, company active, role), never from client-supplied ids or UI state; foreign and unknown company slugs behave identically; secrets only by env NAME; logs and reports contain no secrets or personal data; webhooks and workers verify signatures before parsing; no outbound HTTP to user-supplied hosts; third-party live credentials are never used by agents (sandbox or test only).
- PROFESSIONAL-REVIEW BLOCK: statutory rules (rates, sections, thresholds, schema versions, e-invoice and e-way applicability, invoice-number rules, report layouts) are cited, effective-dated data rows, production-disabled until CA/CMA review; ambiguous cases return UNRESOLVED; record each item in docs/ca-signoff.md as PENDING; never write 'CA-approved'.
- UI BLOCK: inspect the named screens in a real browser (Playwright) at 1440, 768 and 390 px and attach screenshot paths (store under test-results or docs/v9/evidence only if small; no binaries committed without owner approval). Gates: hierarchy per docs/design-system.md; shadcn components and tokens only; real data wiring; keyboard-only operability; accessible names, focus and validation (never colour alone); zero serious or critical axe findings on audited routes; loading, teaching-empty, error with retry and reference id, forbidden and success states; zero console and hydration errors; en/hi keys; npm run lint:tokens zero in touched files; measured latency where performance is a deliverable. 'Components installed' or 'looks better' is never completion.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

### V9-9D - Fixed assets, TDS and TCS hooks

Run # 43 · branch `v9-9d-assets-tds` · complexity L · use your strongest model for this session

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-9D - Fixed assets, TDS and TCS hooks
   BRANCH: v9-9d-assets-tds   |   Phase group: G9   |   Complexity: L   |   Use your strongest model for this session.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-8B. Owner-only follow-up (not a blocker to safe engineering progress): CA supplies sections, rates and depreciation policy.
- V9-8B merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Add the fixed-asset register and TDS/TCS hooks without inventing statutory rates.
Expected result (deliverables): asset register, depreciation methods posting through documents/kernel, TDS/TCS section tables with citations, deduction hooks on documents
Gate summary: depreciation reproduces hand-derived fixtures; TDS/TCS rows exist only with citations and are production disabled

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- documents

5. ORDERED IMPLEMENTATION TASKS
1. Asset pages with schedule tree; hooks computing deduction from data rows; reports.
2. Asset register tree (class, asset), purchase through bills, depreciation methods (straight line and written down value as configurable methods) with a schedule view and monthly or annual posting through documents and the kernel, disposal with gain or loss.
3. TDS and TCS: section master with citation columns, party PAN and category flags, deduction on bills and payments computed from data rows, challan tracking placeholder, certificate data export; all rows prod_enabled false until the CA supplies them.

6. DO NOT CHANGE IN THIS SESSION
- Kernel.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- Sections and rates are supplied by the CA.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Fixture tests.
- Depreciation fixtures derived by hand; deduction threshold boundary tests.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- Production disabled.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run test:db   (LOCAL_DOCKER)
- npm run lint:tokens
- npm run build
- npm run test:e2e   (LOCAL_DOCKER, includes axe)
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- DB BLOCK: tenant tables have company_id NOT NULL, RLS enabled and FORCED, composite FKs and policies with cross-tenant tests; SQL migration replayable from empty on LOCAL_DOCKER; Drizzle schema matches the SQL (drift check); non-ORM objects listed in docs/raw-sql-objects.md; runtime role app_runtime is NOBYPASSRLS; migrate SUPABASE_DEV only via db:migrate:dev after Docker is green; never production.
- PROFESSIONAL-REVIEW BLOCK: statutory rules (rates, sections, thresholds, schema versions, e-invoice and e-way applicability, invoice-number rules, report layouts) are cited, effective-dated data rows, production-disabled until CA/CMA review; ambiguous cases return UNRESOLVED; record each item in docs/ca-signoff.md as PENDING; never write 'CA-approved'.
- UI BLOCK: inspect the named screens in a real browser (Playwright) at 1440, 768 and 390 px and attach screenshot paths (store under test-results or docs/v9/evidence only if small; no binaries committed without owner approval). Gates: hierarchy per docs/design-system.md; shadcn components and tokens only; real data wiring; keyboard-only operability; accessible names, focus and validation (never colour alone); zero serious or critical axe findings on audited routes; loading, teaching-empty, error with retry and reference id, forbidden and success states; zero console and hydration errors; en/hi keys; npm run lint:tokens zero in touched files; measured latency where performance is a deliverable. 'Components installed' or 'looks better' is never completion.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

## Phase group 10 - Switch-over from Tally, Busy, Vyapar and spreadsheets

### V9-10A - Tally vouchers through the kernel

Run # 44 · branch `v9-10a-tally-vouchers` · complexity XL · use your strongest model for this session

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-10A - Tally vouchers through the kernel
   BRANCH: v9-10a-tally-vouchers   |   Phase group: G10   |   Complexity: XL   |   Use your strongest model for this session.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-3C, V9-2D, V9-8B. Owner-only follow-up (not a blocker to safe engineering progress): Owner/CA supply or approve three anonymised Tally exports and the voucher-type mapping.
- V9-3C merged or on the same branch lineage; verify its key deliverable exists with a command.
- V9-2D merged or on the same branch lineage; verify its key deliverable exists with a command.
- V9-8B merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Import supported Tally vouchers through the authorized kernel path as import-posted vouchers with source identity and zero duplicates on re-import.
Expected result (deliverables): voucher normalization and mapping, kernel import entry point carrying source_guid, idempotent resumable voucher stage, unmapped queue
Gate summary: each fixture imported twice yields zero duplicates; kill-and-resume equals an uninterrupted run; unsupported vouchers appear in the unmapped queue

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- docs/v9/tally-import-spec.md (write first from three anonymised fixtures)
- migration engine
- voucher-type mapping table

5. ORDERED IMPLEMENTATION TASKS
1. Write the spec first: voucher types, ledger entries, inventory entries, bill allocations, GST details, tax ledgers, narration, cost centres (unsupported listed), dates, numbering; mapping to kernel types as data approved by the owner/CA.
2. Implement normalization (amounts as decimal strings, signs, Dr/Cr), mapping, and the kernel import entry that preserves original number and date as reference while allocating internal numbering by policy.
3. Anything ambiguous goes to the unmapped queue with a reason, never guessed.
4. Handle Tally specifics through the spec: ledger entries with IsDeemedPositive, inventory entries with units and rates, bill allocations, GST ledgers, cost centres (unsupported listed), narration, voucher numbering and dates, cancelled and optional vouchers, voucher types custom-named from a parent type.
5. Imports respect period locks and the migration window; imported vouchers carry an 'imported' flag and source key visible on the detail page.

6. DO NOT CHANGE IN THIS SESSION
- Kernel invariants; period locks apply to imports unless the owner opens a migration window through a documented action.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- Vouchers only via the kernel.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Fixture re-import tests, kill-and-resume tests, mapping tests, property tests on totals.
- Property test: imported trial balance equals source trial balance by ledger for every fixture.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- Trial balance of imported fixtures equals the fixture's independent totals or exceptions are listed.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run test:db   (LOCAL_DOCKER)
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- DB BLOCK: tenant tables have company_id NOT NULL, RLS enabled and FORCED, composite FKs and policies with cross-tenant tests; SQL migration replayable from empty on LOCAL_DOCKER; Drizzle schema matches the SQL (drift check); non-ORM objects listed in docs/raw-sql-objects.md; runtime role app_runtime is NOBYPASSRLS; migrate SUPABASE_DEV only via db:migrate:dev after Docker is green; never production.
- KERNEL BLOCK: only packages/core kernel writes vouchers and lines; run property tests (fast-check) for balance, immutability, reversal and conversion; run concurrency tests on LOCAL_DOCKER; numbering is gap-free per series; projections are rebuildable with drift tests; tests run under TZ=Asia/Kolkata and UTC; performance numbers are measured, never asserted.
- MIGRATION BLOCK: imports are staged, idempotent on (company_id, source_system, source_key), resumable and never drop records silently: every rejected record has a reason code visible in the quarantine list. Vouchers enter only through the kernel import entry point. Use synthetic or anonymised fixtures; real customer data never enters the repo, logs or reports. Undocumented opening-balance policy: show 'pending', do not import. Supported source versions are exactly those with fixtures. Uploaded files live in private storage with signed URLs and a retention rule.
- PROFESSIONAL-REVIEW BLOCK: statutory rules (rates, sections, thresholds, schema versions, e-invoice and e-way applicability, invoice-number rules, report layouts) are cited, effective-dated data rows, production-disabled until CA/CMA review; ambiguous cases return UNRESOLVED; record each item in docs/ca-signoff.md as PENDING; never write 'CA-approved'.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

### V9-10B - Tally stock, bill-wise outstanding and opening balances

Run # 45 · branch `v9-10b-tally-stock-billwise` · complexity XL · use your strongest model for this session

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-10B - Tally stock, bill-wise outstanding and opening balances
   BRANCH: v9-10b-tally-stock-billwise   |   Phase group: G10   |   Complexity: XL   |   Use your strongest model for this session.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-10A, V9-8B. Owner-only follow-up (not a blocker to safe engineering progress): Valuation default and opening-balance policy confirmed.
- V9-10A merged or on the same branch lineage; verify its key deliverable exists with a command.
- V9-8B merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Import stock vouchers, godown movements, bill-wise outstanding and opening balances that reconcile with Tally.
Expected result (deliverables): stock import using unit conversions, bill-wise to allocations, opening balance import through the verified path, exceptions UI
Gate summary: stock summary and outstanding reports equal the fixtures' independent totals or list exceptions

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- V9-8B stock and allocations
- V9-2B compound units

5. ORDERED IMPLEMENTATION TASKS
1. Map Tally units and alternate units to conversions; import stock journals and godown transfers; import bill-wise references to allocations; opening balances only under the documented policy with a visible import certificate.
2. Import godowns, stock groups, items with alternate units and conversions, stock vouchers, batches where present, bill-wise references, and opening balances (only under the confirmed policy) with a certificate listing what was imported or deferred.
3. Exceptions UI as a DataTable with reason, source key and a fix-and-retry action.

6. DO NOT CHANGE IN THIS SESSION
- Kernel.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- Use weighted-average valuation as the documented A.14 default; queue review of the owner’s company-specific valuation policy before production use.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Reconciliation tests against fixture totals.
- Stock summary and outstanding reports equal fixture totals or every difference appears in the exceptions list.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- Exceptions are visible and exportable.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run test:db   (LOCAL_DOCKER)
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- DB BLOCK: tenant tables have company_id NOT NULL, RLS enabled and FORCED, composite FKs and policies with cross-tenant tests; SQL migration replayable from empty on LOCAL_DOCKER; Drizzle schema matches the SQL (drift check); non-ORM objects listed in docs/raw-sql-objects.md; runtime role app_runtime is NOBYPASSRLS; migrate SUPABASE_DEV only via db:migrate:dev after Docker is green; never production.
- KERNEL BLOCK: only packages/core kernel writes vouchers and lines; run property tests (fast-check) for balance, immutability, reversal and conversion; run concurrency tests on LOCAL_DOCKER; numbering is gap-free per series; projections are rebuildable with drift tests; tests run under TZ=Asia/Kolkata and UTC; performance numbers are measured, never asserted.
- MIGRATION BLOCK: imports are staged, idempotent on (company_id, source_system, source_key), resumable and never drop records silently: every rejected record has a reason code visible in the quarantine list. Vouchers enter only through the kernel import entry point. Use synthetic or anonymised fixtures; real customer data never enters the repo, logs or reports. Undocumented opening-balance policy: show 'pending', do not import. Supported source versions are exactly those with fixtures. Uploaded files live in private storage with signed URLs and a retention rule.
- PROFESSIONAL-REVIEW BLOCK: statutory rules (rates, sections, thresholds, schema versions, e-invoice and e-way applicability, invoice-number rules, report layouts) are cited, effective-dated data rows, production-disabled until CA/CMA review; ambiguous cases return UNRESOLVED; record each item in docs/ca-signoff.md as PENDING; never write 'CA-approved'.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

### V9-10C - Busy and Vyapar adapters

Run # 46 · branch `v9-10c-busy-vyapar` · complexity L · use your strongest model for this session

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-10C - Busy and Vyapar adapters
   BRANCH: v9-10c-busy-vyapar   |   Phase group: G10   |   Complexity: L   |   Use your strongest model for this session.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-3C, V9-8B. Owner-only follow-up (not a blocker to safe engineering progress): Anonymised sample exports from Busy and Vyapar (several versions if possible); confirm legal comfort with any backup-file parsing.
- V9-3C merged or on the same branch lineage; verify its key deliverable exists with a command.
- V9-8B merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Add Busy and Vyapar as migration adapters, starting from real anonymised exports so no format is assumed.
Expected result (deliverables): docs/v9/busy-vyapar-formats.md (discovered), adapters or Excel presets as far as fixtures exist, supported-version matrix
Gate summary: each supported export imports with zero silent drops and zero duplicates on re-import; unsupported exports are listed with reasons

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- owner-supplied exports from both products
- migration engine

5. ORDERED IMPLEMENTATION TASKS
1. Discovery first: document which export options each product offers (for example Excel or CSV reports, XML, backup files) from the samples; do not assume a format.
2. Where only spreadsheet exports exist, build presets on the Excel/CSV pipeline (V9-10D) instead of a bespoke parser.
3. Map parties, items, units, opening balances, sales and purchase documents and payments as far as the data allows; unmapped goes to quarantine with reasons.
4. Publish a supported-versions matrix for each product in the Migration Center, generated from fixtures present in the repo, not hand-typed.
5. Adapter tests run from fixtures alone; no network calls.

6. DO NOT CHANGE IN THIS SESSION
- Engine contract.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- No reverse engineering of proprietary backups without the owner's legal confirmation.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Fixture tests, re-import tests.
- Every adapter passes the shared engine contract suite (idempotency, resume, quarantine, lineage).

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- Support matrix published in the Migration Center.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run test:db   (LOCAL_DOCKER)
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- DB BLOCK: tenant tables have company_id NOT NULL, RLS enabled and FORCED, composite FKs and policies with cross-tenant tests; SQL migration replayable from empty on LOCAL_DOCKER; Drizzle schema matches the SQL (drift check); non-ORM objects listed in docs/raw-sql-objects.md; runtime role app_runtime is NOBYPASSRLS; migrate SUPABASE_DEV only via db:migrate:dev after Docker is green; never production.
- KERNEL BLOCK: only packages/core kernel writes vouchers and lines; run property tests (fast-check) for balance, immutability, reversal and conversion; run concurrency tests on LOCAL_DOCKER; numbering is gap-free per series; projections are rebuildable with drift tests; tests run under TZ=Asia/Kolkata and UTC; performance numbers are measured, never asserted.
- MIGRATION BLOCK: imports are staged, idempotent on (company_id, source_system, source_key), resumable and never drop records silently: every rejected record has a reason code visible in the quarantine list. Vouchers enter only through the kernel import entry point. Use synthetic or anonymised fixtures; real customer data never enters the repo, logs or reports. Undocumented opening-balance policy: show 'pending', do not import. Supported source versions are exactly those with fixtures. Uploaded files live in private storage with signed URLs and a retention rule.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

### V9-10D - Excel and CSV universal importer with competitor presets

Run # 47 · branch `v9-10d-excel-csv` · complexity L · use your strongest model for this session

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-10D - Excel and CSV universal importer with competitor presets
   BRANCH: v9-10d-excel-csv   |   Phase group: G10   |   Complexity: L   |   Use your strongest model for this session.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-3C, V9-6C. Owner-only follow-up (not a blocker to safe engineering progress): Sample exports for each preset.
- V9-3C merged or on the same branch lineage; verify its key deliverable exists with a command.
- V9-6C merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Provide a guided, template-driven import for masters and opening data from any spreadsheet, so a customer of any software can switch.
Expected result (deliverables): templates, parsers, column-mapping DataGrid with preview and validation, presets (for example Marg, Zoho Books, QuickBooks exports only where a fixture exists), saved mappings
Gate summary: re-import creates no duplicates; every rejected row has a reason; vouchers only via the kernel

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- migration engine
- DataGrid

5. ORDERED IMPLEMENTATION TASKS
1. Download templates; upload; auto-detect headers; map columns with fuzzy suggestions; row-level validation with inline fixes in the grid; dry-run summary before commit; saved mappings per source; large files processed in workers.
2. Templates for parties, items (with units and conversions), chart of accounts, opening balances, and opening outstanding invoices; CSV and XLSX both supported with encoding detection (UTF-8, Windows-1252) and Indian-format number parsing.
3. Large files stream into staging; progress and cancel supported; rejected rows downloadable as a corrected-ready file with a reason column.

6. DO NOT CHANGE IN THIS SESSION
- Kernel.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- File parsing in a sandboxed worker; reject macros and oversize files.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Parser fuzz tests, idempotency tests, Playwright mapping flow.
- Mixed-format number and date fixtures; zip-bomb and oversize rejection.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- Malicious files rejected.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run test:db   (LOCAL_DOCKER)
- npm run lint:tokens
- npm run build
- npm run test:e2e   (LOCAL_DOCKER, includes axe)
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- DB BLOCK: tenant tables have company_id NOT NULL, RLS enabled and FORCED, composite FKs and policies with cross-tenant tests; SQL migration replayable from empty on LOCAL_DOCKER; Drizzle schema matches the SQL (drift check); non-ORM objects listed in docs/raw-sql-objects.md; runtime role app_runtime is NOBYPASSRLS; migrate SUPABASE_DEV only via db:migrate:dev after Docker is green; never production.
- MIGRATION BLOCK: imports are staged, idempotent on (company_id, source_system, source_key), resumable and never drop records silently: every rejected record has a reason code visible in the quarantine list. Vouchers enter only through the kernel import entry point. Use synthetic or anonymised fixtures; real customer data never enters the repo, logs or reports. Undocumented opening-balance policy: show 'pending', do not import. Supported source versions are exactly those with fixtures. Uploaded files live in private storage with signed URLs and a retention rule.
- SECURITY BLOCK: authorization comes from the database (membership, isActive, company active, role), never from client-supplied ids or UI state; foreign and unknown company slugs behave identically; secrets only by env NAME; logs and reports contain no secrets or personal data; webhooks and workers verify signatures before parsing; no outbound HTTP to user-supplied hosts; third-party live credentials are never used by agents (sandbox or test only).
- UI BLOCK: inspect the named screens in a real browser (Playwright) at 1440, 768 and 390 px and attach screenshot paths (store under test-results or docs/v9/evidence only if small; no binaries committed without owner approval). Gates: hierarchy per docs/design-system.md; shadcn components and tokens only; real data wiring; keyboard-only operability; accessible names, focus and validation (never colour alone); zero serious or critical axe findings on audited routes; loading, teaching-empty, error with retry and reference id, forbidden and success states; zero console and hydration errors; en/hi keys; npm run lint:tokens zero in touched files; measured latency where performance is a deliverable. 'Components installed' or 'looks better' is never completion.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

### V9-10E - Migration Center v2: guided switch-over journeys

Run # 48 · branch `v9-10e-migration-center-v2` · complexity L · use your strongest model for this session

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-10E - Migration Center v2: guided switch-over journeys
   BRANCH: v9-10e-migration-center-v2   |   Phase group: G10   |   Complexity: L   |   Use your strongest model for this session.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-10B, V9-10C, V9-10D, V9-7A. Owner-only follow-up (not a blocker to safe engineering progress): Owner usability review with a real accountant.
- V9-10B merged or on the same branch lineage; verify its key deliverable exists with a command.
- V9-10C merged or on the same branch lineage; verify its key deliverable exists with a command.
- V9-10D merged or on the same branch lineage; verify its key deliverable exists with a command.
- V9-7A merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Turn the Migration Center into a guided 'switch to Indisoftpro' experience for every supported source, including parallel run.
Expected result (deliverables): source journeys with pre-flight checklist, export instructions with screenshots-as-text, supported-versions matrix, parallel-run mode, cutover checklist, support handoff
Gate summary: a new user can complete a Tally switch-over without support using only the guided flow on the fixture company

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- V9-7A
- adapters

5. ORDERED IMPLEMENTATION TASKS
1. Journey stepper per source with pre-flight, import, review, reconcile, go-live; parallel-run mode keeps imported books marked 'parallel' with daily tie-out against the old software's reports; cutover sets the books-start date and locks the imported period.
2. Journey pages are routes with progress saved per company; each step shows what is done, what is blocked and who must act (user, accountant, support).
3. Parallel-run dashboard compares imported and live balances per day against the source's reports uploaded by the user; discrepancies drill into vouchers.
4. Cutover action locks the imported period, sets the books-start date and records an audit entry.

6. DO NOT CHANGE IN THIS SESSION
- Engine.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- Honest labels for what is and is not supported.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Playwright journey tests.
- Cutover is blocked while open quarantine or reconciliation differences remain unless an Admin overrides with a reason.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- Owner usability review.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run test:db   (LOCAL_DOCKER)
- npm run lint:tokens
- npm run build
- npm run test:e2e   (LOCAL_DOCKER, includes axe)
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- MIGRATION BLOCK: imports are staged, idempotent on (company_id, source_system, source_key), resumable and never drop records silently: every rejected record has a reason code visible in the quarantine list. Vouchers enter only through the kernel import entry point. Use synthetic or anonymised fixtures; real customer data never enters the repo, logs or reports. Undocumented opening-balance policy: show 'pending', do not import. Supported source versions are exactly those with fixtures. Uploaded files live in private storage with signed URLs and a retention rule.
- UI BLOCK: inspect the named screens in a real browser (Playwright) at 1440, 768 and 390 px and attach screenshot paths (store under test-results or docs/v9/evidence only if small; no binaries committed without owner approval). Gates: hierarchy per docs/design-system.md; shadcn components and tokens only; real data wiring; keyboard-only operability; accessible names, focus and validation (never colour alone); zero serious or critical axe findings on audited routes; loading, teaching-empty, error with retry and reference id, forbidden and success states; zero console and hydration errors; en/hi keys; npm run lint:tokens zero in touched files; measured latency where performance is a deliverable. 'Components installed' or 'looks better' is never completion.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

### V9-10F - Reconciliation, certificate and cutover gates (MILESTONE)

Run # 49 · branch `v9-10f-reconcile` · complexity L · use your strongest model for this session

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-10F - Reconciliation, certificate and cutover gates ★
   BRANCH: v9-10f-reconcile   |   Phase group: G10   |   Complexity: L   |   Use your strongest model for this session.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-10E. Owner-only follow-up (not a blocker to safe engineering progress): Run fixtures and reconciliation locally now; real demo import and CA mapping review remain owner/professional actions before production use.
- V9-10E merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Deliver the reconciliation reports and final gates for the supported migration scope.
Expected result (deliverables): before and after screen and export (trial balance, stock, outstanding, GST totals), import certificate document, kill-and-resume proof, milestone gates
Gate summary: reconciliation report generated for each fixture; zero silent discards

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- all migration phases

5. ORDERED IMPLEMENTATION TASKS
1. Reconciliation as DataGrid trees with difference highlighting; certificate lists counts, exceptions and mapping versions; export to PDF and Excel.
2. Reconciliation reports compare source and target for trial balance, stock summary, outstanding and GST totals; differences are grouped by cause (mapping, rounding, unsupported voucher, missing master).
3. Certificate: counts, mapping versions, exceptions and timestamps, exported as PDF and Excel with no approval wording.
4. Kill-and-resume proof executed on the largest fixture; recorded in the report.

6. DO NOT CHANGE IN THIS SESSION
- Engine.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- Certificate wording avoids any CA-approved claim.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Reconciliation tests on all fixtures.
- Zero silent discards: source count equals imported plus quarantined plus skipped for every fixture.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- Run the report and reconciliation on synthetic demo-company fixtures in LOCAL_DOCKER. Queue a real demo-company report run on SUPABASE_DEV as an owner-only smoke test if needed.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run test:db   (LOCAL_DOCKER)
- npm run lint:tokens
- npm run build
- npm run test:e2e   (LOCAL_DOCKER, includes axe)
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- DB BLOCK: tenant tables have company_id NOT NULL, RLS enabled and FORCED, composite FKs and policies with cross-tenant tests; SQL migration replayable from empty on LOCAL_DOCKER; Drizzle schema matches the SQL (drift check); non-ORM objects listed in docs/raw-sql-objects.md; runtime role app_runtime is NOBYPASSRLS; migrate SUPABASE_DEV only via db:migrate:dev after Docker is green; never production.
- MIGRATION BLOCK: imports are staged, idempotent on (company_id, source_system, source_key), resumable and never drop records silently: every rejected record has a reason code visible in the quarantine list. Vouchers enter only through the kernel import entry point. Use synthetic or anonymised fixtures; real customer data never enters the repo, logs or reports. Undocumented opening-balance policy: show 'pending', do not import. Supported source versions are exactly those with fixtures. Uploaded files live in private storage with signed URLs and a retention rule.
- PROFESSIONAL-REVIEW BLOCK: statutory rules (rates, sections, thresholds, schema versions, e-invoice and e-way applicability, invoice-number rules, report layouts) are cited, effective-dated data rows, production-disabled until CA/CMA review; ambiguous cases return UNRESOLVED; record each item in docs/ca-signoff.md as PENDING; never write 'CA-approved'.
- UI BLOCK: inspect the named screens in a real browser (Playwright) at 1440, 768 and 390 px and attach screenshot paths (store under test-results or docs/v9/evidence only if small; no binaries committed without owner approval). Gates: hierarchy per docs/design-system.md; shadcn components and tokens only; real data wiring; keyboard-only operability; accessible names, focus and validation (never colour alone); zero serious or critical axe findings on audited routes; loading, teaching-empty, error with retry and reference id, forbidden and success states; zero console and hydration errors; en/hi keys; npm run lint:tokens zero in touched files; measured latency where performance is a deliverable. 'Components installed' or 'looks better' is never completion.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

## Phase group 11 - Reports and intelligent dashboard

### V9-11A - Reports center and accountant pack

Run # 50 · branch `v9-11a-reports` · complexity L · use your strongest model for this session

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-11A - Reports center and accountant pack
   BRANCH: v9-11a-reports   |   Phase group: G11   |   Complexity: L   |   Use your strongest model for this session.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-8B, V9-6C. Owner-only follow-up (not a blocker to safe engineering progress): CA review of report layouts.
- V9-8B merged or on the same branch lineage; verify its key deliverable exists with a command.
- V9-6C merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Build the reporting experience as tree-able spreadsheet reports with drill-down chains and accountant-oriented exports.
Expected result (deliverables): trial balance, ledger, day book, P&L, balance sheet, cash and bank book, outstanding aging, stock summary, GST summary, filter bar, drill chains, PDF and Excel export
Gate summary: every figure drills down to vouchers and ties out; exports equal on-screen numbers

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- DataGrid tree preset
- report functions

5. ORDERED IMPLEMENTATION TASKS
1. Reports as DataGrid trees (group colours by account nature, expand levels, subtotals); compare periods; saved report views; scheduled email of reports (later); statutory layout configurable as data.
2. Accountant pack: trial balance (grouped, ledger-wise), P&L and balance sheet in vertical format with configurable schedules, ledger statement, group summary, cash and bank book, day book, outstanding aging (0-30, 31-60, 61-90, 90+ configurable), stock summary, GST summary, party statements for sharing.
3. Every row drills: report to ledger to voucher to document; breadcrumbs of the drill path; back keeps filters.
4. Exports: Excel with formulas preserved where meaningful, PDF with company letterhead and FY.

6. DO NOT CHANGE IN THIS SESSION
- Kernel.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- Report numbers come only from report functions.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Tie-out tests, export equality tests.
- Report tie-out tests (P&L net equals balance sheet movement) and export equality tests.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- CA review of layouts before production.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run test:db   (LOCAL_DOCKER)
- npm run lint:tokens
- npm run build
- npm run test:e2e   (LOCAL_DOCKER, includes axe)
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- DB BLOCK: tenant tables have company_id NOT NULL, RLS enabled and FORCED, composite FKs and policies with cross-tenant tests; SQL migration replayable from empty on LOCAL_DOCKER; Drizzle schema matches the SQL (drift check); non-ORM objects listed in docs/raw-sql-objects.md; runtime role app_runtime is NOBYPASSRLS; migrate SUPABASE_DEV only via db:migrate:dev after Docker is green; never production.
- PROFESSIONAL-REVIEW BLOCK: statutory rules (rates, sections, thresholds, schema versions, e-invoice and e-way applicability, invoice-number rules, report layouts) are cited, effective-dated data rows, production-disabled until CA/CMA review; ambiguous cases return UNRESOLVED; record each item in docs/ca-signoff.md as PENDING; never write 'CA-approved'.
- UI BLOCK: inspect the named screens in a real browser (Playwright) at 1440, 768 and 390 px and attach screenshot paths (store under test-results or docs/v9/evidence only if small; no binaries committed without owner approval). Gates: hierarchy per docs/design-system.md; shadcn components and tokens only; real data wiring; keyboard-only operability; accessible names, focus and validation (never colour alone); zero serious or critical axe findings on audited routes; loading, teaching-empty, error with retry and reference id, forbidden and success states; zero console and hydration errors; en/hi keys; npm run lint:tokens zero in touched files; measured latency where performance is a deliverable. 'Components installed' or 'looks better' is never completion.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

### V9-11B - Dashboard v2, Today view and tasks

Run # 51 · branch `v9-11b-dashboard-v2` · complexity L · use your strongest model for this session

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-11B - Dashboard v2, Today view and tasks
   BRANCH: v9-11b-dashboard-v2   |   Phase group: G11   |   Complexity: L   |   Use your strongest model for this session.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-11A, V9-8F. Owner-only follow-up (not a blocker to safe engineering progress): none
- V9-11A merged or on the same branch lineage; verify its key deliverable exists with a command.
- V9-8F merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Extend the pilot dashboard with stock and expiry alerts, aging, tasks and a Today view.
Expected result (deliverables): stock and expiry widgets, receivables aging, Today view, task list, widget visibility per user
Gate summary: widgets appear only when their data exists; preferences persist per user

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- V9-7B

5. ORDERED IMPLEMENTATION TASKS
1. Today view: due today, overdue, bank items to reconcile, drafts to review, IRNs pending; tasks assignable to team members.
2. Widgets added to the board: stock below reorder, expiring batches, aging buckets, top overdue parties, bank balance versus book balance, e-invoice pending, GST due dates.
3. Today view: due today, overdue, drafts to review, pending IRNs, bank items to reconcile, tasks assigned to me; tasks are simple records with due date, assignee and link to the object.

6. DO NOT CHANGE IN THIS SESSION
- Pilot layout system.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- Honest empty states.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Persistence and data-presence tests.
- Widgets whose feature is not enabled for the company do not render.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- Owner review.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run test:db   (LOCAL_DOCKER)
- npm run lint:tokens
- npm run build
- npm run test:e2e   (LOCAL_DOCKER, includes axe)
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- DB BLOCK: tenant tables have company_id NOT NULL, RLS enabled and FORCED, composite FKs and policies with cross-tenant tests; SQL migration replayable from empty on LOCAL_DOCKER; Drizzle schema matches the SQL (drift check); non-ORM objects listed in docs/raw-sql-objects.md; runtime role app_runtime is NOBYPASSRLS; migrate SUPABASE_DEV only via db:migrate:dev after Docker is green; never production.
- UI BLOCK: inspect the named screens in a real browser (Playwright) at 1440, 768 and 390 px and attach screenshot paths (store under test-results or docs/v9/evidence only if small; no binaries committed without owner approval). Gates: hierarchy per docs/design-system.md; shadcn components and tokens only; real data wiring; keyboard-only operability; accessible names, focus and validation (never colour alone); zero serious or critical axe findings on audited routes; loading, teaching-empty, error with retry and reference id, forbidden and success states; zero console and hydration errors; en/hi keys; npm run lint:tokens zero in touched files; measured latency where performance is a deliverable. 'Components installed' or 'looks better' is never completion.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

### V9-11C - Named report registry and explain-this-number contract

Run # 52 · branch `v9-11c-report-registry` · complexity M · standard model is sufficient

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-11C - Named report registry and explain-this-number contract
   BRANCH: v9-11c-report-registry   |   Phase group: G11   |   Complexity: M   |   Standard model is sufficient.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-11A. Owner-only follow-up (not a blocker to safe engineering progress): none
- V9-11A merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Create the typed registry of named, tested read-only report functions that the assistant and explain-number features will call.
Expected result (deliverables): packages/core/reports/registry (name, Zod params, description, result schema, drilldown), report-call audit
Gate summary: every function has validation, authorization and a golden test; results carry report name, period, filters and drilldown reference

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- report functions

5. ORDERED IMPLEMENTATION TASKS
1. Registry covers sales, purchases, receivables, payables, cash, stock, GST, P&L and balance sheet queries.
2. Registry entries carry: name, description, Zod params, Zod result, required permission, entitlement, drill-down builder and cache tag; the registry is the only data source for Indi's Ask mode and for 'explain this number'.
3. 'Explain this number' contract: given a report, filters and a value, return the contributing groups and top vouchers with links, computed by registry functions, never by free text.

6. DO NOT CHANGE IN THIS SESSION
- Reports.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- Read-only; no free-form queries.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Golden tests per function.
- Registry completeness test: every report page uses a registry function; unauthorised calls are rejected.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- Audit record per call.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run test:db   (LOCAL_DOCKER)
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- DB BLOCK: tenant tables have company_id NOT NULL, RLS enabled and FORCED, composite FKs and policies with cross-tenant tests; SQL migration replayable from empty on LOCAL_DOCKER; Drizzle schema matches the SQL (drift check); non-ORM objects listed in docs/raw-sql-objects.md; runtime role app_runtime is NOBYPASSRLS; migrate SUPABASE_DEV only via db:migrate:dev after Docker is green; never production.
- KERNEL BLOCK: only packages/core kernel writes vouchers and lines; run property tests (fast-check) for balance, immutability, reversal and conversion; run concurrency tests on LOCAL_DOCKER; numbering is gap-free per series; projections are rebuildable with drift tests; tests run under TZ=Asia/Kolkata and UTC; performance numbers are measured, never asserted.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

## Phase group 12 - SaaS: entitlements, usage, Cashfree

### V9-12A - Entitlements, plan limits and usage metering

Run # 53 · branch `v9-12a-entitlements` · complexity L · use your strongest model for this session

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-12A - Entitlements, plan limits and usage metering
   BRANCH: v9-12a-entitlements   |   Phase group: G12   |   Complexity: L   |   Use your strongest model for this session.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-8B. Owner-only follow-up (not a blocker to safe engineering progress): Owner defines plan names, limits and grace period.
- V9-8B merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Enforce plans and limits on the server for every entitled action and meter usage per company.
Expected result (deliverables): plan, subscription, entitlement and usage_event tables, requireEntitlement() in defineAction/defineRoute, limits (companies, users, accountant seats, invoice volume, storage, AI usage, e-invoice volume), grace logic, usage screen
Gate summary: every entitled action is denied server-side when the plan forbids it, even if the UI is bypassed; counters equal event sums

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- defineAction/defineRoute
- nav registry entitlement flags

5. ORDERED IMPLEMENTATION TASKS
1. Placeholder plans, none production-enabled; upgrade prompts in the UI that explain the limit and link to billing; quota exhaustion blocks the next action with a clear message.
2. Plan model, subscription state, per-feature entitlements and numeric limits; requireEntitlement() integrated with defineAction and defineRoute and mirrored to the nav registry and UI as capability flags.
3. Usage metering: usage_event append-only table and aggregated counters (invoices per month, storage, AI requests and tokens, e-invoice calls, import rows), quota checks before the action, and a Usage page with plain explanations and reset dates.
4. Grace period and downgrade rules: read-only mode when a plan lapses beyond grace; data export always allowed.

6. DO NOT CHANGE IN THIS SESSION
- Kernel.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- Entitlements are server-side only.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Bypass tests, counter tests.
- Downgrade over limits keeps data readable and blocks new creation; counters equal event sums.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- Usage page matches events.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run test:db   (LOCAL_DOCKER)
- npm run lint:tokens
- npm run build
- npm run test:e2e   (LOCAL_DOCKER, includes axe)
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- DB BLOCK: tenant tables have company_id NOT NULL, RLS enabled and FORCED, composite FKs and policies with cross-tenant tests; SQL migration replayable from empty on LOCAL_DOCKER; Drizzle schema matches the SQL (drift check); non-ORM objects listed in docs/raw-sql-objects.md; runtime role app_runtime is NOBYPASSRLS; migrate SUPABASE_DEV only via db:migrate:dev after Docker is green; never production.
- SECURITY BLOCK: authorization comes from the database (membership, isActive, company active, role), never from client-supplied ids or UI state; foreign and unknown company slugs behave identically; secrets only by env NAME; logs and reports contain no secrets or personal data; webhooks and workers verify signatures before parsing; no outbound HTTP to user-supplied hosts; third-party live credentials are never used by agents (sandbox or test only).
- UI BLOCK: inspect the named screens in a real browser (Playwright) at 1440, 768 and 390 px and attach screenshot paths (store under test-results or docs/v9/evidence only if small; no binaries committed without owner approval). Gates: hierarchy per docs/design-system.md; shadcn components and tokens only; real data wiring; keyboard-only operability; accessible names, focus and validation (never colour alone); zero serious or critical axe findings on audited routes; loading, teaching-empty, error with retry and reference id, forbidden and success states; zero console and hydration errors; en/hi keys; npm run lint:tokens zero in touched files; measured latency where performance is a deliverable. 'Components installed' or 'looks better' is never completion.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

### V9-12B - Cashfree subscriptions (MILESTONE)

Run # 54 · branch `v9-12b-cashfree` · complexity L · use your strongest model for this session

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-12B - Cashfree subscriptions ★
   BRANCH: v9-12b-cashfree   |   Phase group: G12   |   Complexity: L   |   Use your strongest model for this session.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-12A. Owner-only follow-up (not a blocker to safe engineering progress): Build and test against Cashfree sandbox/mock fixtures; private TEST credentials and live sandbox smoke test remain owner-only actions.
- V9-12A merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Implement Cashfree subscriptions with secure idempotent webhooks, sandbox only.
Expected result (deliverables): checkout and subscription creation, signed webhook handler, billing history, failed-renewal grace flow, billing pages
Gate summary: replayed or forged webhooks cause no state change; transitions follow a documented state machine

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- entitlements

5. ORDERED IMPLEMENTATION TASKS
1. Subscription state machine doc; webhook signature verification before parsing; billing UI with invoices; dunning emails through Resend.
2. Cashfree subscription creation, status sync, webhook endpoint verifying the signature before parsing, idempotent event handling keyed by event id, billing history page with downloadable invoices (GST invoice for the subscription itself is an owner/CA decision).
3. Failed-renewal flow: retry schedule, in-app banner, grace, then read-only; all emails through Resend with templates owned by the owner.

6. DO NOT CHANGE IN THIS SESSION
- Entitlement checks.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- Test credentials only.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Webhook replay and forgery tests.
- Replayed, reordered and forged webhooks leave state unchanged or converge to the correct state.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- State machine tests.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run test:db   (LOCAL_DOCKER)
- npm run lint:tokens
- npm run build
- npm run test:e2e   (LOCAL_DOCKER, includes axe)
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- DB BLOCK: tenant tables have company_id NOT NULL, RLS enabled and FORCED, composite FKs and policies with cross-tenant tests; SQL migration replayable from empty on LOCAL_DOCKER; Drizzle schema matches the SQL (drift check); non-ORM objects listed in docs/raw-sql-objects.md; runtime role app_runtime is NOBYPASSRLS; migrate SUPABASE_DEV only via db:migrate:dev after Docker is green; never production.
- SECURITY BLOCK: authorization comes from the database (membership, isActive, company active, role), never from client-supplied ids or UI state; foreign and unknown company slugs behave identically; secrets only by env NAME; logs and reports contain no secrets or personal data; webhooks and workers verify signatures before parsing; no outbound HTTP to user-supplied hosts; third-party live credentials are never used by agents (sandbox or test only).
- UI BLOCK: inspect the named screens in a real browser (Playwright) at 1440, 768 and 390 px and attach screenshot paths (store under test-results or docs/v9/evidence only if small; no binaries committed without owner approval). Gates: hierarchy per docs/design-system.md; shadcn components and tokens only; real data wiring; keyboard-only operability; accessible names, focus and validation (never colour alone); zero serious or critical axe findings on audited routes; loading, teaching-empty, error with retry and reference id, forbidden and success states; zero console and hydration errors; en/hi keys; npm run lint:tokens zero in touched files; measured latency where performance is a deliverable. 'Components installed' or 'looks better' is never completion.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

## Phase group 13 - AI, Indi assistant and automation

### V9-13A - AI foundation: provider, redaction, consent, quotas, evaluation

Run # 55 · branch `v9-13a-ai-foundation` · complexity XL · use your strongest model for this session

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-13A - AI foundation: provider, redaction, consent, quotas, evaluation
   BRANCH: v9-13a-ai-foundation   |   Phase group: G13   |   Complexity: XL   |   Use your strongest model for this session.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-12A, V9-11C. Owner-only follow-up (not a blocker to safe engineering progress): Owner approves AI provider, data-processing terms and consent text, and supplies the provider key privately.
- V9-12A merged or on the same branch lineage; verify its key deliverable exists with a command.
- V9-11C merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Build the safe AI layer every AI feature uses, with the architectural boundary enforced by tests.
Expected result (deliverables): AiProvider abstraction (Gemini adapter via the Vercel AI SDK after verifying it is installable and compatible), redaction pipeline, consent record, quota enforcement, structured output with Zod, evaluation harness, cost and latency logging, boundary test
Gate summary: no import path from AI or automation modules to kernel or document writers; AI-off mode keeps the product usable; injection corpus fails closed

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- entitlements and usage
- report registry

5. ORDERED IMPLEMENTATION TASKS
1. Provider interface, model routing, timeouts and fallbacks; redaction of personal and financial identifiers before any call; per-company consent with versioned text; quota and cost caps; structured outputs validated by Zod; eval datasets and a harness that blocks regressions; injection corpus; logs without prompts containing customer data.
2. Consent screen text is versioned data; consent is per company and revocable; revocation stops AI calls immediately.
3. Evaluation harness runs a labelled set per feature (Ask, Help, drafts, autofill, scan) on every change to prompts or models and blocks merge when scores drop below the recorded baseline.
4. Prompt-injection corpus includes data-borne attacks inside party names, narration and uploaded documents.

6. DO NOT CHANGE IN THIS SESSION
- Kernel and documents.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- AI produces drafts only.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Boundary test, redaction tests, injection corpus, quota tests.
- Provider outage degrades to AI-off behaviour without errors in the UI.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- Provider key supplied privately; AI off by default.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run test:db   (LOCAL_DOCKER)
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- DB BLOCK: tenant tables have company_id NOT NULL, RLS enabled and FORCED, composite FKs and policies with cross-tenant tests; SQL migration replayable from empty on LOCAL_DOCKER; Drizzle schema matches the SQL (drift check); non-ORM objects listed in docs/raw-sql-objects.md; runtime role app_runtime is NOBYPASSRLS; migrate SUPABASE_DEV only via db:migrate:dev after Docker is green; never production.
- AI BLOCK: drafts only; the boundary test forbids imports from packages/ai or core automation into kernel or document writers; redact before any provider call; check consent and quota; validate outputs with Zod; no model-generated SQL; injection corpus must fail closed; AI-off mode keeps the product usable; log cost and latency without customer data; evaluation datasets are labelled and anonymised.
- SECURITY BLOCK: authorization comes from the database (membership, isActive, company active, role), never from client-supplied ids or UI state; foreign and unknown company slugs behave identically; secrets only by env NAME; logs and reports contain no secrets or personal data; webhooks and workers verify signatures before parsing; no outbound HTTP to user-supplied hosts; third-party live credentials are never used by agents (sandbox or test only).

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

### V9-13B - Indi: the NLP helper agent

Run # 56 · branch `v9-13b-indi-assistant` · complexity XL · use your strongest model for this session

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-13B - Indi: the NLP helper agent
   BRANCH: v9-13b-indi-assistant   |   Phase group: G13   |   Complexity: XL   |   Use your strongest model for this session.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-13A, V9-11C, V9-4C. Owner-only follow-up (not a blocker to safe engineering progress): Owner approves retention period and privacy copy.
- V9-13A merged or on the same branch lineage; verify its key deliverable exists with a command.
- V9-11C merged or on the same branch lineage; verify its key deliverable exists with a command.
- V9-4C merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Build Indi, a docked assistant that answers questions about the user's business, helps with the software, and prepares work, in English, Hindi and Hinglish.
Expected result (deliverables): IndiDock (side panel on desktop, bottom drawer on mobile, toggle and shortcut), conversation store with retention, tool registry over the report registry, help knowledge base with citations, context chips, answer envelope with drill-down links, feedback
Gate summary: numeric answers equal registry results exactly; help answers cite a help article or say they cannot find one; writes are refused

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- report registry
- in-app help content (to be written as versioned docs)
- V9-4C dock slot

5. ORDERED IMPLEMENTATION TASKS
1. Three modes: Ask (business questions through the typed report registry: 'who owes me the most', 'GST payable this month', 'top 5 items by margin'), Help (retrieval over versioned help articles and UI route metadata: 'how do I add a godown', 'how do I import from Tally' with a link or a guided highlight), Do (create a draft or open a prefilled form via the NLP draft service in V9-13D; never posts).
2. Context awareness: the dock receives the current route, filters and selected record as context chips the user can remove; 'Ask Indi about this' from any chart, card or table cell.
3. Answer envelope: text, number chips with report, period, filters and a drill-down link; suggested follow-ups; thumbs feedback.
4. Help corpus: markdown articles in the repo, indexed for retrieval (keyword first; embeddings only if an ADR shows need); answers must quote no more than a short snippet and link to the article.
5. Safety: tools are read-only and typed; refuse writes and out-of-scope requests; injection corpus from V9-13A; conversation retention per owner policy; usage metered per V9-12A.
6. Dock UX: opens on shortcut or button, remembers width and state, keeps the conversation per company and user, supports voice-to-text via the browser's speech input where available (progressive enhancement only), and keyboard-reachable everywhere.
7. Starter prompts adapt to page and data ('Why did expenses rise this month?' on the P&L), and 'Ask Indi about this' pre-fills the context chip.

6. DO NOT CHANGE IN THIS SESSION
- Kernel.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- No free-form SQL; no posting.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Golden question set with expected registry calls, numeric exactness tests, refusal tests, help-citation tests, injection tests, Playwright dock flows at 1440 and 390 px.
- Hinglish golden set ('is mahine ka GST kitna bana?') maps to the correct registry call.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- AI-off mode hides the dock gracefully.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run lint:tokens
- npm run build
- npm run test:e2e   (LOCAL_DOCKER, includes axe)
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- AI BLOCK: drafts only; the boundary test forbids imports from packages/ai or core automation into kernel or document writers; redact before any provider call; check consent and quota; validate outputs with Zod; no model-generated SQL; injection corpus must fail closed; AI-off mode keeps the product usable; log cost and latency without customer data; evaluation datasets are labelled and anonymised.
- SECURITY BLOCK: authorization comes from the database (membership, isActive, company active, role), never from client-supplied ids or UI state; foreign and unknown company slugs behave identically; secrets only by env NAME; logs and reports contain no secrets or personal data; webhooks and workers verify signatures before parsing; no outbound HTTP to user-supplied hosts; third-party live credentials are never used by agents (sandbox or test only).
- UI BLOCK: inspect the named screens in a real browser (Playwright) at 1440, 768 and 390 px and attach screenshot paths (store under test-results or docs/v9/evidence only if small; no binaries committed without owner approval). Gates: hierarchy per docs/design-system.md; shadcn components and tokens only; real data wiring; keyboard-only operability; accessible names, focus and validation (never colour alone); zero serious or critical axe findings on audited routes; loading, teaching-empty, error with retry and reference id, forbidden and success states; zero console and hydration errors; en/hi keys; npm run lint:tokens zero in touched files; measured latency where performance is a deliverable. 'Components installed' or 'looks better' is never completion.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

### V9-13C - AI-assisted autofill and categorization

Run # 57 · branch `v9-13c-ai-autofill` · complexity L · use your strongest model for this session

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-13C - AI-assisted autofill and categorization
   BRANCH: v9-13c-ai-autofill   |   Phase group: G13   |   Complexity: L   |   Use your strongest model for this session.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-13A, V9-5C, V9-8A. Owner-only follow-up (not a blocker to safe engineering progress): none
- V9-13A merged or on the same branch lineage; verify its key deliverable exists with a command.
- V9-5C merged or on the same branch lineage; verify its key deliverable exists with a command.
- V9-8A merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Extend deterministic autofill with bounded AI help: resolve existing matches first, then validated reference data, then ranked suggestions, always user-confirmed.
Expected result (deliverables): suggestion service for item and party fields, HSN/SAC candidates, ledger categorization, confidence and source display, correction capture
Gate summary: suggested HSN/SAC values are accepted only if they exist in validated reference data with a citation

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- autofill engine
- tax data

5. ORDERED IMPLEMENTATION TASKS
1. AI ranks only server-supplied candidates; ambiguous cases ask a question; corrections stored as preferences, never as tax rules.
2. Suggestions for: HSN or SAC from item name (candidates only from the validated reference table), unit and tax defaults, party type, ledger group for new accounts, duplicate detection hints.
3. Capture accepted and rejected suggestions as per-company preferences used for ranking only.

6. DO NOT CHANGE IN THIS SESSION
- Tax rules.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- AI never writes tax data.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Eval set, citation checks.
- A suggestion not present in the reference table is dropped, never shown.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- Provenance chips show AI source.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run lint:tokens
- npm run build
- npm run test:e2e   (LOCAL_DOCKER, includes axe)
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- AI BLOCK: drafts only; the boundary test forbids imports from packages/ai or core automation into kernel or document writers; redact before any provider call; check consent and quota; validate outputs with Zod; no model-generated SQL; injection corpus must fail closed; AI-off mode keeps the product usable; log cost and latency without customer data; evaluation datasets are labelled and anonymised.
- UI BLOCK: inspect the named screens in a real browser (Playwright) at 1440, 768 and 390 px and attach screenshot paths (store under test-results or docs/v9/evidence only if small; no binaries committed without owner approval). Gates: hierarchy per docs/design-system.md; shadcn components and tokens only; real data wiring; keyboard-only operability; accessible names, focus and validation (never colour alone); zero serious or critical axe findings on audited routes; loading, teaching-empty, error with retry and reference id, forbidden and success states; zero console and hydration errors; en/hi keys; npm run lint:tokens zero in touched files; measured latency where performance is a deliverable. 'Components installed' or 'looks better' is never completion.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

### V9-13D - Natural-language voucher drafts

Run # 58 · branch `v9-13d-nlp-drafts` · complexity L · use your strongest model for this session

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-13D - Natural-language voucher drafts
   BRANCH: v9-13d-nlp-drafts   |   Phase group: G13   |   Complexity: L   |   Use your strongest model for this session.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-13A, V9-8C, V9-7D. Owner-only follow-up (not a blocker to safe engineering progress): none
- V9-13A merged or on the same branch lineage; verify its key deliverable exists with a command.
- V9-8C merged or on the same branch lineage; verify its key deliverable exists with a command.
- V9-7D merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Turn commands in English, Hindi and Hinglish into validated prefilled drafts, never posted transactions.
Expected result (deliverables): command parser to a typed intent schema, draft creation or prefilled-form navigation, party and item resolution through search, review screen
Gate summary: every command yields a draft or a clarification, never a posted voucher

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- document drafts
- EntityCombobox search

5. ORDERED IMPLEMENTATION TASKS
1. Examples: 'invoice Sharma Traders 10 boxes cement at 380' opens a prefilled invoice page; ambiguity prompts a choice.
2. Intents: sales invoice, purchase bill, receipt, payment, expense, journal, reminder, quotation; slots: party, items with quantity and rate, dates, mode, amount, narration; resolution by deterministic search first, then AI ranking among candidates.
3. Output is a typed draft or a navigation to the prefilled page; the draft opens in the normal full-page form for review.

6. DO NOT CHANGE IN THIS SESSION
- Posting.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- Boundary test applies.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Multilingual golden set.
- Mixed-language and ambiguous-name golden tests; no path writes a posted voucher (boundary test).

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- Clarification flow tested.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run lint:tokens
- npm run build
- npm run test:e2e   (LOCAL_DOCKER, includes axe)
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- AI BLOCK: drafts only; the boundary test forbids imports from packages/ai or core automation into kernel or document writers; redact before any provider call; check consent and quota; validate outputs with Zod; no model-generated SQL; injection corpus must fail closed; AI-off mode keeps the product usable; log cost and latency without customer data; evaluation datasets are labelled and anonymised.
- SECURITY BLOCK: authorization comes from the database (membership, isActive, company active, role), never from client-supplied ids or UI state; foreign and unknown company slugs behave identically; secrets only by env NAME; logs and reports contain no secrets or personal data; webhooks and workers verify signatures before parsing; no outbound HTTP to user-supplied hosts; third-party live credentials are never used by agents (sandbox or test only).
- UI BLOCK: inspect the named screens in a real browser (Playwright) at 1440, 768 and 390 px and attach screenshot paths (store under test-results or docs/v9/evidence only if small; no binaries committed without owner approval). Gates: hierarchy per docs/design-system.md; shadcn components and tokens only; real data wiring; keyboard-only operability; accessible names, focus and validation (never colour alone); zero serious or critical axe findings on audited routes; loading, teaching-empty, error with retry and reference id, forbidden and success states; zero console and hydration errors; en/hi keys; npm run lint:tokens zero in touched files; measured latency where performance is a deliverable. 'Components installed' or 'looks better' is never completion.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

### V9-13E - Scan-to-draft for bills and receipts

Run # 59 · branch `v9-13e-scan` · complexity L · use your strongest model for this session

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-13E - Scan-to-draft for bills and receipts
   BRANCH: v9-13e-scan   |   Phase group: G13   |   Complexity: L   |   Use your strongest model for this session.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-13A, V9-8B. Owner-only follow-up (not a blocker to safe engineering progress): Labelled anonymised sample documents.
- V9-13A merged or on the same branch lineage; verify its key deliverable exists with a command.
- V9-8B merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Extract bill and receipt data from images or PDFs into draft documents with a human review screen.
Expected result (deliverables): private upload, extraction through the provider with strict Zod, draft bill creation with confidence flags, duplicate-bill detection, review UI
Gate summary: malicious files rejected; extraction scores reported on a labelled fixture set

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- private storage

5. ORDERED IMPLEMENTATION TASKS
1. Side-by-side review: document image and extracted fields with low-confidence highlights; accept creates a draft only.
2. Upload pipeline: type and size validation, malware scanning hook, private storage with signed URLs, extraction through the provider with Zod, GSTIN and total cross-checks against arithmetic and the tax resolver, duplicate-bill detection by supplier, number and amount.
3. Review screen shows the source image beside the draft fields with low-confidence highlights; accept creates a draft bill or expense.

6. DO NOT CHANGE IN THIS SESSION
- Posting.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- Files in private storage with signed URLs.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Fixture scoring, malicious file tests.
- Labelled fixture scoring (field-level accuracy) reported.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- Draft-only boundary passes.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run lint:tokens
- npm run build
- npm run test:e2e   (LOCAL_DOCKER, includes axe)
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- AI BLOCK: drafts only; the boundary test forbids imports from packages/ai or core automation into kernel or document writers; redact before any provider call; check consent and quota; validate outputs with Zod; no model-generated SQL; injection corpus must fail closed; AI-off mode keeps the product usable; log cost and latency without customer data; evaluation datasets are labelled and anonymised.
- SECURITY BLOCK: authorization comes from the database (membership, isActive, company active, role), never from client-supplied ids or UI state; foreign and unknown company slugs behave identically; secrets only by env NAME; logs and reports contain no secrets or personal data; webhooks and workers verify signatures before parsing; no outbound HTTP to user-supplied hosts; third-party live credentials are never used by agents (sandbox or test only).
- UI BLOCK: inspect the named screens in a real browser (Playwright) at 1440, 768 and 390 px and attach screenshot paths (store under test-results or docs/v9/evidence only if small; no binaries committed without owner approval). Gates: hierarchy per docs/design-system.md; shadcn components and tokens only; real data wiring; keyboard-only operability; accessible names, focus and validation (never colour alone); zero serious or critical axe findings on audited routes; loading, teaching-empty, error with retry and reference id, forbidden and success states; zero console and hydration errors; en/hi keys; npm run lint:tokens zero in touched files; measured latency where performance is a deliverable. 'Components installed' or 'looks better' is never completion.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

### V9-13F - Automation: reminders, anomalies, bank-match suggestions, cash-flow insight

Run # 60 · branch `v9-13f-automation` · complexity L · use your strongest model for this session

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-13F - Automation: reminders, anomalies, bank-match suggestions, cash-flow insight
   BRANCH: v9-13f-automation   |   Phase group: G13   |   Complexity: L   |   Use your strongest model for this session.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-13A, V9-8G, V9-8H. Owner-only follow-up (not a blocker to safe engineering progress): Owner approves reminder templates and channels (email first).
- V9-13A merged or on the same branch lineage; verify its key deliverable exists with a command.
- V9-8G merged or on the same branch lineage; verify its key deliverable exists with a command.
- V9-8H merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Add justified automations that prepare work for humans.
Expected result (deliverables): payment reminder schedules, anomaly rules and alerts, bank-match suggestion ranking, cash-flow summary, explain-this-number action
Gate summary: all automated actions are idempotent, audited and within quotas; nothing posts to the books

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- registry

5. ORDERED IMPLEMENTATION TASKS
1. Reminders by email first with owner-approved templates; anomaly rules (duplicate invoices, unusual amounts, missing GSTIN) as transparent rules; weekly cash-flow insight card.
2. Reminder rules by aging bucket and party preference with owner-approved templates, send windows and opt-outs, delivery status from Resend.
3. Anomaly rules: duplicate invoice numbers or amounts, round-number outliers, party GSTIN missing or invalid, backdated entries after lock, sudden price changes; each alert explains itself and can be dismissed with a reason.
4. Cash-flow insight: projection from receivables and payables due dates, shown as an InsightCard with the assumptions visible.

6. DO NOT CHANGE IN THIS SESSION
- Posting.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- Automation cannot import kernel writers.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Idempotency and quota tests.
- Every automation is idempotent per (rule, object, period).

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- Templates approved.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run test:db   (LOCAL_DOCKER)
- npm run lint:tokens
- npm run build
- npm run test:e2e   (LOCAL_DOCKER, includes axe)
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- DB BLOCK: tenant tables have company_id NOT NULL, RLS enabled and FORCED, composite FKs and policies with cross-tenant tests; SQL migration replayable from empty on LOCAL_DOCKER; Drizzle schema matches the SQL (drift check); non-ORM objects listed in docs/raw-sql-objects.md; runtime role app_runtime is NOBYPASSRLS; migrate SUPABASE_DEV only via db:migrate:dev after Docker is green; never production.
- AI BLOCK: drafts only; the boundary test forbids imports from packages/ai or core automation into kernel or document writers; redact before any provider call; check consent and quota; validate outputs with Zod; no model-generated SQL; injection corpus must fail closed; AI-off mode keeps the product usable; log cost and latency without customer data; evaluation datasets are labelled and anonymised.
- SECURITY BLOCK: authorization comes from the database (membership, isActive, company active, role), never from client-supplied ids or UI state; foreign and unknown company slugs behave identically; secrets only by env NAME; logs and reports contain no secrets or personal data; webhooks and workers verify signatures before parsing; no outbound HTTP to user-supplied hosts; third-party live credentials are never used by agents (sandbox or test only).
- UI BLOCK: inspect the named screens in a real browser (Playwright) at 1440, 768 and 390 px and attach screenshot paths (store under test-results or docs/v9/evidence only if small; no binaries committed without owner approval). Gates: hierarchy per docs/design-system.md; shadcn components and tokens only; real data wiring; keyboard-only operability; accessible names, focus and validation (never colour alone); zero serious or critical axe findings on audited routes; loading, teaching-empty, error with retry and reference id, forbidden and success states; zero console and hydration errors; en/hi keys; npm run lint:tokens zero in touched files; measured latency where performance is a deliverable. 'Components installed' or 'looks better' is never completion.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

### V9-13G - Bookkeeping copilot review queue

Run # 61 · branch `v9-13g-copilot` · complexity L · use your strongest model for this session

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-13G - Bookkeeping copilot review queue
   BRANCH: v9-13g-copilot   |   Phase group: G13   |   Complexity: L   |   Use your strongest model for this session.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-13D, V9-13E, V9-13F. Owner-only follow-up (not a blocker to safe engineering progress): Owner defines which suggestion classes may bulk-accept (default none).
- V9-13D merged or on the same branch lineage; verify its key deliverable exists with a command.
- V9-13E merged or on the same branch lineage; verify its key deliverable exists with a command.
- V9-13F merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Provide one reviewable queue of AI and automation suggestions that learns only from user corrections as preferences.
Expected result (deliverables): suggestion queue model, review UI with accept, edit, reject, correction feedback store, internal cost dashboard
Gate summary: accepting goes through the documented draft-to-post path by a human action

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- suggestions

5. ORDERED IMPLEMENTATION TASKS
1. Queue as DataTable with detail panel; bulk accept disabled by default.
2. Unified queue items: suggested classification, draft from NLP or scan, bank-match suggestion, anomaly follow-up; each has source, confidence, explanation and one-click accept, edit or reject.
3. Correction feedback is stored as per-company preferences used only for ranking and never changes tax rules or posted data.

6. DO NOT CHANGE IN THIS SESSION
- Posting.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- Feedback stored without customer-data leakage.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Accept and reject path tests.
- Accepting a draft routes through the same preview and post path as a manual draft.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- No auto-post.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run test:db   (LOCAL_DOCKER)
- npm run lint:tokens
- npm run build
- npm run test:e2e   (LOCAL_DOCKER, includes axe)
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- DB BLOCK: tenant tables have company_id NOT NULL, RLS enabled and FORCED, composite FKs and policies with cross-tenant tests; SQL migration replayable from empty on LOCAL_DOCKER; Drizzle schema matches the SQL (drift check); non-ORM objects listed in docs/raw-sql-objects.md; runtime role app_runtime is NOBYPASSRLS; migrate SUPABASE_DEV only via db:migrate:dev after Docker is green; never production.
- AI BLOCK: drafts only; the boundary test forbids imports from packages/ai or core automation into kernel or document writers; redact before any provider call; check consent and quota; validate outputs with Zod; no model-generated SQL; injection corpus must fail closed; AI-off mode keeps the product usable; log cost and latency without customer data; evaluation datasets are labelled and anonymised.
- UI BLOCK: inspect the named screens in a real browser (Playwright) at 1440, 768 and 390 px and attach screenshot paths (store under test-results or docs/v9/evidence only if small; no binaries committed without owner approval). Gates: hierarchy per docs/design-system.md; shadcn components and tokens only; real data wiring; keyboard-only operability; accessible names, focus and validation (never colour alone); zero serious or critical axe findings on audited routes; loading, teaching-empty, error with retry and reference id, forbidden and success states; zero console and hydration errors; en/hi keys; npm run lint:tokens zero in touched files; measured latency where performance is a deliverable. 'Components installed' or 'looks better' is never completion.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

## Phase group 14 - Hardening and release readiness

### V9-14A - Security hardening across both hosts (MILESTONE)

Run # 62 · branch `v9-14a-security` · complexity L · use your strongest model for this session

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-14A - Security hardening across both hosts ★
   BRANCH: v9-14a-security   |   Phase group: G14   |   Complexity: L   |   Use your strongest model for this session.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-13G. Owner-only follow-up (not a blocker to safe engineering progress): Owner triages advisories, rotates flagged credentials, arranges legal review of privacy obligations.
- V9-13G merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Audit and harden security across both applications, the bridge and integrations.
Expected result (deliverables): threat model, security test suite expansion, CSP and header policy per host, host-header and open-redirect tests, cookie audit, secret scanning, dependency audit, authorization sweep
Gate summary: every route and action uses defineRoute/defineAction/defineWorker; cross-tenant suite passes for every tenant table; no cross-host token leakage

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- both apps
- auth package

5. ORDERED IMPLEMENTATION TASKS
1. Verify cookie scope, CSRF, subdomain takeover checklist, rate limits, webhook signatures, file upload handling, DPDP-oriented data inventory and retention list (counsel review is an owner action).
2. Cross-host checks: cookie scope and flags, CSRF on server actions across the two origins, CORS closed by default, CSP per host with nonces, frame-ancestors, referrer and permissions policy, host-header validation, subdomain takeover review of DNS records, open-redirect fuzzing of returnTo.
3. Data protection: inventory of personal data, retention and deletion procedures, export on request, encrypted storage for GSP credentials with rotation drill.
4. Dependency and secret scanning in CI; threat model document covering both hosts, the bridge, workers and AI.

6. DO NOT CHANGE IN THIS SESSION
- Feature behaviour.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- No weakening of controls.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Expanded security suite.
- Cross-tenant suite over every tenant table, action and route; fuzz tests for returnTo and slug handling.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- Advisories triaged.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run test:db   (LOCAL_DOCKER)
- npm run lint:boundaries
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- DB BLOCK: tenant tables have company_id NOT NULL, RLS enabled and FORCED, composite FKs and policies with cross-tenant tests; SQL migration replayable from empty on LOCAL_DOCKER; Drizzle schema matches the SQL (drift check); non-ORM objects listed in docs/raw-sql-objects.md; runtime role app_runtime is NOBYPASSRLS; migrate SUPABASE_DEV only via db:migrate:dev after Docker is green; never production.
- SECURITY BLOCK: authorization comes from the database (membership, isActive, company active, role), never from client-supplied ids or UI state; foreign and unknown company slugs behave identically; secrets only by env NAME; logs and reports contain no secrets or personal data; webhooks and workers verify signatures before parsing; no outbound HTTP to user-supplied hosts; third-party live credentials are never used by agents (sandbox or test only).
- TWO-SURFACE BLOCK: run npm run lint:boundaries and attach the result; for any change touching apps/accounts attach build-output proof that no kernel, document, report or product-shell code is bundled; confirm no token or secret appears in any URL or redirect; confirm cookies are the only shared credential.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

### V9-14B - Reliability, observability, deployment and restore

Run # 63 · branch `v9-14b-reliability` · complexity L · use your strongest model for this session

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-14B - Reliability, observability, deployment and restore
   BRANCH: v9-14b-reliability   |   Phase group: G14   |   Complexity: L   |   Use your strongest model for this session.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-14A. Owner-only follow-up (not a blocker to safe engineering progress): Owner chooses monitoring vendor and production backup tooling.
- V9-14A merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Make failures visible and recoverable and document the two-host deployment.
Expected result (deliverables): structured logging, error monitoring hook, health endpoints per app, alert rules, backup and restore runbook with a LOCAL_DOCKER drill, deployment topology doc (domains, DNS, TLS, env promotion Docker to DEV to PROD), rollback runbook, integrity job scheduling
Gate summary: restore drill reproduces a known dataset and the integrity job is green afterwards

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- deployment target

5. ORDERED IMPLEMENTATION TASKS
1. Per-app deploy pipelines with preview environments pointing at SUPABASE_DEV; production promotion by manual approval; database migration ordering rule (migrate before deploy, backward-compatible).
2. Structured logs with request id and company id (no personal data), error monitoring hook with release tagging, health and readiness endpoints per app, uptime checks for both hosts, alert rules (error rate, queue depth, integrity red, webhook failures).
3. Backup and restore drill on LOCAL_DOCKER from a dump of a populated dataset, followed by the integrity job.
4. Runbooks: deployment, rollback, incident, key rotation, domain and certificate renewal.

6. DO NOT CHANGE IN THIS SESSION
- Features.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- Production setup is an owner action.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Restore drill.
- Restore drill is scripted and repeatable.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- Runbooks reviewed.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run test:db   (LOCAL_DOCKER)
- npm run lint:boundaries
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- DB BLOCK: tenant tables have company_id NOT NULL, RLS enabled and FORCED, composite FKs and policies with cross-tenant tests; SQL migration replayable from empty on LOCAL_DOCKER; Drizzle schema matches the SQL (drift check); non-ORM objects listed in docs/raw-sql-objects.md; runtime role app_runtime is NOBYPASSRLS; migrate SUPABASE_DEV only via db:migrate:dev after Docker is green; never production.
- SECURITY BLOCK: authorization comes from the database (membership, isActive, company active, role), never from client-supplied ids or UI state; foreign and unknown company slugs behave identically; secrets only by env NAME; logs and reports contain no secrets or personal data; webhooks and workers verify signatures before parsing; no outbound HTTP to user-supplied hosts; third-party live credentials are never used by agents (sandbox or test only).
- TWO-SURFACE BLOCK: run npm run lint:boundaries and attach the result; for any change touching apps/accounts attach build-output proof that no kernel, document, report or product-shell code is bundled; confirm no token or secret appears in any URL or redirect; confirm cookies are the only shared credential.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

### V9-14C - PWA and offline-draft safety

Run # 64 · branch `v9-14c-pwa` · complexity L · use your strongest model for this session

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-14C - PWA and offline-draft safety
   BRANCH: v9-14c-pwa   |   Phase group: G14   |   Complexity: L   |   Use your strongest model for this session.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-14A. Owner-only follow-up (not a blocker to safe engineering progress): none
- V9-14A merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Make the product app installable and mobile-first with offline drafts that can never corrupt the books.
Expected result (deliverables): manifest, service worker policy, install prompt, offline draft storage, sync-on-reconnect with conflict handling (apps/app only)
Gate summary: offline drafts sync idempotently; posting is impossible offline; no authenticated page content is cached unsafely

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- V9-5A drafts

5. ORDERED IMPLEMENTATION TASKS
1. Cache only static assets; drafts stored locally per user and company; sync with client request ids.
2. Service worker caches only versioned static assets and a branded offline page; authenticated documents and API responses are never cached.
3. Offline drafts: forms keep local drafts; when online they sync as drafts with client request ids; posting is disabled offline and the UI says why.

6. DO NOT CHANGE IN THIS SESSION
- Posting rules.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- Accounts app is not a PWA.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Offline simulation tests.
- Offline simulation in Playwright; logged-out user cannot see cached private pages.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- Cache audit.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run lint:tokens
- npm run build
- npm run test:e2e   (LOCAL_DOCKER, includes axe)
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- SECURITY BLOCK: authorization comes from the database (membership, isActive, company active, role), never from client-supplied ids or UI state; foreign and unknown company slugs behave identically; secrets only by env NAME; logs and reports contain no secrets or personal data; webhooks and workers verify signatures before parsing; no outbound HTTP to user-supplied hosts; third-party live credentials are never used by agents (sandbox or test only).
- UI BLOCK: inspect the named screens in a real browser (Playwright) at 1440, 768 and 390 px and attach screenshot paths (store under test-results or docs/v9/evidence only if small; no binaries committed without owner approval). Gates: hierarchy per docs/design-system.md; shadcn components and tokens only; real data wiring; keyboard-only operability; accessible names, focus and validation (never colour alone); zero serious or critical axe findings on audited routes; loading, teaching-empty, error with retry and reference id, forbidden and success states; zero console and hydration errors; en/hi keys; npm run lint:tokens zero in touched files; measured latency where performance is a deliverable. 'Components installed' or 'looks better' is never completion.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

### V9-14D - Release readiness and professional sign-off gate (MILESTONE)

Run # 65 · branch `v9-14d-release` · complexity L · use your strongest model for this session

```text
AUTONOMOUS MASTER-AGENT COMMON HEADER: This phase inherits the complete master-agent contract at the start of this book and the canonical common rules in Section C. Use those rules as binding instructions, including continuous single-session execution, self-healing prerequisites, evidence-backed testing, safe local branch/commit/merge management, owner-action logging, and no remote push/production operations. This phase report is a checkpoint only: after it is recorded, continue to the next eligible phase in Run # order. If this phase is copied into a separate session, include the master-agent delivery contract and full Section C header first.

========================================================================
1. SESSION: V9-14D - Release readiness and professional sign-off gate ★
   BRANCH: v9-14d-release   |   Phase group: G14   |   Complexity: L   |   Use your strongest model for this session.

2. VERIFIED PREREQUISITES AND BLOCKING CONDITIONS
   Depends on: V9-14B, V9-14C, V9-10F, V9-9C. Owner-only follow-up (not a blocker to safe engineering progress): Real CA/CMA review; plan and pricing decisions; owner-run production setup.
- V9-14B merged or on the same branch lineage; verify its key deliverable exists with a command.
- V9-14C merged or on the same branch lineage; verify its key deliverable exists with a command.
- V9-10F merged or on the same branch lineage; verify its key deliverable exists with a command.
- V9-9C merged or on the same branch lineage; verify its key deliverable exists with a command.

3. OBJECTIVE AND MEASURABLE EXPECTED RESULT
Produce the launch-readiness assessment and enforce the professional sign-off gate.
Expected result (deliverables): docs/v9/release-readiness.md, completed checklists, docs/ca-signoff.md final state, check:signoff production simulation, owner action list
Gate summary: milestone gates pass; production is BLOCKED while any release-blocking CA/CMA item is PENDING

4. INSPECT FIRST (exact paths and sources; if a path does not exist, record that fact and continue)
- everything

5. ORDERED IMPLEMENTATION TASKS
1. Compile the readiness assessment from evidence; run the full suites on LOCAL_DOCKER and the namespaced E2E on SUPABASE_DEV; list residual risks and owner actions.
2. Release checklist covers: both hosts' domains and TLS, OAuth consent screen publishing status, environment promotion, migrations order, backups, monitoring, support runbook, status page, plan and billing readiness, legal pages, data-processing terms.
3. Run the full suites on LOCAL_DOCKER and the namespaced E2E on SUPABASE_DEV; attach results.
4. Simulate production with check:signoff and show it failing while CA items are PENDING.

6. DO NOT CHANGE IN THIS SESSION
- Features.
- Anything outside this phase's scope, including the next phase's work.

7. DEPENDENCIES AND ARCHITECTURAL CONSTRAINTS
- No CA-approved wording without a recorded review.
- Add no dependency without checking package.json first and stating the reason, version and bundle or runtime impact in the report; prefer shadcn registry components over new libraries.

8. TESTS REQUIRED
- Full suite.
- check:signoff production simulation fails when any release-blocking item is PENDING.

9. ACCEPTANCE CRITERIA (each must objectively pass or fail)
- Owner sign-off.
- Every test in section 8 passes; zero unrelated failures introduced.

10. EXACT COMMANDS AND EVIDENCE (run on LOCAL_DOCKER where a database is involved; paste real output and exit codes; use the script names created in V9-0C and report any that are missing)
- npm run typecheck
- npm run lint
- npm run test
- npm run test:db   (LOCAL_DOCKER)
- git diff --check
- git status --short

11. DATA AND ENVIRONMENT SAFETY RULES
- Use LOCAL_DOCKER for every automated test and destructive operation; SUPABASE_DEV only as rule 3 allows; never touch PRODUCTION; never print secrets, connection strings with credentials, or customer data (counts and codes only). Proportionate testing: focused tests during the session, the full suite only for MILESTONE phases (marked in the title).
- DB BLOCK: tenant tables have company_id NOT NULL, RLS enabled and FORCED, composite FKs and policies with cross-tenant tests; SQL migration replayable from empty on LOCAL_DOCKER; Drizzle schema matches the SQL (drift check); non-ORM objects listed in docs/raw-sql-objects.md; runtime role app_runtime is NOBYPASSRLS; migrate SUPABASE_DEV only via db:migrate:dev after Docker is green; never production.
- SECURITY BLOCK: authorization comes from the database (membership, isActive, company active, role), never from client-supplied ids or UI state; foreign and unknown company slugs behave identically; secrets only by env NAME; logs and reports contain no secrets or personal data; webhooks and workers verify signatures before parsing; no outbound HTTP to user-supplied hosts; third-party live credentials are never used by agents (sandbox or test only).
- PROFESSIONAL-REVIEW BLOCK: statutory rules (rates, sections, thresholds, schema versions, e-invoice and e-way applicability, invoice-number rules, report layouts) are cited, effective-dated data rows, production-disabled until CA/CMA review; ambiguous cases return UNRESOLVED; record each item in docs/ca-signoff.md as PENDING; never write 'CA-approved'.

12. COMMIT / INTEGRATION INSTRUCTIONS: commit coherent, gate-passing changes on the phase branch above (Conventional Commits: feat:, fix:, test:, docs:, chore:). Docs-only phases commit docs only. Never commit .env files, secrets, build output, node_modules, test artifacts or unapproved binaries. Do not squash, amend published history, force-push or push remotely. After required phase gates pass, merge locally into master in roadmap order, run post-merge smoke checks, update the run log and continue to the next eligible phase. If engineering gates fail, do not merge the failing code; diagnose/fix or isolate it and continue unrelated safe work. Preserve all pre-existing owner changes.

13. PHASE CLOSEOUT REPORT + AUTO-ADVANCE:
A Verdict: PASS / PARTIAL / FAIL (PARTIAL lists every open item with the owner acceptance needed).
B Changes: files changed and why (names, no secrets).
C Gate results table: command | exit code | key real output | PASS/FAIL/NOT RUN (reason).
D Measurements: every number you report with the command and environment.
E Risks and unresolved items; unresolved CA/CMA or owner decisions.
F Owner actions required.
G Git state: branch, HEAD, git status --short, git diff --check.
CONTINUATION CONDITION: after delivering this phase report, update `docs/v9/phase-status.md`, `docs/v9/agent-run-log.md`, `docs/v9/automation-blockers.md` and `docs/v9/owner-action-ledger.md`; commit and locally merge this phase only if its engineering gates pass; then immediately start the next eligible phase in roadmap order in this same session. Do not ask the owner for routine input and do not end the session until all phases/dependencies have been exhausted. Never push remotely or perform production/destructive owner-only actions. At V9-14D, produce the consolidated owner handoff and end the run.
```

---

# F. MANDATORY STRUCTURE INSIDE EACH PHASE PROMPT

Every prompt in section E contains, in order: (1) common-header reference, session title and unique branch; (2) verified prerequisites and blocking conditions; (3) objective and measurable expected result; (4) exact paths and sources to inspect first; (5) ordered implementation tasks; (6) items that must not change; (7) dependencies and architectural constraints; (8) tests required; (9) objectively checkable acceptance criteria; (10) exact commands and evidence; (11) data and environment safety rules with the relevant DB, KERNEL, MIGRATION, AI, SECURITY, PROFESSIONAL-REVIEW, TWO-SURFACE and UI blocks; (12) commit instructions; (13) final report and stop condition. Every phase ends with an evidence checkpoint, then the master agent automatically continues to the next eligible phase in the same session. Each phase locally integrates only gate-passing work; it never pushes remotely or performs production/owner-only actions.

---

# G. DESIGN AND VISUAL ACCEPTANCE POLICY

"Components installed" and "the screen looks better" are never completion. Every UI phase must inspect the named screens in a real browser at 1440, 768 and 390 px and report: visual hierarchy against docs/design-system.md; use of shadcn components and tokens only; real-data wiring (no mock data shown as real; sample data only behind a visible dev flag; "not imported" or "not available" instead of zeros); keyboard-only operability; accessible labels, focus and validation (never colour alone); zero serious or critical axe findings on audited routes; loading, teaching-empty, error (retry plus reference id), forbidden and success states; responsive financial tables (DataTable collapses to cards, DataGrid offers an accessible stacked editor on phones); zero console and hydration errors; browser evidence that interactions work; measured latency where performance is a deliverable. Typecheck passing is never evidence that a UI is complete.

Two product-design checks apply to every screen: (1) Monday-style optimism without noise: colour carries meaning (status, group, module), motion is short and optional, and nothing animates a financial figure; (2) accountant efficiency: the common task is completable by keyboard, with sensible defaults and autofill, in fewer steps than the legacy app and than Tally for the same task (count and record the keystrokes for invoice, receipt and journal).

Audited routes (maintain in docs/design-system.md): accounts sign-in and every onboarding step; product Home, Today, Migration Center, each master form page and list, day book, journal, invoice and bill pages, receipts and payments, chart of accounts, each report, e-invoice panel, reconciliation, Indi dock, Settings.

V9-7D must produce a pilot evidence packet before later phases proceed. Owner review remains PENDING and is deferred to the final handoff; keep `apps/legacy` frozen until explicit owner approval.

---

# H. COST-EFFECTIVE DEVELOPMENT POLICY

Reuse installed stable dependencies; no second component, chart, table or icon library for the same job; no heavy package without an ADR or a stated size and reason; no abstraction without a credible caller; do not replace a component to follow a trend; focused checks during a session and the full gate suite only at MILESTONE phases; one demonstrably good implementation instead of several unfinished alternatives; agents report measurements, not promises; each phase is sized to finish, test, explain and review in one session. Never trade this away for accounting correctness, tenant security, data migration or consequential-automation checks: those tests are never omitted.

---

# I. PROFESSIONAL ACCOUNTING AND STATUTORY GATES

Nothing generated or inferred is CA/CMA-approved. Qualified Indian accounting and tax review is required at these points; until then work is at most AI-verified, engineering-verified or owner-authorised-for-development, production flags stay off, and `npm run check:signoff` must fail under a simulated production run.

| Gate  | Phase                  | What the professional must review                                                                   | Blocks                                      |
| ----- | ---------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| CA-1  | V9-7D, existing seeds  | Default chart of accounts and golden trial balance                                                  | production release                          |
| CA-2  | V9-10A, V9-10B, V9-10F | Tally voucher mapping, exception list, opening-balance policy; Busy and Vyapar mappings             | production use of each import               |
| CA-3  | V9-8A                  | Every tax_rate and tax_rule row, place-of-supply table, cess, reverse charge, round-off             | enabling any prod_enabled row               |
| CA-4  | V9-8B                  | Negative-stock and valuation defaults, allocation rules                                             | production release                          |
| CA-5  | V9-9A                  | GSTR-1 and GSTR-3B mapping, offline JSON against the cited schema, 2B matching rules                | any filing use                              |
| CA-6  | V9-9D                  | TDS and TCS sections and rates, depreciation policy                                                 | production use of those features            |
| CA-7  | V9-11A                 | Report layouts and statutory presentation                                                           | production release                          |
| CA-8  | V9-2B                  | Invoice-number rules, rounding conventions, UQC mapping, amount-in-words conventions                | production release                          |
| CA-9  | V9-9B, V9-9C           | E-invoice applicability data, JSON mapping, cancellation and reissue policy, e-way eligibility data | enabling production e-invoice or e-way bill |
| CA-10 | V9-14D                 | Final status ledger and residual-risk acceptance                                                    | production approval                         |

Also counsel (not CA): privacy and data-processing obligations for AI, retention and cross-border processing (owner action at V9-13A and V9-14A).

---

# J. FINAL VERIFICATION AND USAGE INSTRUCTIONS

## J.1 Execution order

Run the 65 phase IDs in the Run # order in section D: V9-0A to 0D, 1A, 1B, 2A to 2D, 3A to 3C, 4A to 4D, 5A to 5F, 6A to 6D, 7A to 7D, 8A to 8H, 9A to 9D, 10A to 10F, 11A to 11C, 12A, 12B, 13A to 13G, 14A to 14D. Use one persistent session and sequential execution to reduce conflicts. If a phase has a true external blocker, record it, proceed only to phases whose dependencies are satisfied, and return to the blocked phase when the dependency is available. Record any necessary dependency-aware reorder in `docs/v9/phase-status.md`; never manufacture a PASS.

## J.2 When a phase is complete

A phase is engineering-PASS when its engineering acceptance criteria and required automated gates have real command output/exit codes, `git diff --check` passes, and its A-to-G closeout report is recorded. Owner-only credentials, external accounts, real vendor exports, visual preference approvals and CA/CMA reviews are tracked separately and do not fail ordinary engineering gates when the integration has a tested mock/sandbox path and remains disabled for live/production use. Never label a NOT RUN gate as PASS. A phase may be engineering-PASS with owner-only tasks PENDING; disclose them plainly.

## J.3 PARTIAL phases and residual risk

PARTIAL means each unresolved engineering item lists evidence, root cause, owner, impact, recovery path and dependent phases in `docs/v9/phase-status.md` and `docs/v9/automation-blockers.md`. Do not pretend a blocked dependency passed. Continue any independent phase that is safe; return to dependent work when the prerequisite is fixed. A phase with failing required engineering gates must not be merged. Owner-only and CA/CMA items never block unrelated development, but they block the affected live/production capability. A FAIL triggers diagnosis and containment, not termination of the whole run.

## J.4 Owner review and merge

The agent owns branch management and local merges: inspect `git log`, compare each phase diff against the integration branch, run required gates, commit coherent green changes, merge locally into `master` in run order and rerun post-merge smoke checks. Tag milestone merges locally when appropriate. Never push remotely. The human owner reviews the integrated changes after the complete run and performs the final manual-action ledger.

## J.5 Preventing conflicts and preserving work

The default is one agent session and sequential phases, not parallel agents. Before editing, inventory branches, current HEAD, existing worktrees, staged/unstaged/untracked files and recent commits. Preserve all pre-existing owner work. If the starting worktree is dirty or `master` is checked out elsewhere, use a safe checkpoint/worktree strategy rather than discarding changes. Migrations are numbered by integration order; after each merge replay all migrations from empty LOCAL_DOCKER and verify schema drift.

## J.6 Starting the autonomous run

Start one persistent coding-agent session with this entire updated book and instruct it: “Assume autonomous master-agent ownership. Begin at V9-0A and execute the full roadmap, self-heal prerequisites, test/fix, commit and locally integrate gate-passing phases, and continue without asking me routine questions. Do not stop after per-phase reports. Keep production and owner-only actions gated, record exact manual steps, and give me one consolidated handoff after V9-14D.” The agent should read this entire book and the actual repository before making code changes.

## J.7 Decision checklist before auto-advancing to the next phase

- Did the phase report use the A-to-G evidence format, update the run registers and auto-advance only after recording its checkpoint?
- Is every pass backed by command, exit code and real output; are NOT RUN items explained?
- Did the agent stay inside scope and the "do not change" list?
- Any weakening of RLS, triggers, audit, tests, lint rules or the target guard? (Reject if yes.)
- Any Number or parseFloat in money or quantity code, new dependency without a reason, or a Prisma, NextAuth or second table, chart or icon library?
- Two-surface boundary: lint:boundaries green, accounts bundle clean, no token in any URL, foreign slug indistinguishable from unknown?
- For UI: screenshots at 1440, 768 and 390 px, axe zero serious or critical, keyboard run, real data, all states, tokens only, full-page forms?
- For migration: counts invariants, zero duplicates on re-import, resume proof, no customer data in logs?
- For AI: draft-only boundary test, injection results, redaction, quota and cost numbers?
- For e-invoice and statutory data: dated and cited rows, production flags false, UNRESOLVED paths tested, no live credentials used?
- Measured numbers present where performance was a deliverable? Git clean, right branch, no secrets or binaries committed?
- Residual risks and exact owner actions recorded in docs/v9/phase-status.md and docs/v9/owner-action-ledger.md?

---

# K. AUTONOMOUS MASTER-AGENT FINAL HANDOFF REQUIREMENTS

At the end of V9-14D, create/update `docs/v9/final-owner-handoff.md` and include it in the final response. Do not merely say “completed”. It must contain:

1. **Delivery ledger:** each of the 65 phase IDs with engineering verdict, key commit, local integration status, test gates run, and what remains.
2. **Product inventory:** the routes, accounting/reporting/import/compliance/AI/billing features actually implemented, distinguishing working production-independent code from stubs, mocks, fixture-only adapters and disabled features.
3. **Verification evidence:** exact commands, exit codes, important real output, Docker/schema/migration status, unit/property/DB/concurrency/E2E/accessibility/security checks, and any NOT RUN gates with precise reasons.
4. **Defects and recovery:** known bugs, incomplete dependencies, diagnostic reports, severity, user impact, next safe action and whether it prevents a downstream phase, release or only a capability.
5. **Manual owner checklist:** numbered, ordered, exact tasks requiring the owner's Google Cloud, Supabase DEV, Vercel, Cashfree, GSP/IRP, email, AI provider, domain/DNS, secret manager, real vendor exports, CA/CMA or legal authority. For each, state where to go, the exact settings to add, which environment-variable NAMES to populate (never values), where they belong, the verification command/smoke test, and whether the step is required for local development, a feature, preview or production release.
6. **Security and release boundaries:** confirm no secrets were committed or printed, no production database or production migration was accessed, no remote push/deployment/live integration was performed, and legacy remains frozen unless separately approved.
7. **Git state:** target branch, current branch, HEAD and merge commits, phase tags if any, `git status --short`, `git diff --check`, and whether local `master` contains all engineering-PASS phases.
8. **Recommended owner review order:** what to review first, which decisions remain genuinely subjective, and which owner actions are required before any production approval. Do not claim CA/CMA approval, statutory compliance certification or production readiness until the relevant human gates are actually complete.

The run is not considered handed off until this file exists, is truthful about NOT RUN items, and has been committed locally with the phase status registers.
