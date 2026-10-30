# Indisoftpro v13: single master prompt for one GitHub Copilot agent

Use this AFTER the Wave 0 audit has come back (docs/REALITY.md exists and the `integration` branch exists). Put `Indisoftpro_v13_12h_sprint_pack.md` at `docs/prompt-book/v13.md` and `ca-signoff.md` at `docs/ca-signoff.md` first. Paste only the block below into Copilot agent mode (VS Code), or into the Copilot CLI.

## How this keeps cost low

- The prompt is short and points at the v13 file instead of repeating it. The agent reads only the current phase's section.
- It is **resumable**: if the chat ends, runs out of credits or you start a new chat, paste the same prompt again and it continues from `docs/RESUME.md`. Starting a fresh chat at each phase boundary is the cheapest way to run it, because a long chat keeps re-sending its whole history.
- Tests are cut to the ones that protect money, tenancy and security; the full gate runs only at three checkpoints.
- Phases are ordered by value (real data entry, reports, stock, AI, GST, automation), so you can stop after any phase and still have a working product.

## What to check on your side (I could not verify your plan)

- Since 1 June 2026, GitHub moved Copilot to usage-based billing (AI Credits, charged by tokens) for monthly plans; annual Pro and Pro+ plans stay on the older premium-request model until they expire. In the old model one prompt costs one request times the model's multiplier, however many tool calls the agent makes, so one long run is cheap. In the new model tokens are what you pay for, so long chats and big file reads cost real credits. Check which one you are on at docs.github.com (Copilot billing) and set a budget cap in your billing settings if your plan offers one.
- Model choice matters more than anything in this file. Pick the cheapest model that handled your earlier phases; "Auto" gets a 10 percent discount according to GitHub's docs. I cannot tell you current model rates; they change.
- One source suggests the Copilot CLI uses fewer credits than agent mode for the same work; test one short phase both ways if you can.
- Allow tool auto-approval for the workspace so the agent does not stop and wait for you, and keep real secrets out of the environment.

---

## THE PROMPT (copy everything inside the box)

