# Indisoftpro v11: PostHog-style fresh-start prompt pack

Updated 25 Oct 2026. Replaces the leaner pack from the previous message. Built from the v7.3 lessons plus live research on PostHog's current UI stack, coss ui and Kumo. I have not read your v8 to v10 uploads.

## 1. What the research found

- PostHog's new design system is called **Quill**: React, TypeScript, **Base UI** and **Tailwind v4**, layered as tokens, primitives, components, blocks. Variants use CVA, classes merge with clsx and tailwind-merge, icons are lucide, every component root carries a data-slot attribute, and Base UI's render prop is used instead of Radix asChild. PostHog's own repo guide says default controls are h-7, body text is text-xs, and PostHog is migrating charts to its own canvas-based quill-charts and away from Chart.js.
- PostHog's older UI (LemonUI, Kea, Tailwind) is what most of your screenshots show. Quill is being rolled out behind a flag, so the screenshots are the primary target and Quill's rules fill gaps.
- **coss ui** is a Base UI component library distributed through the shadcn CLI (npx shadcn@latest add @coss/button), Tailwind v4, with a large catalogue (sidebar, combobox, autocomplete, command, table, field, form, number-field, kbd, frame, toolbar, meter, drawer, empty and more) and an AI skill. It is the closest match to Quill's architecture.
- **Kumo** (kumo-ui.com, @cloudflare/kumo) is Cloudflare's Base UI library with a CLI that copies blocks such as PageHeader into your repo.
- Decision: **coss as the base layer through the shadcn CLI, restyled with our own tokens to match PostHog; Kumo only to fill gaps, copied in and restyled; never mix two libraries inside one component** (PostHog's own rule).
- Licence and branding: do not use PostHog's name, logo, hedgehog art or copy. Re-implement layouts and patterns; do not copy code from PostHog's ee/ folder. Before depending on any @posthog/\* package, check its licence and npm availability; the default is to build on coss.

## 2. Which agent, free, as of 25 Oct 2026

- **Primary: Gemini CLI.** Open source, and one October 2026 roundup lists 60 requests per minute and 1,000 per day with a personal Google account, 1M-token context. Free limits change; verify when you start.
- **Fallbacks:** OpenCode (free Zen models or your Gemini key), Kilo Code (auto free routing) and Cline. Google Antigravity's free individual tier is useful for browser-based visual checking.
- Claude Code is not part of the free Claude plan.
- Honest limits: free agents are weaker than top paid models and have daily caps, so the whole product will span many sessions. Use the STATE.md handoff below. Use your strongest available model for the kernel phase.
- Free tiers may use your prompts for improvement, so only fixtures and synthetic data, never real customer or Tally data.

## 3. Final stack

pnpm + Turborepo. apps/accounts (sign-in, sign-up, onboarding) and apps/app (product). Packages: ui, kernel, db, tax, ai, config. Next.js App Router, TypeScript strict, Tailwind v4, Base UI via coss registry, TanStack Table and Virtual, shadcn Chart (Recharts) themed to PostHog, lucide icons, react-hook-form + zod, nuqs, cmdk. Drizzle + postgres.js, Supabase Postgres with RLS, Better Auth (cookie on the parent domain), QStash, Resend, Vercel AI SDK behind an AiProvider, Cashfree Subscriptions.

## 4. PostHog UI fidelity spec (observed from your 17 screenshots)

You must copy the screenshots into docs/reference/posthog/ before P0. The agent measures colours by sampling pixels with Python and Pillow, identifies the closest open font by eye (I have not confirmed which font PostHog uses) and records everything in docs/posthog-ui-spec.md.

1. **Canvas:** warm off-white greige page, white cards with a 1px border, small radius, almost no shadow.
2. **Left sidebar:** project switcher (letter avatar, name, chevron), search icon with a Ctrl K key hint, segmented tabs Apps / Files / Chat, grouped nav rows (icon + label, selected row has a soft pill), a Starred group with plus buttons, See all products, and a bottom group (Notifications, Settings, More, status line).
3. **Project menu:** popover with small uppercase section labels (PROJECT, ORGANIZATION, ACCOUNT) and a second flyout with search and New project. Our version: company switcher, FY, Billing and usage, Organization settings, Log out.
4. **Scene header:** product icon, bold title with a small chevron menu, description line, right-side buttons with a chunky bottom edge, a Quick start button with an orange count badge, an AI sparkle button and a panel-toggle icon.
5. **Tabs:** plain text tabs under the header, active tab in orange with an orange underline, 1px divider below.
6. **Filter bar:** pill buttons with leading icon and trailing chevron (date range, compare period, domains, Filters, Presets) plus an icon-only link button.
7. **KPI tiles:** label, large number, muted delta line ('vs. 0 prior'); empty copy 'No data for this period'.
8. **Chart cards:** title with a dropdown chevron, interval select, 'Open as insight' and a three-dot menu; blue and purple palette, light grid, smooth line with soft area fill, a 'Sample data' badge when mocked.
9. **Dashboards:** card meta line in small caps ('TRENDS \* LAST 90 DAYS'), title, 'Show details' toggle, three-dot menu; big-number tile, bar chart, stacked area, horizontal funnel bars with drop-off text, retention heatmap, red/orange/green NPS bars; top bar with date override, Add filter and 'Last updated 5 minutes ago' refresh.
10. **Index tables:** small uppercase muted headers, checkbox column, two-line name cell (title + muted description), type icon, favourite heart, relative dates, row menu; selection bar ('1 insight selected, Clear, Update tags, Delete selected' in a red outline).
11. **AI panel:** docked right panel with tabs, chat with collapsible 'Thought' rows and tool-call rows with a check mark, markdown answers with headings and bullets, composer with a mode select ('Auto'), Add context, slash commands, suggestion chips, third-party-LLM notice banner with a dismiss X.
12. **Home:** centred greeting, notice banner, large prompt box ('What can I help you with? / for commands'), shortcut chips, an 'Ask AI' suggestion list and Pinned dashboards.
13. **Welcome and onboarding:** product list left, prompt card with illustration right. Onboarding is a centred white card on a tinted background with logo, step title, 'Skip for now' and a primary 'Next'.
14. **Empty states:** illustration, headline, 'Build it for me' / 'Build it myself', and 'Start with a question' cards.
15. **Overlays:** toasts bottom right with a progress bar and 'View'; Quick start checklist popover with progress (1/16), grouped steps and struck-through done items; info banners with icon, orange links, action button and dismiss X.
16. **Right rail:** vertical labels (Notebooks, Docs, Help, Team activity, Discussion). Ours: Notes, Help, Activity, Comments.
17. **Settings:** left tree nav with Search settings and collapsible groups; right content in sections with an anchor-link icon and copyable code-style fields.
18. **Density defaults where screenshots are silent (from Quill docs):** control height 28px (h-7), small 24px, body text-xs, lucide icons.

**Accounting mapping:** Product analytics becomes Reports (All reports, My reports, Alerts, History). Insights become saved reports. Dashboards stay dashboards. Web analytics becomes Overview (cash, receivables, payables, sales trend). Quick start becomes Setup checklist (import from Tally, add first customer, first invoice, first receipt). Welcome becomes Home with 'Ask Indisoft AI'. Notebooks become Notes. Session replay and the SQL editor have no equivalent.

**Fidelity check (each UI phase, max two rounds to save quota):** Playwright screenshots at 1440x900 of the phase's pages; view each next to its reference; write a delta list; fix; stop.

## 5. Master header (paste at the top of every session)

```
You are the sole engineer and accounting-rules researcher for Indisoftpro, an AI-first accounting app for Indian small businesses (Tally/Vyapar/Busy alternative). Work autonomously: plan, build, test, fix, commit. Ask me only when blocked by a missing secret or an ambiguous statutory rule.
First read AGENTS.md and docs/STATE.md. At the end of every session update docs/STATE.md (done, next, blockers, open CA items).
Stack: pnpm Turborepo; apps/accounts and apps/app on separate subdomains; Next.js App Router, TS strict; Tailwind v4; Base UI via the coss registry (npx shadcn@latest add @coss/...), restyled with our tokens to match docs/posthog-ui-spec.md; Kumo only for gaps; Drizzle + postgres.js; Supabase Postgres with RLS and an app role without BYPASSRLS; Better Auth; QStash; Resend; Vercel AI SDK + Gemini behind AiProvider; Cashfree Subscriptions.
Rules:
- One phase per branch; small commits; never push; never touch production or print secrets (env NAMES only); no real customer data in prompts.
- Money: numeric(18,2) and decimal strings with decimal.js. No floats.
- Voucher writes only through packages/kernel. AI creates DRAFTS and suggestions only.
- Never invent tax rates, sections, formats or dates. Use cited official sources or mark UNRESOLVED in docs/ca-signoff.md. Never write CA-approved without a recorded review. Statuses: AI-verified, engineering-verified, CA/CMA-reviewed, production-approved.
- UI: Base UI via coss, Tailwind tokens only (no hex or arbitrary px in components), use render not asChild, do not mix component libraries inside one component, no PostHog name, logo or art.
- Tests: heavy on kernel, tax and tenancy; one smoke e2e and one route crawl per other phase; no per-screen audits. Run only the tests relevant to the phase plus typecheck and lint.
- Evidence: show commands and results for gates; anything not run is NOT RUN.
- If quota or rate limit is hit: commit, update docs/STATE.md, stop.
- Finish with Verdict, Changes, Gate results, Open items, then STOP.
```

## 6. Phases

**P0: Foundation, reference capture, design system (branch p0-design-system)**

```
Create the monorepo. Add docs/reference/posthog/ screenshots (owner supplies) and write docs/posthog-ui-spec.md: sampled colour tokens (canvas, card, border, text, muted, orange accent, blue and purple chart palette, success, warning, danger), font choice, radii, spacing, control heights. Init shadcn with the coss style, add the coss components needed (sidebar, button, input, select, combobox, autocomplete, command, dialog, sheet, drawer, popover, menu, tabs, table, badge, card, alert, toast, tooltip, kbd, field, form, number-field, switch, checkbox, skeleton, empty, scroll-area, toolbar, meter), then restyle them surgically through tokens only so each matches the spec (chunky bottom-edge button, pill filter button, uppercase section label, orange tab underline, etc.). Add lucide icons, en/hi i18n scaffolding, INR lakh/crore helper. Build a dev-only /dev/ui gallery. Add an ESLint rule banning raw hex and raw button/input/table outside the ui package. Local Postgres in Docker for tests. CI: typecheck, lint, tests.
Gate: both apps build; gallery screenshot compared with references (fidelity check); lint rule at zero violations.
```

**P1: App shell and PostHog patterns (branch p1-shell)**

```
Build apps/app frame: sidebar (project/company switcher flyout, search + Ctrl K command palette, Apps/Reports/Chat segmented tabs, grouped nav, Starred, bottom group), scene header, tabs, filter bar, KPI tile, chart card, dashboard grid with card meta line, index table with selection bar and saved-view tabs, info banner, toast, setup-checklist popover, right rail, docked right AI panel shell (static), empty-state patterns, settings layout with tree nav. Charts: shadcn Chart themed to the blue and purple palette with a Show details table toggle. Build apps/accounts with the onboarding card layout (centred white card, tinted background, Skip for now / Next). Use mock data and show a Sample data badge on it.
Gate: route crawl clean; fidelity check on Home, Reports list, Dashboard, Settings, onboarding versus references.
```

**P2: Database and tenancy (branch p2-db)**

```
Drizzle schema, SQL migrations and a checksum runner. Tables: company, membership(role, is_active), fiscal_year (Apr-Mar), audit_log (append-only), idempotency_key. withTenantTx sets app.company_id and app.user_id with set_config. Force RLS on every company table plus a meta-test. Add a DB target guard that refuses any URL that is not Docker or the allowlisted dev project.
Gate: cross-tenant denial tests, migrate from empty, RLS meta-test green.
```

**P3: Auth and onboarding (branch p3-auth)**

```
Better Auth (Google + email OTP via Resend), DB sessions, cookie on the parent domain, defineAction/defineRoute (session, membership, role, zod, audit). Onboarding wizard on accounts.*: company details, GSTIN checksum, FY, state, chart-of-accounts template, then redirect to app.*. Wire the company switcher.
Gate: sign-up to onboarded company e2e; revoked session and deactivated membership denied.
```

**P4: Accounting kernel (branch p4-kernel) \[strongest model\]**

```
Tables and DB triggers: account_group/account, voucher, voucher_line, gapless numbering, period lock. Invariants in SQL: balanced at commit, immutable once posted (reversal only), company isolation, append-only audit. Kernel API: draft, preview, post, reverse, amend, idempotency, projections. Voucher types: sales, purchase, receipt, payment, journal, contra, credit and debit notes.
Gate: fast-check properties (1,000 runs), concurrent posting without gaps or deadlocks, hand-derived golden ledger, one 500k-line benchmark reported as measured.
```

**P5: Masters and reports UI (branch p5-masters-reports)**

```
Contacts, items (HSN/SAC, UoM), chart of accounts, bank accounts as index tables plus quick-create sheets with creatable comboboxes. Reports in SQL (trial balance, ledger, day book, P&L, balance sheet) shown as Reports list, saved reports, and dashboards with the P1 patterns, drill-down to voucher, Open as report, Show details table. Replace P1 mock data with live data.
Gate: report totals tie to kernel balances; tenant isolation; fidelity check.
```

**P6: Tax and documents (branch p6-docs) \[strongest model\]**

```
Effective-dated tax data (every row cites an official source; prod_enabled=false), pure tax engine (CGST/SGST/IGST, cess, inclusive/exclusive, round-off), place of supply (UNRESOLVED when unspecified). Invoices, bills, credit/debit notes, receipts, payments with allocation, outstanding, weighted-average stock. Invoice composer with keyboard line entry, PDF, share link.
Gate: golden invoices tie to ledger; one e2e invoice to payment to report.
```

**P7: Inventory, orders, banking (branch p7-ops)**

```
Quotation, order, challan chain (non-posting), batch/serial/godown basics, bank statement import and reconciliation with draft suggestions, UPI QR.
Gate: no ledger effect before posting; reconciliation ties.
```

**P8: AI layer (branch p8-ai) \[strongest model\]**

```
AiProvider, redaction, consent. Make the docked AI panel real: Thought and tool-call rows, markdown answers, inline charts and tables, 'Open as report' to save a chart, context chips, slash commands, suggestion chips, Home prompt box. Read-only report tools (TB, P&L, aging, stock, search), cited answers. Hinglish entry into drafts, bill scan to draft, duplicate and anomaly flags, cash-flow and dues suggestions, explain-this-number.
Gate: about 30 golden questions with numeric exactness versus the report layer; zero write tools; prompt-injection test via narration text.
```

**P9: Automation (branch p9-auto)**

```
Recurring invoices, payment reminders, scheduled jobs on QStash (signed, idempotent, dead-letter list). Drafts only. Setup checklist and notifications go live.
Gate: replay-safe tests.
```

**P10: Cashfree and entitlements (branch p10-billing)**

```
Plans and entitlements enforced server-side; Cashfree Subscriptions (one pinned API version), hosted checkout, raw-body signature verification, idempotent webhook_event, state machine with grace period. Billing and usage page in the PostHog style. Sandbox only.
Gate: bad signature, replay, out-of-order and renewal-failure fixtures.
```

**P11: Migration and GST returns (branch p11-migrate-gst)**

```
Tally and Excel import through the kernel (idempotent, unmapped queue), GSTR-1/3B summaries and offline JSON from the cited official schema (STOP if unavailable), 2B matching.
Gate: import twice gives zero duplicates; totals tie.
```

**P12: Hardening and launch (branch p12-launch)**

```
Handler inventory (every handler wrapped), PII-redacted logging, backup and restore drill, CSP, health checks, legal stubs, PWA basics, one full-app fidelity pass. Launch is blocked until docs/ca-signoff.md shows a real CA review.
```

## 7. Restart prompt (paste into a fresh session now)

Paste section 5 (the master header), then:

```
Start P0. Before anything else, confirm docs/reference/posthog/ contains the owner's screenshots; if empty, STOP and tell me to add them. Create the repo, write AGENTS.md (the master header rules) and docs/STATE.md, then execute P0 exactly as written. Follow the fidelity check, then STOP.
```

## 8. Cost control

The UI now costs more than before, so everything else stays lean: no 5M-row benchmarks (one 500k run), no per-screen axe or 390px audits, one smoke e2e per phase, and at most two fidelity rounds per UI phase.
