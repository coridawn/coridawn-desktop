# Indisoftpro v13: 12-hour unattended sprint pack (vertical slices, 3 lanes, free-model friendly)

Written 31 Oct 2026. This pack replaces the run order of v12.1 for the next sprint. v12.1 (docs/prompt-book/v12_1.md) stays as the detailed **reference spec**; lane prompts below tell agents exactly which v12.1 section to read, and nothing else from it.

What I could see: the STATE.md you uploaded is the old one (it still says P3, dated 26 Oct), so I could not see what your five agents built. Wave 0 below therefore starts with a ground-truth audit and does not depend on any status claim.

---

## 1. Why five agents for two hours got nowhere, and what changes

Likely causes (I cannot see your repo, so these are ranked guesses; Wave 0 checks them):

1. **One shared key, five agents.** Third-party docs for NVIDIA NIM's free tier report about 40 requests per minute per key (secondary source, not NVIDIA's own page; check yours). Tool-using agents make many calls per minute, so five agents on one key spend most of their time on 429 retries. **Run at most 3 agents at once, and stagger starts by 5 minutes.**
2. **Horizontal phases on top of mock data.** Every phase added screens, but nothing ever connected the screens to real posted data, so each new phase inherited a dashboard fed by `mock.ts`. This pack builds **vertical slices**: seed real data first, then every screen reads it.
3. **Parallel agents editing the same files** (schema, migrations, nav, shared packages). Result: merge conflicts, broken builds, agents "fixing" each other. This pack gives each lane its own worktree, its own folders and its own migration prefix.
4. **Claims without evidence.** A weaker model will say "done" when it is not. This pack makes one command, `pnpm gate`, the only judge of "done", and adds an independent verifier agent at the end.
5. **Phases too big for the context window.** Each lane prompt is small, has MUST/SHOULD/COULD items and a time box.

## 2. What 12 hours with a free model can honestly deliver

**In scope (V1, "real and usable"):** a dashboard on real data; add/edit/post sales, purchases, money in/out, adjustments; customers, suppliers, items, stock; the core reports with drill-down; GST calculation and GST summaries; e-invoice and e-way bill **up to the provider boundary** (payloads, validation, status flow, mock provider); an on-device AI assistant with report generation and an all-companies view; recurring work, reminders and bank-statement import; Tally import verification.

**Not achievable unattended in 12 hours, so it goes to V2 and is stated plainly in the app and docs:** live IRP/e-way bill filing (needs your GSP/NIC credentials and a registered GSTIN), GST return filing, bank feeds, subscriptions, manufacturing, fixed assets, projects, quality, TDS/TCS, the mobile app, and the human CA review. If an agent claims any of these is "complete", treat it as a bug.

## 3. Operating model

### 3.1 Waves and time boxes

| Wave | Who                            | Time box | Output                                                                                                            |
| ---- | ------------------------------ | -------- | ----------------------------------------------------------------------------------------------------------------- |
| W0   | 1 agent, alone                 | 90 min   | Ground truth, one integration branch, working `pnpm gate`, real dashboard on seeded data, contracts for the lanes |
| W1   | Lanes A, B, C in parallel      | 4 h      | Transactions, Items/Stock/Parties, Reports                                                                        |
| I1   | Integrator (1 agent)           | 30 min   | Lanes merged, gate green                                                                                          |
| W2   | Lanes D, E, F in parallel      | 4 h      | AI assistant, GST and e-invoice-ready, Automation and data-in                                                     |
| I2   | Integrator                     | 30 min   | Lanes merged, gate green                                                                                          |
| W3   | Verifier agent (fresh session) | 90 min   | Tries to break it, fixes top issues, writes HANDOVER.md                                                           |

Sum is about 12 hours including merges. If a wave runs late, **cut COULD items first, then SHOULD**, never the gate.

### 3.2 Git layout (no pushing, ever)

```text
git branch integration            # created by W0 from the best branch
git worktree add ../wt-a lane-a-transactions
git worktree add ../wt-b lane-b-stock
git worktree add ../wt-c lane-c-reports
# W2 later: lane-d-ai, lane-e-gst, lane-f-automation
```

Each lane agent works only inside its own worktree. Lanes rebase on `integration` every 60 to 90 minutes (`git rebase integration`), run `pnpm gate`, and keep working. Only the Integrator merges into `integration`.

### 3.3 Ownership matrix (prevents conflicts)

