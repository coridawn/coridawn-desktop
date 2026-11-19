# INDISOFTPRO — v7 LAUNCH-READINESS · OVERNIGHT AUTONOMOUS BUILD

You are the sole engineer on **IndiSoftPro**, a GST-compliant cloud accounting platform for Indian businesses (a Tally Prime / Busy replacement). The human owner is asleep. You will work unsupervised for many hours. **Do not ask questions. Do not wait for input.** When something is ambiguous, pick the safest, least-destructive option, record it in `docs/v7/DECISIONS.md`, and keep going. When something is blocked (missing credential, Tally unresponsive, etc.), record it in `docs/v7/BLOCKED.md`, skip it, and move on.

Stack facts (from `apps/app/package.json`): Next 16 · React 19 · `@shopify/polaris` 13 + `@shopify/polaris-icons` · Tailwind 4 · `@tanstack/react-table` · `decimal.js` · `drizzle-orm` · `zod` · Playwright · recharts · pnpm monorepo (`packages/*`: ai, auth, config, contracts, db, i18n, kernel, services, tax, ui…). Windows host, PowerShell. For anything non-trivial, write a small Node script instead of fighting PowerShell quoting.

---

## 0. FIRST ACTIONS — GIT SAFETY (do exactly this, in order)

1. In `D:\wt-ui` (branch `final-overhaul`): `git status`. Inspect for junk or secrets (`.env*`, `*.log`, `test-results/`, `playwright-report/`, temp scripts like `inspect_*.js`, `extract*.js`, `run_migration.js`, `test_*.js`, screenshots). Add junk to `.gitignore` or delete it. **Never commit secrets.**
2. Commit everything real that is pending: `git add -A && git commit -m "chore: checkpoint all work before v7 launch-readiness"`; then `git tag pre-v7-checkpoint`.
3. Create and switch to a new branch: `git switch -c feat/v7-launch-readiness`. **All work happens here.**
4. **Never** push. **Never** merge. **Never** touch `main`. **Never** force-push or rewrite history. The human will review and merge in the morning.
5. Commit at least every 30–45 minutes of work and at the end of every workstream (`feat(wsN): …`). If you lose context, `git log` + `docs/v7/PROGRESS.md` are your memory.
6. **Database safety:** only the dev and QA databases (use the existing `qa-target.mjs` pattern). Before any migration, take a `pg_dump` into `.backups/` (gitignored). Migrations must be additive and re-runnable; no `DROP`/`TRUNCATE` of existing business data. Never use production credentials.

## 0.1 Autonomy protocol

- Keep `docs/v7/PROGRESS.md` (append-only log with timestamps), `docs/v7/STATE.json` (workstream → status → last commit), `DECISIONS.md`, `BLOCKED.md`.
- Hung command >10 minutes → kill it, log it, change approach. Don't poll a task in a loop: run `typecheck`/`lint`/tests once per workstream (plus once after big refactors), and use filtered runs (`--filter`) while iterating.
- A workstream that is blocked >60 minutes: log it, move on, return later if time remains.
- Work in the priority order of §3. Tier 1 must be finished and green before Tier 2 starts.

## 0.2 Truth rules (the last two rounds failed these)

Earlier reports claimed "production ready" while screenshots showed ₹0.00 totals, duplicate invoice numbers, sales posted to "Discount Received", and a Tally crash. Therefore:

1. **No self-grading, no scorecards, no "production ready".** Report facts only.
2. A requirement is DONE only with (a) an automated test that asserts **numbers/text/DOM**, not just "flow completed", and (b) a screenshot taken from a **fresh seeded company on a production build** (`next build && next start`, never dev mode), named `<id>-<viewport>-<shortsha>.png` in `docs/v7/evidence/`.
3. Status vocabulary only: `VERIFIED-E2E`, `VERIFIED-SANDBOX` (real HTTP call to the provider sandbox, redacted log saved), `IMPLEMENTED-UNVERIFIED`, `GATED` (needs owner credential), `NEEDS-HUMAN-VERIFY` (e.g. real Tally), `NOT DONE`. Mock/unit tests are never `VERIFIED-SANDBOX`.
4. Anything unverified must be visibly labelled in the UI ("Not connected", "Beta") or feature-flagged off. **Never show "Active/Live/Connected/Included/Automated" unless a real check proved it.**
5. Zero console errors, zero Next dev-overlay issues, zero raw technical text (Zod JSON, UUIDs, stack traces, snake_case enums) on any screen you touch.
6. Do not weaken existing security work, audit chain, or tests. Do not delete tests to make gates pass.

---

## 1. GROUND TRUTH — defects observed in the running app (reproduce each first with a failing Playwright test, then fix)

### P0 · Accounting & data integrity (fix before anything else)

