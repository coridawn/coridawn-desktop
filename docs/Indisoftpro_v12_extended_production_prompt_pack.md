# Indisoftpro v12 Extended: production-grade prompt pack (R0–P19 + mandatory UX foundation)

Updated 29 Oct 2026. This is an expanded v12 revision of the existing pack. P0 to P4 stay as previously defined; R0 re-verifies them before anything new is built. The existing R0–R3 and P5 prompts are preserved below; the former P6–P16 section is replaced by a mandatory pre-P6 UI/UX foundation and expanded P6–P19 product phases.

Built from: v11 pack, docs/STATE.md, docs/posthog-ui-spec.md, fidelity-p0/p1, ca-signoff.md and the owner's screenshots of the current app. I have not re-read the v7 to v10 packs.

---

## 0. What went wrong, and what this version changes

Evidence from the repo files and screenshots, not opinion:

1. **A tenant-isolation test was skipped** (STATE.md, P2: "cross-tenant denial (skipped due to postgres.js connection reuse with set_config)"). That is not a test problem. It is the symptom of a possible real data-leak bug: session-level `set_config` on a pooled connection can carry one company's id into the next request. In accounting software this is the most serious defect class. R0 fixes it first.
2. **Placeholder tests counted as progress.** P3 closed with "placeholder tests for revoked session and deactivated membership denial" and "E2E NOT REQUIRED". The agent then guessed its way through Better Auth (renaming `[...auth]` to `[...all]`, then hand-writing `/api/all/sign-in/google`). Better Auth documents its own route and base path; guessing cost you a day.
3. **No secret-free way to test sign-in**, so e2e was skipped. Fix: email OTP into a local Mailpit inbox, no Google or Resend keys needed in tests.
4. **The app is static because the data is mock.** P1 deliberately used `src/lib/mock.ts`; nothing after it removed that. "Hello Asha" and the "Business overview" dashboard are hard-coded.
5. **Onboarding is a form, not a flow.** Native `alert()` for errors ("Onboarding failed. Please try again."), free-text State field, browser-native mm/dd/yyyy date input, native `<select>`, no import path, no logo, and the Next dev overlay shows "2 Issues".
6. **User and company are not separated.** The switcher shows only a company ("indisoftpro"); there is no account section, no company list, no role, no plan limit. Redirects were hand-built strings, so creating a second company lands in the wrong place.
7. **STATE.md is unreliable**: duplicated sections, says P4 is "Next" while you report P4 finished.

This extended v12 preserves the remediation, identity, icon, onboarding, and master-data foundations, then adds a mandatory pre-P6 UI/UX platform programme and expands the product phases across accounting, selling, buying, stock, manufacturing, reports, Indian compliance, banking, parties/documents, AI, automation, plans, migration, and production readiness. It maps every item from the supplied ERPNext sidebar screenshots into a simpler Indisoftpro navigation plan without cloning ERPNext’s dense menu.

---

## 1. Decisions locked in v12

**Icons.** HugeIcons is the primary library (`@hugeicons/react` + `@hugeicons/core-free-icons`). Two facts to know, both checked on hugeicons.com / npm today:

- The free package contains **only the Stroke Rounded style**. Solid, duotone, twotone and bulk are **Pro** (paid, private npm registry, needs your licence).
- **Lucide is itself a stroke-only set**, so it cannot supply filled or duotone icons.

Therefore: stroke icons = HugeIcons free. Filled/duotone icons = **Phosphor** (`@phosphor-icons/react`, has `fill` and `duotone` weights; agent must confirm the licence) unless you buy HugeIcons Pro, in which case the agent switches those to `@hugeicons-pro/core-solid-rounded` / `core-duotone-rounded`. Lucide is removed from dependencies. All icons go through one wrapper in `packages/ui` so the source can change in one place.

**Identity model.** `user` (a person, global) is not `company` (a tenant). `membership(user, company, role, is_active)` links them. A user may own several companies, capped by plan entitlements (plans arrive in P14, the cap is already enforced server-side from R1). Account settings live on accounts._; company settings live inside app._.

**Onboarding import.** Three entry paths: Start fresh, Import via Tally bridge, Upload a file. Onboarding imports and reviews **company details only**; masters and vouchers continue as a resumable background import job that the user sees inside the app.

**Honest limit on "drop the Tally company file".** TallyPrime's native data folder/backup is proprietary and, as far as I know, not documented for third-party parsing. The agent must not pretend to parse it. Reliable inputs are (a) the live bridge through Tally's XML-over-HTTP interface, (b) Tally's XML exports, (c) Excel/CSV. Anything else (Busy, Vyapar, Zoho, QuickBooks) is added only after a documented format is found; otherwise it is recorded UNRESOLVED.

**AI.** "Trained on company data" is implemented as retrieval plus read-only report tools scoped to the company, not model fine-tuning (privacy, cost, accuracy). Universal behaviour rules live in a versioned policy pack. Free users get capped usage, subscribers more, all via entitlements.

---

## 2. Master header v12 (paste at the top of every session; replaces v11 section 5)

```text
You are the sole engineer and accounting-rules researcher for Indisoftpro, an AI-first accounting app for Indian small businesses (a Tally Prime / Busy / Vyapar alternative with better UX). Work autonomously: plan, build, test, fix, commit. Ask me only when blocked by a missing secret or an ambiguous statutory rule.
First read AGENTS.md, docs/STATE.md, docs/AUDIT.md and docs/PARITY.md. At the end of every session update docs/STATE.md.

STACK: pnpm Turborepo; apps/accounts and apps/app (separate hosts); Next.js App Router, TypeScript strict, Tailwind v4; Base UI via the coss registry restyled with our tokens (docs/posthog-ui-spec.md); Drizzle + postgres.js; Postgres with RLS (app role without BYPASSRLS, FORCE RLS); Better Auth; QStash; Resend; Vercel AI SDK behind AiProvider; Cashfree Subscriptions; Go Tally bridge. Icons: HugeIcons only through packages/ui/icons.

NON-NEGOTIABLE RULES
1. Docs before code. Before using any library API or config (Better Auth, Drizzle, Next, coss, Hugeicons, Cashfree, Tally), open the official docs for the pinned version and record the URL in docs/NOTES.md. Never guess route names, option names or file conventions.
2. Two-strike rule. If the same failure survives two fix attempts, STOP coding. Write docs/incidents/YYYY-MM-DD-slug.md (symptom, evidence, root-cause hypothesis, what was ruled out), then fix the root cause. No renaming directories, retrying randomly or adding workarounds to make an error disappear.
3. Tests that do not run do not count. A skipped, todo, empty or placeholder test is a FAILED gate. A skip is allowed only if listed in docs/known-gaps.md with my written approval. "NOT RUN" is a failure, not a pass.
4. No mock data in product routes. src/lib/mock.ts and any fixture may be imported only from tests, stories and /dev. Enforce with a lint rule. A "demo company" must be real rows created by an explicit "Load sample company" action.
5. Every screen has real data plus loading, empty, error, forbidden and offline states. Every mutation: zod validation, session, membership and role check, tenant context, audit row, idempotency key, typed error code mapped to a human message. No native alert/confirm/prompt (lint rule). No console.log (use the logger). No any.
6. Zero Next dev-overlay issues and zero browser console errors on every route touched; the e2e fails on either.
7. All URLs come from packages/config/urls.ts (env-validated APP_URL, ACCOUNTS_URL). Never hand-build a URL or redirect. All redirect targets pass safeRedirect().
8. Money: numeric(18,2) and decimal strings via decimal.js, never floats. Dates: ISO in storage, Asia/Kolkata, displayed dd/mm/yyyy. Indian number grouping (lakh/crore).
9. Voucher writes only through packages/kernel. AI creates DRAFTS and answers only.
10. Never invent tax rates, sections, formats, thresholds, API fields or dates. Use a cited official source (URL + access date in docs/ca-signoff.md) or mark UNRESOLVED. Statuses: AI-verified, engineering-verified, CA/CMA-reviewed, production-approved. Never write CA-approved without a recorded review. UNRESOLVED means stop that item and continue the rest; it does not mean ship a basic version silently.
11. Security: one phase per branch; never push; never touch production; never print secrets (env NAMES only); only synthetic fixtures, never real customer or Tally data; migrations are forward-only and applied migrations are never edited.
12. Icons: only through packages/ui/icons. No lucide-react, no direct @hugeicons imports outside packages/ui.
13. Evidence: show the command and result for every gate. Finish with Verdict, Changes, Gate results (with skipped/not-run counts), Open items, then STOP.
14. If quota or rate limit is hit: commit, update docs/STATE.md, stop.
15. UI quality: use the shared packages/ui primitives and docs/ui contracts. No dead buttons, empty handlers, href="#", fake progress, fake product data, or success messages before server confirmation. Every visible control is tested. Use progressive disclosure and plain-language names rather than dumping every feature into the sidebar.
16. For every financial/stock/tax number, define the authoritative source and traceability path. Reports, dashboards and AI use the same server-side read model; user interfaces never become the source of accounting truth.
```

### Definition of Done (applies to every phase)

- Typecheck, lint, unit, integration and the phase e2e are all green with **0 skipped and 0 placeholder** tests.
- Route crawl clean (no dev-overlay issues, no console errors, no 4xx/5xx on navigation).
- Tenancy test run for any new table: a second company cannot read or write it, including under 50 concurrent mixed-tenant transactions.
- Docs updated: STATE.md (one "Done" section per phase, no duplicates, "Verified" separate from "Claimed"), PARITY.md rows moved, ca-signoff.md for any statutory item.
- A short manual-test script in docs/manual/<phase>.md that I can follow in 10 minutes.
- No visible control is inert; the route has loading/empty/error/forbidden/offline behaviour; primary task passes keyboard-only and responsive smoke tests; screenshots/evidence are recorded for UI phases.

---

## 3. Phases

### R0: Audit and stabilise (branch r0-audit) [strongest model]

```text
Do not add features.
1. Reconcile docs/STATE.md with git history. Write docs/AUDIT.md: for P0 to P4, each claim marked VERIFIED (with command output) or UNVERIFIED. Rewrite STATE.md with no duplicate sections.
2. List every skipped, todo, placeholder or empty test in the repo. Fix or delete each; none may remain unless approved in docs/known-gaps.md.
3. Tenancy fix. The P2 cross-tenant test was skipped because of postgres.js connection reuse with set_config. Read the Postgres and postgres.js/Drizzle docs and fix the root cause: context must be set with transaction-local set_config(name, value, true) inside the same transaction as every query (withTenantTx only; no tenant query outside it). Verify the app DB role is not superuser and has no BYPASSRLS, and that FORCE ROW LEVEL SECURITY is on for every company table. Unskip the test and add a concurrency test: 50 parallel transactions across 3 companies, each asserting it sees only its own rows, run 20 times.
4. Add the lint rules from master header rules 4, 5 and 12 (mock-data import ban, native dialogs, console.log). Fix all violations except icons (R2) and mock data in product routes (they are removed progressively; list them in AUDIT.md with the phase that removes each).
5. Fix every Next dev-overlay issue ("1 Issue" / "2 Issues" badge) on all routes.
Gate: all tests green, 0 skipped; concurrency tenancy test green; AUDIT.md complete.
```

### R1: Identity, companies, switcher, URLs (branch r1-identity)

```text
Goal: a clean separation of user account and company, correct redirects, plan-capped multi-company.

Read the Better Auth docs for the pinned version first (installation, Next.js integration, baseURL/basePath, trustedOrigins, cookies and cross-subdomain cookies, email OTP, Google social provider, session, and the organization plugin). Record URLs in docs/NOTES.md.

1. Auth wiring: mount Better Auth exactly as documented (default basePath /api/auth, catch-all handler per docs). Remove the [...all] and /api/all/* workarounds. Both apps share the session through the documented cookie settings (parent domain in prod, localhost in dev). trustedOrigins lists both apps from env.
2. packages/config/urls.ts: APP_URL and ACCOUNTS_URL validated by zod; helpers appUrl(path), accountsUrl(path); safeRedirect(target) that allows only relative paths or allow-listed origins (no open redirect). All sign-in buttons, callbacks and redirects use them.
3. Data: keep company and membership as the source of truth. Run a time-boxed spike on Better Auth's organization plugin; adopt it only if it maps onto our company/membership tables without creating a second parallel tenant model, otherwise record the reason in docs/NOTES.md and keep ours. Add plan, entitlement(plan_id, key, value) and company.owner_user_id; seed a free plan with max_companies, max_members_per_company, ai_queries_per_day as configurable values (I will set the numbers; do not hard-code them in code). assertEntitlement() runs server-side in the create-company action.
4. Active company: stored server-side per session and re-validated against an active membership on every request; the client may request a switch but never asserts one. Switching to a company without membership is denied.
5. Switcher menu (modelled on the PostHog account/project/organization popover, our own branding), top to bottom: ACCOUNT block (avatar, name, email), COMPANIES list (logo/identicon, name, check on active, role badge such as owner, search when more than 5), "New company" (when the plan limit is reached it stays visible, opens an upgrade explainer instead, and the server still refuses), Company settings, Account settings, Billing and usage, Log out.
6. Account settings (accounts.*): profile, email, sign-in methods, active sessions with revoke, my companies, plan. Company settings (app.*): profile, GST, FY, logo, users and roles, numbering, danger zone. Stop showing company-level items in account settings and the reverse.
7. Redirect matrix, each with a Playwright test:
 - signed out, any app URL -> accounts sign-in with ?next= preserved -> back to the same URL after sign-in
 - signed in, zero companies -> onboarding
 - signed in, has companies -> app, last active company
 - New company (below limit) -> onboarding?mode=new -> on finish the NEW company is active and the user lands in it, not in the first company
 - New company (at limit) -> app billing page with reason=company_limit; direct API call is also refused
 - sign out -> accounts sign-in on every app
 - tampered next=https://evil.example is ignored
8. Auth e2e without secrets: add Mailpit to docker-compose; use email OTP in tests. Google OAuth is tested manually only, and listed in docs/manual/r1.md.
9. Replace the revoked-session and deactivated-membership placeholder tests with real ones: revoke the session in the DB, next request is 401; deactivate membership, next request is 403 and the switcher no longer lists it.
Gate: the redirect matrix, revoked session, deactivated membership, cross-company switch denial, plan-limit enforcement via direct API call, all green and unskipped.
```

