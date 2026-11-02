# Indisoftpro v12.1: production-grade prompt pack (R0 to P26, with UI kit U0 to U7)

Updated 29 Oct 2026. Extends v12 (26 Oct 2026). R0 to R3 are unchanged (only phase cross-references were renumbered). New in this revision: a UI/UX foundation block (U0 to U7) that must exist before the product screens, and a rewritten P5 to P26 that covers the full ERPNext sidebar surface (Accounts, Selling, Buying, Stock, Manufacturing, Assets, Projects, Quality) with friendlier India-first naming, AI assistance and automation on top, followed by GST, TDS/TCS, banking, documents, AI, automation, plans, migration and launch.

Built from: v12 pack, docs/STATE.md, docs/posthog-ui-spec.md, fidelity-p0/p1, ca-signoff.md, the owner's screenshots of the current app, and the owner's screenshots of the ERPNext sidebar (Selling, Accounts, Buying, Stock, Manufacturing and the icon rail showing Projects, Assets and Quality). ERPNext screens are used only as a feature checklist; nothing is copied (names, layout and code are our own).

---

## How to use this pack

1. Paste the **Master header v12.1** (section 2) at the top of every agent session, then paste exactly **one** phase prompt. One phase per session, one branch per phase.
2. Run order is fixed: **R0, R1, R2, R3, U0 to U7, P5 to P26**. The UI kit (U) comes before P5 because every master, voucher and report screen is built from it. If P5 was already started on the old tables and forms, U7 includes a migration step that moves those screens onto the kit.
3. Phases marked [strongest model] carry the highest risk (money, tenancy, statutory rules, large UI primitives). Use your best available model for them.
4. A phase is finished only when its Gate and the Definition of Done pass with evidence. Do not start the next phase until you confirm.
5. Phases P8 to P19 each follow the same template so you can review them quickly: GOAL, ERPNEXT SURFACE COVERED (what is being matched), OUR NAMES AND SIMPLIFICATIONS, DATA, RULES, SCREENS, REPORTS, AI FEATURES, AUTOMATIONS, PERMISSIONS, TESTS, GATE.

## What is new in v12.1 (and where the old phases went)

| v12 phase                 | v12.1 phase(s)                                                                                                                                                                                                                                                          |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| (none)                    | **U0 to U7**: tokens and primitives, DataTable (stock shadcn data-table, no custom spreadsheet engine), filters and saved views, multi-view (list, board, tree, calendar, report), forms and document page, app shell, charts/print kit, kit hardening                  |
| P5 Masters                | P5 Masters (rebuilt on the kit and entity registry)                                                                                                                                                                                                                     |
| P6 Voucher entry          | **P6** Accounting core (vouchers, payments, fiscal year, cost centres, tags, payment methods, credit terms, exchange rates), **P7** Administration (roles, CA access, custom fields, audit log, data import tool), sales/purchase/stock vouchers move into P9, P10, P11 |
| P9 (tax part)             | **P8** Tax engine core (GST calculation only, used by invoices from P9 onward)                                                                                                                                                                                          |
| P8 Inventory and orders   | **P9** Sell, **P10** Buy, **P11** Stock, **P12** Make and job work                                                                                                                                                                                                      |
| P7 Reports                | **P13** Reports and dashboards, **P14** Budgets, cost analysis and consolidation                                                                                                                                                                                        |
| (none)                    | **P15** Fixed assets, **P16** Projects and job costing, **P17** Quality (optional)                                                                                                                                                                                      |
| P9 (filing part)          | **P18** GST compliance (e-invoice, e-way bill, returns, reconciliation), **P19** TDS/TCS                                                                                                                                                                                |
| P10 Banking               | **P20** Banking                                                                                                                                                                                                                                                         |
| P11 Documents and parties | **P21** Documents, communication and parties hub                                                                                                                                                                                                                        |
| P12 AI layer              | **P22** AI layer                                                                                                                                                                                                                                                        |
| P13 Automation            | **P23** Automation and approvals                                                                                                                                                                                                                                        |
| P14 Plans                 | **P24** Plans, entitlements, Cashfree                                                                                                                                                                                                                                   |
| P15 Migration             | **P25** Full migration                                                                                                                                                                                                                                                  |
| P16 Launch                | **P26** Hardening and launch                                                                                                                                                                                                                                            |

---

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

Changes in v12: remediation phases first (R0 to R3), then the real accounting product (P5 onward) with a parity checklist, strict Definition of Done, a two-strike debugging rule, no mock data in product routes, HugeIcons, user/company separation with plan limits, and a Tally-bridge onboarding.

---

## 1. Decisions locked in v12

**Icons.** HugeIcons is the primary library (`@hugeicons/react` + `@hugeicons/core-free-icons`). Two facts to know, both checked on hugeicons.com / npm today:

- The free package contains **only the Stroke Rounded style**. Solid, duotone, twotone and bulk are **Pro** (paid, private npm registry, needs your licence).
- **Lucide is itself a stroke-only set**, so it cannot supply filled or duotone icons.

Therefore: stroke icons = HugeIcons free. Filled/duotone icons = **Phosphor** (`@phosphor-icons/react`, has `fill` and `duotone` weights; agent must confirm the licence) unless you buy HugeIcons Pro, in which case the agent switches those to `@hugeicons-pro/core-solid-rounded` / `core-duotone-rounded`. Lucide is removed from dependencies. All icons go through one wrapper in `packages/ui` so the source can change in one place.

**Identity model.** `user` (a person, global) is not `company` (a tenant). `membership(user, company, role, is_active)` links them. A user may own several companies, capped by plan entitlements (plans arrive in P24, the cap is already enforced server-side from R1). Account settings live on accounts._; company settings live inside app._.

**Onboarding import.** Three entry paths: Start fresh, Import via Tally bridge, Upload a file. Onboarding imports and reviews **company details only**; masters and vouchers continue as a resumable background import job that the user sees inside the app.

**Honest limit on "drop the Tally company file".** TallyPrime's native data folder/backup is proprietary and, as far as I know, not documented for third-party parsing. The agent must not pretend to parse it. Reliable inputs are (a) the live bridge through Tally's XML-over-HTTP interface, (b) Tally's XML exports, (c) Excel/CSV. Anything else (Busy, Vyapar, Zoho, QuickBooks) is added only after a documented format is found; otherwise it is recorded UNRESOLVED.

**AI.** "Trained on company data" is implemented as retrieval plus read-only report tools scoped to the company, not model fine-tuning (privacy, cost, accuracy). Universal behaviour rules live in a versioned policy pack. Free users get capped usage, subscribers more, all via entitlements.

---

---

## 1A. Decisions locked in v12.1

**1. Entity registry instead of hand-built screens for every master.** `packages/entities` holds one declarative definition per business object (ledger, party, item, quotation, work order and so on): fields and types, list columns, filters, supported views (list, board, tree, calendar, report), form layout, permissions, numbering series, workflow states, search fields, audit settings, print targets and a plain-English description the AI can read. The U-kit renders list, form, board, tree and detail pages from these definitions. Vouchers, POS, bank reconciliation and statutory screens are hand-built, but still compose the same kit. Escape hatch: a definition may override any screen, but it may not bypass the kit's data, permission or audit paths. This is how we cover ERPNext's breadth without ERPNext's "everything is a generic form" feel. It is not a no-code builder for end users in v1; users only get **custom fields** (P7).

**2. Names and navigation: simpler than ERPNext, still complete.** ERPNext shows every DocType in a long sidebar. We use three levels of disclosure:

- **Everyday**: what a shop owner or bookkeeper touches daily (Invoices, Receipts, Bills, Payments, Items, Parties, Reports).
- **Advanced**: shown when the company's business profile or a feature toggle needs it (Quotes, Sales orders, Challans, Purchase orders, Stock counts, Production, Job work, Assets, Projects).
- **Admin**: setup and settings, behind the company settings area, never in the main sidebar.
  Module visibility is driven by the company's **business profile** (Trader, Manufacturer, Service provider, Retail/POS, Professional/CA) plus explicit toggles in Company settings. Every module's first page is a **Home** that answers "what needs my attention" (overdue, pending approvals, drafts, setup progress, AI suggestions), not a link list. Search and the command palette accept both our names and ERPNext/Tally names as aliases, so "Journal Entry", "Delivery Note" and "Voucher" all find the right screen.

Naming map (ERPNext term, then Indisoftpro label, then why):

| ERPNext                       | Indisoftpro label                                                          | Note                            |
| ----------------------------- | -------------------------------------------------------------------------- | ------------------------------- |
| Selling (module)              | **Sell**                                                                   |                                 |
| Buying                        | **Buy**                                                                    |                                 |
| Stock                         | **Stock**                                                                  |                                 |
| Manufacturing                 | **Make**                                                                   | job work lives here             |
| Accounts                      | **Books**                                                                  |                                 |
| Banking                       | **Bank**                                                                   |                                 |
| Taxes                         | **GST and taxes**                                                          |                                 |
| Budgeting                     | **Budgets**                                                                |                                 |
| Customer / Supplier           | **Customers / Suppliers** (one **Party** record can be both)               |                                 |
| Customer Group                | Customer category                                                          |                                 |
| Territory                     | Region                                                                     |                                 |
| Sales Person                  | Salesperson (sales team)                                                   |                                 |
| Quotation                     | **Quote**                                                                  |                                 |
| Sales Order                   | **Sales order**                                                            |                                 |
| Delivery Note                 | **Delivery challan**                                                       | India term                      |
| Sales Invoice                 | **Invoice** (types: Tax invoice, Bill of supply, Export invoice, Proforma) |                                 |
| Purchase Invoice              | **Bill**                                                                   | expense bills and stock bills   |
| Material Request              | **Stock request**                                                          |                                 |
| Request for Quotation         | **Quote request**                                                          |                                 |
| Supplier Quotation            | **Supplier quote**                                                         |                                 |
| Purchase Order                | **Purchase order**                                                         |                                 |
| Purchase Receipt              | **Goods received (GRN)**                                                   |                                 |
| Payment Entry                 | **Receipt / Payment / Transfer** (one screen, three modes)                 |                                 |
| Journal Entry                 | **Journal voucher**                                                        |                                 |
| Stock Entry                   | **Stock movement**                                                         |                                 |
| Stock Reconciliation          | **Stock count**                                                            |                                 |
| Serial No / Batch No / Bundle | **Serial numbers / Batches**                                               | bundle hidden, internal         |
| BOM                           | **Recipe (Bill of materials)**                                             |                                 |
| Production Plan               | **Production plan**                                                        |                                 |
| Work Order                    | **Production order**                                                       |                                 |
| Job Card                      | **Shop-floor task**                                                        | off by default                  |
| Subcontracting                | **Job work**                                                               | India term, GST job work        |
| Chart of Accounts             | **Accounts (Chart of accounts)**                                           | tree                            |
| Chart of Cost Centers         | **Cost centres**                                                           | tree                            |
| Accounting Dimension          | **Tags (analysis dimensions)**                                             | project, branch, department     |
| Account Category              | **Report grouping**                                                        |                                 |
| Financial Report Template     | **Report layout**                                                          | Schedule III and simple formats |
| Mode of Payment               | **Payment methods**                                                        |                                 |
| Payment Terms Template        | **Credit terms**                                                           |                                 |
| Currency Exchange             | **Exchange rates**                                                         |                                 |
| Pricing Rule                  | **Discount and pricing rules**                                             |                                 |
| POS Profile / POS Invoice     | **POS counter / POS bill**                                                 |                                 |
| Fiscal Year                   | **Financial year**                                                         |                                 |
| Trial Balance for Party       | **Party-wise trial balance**                                               |                                 |
| Profitability Analysis        | **Profit analysis**                                                        |                                 |
| Consolidated Report           | **Group of companies report**                                              |                                 |

**3. Document lifecycle.** Every document type declares its states. Transactional documents use: Draft, Pending approval (only if a rule applies), Posted, Reversed or Cancelled (never deleted once posted). Non-posting commercial documents (quote, sales order, purchase order, stock request, production plan) use their own states plus Closed and On hold. Chains (quote to order to challan to invoice, or stock request to quote request to purchase order to GRN to bill) always show a progress bar and a "Create next" action that carries data forward and keeps the link. Posted accounting entries are immutable: amend means reverse and re-create with a link.

**4. AI and automation are layered in three tiers, and nothing posts by itself.**

- **Suggest**: read-only insight (explain this number, risks, reorder advice, duplicate warnings).
- **Draft**: creates drafts, filters and automation proposals that a human reviews (Hinglish entry, bill scan, reminder messages, PO drafts).
- **Auto**: runs on a schedule or event, but only produces drafts, notifications or queued messages. Auto-posting and auto-sending to third parties are off by default. An owner can enable them per automation, per document type, with a visible amount cap and an audit trail (decision for you in P23: keep the default "drafts only" or allow opt-in auto-post for recurring invoices).
  Every AI feature is a registered tool with a typed schema, entitlement key and eval cases (P22). Phases P8 to P21 list the AI and automation features they need; P22 and P23 build the shared engines they call.

**5. India-first behaviours are product features, not afterthoughts.** dd/mm/yyyy, lakh/crore grouping, amount in words in Indian style, financial year 1 April to 31 March, GST state codes, HSN/SAC, challans, job work, MSME payment tracking, Hindi/English labels, Hinglish drafting, UPI QR, WhatsApp sharing, CA access, Tally import.

**6. Tax and law references are pointers for research, not citations.** Several statutes change. The Income-tax Act, 2025 is understood to apply from 1 April 2026 in place of the 1961 Act, so section numbers named in this pack (for example TDS, 43B(h) style MSME rules, depreciation) may have been renumbered. The agent must find the provision that applies on the transaction date from the official source, record the URL and access date in docs/ca-signoff.md, keep a mapping if old and new numbers both matter, and mark UNRESOLVED when it cannot. Same for GST notifications, e-invoice thresholds, e-way bill rules and the DPDP Act and Rules.