| Area                                                                                       | Owner                                                                                                       | Others may                                                                                                                                                                                                          |
| ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/db` schema core, `packages/kernel`, `packages/contracts`, `scripts/gate.*`, seed | W0 / Integrator                                                                                             | read only                                                                                                                                                                                                           |
| New tables                                                                                 | the lane that needs them                                                                                    | add files only in their own folder `packages/db/src/schema/<lane>/` and SQL migrations named `<UTC yyyymmddhhmm>_<lane>_<name>.sql` (no edits to shared journal files; W0 makes the runner apply by filename order) |
| `apps/app/src/modules/<lane>/**`                                                           | that lane                                                                                                   | nothing else                                                                                                                                                                                                        |
| `packages/services/src/<lane>/**`                                                          | that lane                                                                                                   | read only                                                                                                                                                                                                           |
| `packages/ui`                                                                              | W0 and Lane C (data grid wrappers only)                                                                     | lanes import, never edit; request changes in `docs/ui-requests.md`                                                                                                                                                  |
| Navigation, commands                                                                       | each lane exports `apps/app/src/modules/<lane>/module.ts`; `pnpm gen:modules` (W0) writes the combined file | never edit the generated file                                                                                                                                                                                       |

### 3.4 Contracts that let lanes work in parallel

W0 creates `packages/contracts` with TypeScript interfaces, Zod schemas and **no-op implementations**:

- `TaxEngine.computeDocumentTax(doc) -> TaxResult` (no-op: zero tax). Lane E replaces it.
- `StockEngine.recordMovement(m)`, `StockEngine.getLevels(q)` (no-op: returns empty). Lane B replaces it.
- `ReportQueries` (trial balance, ledger, day book, receivables, payables, P&L, balance sheet). Lane C implements; Lane D and the dashboard read through it.
- `EInvoiceProvider`, `NotificationSink`, `Clock` (so tests can fix time).

Lane A calls `TaxEngine` and `StockEngine` through the contracts only. That is why A, B, C and later E can run side by side.

### 3.5 Running overnight on Windows (adapt to your install)

Before sleeping: prevent sleep (`powercfg /change standby-timeout-ac 0` and `monitor-timeout-ac 0`), keep Docker and Postgres running, plug in power, free at least 20 GB, and run `git bundle create ..\backup.bundle --all` once. Use a supervisor loop so an agent that exits (rate limit, crash) is restarted with the resume prompt:

```powershell
# run-lane.ps1  usage: .\run-lane.ps1 -Worktree ..\wt-a -Prompt prompts\lane-a.md
param($Worktree, $Prompt)
Set-Location $Worktree
$deadline = (Get-Date).AddHours(4)
while ((Get-Date) -lt $deadline) {
  $env:LANE_DEADLINE = $deadline.ToString("o")
  claude -p (Get-Content $Prompt -Raw)     # check `claude --help` for your flags; your proxy/model routing is already set
  Start-Sleep -Seconds 90                  # back off so 429s clear
}
```

Unattended runs need tool permissions pre-approved. Only do that inside these disposable worktrees, with no production secrets in the environment. Do a 10-minute dry run before you leave.

Privacy note: with a hosted model, whatever the agent reads in the repo is sent to that provider. Keep real customer or Tally data out of the repo (the seed is synthetic by rule).

### 3.5b Start everything now and go to bed (lanes wait for Wave 0)

Wave 1 cannot start before Wave 0's CORE steps are done: the lanes need the `integration` branch, the contracts, the filename-ordered migration runner, the module generator and the gate. Starting them earlier recreates the merge chaos. But you do not have to wait awake. Wave 0 now writes `docs/.w0-core-done` after its core steps (about 60 to 70 minutes), then keeps going on the dashboard. A waiting launcher starts each lane the moment the marker appears.

```powershell
# start-lane.ps1   usage: .\start-lane.ps1 -Main C:\path	o\main -Name a -Branch lane-a-transactions -Prompt prompts\lane-a.md -WaitFor .w0-core-done -DelayMinutes 0
param($Main, $Name, $Branch, $Prompt, $WaitFor = ".w0-core-done", [int]$DelayMinutes = 0, [int]$MaxWaitHours = 3)
$marker = Join-Path $Main "docs\$WaitFor"
$giveUp = (Get-Date).AddHours($MaxWaitHours)
while (-not (Test-Path $marker)) {
  if ((Get-Date) -gt $giveUp) { Write-Host "Marker never appeared, not starting lane $Name"; exit 1 }
  Start-Sleep -Seconds 60
}
Start-Sleep -Seconds ($DelayMinutes * 60)
$wt = Join-Path (Split-Path $Main -Parent) "wt-$Name"
git -C $Main worktree add $wt -b $Branch integration
.\run-lane.ps1 -Worktree $wt -Prompt $Prompt
```

Open one terminal per process and start them all now:

| Terminal | What                                                    | Notes                         |
| -------- | ------------------------------------------------------- | ----------------------------- |
| 1        | Wave 0 agent in the main checkout, using `run-lane.ps1` | writes the markers            |
| 2        | `start-lane.ps1 -Name a ... -DelayMinutes 0`            | starts when core is done      |
| 3        | `start-lane.ps1 -Name c ... -DelayMinutes 5`            | stagger                       |
| 4        | `start-lane.ps1 -Name b ... -WaitFor .w0-done`          | waits for the whole of Wave 0 |

That keeps you at 3 agents most of the time (Wave 0 plus A and C), with Lane B starting when Wave 0 ends, which respects the rate-limit ceiling. If Wave 0 never writes its marker, the lanes simply never start, which is safe. Set `MaxWaitHours` to match your sleep window.

### 3.6 Default decisions (agents apply these, they do not ask)

| #   | Decision                                                                                                                                                                                                                                                                                                 |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | UI language: **English only**. Remove the Hindi dictionary, `?lang=hi`, any Hinglish copy. Keep the typed `en` dictionary.                                                                                                                                                                               |
| D2  | Stock valuation: weighted average (company setting; FIFO is V2).                                                                                                                                                                                                                                         |
| D3  | Numbering: gapless per series per financial year, for example `INV/2026-27/0001`.                                                                                                                                                                                                                        |
| D4  | GST rates are rows in a `tax_rate` table the user picks from, each with `source_url`, `effective_from`, `verified` flag. Dev placeholder rows are flagged `dev-placeholder` and the UI shows "Rates not verified" until a human marks them verified (see ca-signoff.md). Never hard-code a rate in code. |
| D5  | Currency: INR only in V1.                                                                                                                                                                                                                                                                                |
| D6  | AI: starts in **no-model mode** (rules, instant, works everywhere); local model is an opt-in download; hosted fallback disabled by default.                                                                                                                                                              |
| D7  | Dates dd/mm/yyyy; FY April to March; time zone Asia/Kolkata.                                                                                                                                                                                                                                             |
| D8  | Roles: owner, accountant, staff, viewer (read-only, for a CA).                                                                                                                                                                                                                                           |
| D9  | Free plan limits come from the `entitlement` table (owner edits later); code never hard-codes numbers.                                                                                                                                                                                                   |
| D10 | Inventory is on for trading, retail and manufacturing business types and off for services; a company setting can change it.                                                                                                                                                                              |

### 3.7 Plain-language labels (primary label first, accounting term shown in a tooltip and an "Accounting view" toggle)

| Accounting term               | Label shown                           |
| ----------------------------- | ------------------------------------- |
| Sundry debtors / receivables  | Customers owe you                     |
| Sundry creditors / payables   | You owe suppliers                     |
| Voucher                       | Entry                                 |
| Sales invoice / Purchase bill | Sale / Purchase                       |
| Receipt / Payment             | Money in / Money out                  |
| Journal                       | Adjustment                            |
| Contra                        | Cash and bank transfer                |
| Ledger                        | Account history                       |
| Trial balance                 | Account balances check                |
| Profit and loss               | Did I make money? (Profit and loss)   |
| Balance sheet                 | What you own and owe (Balance sheet)  |
| Day book                      | Everything entered today              |
| Narration                     | Note                                  |
| Dr / Cr                       | You get / You give (toggle for Dr/Cr) |
| Outstanding ageing            | Who is late and by how long           |
| Reconciliation                | Match with bank                       |

Every number on a dashboard or report has a small "Explain" action that opens the AI panel with a preset question. Every form has a short helper line in plain words.

---

## 4. Master header v13 (paste at the top of EVERY session, then paste one lane prompt)

```text
You are one engineer in a team building Indisoftpro, a cloud accounting app for Indian small businesses. UI is English only. You work ONLY in your own git worktree and branch. Never push. Never touch other lanes' folders.

START OF SESSION (every time, also after a restart):
1. date. Read docs/RESUME.md, docs/STATE.md, docs/REALITY.md, AGENTS.md, and your lane prompt. Note the deadline in env LANE_DEADLINE; run date before each major step and stop adding scope when 20 minutes remain.
2. git status. If the tree is dirty, work out why before doing anything else.

RULES
1. EVIDENCE: nothing is done until `pnpm gate` passes. Paste the gate summary (command, exit code, last 15 lines). Never write "should work", "likely fixed" or "done" without it.
2. SMALL STEPS: one feature at a time. After every change run the narrowest test, then typecheck. Commit after every green step with a clear message. Never leave the tree red at the end of a session.
3. READ BEFORE USING: before using a library API, read its docs for the pinned version or read the installed type definitions. Do not guess names, routes or options. Record the URL in docs/NOTES.md.
4. TWO STRIKES: if the same error survives two fixes, stop, write docs/incidents/<date>-<slug>.md (symptom, evidence, root cause hypothesis, what is ruled out), then fix the root cause. No renames or random retries.
5. NO MOCK DATA in product routes. Import of mock/fixture files is allowed only in tests and /dev. A screen must show real data, a real empty state, a real error state and a loading state.
6. TESTS THAT DO NOT RUN DO NOT COUNT. No skipped, todo, empty or placeholder tests. NOT RUN = failure.
7. MONEY: numeric(18,2) in the database, decimal strings in code via decimal.js, never floats. All posting goes through packages/kernel. Never write accounting rows directly.
8. TENANCY: every company table has RLS; every query runs inside withTenantTx; every new table gets a cross-company denial test.
9. STATUTORY: never invent a tax rate, threshold, section, schema field or date. Use a cited official source or mark UNRESOLVED in docs/ca-signoff.md, build everything else, and keep the behaviour disabled or flagged. Never write "CA-approved".
10. UI: use only components from packages/ui (shadcn + coss + ReUI with Base UI), HugeIcons through packages/ui/icons, tokens from docs/posthog-ui-spec.md and docs/posthog-ai-ui-spec.md. No raw hex, no native alert/confirm, no console.log, no `any`. English copy only.
11. CONTEXT HYGIENE: do not print large files or logs; use grep, head, tail, and view ranges. Re-read docs/RESUME.md every 45 minutes.
12. NEW DEPENDENCIES: allowed only when necessary; list each in docs/NOTES.md with the reason and licence. No dependency that needs a paid key.
13. SECRETS: use env variable names only; never print or commit values.
14. SCOPE: MUST items first, then SHOULD, then COULD. At the time box, stop and run the gate. Do not start new scope.
15. END OF SESSION: update docs/RESUME.md (what is done, what is next, exact commands to resume), commit, then print the GATE REPORT in this form:
   GATE REPORT: lane=<x> | commands run | results | skipped tests: N | not-run items: list | open issues: list
```

### `pnpm gate` (W0 builds it; it is the only judge of done)

One command, `node scripts/gate.mjs`, runs in order and stops on the first failure: format check, typecheck, lint (including the custom rules: no mock imports in product routes, no native dialogs, no console.log, no lucide or direct icon imports), unit tests, DB integration tests (Docker Postgres), tenancy tests, `next build` for both apps, the route-crawl e2e (every route: no dev-overlay issue, no console error, no 4xx/5xx), and a **skipped/placeholder test counter** that fails if it is above zero. It writes `.gate/last.json` and prints a short summary. Lint memory settings (NODE_OPTIONS) live inside the script.

---

## 5. Wave 0: ground truth, one branch, real dashboard

```text
LANE: W0 (single agent, alone, 90 minutes). Branch: integration.

GOAL: one working codebase on one branch, a gate that tells the truth, and a dashboard that shows REAL numbers from REAL posted data.

ORDER OVERRIDE (so the lanes can start early): do the CORE steps first, in this order: 1, 2, 4, 5. Then write the start marker. Only after the marker, do steps 3, 6, 7, 8.
CORE DONE CONDITIONS (all true before the marker): `integration` exists and is checked out in the main checkout; `pnpm gate` is green EXCEPT the route-crawl entries for `/` and `/dashboard`, which you list in `.gate/known-red.json` with the reason (remove them in step 3 and 6); packages/contracts and packages/services exist; the migration runner applies SQL by filename order; `pnpm gen:modules` works; `pnpm seed:demo` works and its invariants pass.
MARKER: create the file docs/.w0-core-done containing the commit hash and the time, commit it, and continue. Do NOT touch packages/db, packages/kernel, packages/contracts or scripts/gate.* after the marker except for bug fixes announced in docs/RESUME.md. When all steps are finished, also create docs/.w0-done.

STEP 1: GROUND TRUTH (20 min)
- git branch -a, git worktree list, git log --oneline -30 on every branch that has recent commits. Several agents worked in parallel, so expect overlapping work and breakage.
- Pick the base: the branch whose kernel, masters and auth are most complete AND that typechecks. Create `integration` from it. Do not spend more than 25 minutes choosing. For every other branch with useful commits, try a merge or cherry-pick into integration only if `pnpm typecheck` stays green; otherwise tag it `archive/<name>` and list it in docs/REALITY.md.
- Write docs/REALITY.md: a table of areas (auth, companies and switcher, onboarding, Tally import, kernel, masters, vouchers, reports, dashboard, inventory, AI panel, i18n). For each: REAL / PARTIAL / MOCK / BROKEN, evidence (command or file), file paths. Replace the stale docs/STATE.md with a short truthful one that points to REALITY.md.

STEP 2: THE GATE (15 min)
- Create scripts/gate.mjs as described in section 4 of the pack and make `pnpm gate` work. Where something fails, list it in REALITY.md; fix blockers only (build, typecheck, DB). Do not fix everything.

STEP 3: THE DASHBOARD ERROR (15 min)
- Run both apps. Reproduce the dashboard failure with the route-crawl (capture server log and browser console). Fix the root cause. Add a regression test in the crawl.

STEP 4: CONTRACTS AND SERVICES (15 min)
- Create packages/contracts (interfaces, Zod schemas, no-op implementations) exactly as in section 3.4 of the pack.
- Create packages/services with ReportQueries for the dashboard: getDashboardSummary(period, compare), getSalesTrend, getTopCustomers, getExpenseBreakdown, getCashFlow, listOverdueInvoices, listRecentEntries. Each runs in withTenantTx and reads posted kernel data only.
- Make the migration runner apply SQL by filename order (lane-prefixed timestamps), and add `pnpm gen:modules` (scans apps/app/src/modules/*/module.ts and writes the combined nav/commands file).