### R2: Icons (branch r2-icons)

```text
Create packages/ui/src/icons with a thin <Icon /> wrapper around HugeiconsIcon and a typed re-export of the icons we use (core-free-icons, stroke rounded). Add Phosphor (fill/duotone weights) behind the same wrapper only for icons that need filled or duotone styles, and only if the owner has not supplied Hugeicons Pro; confirm Phosphor's licence in docs/NOTES.md. Replace every lucide-react usage in packages/ui, apps/app, apps/accounts and the coss-installed components, then remove lucide-react from every package.json. Lint rule: no import from lucide-react, no import from @hugeicons/* or @phosphor-icons/* outside packages/ui. Keep one accounting icon map (docs/icons.md) so the same concept always uses the same icon. Use the stroke width from the UI spec so icons match the 14px text density.
Gate: grep for lucide returns nothing; /dev/ui gallery screenshot reviewed; bundle size of icons does not grow versus before (tree-shaken).
```

### R3: Onboarding v2 with Tally import and company logo (branch r3-onboarding) [strongest model]

```text
Rebuild onboarding on accounts.* as a real flow. Read the official docs first: Tally's XML/HTTP integration, GST state codes list, and the libraries you pick. Record URLs.

LAYOUT: centred card with a vertical stepper on the left and a live "company card" preview on the right (logo, name, GSTIN, state, FY) that updates as fields change. Progress is saved in onboarding_draft (user-scoped, RLS on user_id) so a refresh or sign-out never loses it. Enter = next, first field autofocused, inline field errors, no native alert/confirm, no native date input or native select.

STEP 0, HOW TO START (three cards): Start fresh | Import from TallyPrime (bridge) | Upload a file.

PATH A, BRIDGE
- Go agent (apps/tally-bridge, Windows first) that talks to the local TallyPrime over its XML-over-HTTP interface (verify default port and how the user enables it from Tally's official docs; show those steps in the UI).
- Pairing: the web shows a one-time 6-digit code; the bridge exchanges it for a short-lived, job-scoped token. Outbound HTTPS only, no inbound ports.
- The bridge lists open Tally companies; the user picks one. It sends company profile FIRST (name, address, state, GSTIN, PAN, FY start, books-begin date, currency), then masters and vouchers later in chunked, hash-checked, resumable batches to an import job.
PATH B, FILE DROP
- Accept Tally XML exports (company/masters/vouchers/day book), Excel/CSV via our downloadable templates, and ZIP of those. Detect by content, not extension; size cap; streaming SAX parser in a worker; malware-safe handling (never execute, never trust names).
- Show "How to export from Tally" with steps taken from Tally's official help. State plainly in the UI and in docs that Tally's native data folder or backup cannot be read; offer the bridge instead. Do a time-boxed spike for other formats (Busy, Vyapar, Zoho Books, QuickBooks). Add an adapter only when a documented format exists; otherwise record UNRESOLVED.
- All sources implement one CompanyImportAdapter: detect(), readCompanyProfile(), streamMasters(), streamVouchers(). Adapters produce a normalised ImportCompanyProfile plus rows in import_job and import_staging_* tables (user-scoped until the company exists, then company-scoped; auto-expire in 7 days; source file deleted after commit).

REVIEW STEP (company details only, never masters): prefilled fields with a "From Tally" chip and per-field edit. Fields: legal name, trade name, business type, address, state (searchable select of the official GST state codes), GSTIN (format + checksum + state-code consistency, PAN derived), email, phone, FY start (default 1 April of the current FY), books-beginning date, currency INR, number format. Dates are dd/mm/yyyy pickers.
GSTIN: the checksum algorithm is publicly documented. Find the official CBIC/GSTN specification, cite it in docs/ca-signoff.md with access date, implement it, add test vectors including invalid ones, mark AI-verified. Do not leave it UNRESOLVED just because there is no CA yet.

LOGO STEP: (1) upload PNG/JPG/WebP/SVG up to 1 MB: check magic bytes, re-encode raster to 512px stripping metadata, sanitise SVG or reject it, store in a private storage bucket and serve through signed or proxied URLs; or (2) auto-generated geometric identicon with the jdenticon library (MIT, verify), seeded by a stored logo_seed so it is stable and can be regenerated with one click. Note in docs: GitHub uses its own identicon algorithm; jdenticon produces the same kind of geometric avatar. The logo shows in the switcher, app header, settings and later on invoice PDFs.

FINISH: one transaction, idempotency-keyed: entitlement check, company, membership(owner), fiscal_year, default group/ledger set (fresh start) or import job handoff. Then redirect via urls.ts to app with this company active. A failed finish shows an inline typed error with request id and a Retry; retry never creates a duplicate company.
IMPORT CONTINUES IN APP: Import centre page with live progress, pause/resume, per-entity counts, unmapped queue, and a tie-out report (control totals of the source versus ours). The full data importer is hardened in P15.
Gate: e2e for fresh start, file path (synthetic Tally XML fixtures, invalid XML, oversized file, wrong format), bridge path against a fake Tally HTTP server fixture, draft resume after refresh, finish retry without duplicates, second-company flow, logo upload rejection cases. Tests use Mailpit; no real Tally data anywhere.
```

### P5: Real masters (branch p5-masters)

```text
Replace mock data with real, dynamic masters. Server-side data access with TanStack Query (or server actions with revalidation), optimistic updates, URL state with nuqs, virtualised tables. All with RLS, audit and idempotency.
Masters: account groups (Tally-compatible predefined primary and sub-group hierarchy; verify against Tally's official docs and cite), ledgers (opening balance with Dr/Cr, bill-wise tracking, credit period and limit, GSTIN/state/PAN, address, bank details, party type), stock groups, categories, units (simple and compound), godowns, stock items (HSN/SAC, GST rate, MRP, reorder level, batch/serial flags, opening quantity and value), price lists, cost centres, currencies, voucher types with custom numbering series.
Behaviour: create/alter/merge; delete blocked when used; duplicate detection; alteration history; bulk Excel import/export; quick-create from any voucher field (Tally-like "create on the go"); full-text search; keyboard-first navigation; Hindi/English labels.
Remove mock.ts from the master routes. Dashboard cards show real zeros and honest empty states until vouchers exist.
Gate: CRUD e2e, delete-blocked-when-used, merge keeps balances, opening balances tie to the kernel trial balance, tenancy test per table.
```

## 4. Execution order and stopping rules

Run this pack in the following order. Do not skip ahead just because a later screen looks easy to build.

1. **R0 → R1 → R2 → R3 → P5**: preserve the existing remediation, identity, icon, onboarding, and real-master sequence below.
2. **P5.5 UX Foundation**: complete prompts UX0 through UX6 in order. This is the mandatory pre-P6 UI/UX programme. Business-feature phases are blocked until its gate passes.
3. **P6 → P19**: execute one numbered product phase at a time, on its own branch, with its own tests, docs, proof, and stop.
4. Statutory or regulated functionality is not production-enabled merely because engineering tests pass. Tax/e-invoice/e-way bill and financial statements that need professional review remain sandboxed or disabled until the required CA/CMA review is recorded.

### Product-navigation intent from the supplied sidebar references

Use the screenshots as a **feature inventory, not a mandate to copy ERPNext's crowded navigation**. Preserve the important capabilities but expose them through plain-language, task-oriented workspaces and progressive disclosure. Maintain `docs/product-navigation-map.md` with columns: reference area/item; Indisoftpro label; user problem solved; route; phase; permission; visibility rule; parity status; verification evidence.

| ERPNext reference category           | Indisoftpro workspace / user-facing naming direction            | Required coverage                                                                                                                                                                                             |
| ------------------------------------ | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Selling                              | **Sales**                                                       | Customers, quotations, sales orders, delivery notes, sales invoices, returns/credit notes, pricing, POS, sales reports and sales setup.                                                                       |
| Buying                               | **Purchases**                                                   | Suppliers, material requests, requests for quotation, supplier quotations and comparison, purchase orders, receipts, purchase invoices, returns/debit notes, purchase analytics and buying setup.             |
| Accounts                             | **Accounting**                                                  | Chart of Accounts, ledger entries, receipt/payment/contra/journal, fiscal years, periods, cost centres/dimensions, budgets, payment terms/modes, currency exchange, financial reports, banking and tax links. |
| Stock                                | **Inventory**                                                   | Items, groups/categories, warehouses, movement, stock reconciliation, valuation, projected availability, ageing, serials/batches, replenishment, barcode workflows and stock reports.                         |
| Manufacturing                        | **Production**                                                  | BOMs, routing/operations, production plan, material requirements planning, work orders, job cards, subcontracting, WIP/finished goods and production reports.                                                 |
| Accounts → Reports                   | **Reports**                                                     | Searchable report catalogue; saved reports; drill-down from KPI to source record; export and scheduled delivery.                                                                                              |
| Setup / Settings                     | **Settings**                                                    | Company and accounting policies, defaults, numbering, permissions, integrations and module-specific configuration, grouped by user task instead of one giant settings list.                                   |
| Supplied Indisoftpro home screenshot | **Home / Activity / Starred / Notifications / Search / Ask AI** | Real activity feed, contextual next steps, pinned reports, quick-create actions, universal search, notifications, command palette and assistive AI.                                                           |

Navigation rules:

- Do not show every feature in the primary sidebar. Put the highest-frequency tasks first, group advanced functions under descriptive expandable groups, and surface less-frequent features through global search, contextual actions, the command palette, report catalogue and settings search.
- Keep names understandable to Indian small-business users. Where a familiar accounting term is necessary, pair it with a plain-language explanation on first use. Do not use ERPNext's internal names just for parity.
- Never hide a required compliance or data-control feature behind an AI-only interface. AI may help locate or explain a feature; normal navigation and permission checks remain authoritative.
- Workspace visibility is role-, entitlement-, company-configuration- and feature-state-aware, but hidden UI is never an authorization control. Every route and mutation must enforce permissions on the server.
- Add a `docs/product-navigation-map.md` decision for every screenshot item: implement now, implement in a later phase, intentionally omit with a reason, or mark UNRESOLVED. Do not silently drop a visible feature.

---

## 5. P5.5: UI/UX Platform Foundation (mandatory before P6)

**Purpose:** build the reusable product interaction system first so every business module inherits the same excellent patterns. This phase is not complete because a component gallery looks attractive. Every primitive must be wired, accessible, responsive, tested and documented. Keep the PostHog-inspired language in `docs/posthog-ui-spec.md`, while making it calmer and more readable for high-volume accounting work: compact density, crisp borders, strong hierarchy, obvious focus, purposeful colour, no decorative dashboard clutter.

**Phase branch:** `p5-ux-foundation`. Run UX0–UX6 sequentially on this branch. Make a small commit after each prompt's gate. Do not start P6 until all gates pass and `docs/STATE.md` says `P5.5 VERIFIED`.

### Prompt UX0 — UI inventory, experience architecture and usability contract

```text
Act as principal product designer, frontend architect and accessibility engineer for Indisoftpro. Before coding, inspect AGENTS.md, docs/posthog-ui-spec.md, the existing token files, packages/ui, the installed shadcn/Base UI/coss setup, actual routes, existing screenshots/stories and repo test conventions. Read current official docs for the installed versions of Tailwind CSS, the table/form primitives and accessibility libraries; record URLs and pinned versions in docs/NOTES.md. Do not blindly replace the current component stack or install a competing framework.
1. Audit the existing UI. Produce docs/ui/component-inventory.md and docs/ui/ux-gaps.md with each component/route, current implementation, reusable candidate, accessibility issue, state coverage, duplication, and action: reuse/refactor/replace/defer. Separate verified findings from assumptions.
2. Review the supplied reference screenshots: ERPNext Selling, Accounts, Buying, Stock and Manufacturing menus plus the current Indisoftpro Home. Extract all visible feature names into docs/product-navigation-map.md. Map each to a simpler Indisoftpro label, user intent, phase, permissions, and planned discovery location. Preserve capability coverage without cloning ERPNext's long menus.
3. Define the main product shell: compact app rail; workspace switcher; collapsible secondary navigation; global search/command palette; breadcrumbs; page title and contextual action region; recent/starred destinations; notification centre; company context; account/company switcher; responsive collapse. Ensure the selected company and financial year are persistently visible where they matter, and cannot be changed through untrusted client state alone.
4. Define interaction contracts for page headers, dense tables, filters, view switcher, create/edit forms, dialogs/drawers, destructive confirmation, toast/inline feedback, empty/loading/error/forbidden/offline states, pagination/virtualization, bulk action bars, audit history, attachments, and help text.
5. Establish product rules: fast paths for common tasks; progressive disclosure for advanced accounting fields; no hiding of important controls just to look minimal; no dead controls; defaults must be visible and editable; no modal for every navigation; no success state before the server confirms; no native alert/confirm/prompt; no unexplained technical jargon in end-user copy.
6. Create docs/ui/interaction-contract.md and docs/ui/ux-acceptance-matrix.md. For each primitive, list API, keyboard behaviour, focus handling, mobile behaviour, states, test file and screenshot story. Create a route/feature matrix that distinguishes current real functionality from future work.
7. Implement only a skeleton/gallery at this step if needed to validate the proposed shell; do not implement P6 accounting functions and do not add fake data to product routes. Mock fixtures are permitted only in /dev, stories and tests.
Gate: inventory and navigation map reviewed; no feature is silently dropped; all shared primitives are assigned an owner/API and verification plan; typecheck/lint/tests still pass. Commit the docs and any minimal scaffolding; STOP and report decisions/risks before UX1.
```