**6B. UI components come from ReUI first (https://reui.io), then shadcn.** ReUI is a shadcn-based registry installed with the shadcn CLI (`@reui/` prefix) that copies source into the repo. Its 1,264 free shadcn components and 27 primitives are MIT; Pro blocks and some data-grid features need a paid licence. Every UI component is looked up there before anything is built (rule 15), the tier is recorded in docs/ui-sources.md, and Pro-only features are never recreated or stubbed without a licence. This replaces the earlier coss/Base UI-only sourcing; U0 resolves the Radix versus Base UI question.

**6A. Tables are stock, not custom (decision after the first U1 attempt failed).** A custom spreadsheet-style grid (range selection, fill-down, undo stack, formula parser, TSV paste) took 5+ hours and failed in both UX and function, so it is cancelled for good. Lists use a thin wrapper over the official shadcn Data Table (TanStack Table v8), optionally borrowing server-side filtering and URL-state patterns from openstatus data-table-filters if its licence allows. Line-item entry in vouchers uses a simple react-hook-form field array table (LineItemsTable). Bulk data entry goes through Excel templates and the P7 import tool. No later phase may reintroduce a spreadsheet engine; if a screen seems to need one, use a form, drawer or Excel import and tell the owner.

**7. Honest limits carried over.** Tally's native data folder cannot be parsed; bank file formats, cheque layouts and GSP/IRP details are researched per bank or provider and are UNRESOLVED until a documented specification is found. Direct return filing to the GST portal is out of scope until an approved route exists (P18).

---

## 2. Master header v12.1 (paste at the top of every session; replaces the v12 header)

```text
You are the sole engineer and accounting-rules researcher for Indisoftpro, an AI-first accounting and business-operations app for Indian small businesses (a Tally Prime / Busy / Vyapar / ERPNext alternative that is simpler, faster and more capable). Work autonomously: plan, build, test, fix, commit. Ask me only when blocked by a missing secret or an ambiguous statutory rule.
First read AGENTS.md, docs/STATE.md, docs/AUDIT.md, docs/PARITY.md, docs/ui-patterns.md (once it exists) and the entity definitions in packages/entities relevant to this phase. At the end of every session update docs/STATE.md.

STACK: pnpm Turborepo; apps/accounts and apps/app (separate hosts); Next.js App Router, TypeScript strict, Tailwind v4; UI components from the shadcn CLI registries, ReUI (https://reui.io, installed with `shadcn add @reui/<item>`) FIRST, then official shadcn, restyled with our tokens (docs/posthog-ui-spec.md); the official shadcn Data Table pattern (TanStack Table v8) wrapped once inside packages/ui/data-table, with TanStack Virtual only if a benchmark proves it is needed; react-hook-form with zod for forms; nuqs for URL state; Drizzle + postgres.js; Postgres with RLS (app role without BYPASSRLS, FORCE RLS); Better Auth; QStash; Resend; Vercel AI SDK behind AiProvider; Cashfree Subscriptions; Go Tally bridge. Icons: HugeIcons only through packages/ui/icons.

NON-NEGOTIABLE RULES
1. Docs before code. Before using any library API or config (Better Auth, Drizzle, Next, shadcn/ui, ReUI, TanStack Table/Virtual, react-hook-form, nuqs, Hugeicons, Cashfree, Tally, any government API), open the official docs for the pinned version and record the URL in docs/NOTES.md. Never guess route names, option names or file conventions.
2. Two-strike rule. If the same failure survives two fix attempts, STOP coding. Write docs/incidents/YYYY-MM-DD-slug.md (symptom, evidence, root-cause hypothesis, what was ruled out), then fix the root cause. No renaming directories, retrying randomly or adding workarounds to make an error disappear.
3. Tests that do not run do not count. A skipped, todo, empty or placeholder test is a FAILED gate. A skip is allowed only if listed in docs/known-gaps.md with my written approval. "NOT RUN" is a failure, not a pass.
4. No mock data in product routes. src/lib/mock.ts and any fixture may be imported only from tests, stories and /dev. Enforce with a lint rule. A "demo company" must be real rows created by an explicit "Load sample company" action.
5. Every screen has real data plus loading, empty, error, forbidden and offline states. Every mutation: zod validation, session, membership and role check, tenant context (withTenantTx only), audit row, idempotency key, row-version check where editable, typed error code mapped to a human message. No native alert/confirm/prompt (lint rule). No console.log (use the logger). No any.
6. Zero Next dev-overlay issues and zero browser console errors on every route touched; the e2e fails on either.
7. All URLs come from packages/config/urls.ts (env-validated APP_URL, ACCOUNTS_URL). Never hand-build a URL or redirect. All redirect targets pass safeRedirect().
8. Money: numeric(18,2) and decimal strings via decimal.js, never floats. Quantities and rates use the precision the entity declares (numeric(18,3) or (18,4) as documented). Dates: ISO in storage, Asia/Kolkata, displayed dd/mm/yyyy. Indian number grouping (lakh/crore).
9. Posting happens only through packages/kernel (ledger) and packages/stock-kernel (stock ledger, built in P11, which posts to the kernel). AI creates DRAFTS and answers only. Automations create drafts, notifications and queued messages only, unless the owner has explicitly enabled a documented opt-in with a cap (P23).
10. Never invent tax rates, sections, formats, thresholds, API fields or dates. Use a cited official source (URL + access date in docs/ca-signoff.md) or mark UNRESOLVED. Statuses: AI-verified, engineering-verified, CA/CMA-reviewed, production-approved. Never write CA-approved without a recorded review. UNRESOLVED means stop that item and continue the rest; it does not mean ship a basic version silently.
11. Security: one phase per branch; never push; never touch production; never print secrets (env NAMES only); only synthetic fixtures, never real customer or Tally data; migrations are forward-only and applied migrations are never edited.
12. Icons: only through packages/ui/icons. No lucide-react, no direct @hugeicons or @phosphor-icons imports outside packages/ui.
13. Evidence: show the command and result for every gate. Finish with Verdict, Changes, Gate results (with skipped/not-run counts), Open items, then STOP.
14. If quota or rate limit is hit: commit, update docs/STATE.md, stop.
15. Components come from ReUI and shadcn, not from scratch. Before building any UI component, search the ReUI registry (reui.io) and then shadcn; install it with the shadcn CLI, record the item name and licence tier (free MIT or Pro) in docs/ui-sources.md, and restyle it with our tokens. Build a custom component only when neither registry has it, and say so in docs/ui-sources.md. A ReUI Pro item may be used only if the owner has supplied a licence; never copy, scrape or recreate Pro source, and never stub a Pro feature silently: report it as BLOCKED (needs Pro) and continue. Kit only. Screens compose packages/ui and packages/entities. No ad-hoc tables, forms, dialogs, selects, date inputs or charts. Import boundaries are lint-enforced (for example @tanstack/react-table, react-hook-form and the chart library may be imported only inside their kit packages). Every list is a DataTable view with filters, sort, saved views and export. No custom spreadsheet-style grid engine anywhere (no range selection, fill, custom undo stack or formula parser). Every form is a FormKit form. Every record has the standard document page.
16. Naming: user-facing labels come from the naming map in section 1A and from i18n keys (English and Hindi). No hard-coded user-facing strings in components. Search aliases include the ERPNext and Tally names.
17. Performance budgets are measured, not assumed: list first render under 1 s for 50 rows, interaction response under 100 ms, tables stay responsive on a 100k-row dataset through cursor pagination (virtualise only if the benchmark shows it is needed), P95 server response under 300 ms for list queries and under 500 ms for core reports on the 100k-voucher benchmark company. Report the numbers in STATE.md.
18. Accessibility: keyboard-only completion of every flow touched, visible focus, correct roles and labels, colour never the only signal, axe checks clean. Target WCAG 2.2 AA (cite the spec URL in docs/NOTES.md).
19. AI hooks: every AI feature in a phase is added only as a typed tool or job registered with the AI layer, with entitlement key, redaction, eval cases and a "why this suggestion" explanation. Tools are read-only or draft-only. Model output is never executed as SQL or code and every number shown must come from a tool result.
20. Data safety: destructive actions use soft delete or reversal; posted records are never edited in place; every import, merge, bulk edit and automation run is previewable first, logged, and reversible or clearly irreversible with a typed confirmation.
21. Documents of record (invoice, challan, bill, voucher) keep a stable number, state, audit trail and PDF snapshot at posting time; later template changes never alter an already-issued document.
```

### Definition of Done v12.1 (applies to every phase)

- Typecheck, lint, unit, integration and the phase e2e are all green with **0 skipped and 0 placeholder** tests.
- Route crawl clean (no dev-overlay issues, no console errors, no 4xx/5xx on navigation), at desktop, tablet and phone widths.
- Tenancy test run for any new table: a second company cannot read or write it, including under 50 concurrent mixed-tenant transactions. Any new cross-company feature (consolidation, group reports) has an explicit deny test for non-members.
- Every new list, form and document page is generated from or registered in packages/entities and uses the kit; a screenshot of each at default and compact density is attached to the evidence.
- Keyboard-only e2e for the primary flow of each screen; axe check clean.
- AI and automation items from the phase are registered (tool or job), have eval or replay tests, and are listed in docs/ai-catalogue.md with tier, entitlement key and data they read.
- Docs updated: STATE.md (one "Done" section per phase, no duplicates, "Verified" separate from "Claimed", performance numbers included), PARITY.md rows moved, ca-signoff.md for any statutory item.
- A short manual-test script in docs/manual/<phase>.md that I can follow in 10 minutes, including at least one scenario in Hindi labels.

---

## 3. Phases

Order of work: R0, R1, R2, R3, U0, U1, U2, U3, U4, U5, U6, U7, P5, P6, P7, P8, P9, P10, P11, P12, P13, P14, P15, P16, P17 (optional), P18, P19, P20, P21, P22, P23, P24, P25, P26.

Dependency notes: P8 (tax engine) must precede P9 and P10 (invoices and bills need tax lines). P11 (stock kernel) must precede stock-affecting parts of P9, P10 and P12; the P9 and P10 phases therefore deliver the **non-stock** path fully (services and expenses) and the **stock path** is completed in P11, with golden tests re-run then. P13 reports are built incrementally: P6 to P12 each ship the reports they need, and P13 adds the report engine, builder, dashboards and the Tally-parity set.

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
Create packages/ui/src/icons with a thin <Icon /> wrapper around HugeiconsIcon and a typed re-export of the icons we use (core-free-icons, stroke rounded). Add Phosphor (fill/duotone weights) behind the same wrapper only for icons that need filled or duotone styles, and only if the owner has not supplied Hugeicons Pro; confirm Phosphor's licence in docs/NOTES.md. Replace every lucide-react usage in packages/ui, apps/app, apps/accounts and the shadcn, coss and ReUI-installed components, then remove lucide-react from every package.json. Lint rule: no import from lucide-react, no import from @hugeicons/* or @phosphor-icons/* outside packages/ui. Keep one accounting icon map (docs/icons.md) so the same concept always uses the same icon. Use the stroke width from the UI spec so icons match the 14px text density.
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
IMPORT CONTINUES IN APP: Import centre page with live progress, pause/resume, per-entity counts, unmapped queue, and a tie-out report (control totals of the source versus ours). The full data importer is hardened in P25.
Gate: e2e for fresh start, file path (synthetic Tally XML fixtures, invalid XML, oversized file, wrong format), bridge path against a fake Tally HTTP server fixture, draft resume after refresh, finish retry without duplicates, second-company flow, logo upload rejection cases. Tests use Mailpit; no real Tally data anywhere.
```

### U0: Design foundations, primitives and component gallery (branch u0-foundations) [strongest model]

```text
Goal: one design system that every later screen uses, so that tables, forms and dialogs look and behave the same everywhere.

Read first: docs/posthog-ui-spec.md, the shadcn CLI and components.json docs, the ReUI docs and component pages (https://reui.io) and the primitive library each ReUI item is built on, Tailwind v4 theme docs, the WCAG 2.2 spec. Record URLs in docs/NOTES.md. Inventory every component currently in packages/ui and apps/* and write docs/ui-inventory.md (component, source, used where, keep/replace). COMPONENT SOURCE DECISION (first task, 1 hour max): ReUI describes itself as built on shadcn/ui with interactive primitives on Radix UI (some templates cite Base UI; verify per component). The app currently uses Base UI via the coss registry. Rule: ONE primitive library per component, never two layered. Check which base the ReUI items we need install on and whether components.json can select it; if ReUI items we need install on Base UI, keep Base UI; otherwise migrate the kit to the Radix-based shadcn style in this phase and remove coss. Record the decision, reasons and the migration list in docs/NOTES.md and docs/ui-sources.md. Create docs/ui-sources.md with a table: component, source (ReUI free, ReUI Pro, shadcn, custom), install command, licence tier. Then SOURCE-FIRST for every primitive below: ReUI free items to check first are Autocomplete, Number Field, Phone Input, Date Selector, Calendar, Combobox, Select, Time Picker, Stepper, Tree, Timeline, Sortable, Kanban, Filters, Frame and Table; use shadcn for the rest; custom only for domain components (Money, Quantity, GstinText, AmountInWords and similar) and for MoneyInput's shorthand parsing, built as a thin wrapper around the sourced input.

1. TOKENS (packages/ui/src/tokens, exposed through Tailwind v4 @theme): colour roles (surface, surface-raised, border, text, text-muted, accent, success, warning, danger, info, plus data-viz categorical palette that is colour-blind safe), light and dark themes, radius, elevation, focus ring, motion durations with prefers-reduced-motion, type scale with a TABULAR NUMERALS utility for all money and quantity cells, and two density modes (comfortable 36px rows, compact 28px rows) switchable per user and per table. Keep the PostHog-style chunky buttons and hairline borders from the UI spec.
2. PRIMITIVES (each with every state: default, hover, focus, active, disabled, loading, error, read-only; each with keyboard behaviour documented): Button (variants, sizes, icon-only, loading, split button), Input, Textarea (autosize), NumberInput, MoneyInput (rupee prefix, Indian grouping while typing, accepts shorthand such as 5k, 2.5L, 1cr and converts to a decimal string; negative and Dr/Cr modes), QuantityInput with unit, PercentInput, DatePicker and DateRangePicker (dd/mm/yyyy, type-to-enter, keyboard shortcuts t for today and y for yesterday, financial-year presets such as This FY, Last FY, This quarter, Last month, Custom), Select and Combobox (Base UI; searchable; async; virtualised for 10k options; "create new" row slot; keyboard typeahead), MultiSelect with chips, Checkbox, Radio, Switch, SegmentedControl, Tabs, Tooltip, Popover, DropdownMenu, ContextMenu, Dialog, Drawer (Sheet, right side, three widths), AlertDialog-style ConfirmDialog (typed confirmation for destructive actions), Toast (queue, undo action, request id on errors), Banner, Badge and StatusPill (semantic colours plus icon so colour is never the only signal), Avatar and EntityAvatar (logo or identicon), Skeleton, Spinner, ProgressBar, Stepper, Breadcrumbs, Kbd, KeyboardShortcutHint, EmptyState (illustration slot, headline, cause, primary action), ErrorState (typed error code, request id, retry), ForbiddenState, OfflineBanner.
3. DOMAIN DISPLAY COMPONENTS: Money (right-aligned, tabular, Dr/Cr suffix option, negative in parentheses option, lakh/crore grouping, compact "1.2 Cr" mode with full value in tooltip), Quantity, DateText (dd/mm/yyyy, relative on hover), PercentText, PartyChip, ItemChip, AccountChip, DocumentLink (number plus status pill plus hover preview), AmountInWords (Indian style), GstinText (with state badge), FinancialYearBadge.
4. LINT AND BOUNDARIES: no native select, no input type=date, no alert/confirm/prompt, no direct icon imports, no raw Intl.NumberFormat for money (must use Money utilities).
5. GALLERY: /dev/ui renders every primitive in every state, both themes, both densities, and in Hindi labels. Add Playwright visual regression screenshots for the gallery (three widths).
6. A11Y: axe run over the gallery; focus order and focus trap tests for Dialog, Drawer, Popover; Escape and outside-click behaviour specified.
7. docs/ui-patterns.md v1: when to use Dialog vs Drawer vs Page vs Popover; spacing rules; button placement (primary right); error copy rules (what happened, why, what to do; no jargon); empty-state copy rules.
Gate: gallery complete; lint rules active and fixing all violations in existing screens (list any deferred ones in AUDIT.md with the phase that removes them); axe clean; unit tests for MoneyInput shorthand and Indian grouping with at least 40 vectors (including negatives, zero, paise, 1,00,00,000 and invalid input); visual snapshots committed.
```

### U1: DataTable: stock shadcn data-table plus proven add-ons (branch u1-datatable) [time-boxed: one working day]

```text
WHY THIS CHANGED: the earlier plan asked for a custom spreadsheet engine (range selection, fill-down, undo stack, formula parser, TSV paste). A previous attempt spent 5+ hours on it and produced a component that was poor in both UX and function. We are NOT building that. This phase adopts what already exists, wraps it once, and ships.

HARD RULES FOR THIS PHASE
- Time box: one working day. Two-strike rule applies to every sub-step. If anything below is not working after the time box, fall back to Option B (stock shadcn data-table) and move on. Do not extend the phase.
- FORBIDDEN in this phase and in all later ones: custom cell-range selection, drag-fill, fill-down or fill-right, a custom undo/redo stack, a formula or expression parser, custom clipboard (TSV) handling, a custom virtual-scroll or focus-management engine, column-drag engines written by hand, cell-by-cell grid keyboard model. If a screen seems to need one of these, use a form or a drawer instead, and tell me.
- The table is a normal HTML table. Users edit data in forms, the row drawer or simple inline inputs, not in a spreadsheet engine.

STEP 1: DECIDE (30 minutes, then write docs/NOTES.md)
Open and read these in order, record URLs and the licence of each, then pick ONE base:
 Option A (preferred): ReUI's Table components (free, MIT; semantic table plus TanStack Table with click and Shift-click sorting, column filters, client or server pagination, column visibility, column resizing and row selection with bulk actions) installed via `shadcn add @reui/...`, which sit on the official shadcn Data Table pattern (ui.shadcn.com/docs/components/data-table). ReUI's own site is inconsistent about whether its Data Grid is free or Pro (the home page lists a free Data Grid on TanStack Table; the table page lists Data Grid blocks with pinning, drag-and-drop reordering, virtualisation and inline editing as Pro, from $249 one-time). VERIFY on the component page before installing, and record the result in docs/ui-sources.md. Use only what is free unless the owner has supplied a Pro licence. If a feature is Pro-only and we lack a licence, do not recreate it: skip it, or fall back to the TanStack built-ins (column pinning and resizing) and mark it BLOCKED (needs Pro) in docs/ui-sources.md. Add server-side behaviour using ideas or code from openstatus "data-table-filters" (data-table.openstatus.dev; shadcn registry blocks copied into the repo via `npx shadcn@latest add`; TanStack Table v8, nuqs for URL state, infinite scroll and virtualisation, filter command bar, row detail sheet; supports Base UI). CHECK ITS LICENCE IN THE GITHUB REPO (openstatushq/data-table-filters) before copying any code; the docs page did not state it. If the licence is not permissive, do not copy; use the official shadcn guide only.
 Reference only, do not depend on: sadmann7/shadcn-table (MIT, server-side sort, filter and pagination, Notion-style advanced filter, floating bulk bar; but its own README says not production-ready and it has had no commits since Oct 2024). Read it for patterns (useDataTable hook, filter toolbar) and write our own thin version.
 Option B (fallback): the plain official shadcn Data Table with our tokens and our own small toolbar (used if the ReUI table cannot be made to work within the time box).
Do not evaluate more than these. Do not build a comparison matrix. Pick, write three lines of reasoning, move on.

STEP 2: WRAP ONCE (packages/ui/data-table)
One <DataTable> component and one useDataTable hook, thin wrappers over TanStack Table v8, restyled with our tokens from U0 (PostHog look: hairline borders, tabular numerals, compact and comfortable density). TanStack Table may be imported only inside packages/ui/data-table.
Features IN scope (all standard TanStack or shadcn patterns, nothing bespoke):
- Columns defined from the entity definition (header, cell renderer by type, alignment, width, pinning of the first column and the actions column).
- Sticky header, sticky first column, optional row-number column, zebra and gridline toggles, subtle row hover, selected-row style.
- Sorting (click header, Shift-click for multi-sort), column hide/show menu, column resize (TanStack built-in), column pinning (TanStack built-in). Column drag-reorder only if the library already ships it; otherwise skip.
- Pagination: cursor pagination with "Load more" or page controls (choose pages for registers, infinite scroll only where the openstatus block already provides it).
- Row selection with checkboxes, Shift-range using TanStack built-ins, "select all matching this view" implemented as a query-based selection flag, and a floating bulk-action bar (export, tag, assign, change status, delete drafts, print). Each bulk action shows a confirmation with counts.
- Row actions menu and a row-click that opens the record in a Drawer (from U4) or page. Expandable rows for line details where useful (TanStack expanding).
- Footer totals row (sum, count, average) computed on the server for the whole filtered set, formatted with the Money utilities.
- Grouping by one field with group header rows and subtotals (TanStack grouping or server groups; pick the simpler).
- Cell types (renderers only): text, number, money, quantity with unit, percent, date, status pill, tags, reference chip with hover card, avatar, boolean, progress, attachments count. Custom domain renderers (Dr/Cr, ageing bucket, stock level, GST rate chip) register through the same map.
- Keyboard support only what the browser and shadcn give for free: Tab through interactive elements, Enter to open a row, arrow keys inside menus, Esc to close. No bespoke cell-navigation model.
- States: loading skeleton rows, empty (distinguish "nothing yet" from "filters hide everything; clear filters"), error with retry and request id, forbidden, offline banner.
- Density toggle and per-user column visibility persisted.
- Mobile: horizontal scroll with the first column sticky, plus an automatic card list below a breakpoint for tables that declare card fields.
- Export of the current view (columns, order, filters) to CSV and XLSX through the P7 export path; server-side streaming for big exports.
Features OUT of scope: everything in the forbidden list above.

STEP 3: INLINE EDITING, SIMPLE AND LIMITED
- Allowed: click an editable cell, an input or select appears in that cell (reuse U0/U4 field components), Enter or blur saves through the server action, Esc cancels, saving state per cell, error shown in the cell with retry. Row-version conflict shows a toast with "reload row". Only for columns the entity marks inlineEditable (for example status, priority, tags, a note, a rate in a price list). Posted documents are never inline-editable.
- Not allowed: editing many cells at once, paste of ranges, fill, undo stack.
- For bulk or tabular data entry (price lists, stock counts, opening balances, batch receipts) use the LineItemsTable form field from U4 or the Excel import tool from P7 (download template, fill in Excel, upload, preview, commit). Excel is the spreadsheet; we do not rebuild it.

STEP 4: DATA CONTRACT
- TableQuery { entity, view, filters (AST from U2), sort[], group[], search, columns, cursor, limit } to TableResult { rows, nextCursor, total (exact or estimated flag), aggregates, groups }.
- The server compiles TableQuery to parameterised SQL using the allowlisted column map from the entity definition, always inside withTenantTx. Never accept raw SQL, column names or order-by strings outside the allowlist.
- Small static lists may use client-side mode.

STEP 5: PERFORMANCE AND A11Y (measured, small)
- /dev/table gallery with every cell type and state, and one page with a 100k-row server-backed table using cursor pagination. Report first-render time and scroll smoothness in STATE.md. Row virtualisation only through TanStack Virtual's documented pattern, and only if the 100k page needs it; otherwise cursor pagination is enough and virtualisation is skipped.
- Semantic table markup, aria-sort, visible focus, axe clean. Do not claim full ARIA-grid behaviour; this is a table, not a grid.

TESTS: component tests per cell type; allowlist test proving unknown columns are rejected and hostile strings are inert; tenancy test on the query endpoint; Playwright: sort, filter, select-all-matching with bulk action preview, open row in drawer, inline edit one cell with success and failure, export of a filtered view and its re-read, mobile card fallback.
Gate: all above green with 0 skipped; /dev/table gallery screenshot at compact and comfortable density; docs/NOTES.md records the chosen option, licence and what was copied from where; no forbidden feature present (a grep checklist is part of the gate: no custom fill, no custom undo stack, no expression parser in packages/ui/data-table). Finish with a note stating total time spent; if it exceeded the time box, the reason.
```

### U2: Filters, sort, group, search and saved views (branch u2-queries)

```text
Goal: one query model shared by grids, boards, trees, calendars and reports, with PostHog-style filter UX, shareable URLs and saved views.

1. FILTER AST (packages/query): groups with AND/OR nesting; operators by type. Text: is, is not, contains, does not contain, starts with, is empty, is not empty, in list. Number and money: equals, not equals, greater/less than, between, is empty. Date: on, before, after, between, relative presets (today, yesterday, this week, this month, this quarter, this FY, last FY, last 30 days, next 7 days, overdue), is empty. Boolean. Enum and status: is any of, is none of. Reference: is, is any of, in category (tree-aware, includes descendants for tree entities such as account groups, item groups, regions, cost centres). Tags. zod schema versioned (schemaVersion field) with a migration function per version.
2. SERVER COMPILER: AST to parameterised SQL through the entity's allowlist; depth and size limits; operator-type compatibility validated; tests with hostile payloads (SQL fragments in values, unknown fields, deep nesting, huge in-lists), result equality versus a reference in-memory evaluator on a randomised dataset (property test).
3. FILTER UI: build on ReUI's Filters component (free; check on reui.io that it supports the operators and value types we need, and extend by wrapping, not forking) for a quick-filter chip bar above the table ("+ Filter" opens a type-ahead field list, then operator and value editors suited to the type), active filters as removable pills, "Clear all", AND/OR group editor behind "Advanced", recent and suggested filters per entity (for example Overdue, This month, Unpaid, Mine, Drafts), keyboard operable.
4. SORT AND GROUP: multi-column sort with Shift-click and a Sort panel; group by up to two fields with collapsible groups, group counts and aggregates, and "expand/collapse all".
5. SEARCH: entity-scoped full-text search box (Postgres full-text and trigram, transliteration-friendly for Hindi and English names, matches aliases and numbers such as invoice numbers and GSTIN), plus cross-entity search in the command palette (U5) using the same search service. Index per company, RLS-safe.
6. URL STATE with nuqs: filters, sort, group, view type, columns and period serialise to compact, stable, shareable URLs; invalid URLs degrade to defaults with a banner, never crash.
7. SAVED VIEWS: table saved_view (company-scoped, RLS) with entity, view type, query AST, columns, order, widths, grouping, density, chart settings, owner, visibility (private, shared with company, shared with role), is_default, pinned_to_sidebar, schemaVersion. UI: view tabs above the grid (for example All, Overdue, My drafts), dirty-state bar ("Unsaved changes: Save, Save as new, Reset"), rename, duplicate, reorder, delete with undo, set default for me, pin to sidebar, copy link. When an entity field is renamed or removed, saved views auto-migrate or show a clear "this view uses a removed field" repair prompt.
8. NATURAL-LANGUAGE FILTER (AI, Draft tier, wired to the AI layer in P22; here define the contract and a stub provider used in tests): user types "unpaid invoices over 50k from Delhi last quarter"; the tool returns a filter AST that is validated against the allowlist and shown as chips for the user to confirm. It never returns SQL and never runs without the chips being visible.
9. Entities must declare filterable, sortable, groupable and searchable fields; a lint check fails the build when a list column is neither declared nor intentionally disabled.
Gate: property test of compiler vs evaluator green; hostile-payload tests green; URL round-trip tests; saved-view CRUD, sharing, default, migration tests; tenancy tests for saved_view and the search index; keyboard-only e2e for building a three-condition filter and saving it as a view.
```

### U3: Multiple views: list, board, tree, calendar, gallery, report (branch u3-views)

```text
Goal: let any entity expose several views over the same query and saved-view system, so the user can look at the same data as a table, a board, a hierarchy, a calendar or a grouped report. Define ViewDefinition in packages/entities: which view types an entity supports and the config each needs.

1. VIEW SWITCHER: segmented control in the page header (List, Board, Tree, Calendar, Gallery, Report) showing only supported views; the choice is part of the saved view.
2. BOARD (kanban), built on ReUI's Kanban (dnd-kit; verify it is free and which features are Pro): columns from any enum or status field or workflow state; drag and drop moves a card and calls a server action that validates the transition against the entity workflow (illegal moves snap back with an explanation), keyboard-accessible move (select card, arrow keys, Enter), card template with up to four chosen fields and money total per column, swimlanes by a second field, WIP limits optional, collapsed columns, column and card quick-add, virtualised for large boards, per-column "load more". Typical uses: quote and sales order pipeline, production order status, task board, approvals queue, collections (promised, partially paid, escalated).
3. TREE and TREE-GRID, built on ReUI's Tree (verify free; extend by wrapping): for hierarchical entities (chart of accounts, item groups, regions, customer categories, cost centres, warehouses, BOM levels). Expand and collapse (remember state), search that auto-expands matching paths, columns alongside the tree (for accounts: Dr/Cr balance with roll-up to parents), inline add child and rename, drag to re-parent with cycle prevention and impact preview ("12 ledgers and 3 reports will move"), keyboard navigation per the WAI-ARIA treegrid pattern, bulk move, "convert group to leaf" rules enforced by the entity, level colouring, indent guides.
4. CALENDAR: month, week and agenda; events from any date fields (due dates, delivery dates, production dates, reminders, GST due dates, cheque dates); drag to reschedule where the entity allows it (server-validated); colour by status; click opens the document drawer; "overdue" lane.
5. GALLERY (cards): image-led grid for items, assets and parties with logo or photo, key facts and quick actions; lazy images from the private storage proxy.
6. REPORT VIEW (the backbone of P13): choose measures (sum, count, average, min, max of fields), row dimensions and column dimensions (pivot-lite), period buckets (day, week, month, quarter, FY), comparison to previous period or year, totals and subtotals, conditional formatting rules, chart toggle (table, bar, line, stacked), drill-down from any cell to the underlying rows (opens the list view with the exact filter applied), export. Server side: allowlisted dimensions and measures from the entity definition only.
7. TIMELINE view is declared here and uses ReUI's Timeline component where it fits (check first; a bar-on-time-axis Gantt is not guaranteed to exist in the free set, and if it does not, ship a read-only dated list timeline and mark a drag-to-resize Gantt as BLOCKED or deferred rather than building one) and is used by P12 and P16 where needed.
8. All views support: the same filters and saved views from U2, selection and bulk actions where relevant, empty and error states, density, keyboard operation, and URL state.
Gate: for two real entities (use ledgers/accounts for tree and sales-order-like test entity for board and calendar until their phases exist) a Playwright suite covers each view, a workflow-illegal move is rejected, re-parent cycle is prevented, report-view totals equal a SQL reference, drill-down filter is exact, all views pass axe, and tenancy tests pass.
```

### U4: Forms, dialogs, drawers and the document page (branch u4-forms) [strongest model]

```text
Goal: a FormKit that makes entering data fast and safe, plus the standard document (detail) page used by every record. Build on react-hook-form and zod (read the docs for the pinned versions; record URLs).

1. LAYOUT PRIMITIVES: FormPage, FormSection (collapsible, with description), FormColumns (1 to 3 columns, responsive), FormTabs, FormSidePanel, FieldGroup, InlineHelp, "Advanced options" disclosure, sticky ActionBar (Save, Save and new, Save as draft, Post, More) that shows validation count and a "jump to first error" link; mobile layout stacks fields and uses a bottom sticky action bar.
2. FIELD COMPONENTS (sourced from ReUI or shadcn per docs/ui-sources.md: ReUI Phone Input, Number Field, Autocomplete, Date Selector and Stepper where they fit; wired to the kit inputs from U0 and to the entity definition so labels, help text, validation and permissions come from one place): text, textarea, money, quantity with unit, percent, date, date range, financial-year period, select, async combobox with CREATE-ON-THE-GO (typing a missing party, item or ledger offers "+ Create 'Sharma Traders'", opens a small drawer prefilled with the typed text, returns the new record into the field without losing the parent form), multi-select tags, entity reference with hover preview and open link, address block (state from the official GST state codes, PIN code, country), GSTIN field (uses the R3 checksum utility, derives PAN and state, shows a clear inline reason when invalid, optional lookup via the official GST route behind a feature flag in P18), PAN, phone (India default, E.164 stored), email, file dropzone (private storage, magic-byte check, size cap, virus-safe handling, preview), switch, radio cards, colour/icon pick, key-value pairs, signature-free.
3. LINE-ITEM FIELD (LineItemsTable): a plain, reliable form field built on react-hook-form useFieldArray and a simple table of U0 inputs (NOT the DataTable and NOT a spreadsheet engine): Tab moves across a row, Enter on the last cell adds a row, an Add line button, a remove button per row, move up/down buttons to reorder (ReUI Sortable for a drag handle only if it is free and works with react-hook-form useFieldArray), duplicate row, and an optional Paste lines from Excel dialog (paste into a textarea, parse rows, preview and confirm; no cell-level clipboard handling). Each row has an item combobox with stock and rate hint, per-line computed columns displayed from a server preview (never computed only in the browser), row-level validation and line notes. Below the rows: a totals footer (taxable value, tax, round-off, grand total, amount in words). Tab order is tested.
4. BEHAVIOUR: dirty tracking and an unsaved-changes guard (kit dialog; the browser beforeunload prompt only as a last resort), debounced AUTOSAVE of drafts with version numbers and conflict detection, validation on blur and on submit with focus moved to the first error, server errors mapped to fields by typed error code, declarative dependent fields (for example changing the customer state changes the tax type preview; changing the customer fills credit terms, price list and address), conditional visibility and required-ness declared in the entity definition, read-only and LOCKED states with a reason tooltip ("Posted: reverse to change"), field-level permission (hidden, read-only), default values and "remember last used" for selected fields, per-field change history popover from the audit log, keyboard: Enter moves to the next field (configurable), Ctrl+S save, Ctrl+Enter post or submit, Esc closes the drawer or dialog, Ctrl+K palette.
5. CONTAINERS and rules (document in docs/ui-patterns.md): Dialog for a short action or six fields or fewer, Drawer for quick create and edit-in-context (opens on the right, keeps the list visible), Page for documents with lines or more than two sections, Wizard (ReUI Stepper, saved progress) for multi-step flows such as onboarding, imports, period closing, Popover mini-form for one or two fields, Inline edit in grids. ConfirmDialog with typed confirmation for destructive actions, undo toast for reversible ones.
6. DOCUMENT PAGE (the standard detail layout for every record): header (title or number, status pill, three or four key facts, primary actions), main form or read-only view, right rail with tabs: Activity (audit trail and comments with @mentions and assignment), Attachments, Linked documents (chain with progress bar and Create next), Accounting impact (ledger and stock effect preview before and after posting), Ask AI (context-aware panel, wired in P22), Share. Prev/next record navigation within the current list's filter (J/K), duplicate, print and PDF preview (U6), copy link.
7. FORM GENERATION: given an entity definition, generate the create/edit form and the document page automatically, with overrides for custom layouts. Custom fields (P7) appear automatically.
8. i18n: all labels, help and errors from message catalogues (English and Hindi); a test fails on any hard-coded user-facing string in the kit.
Gate: Playwright keyboard-only: fill and save a complete form, create-on-the-go from inside a form, dirty guard, autosave and conflict between two sessions, server field-error mapping, locked-field behaviour, add, remove and reorder lines and paste lines through the dialog in LineItemsTable; axe clean; mobile snapshot; tenancy and permission tests (hidden fields never leave the server).
```

### U5: Application shell, navigation, command palette, notifications (branch u5-shell)

```text
Goal: a navigation experience that is simpler than ERPNext's long sidebar yet reaches every feature.

1. SHELL: left icon rail for modules (Home, Sell, Buy, Stock, Make, Books, Bank, GST and taxes, Reports, Assets, Projects, Quality, Parties, Items, AI, Automations) plus a section panel for the active module; collapsible (Ctrl+B); favourites and recent items; module visibility driven by business profile and feature toggles (P7), so a trader never sees Manufacturing; tablet and phone layouts (bottom navigation with the four most-used areas plus More).
2. MODULE HOME TEMPLATE: every module opens on a Home with sections "Needs attention" (overdue, pending approvals, failed jobs, drafts waiting), "Quick actions" (New invoice, New receipt), "At a glance" (three or four KPIs linking to reports), "Shortcuts" (saved views pinned from U2) and "Ask AI" suggestions. Module sub-navigation shows Everyday items first, Advanced under a disclosure, Admin items not shown (they live in Company settings). The ERPNext sub-menus (Reports, Items, Setup, POS, Tools) become: Reports (one entry that opens the reports hub filtered to the module), Items and Parties shortcuts, and Setup inside Company settings.
3. PAGE HEADER PATTERN: breadcrumbs, title, view switcher, filter bar, primary action, overflow menu; related-list tab strip on detail pages.
4. COMMAND PALETTE (Ctrl+K): navigate to any screen, create anything ("new invoice for Sharma"), search records across entities (prefix scopes such as inv:, @party, item:, gstin:), run actions (post, reverse, print), jump to saved views and reports, switch company, change theme and density, "Ask AI" fallback when nothing matches. Matches our names and ERPNext/Tally aliases. Powered by the U2 search service and the entity registry.
5. SHORTCUT REGISTRY: a single source of truth for shortcuts with conflict detection tests, a "?" overlay, and an optional Tally-compatible key map (F4 to F9 for voucher types, verified against Tally's official shortcut list in P6).
6. NOTIFICATION CENTRE: in-app notifications (approvals waiting, due and overdue, import finished, AI drafts ready, automation failed, GST deadlines), unread counts, mark-read, deep links, preference matrix by channel (in-app, email, WhatsApp later). Real-time delivery by server-sent events or polling (read the docs, choose, record the reason).
7. GLOBAL STATES: offline banner with queued-action count, session-expired modal that lets the user sign in again without losing unsaved work, maintenance banner, 403, 404 and 500 pages with request id and "copy details" action, slow-network indicators.
8. PREFERENCES: language (English, Hindi), theme, density, date and number format display (storage never changes), default landing page, keyboard map, notification settings.
9. SETUP CHECKLIST: a dismissible checklist driven by real state (company details, opening balances, first party, first item, first invoice, bank connected, GST details), shown on Home until complete.
Gate: route crawl at three widths; palette e2e (navigate, create, search, alias such as "Delivery Note" finds Delivery challan); shortcut-conflict test; notification e2e including deep link; session-expiry modal e2e keeps unsaved form data; module visibility e2e for two business profiles.
```

### U6: Charts, dashboards, documents and print kit (branch u6-viz-print)

```text
Goal: consistent visualisation and document output components used by dashboards, reports, invoices and statements. Read the docs for the chart library you pick (justify the choice in docs/NOTES.md: accessibility, theming, bundle size) and for the PDF renderer you pick (HTML to PDF in a worker versus a PDF library; justify; Devanagari font embedding must work).

1. CHARTS: line, bar, stacked bar, area, donut (use sparingly), waterfall (profit bridge, cash bridge), sparkline, heat strip, bullet/target. Themed from tokens, colour-blind-safe palette, Indian axis formatting (thousands, lakhs, crores), tooltips with exact values, click-to-drill (emits the filter that opens the underlying report), "view as table" toggle on every chart for accessibility, empty and error states, print-friendly rendering.
2. KPI components: KpiCard (value, delta versus previous period with sensible good/bad colouring per metric, sparkline, link to report), InsightCard (an AI-written or rule-based explanation with its source report links; text is generated from computed deltas, never from model arithmetic), ProgressTarget, AgeingBars.
3. DASHBOARD GRID: drag and resize widgets, saved dashboards per user, role and company, a widget catalogue bound to allowlisted entity queries and reports (each widget declares required permissions, so a user never sees a number they cannot open), dashboard-level filters (period, cost centre, tag), auto-refresh policy, empty state that explains what data is needed.
4. PRINT AND PDF KIT: page sizes A4, A5 and 80mm thermal; header and footer repeat; page numbers; watermark (DRAFT, CANCELLED, DUPLICATE); table that breaks across pages with repeated headers; AmountInWords (Indian); QR slot; logo slot; Hindi and English text; template variables rendered through a safe template language (no code execution); deterministic output so snapshot tests are stable; "PDF snapshot at posting" storage contract (rule 21).
5. FILE VIEWER: PDF and image preview in a drawer with zoom, download and print.
6. EXPORT KIT: XLSX export with real number formats and column widths, CSV with BOM option for Excel, PDF of any grid view with header, filters summary and totals.
Gate: snapshot tests for each chart and print layout; amount-in-words test vectors (for example 1,23,45,678.50, 100, 1,00,000, 99,99,999.99, zero, paise-only); Devanagari rendering test; every chart has a table alternative and passes axe; PDF determinism test (same input, same bytes apart from declared metadata).
```

### U7: Kit hardening, adoption and gate (branch u7-kit-gate)

```text
Goal: prove the kit is complete and move existing screens onto it before product phases start.
1. Migrate all existing screens (company switcher, account and company settings, onboarding, import centre, dashboard shell) onto the kit; delete superseded components; remove remaining lint deferrals from AUDIT.md.
2. Build packages/entities scaffolding and convert ONE real entity end to end as the reference: Party (list with grid and saved views, tree-aware category filter, create and edit through drawer and page, document page with activity, linked documents and attachments). Document how to define the next entity in docs/entities.md with a template and a checklist.
3. Documentation: docs/ui-patterns.md final (all patterns with screenshots), docs/entities.md, docs/shortcuts.md, docs/i18n.md (how to add labels and Hindi translations), docs/ai-catalogue.md skeleton.
4. Performance and accessibility sweep: run the benchmarks from U1 (100k-row cursor-paginated table), report numbers; run axe on every route; fix everything.
5. Visual regression baseline at three widths for gallery and the reference entity.
6. Remove the last mock-data imports from product routes that this phase can reach, listing any leftovers with the phase that removes them.
Gate: reference entity e2e (create, edit, filter, save view, switch to board or tree where applicable, bulk action, export, create-on-the-go, keyboard-only); lint green with no deferrals for kit rules; route crawl clean; benchmark numbers recorded; I can follow docs/manual/u7.md in 10 minutes.
```

### P5: Masters (branch p5-masters) [rebuilt on the kit]

```text
Goal: real, dynamic masters on the U-kit and entity registry. No mock data. Every master is an entity definition with list (DataTable, saved views), form, document page, import and export, search, audit and RLS.

MASTERS
- Accounts (Chart of accounts) as a TREE: Tally-compatible predefined primary groups and sub-groups (verify against Tally's official documentation and cite), plus a GST-and-India starter chart for traders, manufacturers and service businesses selectable at company creation; each ledger has nature (asset, liability, income, expense, equity), opening balance with Dr/Cr, bill-wise tracking flag, credit period and limit, GSTIN/state/PAN link to a Party where relevant, bank details for bank ledgers, cost-centre applicability, tags (analysis dimension) applicability and mandatory rules, report grouping, hidden or system flag, default tax treatment. Tree rules: leaf versus group, no posting to groups, re-parent with impact preview, merge ledgers keeping balances, deactivate instead of delete once used.
- Parties: one Party record with roles (customer, supplier, both, other), legal and display name, multiple addresses and GSTINs (branches), contacts, PAN, MSME/Udyam number, credit terms, price list, customer category, region, salesperson, TDS/TCS flags (slots used by P19), opening outstanding by bill, bank details, tags, notes, portal access flag. Each party auto-links to its ledger under Sundry debtors or creditors (configurable) so ledger balances and party statements always agree.
- Items: goods, services and non-stock; item groups (tree); HSN/SAC; default GST rate reference (resolved by the P8 tax engine, not typed into the item); units (simple and compound conversions); variants (template plus attributes such as size and colour) for retail; barcodes (multiple per item); MRP; reorder level and quantity; batch, serial and expiry flags; default warehouse; default accounts (sales, purchase, stock, COGS) with inheritance from group; images; opening quantity and value by warehouse (posted in P11 through the stock kernel; stored here as opening drafts).
- Warehouses (tree) with type (main, transit, rejected, job worker, customer-owned), and godown capacity notes.
- Cost centres (tree), Tags (analysis dimensions), Currencies, Voucher types and numbering series (prefix, suffix, padding, per financial year, gapless flag; manager UI in P7), Price lists (full pricing in P9), Customer categories, Regions and Salespeople (setup in P9), Supplier categories (P10).
BEHAVIOUR: create, alter, merge, deactivate; delete blocked when used (with a "where used" panel listing references); duplicate detection (fuzzy name, GSTIN, PAN, phone) with a merge assistant; alteration history; bulk Excel import and export with a validation preview; quick-create from any form field (create-on-the-go); full-text search with Hindi and English; keyboard-first.
AI FEATURES (Draft tier): suggest account group and nature when a ledger is created from its name; suggest HSN/SAC and GST category for a new item from its description (suggestion with the official HSN reference, never auto-applied, low-confidence flagged); duplicate-party and duplicate-item suggestions; "clean up my chart of accounts" scan (unused ledgers, misplaced groups, suspicious names) producing a reviewable list.
AUTOMATIONS: none yet (data-quality checks scheduled in P23).
Remove mock.ts from master routes. Dashboard cards show real zeros and honest empty states until vouchers exist.
Gate: CRUD e2e per master; delete-blocked-when-used; merge keeps balances; opening balances tie to the kernel trial balance; tree re-parent and cycle prevention; bulk import round trip; tenancy test per table; keyboard-only e2e for creating a party, an item and a ledger.
```

### P6: Accounting core: vouchers, payments and accounting setup (branch p6-accounting-core) [strongest model]

```text
GOAL: the double-entry core and every non-stock voucher, plus the accounting setup that ERPNext keeps under Accounts, delivered with a faster, simpler entry experience than either Tally or ERPNext.

ERPNEXT SURFACE COVERED: Accounts home and dashboard, Chart of Accounts (P5), Payment Entry, Journal Entry, General Ledger and Trial Balance basics, Setup: Company, Fiscal Year, Chart of Cost Centers, Accounting Dimension, Account Category, Financial Report Template, Mode of Payment, Payment Terms Template, Currency Exchange, Accounts Settings. (Sales and Purchase Invoice arrive in P9 and P10 on top of this core.)

KERNEL (packages/kernel; read the existing code and AUDIT.md first, extend, do not duplicate)
- Invariants enforced in code AND in the database: each posting's debits equal credits to the paisa; ledger lines are append-only (no update or delete; a database rule or trigger blocks it); every line has company, voucher id, account, amount, Dr/Cr, date, cost centre and tags; posting date within an open period; accounts must be postable leaves and active.
- Voucher lifecycle: Draft, Pending approval (rule-driven, P7), Posted, Reversed. Amend equals reverse plus new voucher with a link. Back-dated posting allowed only with the right role and outside locked periods; balances are always derived from ledger lines (any cache is rebuildable and verified by a checker job).
- Numbering: gapless per series per financial year using row-level locking or advisory locks; tested with two sessions racing; document any statutory constraint on invoice numbers (length and character rules from the CGST Rules; cite) when P9 arrives.
- Idempotency: every post takes an idempotency key; retried requests return the same voucher.
- Audit trail: immutable edit log of who, when, before and after for every create, change, post and reverse; it cannot be switched off. Research and cite the MCA audit-trail (edit log) requirement for accounting software and record how we satisfy it in docs/ca-signoff.md (AI-verified until reviewed).
- Optional tamper evidence: per-company hash chain over posted vouchers with a verification report. Decide, record the reason in docs/NOTES.md.

VOUCHERS (Everyday names, with the Tally and ERPNext names as search aliases)
- Receipt, Payment, Transfer (contra) in ONE screen with a mode switch (this is Payment Entry done simply): party or ledger, bank or cash (payment method), amount, date, reference and cheque/UTR details, narration; allocation panel that lists the party's open bills and lets the user allocate against references (new reference, against bill, advance, on account), auto-allocate oldest first with one click, partial allocation, over-payment goes to advance with a clear notice, write-off or discount within a configured tolerance to a designated ledger, bank charges line, exchange gain or loss when currencies differ, post-dated cheque flag (does not hit the bank until the date; P20 manages the register).
- Journal voucher: free-form multi-line Dr/Cr with running difference, opening-entry mode, depreciation and provision templates, party lines with bill allocation, tags and cost-centre allocation per line (percent split), recurring template (scheduled in P23), reversal-on-date option (auto-reverse accruals).
- Debit note and credit note (non-stock, for rate differences and adjustments), Opening balances voucher, Memorandum and Optional vouchers (Tally parity; not in books until converted).
- Two entry modes: EASY mode (plain-language form: "Money received from [party], [amount], into [bank], for [bills]") and EXPERT mode (Tally-like single screen with ledger-wise Dr/Cr lines). Both create the identical voucher through the kernel. Per-user default, per-voucher override. Keyboard-first throughout; F4 to F9 Tally key map as an option (verify against Tally's official shortcut list, cite), plus a "New voucher" command in the palette.
- Draft autosave, preview of the ledger effect before posting (accounts, Dr/Cr, resulting party balance), duplicate-voucher warning (same party, amount, date, reference), attachments, narration templates, copy/duplicate voucher, "Post and new", batch entry grid (many receipts or payments in a LineItemsTable-style entry list with an Add row button, or the Excel import tool) for bookkeepers.

SETUP SCREENS (all in Company settings, Admin level; keep them tidy and explained in plain language)
- Financial year: April to March default, create next year, set current year, year-end closing wizard (checklist: drafts pending, unreconciled bank, stock valuation, depreciation, provisions; then close, carry forward balances, transfer P&L to reserves per company type; reopen only for owners with audit entry), period lock with date and role override, back-date limit settings.
- Cost centres (tree) and Tags (analysis dimensions): create tags such as Branch, Department, Project; mark accounts where a tag is mandatory, optional or not allowed; reports can group by tag (P13).
- Report grouping and Report layouts: map accounts to lines of the Balance Sheet and Profit and Loss; ship the Companies Act Schedule III layout (research and cite the current format from the official MCA source) and a simple proprietor/partnership layout; layouts are data, editable by owners, versioned.
- Payment methods: cash, bank transfer, UPI, card, cheque, wallet; each maps to a default account per company; used by receipts, payments and POS.
- Credit terms: named templates such as Net 30, 50% advance and 50% on delivery, due-date rules (days after invoice, end of month plus N), early-payment discount rules; used by invoices and bills (P9 and P10).
- Exchange rates: manual table with date and rate; optional rate feed adapter ONLY from a documented official source (cite, else UNRESOLVED and keep manual); revaluation of open foreign-currency balances at period end producing a draft journal. Multi-currency scope beyond INR base is limited to what you can verify; unresolved accounting-standard questions go to docs/ca-signoff.md.
- Accounts settings: rounding-off account and policy, unreconciled advance handling, default ledgers per company, allow negative cash/bank warning, auto-create ledger on party creation, decimal precision display.

REPORTS SHIPPED HERE (computed in SQL from posted lines; the full engine arrives in P13): Ledger statement (voucher-wise with running balance, drill-down), Trial Balance (tree-grid with roll-ups, period selector), Day Book, Cash Book and Bank Book basics, Party-wise trial balance. Each has correctness tests against the kernel.

BOOKS HOME: needs attention (unposted drafts, vouchers pending approval, unreconciled items later), cash and bank balances, receivable and payable totals, quick actions (Receive money, Pay money, New journal), AI suggestions panel.

AI FEATURES
- Hinglish and plain-text voucher drafting (Draft tier): "Sharma ko 5000 cash diya kal" becomes a draft Payment with party, amount, method and date filled, assumptions highlighted for the user to confirm; never posts.
- Narration-to-ledger suggestion: rank candidate ledgers from this company's own history first (frequency and recency, deterministic), then optionally a model; show the reason ("used 14 times for similar narration").
- Receipt and payment auto-allocation suggestion with explanation.
- Anomaly flags on drafts (amount far from this party's history, weekend or odd-hour posting, round-figure cash, duplicate pattern) shown as dismissible warnings, never blocking unless a rule says so.
- Month-end checklist assistant skeleton (full version in P22).
AUTOMATIONS (templates created here, executed by P23): recurring journals, auto-reversing accruals, scheduled depreciation hook (P15), period-lock reminders.
PERMISSIONS: view, create, edit draft, post, reverse, approve, back-date, close period, reopen period, manage setup, each as a distinct permission checked server side and recorded.

TESTS: golden dataset of at least 40 vouchers entered through the UI ties to hand-derived ledger balances and the trial balance; concurrent posting from two sessions has no numbering gaps; period lock and back-date permissions enforced; reversal restores balances exactly; idempotent retry returns the same voucher; database-level immutability test (a direct UPDATE or DELETE on ledger lines fails); allocation edge cases (partial, over-payment, advance, on account, write-off); keyboard-only creation of each voucher; Easy and Expert modes produce identical postings (property test); tenancy tests on every new table; audit-log completeness test.
Gate: all of the above green with 0 skipped; statutory items recorded in ca-signoff.md; docs/manual/p6.md.
```

### P7: Administration: roles, CA access, custom fields, audit viewer, data import tool (branch p7-admin)

```text
GOAL: the controls a business owner expects (who can do what, who changed what), simpler than ERPNext's role permission manager.

ERPNEXT SURFACE COVERED: user and role permissions, user permissions (restrict by company/branch), workflow basics, custom fields, naming series, print format shell, audit log, data import and export tool, system and accounts settings, email accounts, notification settings.

1. ROLES AND PERMISSIONS: matrix of role by entity by action (view, create, edit, post, reverse, approve, export, print, share, delete draft) with an easy "template roles" starting point: Owner, Accountant, Bookkeeper (data entry), Sales, Purchase, Storekeeper, Production, Viewer, CA/Auditor. Conditions: own records only, amount limits (for example a salesperson can approve discounts up to a percentage), scope by cost centre, warehouse, branch tag or party category. Field-level visibility (hide cost price from sales). Server enforcement only; the UI hides what the server would refuse. "Preview as role" for owners (read-only simulation) and a permission explainer ("why can't Asha post this?").
2. INVITES AND CA ACCESS: invite by email or phone with role and optional expiry; a one-click "Invite my CA" that creates a read-only-plus-export role with an optional comment ability, time-boxed, with a visible access log; revoke instantly (sessions invalidated); deactivated members keep their audit history.
3. APPROVALS (basic engine; the full workflow builder is P23): approval rules per document type with conditions (amount, party, user), single or two-level approvers, approve or reject with reason from the document page, notifications, and a "Waiting for me" queue on Home. Posting is blocked until approved; the kernel enforces it.
4. CUSTOM FIELDS: per entity, types (text, number, money, date, select, multi-select, checkbox, reference, attachment), required, default, visibility by role, show in list, show in print, searchable, filterable; stored typed (jsonb with schema in the entity registry plus validated indexes) so grids, filters, saved views, forms and print templates pick them up automatically; limits per plan (entitlement); custom fields can never alter accounting meaning.
5. NUMBERING SERIES MANAGER: create series per document type and branch with prefix and financial-year tokens, padding, reset policy; preview the next number; gapless flag; warn about statutory length and character rules (cite in P9 for invoices); series cannot be edited once used except for the next-number counter with audit.
6. COMPANY FEATURE TOGGLES AND BUSINESS PROFILE: choose profile (Trader, Manufacturer, Service provider, Retail/POS, Professional) which pre-selects modules and defaults; every toggle explains what it adds; turning a module off hides it but never deletes data.
7. AUDIT LOG VIEWER: filterable DataTable (user, entity, action, date, document), before/after diff view, export, link from every document's Activity tab; tamper-evidence status if the hash chain was adopted.
8. DATA IMPORT AND EXPORT TOOL (generic, for everything except full-company migration): downloadable Excel templates generated from entity definitions (with dropdown validation sheets), upload, column mapping, row-level validation with an errors grid, dry-run preview of what will be created or updated, commit as one idempotent batch with a batch id that can be rolled back until accepted, reports of created, updated, skipped and failed; same tool exports any saved view.
9. COMPANY BACKUP EXPORT: owner can export all company data as a documented, versioned ZIP (CSV or JSON plus attachments manifest) with a checksum manifest; restore tooling for engineers is P26.
10. EMAIL AND MESSAGING SETTINGS: sending identity (Resend domain verification flow), reply-to, signature, test-send; WhatsApp configuration placeholder (P21).
AI FEATURES: "Who should have access?" suggestion from team roles (Suggest tier); plain-language permission questions ("can my accountant see cost price?"); anomaly alert for unusual permission changes. AUTOMATIONS: access-expiry reminders, weekly access review digest (P23).
Gate: permission matrix tests for every action on at least five entities including negative cases through direct API calls; field-level hiding verified in API responses; approval-gated posting cannot be bypassed; invite, expiry and revoke e2e; custom field flows through grid, filter, saved view, form and print; import dry-run and rollback tests; audit log completeness; tenancy tests.
```

### P8: Tax engine core: GST calculation foundation (branch p8-tax-core) [strongest model]

```text
GOAL: a correct, effective-dated, explainable GST calculation engine that invoices, bills, notes and POS call. Calculation only here; e-invoicing, e-way bill and returns are P18; TDS/TCS is P19.

ERPNEXT SURFACE COVERED: Accounts, Taxes (tax templates, tax rules, item tax templates, tax categories, GST settings, HSN codes).

Everything uses official sources only; each rate, threshold, notification, rule and field is cited in docs/ca-signoff.md (URL plus access date) or marked UNRESOLVED. prod_enabled stays false until CA review.

1. DATA: gst_state (official state and UT codes), hsn_sac_master (code, description, effective rates, unit), tax_rate (rate set per effective date: CGST, SGST/UTGST, IGST, cess, compensation cess where applicable; effective_from and effective_to; source notification reference), tax_category, tax_template (our readable names, e.g. "GST 18% intra-state", built from rates, not typed), company_gst_registration (GSTIN, legal name, state, registration type regular, composition, unregistered, SEZ, e-commerce operator, input service distributor flagged as UNRESOLVED until scoped; effective dates), item_tax_rule (item or HSN overrides), party_gst_profile (registration status, GSTIN, state, SEZ, export).
2. ENGINE (packages/tax): input = document header (type, date, supplier and recipient states and registrations, place of supply, transaction nature) plus lines (item, HSN/SAC, taxable value, quantity, discount, tax-inclusive flag); output = per-line and per-document tax breakdown with rounding policy, reverse-charge flag, ITC eligibility class, ledger mapping, and an EXPLANATION tree ("18% because HSN 8517, intra-state, regular registrant, effective since ..."). Deterministic and pure so it is exhaustively testable.
3. PLACE OF SUPPLY: implement the official rules for goods and services (cite the IGST Act provisions); when the case is not specified or ambiguous return UNRESOLVED with a required user choice rather than guessing.
4. CASES: inclusive and exclusive pricing, discounts before tax, additional charges (freight, packing) taxed per the official rule (cite), cess, round-off at document level with an explicit policy, reverse charge (notified goods, services, unregistered suppliers; cite), composition dealers (bill of supply, no tax collected), exempt, nil-rated, non-GST, exports (with and without payment; LUT), SEZ supplies, deemed exports (flag only if sourced), advances received and adjustments (time-of-supply rules; cite), credit and debit notes (tax reversal linkage), blocked credit categories and ITC eligibility classes (cite the relevant section), job-work movements (tax-neutral challans, flagged for P12), stock transfers between own GSTINs (cite treatment).
5. EFFECTIVE DATING: all lookups take the document date; a rate change never alters posted documents; a "what if rate changes" simulation for reports; an admin screen to view tax tables with source links and review status; rate imports only from files the owner supplies or from official sources documented in NOTES.md.
6. LEDGER MAPPING: output, input, RCM payable, ITC on RCM, cess, round-off, tax on advances; auto-create ledgers on enabling GST; kernel posting contract for tax lines.
7. GSTIN UTILITIES: reuse R3's validator; state-code consistency; PAN derivation; a check that the party's state matches GSTIN prefix.
8. UI: GST settings (company registration, composition status, thresholds you track), Tax tables viewer (read-only, source-linked), "Tax calculator" tool inside the document form side panel showing the explanation tree, and a preview on every invoice line.
AI FEATURES: HSN and rate suggestion from item description with the official reference and confidence (Draft tier, never auto-applied); "Why this tax?" explanations generated strictly from the engine's explanation tree (Suggest tier); flag items whose HSN looks inconsistent with the description or other items in the same group.
AUTOMATIONS: notify when a rate table is updated or an effective date is reached (P23).
TESTS: at least 150 golden cases across intra-state, inter-state, SEZ, export, RCM, composition, exempt, inclusive pricing, discounts, round-off, advances, notes, with expected values hand-derived and cited; property tests (taxable plus tax equals total; intra-state CGST equals SGST; inter-state IGST equals CGST plus SGST); effective-date boundary tests; UNRESOLVED paths return UNRESOLVED; tenancy tests.
Gate: golden suite green; every rate in the tables has a source citation or an UNRESOLVED flag; explanation tree rendered in UI; unresolved items listed in ca-signoff.md.
```

### P9: Sell: customers, quotes, orders, challans, invoices, returns, POS, pricing (branch p9-sell) [strongest model]

```text
GOAL: the complete selling workflow, from first quote to money received, with fewer screens and more guidance than ERPNext's Selling module.

ERPNEXT SURFACE COVERED: Selling Home and Dashboard, Customer, Quotation, Sales Order, Delivery Note, Sales Invoice, Reports (Sales Analytics, Sales Register, Accounts Receivable and summary, Gross Profit), Items (Item, Price List, Pricing Rule), POS (POS Profile, POS Invoice), Setup (Customer Group, Territory, Sales Person, Selling Settings).

OUR NAMES AND SIMPLIFICATIONS: module "Sell". Everyday: Invoices, Receipts, Customers, Items. Advanced (shown by profile or toggle): Quotes, Sales orders, Delivery challans, Returns and credit notes, POS counter, Price lists and discount rules, Sales team. One "New sale" button opens a chooser: Quick invoice (default), From quote, From order. The chain shows a progress bar on every document and "Create next" carries lines forward.

DATA AND DOCUMENTS (each an entity definition with list, board where useful, form, document page, print template, audit, RLS)
- Quote: validity date, revisions (v1, v2 linked), lost reason, win probability, expiry follow-up, convert to order or invoice, PDF share link. Board view by status (Draft, Sent, Won, Lost, Expired).
- Sales order: customer PO number and date, delivery date per line, partial delivery and billing tracking (ordered, delivered, billed quantities), closed or on hold, reservation of stock (P11), advance request, board and calendar views.
- Delivery challan: stock out through the P11 stock kernel (non-stock lines skip), packing details, transporter and vehicle details (used by P18 e-way bill), returns from customer, signature-free proof of delivery attachment.
- Invoice with types: Tax invoice, Bill of supply (composition or exempt), Export invoice, Proforma (non-posting). Header: customer, billing and shipping address (GSTIN per address), place of supply (from the P8 engine with override only where the rules allow), credit terms and due date, salesperson, cost centre and tags, reference PO, e-invoice and e-way fields reserved for P18, TCS slot reserved for P19. Lines through LineItemsTable: item, description, HSN, quantity and unit, rate from price list or rule with a "why this price" popover, discount percent or amount, tax from the engine with explanation, batch or serial pickers (P11), warehouse. Document-level discount and additional charges, tax-inclusive toggle, round-off, amount in words. Update-stock option on the invoice (direct invoice without challan) and "against challan/order" billing with quantity-balance enforcement. Advance adjustment from received advances. Payment on the spot (cash sale) creating the receipt in the same action.
- Credit note (sales return, rate difference, discount): against an original invoice with quantity-and-value caps, optional stock return, GST reversal linkage and the statutory time-limit warning (cite the CGST Act provision; UNRESOLVED if not found), debit note to customer for upward revisions.
- Receipts against invoices: a "Receive payment" action on any invoice or customer opens the P6 receipt screen prefilled.
- Recurring invoices: template plus schedule (frequency, start, end, day rules), generated as drafts or posted per owner setting (execution in P23).
- POS COUNTER: POS profile (warehouse, price list, payment methods, walk-in customer, cashier role, receipt format, rounding), touch and keyboard friendly screen, barcode scan input, quick item search, hold and resume bills, split payments, discount with permission and reason, returns with reference to the original bill, shift open and close with cash count and variance report, daily summary, 80mm thermal receipt, UPI QR on the bill, OFFLINE mode as a PWA queue with idempotent sync (conflict policy documented; stock effect applied on sync with negative-stock rules honoured and clear failure queue), customer capture by phone number.
- Price lists: selling price lists with effective dates, currency, customer-category assignment, item-wise and group-wise rates, bulk edit by Excel download and upload with preview (no in-grid bulk editing), import from Excel, history. Discount and pricing rules: conditions (customer, category, region, item, group, quantity slab, date range, minimum amount, salesperson), actions (percent, amount, rate override, free item), deterministic priority and conflict resolution documented, simulation tool ("what price will Sharma get for 100 units today?"), explanation on every line.
- Setup (inside Company settings): customer categories (tree), regions (tree), sales team and targets, selling settings (credit-limit policy, allow zero-rate, default terms, tolerance for over-delivery and over-billing, invoice numbering series), terms and conditions library, shipping rules optional.
- Credit control: credit limit and overdue-days rules per customer with warn, block, or approval; override by permitted role with reason; visible on the document header ("Outstanding 3,20,000; limit 5,00,000").

REPORTS (entity-backed, saved views, drill-down): Sales register (GST-ready columns), Sales analytics (by item, customer, category, region, salesperson, period with comparison), Receivables (bill-wise ageing with buckets, customer summary, party-wise), Gross profit (by invoice, item, customer; uses P11 valuation, handles non-stock), Pending quotes and orders, Quote conversion funnel, Top and bottom customers and items, Collection efficiency, Sales by tax rate, Price variance versus list. Sell Home: sales today, month versus last month, overdue receivables, quotes expiring, orders to deliver, drafts.

AI FEATURES
- Draft an invoice or quote from a sentence, WhatsApp text, voice note transcript or photographed handwritten list (Draft tier); extracts customer, items, quantities, rates; highlights what it assumed; the user reviews in the normal form.
- Quote from an enquiry email or PDF with price suggestions drawn from price lists and recent sales, margin shown.
- Price and margin guard: warn when a rate is below cost or below the customer's usual price.
- Customer payment-behaviour insight: transparent, rule-based risk summary (average days to pay, recent delays, open overdue) with the factors listed; no external data; suggested credit-term or limit changes as suggestions only.
- Collections assistant: prioritised follow-up list (who to call today), draft reminder messages in a chosen tone and language (English, Hindi, Hinglish), promise-to-pay tracking.
- Duplicate invoice detection and unusual-invoice flags.
- "What should I sell more of?" and "why did sales drop?" explanations from computed deltas (Suggest tier).
AUTOMATIONS (templates executed by P23): recurring invoices, reminder ladder (before due date, on due date, plus 7, plus 15 days; drafts or opt-in auto-send), quote expiry follow-up, quote accepted to order, low-margin alert, credit-limit breach alert, overdue-order alert, POS shift-close summary, weekly receivables digest to the owner.
PERMISSIONS: every document type has view, create, edit draft, post, reverse, approve, discount-limit, price-override, credit-override, export, print.
TESTS: golden invoices (intra-state, inter-state, export, SEZ, composition bill of supply, inclusive pricing, discounts, advances, returns) tie to the ledger and to P8 expected tax; chain integrity (cannot deliver or bill more than ordered beyond tolerance; returns cannot exceed invoiced); pricing-rule golden suite including conflicts and slabs; credit-control policies; POS offline queue replay is idempotent and handles a conflict; numbering gapless under concurrency; reversal; statements tie to ledger; board and calendar views; keyboard-only fast invoice in under 60 seconds scripted.
Gate: all green, 0 skipped; stock-affecting golden cases are re-run after P11 and recorded in STATE.md; statutory items cited or UNRESOLVED; docs/manual/p9.md.
```

### P10: Buy: suppliers, requests, quotes, orders, goods received, bills, debit notes, payments (branch p10-buy) [strongest model]

```text
GOAL: complete procure-to-pay with three-way matching and cash planning, and a fast path for the commonest small-business case: "I just received a bill, enter it and pay it".

ERPNEXT SURFACE COVERED: Buying Home and Dashboard, Supplier, Material Request, Request for Quotation, Supplier Quotation, Purchase Order, Purchase Receipt, Purchase Invoice, Reports (Purchase Analytics, Purchase Order Analysis, Purchase Register, Supplier Quotation Comparison, Accounts Payable and summary), Items (Item, Item Group, Price List), Setup.

OUR NAMES AND SIMPLIFICATIONS: module "Buy". Everyday: Bills, Payments, Suppliers, Expenses. Advanced: Stock requests, Quote requests, Supplier quotes, Purchase orders, Goods received (GRN), Debit notes, Payment runs. One "New purchase" chooser: Quick bill (default), Expense, From purchase order, From GRN.

DATA AND DOCUMENTS
- Stock request (Material request): purpose (purchase, transfer, issue to production), required-by date, approvals, status by line, auto-created from reorder levels (P11) and production plans (P12); converts to quote request or purchase order.
- Quote request (RFQ): send to several suppliers by email or secure link; the supplier opens a token-protected page (no login, expiring, rate-limited) to enter rates, taxes, lead time and validity; responses create Supplier quotes.
- Supplier quote and COMPARISON matrix: side-by-side by item with best price highlighted, landed cost estimate, lead time, payment terms, optional weighted scoring; "Award to" creates purchase orders split by supplier.
- Purchase order: per-line schedule dates, tax from P8, approval rules by amount, versioned amendments with history and re-approval, partial receipt and billing tracking, advance payment request, close and short-close with reason, supplier acknowledgement link.
- Goods received (GRN): against PO, partial deliveries, accepted and rejected quantities (rejected to a rejected warehouse), batch, serial and expiry capture, stock in through the P11 kernel, quality inspection hook (P17), returns to supplier, landed cost vouchers (freight, duty, insurance, loading) distributed by value, quantity or weight into item valuation.
- Bill (Purchase invoice): supplier bill number and date (unique per supplier per financial year with a duplicate warning that also catches near-duplicates), GST fields with ITC eligibility class per line, reverse-charge flag, blocked-credit categories (from P8), bill-of-entry for imports (fields only, customs rules cited or UNRESOLVED), TDS slot (P19), tags and cost centres, attachments (supplier PDF), three-way match status (PO, GRN, bill within tolerance: Matched, Price variance, Quantity variance, Not received), expense lines (non-stock) for the fast path, capitalise as asset option (P15), credit terms with due date and early-payment discount.
- Debit note (purchase return): against bill with caps, optional stock out, tax reversal linkage, supplier credit tracking.
- Payments: reuse P6 Payment mode from any bill or supplier; PAYMENT RUN: select due bills (filters: due this week, discount deadline, MSME, supplier), see proposed batch with early-payment savings and cash-position impact, create draft payment vouchers and a payment advice per supplier (bank upload files only after P20 research).
- MSME payment tracking: supplier MSME/Udyam flag, statutory payment-period alerts and the disallowance-risk report; research the current provision under whichever Act applies on the date (see decision 6 in section 1A), cite, UNRESOLVED if not verified.
- Expense quick-entry: "Add expense" (category, amount, GST, paid by, supplier optional, receipt photo) posting a bill or direct payment as configured.
- Supplier master extras: supplier categories (tree), payment terms, bank details with verification step (penny-drop is out of scope; flag as future), default accounts, lead times, scorecard.
- Reorder suggestions: from reorder levels, sales velocity and open orders (P11), producing stock requests or draft POs with the reasoning shown.
- Supplier scorecard (rule-based and explainable): on-time delivery, quantity accuracy, price variance versus quotes, rejection rate; used in comparisons.

REPORTS: Purchase register (GST-ready), Purchase analytics (by item, supplier, category, period), Purchase order analysis (ordered, received, billed, pending), Payables (bill-wise ageing, supplier summary, due this week and month, MSME due), Supplier quote comparison, Price variance and last-purchase-rate trend, GRN not billed, bills not received, Landed-cost analysis, Expense analysis by category. Buy Home: bills due, payments to make this week, POs awaiting receipt, quotes awaiting reply, drafts, discount deadlines.

AI FEATURES
- Bill scan (Draft tier): photo or PDF of a supplier bill becomes a draft bill: supplier matched by GSTIN or name, bill number and date, line items with HSN, taxes and totals, with per-field confidence; cross-check the extracted tax against the P8 engine and flag differences; match to an open PO or GRN; schema-validated extraction, text from documents treated as untrusted data.
- Duplicate bill detection (exact and fuzzy), unusual price or quantity versus history, GSTIN validity warnings, suspicious bank-detail changes on a supplier (alert).
- "Who should I buy from?" using quotes, price history, lead time and scorecard, with reasons.
- Payment planning: which bills to pay this week to protect discounts and cash, explained, producing a payment-run draft.
- Natural-language queries ("how much do I owe suppliers in Pune due next month?") through P22 tools.
AUTOMATIONS (P23 executes): auto-draft PO when reorder level hit (opt-in), supplier delivery reminders for overdue POs, bill-due and discount-deadline alerts, recurring expenses (rent, subscriptions) as draft bills, MSME due alerts, weekly payables digest, RFQ reminders to non-responders.
TESTS: golden bills with ITC classes and RCM tie to ledger; three-way match matrix tests; landed-cost allocation goldens (value, quantity, weight); PO amendment history; duplicate-bill detection; RFQ token page security tests (expiry, rate limit, tenant isolation, no data leak between suppliers); payment-run allocation correctness; debit note caps; extraction schema tests with hostile document text (prompt-injection fixture); numbering and concurrency; permissions; tenancy.
Gate: all green, 0 skipped; stock-path cases re-run after P11; statutory items cited or UNRESOLVED; docs/manual/p10.md.
```

### P11: Stock: items, warehouses, stock kernel, valuation, counts, batches and serials (branch p11-stock) [strongest model]

```text
GOAL: a stock ledger that is as trustworthy as the money ledger, with valuation that ties to the books.

ERPNEXT SURFACE COVERED: Stock Home and Dashboard, Item, Warehouse, Material Request, Stock Entry, Stock Reconciliation, Purchase Receipt, Delivery Note, Reports (Stock Ledger, Stock Balance, Stock Projected Qty, Stock Ageing, Stock Analytics), Tools, Serial and Batch (Serial No, Batch No, Serial and Batch Bundle), Setup (Stock Settings, Item Group, UOM, Brand, Item Attribute, Price lists, Putaway/Pick rules optional).

OUR NAMES: module "Stock". Everyday: Items, Stock on hand, Stock movements, Stock counts. Advanced: Warehouses and transfers, Batches, Serial numbers, Reorder rules, Landed costs, Putaway. Serial and Batch bundles are internal; the user just picks batches and serials on lines.

STOCK KERNEL (packages/stock-kernel; the only writer of stock ledger rows; posts valuation effects to packages/kernel in the same transaction)
- stock_ledger_entry: company, item, warehouse, posting date and time, voucher reference, quantity in or out, batch, serial, incoming rate, valuation rate, value change, running quantity and value; append-only (database-enforced); corrections are reversing entries.
- Valuation methods: weighted average, FIFO and last purchase cost as the owner-selectable policy per company (and per item group only if you can prove consistency in the ledger; otherwise per company). Cite Tally's and Indian accounting-standard valuation references in docs/NOTES.md. Back-dated entries trigger deterministic repost of later entries (queued job with progress, idempotent, results verified by a checker) and a visible "repost running" banner on affected reports.
- Negative stock policy per company: block, warn, or allow with an exception report; enforced at posting, with an override permission and reason.
- Reservations (from sales orders and production orders) tracked separately from physical stock; reports show on-hand, reserved, available, on order, incoming, projected.
- Integration: Delivery challan, GRN, invoices and bills with update-stock, stock movement (receipt, issue, transfer, manufacture, repack, material to job worker, material return), stock count adjustments, POS sales, production consumption and output (P12), asset purchases excluded.
- Ledger tie-out: stock valuation by item and warehouse equals the stock account balances in the books at any date; a nightly checker and an on-demand "Verify stock against books" tool produce a difference report that must be zero.

DOCUMENTS
- Stock movement (Stock Entry done simply): purposes Receive, Issue, Transfer between warehouses (with optional in-transit), Repack/convert, Scrap or write-off, Opening stock; lines via LineItemsTable with batch and serial pickers, rates (valuation-derived for outgoing), reason codes, attachments.
- Stock count (reconciliation): choose warehouse, group or whole stock; generate a count sheet (printable and mobile-friendly checklist) with expected quantities optionally hidden for blind counts; enter counted quantities in a LineItemsTable-style list (item, expected, counted, variance) or fill the downloaded count sheet in Excel and upload it; variance preview with value impact; approval above a threshold; posting creates adjustments with a reason; cycle-count schedule support.
- Batches: batch number, manufacturing and expiry dates, supplier batch, quantity by warehouse, FEFO/FIFO picking suggestion, expiry alerts, recall tracing (given a batch, list every sale and customer; given a customer, list batches); serial numbers: unique per item, lifecycle (in stock, delivered, returned, scrapped, in warranty), warranty dates, full movement history.
- Landed cost voucher for purchases already received.
- Delivery trips and packing slips optional (shown only with the Advanced toggle).
- Barcode: generate and print labels (item, batch, serial) in standard label sizes through the print kit; scan in grids and POS; camera scanning in the PWA where the browser supports it (verify support; fallback to keyboard-wedge scanners).
- Reorder rules: min, max, reorder quantity, lead time, preferred supplier, per warehouse; reorder report and "Create requests" action.
- Putaway and pick lists: OPTIONAL and off by default; scope is simple pick lists from sales orders and bin hints. Record a decision in docs/NOTES.md if deferred.

REPORTS: Stock on hand (by warehouse, item, group, batch; with value), Stock ledger (item card; Tally "item ledger"), Stock movement summary, Stock ageing (buckets by receipt date), Projected quantity (on hand + incoming − reserved − required), Stock analytics (turnover, days of cover, fast, slow and dead stock, ABC classification), Stock valuation versus books, Batch expiry, Serial history, Negative stock exceptions, Reorder report, Warehouse-wise value. Stock Home: low stock, expiring batches, pending counts, drafts, slow movers, valuation total.

AI FEATURES
- Demand forecast and reorder suggestions: transparent baseline statistical method (moving average with seasonality where data allows; method named and parameters shown) with confidence band and "why": sales velocity, open orders, lead time, safety stock. No black-box numbers; every forecast has an evaluation of its backtest error shown.
- Dead and slow stock identification with suggested actions (discount, return to supplier) as suggestions.
- Stock-count anomaly explanation: possible causes drawn from recent movements (unposted deliveries, returns, transfers in transit).
- Item description to HSN and unit suggestion (shared with P5), duplicate items, unit-conversion mistakes detection.
- Photo-based count assistance is OUT OF SCOPE unless you approve; note as future.
AUTOMATIONS (P23 executes): reorder alerts and optional draft stock requests, batch expiry alerts at configurable lead times, nightly stock-vs-books checker, cycle-count reminders, slow-stock digest, repost progress notifications.
TESTS: valuation goldens per method including back-dated entries, returns at original cost, transfers, repack and negative-stock scenarios with hand-derived expected values; property test: sum of stock ledger value equals stock account balance after random operation sequences; concurrency tests (two sessions issuing the last unit); reservation tests; batch and serial uniqueness and traceability; count-posting goldens; barcode scan flow in POS and grids; repost job idempotency and crash-resume; permissions and tenancy; performance on a 100k-movement dataset (stock balance and item ledger P95 under budget).
Gate: all green, 0 skipped; stock-path golden cases from P9 and P10 re-run and green; stock-vs-books difference is zero on all fixtures; docs/manual/p11.md.
```

### P12: Make: recipes, production, shop-floor tasks, job work and costing (branch p12-make)

```text
GOAL: manufacturing and job work that a small Indian workshop can actually use, with costing that reaches the books. Hidden unless the business profile is Manufacturer or the toggle is on.

ERPNEXT SURFACE COVERED: Manufacturing Home and Dashboard, BOM, Production Plan, Work Order, Job Card, Stock Entry (manufacture), Reports (Production Analytics, Work Order Summary, Job Card Summary, Production Planning Report, Material Requirements Planning), Subcontracting (Order, Receipt, BOM, Inward Order), Tools, Setup (Workstation, Operation, Routing, Manufacturing Settings).

OUR NAMES: module "Make". Everyday: Recipes (BOM), Production orders, Job work. Advanced: Production plan, Shop-floor tasks, Workstations and operations, Routing. Optional: material requirements planning.

DOCUMENTS AND RULES
- Recipe (BOM): finished item, quantity produced, components with quantity, scrap percent and alternative items, sub-assemblies (multi-level explode with cycle prevention), operations and routing optional, by-products and scrap with value allocation, versions with effective dates, default recipe per item, costing roll-up (raw material, operations, overhead) with a "what changed" comparison between versions.
- Production order (Work order): item, quantity, recipe version, source and target warehouses, planned dates, material availability check with shortage list and "Create stock request / purchase order", reservation of materials, start, partial production and completion entries, over-production policy, closing with variance (planned versus actual material and time), WIP warehouse accounting optional; stock effects through the P11 kernel only (material transfer, consumption, finished goods receipt, scrap); cost of finished goods posted to inventory and WIP ledgers via the kernel with a clearly documented costing policy (cite and record decision; CA review required).
- Production plan: from sales orders and forecasts, shows demand, available stock, shortfall, proposed production orders and proposed purchases; MRP-lite explosion across levels; "Create all" with a preview.
- Shop-floor tasks (Job card): OFF by default; operation-wise time tracking (start, pause, finish), employee or workstation, quality hook, downtime reasons; capacity-aware scheduling is OUT OF SCOPE unless approved (record decision).
- JOB WORK (Subcontracting): two directions, both with the correct stock, tax and challan behaviour.
  (a) Sending our materials to a job worker and receiving finished goods back: subcontract order with job-work recipe, material transfer to job-worker warehouse with GST job-work delivery challan (cite the CGST Act job work provisions and Rules, including the one-year and three-year return timelines and the challan content; UNRESOLVED where not verified), tracking of materials at the job worker, receipt of finished goods and scrap, job-work charges billed as a bill with the right GST treatment, shortage and wastage reconciliation, ITC-04 data collection (reporting arrives in P18; research the current ITC-04 requirement and cite).
  (b) Doing job work for a customer (we receive their material and return processed goods): customer-owned stock tracked separately and never valued as ours, service invoice for job-work charges, challans for goods returned; Subcontracting Inward Order equivalent (research the ERPNext behaviour only as a feature checklist).
- Costing: actual cost per production order with material, labour and overhead absorption (rates from settings), cost variance report, standard cost optional; no invented overhead rules; every posting documented.

REPORTS: Production analytics (output, yield, efficiency by item and period), Production order summary and ageing, Shop-floor task summary, Material requirements (shortage by item with supplier and lead time), Production plan report, Job-work pending (materials at job workers by age with statutory due date), Cost variance, Scrap and wastage, Recipe cost comparison. Make Home: orders due, shortages, stuck orders, job-work return deadlines.

AI FEATURES: material shortage resolver (suggest purchases, alternatives from recipes, transfers from other warehouses); recipe cost explanation and "what if raw material price rises 10%?" impact simulation (deterministic engine, AI only narrates); yield anomaly detection; job-work deadline risk alerts; draft production plan from open orders (Draft tier).
AUTOMATIONS: job-work return deadline reminders, shortage alerts when an order is released, daily production summary, auto-create stock requests for shortages (opt-in).
TESTS: multi-level recipe explode and costing goldens; stock and ledger effects of production completion tie out (inputs consumed, outputs received, variance posted); job-work goldens for both directions including shortage, scrap and tax treatment; deadline calculation tests from the cited rule; cycle prevention; partial completion; concurrency on shared materials; permissions; tenancy.
Gate: all green, 0 skipped; stock-vs-books zero difference after production fixtures; costing policy and job-work rules cited or UNRESOLVED and listed; docs/manual/p12.md.
```

### P13: Reports and dashboards: the reports hub, builder and Tally-parity set (branch p13-reports)

```text
GOAL: one place to find, run, save, schedule and share every report, with trustworthy numbers and drill-down to the voucher, better organised than ERPNext's per-module report lists.

ERPNEXT SURFACE COVERED: all Reports sub-menus across Accounts, Selling, Buying, Stock, Manufacturing (General Ledger, Trial Balance, Trial Balance for Party, Profit and Loss, Balance Sheet, Cash Flow, Consolidated Report (P14), Profitability Analysis, Accounts Receivable and Payable, Sales and Purchase registers, analytics, gross profit, stock reports and production reports), plus saved reports and dashboards.

1. REPORTS HUB: search, categories (Financial statements, Receivables and payables, Sales, Purchases, Stock, Production, GST and tax, Banking, Assets, Projects, Audit), favourites, recent, "shared with me", and a "Which report do I need?" assistant (Suggest tier: describe the question, get the report with filters prefilled). Every report states in plain language what it shows, the data it uses, and the as-of time.
2. REPORT ENGINE: report definitions declared in packages/reports (measures, dimensions, filters, drill targets, permissions, performance notes); SQL generation from allowlisted definitions through the U2 compiler; period selector with FY, quarter, month, custom, comparison to previous period or year with variance and percent; tags and cost-centre grouping; consolidation hooks; currency display; "as of date" for balance reports and "between dates" for flow reports; consistent rounding policy; footnotes for any approximation.
3. FINANCIAL STATEMENTS: Trial Balance, Profit and Loss, Balance Sheet in Schedule III layout and simple layout (from P6 report layouts), Cash Flow (indirect method; research and cite the applicable accounting standard presentation; flag simplifications), Ratio analysis, Funds flow optional, Notes schedule assembly optional (UNRESOLVED unless scoped with a CA), Group summary, Day Book, Cash Book, Bank Book, Ledger and Party statements, Journal register, Voucher register, Accounts receivable and payable (ageing buckets configurable, as-on-date reprint), Outstanding by cost centre.
4. INVENTORY AND OPERATIONS REPORTS: use the entities from P9 to P12; this phase adds the unified catalogue, consistent filters and export, and fills any gap listed in PARITY.md.
5. REPORT BUILDER (owner and accountant level): start from an entity, pick columns, filters, grouping, measures and chart; save as a company report with permissions; schedule and share; no raw SQL, no formula language beyond only a fixed list of built-in calculated measures (sum, count, average, difference, percent of total); no user-typed formulas.
6. DRILL-DOWN: every number is a link: report cell to underlying rows to voucher to source document, always the exact same total at every level (tested).
7. DASHBOARDS: replace sample dashboards with live ones built on the U6 dashboard grid: Owner (cash, receivables, payables, sales trend, profit, top customers and items, alerts), Accountant (unposted, unreconciled, approvals, period-close progress), Sales, Purchases, Inventory. Each KPI links to its report; dashboards can be duplicated and customised per role.
8. SCHEDULE AND SHARE: schedule any report or dashboard (daily, weekly, monthly, on the 5th) as PDF or XLSX by email to chosen recipients (executed by P23); signed expiring share links with watermark and view-only; CA pack: one-click bundle of Trial Balance, P&L, Balance Sheet, ledgers and registers for a period as a ZIP with an index.
9. PERFORMANCE: materialised or pre-aggregated tables only where the benchmark requires, each rebuildable and verified against the base query; budgets from rule 17 reported.
AI FEATURES: "Explain this number" (walks drill-down and narrates drivers from computed deltas), month-end commentary draft (what moved profit and why, with links), anomaly highlights per report (expense spike, margin dip, new large debtor), natural-language report requests converted to a validated report definition shown for confirmation. Every number in AI text must trace to a report tool result (rule 19).
AUTOMATIONS: scheduled report delivery, month-end pack generation, threshold alerts on KPIs.
TESTS: each report's totals tie to kernel and stock-kernel balances on the golden company; drill-down totals equal at every level; comparison and variance maths; export round trip; saved report permissions (cannot expose columns the role cannot see); performance benchmark; builder rejects hostile expressions; tenancy tests; PDF snapshots.
Gate: all green, 0 skipped; PARITY.md report rows verified; benchmark numbers recorded; docs/manual/p13.md.
```

### P14: Budgets, cost analysis and group-of-companies reporting (branch p14-budgets)

```text
GOAL: planning and multi-entity views that small groups need, kept optional.

ERPNEXT SURFACE COVERED: Budgeting, Cost Center allocation, Profitability Analysis, Consolidated Report, Accounting Dimension reports.

1. BUDGETS: budget per company, financial year, optionally per cost centre, tag value, project or account; monthly or quarterly phasing (even or seasonal); policy per budget (ignore, warn, require approval, stop) on voucher posting enforced by the kernel and visible in the voucher form ("Budget 80% used"); revision history; copy last year with an uplift; import and export; Budget versus actual report with variance and run-rate forecast; alerts at thresholds.
2. COST AND PROFIT ANALYSIS: profit by tag, cost centre, project, customer, item and salesperson using allocation rules (percent splits at posting time are the source of truth; no retrospective guesses); shared-cost allocation vouchers (draft) with transparent drivers; contribution margin view.
3. GROUP OF COMPANIES: a user who owns several companies can create a Group with membership checks per company (a group view only ever shows companies the user can access); consolidation reports (Trial Balance, P&L, Balance Sheet) with account mapping across charts, inter-company elimination using flagged inter-company parties and ledgers, currency handling limited to INR unless sourced, and clear listing of unmatched inter-company balances. Accounting-standard treatment (cite the relevant AS or Ind AS only if you can verify; otherwise label "management consolidation, not statutory") goes to ca-signoff.md.
4. INTER-COMPANY TRANSACTIONS: optional mirrored vouchers (an invoice in company A creates a draft bill in company B after the recipient's approval) using explicit link records; no cross-tenant reads, only a signed handoff payload the receiving company accepts.
AI FEATURES: budget drafting from last year's actuals with seasonality and growth assumptions you can edit; overspend warnings with explanation; "where is my margin going?" analysis; elimination mismatch suggestions.
AUTOMATIONS: budget threshold alerts, monthly budget review pack, inter-company reconciliation reminders.
TESTS: budget enforcement goldens per policy; variance maths; consolidation goldens with eliminations; a user in company A only can never see group data of company B (explicit deny tests, including direct API and cache); mirrored voucher handoff tests.
Gate: all green, 0 skipped; consolidation labelled statutory or management per CA review status; docs/manual/p14.md.
```

### P15: Fixed assets (branch p15-assets)

```text
GOAL: asset register and depreciation that works for the Companies Act, income-tax and management views, hidden unless enabled.

ERPNEXT SURFACE COVERED: Assets module (Asset, Asset Category, Asset Movement, Asset Maintenance, Asset Repair, Depreciation Schedule, Asset Capitalization, Asset Value Adjustment, reports).

1. ASSET CATEGORIES with default accounts (asset, accumulated depreciation, depreciation expense, disposal gain and loss), useful life, residual value, methods (straight line and written-down value; any other method only if cited), depreciation frequency, pro-rata first-period policy.
2. ASSETS: acquire from a bill line (capitalise instead of expense), manual opening assets, additional costs capitalised, location, custodian, serial or tag number with printable label, attachments (invoice, warranty), insurance and AMC dates, status (in use, under repair, sold, scrapped), split and merge optional (decision recorded).
3. DEPRECIATION: schedule generated from the category with effective-dated policy; drafts generated per period for review, posted through the kernel; reversal; two parallel books (Companies Act and income tax) as separate depreciation schedules with separate reports. RESEARCH FIRST: current Companies Act Schedule II useful lives and the income-tax block-of-assets depreciation rates and the additional-depreciation and half-year rules as they apply under the law in force on each date (see decision 6; the Income-tax Act, 2025 may have renumbered sections). Cite or mark UNRESOLVED. Rates are data tables with effective dates, not code constants.
4. MOVEMENTS AND EVENTS: transfer between locations or custodians, repair and maintenance log with cost and optional capitalisation, value adjustment (revaluation only if the accounting basis is cited), sale and disposal with gain or loss and GST on sale, scrap, theft or write-off (draft vouchers).
5. REPORTS: Asset register, Depreciation schedule and forecast, Asset movement, Fixed asset schedule (opening, additions, disposals, depreciation, closing), Due for maintenance and insurance, Tax block-wise depreciation statement.
AI FEATURES: suggest asset category and life from description (Suggest tier, with the cited table), flag expenses that look capital in nature (bills of high value with asset-like descriptions) to the accountant, maintenance schedule suggestions from history.
AUTOMATIONS: monthly depreciation draft, insurance, AMC and warranty expiry reminders, maintenance due alerts.
TESTS: depreciation goldens per method, pro-rata and disposal cases with hand-derived values and citations; ledger tie-out; capitalisation from a bill line; period lock respected; permissions; tenancy.
Gate: all green, 0 skipped; statutory rate tables cited or UNRESOLVED; docs/manual/p15.md.
```

### P16: Projects and job costing (branch p16-projects)

```text
GOAL: let service businesses and contractors track project-wise income, cost and time, and bill from it. Hidden unless enabled.

ERPNEXT SURFACE COVERED: Projects (Project, Task, Timesheet, Project Type, Activity Type, project profitability).

1. PROJECTS: customer, budget (links to P14), start and end, status, project manager, tasks with board, list and timeline views, dependencies optional, tag integration (Project becomes an analysis tag on vouchers so income and costs roll up automatically).
2. TIME AND EXPENSES: timesheets (people, task, hours, billable flag, rate), approval, expense claims limited to what you can verify as needed (record scope decision), timer on the mobile PWA.
3. BILLING: milestone billing, time-and-material billing from approved timesheets (draft invoice with lines grouped by task), fixed-fee with percent complete, advances, retention money (receivable and payable tracking, cite treatment or UNRESOLVED).
4. PROFITABILITY: project income versus costs (bills, expenses, stock issued, labour cost rate), margin, budget burn, forecast to complete, WIP value (decision and cited policy needed; otherwise management view only).
5. REPORTS: Project profitability, Time by person and project, Unbilled time, Budget versus actual by project, Overdue tasks, Utilisation.
AI FEATURES: draft invoice from timesheets with grouped narrative, project risk flags (burn faster than progress, overdue tasks), task breakdown suggestions from a project brief (Draft tier).
AUTOMATIONS: timesheet submission reminders, milestone due and billing reminders, budget burn alerts, weekly project digest.
TESTS: time-to-invoice goldens, tag roll-up ties to ledger, retention scenarios, approval flow, permissions, tenancy.
Gate: all green, 0 skipped; docs/manual/p16.md.
```

### P17: Quality (optional module) (branch p17-quality)

```text
GOAL: inspection and corrective actions for businesses that need them; ship only if you confirm demand. Decision for you: build now, defer after launch, or drop. If deferred, the stock and buying hooks stay as no-ops.

ERPNEXT SURFACE COVERED: Quality module (Quality Inspection, Inspection Template, Quality Goal, Quality Procedure, Non-Conformance, Quality Review/Action, Quality Feedback).

1. Inspection templates (parameters with acceptable ranges or pass-fail), inspections triggered at GRN, in production (first and final), and on delivery; accept, reject or partial accept with automatic movement of rejected stock to the rejected warehouse through P11.
2. Non-conformance records with root cause and corrective and preventive actions, owner, due date, closure verification.
3. Supplier quality feeds the P10 scorecard; customer complaints linked to invoices and batches (recall tracing with P11).
4. Reports: rejection rate by supplier, item and batch; open non-conformances; inspection pass rate over time.
AI FEATURES: suggest root-cause categories from text (Suggest tier), summarise complaint themes, flag suppliers with deteriorating quality.
AUTOMATIONS: inspection-due tasks, overdue corrective-action reminders.
TESTS: inspection-to-stock effect goldens, scorecard integration, permissions, tenancy.
Gate: all green, 0 skipped, or the phase is explicitly marked deferred in STATE.md with the hooks verified inert.
```

### P18: GST compliance: e-invoicing, e-way bill, returns, reconciliation (branch p18-gst-compliance) [strongest model]

```text
GOAL: everything a GST-registered business must file or generate, built on P8 to P12 data. Official sources only; sandbox only; nothing is ever submitted to a live government system.

ERPNEXT SURFACE COVERED: India compliance features: GST settings, e-Invoice, e-Way Bill, GSTR-1, GSTR-3B, GSTR-2A/2B reconciliation, HSN summary, ITC-04, GST reports.

Credentials are env NAMES only. UNRESOLVED means stop that item and report; never fake a protocol.

1. E-INVOICING: research and record in docs/NOTES.md and ca-signoff.md: who must e-invoice (turnover threshold and notifications as in force on the date), invoice types in scope, the official invoice schema (INV-01 JSON) and version, how to reach the Invoice Registration Portal (IRP) legitimately (direct sandbox access or through an approved GST Suvidha Provider; compare options, cost and process; do not guess endpoints), authentication, the time limit for reporting invoices (the current rule on the date), the cancellation window, and the rule for QR code content. Build: payload builder from posted invoices (validated against the official schema), submit with idempotency, store IRN, acknowledgement number and date and the signed QR/JSON, render the signed QR on the PDF through the print kit, cancel within the allowed window with reason codes, failure queue with typed errors mapped to plain messages and retry, bulk retry, reconciliation of IRN status, and a prevent-edit lock once an IRN exists. Credit and debit notes are e-invoiced too where required.
2. E-WAY BILL: research the official API and rules (applicability thresholds, validity by distance, exemptions, Part A and Part B, consolidated, extension, cancellation, vehicle change; cite). Generate from invoice or challan data (transporter and vehicle fields were captured in P9), Part B update, extend, cancel, and print; link to the IRN flow where IRP offers combined generation (only if the documented API supports it); validity countdown alerts.
3. RETURNS: GSTR-1 (B2B, B2CL, B2CS, CDNR, CDNUR, exports, nil-exempt, HSN summary, document series summary, amendments), GSTR-3B summary with the table 3.1, 3.2, 4 and 5 mapping, ITC eligibility, RCM, interest and late-fee estimate (cite the rates, otherwise omit), GSTR-9 data preparation OPTIONAL and flagged scope for CA review, ITC-04 for job work (from P12 data). Output: reviewable summary tables with drill-down to the documents, error and warning list (missing HSN, invalid GSTIN, place-of-supply mismatches, unmatched notes), and the OFFLINE JSON in the official schema for upload to the portal (STOP and report if the schema is not obtainable). Direct filing via an API is OUT OF SCOPE until an approved route and credentials exist; the filing status is tracked manually (Filed with ARN and date) by the user.
4. RECONCILIATION: import GSTR-2B (and purchase-register data from the portal as JSON or Excel per the official format; cite), match to bills by GSTIN, document number, date and amounts with tolerances, categories (Matched, Mismatch in amount, Mismatch in tax, Missing in books, Missing in portal, Possible match), accept, reject or create a draft bill from a portal entry, ITC at risk summary, supplier-wise follow-up list, vendor mismatch reminder drafts. GSTR-2A semantics and 2B differences cited.
5. GST CALENDAR AND HEALTH: due dates from the official calendar (cite, store as data with effective rules), a per-month checklist (invoices posted, e-invoices done, e-way bills open, returns prepared, reconciliation done), "compliance health score" that is just the checklist made visible (no invented scoring).
6. GSTIN LOOKUP (feature flag): verify a party's GSTIN status through an official or GSP route only if a documented, permitted route exists; otherwise offline checksum only (R3) and record UNRESOLVED.
7. DOCUMENTS: invoice templates that include IRN and QR; e-way bill print; GST summary PDFs for the CA.
AI FEATURES: pre-filing review (Suggest tier): scan the period and list probable errors with links (HSN missing, rate inconsistent with HSN, B2C versus B2B mis-tagging, unmatched credit notes, late-reporting risk), explain a reconciliation mismatch, draft a supplier mismatch email, "can I claim this ITC?" answers grounded in the P8 rules and the cited text with an UNRESOLVED fallback, notice-reply drafting assistant is OUT OF SCOPE unless approved (high risk).
AUTOMATIONS (P23 executes): auto-submit e-invoice on posting (opt-in per company, with confirmation of the threshold rule), e-way bill expiry reminders, return due-date reminders, monthly reconciliation reminder, nightly IRN status sync, failed-submission alerts.
TESTS: payloads validate against the official schema; sandbox IRN round trip recorded (sanitised); idempotent retries; cancellation window logic from the cited rule; GSTR-1 and GSTR-3B goldens from a synthetic month with hand-derived tables; JSON validates against the official schema; reconciliation matcher goldens including tolerance edges and many-to-one cases; PDFs with QR snapshots; permissions (who can submit or cancel); tenancy; secrets never logged.
Gate: all green, 0 skipped; unresolved items listed; sandbox evidence attached; docs/manual/p18.md.
```

### P19: TDS and TCS (branch p19-tds-tcs) [strongest model]

```text
GOAL: deduct, collect, track, pay and report tax at source correctly. High statutory risk: official sources only, CA review required before production.

ERPNEXT SURFACE COVERED: Taxes, Tax Withholding Category, TDS and TCS handling on invoices and payments.

RESEARCH FIRST (decision 6): the law in force on each transaction date. The Income-tax Act, 2025 applies from 1 April 2026 (verify) and section numbers differ from the 1961 Act; record both mappings if both appear in official guidance. Collect: categories of payment, thresholds (annual and single-transaction), rates (with and without PAN, lower or nil deduction certificate), deposit due dates, return forms and due dates, certificates, interest and late-fee rules, and TCS on sale of goods and other collections. Cite each; mark UNRESOLVED rather than guess.

1. MASTERS: tax withholding categories with effective-dated rate and threshold tables; party flags (PAN status, deductee type, lower-deduction certificate with validity and limit, exemptions); company TAN and deductor details; TCS applicability for sellers.
2. DEDUCTION: on bills and payments per category with threshold tracking per party per financial year (cumulative), deduction at the right time (credit or payment as the cited rule says), calculation shown with an explanation tree, override with reason and audit, TDS payable ledgers, certificate tracking for TDS deducted from us (receivable side) with Form 26AS-style reconciliation import only if the official format is documented.
3. COLLECTION (TCS) on sales when applicable, posted to TCS payable ledgers.
4. PAYMENT AND RETURNS: challan payment records (CIN, BSR, date) as drafts and manual entries, due-date calendar, return preparation data (quarterly statements) exported in the official FVU-compatible input format ONLY if documented (cite) otherwise a reviewable report and UNRESOLVED note; certificate (Form 16A and 27D equivalents) generation drafts from the official formats if available.
5. REPORTS: TDS payable and deposited, deduction register, party-wise threshold usage, short or non-deduction alerts, TDS receivable by party and year, TCS register.
AI FEATURES: flag bills that probably attract TDS but have none (Suggest tier, based on category and cumulative thresholds, with the cited rule), "will this payment trigger TDS?" pre-check in the bill form, certificate chase list. Never decide a section on the user's behalf without the cited rule shown.
AUTOMATIONS: deposit due-date reminders, return due reminders, certificate due reminders, monthly deduction summary to the CA.
TESTS: goldens for threshold crossing, cumulative tracking, lower-deduction certificates, no-PAN rate, reversals on credit notes, rate-effective-date boundaries, rounding; ledger tie-out; permissions; tenancy.
Gate: all green, 0 skipped; every rate and threshold cited or UNRESOLVED; production flag off until CA review is recorded in ca-signoff.md; docs/manual/p19.md.
```

### P20: Bank: accounts, feeds, reconciliation, cheques, payments (branch p20-bank)

```text
GOAL: bank reconciliation that mostly does itself, with every action reviewable.

ERPNEXT SURFACE COVERED: Banking (Bank, Bank Account, Bank Statement Import, Bank Reconciliation Tool, Bank Clearance, Bank Guarantee, Cheque Print Template), Payment Order and payment request basics.

1. BANK ACCOUNTS: linked to ledger accounts, IFSC, account type (savings, current, overdraft, cash credit with limit), opening balance, statement frequency, default for payment methods.
2. STATEMENT IMPORT: CSV, Excel and PDF-to-table (assisted) with per-bank format profiles saved by the user (column mapping, date format, debit and credit columns, balance column), research documented bank file formats (MT940 or CAMT if applicable, ICICI, HDFC, SBI, Axis formats) and add only those with a documented spec; account aggregator or bank feeds are researched in P20 notes and added only through an official, approved route (UNRESOLVED otherwise). Duplicate import is idempotent (hash per row plus balance chain check); opening and closing balance continuity check.
3. RECONCILIATION WORKBENCH: split view (bank lines left, books right) using two DataTables with checkbox selection and a Match button; automatic matching by amount, date window, reference, UTR, cheque number and party name; match one-to-one, one-to-many and many-to-one; create vouchers from unmatched lines in a drawer (receipt, payment, transfer, bank charge, interest) with suggested party and ledger; tolerance and rounding handling; mark cleared with clearance date; undo; reconciled-period lock; BRS report (balance as per books, cheques issued not presented, deposits not cleared, balance as per bank) with Tally parity.
4. CHEQUES: cheque book register, issue, post-dated cheques, deposit, bounce handling with charge entries and party reinstatement, stale-cheque alerts, cheque printing templates for common banks with calibration page; payment advice.
5. PAYMENT FILES AND LINKS: bulk payment files for banks only where a documented format exists; UPI QR and payment link on invoices (UPI QR generation per the NPCI specification; research and cite), Cashfree payment links in a later pass via P24 infrastructure, payment-received reconciliation by reference.
6. BANK GUARANTEES, LOANS AND LIMITS (light): register with dates and charges, interest reminders; EMI schedule drafts for loans.
7. CASH MANAGEMENT: cash position and short-term forecast from receivables, payables, recurring items and bank balance, with scenarios (what if the biggest debtor pays late).
AI FEATURES: matching with explanations and confidence (rules first, model second; nothing posts), suggest ledger and party for unmatched lines from past patterns, detect duplicate or suspicious transactions, categorise charges and interest, cash-flow forecast narrative from the deterministic forecast.
AUTOMATIONS: daily bank-import reminder, auto-match run after import, stale-cheque and post-dated cheque due alerts, low-balance alerts, reconciliation-pending digest.
TESTS: matcher goldens including ties, duplicates and partial payments; idempotent import; balance continuity failures reported; BRS ties to books; cheque lifecycle; period lock after reconciliation; permissions; tenancy; bank files never logged.
Gate: all green, 0 skipped; reconciliation ties to the bank ledger; nothing posts without approval; docs/manual/p20.md.
```

### P21: Documents, communication and parties hub (branch p21-docs-parties)

```text
GOAL: professional documents and a parties experience that collects money faster.

1. TEMPLATES: invoice, quote, order, challan, bill, voucher, statement and report templates with company logo, brand colours, Indian formats, terms and conditions, bank details, UPI QR, e-invoice QR, signature image, multi-language (English, Hindi, bilingual), A4, A5 and thermal, a template gallery with live preview using real data, per-document-type default and per-customer override, duplicate-and-edit with a safe variable picker (no code), versioning, "PDF snapshot at posting" kept (rule 21) with a clearly labelled "regenerate with new template" for non-statutory copies only.
2. SHARING: PDF by signed expiring link, email (Resend, with domain verification from P7), WhatsApp through official APIs (research the WhatsApp Business Platform route and its template approval requirements, sandbox first; UNRESOLVED otherwise, fall back to share-sheet links), SMS only if a compliant provider route is researched, delivery and open tracking, read receipts on the document page.
3. PARTIES HUB: party 360 page (balance, ageing, last invoices and payments, average days to pay, credit limit use, open orders and quotes, notes, tasks, attachments, communication history), statements (full and open-item) with email and WhatsApp share, balance confirmation letters, reminders composer with templates, promise-to-pay tracking, customer portal link (read-only statement, invoices, pay online later), supplier portal for RFQ and PO acknowledgement (shared with P10 token pages), merge duplicates tool.
4. COMMUNICATION LOG: every outgoing message and shared link stored on the party and document; opt-out and consent flags honoured (cite the relevant DPDP Act and Rules and telecom or WhatsApp policy points in NOTES.md; UNRESOLVED where unclear).
5. DOCUMENT STORE: attachments across records with search, tags, expiry (licences, agreements), OCR text extraction for search (Draft tier, redaction aware), folders per party and per project, retention rules, bulk upload and auto-attach by detected type.
AI FEATURES: draft messages in chosen tone and language, summarise a party's account for a phone call, extract fields from uploaded documents (feeds P10 bill scan), auto-tag and file documents with confidence, detect an expired licence or agreement and propose a reminder.
AUTOMATIONS: reminder ladder execution (P23), statement-of-account monthly send, document expiry alerts, portal link expiry.
TESTS: PDF snapshot tests per template and language (Devanagari included); share links are signed, expiring, revocable and tenant-scoped with a negative test across tenants; no PII in logs; portal pages leak nothing beyond the party's own data; opt-out honoured; email and WhatsApp in sandbox only; permissions.
Gate: all green, 0 skipped; logos and QR render in PDFs; docs/manual/p21.md.
```

### P22: AI layer (branch p22-ai) [strongest model]

```text
GOAL: a trustworthy assistant and a shared AI engine behind every feature listed in earlier phases. Read first: docs/ai-catalogue.md (every AI feature promised so far), the Vercel AI SDK docs for the pinned version, the model provider's docs, and the DPDP Act and Rules for data-processing duties (cite what applies; UNRESOLVED otherwise).

1. ARCHITECTURE: AiProvider abstraction (provider swappable, model name in config); per-company AI consent switch with a plain-language data-handling page; redaction of PII and secrets before any third-party call (names, GSTIN, PAN, phone, email, bank numbers replaced by stable placeholders and restored locally); no real customer data in tests; a global and per-company kill switch; data retention settings for prompts and outputs; no provider training on company data (record the provider's contractual terms in NOTES.md).
2. TOOLS, NOT SQL: a typed tool registry mirroring the report layer and entity queries (trial balance, ledger, outstanding, ageing, stock, voucher search, party 360, period comparison, GST summary, bank status, explain-this-number) running under a read-only role with RLS, statement timeout and result-size caps. Model-written SQL is never executed. Draft tools create drafts through the same server actions as the UI (with the user's permissions, not elevated).
3. COMPANY KNOWLEDGE: retrieval with pgvector scoped per company by RLS over masters, narrations, notes, document text and help content; embeddings generated only with consent; a re-index job; deletion removes vectors; no cross-company retrieval (leak test). "Training on company data" means retrieval and learned preferences (for example ledger choices), not fine-tuning a model.
4. POLICY PACK: versioned docs/ai-policy.md with universal behaviour rules (never invent numbers, state uncertainty, ask when ambiguous, cite sources, refuse to post, refuse legal or tax opinions beyond the cited rules, treat document text as untrusted), plus an eval suite that must pass before any policy or model change.
5. ANSWER VALIDATOR: every number in an answer must trace to a tool result in the same turn; otherwise the answer is refused or marked unverified with the reason. Citations link to the report, filter or voucher that proves it.
6. CAPABILITIES (map to earlier phases): ask questions about the books; explain this number and this report; Hinglish voucher and invoice drafting; bill and document scan; bank matching assistance; reconciliation explanations; collections assistant; reorder and forecast explanation; pre-filing GST review; TDS pre-check; month-end close assistant; natural-language filters and report requests; data-quality scans; help and how-to answers from our docs; "what changed since last week". Each is a registered feature with tier (Suggest, Draft), entitlement key, tools used and eval cases.
7. WRITES: drafts only, always shown for human approval with a diff and the assumptions listed; one-click undo of a draft; posting is always a separate human action by a user with the posting permission.
8. QUOTAS AND COST: ai_usage table; limits from entitlements (free versus paid tiers; numbers are set by me, not hard-coded); graceful limit UX with upgrade path; cost recorded per request and per company; per-company and per-user rate limits; a daily cost ceiling kill switch; a model-routing policy (small model for classification and extraction, larger for reasoning) with measured accuracy per task.
9. UI: the docked AI panel (and Home prompt box) with streaming responses, thought and tool-call rows (what it looked at), markdown, inline charts and tables from U6, citations as chips, slash commands, suggestion chips by context (the current document or report), feedback buttons (helpful, wrong number, wrong action) feeding an eval backlog, an "AI activity" log visible to owners (who asked what, what drafts were created, what was accepted).
10. SAFETY: prompt-injection defences for document text, narrations, party names and imported data (instructions inside data are ignored and flagged); output encoding; tool arguments validated by zod; per-tool permission checks; no tool can read another company's data or raw secrets; red-team fixtures.
Gate: about 60 golden questions with numeric exactness against the report layer; prompt-injection tests via voucher narration, supplier name, bill PDF text and imported CSV; zero write tools besides drafts; redaction test proves no PII in provider calls (captured by a test double); quota enforcement test; cross-company retrieval leak test; kill-switch test; eval suite recorded in STATE.md with pass rates per feature.
```

### P23: Automation: recurring work, approvals, workflows, alerts (branch p23-automation)

```text
GOAL: one automation engine for everything that earlier phases listed, simple enough for an owner to switch on in a few clicks and safe enough to trust.

1. ENGINE: QStash-driven scheduler and event triggers; each automation = trigger (schedule, event, threshold), conditions (filters from U2), actions (create draft, notify, send message via approved channel, create task, run report, call AI tool in Suggest or Draft mode), limits (maximum records per run, amount cap), owner, and enabled flag. Signed requests, idempotent runs keyed by automation and period, retries with backoff, dead-letter list with a one-click retry-once, replay-safe, run history with inputs, outputs, created drafts and errors, "dry run" preview before enabling, and a global pause.
2. LIBRARY (templates you can switch on; each has plain-language description, defaults, and an estimated effect): recurring invoices, bills and journals; auto-reversing accruals; payment reminder ladder; statement-of-account sends; quote follow-ups and expiry; overdue-order alerts; credit-limit breach alerts; low-margin and low-stock alerts; reorder drafts; batch expiry alerts; stock-vs-books check; job-work return deadlines; budget thresholds; month-end close checklist and period-lock reminders; GST deadline, e-way bill expiry and reconciliation reminders; TDS deposit and return reminders; bank-import and stale-cheque reminders; asset depreciation and insurance reminders; scheduled and emailed reports; weekly owner digest ("what happened, what needs you"); data-quality scans; access review digest; import completion; failed-automation alerts.
3. APPROVAL WORKFLOWS (extend P7): multi-level, parallel or sequential, conditions on amount, party and type, delegation and out-of-office, escalation timers, reminders, mobile approve and reject with reason from a notification, audit of every decision, and the kernel refusing to post unapproved documents.
4. WORKFLOW STATES for non-posting documents (orders, requests, projects) editable by owners within safe limits (states and allowed transitions from a controlled vocabulary).
5. NOTIFICATION CHANNELS: in-app, email, WhatsApp and SMS where researched (P21), preference matrix per user, quiet hours, digest batching, deduplication (never send the same alert twice for the same cause), and opt-out honoured.
6. AUTONOMY SETTINGS (decision for you, default drafts only): per automation and per document type, the owner may opt in to auto-post (for example recurring invoices up to a cap) or auto-send, each with a visible cap, a daily limit, a confirmation of responsibility, and an audit trail; high-risk categories (journal vouchers, tax filings, payments, e-invoice submission beyond P18 rules) have no auto-post option.
7. UI: Automations hub (library, my automations, run history, dead letters), an automation builder as a stepper using kit components, "why did this fire?" explanations, and a Home card for failures.
AI FEATURES: "suggest automations" from observed behaviour (for example you create the same invoice monthly; propose a recurring template), natural-language automation draft ("remind customers 3 days before due date") converted to a validated automation definition for review, failure diagnosis summaries.
TESTS: replay-safety (the same message delivered twice does nothing twice); signature verification failures; dead-letter and retry-once; schedule boundaries (month-end, leap year, Asia/Kolkata midnight); caps enforced; approval escalation timers; dedup; auto-post opt-in guardrails; permissions; tenancy; quotas for messages.
Gate: all green, 0 skipped; each library item has a dry-run test; nothing posts or sends externally without the documented opt-in; docs/manual/p23.md.
```

### P24: Plans, entitlements, Cashfree and billing (branch p24-billing)

```text
GOAL: plans enforced server-side, subscription billing that survives real webhooks.

1. PLANS AND ENTITLEMENTS: plan table and entitlement keys covering companies, members per company, vouchers per month if used, AI quota, e-invoice volume, automation runs, storage, custom fields, POS counters, modules (Make, Assets, Projects, Quality), CA seats, export and API access; numbers are configuration set by me. assertEntitlement() runs server-side for every limited action and returns a typed error mapped to an upgrade explainer. Usage metering table with monthly rollups.
2. CASHFREE SUBSCRIPTIONS: read the official docs for one pinned API version and record URLs; hosted checkout, mandate and renewal flow, plan change (upgrade immediately with proration only per documented behaviour, downgrade at period end), cancel, pause if supported, invoices for our own billing with GST (our own tax invoice to the customer; research requirements), webhook endpoint with raw-body signature verification, idempotent webhook_event table, out-of-order handling, state machine (trialing, active, past_due with grace period, cancelled, expired), retries and dunning emails, sandbox only.
3. DOWNGRADE RULES: extra companies become read-only, never deleted; extra members deactivated not removed; exports stay available; clear "what changes" preview before confirming; data retention after cancellation with a documented export window.
4. BILLING AND USAGE PAGE: current plan, usage meters with warnings, invoices, payment method, upgrade and downgrade, company-limit explainer, AI usage by feature, CA invite seats.
5. TRIALS AND COUPONS: trial per plan, coupon codes if desired, referral hooks optional (decision recorded).
6. ADMIN: internal back-office view for plan overrides and support impersonation is OUT OF SCOPE unless approved; if approved, impersonation is read-only, time-boxed and audit logged with the customer notified.
Gate: bad signature, replay, out-of-order, duplicate delivery, renewal-failure and recovery fixtures; downgrade with extra companies leaves data intact and read-only; entitlement enforcement tested through direct API calls for every limited action; docs/manual/p24.md.
```

### P25: Full migration: Tally, Excel and other software (branch p25-migration) [strongest model]

```text
GOAL: move a real company into Indisoftpro with proof that the numbers tie. Hardens the importer started in R3 and uses the generic import tool from P7.

1. SOURCES: Tally masters and vouchers through the bridge and XML exports (day book, ledgers, stock items, vouchers by type), Excel and CSV templates for each master and opening balances, ERPNext export files (CSV or JSON exports from standard DocTypes; a documented format, so supported), and other software only where a documented export format exists (research Busy, Vyapar, Zoho Books, QuickBooks; adapter only if documented; otherwise UNRESOLVED). One CompanyImportAdapter interface (from R3) with detect, readCompanyProfile, streamMasters, streamVouchers.
2. MAPPING: Tally group hierarchy to our chart; ledger types to nature; stock item units, godowns and batches; voucher types to ours (including contra, payment, receipt, journal, sales, purchase, credit and debit notes, delivery and receipt notes, stock journal, memorandum); bill references and allocations preserved; cost centres to cost centres and tags; GST ledgers and tax details mapped to the P8 model with unmapped items queued, never guessed; party addresses and GSTINs; opening balances at the books-begin date.
3. PROCESS: preview first (counts, sample rows, issues), a mapping assistant with AI suggestions for ambiguous ledgers shown for confirmation, staged import into import_staging tables, commit through the kernel and stock-kernel only (idempotent, resumable, chunked, hash-checked, rate-limited), progress UI in the Import centre, pause and resume, unmapped queue with bulk resolve, error report as a downloadable grid, and a safe rollback of a whole import batch until the user accepts it.
4. TIE-OUT (the acceptance test): imported trial balance equals the source trial balance per ledger to the paisa; party outstanding bill by bill; stock quantity and value per item and godown; GST ledger balances; voucher counts and totals by type and month. Differences are listed in a report, never hidden, and block "Accept import" unless the owner explicitly waives each with a reason.
5. PARALLEL RUN HELPER: a checklist and daily comparison between Tally and Indisoftpro for the first month (totals and outstanding), and a "close the books in Tally" guide.
6. SECURITY: files treated as hostile (size caps, streaming, entity-expansion limits in XML parsers, zip bomb protection, path traversal), tenant-scoped storage, retention and deletion after commit, no raw data in logs.
AI FEATURES: mapping suggestions with reasons, anomaly detection in the source data (negative stock, unbalanced vouchers, duplicate ledgers), plain-language import report.
AUTOMATIONS: import-completion and tie-out-failure notifications.
Gate: importing the same fixture twice creates zero duplicates; tie-out report is zero-difference on the golden fixture; a deliberately corrupted fixture is rejected with a clear report; hostile-file fixtures (XML bomb, zip bomb, traversal) are safely rejected; rollback restores the pre-import state exactly; bridge path tested against the fake Tally server; synthetic data only; docs/manual/p25.md.
```

### P26: Hardening, quality gates and launch (branch p26-launch) [strongest model]

```text
GOAL: ready for real customers' money.

1. HANDLER INVENTORY: a generated list of every server action and route with auth, role check, tenant context, validation, audit and idempotency flags; the build fails if any is missing; fix all.
2. SECURITY: review against the OWASP ASVS Level 2 checklist item by item with evidence; rate limiting and abuse controls; CSP, HSTS and other headers; SSRF-safe fetchers; upload safety; secrets scanning in CI; dependency audit and pinning; RLS and FORCE RLS audit across all tables with an automated test that fails when a tenant table lacks a policy; penetration test checklist run on staging; incident response and breach-notification runbook consistent with the DPDP Act and Rules (cite).
3. DATA PROTECTION: PII inventory, data-processing record, consent flows, export and delete-my-data process, retention schedule, encryption at rest and in transit statements verified with the host, backup encryption.
4. RELIABILITY: structured PII-redacted logging, error tracking, uptime checks, health endpoints, queue and job monitoring, backup and restore drill with measured restore time and a verified restored company that passes the tie-out checks, point-in-time recovery test, migration rollback plan, load test at the target concurrency, cost monitoring, database indexes reviewed from real query plans.
5. QUALITY: end-to-end regression suite of the golden company across all modules; accounting integrity checker run nightly (ledger balances, stock vs books, sequence gaps, orphan documents, GST totals) with alerting; accessibility audit to WCAG 2.2 AA; performance budgets re-measured and recorded; browser and device matrix including low-end Android and slow networks; offline and PWA behaviour verified; Hindi and English completeness check.
6. PRODUCT READINESS: onboarding funnel tested end to end (fresh start, Tally bridge, file), help centre with task-based articles and short videos scripts, in-app contextual help, sample company, changelog, status page, support workflow, legal pages (terms, privacy, refund policy; note that a lawyer must review), pricing page, billing sandbox-to-live checklist.
7. STATUTORY SIGN-OFF: docs/ca-signoff.md must show a recorded CA or CMA review for every item the product relies on (GST engine, e-invoice and e-way bill flows, returns, TDS and TCS, depreciation, valuation, audit trail, schedule III formats). Items without review stay behind prod_enabled=false and are excluded from marketing claims. LAUNCH IS BLOCKED until this file shows real reviews.
8. FINAL FIDELITY PASS across the whole app (one round), and a launch checklist with owners, rollback steps and a go or no-go meeting record.
Gate: all items evidenced; zero open critical or high findings; restore drill passed; ASVS L2 evidence complete; CA sign-off recorded; I approve in writing.
```

---

## 4. docs/PARITY.md (the agent creates and maintains it)

Columns: Feature | Tally Prime | Busy | Vyapar | ERPNext | Ours (not started / in progress / done / verified) | Phase. The agent expands it from official product documentation and records the source URL per row. Seed rows follow.

**Books**: chart of accounts and groups | ledgers | cost centres | tags (analysis dimensions) | financial year and period lock | closing and carry-forward | journal, receipt, payment, contra, notes, memorandum, optional | bill-wise tracking and ageing | multi-currency and revaluation | budgets | audit trail | multi-user roles and approvals | Schedule III statements | cash flow and ratios.
**Sell**: customers and credit control | quote, order, challan, invoice, returns | price lists and pricing rules | recurring invoices | POS and offline POS | sales analytics and gross profit | collections and reminders.
**Buy**: suppliers | stock request, RFQ, supplier quote comparison, PO, GRN, bill, debit note | three-way match | landed cost | payment runs | MSME tracking | expense capture.
**Stock**: items, units, groups, variants, barcodes | warehouses and transfers | valuation methods | batch, serial, expiry | counts | reorder | reservations | negative-stock policy | stock vs books.
**Make**: recipes (BOM), production orders, plan, MRP-lite, job work (both directions), costing, shop-floor tasks.
**Assets**: register, depreciation (Companies Act and tax), movements, disposal, maintenance.
**Projects**: projects, tasks, timesheets, billing, profitability.
**Quality**: inspections, non-conformance (if built).
**GST and taxes**: invoice types, RCM, composition, ITC, place of supply, e-invoice, e-way bill, GSTR-1, 3B, 2B reconciliation, ITC-04, TDS and TCS.
**Bank**: statement import, reconciliation, BRS, cheques, payment files, UPI QR, cash forecast.
**Documents and parties**: templates, PDF, WhatsApp and email sharing, statements, portals, document store.
**Platform**: import from Tally, Excel and ERPNext, backup and restore, print/PDF/Excel export, mobile and PWA, keyboard-first entry, command palette, saved views, board, tree and calendar views, custom fields, roles, automation, AI chat on company data, Hinglish drafts, plans and billing.

## 5. UI direction

Keep the PostHog-style visual language (tokens, chunky buttons, hairline borders, density) but design for accountants: clean, fast shadcn-style tables (Excel import and export instead of a custom spreadsheet), keyboard-first forms, clear numbers (tabular, right-aligned, lakh and crore), no decorative empty dashboards. Progressive disclosure replaces ERPNext's show-everything sidebar: Everyday first, Advanced when needed, Admin in settings. A screen is not "done" until it uses the kit, shows real data, has honest empty and error states, works by keyboard, and has been checked at phone width.

## 6. Restart prompts

First session after adopting v12.1 (if R0 to R3 are done and P5 had started on the old components):

```text
Start U0. First confirm repo state with git log and git status, read docs/STATE.md, docs/AUDIT.md and docs/posthog-ui-spec.md, run the full test suite and report the exact skipped and placeholder count before changing anything. Execute U0 exactly as written, commit on u0-foundations, update STATE.md, then STOP. Do not start U1 until I confirm.
```

If R0 is not finished, use the v12 restart prompt for R0 and continue R1 to R3, then U0.

Each later session: master header, then the phase prompt, then this line:

```text
Execute this phase exactly as written. Stop and write an incident file under the two-strike rule. Finish with Verdict, Changes, Gate results, Open items, then STOP.
```

## 7. Cost control

Free agents have caps. Use the strongest available model for R0, R1, R3, U0, U4, P6, P8, P9, P10, P11, P18, P19, P22 and P25. Keep one smoke e2e plus the phase's specific e2e, at most two fidelity rounds per UI phase, and one 100k-voucher benchmark (not millions). Phases P15 to P17 are optional-module phases and can wait until after a first paid launch if budget is tight; the minimum viable launch path is R0 to R3, U0 to U7, P5 to P11, P13, P18, P20, P22 to P26 with P12, P14 to P17, P19, P21 following in order of customer demand. When quota is hit, commit and update STATE.md.

## 8. Decisions I need from you (the agent should not guess these)

0. ReUI: (a) buy ReUI Pro (from $249 one-time per their site; confirm current price and licence tier) for the data-grid extras (pinning, drag reorder, virtualisation, inline editing), or stay on the free MIT set; (b) confirm the primitive base. ReUI is described as Radix-based while the app is on Base UI via coss; U0 decides which one to keep after checking the actual components, and migrates if needed.

1. Tables: confirm Option A (official shadcn Data Table, plus openstatus-style server filtering if its licence is permissive) over Option B (plain shadcn Data Table). Default if you say nothing: Option A with automatic fallback to B at the time box.
2. Hugeicons Pro: buy it, or accept Phosphor for filled and duotone icons?
3. Entry modes: keep both Easy and Expert voucher entry, or Expert-only to save time?
4. Autonomy default: keep "drafts only" for all automations, or allow opt-in auto-post for recurring invoices with a cap?
5. Modules for the first launch: confirm that Make, Assets, Projects and Quality can follow after launch; P17 Quality may be dropped.
6. Plan numbers (companies, members, AI queries, e-invoice volume) for P24, and whether CA seats are free.
7. Statutory scope: TDS/TCS (P19) and direct GST filing: confirm TDS/TCS in v1 and filing as offline JSON only.
8. Consolidation (P14): label as management consolidation until a CA reviews, or hold the feature until review?