STEP 5: DEMO SEED (15 min)
- `pnpm seed:demo` creates a company flagged is_demo for the current dev user using ONLY the kernel API: deterministic (fixed seed), synthetic, 90 days: 25 customers, 12 suppliers, 40 items, about 150 entries (sales, purchases, money in, money out, adjustments, cash/bank transfers) with realistic overdue invoices. After seeding assert the invariant: debits equal credits and the trial balance sums to zero. Idempotent (running twice does not duplicate).

STEP 6: DASHBOARD V1 ON REAL DATA (20 min)
- Rebuild apps/app dashboard with ReUI-style PostHog layout: filter bar (period: this month default / last 30 days / this financial year / custom; "Compare to previous period" switch; refresh), then a KPI row: Money in bank and cash, Customers owe you, You owe suppliers, Sales this month, Expenses this month, Profit this month (each with change versus the previous period), then charts: Sales vs purchases over time, Top 5 customers, Expense breakdown, Cash in vs out; tables: Overdue invoices (top 10, days late, "Draft reminder" button), Recent entries; "Things to look at": 3 to 5 rule-based observations computed from the numbers (no model needed). Each tile links to its report; each number has an Explain action (opens the AI panel with a preset question).
- A company with no entries shows real zeros plus a "Get started" card (Add your first sale, Import from Tally, Enter opening balances). Remove every "Sample data" badge; only the demo company shows a "Demo company" banner with a Delete demo action.
- Money shown in INR with lakh/crore grouping. Dates dd/mm/yyyy.