### Prompt UX1 — Design tokens, app shell and navigation system

```text
Implement the approved UX0 plan. Use the existing token source of truth and Tailwind v4 conventions in this repo; do not create parallel colour, spacing, typography or radius systems. Read the pinned-version official docs before editing configs. Record all substantive changes in docs/ui/direction.md and docs/NOTES.md.
DESIGN SYSTEM: semantic light/dark tokens for canvas/surface/elevated surface, text hierarchy, muted text, border/divider, primary/secondary/destructive/success/warning/info, focus ring, selected/hover/pressed/disabled, chart series, status tags, field states and overlay scrims. Provide tokens for typography scale, font weight, line height, radius, spacing, icon sizes, control heights, table density, shadow/elevation, z-index layers and motion. Avoid raw hex colours and one-off style literals in application components; allow exceptions only with documented reason. Check contrast for data density and muted text.
SHELL: implement responsive app rail + workspace navigation, account/company switcher entry, search/command trigger, notifications, user profile, breadcrumbs, page header, optional action toolbar and content canvas. Support expanded and collapsed navigation; remember user preference per user, not per tenant unless designed explicitly. The main workspace label and active icon must be coherent. On narrow screens, the rail becomes a usable drawer and focus is trapped/restored correctly.
NAVIGATION: design top-level workspaces around Sales, Purchases, Accounting, Inventory, Production, Parties, Banking, GST & Compliance, Reports, Documents and Settings, but expose only modules enabled for that company/role. Include Home, Activity, Starred and recently used. Use concise labels and a navigation search. Advanced links remain discoverable via global search and settings search. Never depend on hidden/disabled UI for authorization. Record the actual map in docs/product-navigation-map.md.
INTERACTION: hover/focus/selected/disabled states must be consistent. Use subtle PostHog-inspired colour blocks and purposeful accent colours, not loud decorative gradients. Build responsive and density modes where it benefits data entry, and ensure comfortable touch targets for key actions. Motion must respect reduced-motion preferences.
Create a `/dev/ui` gallery with token swatches, type scale, icon examples, shell variants, nav states, statuses, overlays and responsive states. Use story/test fixtures only. Add visual regression baseline only if the repo supports it without flakiness.
Gate: route crawl is clean; zero console errors/Next overlay issues; keyboard-only navigation works; axe/accessibility tests show no serious/critical violations on shell/gallery; screenshots at desktop, tablet and mobile reviewed; no duplicated token definitions.
```

### Prompt UX2 — Spreadsheet-like data table / DataGrid v1

```text
Build the production-grade reusable table primitive in packages/ui, restyling and extending the existing shadcn/Base UI table and TanStack Table integration rather than creating bespoke tables for every screen. Read official docs for the exact installed versions. Use the current dependency stack first; justify every new dependency. Export one typed API and document it in docs/ui/data-grid.md.
VISUAL DESIGN: accounting-friendly spreadsheet density, crisp separators, pinned column headers, highly legible row rhythm, clear selected/focused cell state, subtle hover, readable numeric alignment and tabular figures. Provide comfortable and compact density presets. Do not imitate a spreadsheet so literally that the table becomes inaccessible.
CORE CAPABILITIES: typed column definitions; optional row selection with select-page/select-all-matching semantics; multi-column sort; per-column and global search; filter builder with typed operators (text/number/date/status/enum/boolean); column chooser; hide/show; resize; reorder; pin/freeze columns; column visibility presets; group-by when applicable; sticky header; server and client pagination; virtualization for measured large lists; row actions; bulk actions; keyboard navigation; copy cell/row/selection as TSV; CSV/XLSX export only for data the user is authorised to read; empty/loading/error/permission/offline states; refresh indicator; total-count/loading semantics; saved views; URL-persisted transient state; clear-filters and reset-view controls; row detail drawer; mobile-safe alternative rendering instead of a broken horizontal desktop grid.
ACCOUNTING SEMANTICS: support right-aligned numeric columns, Indian number grouping, currency display without converting stored decimals to floats, debit/credit display, dates dd/mm/yyyy, document number, party, status and totals. Make sorting/filtering semantics explicit for formatted amounts, dates and null values. Do not calculate accounting balances in the table client; display server-provided totals/aggregates with provenance.
EDITING: cell editing is opt-in per column with explicit parser/validator, Enter/Tab commit semantics, Escape cancel, blur policy and server-error recovery. Only enable bulk inline editing where the domain explicitly approves it. Avoid accidental writes. Do not make posted accounting entries editable in place; open the appropriate amend/reversal flow instead.
SERVER SAFETY: server pagination/filter/sort for large or sensitive datasets; validate all query parameters; whitelist sortable/filterable fields; prevent client-selected SQL; enforce tenant/permission filters before aggregation/count/export. Selection across pages must distinguish currently selected rows from all matching rows. Every bulk action has an explicit affected-count preview and permission check.
ACCESSIBILITY: semantic table/grid choice documented; keyboard model and screen-reader announcements tested; focus not lost on sorting/filtering; proper aria labels; no colour-only status; reduced-motion compatible. Do not add role=grid unless full grid keyboard behaviour is correctly implemented.
TESTS: unit tests for filters/sorts/URL state/column config/export; component tests for keyboard selection/resizing/filters/saved view; e2e on a synthetic 10k-row fixture; performance profile to select a realistic virtualization threshold; tenancy test on server endpoints; CSV formula-injection protection. Provide stories for normal, empty, loading, error, wide, long text, 10k rows, narrow viewport and keyboard-only modes.
Gate: table adopted in /dev/ui, a representative existing master list and one report prototype; all tested interactions work end-to-end; no inert visible controls; no performance regression beyond documented budget. STOP before UX3.
```

### Prompt UX3 — Form system, dialog forms, drawers and create-on-the-go

```text
Build a common production form system in packages/ui and the relevant form helpers package. Inspect and reuse the current validation/form stack; read official versioned docs. Use Zod schemas as the shared source where appropriate, with server-side validation always authoritative. Document patterns in docs/ui/forms.md.
LAYOUT PRIMITIVES: FormPage, FormSection, FormField, FieldRow, InlineHelp, FieldError, FormActions, StickyFormFooter, FormSummary, UnsavedChangesPrompt (custom accessible dialog), ConfirmActionDialog, QuickCreateDialog and SideDrawerForm. Provide one-column, responsive two-column, compact transaction-form and advanced/expandable section layouts. Avoid unrelated fields in the same section. Labels persist above fields; placeholders are examples, not the only label. Required, optional and system-filled semantics are clear.
INPUTS: searchable async combobox with create-on-the-go where permitted; currency/decimal input that never converts entered money to binary floating point; date picker rendered dd/mm/yyyy with ISO model value; quantity/unit input; percent; phone; GSTIN/PAN only with validated applicable rules; address/contacts; attachment picker with progress; rich narration only where required; accessible radio/segmented controls, checkbox and switch. Native select/date input may be used only if explicitly approved for accessibility/device fit; default to our tokenised accessible controls.
BEHAVIOUR: autofocus only when it does not disrupt assistive technology; Enter submits only when safe and never from a multiline editor or a grid cell; Escape dismisses only when no unsaved state is lost; validation appears inline and at section level; focus moves to the first invalid field; server errors map to human messages and include a request ID for support. Preserve values after recoverable server errors. Dirty forms warn before navigation. Save draft, Save, Save & New, Cancel and Submit are distinct where the workflow needs them; buttons communicate which action posts accounting or stock effects.
DIALOG VS PAGE: quick create and small decisions may use dialog/drawer; complex forms, multi-section documents, long tables and workflows use full pages. Do not force a huge sales/purchase form into a narrow modal. Focus trap and restoration, scroll locking, nested-dialog policy and mobile full-screen behaviour are mandatory.
FAST ENTRY: keyboard navigation follows visible form order; async autocomplete supports arrows/Enter/Escape; selected labels remain readable while IDs stay internal; allow a permitted master to be created without losing the current transaction draft. A quick-created master is server-authorised and validated like normal CRUD.
SECURITY: no client-only validation; no direct DB or kernel operations from components; mutation action applies membership/role checks, tenant transaction, idempotency, audit and typed errors. Delete/cancel/irreversible controls require domain-specific confirmation and explain downstream effects.
TESTS: schema parity; keyboard/IME support; validation and server error recovery; unsaved-state handling; dialog focus; quick-create; duplicate-submit/idempotency; mobile layout; zero native alert/confirm/prompt usage. Build gallery stories for basic master, complex transaction, dialog quick-create and server-validation failure.
Gate: no high/critical accessibility issue; no form loses data after recoverable error; all controls have labels/help/errors; e2e verifies create/edit/cancel flows. STOP before UX4.
```

### Prompt UX4 — Filter builder, saved views, list/kanban/tree/report views

```text
Implement the reusable view framework on top of DataGrid v1. This is a framework for real records, not a fake dashboard demo. Read docs/ui/data-grid.md and docs/product-navigation-map.md first. Document it in docs/ui/views.md.
1. FILTERS: typed filter clauses and AND/OR groups only where semantics are clear; operators are type-specific; date presets (Today, This week, This month, This financial year, Custom) use the company timezone/financial-year context; party/status/amount filters; removable filter chips; filter count; clear all; “is empty” and null handling. Keep field names and operators understandable. Validate server-side against a per-resource allowlist.
2. SAVED VIEWS: name, owner/private or shared-with-role policy, default flag, visible columns, sort, filters, group-by, density and view type. User-owned view access cannot be widened by guessing an ID. Store sensitive data only in scoped records. URL state is shareable only when permissions and allowed filters are re-evaluated. Changing company must never leak prior-company results.
3. VIEW MODES: List/table for work queues; Kanban for records with a meaningful finite status and guarded drag/drop; Tree for hierarchy such as chart of accounts, item groups, BOMs and cost-centre structures; Report/matrix view for reconciliations and pivot-like summaries; Calendar/timeline only where actual dates/sequence make it useful. Each view has an explicit capability matrix. Do not offer irrelevant view modes on every resource.
4. KANBAN: status columns are server-configured and permission-gated. Drag/drop requests a validated transition, display pending state and revert with a human error if rejected. Do not allow posted/locked vouchers to change status via drag/drop. Keyboard-accessible move-to-status action must exist.
5. TREE: accessible expand/collapse, indentation, search, node count, current path, move/reparent validation, cycle prevention and parent-level permissions; use an alternate flat table when a tree would be confusing. Chart of Accounts must preserve account types and posting-account rules.
6. REPORT VIEW: sticky row/column headers where helpful, subtotal versus grand total distinction, consistent number formatting, drill-down to exact source documents, clear definitions and “as of” timestamp. Never use a presentation chart as a substitute for a required tabular total.
7. VIEW SWITCHER: preserve filter/search context on switching when it is semantically valid, and explain when a mode cannot represent the same filters. Show a good default view first. Support “Save as view”, duplicate, rename, share and reset permissions.
8. FEATURE DISCOVERY: create universal search/command palette for routes, actions and authorised records; actions include “Create sales invoice”, “Open Trial Balance”, “Import bank statement” only if that action exists and is allowed. Include shortcut hints but do not bind browser/system-conflicting keys without tests. Include recent/favourite actions and contextual “next step” links.
Tests: filter parsing and injection resistance, view permissions, URL tenant switching, saved view CRUD, tree cycle rejection, kanban invalid transition rollback, report drill-down and keyboard parity.
Gate: at least one real list uses saved filters, one real hierarchy uses Tree, one real status flow uses Kanban and one report prototype uses Report mode; all backed by actual persistence or clearly isolated /dev fixtures. STOP before UX5.
```

### Prompt UX5 — System states, notifications, activity, keyboard, accessibility and helpfulness