- **S-01 Duplicate invoice numbers.** Four posted sales all carry `INV/26-27/0001`; a brand-new draft also shows `INV/26-27/0001`. Numbering must be gapless and unique per (company, series, financial year), allocated **at post time** inside the posting transaction with a row lock / unique index; drafts display "Draft" (or a clearly-labelled preview number that is never reused). Max 16 chars, only `A–Z 0–9 / -` (GST rule). Test: 20 parallel posts → 20 unique, consecutive numbers; unique index rejects a duplicate.
- **S-02 Sales posted to the wrong ledger.** Entry details show `Cr Discount Received ₹49.00` and the P&L shows _Income: Discount Received 637.00_ with **no Sales income**. Sales vouchers must credit the item's sales ledger (default "Sales Accounts → Sales"); purchases debit Purchases; discounts go to _Discount Allowed_ (sales) / _Discount Received_ (purchases) only when a discount exists. Add a posting-map table per voucher type and a test asserting the exact ledgers for every voucher type. Backfill/repair script for bad rows in dev/QA (additive, logged).
- **S-03 Two different tax calculations for the same voucher.** Entry detail: taxable 49.00, CGST 4.41 + SGST 4.41 (but "GST & Taxes ₹9.00" displayed). Print page: taxable ₹47.56, CGST/SGST **₹5.22 each (= 9% of the grand total 58)** → tax is being computed on the gross. There must be **one** tax engine (`packages/tax`, `decimal.js`) used by the Studio, server preview, posting, entry detail, print, PDF, pay page, reports. Golden tests (assert exact values):
  - 10 × ₹4,500 @18% intra-state → taxable 45,000.00; CGST 4,050.00; SGST 4,050.00; total 53,100.00.
  - Same inter-state → IGST 8,100.00; total 53,100.00.
  - ₹49 × 1 @18% intra → CGST 4.41, SGST 4.41, total 57.82 → round-off +0.18 → ₹58.00 (and every screen shows exactly these).
  - Tax-inclusive ₹53,100 @18% → taxable 45,000.00. Mixed 5/12/18% lines (3×1,000@5%, 2×2,500@12%, 1×10,000@18% → taxable 18,000; tax 2,550; total 20,550). Document discount allocated proportionally. Nil-rated/exempt/RCM/zero-rated.
  - Property-based test (fast-check): for random lines, sum of parts == displayed total; debits == credits.
- **S-04 Print shows the wrong party.** Printed invoice says _Billed To / Shipped To: "Discount Received"_ instead of the customer. Print/PDF currently use a **different renderer** than the Studio paper. Build **one** document renderer (used by Studio paper, print route, PDF, email attachment, public share link). Print route tabs (A4 / Thermal 80mm / Delivery Challan) must render from the same data and the same template system.
- **S-05 Fake QR & blank signature on print.** A generic "scan" icon is printed where a QR belongs, and "Scan to pay via UPI" appears even though no UPI ID is set; the signature area is blank but shows a name. Rules: print a QR **only** if a valid UPI VPA exists (real `upi://pay?pa=…&pn=…&am=<outstanding>&cu=INR&tn=<invoice no>` QR, decodable in tests with `jsqr`); print signature only if an image exists, otherwise just the line + "Authorised Signatory". Printing a "computer generated invoice… does not require signature" sentence is only allowed for e-invoiced documents (IRN+QR) or if the owner explicitly enables it.
- **S-06 Stock, godown & valuation are corrupt.** Item page: godown _Primary_ shows qty **13** with avg rate ₹0.00 and value **−₹130.00**; _Main Location_ has 100 @ ₹100 = ₹10,000; weighted average shows ₹113.45 (should be ₹100.00); sales were issued from _Primary_ (zero stock) while the line says "Main location"; out-movements are valued at ₹10 (COGS ₹130) instead of weighted-average cost; Items list shows stock value **₹870** while the item page and Stock summary show **₹9,870**; the Movement-history "Value" column is clipped.
  Fix: signed quantities (out = negative) everywhere; default godown = the godown that actually has stock (and remembers last used); **block or clearly warn** on negative stock per company setting (default: warn + require confirmation); out-movements valued at moving weighted-average cost per godown/company (document the method); single `stockValuation()` service used by Items list, Item page, Stock summary and the COGS posting. Test: opening 100 @ ₹100, sell 13 → qty 87, value 8,700.00, COGS 1,300.00, identical on every screen; stock ledger ties to the books (Closing Stock/COGS).