STEP 7: ENGLISH ONLY (5 min)
- Remove the Hindi dictionary, the `?lang=hi` handling, language switchers, Hinglish copy.

STEP 8: FINISH
- Acceptance: (a) dashboard numbers equal figures computed independently with SQL in a test, for the demo company; (b) `pnpm gate` green with 0 skipped; (c) an empty company shows zeros and Get started, no errors; (d) cross-company test: a second company never sees the demo company's numbers.
- Write docs/RESUME.md with the lane worktree commands from section 3.2, update REALITY.md, commit, print the GATE REPORT.
```

---

## 6. Wave 1 (three lanes in parallel)

### Lane A: Transactions (branch lane-a-transactions)

```text
LANE: A, Transactions. Time box 4 hours. Owns: apps/app/src/modules/transactions, packages/services/src/transactions, schema folder schema/transactions.
READ (only these): packages/kernel public API; v12.1 sections "P6" and "P9" (Sell) and "P10" (Buy) for rules; contracts TaxEngine and StockEngine (use through the contract only).

GOAL: a small-business owner can record every common money event in plain language, and every entry posts correctly.

MUST
1. "Add" menu with five guided flows (labels from the pack): Add sale, Add purchase, Money in, Money out, Adjustment; plus Cash and bank transfer, Sale return (credit note), Purchase return (debit note). Each flow is a short form in plain words, with the party picker (search or "Create new" in a dialog), a line-items grid (ReUI Data Grid, editable cells: item or description, quantity, rate, discount, tax shown from TaxEngine, amount), automatic totals, due date from payment terms, note, attachments, and a live "What this does to your books" preview (the accounting effect in plain words, with an "Accounting view" toggle that shows debits and credits).
2. Posting rules through the kernel: Sale = customer account debited for the total, sales account credited for the net, output tax accounts credited; Purchase = purchases or expense account debited, input tax debited, supplier account credited; Money in = bank or cash debited, customer credited; Money out = supplier debited, bank or cash credited; Sale return and Purchase return reverse the matching sale or purchase proportionally; Adjustment = free debit and credit lines that must balance; Cash and bank transfer between cash and bank accounts. When an item is a stock item and inventory is on, call StockEngine.recordMovement in the same transaction (no-op until Lane B lands).
3. Settlement: Money in and Money out can be allocated against specific open sales or purchases (invoice-wise), against "on account", or as an advance; outstanding amounts update; partial payments work; over-allocation is rejected.
4. Document lifecycle: Draft (autosave) then Posted; Cancel posts a reversal (never deletes); Edit of a posted entry = cancel and re-create with a link; numbering gapless per series per FY (D3), allocated at posting, safe under 50 concurrent posts; period lock respected.
5. Entries list page (ReUI Data Grid): columns picker, filters (type, party, status, date, amount, overdue), sort, search, saved views, row actions (view, duplicate, cancel, print), bulk select, totals footer, CSV export. Document page: header with status chip, party, totals; timeline (created, posted, payments, reminders); linked entries; print preview and PDF via print CSS using the company logo.
6. Keyboard: N for new, Ctrl+Enter to post, Tab through grid cells, arrow keys, Esc to cancel, "/" to search.
7. Everything uses real data. Entries made here must show up on the dashboard and reports built by Lane C without extra work.

SHOULD
8. Duplicate-entry warning (same party, amount, date), "Repeat this sale" action, invoice share link (read-only page) and a WhatsApp share URL (wa.me link, no API), quick-create party/item inside any entry, unsaved-changes guard.

COULD
9. Barcode field on item search, multiple price lists, round-off setting.

TESTS (all must run and pass)
- Each entry type posts the expected debit/credit rows (golden cases with exact decimals).
- Settlement: partial, full, over-allocation rejected, advance then allocate.
- Cancel reverses exactly; numbering has no gaps across 50 concurrent posts; period lock blocks posting.
- Tenancy denial tests for every new table.
- e2e: create a party, add a sale, receive part payment, see outstanding change, cancel the sale, confirm reversal.
GATE: `pnpm gate` green, then print the GATE REPORT.
```

### Lane B: Items, stock and parties (branch lane-b-stock)

```text
LANE: B, Items, Stock and Parties. Time box 4 hours. Owns: apps/app/src/modules/stock, apps/app/src/modules/parties, packages/services/src/stock, packages/services/src/parties, schema folder schema/stock.
READ (only these): v12.1 section "P11" (Stock) and the master rules in docs/ca-signoff.md (CAS-007, CAS-004); contracts StockEngine and ReportQueries.

GOAL: owners always know what stock they have, what it is worth, and who owes whom.

MUST
1. Items screen (ReUI Data Grid, tree view for item groups, saved views): create/edit item in a dialog or drawer with plain labels (Name, Unit, Selling price, Buying price, Opening stock, Low-stock alert, HSN/SAC, Tax rate chosen from the tax_rate table), item groups, units (simple and compound exactly per CAS-007), godowns, delete blocked when used (offer Make inactive).
2. Implement StockEngine behind the contract: every movement is an immutable row (in, out, transfer, adjustment) with quantity numeric(18,4), rate and value; weighted average valuation (D2) computed per item per godown; negative stock rule is a company setting (block, warn, allow) default warn; stock value must equal the inventory ledger balance (test).
3. Posting side: when Lane A calls recordMovement for a sale, also post cost of goods sold against stock (perpetual) through the kernel; for a purchase, post to stock. Provide `reconcile()` that proves stock value equals ledger.
4. Screens: Stock overview (levels, value, low-stock list), Item history (movement list with running balance), Stock adjustment ("Count stock": enter counted quantity, see difference, post adjustment), Transfer between godowns. Stock report pages are built by Lane C using ReportQueries; you expose service functions getStockLevels, getItemMovements, getLowStock.
5. Parties hub: one page per customer or supplier: balance owed with age buckets, entries, payments, contact details, GSTIN with validator (module from ca-signoff CAS-001), credit limit and credit days, notes, "Send reminder" (creates a draft message), statement view and print. Merge duplicates tool (preview then confirm).
6. Real data only; works on the demo company.

