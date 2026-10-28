# Indisoftpro V10 - Five-Phase Continuation Book

Save as `docs/Indisoftpro_Phase_Prompts_v10.md` beside the v9 book. V10 replaces v9's run order and scope. The v9 phase blocks stay as the detailed spec, looked up by ID (for example V9-4C).

## 0. How to use

1. Paste the STOP ORDER into the running agent first (it is in the chat reply). Wait for its report.
2. Start a FRESH agent session for each phase. A 65-phase persistent session keeps growing its context, which costs credits and degrades quality. The handoff files below make fresh sessions cheap and safe.
3. Each session gets: the V10 COMMON HEADER (section 3), then ONE phase prompt (section 4). Phases run in order 1 to 5.
4. If an agent dies mid-phase (credits, crash), paste the RESUME PROMPT (section 6) into a new session. It reads `docs/v10/STATE.md` and continues from the last committed sub-step.
5. Use your strongest model for the sub-steps marked \[STRONG\]. Cheaper models are fine elsewhere.
6. Rough effort, not a promise: Phase 1 about 3-4 days, Phase 2 about 1.5, Phase 3 about 4-5, Phase 4 about 2, Phase 5 about 1.5. Credits, not calendar, are the real limit, so scope is cut hard below.

## 1. Decisions this book makes (amendments to v9)

- D1 Five phases: (1) UI overhaul and separate surfaces, (2) Tally migration of masters, (3) accounting core, (4) AI and automation, (5) pricing and finish. v9 IDs are reused as sub-steps.
- D2 Order fixes. v9 forms (V9-5A) need units and formatting (V9-2B), so 2A and 2B move into Phase 1. Tally voucher, stock and bill-wise import (V9-10A/B) needs the documents module (V9-8B), so it lands at the end of Phase 3. Tally masters repair, which is what makes every screen empty today, is Phase 2.
- D3 Design direction amends v9 A.7. Base look is Claude-like: warm neutral surfaces, soft borders, generous whitespace, one confident accent, calm type (Inter or Geist, 13-14px base, tabular figures for money), a docked chat panel. Vivid colour (Monday-style) is used only for data: status chips, module accents, chart series, group colour coding. Pattern reference only, no copied assets or branding. The agent records final tokens and contrast ratios in ADR-006.
- D4 Table engine is pre-decided (ADR-005): TanStack Table + Virtual with a custom grid layer for DataGrid; tree views via TanStack expanding rows. Skip the v9 multi-library bake-off. Measure only the chosen engine at 100k rows. AG Grid Enterprise stays forbidden.
- D5 Deferred to post-beta (kept in v9, not run now): e-invoice and e-way bill (V9-9B/9C, need GSP credentials anyway), Busy/Vyapar adapters and migration journeys (V9-10C/10E), competitor Excel presets, PWA unless time remains (V9-14C), copilot queue (V9-13G) unless time remains.
- D6 Accuracy wording. The agent can prove arithmetic, balance, tie-outs, idempotency and tenant isolation with tests. It cannot prove statutory correctness (GST rates, place of supply, TDS, depreciation). Those stay development data, labelled For review, with production flags false until a real CA/CMA review is recorded. Never write CA-approved without a recorded review.
- D7 Tally wording. Promise beta users: every record is imported or listed with a reason, and a reconciliation report shows Tally totals against ours. Do not promise zero data loss until reconciliation passes on real company exports.

## 2. Handoff protocol (this is what makes credit cut-offs survivable)

The agent maintains three things:

1. `docs/v10/STATE.md`: single source of truth, rewritten after EVERY sub-step commit.
2. `docs/v10/handoff/phase-N.md`: written at the end of each phase.
3. Small commits on the phase branch (`v10-pN-topic`), WIP commits allowed with a `wip:` prefix, merged to local master only when the sub-step gates pass.

STATE.md template:

```text
# STATE (updated <ISO time>)
Phase / sub-step in progress: <e.g. 1.4 design system>
Branch: <name>   HEAD: <short sha>   Integrated to master: <yes/no, sha>
DONE (v9 IDs + commit sha + gate evidence file): ...
IN PROGRESS: what exists, what is missing, exact files touched
NEXT ACTION: the single exact next command or task
FAILING / PARTIAL: test names, root cause so far, diagnosis doc path
DECISIONS MADE (with reason): ...
OWNER ACTIONS PENDING (env NAMES only, never values): ...
HOW TO VERIFY STATE: commands to re-run (typecheck, tests, replay migrations)
```