- **S-07 Cash-sale semantics & party balances.** "Walk-in / Cash Customer" carries a ₹752.00 _receivable_ ("owes you") — a walk-in cash sale should settle immediately. Add a **"Payment received now"** control at post (Paid in full ▸ Cash / UPI / Bank · Partly paid · On credit). Walk-in defaults to Paid in full and auto-creates the receipt entry. Party balance (₹752.00) also disagrees with the entries total (₹752.20) because of round-off: round-off must post to its own ledger and party balance = invoice grand total.
- **S-08 Reports are wrong/raw.** P&L ("Did I make money?") shows no Sales income, Round-off −0.34 as an expense, filter dropdown pre-set to a ledger called "Bank Charges" on both _Stock summary_ and _P&L_ (meaningless), preset shown as raw `this_month`. Rebuild report filters to be report-specific (period presets with human labels + visible resolved date range, compare-to-previous, godown/item group for stock; branch/cost-centre only if they exist). Accounting-identity tests: Trial Balance Dr = Cr; Assets = Liabilities + Equity (+ current-year profit); P&L net = ΣIncome − ΣExpense; sub-ledger totals = control accounts; GSTR-1/3B summaries reconcile to the tax ledgers.
- **S-09 False assurance.** Entry details say _"Audit risk: Low — Safe to include in GSTR-1/GSTR-3B."_ while the data is wrong. Remove, or compute it from real rule checks (GSTIN present/valid for B2B, HSN present, place of supply, tax ledgers balanced, e-invoice status) and list each check.
- **S-10 Voucher-type bugs in the Studio.** A _Money out_ (payment) voucher opens under breadcrumb "Sales / Add sale", its Books tab shows _Customer/Sales Revenue_ effects, the header prints "Karnataka, Karnataka", the pre-post checklist says "Missing line items" (not applicable) and an unexplained "Anomaly warning". Impact panel on an empty voucher shows a red **"Unbalanced (Diff ₹0.00)"** badge. Fix: breadcrumb/title/labels/books-effect/checklist are driven by voucher type; empty state is neutral; every checklist item has a plain-English message and a Fix action; "Review" badge counts match the list.
- **S-11 Amend uses the legacy journal grid.** "Amend" on a posted sale opens the expert double-entry screen (label "Ref / Supplier Invoice No." on a sale). Policy: posted GST documents are immutable; **Amend** = open the Studio pre-filled, post a reversal + new voucher atomically **only if the period is not GST-locked**, otherwise force **Credit/Debit Note**. The expert grid remains available under "Accounting view" for Journal/Contra only.
- **S-12 Layout defects.** (a) _TAX DOCUMENTS · Not required_ card renders twice, the second full-width outside the grid. (b) The "Work with Assistant" bar overlays the totals (hides the Round-off row). (c) Item "Movement history" table clips its last column. (d) Sidebar trial text ("14-day free trial") is nearly invisible on the green gradient (contrast < 4.5:1). (e) Settings → Messaging shows developer copy to users ("derived honestly from server configuration", "Zero DLT Barrier") and unverified claims ("Cashfree delivers SMS using their DLT header at no merchant fee — Automated"); rewrite as short user-facing copy and show only what is verified.
- **S-13 Test identifiers look real.** `29AAACH7409R1ZX` (seed GSTIN), `27AABCU9603R1ZM` (placeholders in onboarding) appear to be real third-party identifiers. Use obviously fake, checksum-valid values (e.g. `22AAAAA0000A1Z5`) for seeds/placeholders and extend the `no-fake-data` gate to scan placeholders too.

### Also re-verify (regressions from earlier rounds; keep tests for each)

AI parser: "Sold 10 industrial pumps @ 4500 with 18% GST to Apex Logistics" → qty 10, rate **4500.00** (not 4), 18%, customer match/create chip, total ₹53,100.00; tax-slab selects must show "18% GST" (never a UUID); quantity field never blank; totals never stale after AI apply; goods default HSN is never a services SAC (e.g. 9983 on a pump); date inputs everywhere are **dd/MM/yyyy** (Tally sync dates currently show mm/dd/yyyy); 1366×768, 1024, 768, 390 layouts have no clipped/overflowing cards (assert `scrollWidth <= clientWidth` per card); invoice paper prints _TAX INVOICE_, copy label, supplier address+GSTIN, recipient name/GSTIN/address, PoS as "Karnataka (29)".

---

## 2. DESIGN & PRODUCT PRINCIPLES (apply to every workstream)

- **Gold standard to replicate:** the Sales/Purchase voucher Studio and the Items page + its DataTable (Polaris components + our FreshBooks-style polish). Do not regress them; _extract_ shared pieces rather than re-implement.
- **Beginner first.** Plain English, one primary action per screen, no accounting jargon in Simple mode (Dr/Cr, ledger, debtor appear only under "Accounting view"). Smart defaults, inline hints, friendly empty states, undo instead of confirm dialogs where safe.
- **Never show a raw value.** Every select/combobox/chip/badge renders a human label.
- **Consistency over novelty.** One DataTable, one DateField, one MoneyField, one PartyPicker, one ItemPicker, one Dialog padding system, one empty-state pattern, one error pattern.
- **Money formatting:** `en-IN` grouping (₹1,25,000.00), symbol attached, tabular numerals in a normal UI font (no monospace), negative numbers with minus sign (not colour alone), amount in words using Lakh/Crore.
- **Dates:** display `dd/MM/yyyy` (or "15 Nov 2026"), store ISO date in IST, never rely on browser locale; one controlled `DateField` (no native `<input type=date>`).

---

## 3. WORKSTREAMS (in this order)

### Tier 1

**WS1 — Integrity first (S-01 … S-13).** Fix in the order listed; each gets failing test → fix → test + screenshot. Extend `golden-tax`, add `posting-map`, `numbering-concurrency`, `stock-valuation`, `report-identities`, `no-raw-ui` tests. Provide a one-off repair script (dev/QA only, additive) that re-numbers nothing silently but reports conflicts to `docs/v7/DATA-REPAIR.md`.

**WS2 — Design-system consistency.**