SHOULD
7. Batch and expiry (optional per item), serial numbers (optional), reorder suggestions based on last 90 days of sales, import items and parties from Excel/CSV with preview and error report.

COULD
8. Barcode generation and label print, multiple price lists.

TESTS: exact-decimal valuation golden cases (weighted average across receipts and issues), negative stock settings, transfer keeps total value, adjustment posts the right entries, stock value equals ledger, unit conversions round-trip, delete-blocked-when-used, tenancy denial for every new table, e2e: add item with opening stock, sell some (via Lane A flow or a seeded entry), see level and value change.
GATE: `pnpm gate` green, print the GATE REPORT.
```

### Lane C: Reports (branch lane-c-reports)

```text
LANE: C, Reports. Time box 4 hours. Owns: apps/app/src/modules/reports, packages/services/src/reports, any SQL views you add under schema/reports.
READ (only these): v12.1 section "P13"; ReportQueries contract.

GOAL: the reports an accountant or a Tally user expects, readable by a beginner, always tying to the books.

MUST (implement ReportQueries behind the contract, with drill-down on every number)
1. Account balances check (Trial balance), Did I make money? (Profit and loss), What you own and owe (Balance sheet), Account history (Ledger, any account or party), Everything entered today (Day book, date range), Cash book and Bank book, Customers owe you and You owe suppliers (receivables and payables with ageing buckets 0-30, 31-60, 61-90, 90+ and bill-wise detail), Sales register and Purchase register, Stock summary (via Lane B service, show a clear empty state until it lands).
2. Each report page: period selector (this month, last month, this quarter, this financial year, custom) with FY handling April to March, compare-with-previous-period toggle, filters, a PostHog-style header with title, star, "Quick start" link and "Export" menu (CSV, and PDF through print CSS with the company logo), group-by and expand/collapse on tree views (group to account to entry), totals row, drill-down from any amount to the underlying entries then to the entry page. "Accounting view" toggle for Dr/Cr columns.
3. Reports hub page: grouped list with plain-language descriptions, search, favourites, recently viewed.
4. Correctness: every report total ties to kernel balances. Add a gate-level consistency test: for the demo company and for a second randomly generated company (property-based, fixed seed): TB sums to zero; P&L profit equals the movement in capital on the balance sheet; assets equal liabilities plus capital; sum of customer outstanding equals the receivables ledger; ledger running balances equal TB.
5. Performance: report on a 100k-entry synthetic company, P95 under 500 ms for TB and Ledger; record measurements in docs/perf.md. Use SQL aggregation and indexes, never load all rows into Node.
6. Server-side pagination for long lists (cursor), virtualisation in the grid.

SHOULD
7. Saved report views per user (columns, filters, grouping) with the ReUI Filters component and URL state; scheduled-report placeholder hook for Lane F.
8. Cash flow (simple direct method: money in and out by category).

COULD
9. Ratio highlights (current ratio, margin) computed deterministically; a printable "Monthly summary" bundle (P&L, balance sheet, receivables).

TESTS: golden dataset with hand-derived figures, the consistency properties above, drill-down lands on matching entries, FY boundary cases (31 Mar to 1 Apr), tenancy, export round-trip, e2e: open each report from the hub without errors.
GATE: `pnpm gate` green, print the GATE REPORT.
```

### Integrator prompt (run after W1, and again after W2)

```text
ROLE: Integrator. Time box 30 minutes. Work in the main checkout on branch integration.
1. For each lane branch in the order given by the owner: git merge --no-ff <lane>. Resolve conflicts by keeping both sides' intent; the generated module file is regenerated with pnpm gen:modules, never hand-merged. Migrations: confirm filename order is valid and run them on a fresh database.
2. After each merge run pnpm gate. If a merge breaks the gate and the fix is not obvious within 10 minutes, abort that merge (git merge --abort), tag the lane archive/<lane>-<time>, and note it in docs/REALITY.md.
3. When all lanes are merged: pnpm seed:demo on a fresh database, open the dashboard, add a sale, confirm it appears in reports. Update REALITY.md and RESUME.md. Print the GATE REPORT.
```

---

## 7. Wave 2 (three lanes in parallel)

### Lane D: AI assistant, reports and all-companies view (branch lane-d-ai)

```text
LANE: D, AI. Time box 4 hours. Owns: apps/app/src/modules/ai, packages/ai, packages/services/src/ai, schema folder schema/ai.
READ (only these): docs/posthog-ai-ui-spec.md (Appendix A of the pack), v12.1 section "P22" for the safety rules; ReportQueries and services APIs.

GOAL: an assistant that answers business questions with exact numbers from the user's own books, runs on the user's own device, and costs us nothing per question.

ARCHITECTURE (do not change)
- The language model never does arithmetic and never reads raw tables. It only (a) picks a tool and fills its arguments as JSON, and (b) writes sentence skeletons with placeholders like {f1}. The server runs the tool inside the user's session (RLS applies) and returns typed facts. A formatter fills the placeholders. If the model output contains any digit outside placeholders, or fails the JSON schema, the answer is replaced by a deterministic template. This guarantees every figure is exact.
- Runtime ladder (client side): (1) NO-MODEL MODE, default, instant, nothing to download: rule-based intent matching (keywords, patterns, fuzzy party and item names via Postgres pg_trgm) plus the suggestion chips and a slash-command menu; (2) LOCAL MODEL, opt-in button "Get smarter answers (one-time download)": WebLLM on WebGPU (OpenAI-style API with JSON-schema constrained output and function calling), with Transformers.js or wllama on WebAssembly as the CPU fallback when WebGPU is missing (wllama needs COOP/COEP headers; configure them only for the AI route, test that they do not break the rest of the app). Candidate small models, checked against WebLLM's prebuilt list at build time: Qwen3 (0.6B or 1.7B), Llama 3.2 (1B or 3B), Phi-4-mini, Gemma 3 1B. Show size and memory before download, cache the model, and let the user remove it. (3) HOSTED FALLBACK: off by default; if enabled by env, per-company consent screen, redaction of party names, daily cap from the entitlement table.
- Honest limits to show in the UI: small models make mistakes. Always show an "I understood this as" chip row (for example: Customers owe you · All customers · Today) that the user can edit, and show the sources (report and period) under every answer.
- "Trained on your data" means retrieval and tools, not fine-tuning: tools read the books; fuzzy search resolves names; a per-company glossary table (alias of party, item, category) improves matching over time.