Phase handoff file template: what was built (routes, tables, packages), how to run it locally, gate results with commands and exit codes, known defects, what the next phase may assume, what it must not touch, owner actions.

## 3. V10 COMMON HEADER (paste first in every session)

```text
INDISOFTPRO V10 COMMON HEADER
Repo: D:\\indisoftpro-accounting (Windows PowerShell, Docker Desktop).
Read in this order: AGENTS.md; docs/v10/STATE.md if it exists; docs/Indisoftpro_Phase_Prompts_v10.md (this book); then ONLY the v9 phase blocks named by the sub-step you are on (docs/Indisoftpro_Phase_Prompts_v9_Autonomous_Master_Agent.md).
From v9 still binding: the Master-Agent Delivery Contract, Section C constitution E1-E14, data tiers (LOCAL_DOCKER for all tests and destructive work; SUPABASE_DEV only via the guarded runner and namespaced tests; PRODUCTION forbidden), status vocabulary, evidence rules, git safety rules (never reset/clean/force-push, never touch owner files, never push, never deploy, never run production migrations).
V10 overrides v9 on: phase order, scope, design direction (D3), table engine (D4), deferred list (D5), stop rules.
RULES
1. After EVERY sub-step: run its gates, commit, rewrite docs/v10/STATE.md. Never batch more than one sub-step between STATE updates.
2. A sub-step that fails its gates is marked PARTIAL in STATE.md with root cause and a diagnosis doc. Never merge it to master. Continue independent sub-steps.
3. If the owner pastes a STOP ORDER, obey it immediately: finish only the current atomic edit, commit WIP, write STATE.md, report, stop.
4. At phase end: write docs/v10/handoff/phase-N.md, merge gate-passing work locally, then STOP and report (A verdict, B changes, C gate table with commands and exit codes, D risks, E owner actions, F git state). The owner starts the next phase in a fresh session.
5. Never print secrets or connection strings (host/db/user only). Env NAMES only. No customer data in logs or docs.
6. Every UI deliverable: real data, all states (loading, empty teaching, error with reference id, forbidden), keyboard-operable, screenshots at 1440, 768, 390 px, axe zero serious/critical, tokens only, shadcn only, i18n keys en/hi.
7. Every money/quantity path: decimal strings, no Number or parseFloat. Every tenant table: forced RLS plus a cross-tenant denial test.
8. Do not invent tax rates, sections, schema versions or rounding rules. Cited data only, production flags false.
```

## 4. The five phases

### PHASE 1 - Foundation, identity, design system, separate surfaces (branch prefix `v10-p1-`)

```text
OBJECTIVE: Replace the whole front end. Two separate Next.js apps: apps/accounts (accounts.indisoftpro.com: Google sign-in, onboarding, add-company) and apps/app (app.indisoftpro.com/{companySlug}/...: the product). Separate layouts, separate shells, shared code only through packages/*. The old UI is frozen in apps/legacy and never deployed. Locally use accounts.indisoftpro.localhost:3001 and app.indisoftpro.localhost:3000.
SUB-STEPS (each ends with gates, commit, STATE.md)
1.1 Foundation (V9-0A, 0B, 0C, 0D). Audit the real repo first: whatever the previous agent already finished is reused, not redone; list it in STATE.md. Monorepo, boundary lint, env tiers, target guard, governance docs.
1.2 [STRONG] Identity and tenancy (V9-1A, 1B). Better Auth with Google only, shared parent-domain cookie, mocked Google in CI, returnTo allowlist, companies, memberships, roles, slugs with history, identical 404 for unknown and foreign slugs, provisioning, cross-tenant suite.
1.3 Core extraction and formats (V9-2A, 2B). Kernel public API with characterization tests, units and conversions, Indian number/date/document formatting.
1.4 Design system and shell (V9-4A, 4B, 4C, 4D). Direction D3. Sidebar with module groups, top bar with command palette, company and FY switchers, docked slot for the assistant, page archetypes, state components, dev-only gallery excluded from production.
1.5 Forms, accounts app, settings (V9-5A to 5F). FormKit, EntityCombobox with add-new, deterministic autofill with provenance, full-page master forms (parties, items, accounts, banks, units), the accounts-surface sign-in and onboarding wizard ending in a handoff to app/{slug}/home, and Settings pages (company, FY and locks, numbering and formats, users and roles, audit log).
1.6 Tables and charts (V9-6A short, 6B, 6C, 6D). Write ADR-005 per D4 with a 100k-row measurement of the chosen engine only. DataTable (simple, server-driven, saved views), DataGrid (spreadsheet, tree, editable line-entry preset), charts and cards kit.
GATES: both apps build and run on separate hosts; mocked-Google sign-in on accounts lands on app/{slug}/home; accounts bundle proven free of product-shell code; lint:boundaries green; no raw HTML controls or hex colours (lint); axe zero serious/critical and screenshots at 1440/768/390 for shell, a form page, a table page and the onboarding wizard; migrations replay from empty on LOCAL_DOCKER; cross-tenant suite green; 100k-row table numbers reported as measured.
NOT IN THIS PHASE: Tally, invoices, AI, billing.
OWNER INPUTS (none block coding; all have mocks): Google Cloud OAuth client and redirect URIs, SUPABASE_DEV project ref and app-role password in .env.local, domain and DNS for later deployment.
```