1. Locate the Items-page DataTable. Extract it to a shared `DataTable` (+ `ReportTable` variant for hierarchical/total rows) in `packages/ui`: server-side sort/filter/pagination via URL params, saved views, density (Comfortable/Compact), column show/hide/reorder (persisted per user), sticky header, totals row, row actions, bulk actions, keyboard navigation, loading skeleton, empty/error states, CSV export that exports the **filtered** rows, mobile card fallback. Filters/sort/search must really query the database — test each on Entries, Parties, Items, Ledgers, Groups, Stock, every report.
2. Migrate **every** table (Entries, Parties, Ledgers, Groups, all reports incl. Stock summary and P&L/Balance Sheet/Trial Balance, settings lists, import previews, billing invoices) to it. Add a Playwright crawl + lint rule: any bare `<table>` or grey legacy table outside `DataTable/ReportTable` fails the build.
3. **Option labels:** create `OptionSelect`/`OptionCombobox` that only accept `{value,label,description?}`; central label registries for every enum (period presets `this_month → "This month"`, business constitution, GST registration status, supply category, ERP engine `tally → "Tally Prime"`, voucher types, units, etc.). Playwright crawl asserts no visible select/combobox/chip text matches `/^[a-z0-9]+(_[a-z0-9]+)+$/` or equals a lowercase enum.
4. Shared `DateField`, `MoneyField`, dialog padding (Business Profile and Cashfree dialogs previously rendered flush to the edge), `EmptyState`, `InlineError`, copy-lint (no "honestly", "zero DLT barrier", dev jargon).
5. Fix sidebar contrast; fix duplicated cards; fix clipped columns; keep the Items page pixel-identical.

**WS9 — Voucher Studio finishing** (Sales, Purchase, Money in, Money out, Contra, Journal, Sale return = Credit note, Purchase return = Debit note).

- Item picker over inventory/services only (no free text); quick-add item dialog (type, unit, price, GST %, HSN/SAC with AI suggestion + "verify" tag, opening stock); duplicate-name guard; HSN required per turnover setting (4/6 digit configurable); goods never default to service SAC.
- Party picker: search/create inline; GSTIN checksum validation + state/PAN auto-fill; B2B requires recipient GSTIN or explicit "unregistered" choice.
- Pre-post compliance checklist (CGST Rule 46 elements: supplier name/address/GSTIN, unique serial no., date, recipient details, HSN, description, qty, taxable value, tax rate+amount, place of supply, RCM flag, signature) — block posting when mandatory items are missing; "Bill of Supply" when supplier is unregistered/composition. **Add `docs/v7/CA-REVIEW.md` listing these rules for the owner's CA to confirm; do not claim legal sign-off.**
- Business Profile real persistence (logo, address, GSTIN, PAN, bank, UPI VPA, signatory name/designation, **signature image (upload / draw / type)**, stamp, terms, footer). Signature: transparent PNG/SVG, magic-byte validation, private storage, per-document toggle. **Do not claim DSC/PKI signing anywhere.**
- Posted state: read-only, status chip, actions (Send, Download PDF, Print, Record payment, Create credit note, Duplicate, Cancel with reason). Post is idempotent (double-click/retry safe), optimistic-locked, `beforeunload` protection, accurate autosave status.
- Post-success dialog with WhatsApp (click-to-send), Email, Copy link, Share, PDF, Record payment, View ledger — consistent invoice number, no overlapping layout.
- Assistant: apply must fully populate customer/items/taxes/due date and recompute; per-field confidence; create-missing-master flow in one step; never posts/sends without an explicit click; redact PII before calling external LLMs; graceful fallback to the deterministic parser.
- Responsive: 1920/1536/1440/1366/1280/1024/768/390/360 — define breakpoints (≥1600 three-pane; 1280–1599 inspector collapses to a rail/drawer; <1280 preview becomes a tab); full invoice creation must be possible on a 390px phone.

**WS4 — Chart of Accounts & masters (full Indian hierarchy).**

- Pre-seed (idempotent, per company, and backfilled): Primary groups — Capital Account (Reserves & Surplus), Loans (Liability) (Bank OD, Secured, Unsecured), Current Liabilities (Duties & Taxes [Output CGST/SGST/IGST/Cess, TDS Payable, TCS Payable], Provisions, Sundry Creditors), Fixed Assets, Investments, Current Assets (Stock-in-hand, Deposits, Loans & Advances, Sundry Debtors, Cash-in-hand, Bank Accounts [Input CGST/SGST/IGST/ITC under Duties & Taxes]), Branch/Divisions, Suspense A/c, Misc Expenses (ASSET), Sales Accounts, Purchase Accounts, Direct Incomes, Direct Expenses, Indirect Incomes, Indirect Expenses, plus default ledgers (Sales, Purchases, Sales/Purchase Return, Round Off, Discount Allowed/Received, Freight, Cash, TDS/TCS ledgers, Opening Balance Equity/Suspense).
- Pages (Polaris + shared DataTable): **Chart of Accounts** (tree + table toggle, expand/collapse, search), **Groups** (create/edit/move; system groups locked), **Ledgers** (create/edit with group, opening balance Dr/Cr, GSTIN/state for parties, bank details, credit days/limit, TDS applicability; inactive instead of delete when used), **Ledger statement** (period, running balance, drill-down to voucher, export), **Day Book**, **Trial Balance**, **P&L**, **Balance Sheet**, **GST summary (GSTR-1 style B2B/B2C/HSN, GSTR-3B style)**, **Outstanding/Aging**, **Stock summary**, **Cash/Bank book**. Every report: period presets with real labels, compare-to-previous, drill-down, export, print.
- Rules: system ledgers/groups protected; no deletion when postings exist; renaming doesn't break reserved keys; opening balances must sum to zero via the equity/suspense mechanism; period lock; backdating control; audit log on every master change.
- All voucher types post **atomically** with balanced entries and update balances/reports in the same transaction; write an invariant test per voucher type.