TOOLS (Zod input, typed output with sources, all read-only except the last): get_summary, get_receivables, get_payables, get_sales, get_expenses, get_profit_and_loss, get_balance_sheet, get_ledger, get_stock_levels, get_low_stock, find_party, find_item, list_overdue, compare_periods, portfolio_summary, draft_entry (creates a DRAFT only, never posts).

MUST
1. Chat UI replicating docs/posthog-ai-ui-spec.md: AI home (greeting, large composer, mode and context pills, chips), chat page with history list (Today, Last 30 days, Older), collapsible "Thought" and tool rows, inline insight cards (chart or table from a tool) with period footer, "Planning" checklist for multi-step requests, composer states (idle, thinking with stop button), response actions (copy, helpful, not helpful, retry), and the right-hand context panel version of the same chat reachable from every page and from every "Explain" action.
2. Persist chats: tables ai_chat, ai_message, ai_tool_call with RLS by user (and company when scoped). Tool calls are logged without raw secrets; narration and notes returned by tools are treated as untrusted text.
3. Scope selector in the chat header: "This company" or "All my companies". In the all-companies scope, tools run once per company in separate tenant transactions and are aggregated in code; never relax RLS. Overlap analysis tool: parties that appear in more than one of the user's companies (same GSTIN or PAN), and balances between the user's own companies (counterparty GSTIN equals another own company's GSTIN).
4. Dedicated All-companies page `/portfolio` (outside any single company): cards per company with key numbers, combined totals, overlaps, and alerts; company logo and role shown; entering a company switches scope.
5. Report generation: "Create report" turns a question or a template (Monthly summary, Receivables follow-up, Cash health, GST summary) into a saved Report document made of blocks (heading, text, insight block bound to a tool call with parameters, key takeaways). Takeaways are template-built from facts; the model may add one optional narrative paragraph subject to the digit rule. Reports can be exported to PDF (print CSS), refreshed (re-runs the tool calls), and shared as a read-only link.
6. Draft entries: "Draft a sale for Sharma Traders, 10 pieces of X at 450" produces a DRAFT entry the user reviews; nothing posts without the user pressing Post.
7. Guardrails: max 3 tool calls per answer; timeouts; refusal when a question needs data we do not have ("I can only answer from your books"); no raw SQL ever; prompt-injection test through an entry note containing instructions.

SHOULD
8. Proactive insights on the dashboard (the rule-based ones from W0, optionally rephrased by the local model under the digit rule), slash commands, keyboard shortcut to open the panel, conversation rename and delete.

COULD
9. Voice input via the browser speech API; suggestion chips that adapt to recent questions.

TESTS (all run in CI without a model): 40 golden questions answered exactly via no-model mode; a mocked model that returns valid JSON, invalid JSON, and text with stray digits (fallback triggers); scope isolation (single company never leaks another company's numbers; all-companies includes only the user's companies); overlap detection; injection test; draft entry never posts; e2e: ask "who owes me the most" and get the exact top customer with sources, then create a report and export it.
GATE: `pnpm gate` green, print the GATE REPORT.
```

### Lane E: GST, e-invoice and e-way bill (to the provider boundary) (branch lane-e-gst)

```text
LANE: E, GST. Time box 4 hours. Owns: packages/tax, apps/app/src/modules/gst, packages/services/src/gst, schema folder schema/gst.
READ (only these): docs/ca-signoff.md in full, v12.1 sections "P8" and "P18".

GOAL: invoices carry correct GST lines, owners see what they owe, and e-invoice and e-way bill are ready to connect to a real provider the day credentials exist.

MUST
1. TaxEngine behind the contract: CGST+SGST for same-state supply, IGST for different states (state codes from the gst_state table; seed exactly per ca-signoff CAS-002), cess, tax-inclusive and exclusive prices, line and invoice discounts, round-off, reverse charge stored as a flag, composition and unregistered party handling per CAS-006. Rates come only from the tax_rate table (D4): fields rate, cess, hsn_or_sac, effective_from, effective_to, source_url, verified. Seed dev placeholder rows flagged dev-placeholder and show "Rates not verified" until a human verifies; settings page lists rates and lets the owner mark them verified. Find the current official rate notification at cbic-gst.gov.in, record URLs in docs/ca-signoff.md as sources to verify, but do not mark anything verified. Never hard-code a rate in code.
2. Tax accounts per company (output CGST, SGST, IGST, cess; input equivalents) created at company setup and visible in the chart of accounts; correct postings through the kernel for sales, purchases and returns (tests with golden invoices).
3. GST summary screens (data from your services; Lane C's hub links to them): outward supplies by rate and HSN, inward supplies and input credit by rate, net liability by tax head, HSN summary, B2B / B2C / credit and debit note sections shaped like the return sections for review. Download as CSV and Excel.
4. GSTIN everywhere through the single validator module (ca-signoff CAS-001), with the warning-and-override flow for non-standard formats.
5. E-invoice, up to the provider boundary: `EInvoiceProvider` contract implemented by (a) MockProvider, which produces a deterministic fake IRN, acknowledgement number and date, and a QR payload, always visibly marked SANDBOX / MOCK in the UI and in the PDF; (b) NicSandboxProvider skeleton, disabled, requires env credentials. The payload builder must follow the official NIC e-invoice schema: fetch it from the official e-invoice portal, record the URL and access date, and implement field-for-field. If you cannot obtain the official schema, mark UNRESOLVED in ca-signoff.md, build the internal validation (required fields, lengths, GSTIN, HSN, state codes) and stop short of the official JSON.
6. E-invoice UI on the entry page: status chip (Not required, Ready, Generated, Cancelled, Failed), a panel with the data to be sent (editable before sending), Generate, Cancel (with reason), retry queue page for failures, bulk generate for selected sales, IRN and QR printed on the PDF once generated. Applicability is a company setting with the turnover threshold taken from the official notification (cited) or UNRESOLVED; if UNRESOLVED the owner sets it manually.
7. E-way bill, up to the provider boundary: payload builder and validator from the official API specification (cited or UNRESOLVED), form for transporter and vehicle details, status panel, mock provider. Same rules as item 5.

SHOULD
8. Place-of-supply helper with plain-language explanation ("This sale is to another state, so IGST applies"), exports and SEZ flagged with warnings pending CA review, e-invoice and e-way bill reminders on the dashboard.

COULD
9. GSTR-2B style purchase matching from an uploaded file (CSV) with a match report.

TESTS: golden invoices (intra, inter, inclusive, discounted, cess, round-off) with exact decimals; GSTIN vectors from CAS-001; posting tests; mock e-invoice flow including cancel and retry; payload validation negative cases; tenancy; e2e: sell to a customer in another state, see IGST, generate the mock e-invoice, see IRN and QR on the PDF.
GATE: `pnpm gate` green, print the GATE REPORT. State in the report which items are UNRESOLVED and why.
```

### Lane F: Automation, bank statement import and Tally verification (branch lane-f-automation)

```text
LANE: F, Automation and data-in. Time box 4 hours. Owns: apps/app/src/modules/automation, apps/app/src/modules/bank, packages/services/src/automation, schema folders schema/automation and schema/bank.
READ (only these): v12.1 sections "P20" and "P23"; the Tally importer code and docs/ca-signoff.md CAS-010.

GOAL: the software does routine work for the owner, and every way data enters the books is safe and checkable.

MUST
1. Job system: `scheduled_job` table, a runner endpoint secured by a secret, a local scheduler script for development, an adapter for QStash in production (signed requests, idempotent, dead-letter list with one-click retry). All side effects through the NotificationSink and Clock contracts so tests control time.
2. Recurring entries: schedule a sale, purchase or adjustment (daily, weekly, monthly, custom); each run creates a DRAFT or posts, per the owner's choice; run history; pause and resume.
3. Reminders: overdue invoices (rules: days after due date, per customer overrides) create draft messages; sending is by email through a Resend adapter (console transport in dev) or a WhatsApp share link; never sends without the owner's one-time approval of the template. Also: payment due soon, low stock, GST due-date notices (dates taken from a cited source or entered by the owner).
4. Notifications centre: real events table, bell with unread count, notification list page, and a real Activity page (audit log viewer with filters). Remove any remaining static notifications.
5. Bank statement import: upload CSV (and Excel), map columns with a saved mapping per bank account, preview with row-level errors, duplicate-row protection (idempotent re-import), then **Match with bank**: rule-based suggestions (exact amount and date window and reference or party name against open invoices and bills), user confirms or edits, confirmed matches create DRAFT money-in or money-out entries with allocation; unmatched rows get a category suggestion from user-taught rules ("note contains X means account Y"). Nothing posts without the user's approval. Bank reconciliation status per account.
6. Setup checklist driven by real state (company details, opening balances, first sale, bank account, GST settings), shown on the dashboard until complete.
7. Tally import verification: run the existing importer against synthetic Tally XML fixtures (create them: masters, vouchers, odd cases), fix defects, and build the tie-out page: counts per entity and control totals per ledger compared to the source file, differences listed, never hidden; re-running the same file creates zero duplicates.

SHOULD
8. Daily or weekly owner summary email (opt-in) built from the dashboard services, rule-based text; automation rules page in plain words ("When a sale is 7 days overdue, draft a reminder").

COULD
9. Auto-categorisation suggestions using the local model through Lane D's tools under the digit rule.

TESTS: job runner idempotency and dead-letter retry; recurring schedule edge cases (month end, leap day, FY boundary) with the Clock contract; reminder rules; CSV import golden files including bad rows and duplicate re-import; matching correctness cases; tie-out zero-difference on the golden fixture and non-zero on a corrupted one; tenancy for every new table; e2e: import a statement, confirm two matches, see outstanding amounts drop.
GATE: `pnpm gate` green, print the GATE REPORT.
```

---

## 8. Wave 3: independent verifier (fresh session, no prior context)

```text
ROLE: Verifier. You did not write this code. Your job is to try to break it, then fix the most important problems. Time box 90 minutes. Work on branch integration in a new worktree.

1. Run pnpm gate. Then run these 20 user stories end to end in a real browser (Playwright) on a freshly created company and on the demo company, and record pass or fail with a screenshot path for each failure:
   S1 sign up, create a company with GSTIN and logo (upload and generated), see the empty dashboard with zeros and Get started
   S2 create a second company, switch between them, confirm no data crosses
   S3 import a synthetic Tally file during onboarding, review details, finish, see the Import centre tie-out
   S4 add an item with opening stock; add a customer
   S5 add a sale with GST (same state), see tax lines and totals
   S6 add a sale to another state, see IGST
   S7 take part payment, see outstanding drop; take the rest
   S8 add a purchase and pay the supplier
   S9 post a sale return
   S10 cancel an entry, see the reversal and unchanged numbering
   S11 open every report, drill down from a total to an entry
   S12 dashboard numbers equal the Account balances check
   S13 ask the assistant who owes the most, then create a report and export it
   S14 ask a question the books cannot answer, get a refusal
   S15 switch the assistant to All my companies, see overlaps
   S16 generate a mock e-invoice and see IRN and QR on the PDF
   S17 import a bank statement, confirm matches
   S18 create a recurring sale, run the job runner, see the draft
   S19 an overdue reminder draft is created and not sent without approval
   S20 revoke a session in another browser, confirm sign-out
2. UI fidelity pass: compare home, dashboard, an entries list, a report, the AI home and the AI chat to the PostHog reference screenshots and docs/posthog-ui-spec.md and docs/posthog-ai-ui-spec.md. List deltas; fix the five biggest.
3. Hunt for: remaining mock imports, "Sample data" badges outside the demo company, native dialogs, console errors, skipped tests, floats in money code, queries outside withTenantTx, any Hindi or Hinglish text, any claim of CA approval.
4. Fix what you can within the time box, commit, and write docs/HANDOVER.md: how to run everything, what is real, what is mock, UNRESOLVED statutory items, V2 backlog mapped to v12.1 phases (P12 Make, P14 Budgets, P15 Assets, P16 Projects, P17 Quality, P19 TDS/TCS, P24 Plans, P25 hardening of migration, P26 launch, mobile app), and the exact steps for the human CA review.
5. Print the GATE REPORT and the story table.
```

---

## 9. Before you sleep: checklist

1. Put v12.1 at `docs/prompt-book/v12_1.md`, this pack at `docs/prompt-book/v13.md`, and the latest `ca-signoff.md` in `docs/`.
2. Save each prompt block into `prompts/` (master header + lane text in one file per lane) so the supervisor script can load it.
3. Run W0 alone first and read `docs/REALITY.md` when it finishes (about 90 minutes). If W0 says the codebase is not recoverable, stop and tell me; do not start lanes on a broken base.
4. Start Lanes A, B, C five minutes apart, each in its own worktree, each through `run-lane.ps1`. Three at once is the ceiling while you share one NVIDIA key.
5. After W1, run the Integrator, then W2 lanes D, E, F the same way, then the Integrator again, then the Verifier.
6. Set the deadlines to match your sleep window; a lane that stops early with a red gate is better than one that runs on with a broken tree.

## 10. Notes on UI kit use (ReUI)

ReUI is MIT-licensed and installed with the shadcn CLI. Add the registry in `components.json` (`"@reui": "https://reui.io/r/{style}/{name}.json"`), choose the **Base UI** variants (matches the coss base), and install what the lanes use: `data-grid`, `filters`, `kanban`, `tree`, `sortable`, `stepper`, `timeline`, `date-selector`, `number-field`, `file-upload`, `autocomplete`, `badge`. Notes: the Data Grid is built on TanStack Table and TanStack Virtual (row pinning, column resize and pinning, drag and drop, editing, grouping, virtualisation); Filters keeps state in the URL (nuqs) and validates with Zod; the Data Grid docs ask for a React Compiler setting, so read that page before enabling it. ReUI examples import `lucide-react`, which our rules forbid: rewrite every icon import to `packages/ui/icons`. Install once, in W0, so lanes do not collide.

---

## Appendix A: docs/posthog-ai-ui-spec.md (agent saves this file in W0)

Source: ten owner screenshots of the PostHog AI home, chat, insight cards, report and notebook screens. We reproduce **layout, spacing, states and tokens** (the existing tokens in docs/posthog-ui-spec.md: canvas, card, border, text, orange, amber button edge, blue chart, purple). We do **not** reproduce the product name, logos, mascot, illustrations or video overlays (the zoom badges, highlight marks, the "x8" speed chip, the pointer hand).

**AI home**

- Centred column on the canvas colour. Brand mark above (ours: the Indisoftpro wallet mark, never the reference logo). Large bold heading (about 40 to 44 px, Inter, weight 700): "What do you want to know today?" for ours, with greeting variants by context. Italic muted tagline below ("Ask about your money, in plain words.").
- Composer: white card, 1 px border, radius about 16 px, height about 140 px, textarea with generous padding. Focus ring: 2 px purple (the `--chart-2` purple family). Bottom-left inside the card: two small chunky pills, a mode select ("Auto" with a shuffle icon, and chevron) and "Add context" ("@" icon, chevron). Bottom-right: square chunky icon button with an arrow, amber bottom edge (the existing default button style).
- Under the card: centred muted disclaimer, one line: "Indisoft AI can make mistakes. Please double-check responses."
- Below: a small label ("Try Indisoft AI for...") then a wrapping row of chunky pill chips with an icon and label each (ours: Sales, Purchases, Cash and bank, GST, Stock, Reports, and a settings gear icon-only chip). Chips use the secondary chunky style with a grey 3 px bottom edge.
- Two layout variants appear: heading only with chips (home), and a compact variant with three category chips (Learn, Build, Signals in the reference; ours: Learn, Do, Review). Use the first on the AI home and the compact one inside the right-hand panel.

**Chat page**

- Left sidebar (same shell, canvas background): segmented control "Browse | Chat" (our nav is "Apps | Reports | Chat"; keep ours and add the history list under Chat). Under it: "Chat history" search field with a "+" button; group headings TODAY, LAST 30 DAYS, OLDER (uppercase, small, collapsible with chevron); rows show a truncated title and a right-aligned relative time (for example 12m, 1h); the active row has the soft selected fill; a running chat shows a small orange spinner dot.
- Sidebar bottom group: Notifications, Settings, Exports, Health (small red dot when issues exist), Help (with chevron).
- Main header: page title at left (for example "Viewing mcp usage trends in 2026" becomes our auto-title), buttons at right: "Copy link" (icon) and "Open in context panel" (icon).
- Message column: width about 520 px, centred. User message: small white card, right-aligned, 13 to 14 px text. Assistant: collapsible "Thought" row (small muted, info icon, chevron); a white text card for narration; tool rows such as "Read data schema" with a check, "Created an insight" with a check, muted 12 px; while working, a muted "Snagging..." style status line (ours: "Working on it...").
- Inline insight card: white card, line chart in `--chart-1` blue with value labels in solid blue pills with white text; the incomplete last period drawn dashed; x-axis markers as small numbered circles for events; card footer in uppercase muted: "TRENDS • 2026-01-01 - 2026-03-31" with a small up-down chevron, plus open-in-new and hide icons at the right. Multi-series variant with a scrollable legend of checkboxes at the right of the chart.
- "Planning (4/5)" collapsible block listing steps with checkboxes; completed steps are checked and struck through; the current step shows "(in progress)".
- Report block inside the chat: bordered card with a document icon, title, a muted "Generating..." tag, rendered heading ("Summary"), body text fading out at the bottom, and a chunky "Create notebook" button at the lower right (ours: "Save report").
- Response actions under each answer: copy, helpful, not helpful, retry, view trace (eye).
- Composer at the bottom: white card with purple focus ring; placeholder "Ask follow-up or / for commands"; mode pill ("Product analytics" in the reference; ours shows the active scope, for example "All companies" or the company name) and "Add context"; while thinking the text shows "Thinking..." and the send button becomes a filled square stop button; disclaimer line under it.
- Rich answer formatting: bold lead-ins on bullets, a bordered table with header row, highlighted key phrases are annotations from the video, not product UI.

**Report (notebook) page**

- Top bar: back arrow, "Last modified a few seconds ago by you" with avatar; right side: "Guide" (info icon), three icon buttons, and "Open in context panel".
- Document: large title input (about 32 px), H2 headings (about 24 px) with a thin divider line under the summary, body 14 px, "Period" and "Updated" lines in bold labels. Insight blocks are bordered cards with a toolbar row: drag handle, title, link icon, edit (pencil), collapse, "..." menu; resizable bottom-right corner. Key takeaways are bullet lists; sections are separated by "---" rules.

**Right-hand context panel**

- Slides in at about 35 percent of the width. Icon tab strip at the top: info, AI (sparkle, highlighted when active), discussions, lock (access), notes, report; close "X" at the far right. The AI tab shows the compact AI home: heading ("How can I help you understand your business?"), composer with the active-page context pill and an "@" context picker, chips, then "Recent chats" with a "View all" link and two or three recent titles with relative times.
- When opened from an "Explain" action, the panel starts a new chat pre-filled with the question and the page context attached, and answers using the same tools.

**Motion and states**: 120 to 160 ms ease for hover, focus and expand; the thinking indicator is a subtle pulse; no bouncing or large transitions. Respect reduced motion.