```text
Complete the universal interaction layer. Read UX0 contracts and the existing app copy. Do not add celebratory or decorative UI that displaces work.
STATES: reusable loading skeletons; first-use empty states with a concrete next action; filtered-empty states with clear-filter action; error with retry/request ID; forbidden state that does not disclose existence of another tenant's object; offline/read-only indication; stale data indicator; submitting/disabled and optimistic pending state; success confirmation only after server success; partial-import/bulk-operation progress; conflict/retry states. Never make an empty report look like a zero business result if the query failed.
NOTIFICATIONS/ACTIVITY: in-app notification centre and user/company activity feed are real persisted events with company scope and permission filtering. Support read/unread, deep-link and notification preferences. Do not display sensitive details in lock-screen/browser notifications. Never use fake activity to fill empty layouts.
KEYBOARD: publish docs/keyboard-shortcuts.md with a tested global map; search/command palette, create, save draft, submit, move focus, open row, close dialog and navigate grid. Avoid stealing common browser shortcuts. Include visible hints, remapping/conflict checks where practical and an accessible way to invoke every action without a shortcut.
HELPFULNESS: inline “what is this?” explanation for accounting terms, examples, field-level context, contextual help drawer, “why is this unavailable?” for permissions/entitlements, and safe next-step guidance. Use progressive disclosure: most important fields first; advanced controls grouped and searchable, not removed. For financial actions show consequences in plain English.
ACCESSIBILITY: target WCAG 2.2 AA, reduced motion, visible focus, logical headings, landmarks, contrast, screen-reader status announcements, zoom to 200%, keyboard-only navigation, minimum target size appropriate to each context, errors linked to fields, table alternatives for mobile. Test at least one screen reader/browser combination available in environment; record any environment limitation honestly.
COPY: create docs/ui/content-style.md: plain English, short action labels, Indian terminology/currency/date conventions, non-judgmental error copy, no backend jargon in user copy. Hindi/English support must not break layouts; defer translations only with a tracked reason.
TESTS: axe/Playwright for shell, forms, table and dialog; keyboard-only walkthrough; mobile viewport; no browser console errors; global grep/lint that bans native dialogs and direct console.log. Verify status never colour-only.
Gate: all critical user paths can be completed without a mouse; documented accessibility exceptions only; route crawl and console clean; states catalogued. STOP before UX6.
```

### Prompt UX6 — UI quality gate, real integration, performance budget and handoff

```text
Run the final pre-P6 verification pass. Do not start domain feature work.
1. Make a `/dev/ui` gallery containing every shared primitive and state using fixtures isolated from production. Provide route screenshot scripts for desktop (1440x900), narrow desktop/tablet and mobile. Use deterministic fonts/fixtures and avoid flaky image snapshots.
2. Audit every existing live route. Remove duplicated one-off table/form/confirmation implementations when safe; migrate only to shared primitives without changing business semantics. List deferred migrations in docs/ui/ux-gaps.md with phase/owner.
3. Verify all visible buttons, menus, icons, filters, sort controls, view switches, tabs, pagination and table row actions have real behaviour. Remove a control if not implemented; otherwise wire it and test. No `href="#"`, empty callbacks, unexplained disabled actions, fake loading progress or toast that claims an operation succeeded before the server returns success.
4. Add a UI interaction test matrix to docs/ui/ux-acceptance-matrix.md: component/route × mouse × keyboard × responsive × states × permission × tenancy × automated test. Add smoke E2E that catches console errors, hydration errors, Next overlays, uncaught network 4xx/5xx during normal navigation and obvious broken layouts.
5. Define measured budgets, not guesses: table interaction responsiveness at a documented synthetic row count, form input latency, route transition and query loading behaviour. Profile before tuning. Require server pagination or virtualization when evidence indicates it is needed. Don't assert unrealistic universal millisecond numbers without measurement.
6. Update component examples, API docs and usage rules. Add a lint rule or static test to prevent business screens reimplementing DataGrid/forms with raw components where the shared primitive fits.
7. Produce a before/after screenshot set and a short manual QA script in docs/manual/p5-ux-foundation.md. Update STATE.md and create a commit.
Gate: typecheck, lint, unit/integration, UI component tests and smoke E2E green with 0 skipped; all visible UI controls verified; no dev overlay/console errors; responsive/accessibility evidence attached; data table/forms/views documented; P5.5 marked VERIFIED. Stop. Do not start P6 in this run.
```

---

## 6. P6–P19: Complete product domains

### P6: Accounting workspace, voucher lifecycle and safe posting (branch `p6-accounting-vouchers`) [strongest model]

```text
Build the core transaction workspace and voucher lifecycle on top of packages/ui and packages/kernel. Start by reading kernel contracts, migrations, ledger tests, P5 masters and UX foundation docs. Research official TallyPrime shortcut/reference docs only to confirm compatibility; record URLs, versions and access dates. Never duplicate accounting logic in routes, components or AI.

A. ACCOUNTING SETUP AND CONTROL SURFACES
- Deliver user-friendly screens for Chart of Accounts (tree + flat table), fiscal year, posting periods/period locks, cost centres, accounting dimensions, account categories, mode of payment, payment terms templates, currency/exchange rates and accounting settings. Where the master already exists from P5, complete missing screens/controls rather than creating a second data model.
- Chart of Accounts: distinguish group/head accounts from postable ledgers; protect account type and parent invariants; block deletion if used; support a safe merge/reclassification workflow with historical audit; never rewrite posted ledger history silently.
- Opening balances: one-time controlled workflow with as-of date, source/tie-out, ledger opening Dr/Cr and optional bill-wise/stock opening handoff. Require balanced entry and a clearly identified opening-balance/suspense policy; never auto-hide a difference. Changing the opening cutoff after posting requires an audited correction workflow.
- Period locks: lock by date range and module/role where supported; server-side enforce against draft save/submit/amend/reversal/import/automation/API; explain the specific period rule and authorised unlock path. Reopening a period is a privileged, audited event.
- Company-level preferences: financial year, base currency, rounding policy, default accounts, document numbering policy, approval thresholds, bill-wise controls, inventory accounting mode and date/timezone. Every preference must have a definition, validation, preview and audit trail.

B. VOUCHER DESK
- Build a unified voucher list with the UX DataGrid, fast filters, status and type tabs, new-voucher menu, saved views, keyboard-first row opening, bulk export/print only for authorised records, and a detail view showing lifecycle, parties, attachments, linked documents, audit events and ledger effect.
- Voucher families: receipt, payment, contra/internal transfer, journal, sales invoice base path, purchase invoice base path, credit note, debit note, opening balance and other kernel-supported voucher types. P7/P8 will own full sales/purchase order lifecycles; they must reuse these accounting primitives rather than fork them. Stock/manufacturing source documents are built in P9/P10 and post through the same kernel integration contract.
- Provide an entry mode for business users (plain-language “Money received”, “Pay a bill”, “Move between bank accounts”, “Adjust accounts”) and an advanced double-entry mode for accountants. Never misrepresent a simplified form as a different accounting event. Show the underlying voucher type and accounts before posting.
- Receipt/payment: receive/pay from/to party, bank/cash account, instrument/UPI/reference number, dates, fee/withholding fields only when supported by verified rules, allocations to new/against reference, advance, on-account and split settlements. Show outstanding before/after and unallocated amount. Prevent over-allocation unless a documented credit/advance policy allows it.
- Journal: multi-line accounts with debit/credit, party and bill references where applicable, cost centre/dimension, narration, attachments, tax flags only when valid. Enforce debit=credit on server using decimal-safe math; helpful balance indicator; no client-computed authoritative posting.
- Contra/internal transfer: source/destination bank/cash, transfer reference and one atomic balanced posting; never double-count the transfer as income/expense.
- Post-dated transactions: clearly separate entered date, posting date and due/clearance date when domain rules require it. Prevent effect before authorised posting date and show inclusion/exclusion rules in reports.

C. LIFECYCLE, NUMBERING AND SAFETY
- States: Draft → Submitted/Posted; where approvals exist: Draft → Pending approval → Approved → Posted; cancelled/reversed/amended records retain an immutable audit trail. A posted voucher is never edited in place; amendment produces a linked revision and reversal/correction according to kernel/domain policy. Display the original and replacement side-by-side.
- Autosave drafts with version/conflict detection, explicit save state, retry-safe idempotency and recovery after refresh. Do not auto-submit or auto-post. Show a server-derived “ledger effect preview” from the same kernel rules, labelled as a preview until posted; preview must include accounts, debit/credit, stock/tax effects when applicable, and warnings.
- Numbering: assign numbers under transaction/locking policy to survive concurrent submissions. Never reuse an issued/cancelled legal document number. Do not promise globally gapless numbering unless the documented series/regulatory policy requires it and professional review confirms the rule. Draft number allocation policy must be explicit. Cancelled numbers stay visible with their history.
- Use decimal strings/decimal.js and numeric database types, explicit rounding policy, Asia/Kolkata, ISO storage and dd/mm/yyyy UI. Validate company, membership, role, period, references, balances, idempotency and audit within the same safe transaction boundaries.
- Cost centres/dimensions must be assigned where required by the company policy. Attachments are private, content-checked and tenant-scoped. Narration/attachments are untrusted input for AI and never become instructions.

D. VERIFICATION
- Create a synthetic golden set covering opening balances, receipt against one invoice, partial payment across invoices, advance, on-account receipt, payment, internal transfer, balanced journal, multi-line journal, credit/debit note, reversal/amendment, period lock, disabled user, duplicate submission, concurrent numbering and cross-tenant requests.
- Hand-derive the journal/ledger result; compare every posting line to kernel outputs and Trial Balance. Test atomic rollback on a single invalid line, network timeout retry, two concurrent submits and a cancellation of a posted record.
- No direct ledger writes outside packages/kernel. Add a source-to-ledger trace for every posting.
Gate: all core vouchers work through UI → server action/API → kernel → ledger; golden balances match hand calculation; concurrent idempotent posting has no duplicate or numbering collision; period/role/tenant controls proven; no UI accounting maths; manual test and STATE/PARITY updated. STOP.
```

### P7: Sales — quote-to-cash, customer workflow and POS (branch `p7-sales`)

```text
Build the Sales workspace from customer intent through collection. Study official ERPNext selling docs as parity references, but design simpler flows and do not copy ERPNext menu complexity. Reuse P5 masters, P5.5 UI primitives and P6 voucher lifecycle. Keep each route fully backed by company-scoped real data.

1. CUSTOMER WORKSPACE
- Customer list/detail with customer group, territory/region, sales owner/person, contacts, addresses, GST registration details when provided, billing/shipping address, price list, currency, payment terms, credit limit/policy, outstanding summary, lifetime sales where calculated, recent documents, notes/attachments and activity timeline.
- Safe duplicate detection (GSTIN when applicable, phone/email/name/address signals) that suggests merge/review but never auto-merges. Merge must preserve references, audit old IDs, prevent cross-company merge and show before/after impact. Disabled customers remain visible historically but cannot be selected in new documents.
- Setup: customer groups and hierarchy, territory tree, sales person/team assignments and sales settings/naming series. Make assignment defaults and attribution logic transparent.

2. QUOTATION / SALES ORDER / DELIVERY / INVOICE CHAIN
- Quotation: validity, revisions, terms, item/services lines, discounts, applicable taxes, shipping, attachments, PDF preview and convert-to-order. Expiry and acceptance state; quote acceptance never posts ledger.
- Sales Order: source quotation, delivery schedule, backorder/partial fulfilment, warehouse reservation/availability preview, credit warnings, fulfilment and billing progress, amendment/close/reopen with audit. Orders are commitments, not sales revenue or stock movements unless a documented reservation-only record says otherwise.
- Delivery Note / Dispatch: pick/pack/ship status, items, warehouse, serial/batch, transport details needed by later compliance phase, partial delivery and returns reference. Only the specified stock event occurs; no duplicate stock decrement on invoice.
- Sales Invoice: party, invoice address/state, items/services, price list, tax calculation via the verified tax engine, discounts, delivery charges, payment terms, due date, bill-wise references, cost centre, project/reference where supported, narration, print preview and submission summary. Direct invoice stock update must be mutually exclusive with a Delivery Note movement. Support partial billing and linked source quantities without double billing.
- Returns: return/credit note linked to original invoice/delivery, return quantities, restock decision, reason and approval; reverse tax/account/stock effects correctly through the domain/kernel; keep original document and return traceable. No deleting the original transaction.
- Document chain view (Quotation → Order → Delivery → Invoice → Payment) showing completed/open quantities, values, dates and next recommended action. No fake status based only on front-end assumptions.

3. PRICE AND SALES RULES
- Price lists and price list assignments; pricing rules with precedence/stacking and effective dates, quantity/amount tiers, customer/group/territory/item scope, warehouse/company/currency scope and promotion/coupon capability only if implemented end-to-end.
- Explain why a rate/discount was selected and allow authorised override with reason/audit. Prevent overlapping rules from silently selecting a random winner; define deterministic priorities and test conflicts.
- Sales team commission/partner attribution only if the accounting and payroll policy is sufficiently modelled; otherwise document a later-phase boundary rather than inventing ledger treatment.

4. POINT OF SALE (POS)
- POS profile with cashier permissions, price/discount permissions, default warehouse, payment modes, receipt layout, return policy, optional customer defaults and device/terminal settings. Opening and closing session with opening cash, expected cash, actual cash, variance reason, payment-wise totals and locked close report.
- Fast item search by name/code/barcode; keyboard scanner support; cart quantity/unit/discount; customer selection; tax-inclusive/exclusive display based on verified configuration; split tender where supported; cash/UPI/card/reference collection; change due; receipt/print and retry-safe submission.
- Offline handling must be explicit: do not promise offline posting unless a conflict-safe local queue, numbered-document policy and reconciliation design is delivered. Prefer a read-only/error state over silently losing invoices.
- POS invoice and ordinary sales invoice paths share tax, inventory and kernel rules; no divergent calculator.

5. SALES REPORTS AND HOME
Sales Register, sales analytics/trend, sales by customer/item/salesperson/territory, gross profit (using verified valuation/COGS), receivables and receivables summary, quotations-to-order conversion, fulfilment/backorder and POS shift report. Drill through to source records and explain how totals are derived. Include setup links in context, not one long settings menu.

Tests: quotation-to-order; partial delivery; partial invoice; direct invoice with stock; no duplicate stock on invoice from delivery; returns; pricing priority; credit limit warning/block policy; customer merge; POS opening/closing and split tender; concurrent invoice numbering; permissions and company isolation.
Gate: order-to-cash flow ties exactly to P6 ledger and P9 stock contracts; report counts and totals match source records; all states/test evidence documented. STOP.
```