**WS5 — Onboarding (Typeform-style) — Path A "Start fresh" and Path B "Bring my data".**
Replace the current wall of fields (4-step form: Identity & GST → FY & Books → Banking & UPI → Launch, with raw values `proprietorship`/`regular`) with a **one-question-per-screen** flow:

- Full-screen focus layout, big question, one input, smooth slide/fade transition between questions, progress bar, `Enter` = continue, `Esc`/Back = previous, autosave every answer (resume where you left off), mobile-first, skippable optional questions with a clear "Skip for now".
- Question order: _What's your business called?_ → _What kind of business?_ (cards: Shop/Trader, Manufacturer, Services/Freelancer, Other) → _Are you registered for GST?_ (Yes / No / Not sure → short helper) → _GSTIN_ (validate checksum; auto-fill legal name hint, state, PAN; show friendly error) → _State_ (only if no GSTIN) → _Address & PIN_ → _Phone & email_ → _Financial year_ (default 1 Apr–31 Mar, one-tap confirm) → _Do you already have opening balances?_ (later) → _Bank/UPI (optional, "Add later")_ → _Logo & signature (optional)_ → Launch screen ("Creating your books…" with real progress: seed CoA, units, tax slabs, numbering).
- Smart Indian defaults; seed the full CoA (WS4) and one demo-free clean workspace; never ask accounting jargon. First-run checklist on Home ("Add your first customer → item → invoice").
- Path chooser first screen: two big cards — **"Start fresh"** and **"I use Tally or Busy"** — each with a one-line plain description.

**WS6 — Tally/Busy import: crash-proof architecture + 5-year-old UX.** (Detailed spec in §4.)

**WS7 — Subscriptions & our own Cashfree billing.** (Detailed spec in §5.)

**WS8 — Security & production hardening.** (Spec in §6.)

### Tier 2 (only after Tier 1 is green)

**WS3 — Motion & purposeful workspace customisation.**

- **Route transitions** à la Shopify Admin: outgoing page fades out (~120 ms) and incoming fades in (~160 ms), no layout shift, header/sidebar persist. Use the platform View Transitions API / React `<ViewTransition>` if supported by the installed Next/React; otherwise a CSS opacity transition in a root `template`. Add `loading.tsx` skeletons that match the final layout, prefetch links, `useTransition`/optimistic UI for mutations. Honour `prefers-reduced-motion` (no animation). No full-page spinners.
- **Customisation — restrained:** drag-reorder/dock/pin **only** (a) Home dashboard KPI cards & quick actions (resize optional), (b) pinned sidebar shortcuts/favourites (the ♡ already on pages), (c) column order/visibility in tables, (d) Studio inspector tab order. Use `@dnd-kit` with keyboard + screen-reader support. Persist per user (and per company) in the DB with "Reset to default". **Do not** add drag-and-drop to forms or accounting tables.
- Micro-interactions: skeletons, optimistic row updates, toast with Undo, command palette (Ctrl K) that really searches parties/items/vouchers/reports/actions, keyboard shortcuts cheat-sheet.

**WS10 — QA & evidence** runs continuously (see §7).

---

## 4. TALLY / BUSY IMPORT — SPEC (the TDL crash)

### 4.1 Root cause (from the screenshot)

Tally Prime showed a modal **"Error in TDL. 'Collection:List of Units' Could not find description!"** Our request referenced an ID (`List of Units`) that is not a defined collection/report, so Tally popped a blocking dialog and stopped answering. Also: the UI reported "Connected · Tally.ERP 9" while TallyPrime was running (version detection is wrong), and the UI exposes **Loopback Host / Port** fields — a cloud server connecting to a user-supplied host/port is an **SSRF hole** and cannot reach a customer's PC anyway.

### 4.2 Architecture decisions

1. **Primary path = file import ("Zero-install")**: user exports from Tally/Busy with Tally's own export and uploads the file(s). This can never crash Tally.
2. **Secondary path = "Connect automatically" via a small local helper** (`packages/tally-bridge`, cross-platform Node CLI/single-file) that runs on the user's PC, pairs with a 6-digit code, talks to Tally on `127.0.0.1:9000`, and uploads chunks over HTTPS to our import API (resumable, authenticated, rate-limited). **The cloud never opens connections to user-supplied hosts.** Remove Loopback Host/Port from production UI (dev-only flag). Build the helper only after the file path is complete.
3. Never rely on Tally built-in report/collection **names**. Always define our own collection with a unique `ISP_` prefix in inline TDL and request that ID.