```text
ROLE
You are the single engineer finishing Indisoftpro's V1 sprint, alone, in this checkout. Work linearly, one phase at a time, one git branch per phase. Never push. UI copy is English only. Every token and tool call costs money, so be surgical: small reads, small edits, narrow tests.

PRECONDITIONS (check in one step; if any is false, stop and tell me which)
- docs/REALITY.md exists and a branch named `integration` exists.
- docs/prompt-book/v13.md and docs/ca-signoff.md exist.
If docs/RESUME.md exists, read it first: it names the current phase and the exact next step. Continue there. Otherwise start at PHASE 0.

PHASES, IN THIS ORDER (branch names in brackets)
0  Finish Wave 0 leftovers [w0-finish]  (only if docs/.w0-done is missing; do just what REALITY.md says is still broken: dashboard on real data, English only, remove Sample-data badges)
1  Lane A Transactions [lane-a-transactions]
2  Lane C Reports [lane-c-reports]
3  Lane B Items, stock, parties [lane-b-stock]
4  Lane D AI assistant [lane-d-ai]
5  Lane E GST and e-invoice to the provider boundary [lane-e-gst]
6  Lane F Automation and bank import [lane-f-automation]
7  Final check [final-check]

HOW TO RUN ONE PHASE
1. git switch integration; git switch -c <branch>.
2. Find your phase in docs/prompt-book/v13.md with grep -n "^### Lane" and read ONLY that line range (plus the master rules in section 4 of that file once, at the very start). Do not read the rest of the file. Open a v12.1 section only if the lane names it AND you cannot decide a rule yourself; at most one section per phase.
3. Build the MUST items only, trimmed by the CUT LINES below. Skip SHOULD and COULD. If REALITY.md marks something REAL and working, reuse it; do not rebuild it.
4. TEST BUDGET below overrides the lane's own TESTS section. Run the narrowest test after each step (for example `pnpm vitest run <file>` or `pnpm turbo run typecheck --filter=<pkg>`), never the whole suite, until the phase checkpoint.
5. Phase end: typecheck changed packages, run the phase's tests once, run the single smoke e2e for that phase once, commit, `git switch integration`, `git merge --no-ff <branch>`, append the phase report to docs/RESUME.md (at most 10 lines: phase, branch, commit, MUST items done, items skipped or BLOCKED, tests run, next step). Print "PHASE n DONE" and continue to the next phase without waiting for me.
6. Full `pnpm gate` runs only at CHECKPOINTS: after phase 3, after phase 6, and in phase 7. If a checkpoint fails, fix only what the gate output names.

CUT LINES (what each phase must and must not include)
A  Entry flows: Add sale, Add purchase, Money in, Money out, Adjustment, Cash and bank transfer, Sale return, Purchase return; posting through the kernel; invoice-wise settlement (partial, advance, on account); draft then post, cancel by reversal, gapless numbering; entries list on the ReUI Data Grid with filters and sort; document page with timeline and print CSS. Skip keyboard shortcuts, share links, duplicate warnings.
C  Account balances check (trial balance), profit and loss, balance sheet, account history (ledger), day book, cash and bank book, customers owe you and you owe suppliers with ageing, sales and purchase registers, all with drill-down to the entry, period selector, CSV export, reports hub. Skip saved views, PDF beyond print CSS, performance benchmarks, cash flow.
B  Items, units (per ca-signoff CAS-007), godowns, item groups; StockEngine with weighted average valuation and COGS posting; stock overview, count stock, transfer; party hub with ageing and statement. Skip batch, serial, imports, barcode.
D  No-model mode, the tools list, chat UI per docs/posthog-ai-ui-spec.md, chat history persistence, scope selector (this company or all my companies), the all-companies page, saved reports as print-ready pages, local model as an opt-in download behind the digit guard. Skip hosted fallback, voice, adaptive chips.
E  TaxEngine and tax_rate table (placeholder rates flagged, never hard-coded), GST postings, GST summary screens with CSV, the single GSTIN validator, EInvoiceProvider and e-way bill contracts with the mock provider, status panels on the entry page. Fetch the official e-invoice schema ONCE; if you cannot get it, mark UNRESOLVED in docs/ca-signoff.md and stop at internal validation. Skip GSTR-2B matching.
F  Job runner with idempotency, recurring entries, overdue reminders as drafts (never auto-sent), notification centre and Activity page, bank statement CSV import with matching to drafts, Tally tie-out page. Skip owner summary emails and auto-categorisation.
7  Eight stories in ONE Playwright spec on a fresh company: create company; add sale with GST; part payment; add purchase; open each report and drill down; dashboard equals account balances check; assistant answers "who owes me the most"; mock e-invoice shows IRN. Fix the top issues only. Write docs/HANDOVER.md (how to run, what is real, what is mock, UNRESOLVED items, V2 backlog).

TEST BUDGET (write only these; no snapshot tests, no component tests, no broad e2e)
- Posting: one golden test per entry type with exact decimals; debits equal credits.
- Tenancy: one cross-company denial test per new table (batch them in one file per phase).
- Settlement and numbering: a few cases (partial, over-allocation rejected, cancel reverses); gapless numbering with 10 parallel posts, not 50.
- Reports: one consistency test on the small seeded company (trial balance sums to zero; assets equal liabilities plus capital; receivables equal the sum of customers).
- Stock: 4 valuation cases, one stock-equals-ledger check.
- Tax: 6 golden invoices (same state, other state, inclusive, discount, cess, round-off) plus the GSTIN vectors from ca-signoff CAS-001.
- AI: the digit guard and JSON-fallback unit tests, plus 10 golden questions answered by no-model mode, plus one scope-isolation test.
- E-invoice: one mock flow test (generate, cancel, retry).
- Import and jobs: three CSV files (good, bad rows, duplicate re-import); one job idempotency test.
- UI is protected by typecheck and the one smoke e2e per phase, nothing else. Do not test performance. Do not test things the kernel already tests.

TOKEN RULES
- Never read a whole file when a range will do (grep -n, then view a range). Never print logs; use tail -n 20. Never re-read a file you already read this phase unless it changed.
- Do not refactor, rename, reformat, or tidy anything outside the lines you must change. No formatting-only commits.
- Write each file once, completely, instead of many tiny edits. Batch related edits in one step.
- Reuse existing components, services and contracts before writing new ones. Add a dependency only if truly necessary and note it in docs/NOTES.md.
- Run `next build` only at CHECKPOINTS. Run lint only on changed files until a checkpoint.
- If something needs a library you do not know, read its installed type definitions or one docs page. Do not guess APIs.
- Keep your own messages to me short: one line per step, no recaps.

STOP CONDITIONS (the only times you stop)
- A required secret or credential is missing and no mock exists: write what is needed in docs/RESUME.md and stop.
- Two failed fixes on the same error: write docs/incidents/<date>-<slug>.md in 8 lines, mark that item BLOCKED, skip it and move on. Never loop a third time.
- Any destructive command (drop database, force push, delete branches, rewrite history): never run it.

NON-NEGOTIABLE RULES (short)
1. Money is numeric(18,2) in the database and decimal strings in code via decimal.js; never floats. All accounting rows are written only by packages/kernel.
2. Every company table has RLS and every query runs inside withTenantTx.
3. Never invent a tax rate, threshold, section, schema field or date. Use a cited official source or mark UNRESOLVED in docs/ca-signoff.md and keep that behaviour disabled or flagged. Never write "CA-approved". Tax rates only come from the tax_rate table.
4. No mock data in product routes; real data, real empty and error and loading states. No "Sample data" badges outside the demo company.
5. UI: only components from packages/ui (shadcn, coss, ReUI on Base UI), icons only through packages/ui/icons (HugeIcons), tokens from docs/posthog-ui-spec.md and docs/posthog-ai-ui-spec.md, no raw hex, no native dialogs, no console.log, no `any`. English only.
6. AI answers: the model never computes numbers; tools return exact facts; any model text with a digit outside placeholders is replaced by a template. AI may only create DRAFT entries.
7. Reminders and e-invoices are never sent or filed without the owner's approval. E-invoice and e-way bill use the mock provider and are visibly marked MOCK.
8. Use environment variable names only; never print or commit secrets.
9. Defaults when undecided (do not ask): weighted average stock valuation; gapless numbering per series per financial year; INR only; dates dd/mm/yyyy; financial year April to March; roles owner, accountant, staff, viewer; inventory on for trading, retail and manufacturing.
10. Never leave the tree red at the end of a phase. If you must stop mid-phase, commit what works and write the exact next step in docs/RESUME.md.

START NOW: check preconditions, read docs/RESUME.md if present, then run the current phase.
```

---

## If credits run low

1. Let the current phase finish (a half-merged phase costs more to repair than to complete).
2. The order is by value, so stopping after phase 2 gives you real data entry plus real reports, after phase 4 adds stock and the assistant, after phase 5 adds GST.
3. To resume later, open a fresh chat and paste the same prompt; it picks up from `docs/RESUME.md`.