### PHASE 2 - Tally onboarding repair and masters migration (branch prefix `v10-p2-`)

```text
OBJECTIVE: Make the Tally import honest and complete for masters. Last known state: groups imported, 711 ledgers quarantined, zero vouchers/stock/contacts, stopped at the VoucherTypes checkpoint, and every screen empty because of it.
SUB-STEPS
2.1 Diagnose (V9-3A). Read-only counts and reason codes on SUPABASE_DEV; reproduce the failing payload shapes locally with synthetic names; hypothesis table PROVEN/DISPROVEN/UNTESTED.
2.2 Fix test-first (V9-3B). Failing tests first, then normalization fixes. Every rejected record carries a specific, actionable reason code. No silent drops. Amounts are decimal strings.
2.3 [STRONG] Migration engine (V9-3C). Canonical staging, SourceAdapter interface, Tally masters adapter, resumable and idempotent, per-stage progress, quarantine catalogue, lineage. Groups to account groups, ledgers to accounts (and parties for debtors/creditors via a visible mapping table), stock units/groups/items to units and items.
2.4 Migration Center v1 (V9-7A). /{company}/import in the new product: source picker, upload or bridge connect, stage progress, mapping grid, quarantine table with reason filter and Retry, run history, data-lineage doc, dev-only row-count panel.
RULES: never delete or truncate SUPABASE_DEV data; if a wipe is needed, write the proposal in the owner-action ledger. Show vouchers as pending until Phase 3.6, never as zero presented as truth. Opening balances only through the kernel opening-balance path.
GATES: kill-and-resume gives the same final state; importing the same fixture twice gives zero duplicates; UI counts equal database counts; two-company tests prove isolation and non-zero values per screen; every quarantined record has a reason shown in the UI.
OWNER INPUTS: confirm the Tally demo company may be re-imported through the new Migration Center on SUPABASE_DEV, then run the import yourself once and paste the counts. Counts only, no names or amounts.
```

### PHASE 3 - Accounting core (branch prefix `v10-p3-`)