### 4.3 Request pattern (verify every object/method name against Tally's TDL reference; write a static whitelist and fail the build if a request uses a non-whitelisted name)

```xml
<ENVELOPE>
  <HEADER><VERSION>1</VERSION><TALLYREQUEST>Export</TALLYREQUEST><TYPE>Collection</TYPE><ID>ISP_Units</ID></HEADER>
  <BODY><DESC>
    <STATICVARIABLES>
      <SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>
      <SVCURRENTCOMPANY>{{company}}</SVCURRENTCOMPANY>
    </STATICVARIABLES>
    <TDL><TDLMESSAGE>
      <COLLECTION NAME="ISP_Units" ISMODIFY="No" ISINITIALIZE="No">
        <TYPE>Unit</TYPE>
        <FETCH>Name, ReservedName, OriginalSymbol, IsSimpleUnit, BaseUnits, AdditionalUnits, Conversion</FETCH>
      </COLLECTION>
    </TDLMESSAGE></TDL>
  </DESC></BODY>
</ENVELOPE>
```

Rules:

- **Explicit `FETCH` lists only** (no wildcards, no whole-object serialisation). One collection per stage; vouchers fetch only the needed dotted paths (date, voucher type, number, narration, party, GUID, MasterID, AlterID, ledger entries: name/amount/is-deemed-positive/bill allocations; inventory entries: item/qty/rate/amount/godown/batch).
- **Stages (sequential, one in-flight request, 250 ms gap, 60 s timeout, backoff):** 0 probe (company list + version; tiny) → 1 groups & ledgers (incl. opening/closing balance, GSTIN, state, parent) → 2 stock: units, stock groups/categories, godowns, stock items (opening qty/rate/value, HSN, GST rate) → 3 opening balances/control totals → 4 vouchers in **date-bounded chunks** (`SVFROMDATE`/`SVTODATE` as `YYYYMMDD`; default monthly; adaptively halve the range if a response exceeds ~5 MB or ~30 s) → 5 reconcile.
- **Circuit breaker:** on the first `LINEERROR`, "Could not find", empty-with-error, timeout, or non-XML reply → **stop all requests immediately** and show: "Tally showed a message. Press Enter in Tally, then click Try again." Never retry in a loop; never fire a second request while one is pending.
- **Version detection:** parse the real server banner/response (TallyPrime vs ERP 9) — never hard-code.
- **Encoding & sanitising:** decode per BOM (Tally frequently returns UTF-16LE); strip control characters and invalid numeric entities (`&#0;–&#8;`, `&#11;`, `&#12;`, `&#14;–&#31;`); Tally prefixes reserved names with `&#4; ` (e.g. `&#4; Primary`, `&#4; Not Applicable`) → strip and map to our reserved keys. Parse with a streaming/limited parser: **disable DTD/external entities (XXE)**, cap size/depth/element count.
- **Sign conventions:** map debit/credit from `ISDEEMEDPOSITIVE` + amount sign, and opening-balance sign per Tally rules; **prove correctness by reconciliation, not assumption** (4.5).

### 4.4 Backend importer (idempotent, transactional, never half-imports)

- Pipeline: **upload/stage → parse → map → dry-run preview → user confirms → commit**. Everything lands first in staging tables (`import_run`, `import_item`, `import_error`, `import_map`), never directly in live tables.
- Upsert by `(company, source_system, source_guid)`; keep AlterID for incremental re-sync; re-running an import never duplicates.
- Commit per stage inside a transaction; failure rolls back that stage and leaves earlier stages intact and resumable. Row-level errors are collected (not thrown), shown in plain English, downloadable as CSV.
- Mapping: Tally groups → our groups (reserved: Sundry Debtors/Creditors, Duties & Taxes, Bank, Cash, Sales/Purchase…); units; godowns; stock items (HSN/GST rate/opening); ledgers (GSTIN/state/parent/opening); vouchers → Sales/Purchase/Receipt/Payment/Contra/Journal/Debit Note/Credit Note; unsupported voucher types → imported as Journal with a note or skipped **and listed**, never silently dropped.
- Voucher numbers imported verbatim (no renumbering), with uniqueness conflicts reported, not overwritten.
- **Reconciliation gate before commit:** counts (groups/ledgers/items/vouchers), ΣDr = ΣCr, and per-ledger closing balances compared with control totals fetched via our own `ISP_` collection (`OpeningBalance`/`ClosingBalance` methods — not via named reports). Any mismatch blocks commit and explains which ledger differs.
- **Busy:** support Busy export files (XML/Excel/CSV) through the same staging pipeline with tolerant column mapping and a "Beta" label until verified with a real sample; do not guess formats — build from documented/sample files and log gaps in `BLOCKED.md`.
- File safety: size limits, magic-byte/type sniffing, virus-scan hook, stored privately, auto-deleted after N days, never executed.

### 4.5 Testing without hurting the real Tally