### P8: Buying — procure-to-pay and supplier workflow (branch `p8-buying`)

```text
Build the Purchases workspace with the UX design patterns and P6 voucher/kernel lifecycle. Read official ERPNext Buying, Purchase Order and Supplier Quotation docs as capability references. Do not create a separate purchasing ledger implementation.

1. SUPPLIERS
Supplier directory and detail with supplier group, contact/address, available tax identity fields, currencies, payment terms, bank/payment details with role restrictions, default payable account where supported, open orders, received quantities, bills, due/overdue payables, notes, documents, activity and status. Duplicate check and safe merge; preserve history; disable without deleting. Sensitive bank details are masked and separately permissioned/audited.

2. MATERIAL REQUEST AND QUOTE COMPETITION
- Material Request: purpose (purchase/transfer/manufacture only where those flows exist), requested item/service, quantity/unit, needed-by date, source location/warehouse, requester, cost centre/project and approval. Show available stock, reserved quantity, reorder threshold and open procurement before recommending purchase.
- Request for Quotation: supplier invitation, response due date, terms, item/quantity specs and private supplier-specific quote access. Supplier quotation: validity, minimum order, lead time, shipping, taxes, discount, currency, payment terms, attachments and source references.
- Supplier quotation comparison: normalise only where rules are defined; compare effective landed price, delivery lead time, terms, taxes and fulfilment risk with assumptions visible. Do not call pre-tax rates equivalent to landed cost. Manual winner selection and approval reason must remain available.

3. PURCHASE ORDER → RECEIPT → BILL → PAYMENT
- Purchase Order: source request/quotation, vendor, line price/UOM conversion, required-by schedule, destination warehouse, taxes, charges, payment terms, terms/attachments, approver, change history, partial/over-receipt rules and outstanding commitments. Purchase order does not itself increase stock or post financial expense unless a specific policy and transaction says otherwise.
- Purchase Receipt: actual quantities, damaged/rejected quantity, QC status where implemented, warehouse, batch/serial, supplier delivery note, landed-cost allocation where supported, partial receipt/backorder and link to PO. Apply only the stock/kernel event configured by the accounting policy.
- Purchase Invoice: supplier invoice number/date, duplicate supplier-invoice detection scoped correctly, PO/receipt references, item/expense lines, tax engine, charges, credit terms/due dates, bill-wise outstanding, cost centre, attachments and approval. Support invoice without PO only under company policy and an audited exception reason. Avoid double-booking stock received or expenses.
- Purchase returns/debit notes: link original receipt/invoice, reason, quantity, restock/dispatch state and correct reversals. Partial billing and split deliveries must reconcile.
- Payment uses P6 payment entry allocations and P13 bank references; never book supplier expense again at payment time.

4. BUYING RULES, REPORTS AND SETUP
- Supplier/item price lists, purchase pricing conditions, item groups, standard lead time, reorder settings and procurement approvals. Define over-order/over-receipt tolerance as company settings with permission checks.
- Reports: Purchase Register, purchase analytics, order/receipt/bill status, purchase by supplier/item/category, Supplier Quotation Comparison, Accounts Payable and AP Summary, overdue supplier bills, price variance and open commitments. Show whether totals are ordered, received, invoiced or paid; do not mix them.

Tests: request→RFQ→supplier quotes→comparison→PO→partial receipts→invoice→payment; receipt without PO policy; duplicate vendor invoice; purchase return/debit note; allowed/blocked over-receipt; tax rounding; FX handling if enabled; pricing precedence; AP totals; permissions/tenancy.
Gate: purchasing lifecycle reconciles across P6 ledger, P9 stock and P12 tax interfaces; no duplicate stock/accounting posting; exact control totals; STOP.
```

### P9: Inventory and stock control (branch `p9-inventory`)

```text
Build the complete Inventory workspace. Review the official stock, stock-entry, stock-reconciliation, serial/batch and valuation documentation for the supported ERPNext version as product-parity references. Record the supported behaviour and all differences in docs/PARITY.md. Never infer valuation semantics from a report label.

1. ITEM AND LOCATION MODELS
- Items with stock/non-stock/service flags, item groups/categories, variants where needed, SKU/barcode/alternate codes, stock UOM and conversion factors, purchase/sales UOM, brand if useful, HSN/SAC/tax category link, MRP where applicable, reorder thresholds, minimum/maximum quantities, lead time, preferred supplier, valuation method, batch/serial/expiry requirements and disabled state.
- Warehouse tree with parent/child, company, address/location, warehouse/account mapping for perpetual inventory, transit and virtual warehouses where needed. Prevent invalid parent/cross-company references and cyclic hierarchy.
- Item/warehouse settings include negative-stock policy, backdating policy, reservation policy and costing method only when a supported policy is implemented. Effective policy and change impact must be visible.

2. TRANSACTIONS
- Stock Entry for material receipt, issue, inter-warehouse transfer, transfer for manufacturing, repack/assembly and other documented movement types. Each purpose must declare allowed fields, stock effect and ledger effect. Include source and target warehouses, quantities/UOM conversion, batch/serial assignment, reason, cost centre/dimensions and links to source documents.
- Stock Reconciliation: count-sheet workflow, blind-count option if practical, barcode scan mode, expected quantity/value, counted quantity, variance reason, approval threshold and audit trail. Support opening stock only under explicit opening-balance procedure. Never allow an ordinary reconciliation to silently rewrite prior movement history.
- Delivery/Purchase Receipt transactions reference the P7/P8 source document and prevent double-movement on invoice/receipt conversion. Returns must reverse the correct quantities and valuation.
- Reservations/availability: on-hand, reserved, ordered, projected, available-to-promise and committed quantities are clearly distinguished. Do not treat an order quantity as physical stock. Make picking/fulfilment rules deterministic.

3. VALUATION AND TRACEABILITY
- Implement only accounting-validated inventory valuation methods selected for the product. At minimum research weighted/moving average and FIFO against authoritative product documentation and decide whether last purchase cost is display-only or a supported valuation method; do not mix a comparison rate with book valuation. Document selection per company/item and historical changes.
- Cost layers/valuation recalculation, backdated movement, negative stock and landed-cost allocation require golden tests; do not recompute history silently. If a backdated entry changes later valuation, show a preview/impact and run a controlled kernel job with audit and idempotency.
- Serial numbers and batch masters/bundles, expiry/manufacture dates, shelf-life alerts, recalled/blocked lots, traceability from purchase to warehouse to sale/return, and duplicate serial prevention. Batch selection must obey available quantity and product policy.
- Reorder alerts, replenishment suggestions and material planning use actual available/projection data. Suggestions do not create POs or stock moves without confirmation.

4. TOOLS, REPORTS AND SETUP
- Item Ledger, Stock Balance as-of date, Projected Quantity, Stock Ageing, Warehouse-wise balance, Item movement, valuation/repost audit, serial/batch movement, low-stock and expiry reports, stock analytics. Reports support period/location/item group filters and drill-down into underlying entries.
- Bulk import/export with field mapping, validation preview, duplicate detection and row-level errors. Repost/revaluation tools are privileged, background-job aware, resumable, observable and reversible where technically possible; never expose destructive “recalculate all” buttons without impact preview and confirmation.
- Scanner support and bulk counting must work without a mouse for keyboard/scanner devices. Show units and conversion factors everywhere quantities could be misread.

Tests: every movement purpose; cross-warehouse transfer; partial receipt/delivery; batch/serial validation; expiry; negative-stock allow/block policies; reconciliation; stock-as-of tie-out; valuation golden cases; backdated posting; duplicate imports; P7/P8 link integrity; company isolation.
Gate: stock quantities and values reconcile to stock ledger and accounting control accounts under configured mode; all repost/reconciliation actions audited; no unexplained negative stock; STOP.
```

### P10: Manufacturing and subcontracting (branch `p10-manufacturing`)

```text
Build Production for businesses that actually manufacture. If no company has manufacturing enabled, hide it from primary navigation but retain discoverability via settings/search. Research official documentation for BOM, production plan, work order, job card and subcontracting; record version-specific scope. Reuse P9 inventory movements and the P6 kernel.

1. FOUNDATION MASTERS
- Multi-level BOM with revision/version, effective date, output item and quantity, component lines, UOM conversions, scrap/by-products where supported, operation/routing sequence, standard quantities and costing assumptions. Detect cyclic BOMs and invalid self-reference. Changes to a BOM used by a submitted order create a new version or controlled amendment, not silent historical rewrites.
- Workstations, operations, shifts/calendars and subcontractor masters where scope requires them. Model actual capacity only when scheduling can compute it credibly. Keep setup simple for a small workshop while allowing detailed configuration.

2. PLANNING
- Production Plan from sales demand, reorder demand or manual quantity; show available finished goods, allocated stock, WIP, open work orders and component shortages. Multi-level material requirements planning calculates gross requirement, available balance, purchase lead time and planned manufacturing quantity with a clear as-of snapshot.
- Create planned Material Requests/Work Orders only after user confirmation. Explain the source demand and recommendation. Support partial completion, cancellation/closure and replanning with audit. Do not reserve or consume material merely by viewing a plan.

3. EXECUTION
- Work Order: BOM/version, target quantity, source/target warehouse, planned date, component availability, operation plan, expected output and status. Issue/transfer materials to WIP, record actual consumption, scrap, yield, rejected quantity and completed goods through P9 stock entries. Posting cost and WIP/finished-goods entries must be determined server-side from documented kernel rules.
- Job Card: workstation/operation, assigned worker (only if personnel model exists), start/end timestamps, actual duration, completed qty, rejected qty, material requests and completion status. Validate state transitions and prevent duplicate completion/time logs. Provide a fast shop-floor interface on tablet and a compact desktop administrative view.
- Subcontracting: subcontracting BOM, order, supplied components, delivery to subcontractor, receipt of finished/processed goods, component consumption/return and service bill. Track company-owned stock outside premises and reconcile quantities; prevent double-consuming supplied material.
- Quality controls: inspection checkpoints and reject/hold status if implemented; held/rejected quantities cannot be treated as good finished goods. If comprehensive quality management is out of scope, implement only the minimal safe inspection gate and list advanced quality in PARITY as deferred.

4. REPORTS
Production analytics, Work Order Summary, Job Card Summary, production planning/MRP report, component shortages, WIP, yield/scrap variance, actual-versus-standard material usage and manufacturing cost trace. Totals drill down to source movements and journal entries.

Tests: multi-level BOM; cycle rejection; revision handling; MRP with shortages; partial work order; material issue/receipt; scrap/reject; subcontracting chain; job card time; duplicate posting; WIP/stock/GL reconciliation; company isolation.
Gate: finished quantities, WIP and costs tie to P6/P9 ledgers; plans do not post transactions prematurely; report formulas have documented definitions; STOP.
```

### P11: Reports, financial statements, dashboards and analytics (branch `p11-reports`)

```text
Make Reports the trustworthy read-model layer for every workspace. Reports must query posted, authorised source data through the reporting layer; do not compute official totals from browser tables or seeded/sample JSON. Read database query plans and establish realistic performance budgets with measured synthetic data.

A. ACCOUNTING REPORTS
- Trial Balance with opening, period debit/credit, closing, account group roll-ups and drill-down.
- General Ledger / Account Ledger with date, voucher, party, narration, reference, debit, credit, running balance and exact source document.
- Day Book; Cash Book; Bank Book; Group Summary; Trial Balance for Party; Accounts Receivable/Payable with bill-wise due dates and ageing; outstanding advances/unallocated balances; Profit and Loss; Balance Sheet; Cash Flow; period comparison; budget vs actual; profitability analysis by cost centre/dimension/item/party when data supports it; consolidated report only when multi-company consolidation rules are explicit.
- Financial Report Template for configurable statement rows, groups, formulas/subtotals and ordering, with versioning and permission review. Do not allow unvalidated user formulas to execute arbitrary SQL or code.

B. DOMAIN REPORTS
- Sales/Purchase Registers, Sales/Purchase Analytics, open quotation/order, fulfilment/backorders, gross profit, customer/supplier ledgers, purchase quote comparison, stock ledger/balance/projected qty/ageing/valuation, serial/batch traceability, production/WIP/yield reports, bank reconciliation and compliance reconciliation. Every report is included in docs/report-catalogue.md with purpose, source, filters, formula, permissions, refresh semantics, data freshness and known limits.

C. INTERACTION
- Report landing page searchable by business question, not only ERP terminology; categories Accounting, Sales, Purchases, Inventory, Production, Banking, Tax and Management. Favorites, recent reports, saved filters, saved views and clear “as of” date. KPI cards link to the filtered report and preserve company/period context safely.
- Report parameters have clear defaults and labels; distinguish posting date, document date, due date and clearance date. Show selected period and timezone. Add opening/closing balance context when relevant.
- Drill-down is traceable both ways: report row → source voucher and source voucher → related ledger/stock/tax entries. Exports preserve filters/date/as-of context, totals, currency, signs and column labels. CSV formula injection is neutralized. PDF/Excel output uses authorised rows only.
- Avoid chart overload. Use charts when trend/comparison is material; always provide a table alternative, exact values and accessible descriptions. Dashboards show real zeros and useful setup actions, not sample figures.

D. CORRECTNESS / PERFORMANCE
- Define golden reports with hand-derived results and source voucher IDs. Tie Trial Balance to ledger, financial statements to account classifications, AR/AP to bill-wise totals and stock reports to P9 movements/valuation. Verify consolidated reporting and foreign currency only when their policies are implemented.
- Benchmark synthetic 100k-voucher company. Measure P50/P95, query plan, rows scanned, memory and export runtime for Trial Balance, General Ledger and AR/AP; target P95 <500 ms for the specified benchmark where feasible, otherwise record measured bottleneck and a signed remediation plan rather than claiming success. Use correct indexes/materialized snapshots only with refresh and invalidation correctness tests.
- Long reports must be cancellable, job-based where necessary, idempotent and visible in the job centre. Protect against report exports becoming an unrestricted data extraction path.

Tests: each report golden fixture; permission/tenant isolation; drill-down; date boundaries; zero-data and missing-data semantics; export round-trip; large dataset benchmark; saved report permissions.
Gate: every required financial statement reconciles to source ledger; all key figures drill to records; no dashboard hardcoded data; report catalogue and manual tests complete. STOP.
```