```text
OBJECTIVE: Everything a small Indian business needs daily, on the verified kernel: invoices, bills, receipts, payments, stock, reports, dashboard, and the Tally voucher import with reconciliation.
SUB-STEPS
3.1 [STRONG] Kernel certification (V9-2C, 2D). Benchmarks with EXPLAIN on a 5M-line generated set (LOCAL_DOCKER only), index fixes where evidence supports it, concurrency and property suites, nightly integrity job (green on clean data, red on a corrupted copy). Report numbers as measured against the Quality Bars; explain each miss.
3.2 Tax data (V9-8A). Effective-dated tax_rate/tax_rule, HSN/SAC resolver reading only cited rows, place-of-supply table with UNRESOLVED, cess, reverse charge, round-off config. Production rows disabled.
3.3 [STRONG] Documents and stock (V9-8B). Invoices, bills, credit/debit notes, receipts, payments as draft, preview, post through the kernel; allocations (partial, over, advance); party_outstanding and stock_balance projections with drift tests; unit-aware weighted-average stock.
3.4 Transaction pages (V9-8C, 8D, 7C, 7D). Full-page sales invoice, purchase bill, receipt, payment, contra, credit/debit note on the DataGrid line-entry preset; PDF and share link; day book; journal voucher. Preview must equal posted lines exactly.
3.5 Reports and dashboard (V9-11A, 7B, 11B lite). Trial balance, ledger, day book, P&L, balance sheet, cash and bank book, aging, stock summary, GST summary; drill-down from every figure to the voucher; PDF and Excel export; Home dashboard widgets only when their data exists.
3.6 [STRONG] Tally vouchers, stock, bill-wise, reconciliation (V9-10A, 10B, 10F). Vouchers import through the kernel as import-posted with source_guid; unsupported types to the unmapped queue; reconciliation report (Tally trial balance and outstanding versus ours) and an import certificate.
3.7 STRETCH in this order, only if 3.1-3.6 are green: bank import and reconciliation (V9-8G), GST returns data and 2B matching (V9-9A), recurring documents (V9-8H), order pipeline (V9-8E), advanced inventory (V9-8F), fixed assets and TDS hooks (V9-9D), Excel masters importer (V9-10D).
GATES: golden invoice and stock fixtures tie to the ledger; projection drift zero; allocation property tests; numbering gapless under concurrency; TB debit equals credit; P&L net equals balance-sheet reserves movement; AR aging equals the receivables control account; reports equal the on-screen numbers; Tally fixture reconciliation shows zero unexplained difference or lists every exception; keyboard-only posting of an invoice; axe and 390px on every new page.
OWNER INPUTS: negative-stock and valuation defaults (weighted average and block-negative are used if unanswered); two or three anonymised Tally exports for 3.6; a practising CA/CMA for the later review (they do not block this phase).
```

### PHASE 4 - AI and automation (branch prefix `v10-p4-`)

```text
OBJECTIVE: Indi, a docked assistant that answers questions about the business in English, Hindi and Hinglish with interactive, formatted outputs, plus autofill and automation that prepare work for humans. AI never writes to the books.
SUB-STEPS
4.1 Report registry (V9-11C). Typed, tested, read-only named report functions with Zod params, authorization and drill-down references. This is the only data Indi can touch.
4.2 [STRONG] AI foundation (V9-13A). AiProvider interface (Gemini adapter plus a deterministic mock), redaction before any external call, consent record, quotas, structured output, evaluation harness, boundary test proving no import path from AI or automation to kernel or document writers, prompt-injection corpus that fails closed, AI-off mode.
4.3 Indi (V9-13B). Dock (side panel on desktop, drawer on mobile): Ask (business questions through the registry; numbers must equal registry results exactly, answers cite report, period and filters and render tables and charts inline), Help (software questions with citations to help articles, or say not found), Do (opens prefilled drafts). Writes are refused.
4.4 Natural-language drafts (V9-13D). Commands like invoice Sharma 5000 for 3 days or got 5000 from Sharma by UPI become validated drafts or a clarification, never posted vouchers.
4.5 AI autofill and categorization (V9-13C). Existing matches first, then validated reference data, then ranked suggestions. HSN/SAC accepted only if present in cited reference data.
4.6 Automation (V9-13F). Payment reminders (email first), anomaly alerts, bank-match suggestions, cash-flow summary, explain-this-number. Idempotent, audited, quota-bound.
4.7 Scan-to-draft (V9-13E). Bill or receipt image/PDF to a draft bill with confidence flags and a human review screen; duplicate detection; malicious-file rejection.
4.8 STRETCH: review queue (V9-13G).
GATES: 50-question golden eval measured against the registry (report the pass rate, do not claim a threshold the owner has not agreed); injection tests via invoice and narration text; zero write tools (test); redaction tests; latency and cost reported as measured; every AI feature usable with AI switched off.
OWNER INPUTS: Gemini (or chosen provider) key in .env.local by NAME, consent and privacy copy approval, conversation retention period. Without a key everything runs on the mock provider.
```