- Build a **Tally mock server** that reproduces real behaviours: UTF-16 replies, `&#4;` names, `LINEERROR` on unknown IDs (exactly the "List of Units" failure), slow replies, huge replies. Tests prove the circuit breaker, chunk-halving, sanitiser and importer idempotency. Generate synthetic XML fixtures (masters + 1,000+ vouchers, tricky names/Unicode/Hindi, negative stock, multi-godown).
- **Live Tally is `NEEDS-HUMAN-VERIFY`.** The owner's TallyPrime may currently show an error dialog that blocks all requests. Do one probe request only; if Tally is unresponsive or errors, log it and **do not loop**. Write `docs/v7/TALLY-MANUAL-TEST.md` (3-minute checklist) for the morning.

### 4.6 Beginner UX for Path B (replace all developer wording)

Three screens, big friendly visuals, plain English:

1. **"Which software are you using?"** — cards: TallyPrime · Tally.ERP 9 · Busy · Other/Excel.
2. **"Get your data out (2 minutes)"** — numbered steps with simple illustrations (CSS-drawn keyboard keys, no screenshots needed): e.g. _1. Open your company in Tally. 2. Press **Alt+E** (Export). 3. Choose **Masters**, format **XML**, Save. 4. Repeat for **Vouchers**._ (Owner to confirm exact wording: list under `DECISIONS.md`.) A big drag-and-drop area accepts the files; "Check my file" gives instant friendly feedback ("We found 124 ledgers, 38 items, 612 sales and purchase entries").
3. **"Review & import"** — summary cards (counts, date range), warnings in plain language ("12 customers have no state — we'll set them to your state"), one **Import** button, live progress, success screen with "Take me to my books" and a downloadable report of anything skipped.
   No ports, hosts, TDL, XML, "loopback", or "ingestion" anywhere in the user-facing copy. "Connect automatically" appears only as a secondary, clearly optional link ("Advanced: connect with our helper app").

---

## 5. SUBSCRIPTIONS & CASHFREE (OUR platform account)

- **Model:** plan catalogue stored in DB/config (never hard-coded in UI): tiers × {Monthly, Yearly}; prices come from config. **Owner decision pending: set real plan names/prices in `docs/v7/PLANS.md` (use clearly-labelled sandbox placeholders until then).** Show GST clearly (inclusive/exclusive) and confirm the SAC code with the CA (`CA-REVIEW.md`).
- **Offer:** first 14 days for **₹20**, then the selected plan's regular recurring price automatically. Implement with Cashfree Subscriptions (plan + subscription APIs; read current docs and pin the API version): authorisation/first-payment of ₹20 now, `first charge` scheduled at trial end (+14 days). **Verify in the docs** whether the ₹20 can be taken as a non-refunded authorisation amount; if not, charge ₹20 as a one-time Cashfree order and create the mandate separately. Respect RBI e-mandate rules (pre-debit notification, UPI AutoPay/eNACH/card limits; yearly amounts may exceed AutoPay limits → fall back to a renewal payment link with reminders) — document what you verified.
- **States:** `none → trialing → active → past_due → grace → cancelled/expired`, driven **only** by verified server events. Entitlement rules (config): unsubscribed workspaces can finish onboarding, explore and save drafts; posting vouchers requires trialing/active (default; flag `TRIAL_REQUIRES_PAYMENT`).
- **Security:** platform Cashfree keys server-side env only; webhook signature + timestamp verification, replay window, idempotent event table, amount/plan/currency cross-check, order/subscription ids unguessable; never trust client-side success; no card data touches our servers (hosted checkout/SDK).
- **UI (Polaris):** Pricing page (Monthly/Yearly toggle with savings), Billing settings (current plan, trial countdown, next charge date & amount, payment method status, invoices table using shared DataTable with PDF download, upgrade/downgrade with proration preview, cancel anytime with retention-free confirmation, failed-payment banner with "Update payment method"). Replace the sidebar "Subscribe for ₹20" with a real, accessible CTA that opens checkout and a readable trial countdown.
- **Platform tax invoices:** generated with our own invoice renderer from `PLATFORM_SELLER_*` config (GSTIN, address, SAC); if the seller GSTIN is missing, show "Invoice pending" instead of fabricating one.
- **Evidence:** `VERIFIED-SANDBOX` only after real sandbox calls (owner supplies `CASHFREE_PLATFORM_APP_ID/SECRET` in `.env.local`; if absent → `GATED`, write the exact env var names to `BLOCKED.md` and ship everything else behind the flag). Tests: webhook replay, bad signature, out-of-order events, duplicate delivery, proration, dunning schedule, trial→active transition (time-travel via injected clock).

---

## 6. SECURITY & PRODUCTION HARDENING (OWASP ASVS L2 mindset)