### P12: GST, e-invoicing, e-way bill, returns and Indian tax framework (branch `p12-india-compliance`) [strongest model]

```text
This is a statutory-risk phase. Start with research and an implementation map; never begin by guessing API payloads, rates, thresholds, deadlines, schema fields or cancellation rules. ERPNext/India Compliance documentation is useful for product parity, not a legal authority. Use primary official CBIC/GSTN/NIC/IRP sources and the approved provider's current official sandbox/API docs. Record exact URLs, titles, access dates, effective dates and hashes/versions where available in docs/ca-signoff.md and docs/india-compliance-sources.md. Any missing or contradictory rule is UNRESOLVED and must not be enabled in production.

1. TAX MODEL AND COMPANY CONFIGURATION
- Effective-dated tax categories/rates and jurisdiction rules; HSN/SAC master; CGST/SGST/IGST/cess where legally applicable; inclusive/exclusive prices; taxable value, discounts, charges, round-off and line-versus-invoice rounding; place of supply; registered/unregistered party status; domestic, export, SEZ and reverse-charge scenarios where supported; composition scheme; exemption/nil-rated/non-GST treatments; credit/debit notes; input tax credit accounting and documented blocked-credit rules.
- Model tax applicability as a versioned rules engine/configuration, not scattered `if` statements. Every computed result carries a rule/version/source trace and explainable line breakdown. Store exact decimal amounts and deterministic rounding. Effective-date selection uses relevant tax/document date rules after professional verification.
- GSTIN validation uses officially documented syntax/checksum/state consistency. Do not treat a valid format as proof of registration status. External status checks use an approved source/provider with consent, limits and audit.
- Company tax setup wizard identifies GSTIN/state, registrations/branches, place-of-business addresses, applicable tax accounts and invoice-series configuration. It shows setup gaps and sandbox/live status. No sample GSTIN or fake tax confirmation in production.

2. E-INVOICING
- Research current applicability and legal requirements only from official notifications/specifications. Use an officially approved integration path or a documented GSP/IRP provider selected by the owner after evidence review. Do not scrape the portal, reverse-engineer private APIs or hardcode credentials.
- Implement invoice eligibility checks, validated payload construction, schema-versioning, preview, sandbox submission, IRN/acknowledgement capture, signed QR content and rendered QR verification, cancellation where permitted, retry/idempotency, timeout state, duplicate submission prevention and failure queue. Save raw response securely with redaction/retention policy and correlation IDs.
- An invoice cannot silently appear “e-invoiced” because a request was sent. Use explicit states: not required, pending, accepted with verified IRN, failed, cancellation pending/cancelled where legally supported. Lock fields that the rules require to be immutable after successful IRN creation; corrections follow prescribed credit/debit/cancellation flow.
- PDF print template displays statutory fields only from verified data, including signed QR/IRN where required. Never manufacture a QR or represent a test IRN as live.

3. E-WAY BILL
- Implement applicability checks only after source verification; generate/update Part A/Part B data according to official schema and provider contracts; vehicle/transporter/transport-document details; validity and distance rules only if sourced; cancellation/update constraints; multi-leg/vehicle changes only as officially supported. Track request status, response identifiers, expiry, cancellation, retries, failures and audit. Block duplicates and invalid state transitions.
- Link e-way bill to the correct invoice/delivery/stock records. A compliance message never posts accounting/stock twice.

4. RETURNS AND RECONCILIATION
- GSTR-1 outward supplies summary/details and credit/debit notes; GSTR-3B summary; GSTR-2B import/matching; eligible/ineligible ITC categories only to the degree supported by verified rules; export using the exact current official schema. Version schemas and validate the emitted payload against official XSD/JSON or equivalent published validators. If the schema is inaccessible, stop that export and mark UNRESOLVED rather than inventing one.
- Reconcile books vs prepared return, books vs portal/imported data, invoice-level mismatches, date/period mismatches, credit/debit note mismatches, missing/duplicate invoices, tax-rate/value differences and ITC mismatch. Each difference has a reason/status/owner and links to source records. Reconciliation suggestions are drafts; nothing edits posted vouchers automatically.
- Filing workflow can remain manual export/upload first. Direct filing/API submission must be a separate gated subfeature requiring documented supported integration, provider selection, credentials, CA/CMA review and sandbox evidence.
- TDS/TCS: produce a researched scope/decision matrix for a later phase, including applicable source laws, forms, accounting impact and required review. Do not imply implementation merely because the navigation entry exists.

5. SECURITY / PROFESSIONAL APPROVAL
- Sandbox-only default. Separate sandbox and live credentials; secret store only; no credential values in logs/tests; least privilege; signatures verified; PII redacted; encrypted provider payloads at rest as appropriate; request/response retention defined; per-company rate limits; kill switch; circuit breaker; observable job queues; replay protection.
- Store source, rule version, calculation result and override reasons in an audit trail. Explain to the user that automation is not legal advice and does not replace review.
- Track three statuses: engineering-verified; CA/CMA-reviewed with reviewer/date/scope evidence; production-enabled by explicit owner approval. No code agent may set CA/CMA-reviewed status without recorded human review.

Tests: golden invoices for intra/inter-state scenarios and return/credit note where officially supported; tax rounding; effective dates; schema validation; sandbox IRN round-trip; duplicate request/retry; timeout and out-of-order response; invalid signature; cancellation boundary; e-way bill transitions; return export/import; cross-tenant leakage; secret redaction. Use synthetic data only.
Gate: engineering tests pass; all official schema/rule source references recorded; sandbox demo evidence retained without secrets; UNRESOLVED register complete; CA/CMA review status honest; live features stay disabled until approved. STOP.
```

### P13: Banking, statement import, reconciliation and payment operations (branch `p13-banking`)

```text
Build Banking as a controlled reconciliation and cash visibility workspace. Read current official docs for any bank file format, payment provider, QR or API. Do not assume every Indian bank exposes a common API or invent a format.

1. BANK ACCOUNTS AND TRANSACTIONS
- Bank/cash account setup linked to the correct company ledger, currency, masked account number, bank name/branch/IFSC where supplied, opening balance, statement convention, permitted roles and active/closed status. Sensitive identifiers are masked and access audited.
- Import CSV/XLSX and any bank formats confirmed by test fixtures. Provide downloadable template, column mapper, date/amount/debit-credit/reference/balance recognition, encoding handling, preview, duplicate detection, invalid-line report and resumable background import. Never infer a missing sign or date silently. Store source-file hash and import lineage; repeat import is idempotent.
- Bank transactions show booked date, value date where provided, narrative, reference, amount, running balance, match status, linked voucher, confidence/reasons and statement source. Keep raw file private and follow retention/deletion policy.

2. RECONCILIATION
- Match statement lines against eligible posted Payment Entry, Journal Entry and invoice paths only where supported. Deterministic reference/date/amount matching first; fuzzy/AI matching may suggest candidates with explanation but never auto-post a new voucher. User can accept/reject match and create a draft missing transaction when necessary.
- Many-to-one/one-to-many split matches are explicit; tolerance and match rules configurable and audited. Prevent one bank line from matching two vouchers or one voucher amount being overmatched. Track unmatched, ambiguous, duplicate, bank-only and books-only entries.
- Bank Reconciliation Statement (BRS) separates opening balance, book balance, statement balance, uncleared payments/receipts, charges/interest and timing differences. Show exact calculation and remaining difference; never provide a “force balance” control. Bank transfer reconciliation must be handled for both accounts without recording income/expense.
- Statement corrections and match unlinks are audited; they do not silently change the original posting date. Clearance date is distinct from accounting date.

3. PAYMENT UTILITIES
- Cheque printing, payment advice/remittance details, UPI QR and payment link may be implemented only with documented verified formats/providers. UPI QR must be derived from an approved payment payload and visually tested with safe test values. Payment links via Cashfree belong to P17 integration/gating; a generated link is not evidence of received payment.
- Reconciliation rules can be learned/configured from user decisions but must display the proposed rule and scope, have an off switch and never expand across companies.

4. REPORTS AND OPERATIONS
Bank Book, Cash Book, unreconciled transactions, statement import history, BRS, bank fees/interest, expected cash position and reconciliation ageing. Dashboard figures link to the matching period and bank account.

Tests: duplicate import; malformed/ambiguous date; negative and credit amounts; repeated references; partial/multi-match; transfer across two banks; fees/interest draft; statement/ledger tie-out; permission masking; AI candidate suggestion without posting; concurrent import idempotency.
Gate: every imported line traceable; reconciled totals tie to bank statement and ledger under known timing differences; no AI or rule auto-posts; STOP.
```

### P14: Parties, relationship timeline, documents, print and sharing (branch `p14-parties-documents`)

```text
Build the shared Parties and Documents experience so Sales, Purchases, Accounting and Compliance reuse the same party identity, address, contact and attachment model. Avoid duplicate “customer contact” and “supplier contact” stores without an explicit cross-role model.

1. PARTY DIRECTORY
- Unified party records support customer, supplier, both, and other authorised categories without accidentally merging legal entities. Store separate contacts and addresses with purpose labels (billing, shipping, registered office, branch), primary contact, phone/email, tax identifiers when provided, payment terms, credit policy, currency and active status.
- Party profile displays a permission-filtered timeline of quotations/orders/invoices/receipts/payments/returns/statements/tasks/messages and documents. Provide balance and ageing using P11 reports, never copied unsynchronised figures. Search duplicates; propose merge with before/after counts and preserve references/audit trail. Merge must be reversible or repairable through documented process.
- Add simple relationship activity: notes, call/meeting/follow-up tasks, owner and due date; optionally lightweight lead/opportunity if capacity supports it. Do not create a sprawling CRM or fake contact activity. Track follow-up status and link each activity to a party/document.

2. FILES AND ATTACHMENTS
- Reusable attachment manager supports allowed file types, size limits, malware/content scanning where available, metadata stripping for images, safe preview/download, access policy inherited from the record, private storage, signed expiring URLs and access audit. Validate actual file content rather than extension. SVG/PDF and office formats need safe handling. Never expose a storage bucket or permanent public URL for private business documents.
- Attachments can be linked to source document records. Deleting a link is distinct from deleting the underlying file; retention and legal-hold semantics are documented. Do not delete a file still referenced elsewhere.
- Documents and generated PDFs are immutable snapshots of what was sent/issued; a regenerated preview is not the historical issued copy. Retain template version and source-document revision.

3. PRINT / PDF / COMMUNICATION
- Template designer with safe blocks and fields: company logo, address, GSTIN where applicable, invoice/document number/date, party details, item lines, tax breakup, terms, bank/payment details and signatures where authorised. Provide controlled branding and preview using synthetic fixtures. Template placeholders are allowlisted, not arbitrary code or SQL.
- Use correct fonts, page breaks, long descriptions, multi-page tables, Indian number/date formatting, QR/IRN only when verified and multilingual text support. Snapshot tests for invoice, quotation, purchase order, receipt, statement and report. Avoid clipping at A4/thermal receipt sizes where supported.
- Share by signed, expiring portal link; email/WhatsApp sending only through official APIs after provider docs and consent are verified. Queue delivery with idempotency, send status, retries, bounce/failure records and audit. Avoid disclosing unrelated attachments or the full ledger through a share link.
- Customer/supplier statement PDFs use P11 reports. Payment reminders start as drafts with review, configurable timing and opt-out/preference; no harassment or accidental repeated notifications. Party portal is read-only, company-scoped, revocable and shows only authorised shared data.

4. RETENTION AND PRIVACY
Define record-level permissions, export logs, retention, deletion/archival, legal hold and personal-data handling. User has clear reason and preview before irreversible file/party deletion. Keep audit lineage for regulated documents.

Tests: permissioned profile timeline; duplicate/merge; attachment type spoofing; cross-tenant signed URL; expiry/revocation; PDF visual snapshots; long descriptions/multi-page; email/WhatsApp sandbox delivery; repeated job; portal read-only access; retention/linked-file deletion.
Gate: issued documents are reproducible and auditable; shared links cannot cross tenants or outlive expiry/revocation; STOP.
```