### PHASE 5 - Pricing, hardening, finishing touches (branch prefix `v10-p5-`)

```text
OBJECTIVE: Turn the product into a sellable SaaS beta with multiple companies per account, plans, billing in sandbox, branding, security and release readiness.
SUB-STEPS
5.1 Entitlements and metering (V9-12A). Plans as DATA, server-side requireEntitlement() in every entitled action, per-company usage counters, graceful downgrade (read-only, never deletion). Default plan shape, which the owner overrides: Starter (1 company, few users), Business (several companies, more users and AI credits), Practice (many companies and accountant seats). Limits and prices are config the owner edits, not constants in code.
5.2 Cashfree subscriptions, sandbox only (V9-12B). Hosted checkout, raw-body signature-verified idempotent webhooks, state machine (active, grace, cancelled, expired), billing pages. Forged and replayed webhooks change nothing.
5.3 [STRONG] Security (V9-14A). Threat model, authorization sweep (every route and action through defineRoute/defineAction/defineWorker), CSP per host, open-redirect and host-header tests, cookie audit, dependency and secret scans, cross-tenant matrix over every tenant table.
5.4 Reliability and deployment (V9-14B). Structured logs with PII redaction, health endpoints, backup/restore drill on LOCAL_DOCKER, two-host deployment doc (domains, DNS, TLS, env promotion Docker to DEV to PROD), rollback runbook.
5.5 Branding and polish. Name, logo, favicon, wordmark and token tweaks; pricing page; Beta label; For review labels on GST outputs; onboarding emails (Resend); terms and privacy stubs (legal review is the owner's); empty-state copy; final 1440/768/390 screenshot sweep of every screen with a fix list.
5.6 STRETCH: PWA and offline drafts (V9-14C).
5.7 Release readiness (V9-14D) and final handoff (v9 Section K). check:signoff must FAIL a simulated production run while any release-blocking CA/CMA item is PENDING.
GATES: server-side denial for every entitlement with the UI bypassed; webhook forgery and replay tests; security suite green; restore drill reproduces a known dataset and the integrity job is green afterwards; full end-to-end journey on LOCAL_DOCKER: mocked Google sign-in, create company, import Tally fixture, create invoice, post, receive payment, view reports, ask Indi, upgrade plan in sandbox.
OWNER INPUTS: Cashfree sandbox keys, plan prices, Vercel and domain setup, a CA/CMA for tax and report review, legal review of terms and privacy. The product is not production-ready until the CA/CMA items are CA/CMA-REVIEWED.
```

## 5. Owner input checklist (the whole list, by phase)

| Phase | You provide                                                                                                    | Needed for                                                     |
| ----- | -------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| 1     | Google Cloud OAuth client and redirect URIs; SUPABASE\_DEV ref and app-role password in .env.local; domain     | live sign-in smoke test, DEV runs, deployment. Mocks cover CI. |
| 2     | Permission to re-import the Tally demo company on DEV; paste back counts                                       | real-data confirmation                                         |
| 3     | Two or three anonymised Tally exports; valuation and negative-stock choice (defaults exist); a CA/CMA lined up | voucher import proof; production tax data review               |
| 4     | AI provider key; consent and retention wording                                                                 | live AI; mock works without                                    |
| 5     | Cashfree sandbox keys; plan prices; legal review; CA/CMA review                                                | billing smoke test; launch gate                                |

## 6. RESUME PROMPT (for a fresh session after credits or a crash)

```text
<paste the V10 COMMON HEADER>
You are resuming Indisoftpro mid-programme. Do not redo finished work and do not ask me to reconstruct state.
1. Read docs/v10/STATE.md and docs/v10/handoff/*.md.
2. Verify it against reality: git status, git branch --show-current, git log -10 --oneline, git worktree list, then the HOW TO VERIFY STATE commands. If STATE.md and the repo disagree, trust the repo, fix STATE.md, and note the difference in docs/v10/agent-run-log.md.
3. Preserve uncommitted work: inspect it, and if it belongs to the in-progress sub-step, finish or commit it as wip:. Never discard it.
4. Continue at the NEXT ACTION in STATE.md within the same phase (<N>). Follow the phase prompt in the V10 book (paste it below).
<paste the Phase N prompt>
```