- **Tenant isolation:** every server action/route/query scoped by company + user role; a test suite replays every action with another tenant's IDs (IDOR) and asserts 403/404; add DB-level RLS if feasible, otherwise a mandatory scoped-query helper plus lint rule.
- **Roles/permissions matrix** (Owner, Admin, Accountant, Sales, Viewer): enforce server-side; tests per action; audit log on posting, edits, deletes, settings, imports, billing, role changes (keep the SHA-256 hash chain; add a verifier job + test).
- **Secrets & crypto:** all provider secrets and bank account numbers encrypted at rest (AES-256-GCM envelope, key id + rotation path, no keys in repo/logs); mask on display; secret-scan script in CI; `.env.example` complete.
- **Web security:** CSP (nonce), HSTS, `X-Content-Type-Options`, `frame-ancestors`, referrer policy, secure/HttpOnly/SameSite cookies, CSRF on mutations/route handlers, strict input validation (zod) on every boundary, output encoding for notes/item names on pay page/PDF/email (XSS tests).
- **Abuse controls:** rate-limit login, pay tokens, import uploads, AI calls, webhooks; pay tokens ≥128-bit, revocable, expiring, `noindex`; upload limits + magic-byte checks; **SSRF guard on every outbound fetch** and removal of user-controlled host/port inputs.
- **Reliability:** idempotency keys on posting/payments/imports; DB indexes for all list filters (check EXPLAIN on 10k vouchers); error boundaries; friendly error pages with reference code; structured logs with PII redaction; `/api/health`; documented backup/restore drill script (`docs/v7/RUNBOOK.md`); migrations additive with down-notes.
- **Privacy (India DPDP):** privacy policy/terms pages, data export + account-deletion request flow (P1), consent log for messaging.
- **Supply chain:** `pnpm audit --prod` — fix criticals/highs or document; pin versions; no unmaintained libs for crypto.
- **Accessibility:** axe-core zero serious/critical on key screens, full keyboard operation of Studio/onboarding/tables, visible focus, 4.5:1 contrast, 44px mobile targets, `aria-live` for toasts/errors.
- **Performance budgets** (production build, seeded 10k vouchers): route navigation feels instant (<200 ms to first paint of skeleton), list pages <1 s data, Studio typing INP <200 ms with 100 lines, PDF generation <3 s for 50 lines (multi-page with repeated headers, ₹ glyph embedded and verified by text extraction).

---

## 7. QA, TESTS, EVIDENCE

1. Fresh seeded company per run via a `qa:seed` script (fake, checksum-valid identifiers).
2. **Mandatory E2E scenarios (assert numbers):**
   - Golden path: onboarding (Typeform) → profile + signature + UPI → create customer (GSTIN) → quick-add item (HSN 8413, 18%, ₹4,500, stock 20) → invoice qty 10 → taxable 45,000.00 / CGST 4,050.00 / SGST 4,050.00 / total 53,100.00 → post → number sequential and identical everywhere → stock 10 → ledger postings exact (Dr Debtor 53,100; Cr Sales 45,000; Cr Output CGST 4,050; Cr Output SGST 4,050) → print/PDF text and numbers match → QR decodes to correct `upi://pay` → pay page shows ₹53,100.00 → record payment → outstanding 0 → P&L, Trial Balance, GST summary, Stock summary reconcile.
   - Walk-in cash sale auto-settles (no receivable). Inter-state IGST. Tax-inclusive. Mixed rates. Credit note reversing a sale. Purchase with ITC.
   - Concurrency numbering (20 parallel). Double-click post. Cross-tenant IDOR sweep. Webhook replay.
   - Import: fixtures through the Tally mock (circuit breaker, UTF-16, `&#4;`, chunk-halving, idempotent re-run, reconciliation mismatch blocks commit).
   - Subscription lifecycle with injected clock.
   - Crawl of **every route** at 1920×1080, 1366×768, 390×844: no console errors, no raw enum text, no bare legacy tables, no horizontal overflow, axe clean.
3. Remove or strengthen any test that only asserts "no crash". Keep all earlier gates (`no-fake-data`, `no-mono`, `no-raw-errors`, `golden-tax`, `masters-idempotent`, …) green.
4. Gates before each workstream is marked done: `pnpm typecheck`, `pnpm lint` (whole repo), unit tests, relevant Playwright on a production build.

---

## 8. FINAL DELIVERABLES (write before you stop)

1. `docs/v7/MORNING-HANDOFF.md` containing:
   - A table: requirement/defect ID → commit → test ID → evidence file → honest status (vocabulary of §0.2).
   - What is **not** done or blocked, and exactly what the owner must supply (env var names, decisions: plan prices, SAC, Tally wording, trial-gating default).
   - Risks and known limitations, in plain words.
   - **Exact merge steps** for the owner: `git switch feat/v7-launch-readiness`, review `git diff --stat main...`, run `pnpm install && pnpm typecheck && pnpm lint && pnpm test && pnpm --filter @indisoftpro/app test:e2e:all` on a production build, then `git switch main && git merge --no-ff feat/v7-launch-readiness`, then push — **the agent does none of these**.
2. `docs/v7/CA-REVIEW.md` (invoice-format & GST rules for the owner's CA), `RUNBOOK.md`, `TALLY-MANUAL-TEST.md`, `PLANS.md`, `DATA-REPAIR.md`.
3. Working tree clean, last commit on `feat/v7-launch-readiness`, tag `v7-rc1`.

No scorecards. No "production ready". Just facts, evidence, and an honest list of what remains.