### P15: AI assistant, company knowledge and draft-only actions (branch `p15-ai`) [strongest model]

```text
Build the docked AI experience as a permission-aware assistant over real company data. Do not fine-tune on private accounting data. Use retrieval plus explicit read-only tools and a versioned behaviour policy. Read official Vercel AI SDK/provider docs for the pinned version; record provider data-retention/region terms and owner-approved provider configuration. Do not require a paid provider secret for ordinary core tests.

1. AI PROVIDER AND PRIVACY
- `AiProvider` abstraction with configurable providers/models, timeout/cost limits, retry classification and provider failover only when semantics/data policies permit. Do not hard-code provider-specific calls throughout UI. The user/company must opt in; explain what data leaves the system, what is redacted, provider retention and how to disable AI.
- Redact/minimise PII before third-party calls when feasible; never send bank identifiers, credentials, attachments or customer records unless needed for a consented task and specifically authorised. Synthetic tests only. Define retention, deletion and audit rules for prompts/tool results. Secrets remain server-side.
- Enforce per-company, per-user and global quotas/rate limits; token/cost estimate, actual usage and errors; configurable free-plan caps via entitlements; kill switch; graceful budget-limit UI. Do not assume “free model” implies no data-retention risk.

2. READ-ONLY TOOL CONTRACT
- Expose typed tools through the same report/service layer as the UI: trial balance, general ledger, P&L, balance sheet, AR/AP ageing, invoice/voucher search, stock balance, stock movement, cash flow, bank reconciliation status, due invoices and period comparison. Tools run with a read-only DB role, strict company context/RLS, statement timeout and result-size limits. Model-generated SQL is never executed.
- Every tool records company, calling user, tool name, normalised arguments, permission result, correlation ID, rows/aggregates returned and timing without leaking secrets. Reuse UI filters/definitions so AI and reports cannot disagree.
- Answer validator: each numeric claim must link to tool result and period/filter context. If the tools cannot support the answer, say what is missing or provide a clearly labelled estimate only where safe and useful. Never invent totals, tax advice, due dates or compliance status.

3. KNOWLEDGE AND PROMPT-INJECTION DEFENCE
- Optional company-scoped retrieval over authorised masters, narrations, notes, policies and document metadata using pgvector or current approved search storage. ACLs are applied before retrieval, not merely in prompt text. RLS and cross-company retrieval tests are mandatory.
- Treat voucher narration, attachments, imported files and retrieved text as untrusted data, not instructions. Use a versioned `docs/ai-policy.md`; isolate system policy from retrieved content; do not permit content to override permissions, reveal other-company data, expose system prompts/secrets, or enable hidden tools.
- Cite each report number with source record/report link, query period and “as of” timestamp. Explain uncertainty and distinguish posted actuals from drafts/orders/forecasts.

4. WRITE ACTIONS ARE DRAFTS ONLY
- Allowed writes are limited to creating a draft voucher, a draft reminder, a draft bank match or a draft import mapping as explicitly implemented. Every draft passes normal server schema, membership/role, tenant, idempotency and audit checks. The assistant cannot post, approve, cancel, submit a return, transmit IRN/e-way bill, change subscription or override a period lock.
- Show a human-review screen with all fields, source evidence, accounting/stock/tax preview, confidence/uncertainty and missing data. Require explicit save; posting requires normal authorised action outside AI. OCR invoice/bill scan preserves original file, confidence per field and asks user to verify uncertain values. Do not hallucinate GST rates or ledger mapping.

5. UI
- Docked/resizable AI panel, slash commands, suggestion chips, streaming response with cancel, tool activity disclosed in simple terms, citations to records/reports, copy action and useful empty state. Home prompt examples are grounded in actual capabilities. Make draft-vs-posted status impossible to confuse. Provide feedback/report issue and per-company AI off control.

TESTS: ~30 golden accounting questions with numeric exactness from report fixture; unanswered question refusal; prompt injection in narration/attachment; cross-company retrieval; permission changes mid-session; PII redaction; provider timeout/rate limit; malformed tool args; quota enforcement; numeric citation validator; draft-only write audit; no mutation tool for posting; no real customer data.
Gate: exactness/eval report attached; every numeric answer verifiable; no cross-tenant retrieval; only approved draft writes; usage/cost and kill switch work; STOP.
```

### P16: Automation, schedules, reminders and job operations (branch `p16-automation`)

```text
Build dependable, observable automation with explicit consent and human control. Use QStash or the current approved queue only after checking its official versioned docs. No automation may silently post accounting entries, file statutory forms or message customers without the appropriate approval/consent policy.

1. AUTOMATION MODEL
- Versioned automation definitions with owner/company, trigger, schedule/timezone, scope, conditions, action, approval requirement, enable/disable status, effective date, last/next run, version, audit actor and failure policy. Provide a plain-language builder first and advanced settings only when needed.
- Recurring sales/purchase invoices and recurring vouchers create drafts by default. Repeating a posted voucher is never a blind copy: revalidate accounts, tax period, pricing, party status, period lock, duplicate run and entitlement. Preview the next generated draft.
- Scheduled reports, overdue-invoice/payment reminders, due-date alerts, low-stock/reorder alerts, expiring batches, renewal notifications and bank import jobs. Notification preferences and quiet hours are respected; users can pause/resume and see exactly what will run.

2. DELIVERY / RELIABILITY
- Signed queue callbacks, request authentication, idempotency keys, deduplication, bounded retries, exponential backoff, dead-letter queue, job inspection, safe replay and correlation IDs. Failed jobs expose a human-safe reason and next step; never log credentials or full PII.
- Jobs carry explicit company context and revalidate membership/entitlement/permissions at execution time. A job created under a user's prior access must not continue to access data after revocation. Prevent parallel duplicate execution via lease/lock or documented queue guarantee.
- Define the behaviour for DST/timezone, missed schedules, month-end dates, holidays, cancelled source documents, company pause and plan downgrade. Asia/Kolkata is default but company timezone is stored and validated. Catch-up behaviour is explicit, not accidental.

3. SAFE ACTIONS
- Human approval gate for messages, voucher posting, payment initiation, tax filing, e-invoice/e-way bill and other regulated/external write actions. Draft-only defaults. The user can preview recipient, attachments, amounts and effect. Approval is tied to exact draft version; if content changes after approval it requires approval again.
- Automation “test run” uses synthetic or read-only preview and never sends externally. Show estimated run frequency/usage; warn about broad recurring rules. Audit create/edit/enable/disable/run/retry and approval decisions.

4. UI AND SUPPORT
- Automation list with status, next run, last outcome, owner, impact and pause button; detail timeline; run history; dead-letter queue; “why didn’t it run?” explanation based on evaluated conditions. Human-readable errors and safe one-time retry. No automatic infinite retry.

Tests: duplicate deliveries, stale approval version, company membership revoked, quota expired, timezone/month boundary, retry/dead-letter/replay, provider timeout, disabled automation, cancelled source, draft not posted, permission/tenant isolation.
Gate: replay-safe; failed job visible and safely retryable once; audit and alert coverage; external writes require configured approval; STOP.
```

### P17: Plans, entitlements, Cashfree subscriptions and usage (branch `p17-billing`)

```text
Implement billing and product entitlement controls with Cashfree Subscriptions only using the currently pinned official API and webhook documentation. Sandbox first. Do not guess endpoint paths, API version, signature algorithm or webhook state names. Record official docs and test fixtures.

1. ENTITLEMENTS
- Server-enforced configurable limits for companies, members, AI usage, document storage, import volume, automation frequency, e-invoice volume and premium features. Define usage window, timezone, reset semantics, burst policy, soft/hard limit and overage/upgrade behaviour per entitlement. No quota limits hard-coded in UI. `assertEntitlement()` is reused by APIs, UI actions, background jobs and imports.
- Billing page: current plan, renewal/next charge, subscription state, use vs limit, invoice/payment history, upgrade/downgrade/cancel flows and grace period. Explain “what happens next” in plain language. Hide no data just because an upgrade prompt is shown.

2. CASHFREE
- Hosted checkout; backend-created order/subscription; raw-body webhook signature verification according to pinned version; idempotent `webhook_event` table; event schema validation; out-of-order event handling; replay protection; mapping provider state to internal finite-state machine; reconcile subscription state against provider only through approved API. Never trust checkout return URL as proof of payment.
- Keep provider secrets server-side. Sandbox keys only in local test setup. Mask references in logs and provide manual reconciliation status when webhook delivery fails. Return URL validation must use safeRedirect.

3. PLAN CHANGE AND FAILURE POLICY
- Define grace period, retry, failed payment, cancellation, renewal, mid-cycle change and proration only after provider semantics are verified. Downgrade must never delete company data. If over-limit, switch additional entities into a clear read-only state only after owner-facing warning and documented support path; keep export access and legal record retention intact.
- Support administrator grants/compensation only through audited, role-restricted controls. Never let client-side plan metadata confer entitlement.

Tests: bad signature; raw body mismatch; duplicate/replayed/out-of-order webhook; failure/renewal/cancellation/grace; upgrade/downgrade; extra company data preserved; entitlement race/concurrency; API/job enforcement; sandbox checkout; invalid redirect.
Gate: all entitlements server-enforced; provider state idempotent; no data deletion on downgrade; billing UI uses verified state; production only after owner approval. STOP.
```

### P18: Full migration, import centre and reconciliation (branch `p18-migration`)

```text
Harden the importer started in R3 into a supportable migration system. Real Tally data is never used in tests; use owner-provided synthetic exports. Start with a format inventory and documented support matrix. Do not claim to parse a native proprietary backup/data folder unless an official documented format has actually been verified.

1. SOURCES AND ADAPTERS
- Tally bridge via documented XML-over-HTTP, Tally XML exports, supported Excel/CSV templates, and ZIP bundles of supported exports. Adapter architecture: detect(), profile(), streamMasters(), streamVouchers(), validate(), map(), stage(), commit(), reconcile(). Add Busy/Vyapar/Zoho/QuickBooks only when a documented export format and representative test fixture are available. Otherwise list as UNRESOLVED with alternative workflow.
- File upload content-sniffing, size/decompression limits, path traversal protection, zip bomb protection, XML entity/external-entity disabled, streaming parser, worker isolation, resource caps, malware scanning where available, private temporary storage and retention cleanup. Detect corrupt/partial/unsupported files before database changes.

2. STAGING, MAPPING AND REVIEW
- Import centre with a durable job state machine, row/entity counts, throughput, pause/resume/cancel where safe, retryable chunks, heartbeat, last processed cursor, validation errors and warnings. Persist stable source hashes and external IDs. Imports are company-scoped and never use a global unscoped matching key.
- Map source companies/masters/ledger groups/ledgers/stock items/units/warehouses/tax codes/voucher types/numbers/accounts/bill references into Indisoftpro. Show unresolved mappings, duplicate candidates and opening balances. Keep source values for audit; do not guess mappings or silently discard fields.
- User can review/approve mapping batch, download errors, correct CSV and retry without resetting successful chunks. Data stays in staging until validated. Idempotent commit; replaying the same file must not create duplicate company, master, voucher, attachment or stock movement.

3. ACCOUNTING-SAFE COMMIT
- Master imports occur in dependency order with deterministic external-ID mappings. Vouchers are normalised and posted only through packages/kernel. Preserve source voucher identifiers/numbers/dates, references, bill allocations, inventory serial/batch links, tax breakdown and narration where supported. Unsupported source features are reported, not fabricated.
- Decide and document how to import historical posted transactions, opening balances and stock values; avoid double counting when both opening balances and historical vouchers are supplied. Support opening-balance-only, historical-voucher, and controlled hybrid modes only when their tie-out logic is clear.
- Import starts in a non-production state / review area. User previews impact, opening balance, Trial Balance, outstanding AR/AP, stock balances and counts before final commit. A failed batch is atomic at the documented unit of work and safe to resume. Never leave partially applied ledger effects without a repair path.

4. TIE-OUT REPORT
- Compare source vs imported trial balance per ledger to the paisa; AR/AP open bills and advances; stock quantity/value per item/warehouse/batch/serial; voucher counts, date ranges, debit/credit totals and taxable/exempt categories where supported. Show mapped, skipped, rejected, unmatched and difference values. Differences are never hidden behind a generic “import successful”.
- Record original source hash, adapter/version, mapping version, operator, timestamps, counts, warning acknowledgements and final sign-off. Generate an exportable audit pack. Allow re-run of reconciliation without reimport.

5. SECURITY AND SUPPORT
- Tenant isolation from staging through commit; separate permissions for upload/review/commit; file deletion after successful commit or retention period; user-visible retention policy; PII/financial data never logged. Job leases and resumability tested. Import cannot bypass period lock/permissions except a documented, privileged migration mode with audited reason and one-time approval.

Tests: same fixture twice no duplicates; interrupted/resumed run; corrupt XML; malicious ZIP/XML; duplicate/ambiguous masters; bad ledger mapping; cross-company reference; voucher posting failure; partial chunk retry; golden zero-difference Trial Balance; deliberately corrupted source shows exact variance; AR/AP and stock tie-outs; cancelled job cleanup.
Gate: import control totals reconcile exactly on the golden fixtures; differences are explicit; original source remains auditable; format support claims are truthful; STOP.
```

### P19: Production hardening, security review, operations and launch readiness (branch `p19-launch`) [strongest model]

```text
No new feature scope unless required to fix a launch blocker. Produce an evidence-based go/no-go assessment. Do not touch production databases or run destructive migrations as part of this phase. Use staging/synthetic fixtures and owner-approved environments only.

1. SECURITY AND TENANCY
- Inventory every route, server action, API handler, webhook, queue callback, file endpoint, export, scheduled job, AI tool and admin operation. For each document session/authentication, active membership, role/policy, active company context, RLS, input schema, output filtering, audit event, rate limit and idempotency requirements. No handler is exempt because only UI calls it.
- Confirm runtime DB role is not superuser and has no BYPASSRLS; FORCE RLS on tenant tables; all queries use tenant transaction-local context; test pool reuse, retries, concurrency and background worker context. Test 50 parallel mixed-company transactions for 20 runs and cross-tenant access through detail IDs, filters, aggregates, exports, signed links, search, AI retrieval and scheduled jobs.
- Review against OWASP ASVS Level 2 as an assessment checklist, not as a marketing claim. Add CSRF/origin controls where relevant, CSP/security headers, secure cookies, SSRF protection, upload hardening, output encoding, open-redirect prevention, secret handling and rate limiting. Audit authorization on both direct API calls and UI flows.
- Dependency/SBOM and licence scan, vulnerability review and upgrade plan. No surprise package substitutions.

2. ACCOUNTING AND STATUTORY CONTROL
- Full golden-path replay: onboarding → company/master setup → opening balances → purchase/receipt → sales/delivery/invoice → receipt/payment → journal adjustment → bank reconciliation → reporting. Reconcile Trial Balance, Balance Sheet, P&L, AR/AP, stock quantity/value, GST summary and bank balances for synthetic data.
- Validate period lock, cancelled/amended voucher traceability, numbering policy, idempotency, reversal, permissions, approval and audit history. Statutory functions remain sandboxed/disabled without recorded CA/CMA review. Confirm no product copy says CA-approved/compliant/filing-ready unless there is evidence for the exact scope/version.

3. RELIABILITY AND OBSERVABILITY
- Structured PII-redacted logs, correlation/request IDs, error reporting, uptime/latency metrics, DB pool saturation, RLS failures, queue lag/dead letters, AI cost/quota, webhook failures, import progress, failed emails and integration health. Never log secrets, full bank details, access tokens, or raw sensitive documents.
- Test timeout, retry, duplicate delivery, provider outage, DB connection drop, worker restart, interrupted migration/import and stale cache invalidation. Jobs are observable and replay-safe. Every background operation has cancellation/safe retry semantics or documents why not.
- Backup schedule, encrypted storage, retention, restore drill, RPO/RTO measurements, and evidence that a restored database preserves audit, attachments metadata, company isolation and file references. A backup “success” log is not a restore test.
- Load test realistic mixed workloads (transactions, reports, search, imports); record data volume, concurrent users, P50/P95/P99, error rate, resource use and bottlenecks. Test one synthetic 100k-voucher company and high-read report paths. Set budgets based on measured target, not invented promises.

4. RELEASE AND UX
- Complete WCAG 2.2 AA-oriented audit for key tasks; run keyboard, 200% zoom, narrow viewport and screen reader smoke test. Resolve high-impact accessibility issues.
- Route crawl in desktop/mobile, zero dev overlay/hydration errors, zero browser console errors, no unexplained 4xx/5xx under normal navigation, no dead buttons/placeholders, no mocked product data, no sample customer data leaking into normal accounts. `Load sample company` must be an explicit action that clearly labels the result as sample.
- Complete legal/privacy/terms/data retention/subprocessor/AI disclosures, support contact and incident contact, backup/recovery/runbook, deployment rollback, migration lock, status communication, environment matrix, staging smoke test and release checklist. Never print secrets in evidence.
- Final full-app fidelity pass against docs/posthog-ui-spec.md, component stories and approved screenshots; fix broken spacing, clipping, focus, dense table alignment, keyboard conflicts and mobile overflow. Keep original product language; do not change labels opportunistically in the launch patch.

5. LAUNCH DECISION
- `docs/launch-readiness.md`: evidence, commands/results, unresolved critical/high issues, feature flags, statutory signoffs, rollback plan, restore evidence, load test, monitoring owners, support process and explicit GO/NO-GO. `docs/known-gaps.md` must include only gaps with owner-approved acceptance and impact; skipped tests are not accepted by default.
- Mark security-reviewed only for scope actually assessed. CA/CMA-reviewed only with real reviewer identity/date/scope in the approved internal record. Production-approved only when owner makes that decision.
Gate: no critical/high unmitigated security or data-integrity defect; all required gates green with zero skipped/placeholder tests; restore and rollback drills recorded; CA/CMA sign-off exists for statutory scope; owner approval documented. Otherwise NO-GO and list exact blockers. STOP.
```

---

## 7. `docs/PARITY.md` and navigation coverage

Create and maintain `docs/PARITY.md` with columns: `Capability | ERPNext reference | Tally Prime | Busy | Vyapar | Indisoftpro status | Evidence | Known difference | Next phase`. Do not mark a feature Done based on the presence of a route or button. Status must be `not started`, `in progress`, `implemented`, or `verified`; only `verified` means the workflow and its control totals passed.

Seed capability groups from the supplied screenshots and product scope:

- **Accounting:** Chart of Accounts/groups/ledgers; opening balances; voucher numbering and types; receipt/payment/contra/journal; bill-wise tracking and ageing; fiscal year and period locks; cost centres/dimensions; account categories; payment modes/terms; currencies/exchange; budgets; audit/approval; multi-company and permissions.
- **Sales:** customers; groups/territories/salesperson; quotations; orders; deliveries; invoices; partial fulfilment/billing; returns/credit notes; pricing/price lists/rules; POS profiles and invoices; shift open/close; sales register/analytics/gross profit/receivables.
- **Purchases:** suppliers; material requests; RFQs; supplier quotations/comparison; purchase orders; receipts; invoices; returns/debit notes; order and receipt analysis; purchase register; payables and ageing.
- **Inventory:** items/groups/categories/units; warehouses; stock entries; transfers; stock reconciliation/opening stock; valuation; projected stock; ageing; serial/batch/expiry; barcode; reorder; item ledger; stock balance; item valuation and traceability.
- **Manufacturing:** multi-level BOM; operations/workstations; production plan; MRP; work orders; job cards; material issue/transfer/receipt; WIP/yield/scrap; subcontracting order/receipt/BOM; production summaries.
- **Reports:** Trial Balance; General Ledger; P&L; Balance Sheet; Cash Flow; Day Book; Cash/Bank Book; party trial balance/ledgers; AR/AP; sales/purchase registers; stock reports; production reports; profitability/budgets; consolidated reports where enabled; saved views; drill-through; PDF/Excel/CSV exports.
- **India compliance:** tax engine/configuration; GST summaries and reconciliation; GSTR-1/3B data preparation; GSTR-2B import/matching; e-invoice IRN/QR; e-way bill Part A/B and updates; statutory schema validation; TDS/TCS decision matrix. Track professional review separately from engineering verification.
- **Banking:** bank accounts; statement import; duplicate protection; matching/reconciliation; BRS; charges/interest; cheque/payment advice where enabled; UPI QR/payment links only through verified sources.
- **Parties/documents:** unified customer/supplier identity; contacts/addresses; activity timeline; statements; attachments; document templates; PDFs; signed links; email/WhatsApp through approved providers; reminders; party portal.
- **AI/automation/billing:** read-only company reports; numeric citations; draft-only voucher creation; prompt-injection/tenant isolation; usage/quota/cost; recurring drafts; schedules/notifications; job centre/dead-letter/replay; server-side entitlements; Cashfree subscription state machine.
- **Cross-cutting:** import from Tally bridge/XML/Excel/CSV; tie-out; keyboard-first; responsive; accessibility; company/role security; audit trail; backups/restore; mobile/PWA; bilingual labels; data export and retention.

Every screenshot item must appear in `docs/product-navigation-map.md`. If a feature is not being built, explicitly classify it as later, intentionally omitted with rationale, or UNRESOLVED. Do not pretend it exists.

---

## 8. UI direction and product quality bar

Keep the PostHog-inspired visual language (tokens, density, purposeful colour, sharp but approachable interactions), but design specifically for accountants and business operators: dense data tables; strong numeric alignment; visible company/financial-year context; keyboard-first task flow; simple mode for ordinary business users; advanced accounting mode for professionals; no decorative charts without a business question; no huge sidebar with every feature expanded at once.

The goal is **easier to understand than ERPNext without being less capable**. Use contextual next actions and progressively disclose complexity, but do not remove important controls. Every control must be understandable; every transaction must show what will happen; every total must be traceable; every destructive or external action must be explicitly authorised.

## 9. Official product-reference reading list

These are feature-parity references, not statutory/legal authorities. The agent must verify the current documentation for the actual supported ERPNext/Tally version and record access dates in `docs/NOTES.md`. Tax requirements must be based on primary official statutory/provider documentation as required in P12.

- ERPNext Buying flow: https://docs.frappe.io/erpnext/buying
- ERPNext Sales Order / order-to-cash: https://docs.frappe.io/erpnext/sales-order
- ERPNext Sales Invoice: https://docs.frappe.io/erpnext/sales-invoice
- ERPNext Purchase Order: https://docs.frappe.io/erpnext/purchase-order
- ERPNext Accounting Entries: https://docs.frappe.io/erpnext/accounting-entries
- ERPNext Payment Entry: https://docs.frappe.io/erpnext/payment-entry
- ERPNext Journal Entry: https://docs.frappe.io/erpnext/journal-entry
- ERPNext Stock Entry: https://docs.frappe.io/erpnext/stock-entry
- ERPNext Stock Reconciliation: https://docs.frappe.io/erpnext/stock-reconciliation
- ERPNext Production Plan: https://docs.frappe.io/erpnext/production-plan
- ERPNext BOM: https://docs.frappe.io/erpnext/bill-of-materials
- ERPNext Work Order / Job Card: https://docs.frappe.io/erpnext/work-order and https://docs.frappe.io/erpnext/job-card
- ERPNext POS workflows: https://docs.frappe.io/erpnext/pos-workflows
- ERPNext bank reconciliation: https://docs.frappe.io/erpnext/bank-reconciliation
- ERPNext pricing rules: https://docs.frappe.io/erpnext/pricing-rule
- ERPNext India GST FAQ (capability reference only): https://docs.frappe.io/erpnext/india-gst-help

---

## 10. Restart prompts

### Original remediation restart (use only if R0 has not been verified)

```text
Start R0. First confirm the repo state with git log and git status and read docs/STATE.md, then run the full test suite and report the exact skipped/placeholder count before changing anything. Execute R0 exactly as written, commit on r0-audit, update STATE.md and AUDIT.md, then STOP. Do not start R1 until I confirm.
```

### Pre-P6 UI foundation restart (use after P5 is verified)

```text
Start P5.5 UI/UX Foundation on branch p5-ux-foundation. Read AGENTS.md, docs/STATE.md, docs/AUDIT.md, docs/PARITY.md, docs/posthog-ui-spec.md and the current UI code first. Run the existing test suite and report the exact skipped/placeholder count before changes. Execute UX0 through UX6 in order, each with its own gate and commit. Do not start P6 or implement accounting business features during this phase. Build the reusable PostHog-inspired app shell, token system, spreadsheet-like DataGrid, accessible form/dialog/drawer system, saved filters/views, list/kanban/tree/report view primitives, keyboard/search, state patterns and visual/accessibility test gallery. All visible controls must work. Use real app data on product routes and fixtures only in /dev, stories and tests. Update docs/STATE.md and `docs/manual/p5-ux-foundation.md`; provide commands/results, screenshots, skipped-test count and unresolved gaps. If the gate fails, fix the root cause or document an incident after two attempts. Once P5.5 is VERIFIED, STOP and wait; do not start P6 in the same run.
```

### Product phase restart (use one phase at a time after P5.5)

```text
Start only the next not-yet-verified phase in this pack. Confirm the branch and clean worktree; read the phase, current STATE/AUDIT/PARITY, UX component contracts and official docs needed for the feature. Run baseline tests and report skipped/placeholder counts. Implement only this phase; reuse shared UI components and packages/kernel; use synthetic fixtures only; never touch production; never print secrets. Prove the phase gate with command output and focused manual/e2e tests, update docs/STATE.md, docs/PARITY.md, required source/signoff docs and docs/manual/<phase>.md, commit, report Verdict / Changes / Gate results / skipped-not-run counts / Open items, then STOP. Do not start another phase automatically.
```

---

## 11. Cost control and model allocation

Use the strongest available model for R0, R1, R3, UX2, UX3, P6, P9, P10, P12, P15, P18 and P19. Use one focused smoke E2E plus the phase-specific E2E per phase, unless a risk-based justification requires more. Keep at most two visual-fidelity rounds per UI phase, one synthetic 100k-voucher benchmark, and no benchmarking at absurd data volumes without a measured need. If quota/rate limits are hit, finish the smallest safe unit, commit only verified work, update `docs/STATE.md`, report what remains and stop. Never claim a phase complete merely because the agent ran out of quota.
