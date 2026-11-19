<USER_REQUEST>

# FOLLOW-UP PROMPT v4 — Voucher Entry Studio: production hardening, real features, real design

Repo `D:\indisoftpro-accounting`, worktree `D:\wt-ui`, branch `final-overhaul` (continue here; no force-push; no merge to main).
Attach the previous reference images (FreshBooks · Shopify · monday.com) again. **Shopify admin is the primary visual reference now**; FreshBooks stays the reference for the _document anatomy_.

You are a principal engineer + product designer + security engineer. The v3 pass improved structure but the owner rates the form and side panel **~2/10**, and the v3 report claimed "PASS / Fully working" for things that visibly are not. This prompt lists the defects found by reviewing your own latest screenshots, then specifies what to build. Read §0 and §1 first; they change how you work and how you report.

---

## 0. HONESTY & EVIDENCE RULES (new, mandatory)

1. **Your v3 report overstated.** Examples visible in the screenshots: "Get Paid — Active" while the drawer says Cashfree keys NOT SET; a bank account, IFSC and UPI ID (`HDFC…`, `hisab@okaxis`) and a scannable QR printed on the invoice from **fabricated demo data**; "Balanced ✓" next to a journal with blank ledger names; totals ignoring an 18% GST the user typed; footer text rendered _outside_ the A4 sheet; the zoom label "61%" for a paper that is not 61% of anything; lint and the full test suite not in the gate list. Do not repeat this.
2. **Evidence ladder.** In every status table use only: `VERIFIED-E2E` (automated test + screenshot path), `VERIFIED-SANDBOX` (ran against the provider's sandbox; attach redacted logs), `IMPLEMENTED-UNVERIFIED`, `GATED` (needs a credential/approval/KYC; say exactly which), `NOT DONE`. The words "Fully working" are forbidden unless the row is `VERIFIED-*`.
3. **No fake or demo data may reach a document, a payment screen or a status badge.** Bank/UPI/GSTIN/address blocks render only from verified company settings; otherwise they are hidden on paper and a "Add bank details" CTA appears in the UI. Add a test that greps source and seeds for hard-coded bank/UPI/IFSC strings and fails the build.
4. **Never edit an existing test to make it pass** unless the test is demonstrably wrong; if you do, record the reason in `docs/voucher-entry/TEST-CHANGES.md`. Run the **whole** suite (`pnpm typecheck && pnpm lint && pnpm test && pnpm build`, plus Playwright E2E), not subsets.
5. **Look at your screenshots** after every phase, at 1280×720, 1440×900, 1920×1080, mobile 390×844. A phase is not done until you have scored it (see §13) and fixed everything below 4/5.
6. **Credentials you cannot obtain:** build everything against provider interfaces and sandboxes, then write `docs/voucher-entry/SETUP.md`, a step-by-step checklist **for the human owner** of every account/credential/approval needed (Cashfree sandbox PG + Subscriptions, Meta WhatsApp Business, SMS provider + DLT, Resend domain, e-invoice GSP/NIC sandbox, KMS/secret store), with the exact env-var names.
7. **AI provider:** the owner's brief was the **NVIDIA** key via the existing `packages/ai` routing. v3 listed `GEMINI_API_KEY`. Use the established routing layer; document which provider serves what; keep keys server-side only.

---

## 1. DEFECTS TO FIX (from the latest screenshots — each needs a before/after proof)

**Typography & tokens**

- D1. **Monospace is used for numbers, dates, labels, "Unsaved changes", "e.g. PO-8492", invoice number, table figures.** Only the product's regular UI font is allowed. Numbers get _formatting_, not a mono font: `font-variant-numeric: tabular-nums lining-nums` (Tailwind `tabular-nums`), right-aligned, `Intl.NumberFormat('en-IN')`, 2 dp, `₹` prefix, consistent minus handling. Add a test that fails on `font-mono`, `font-[…mono…]` or `monospace` anywhere under `entry-flow/v3` and the paper CSS.
- D2. **Raw colours.** The repo has an ESLint rule `no-raw-design-tokens`; v3 had to be edited to satisfy it. Use only tokens from `packages/ui/src/styles/globals.css`. No hex values in components.
- D3. **Paper colour.** Open `packages/ui/src/styles/globals.css`, list every colour token (light and dark), and choose the most in-theme **off-white** for the paper (a warm/neutral surface token, not pure white and not a grey). Define semantic aliases _in that file_ — `--paper`, `--paper-foreground`, `--paper-muted`, `--paper-border`, `--paper-accent` — as `var()`/`color-mix()` of existing tokens, expose them to Tailwind (`bg-paper`, `text-paper-foreground`…), and use them for the sheet and every in-paper element. The paper stays light in dark theme (it is a document); the **desk** is a visibly darker token. Document the choice and contrast ratios in `docs/voucher-entry/TOKENS.md`.

**Layout bugs**

- D4. **Content outside the page.** "This is a computer generated invoice…" and "Authorised Signatory" render below the white sheet. Rebuild the page as a real CSS grid (`header auto / body 1fr / footer auto`) inside a fixed A4 box; the footer is pinned to the bottom _inside_ the page; overflow in the body triggers pagination, never bleed. Test: every text node's bounding box lies inside its page box.
- D5. **"Fit" doesn't fit.** At Fit the paper's bottom is clipped by the viewport. Fit must subtract desk padding and the docked status bar. Assert in Playwright that at Fit the paper rect is fully inside the desk rect at all three viewports.
- D6. **Zoom % is meaningless.** Define 100% = true A4 at 96 dpi (794 px wide). The label must equal `paperWidthPx / 794`. At 105% the paper was ~1040 px wide (≈131%).
- D7. **Floating zoom pill and "Describe this sale…" bar cover the document** (they hide the amount-in-words line). Dock them in a 44 px **status bar** under the desk (zoom left · page pager centre · assistant trigger right). Nothing floats over the paper. Shortcut hints must be platform-aware (`Ctrl K` on Windows/Linux, `⌘K` on macOS) — v3 shows `⌘K` on Windows.
- D8. **Right panel clipped on the right edge** (toggles, "Configure gateway & keys…", "Edit schedule & templates…", "Dr = Cr ✓", ledger table columns all cut off). Root-cause (missing `min-w-0`, fixed widths, horizontal overflow) and add a Playwright test: every descendant of the rail has `right ≤ rail.right − padding`; no horizontal scrollbar.
- D9. **Table columns misaligned:** the "TAX" header sits above the amount value, "AMOUNT (₹)" wraps to two lines, header cells don't line up with row cells. Header and rows must share one CSS-grid `grid-template-columns`; headers never wrap; unit/₹ go in the cell, not the header.
- D10. **Totals are wrong and duplicated.** "Total Units / Subtotal" and then "Subtotal" again; 18% GST entered but Total = taxable value; the HSN summary shows CGST "–", IGST "–" and _Total Tax ₹4,500.00_ (= the taxable value). The server preview must compute tax per line even before a customer is chosen (default to the company's state / B2C walk-in until a party is selected, and say so on screen). One totals stack only.
- D11. **AI line parse wrong:** "Sold 10 industrial pumps @ 4500 with 18% GST" produced qty 1, no tax rate, description "Solid 10 industrial pumps". See §7.
- D12. **Date default wrong** (shows 02/11/2026; today is 13/11/2026 IST). Default to _today in Asia/Kolkata_, computed so there is no hydration mismatch; due date from customer credit days or the company default.
- D13. **Default template is "Compact 80mm Thermal"** for an A4 invoice. Default must be the Indian GST tax-invoice template for the voucher type. A thermal template changes the _paper spec_ (80 mm roll), not just colours.
- D14. **"Billed to" is an empty bordered box** with no label affordance, and "PoS:" is blank. Replace with a real customer combobox (placeholder "Select or add customer", recent/frequent, balance, GSTIN badge, **"Walk-in / Cash customer"** for B2C), and a populated Place of Supply control.
- D15. **Document title missing** ("TAX INVOICE" is absent), no company address/GSTIN/PAN/contact block on paper, no copy label.
- D16. **"How this affects your books"** shows rows with blank ledger names ("To", "Dr"), clipped columns, and "Balanced ✓" with no party. See §5.
- D17. **Status honesty:** "Get Paid: Active", "Reminders: Off" etc. must be derived from real provider connection state (Not connected / Test mode / Live / Error), never from a local toggle.
- D18. Split "Post" button shows a stray blue seam between the label and the chevron; the amber "Review (3)" still competes visually. Fix the segmented button; Review is a quiet outline control with a count dot.
- D19. Tour/overlay artefacts and the Next.js dev badge: run the app with the console open and fix every warning (hydration, key, act, a11y).

---

## 2. THE SHOPIFY-GRADE REDESIGN (chrome, panel, density)

Look hard at the Shopify screenshots: tonal canvas, white 12 px cards with hairline borders, **label above control, full-width controls**, sentence-case 13/14 px text, calm 16–20 px padding, one primary action, right column of simple stacked sections, no clipped controls, generous but not wasteful spacing.

### 2.1 Frame

- Action bar (56 px): `←  Sale · INV/26-27/0001  [Draft]   … Review  Templates  ⋯   [Save draft] [Post ▾]`. Status = a quiet pill; autosave text in regular font ("Saved 12:04").
- Desk + paper (see §3) | **Inspector** (right, 360 px) | docked **status bar** (44 px) under the desk.
- Collapsible inspector (icon strip), Focus mode (hide sidebar + inspector), responsive: <1280 → inspector as right `Sheet`; <768 → stacked **Form view** (Shopify cards).

### 2.2 Inspector (replace the six stacked "RailCards")

A Shopify-style **inspector with five tabs** (icon + label, segmented, sticky): **Document · Collect · Remind · Books · Style**. Each tab is a vertical stack of Shopify-style cards; no card has right-aligned status chips that can collide with titles; toggles live on the **right of a row with text on the left, `min-w-0` + truncation + tooltip**; selects/inputs are full-width under a label.

- **Document:** series/number (read-only preview + "Change series"), copy label (Original/Duplicate/Triplicate), supply type, reverse charge, tax-inclusive prices, round-off, currency (INR; others only if the repo supports it), language, attachments dropzone (real `Dropzone`, no native file input).
- **Collect:** see §9.
- **Remind:** see §8.
- **Books:** a compact "story" preview + **Expand ⤢** (opens a 720 px Sheet) — see §5.
- **Style:** template gallery with **live thumbnails** rendered by the real paper component with sample data — see §4.
- Persist the last-used tab per user. Keyboard: `Alt+1…5`.

### 2.3 Cleanup

Remove "DOCUMENT SETTINGS ›", ALL-CAPS letter-spaced captions in the inspector, duplicate headings, and any control that looks like a text input but is a button. All colours/spacing from tokens; 4 px grid; control height 36 px.

---

## 3. THE PAPER — real documents, real fields, real templates

### 3.1 Page model

- `PaperSpec { size: 'A4'|'A5'|'Thermal80'|'Thermal58', orientation, margins, pageGrid }`. The fit/zoom/pagination engine works for every spec; thermal = fixed width, auto height.
- A4 page grid per D4; measured/capacity-based pagination; continuation pages carry a slim header and the column header; totals/bank/terms/signature on the last page; "Page 1 of N" printed inside the footer.
- Off-white `bg-paper`, hairline `border-paper-border`, layered shadow on a darker desk; typography = regular UI font at 10pt body with tabular numerals. No monospace.

### 3.2 Field coverage — fill this matrix in `docs/voucher-entry/FIELD-MATRIX.md` and implement every row as _stored, validated, posted/printed_, or mark it `NOT DONE` with a reason

**Tax invoice / bill of supply (sale)** — _Supplier block:_ legal & trade name, logo, address lines, city, state + code, PIN, GSTIN, PAN, phone, email, website, Udyam/MSME no., optional licence nos. (FSSAI/drug) · _Document:_ title (Tax Invoice / Bill of Supply / Invoice-cum-Bill of Supply / Export Invoice), number (FY series), date, due date, PO no. + date, challan/e-way no., vehicle, transporter, dispatch-from, place of supply, supply type (B2B/B2C/SEZ w/wo payment/Deemed export/Export w/wo payment), **reverse charge**, copy label, IRN + Ack no./date + signed QR (when present) · _Buyer:_ bill-to (name, address, GSTIN, state/code, contact, phone, email), **ship-to** (own GSTIN/address) · _Lines:_ #, description (+ long description), HSN/SAC, qty, UoM, rate, **discount (% and ₹)**, taxable value, GST % with CGST/SGST/IGST amounts, **cess**, optional batch/serial/expiry/MRP · _Totals:_ subtotal, line discounts, **additional charges (freight/packing/insurance, each with its own GST)**, taxable value, CGST, SGST/UTGST, IGST, cess, **TCS**, round-off, grand total, amount in words (Indian), amount received/advance, balance due, **TDS (if customer deducts)** · _Footer:_ bank accounts (from verified settings), UPI VPA + QR, payment terms, notes, terms & conditions, declaration, "Subject to <city> jurisdiction", "E. & O.E.", signatory (uploaded signature/stamp), "computer generated" line (configurable), HSN-wise tax summary.
**Purchase bill, credit/debit notes, receipt, payment, contra, journal:** keep the blueprint tables from the previous brief; add the missing fields above that apply (supplier invoice no./date, ITC eligibility, RCM, TDS section/rate, original-invoice reference + reason, instrument details, UTR/cheque, settlement tables, etc.).
Quotation, proforma, sales order, delivery challan: **only if** the services layer has (or you add, with tests) the voucher types; otherwise list under `NOT DONE`.

### 3.3 Business profile (blocks printing wrong documents)

A guided **Business profile** dialog (also reachable from Settings) that stores and validates: legal/trade name, GSTIN (checksum + state derivation), PAN, address, state, PIN, phone, email, logo, signature, stamp, Udyam no., bank accounts (see §10 for protection), UPI VPAs, invoice defaults (series, prefix, terms, notes, rounding, decimals, HSN digits, e-invoice eligibility flag). The paper reads only from here. Incomplete profile → inline "Complete business profile (2 items missing)" chip in the action bar, **not** fabricated values on paper.

---

## 4. TEMPLATES THAT ACTUALLY WORK

- **Layout templates** = data (`TemplateDefinition` JSON, versioned, validated with zod): paper spec; header variant (logo left / centre / right; compact / full); party-block layout; table style (grid / lines / zebra); **column set + order + widths**; totals layout; footer blocks and order; typography scale; accent token; density; copy label style; show/hide HSN summary, bank, QR, signature. Built-ins (each must render a visibly different, correct document): **Classic GST (default)**, **Detailed GST** (taxable value + CGST/SGST columns), **Modern**, **Minimal / Service (SAC)**, **Retail B2C**, **Thermal 80 mm**.
- **Template gallery:** a Dialog (and Settings page) with live thumbnails from the real paper component, search, filter by voucher type, "Set default for this voucher type", "Set for this customer", Duplicate, Edit, Archive, Import/Export JSON.
- **Template editor** (Shopify-theme-editor-lite, in a Sheet beside the live paper): toggle sections, reorder, choose columns, accent, density, header variant, footer text, default notes/terms; "Save as new" / "Update" with version history and revert.
- **Entry templates / presets:** "Save this voucher as a template" (party optional, lines, tax options, notes, reminder plan, assignee). `Ctrl+T` to apply; applying never silently overwrites dirty fields (Merge / Replace). Recurring-ready schema.
- Per-company RLS, permissions (`templates.manage`), tests, and a Playwright snapshot per built-in template.

---

## 5. "HOW THIS AFFECTS YOUR BOOKS" — for beginners **and** accountants

Fix the data first: the preview must return account **names, groups and natures**, party names, tax breakdown and stock effects. Where a party/ledger isn't chosen yet, show "Choose a customer to see this" instead of blank rows, and never show "Balanced ✓" for an incomplete journal.

**Compact (Inspector → Books):** 3–6 plain-language **effect cards**, each with an icon, a colour-coded arrow (↑ green / ↓ red / neutral), and one sentence, e.g. _"Raj Traders will owe you ₹5,310 more (Money to receive ↑)"_, _"Your sales go up by ₹4,500 (Income ↑)"_, _"GST you must pay the government goes up by ₹810 (Tax payable ↑)"_, _"Stock falls by 10 pumps · cost ₹3,200 (Inventory ↓)"_, _"Estimated profit on this sale: ₹1,300"_. Each card expands to show the ledger line (account, group, Dr/Cr, **balance before → after**) and a "Why?" popover in simple words. A `Beginner | Accountant` segmented switch (default = Beginner unless "Show advanced").

**Expanded (Sheet ⤢, 720 px):** tabs **Story · Journal · Reports**.

- _Story_: the effect cards, grouped (Money in/out, Sales & income, Taxes, Stock, Profit).
- _Journal_: a full `Table` — #, Account, Group, Narration, **Debit, Credit**, optional Before/After balance columns; sticky header; totals row; Dr = Cr indicator that is red with the difference when unbalanced; rows link to the ledger; copy as CSV; print.
- _Reports_: chips showing which reports this touches (Profit & Loss, Balance Sheet, Receivables ageing, GST — GSTR-1 / 3B sections as data permits, Stock summary, Cash/Bank) with the exact line impacted.
  Works for **every** voucher type (receipt: "Raj's pending balance drops by ₹5,000; Bank rises by ₹5,000"; TDS lines; journal). Loading = skeleton; error = retry; unit-test the narrative generator for each flow; screenshot-test both modes.

---

## 6. FORM VIEW (second view over the same state — Shopify layout)

Add a view switch in the action bar: **Paper | Form**. _Form view_ = Shopify-style two-column page (main column of white cards: Customer, Items table, Charges & taxes, Notes, Payment; right column cards: Status, Series, Template, Reminders) with a **live read-only A4 preview** in a collapsible right panel at readable size. Reuse the existing `MobileForm` pieces, upgraded to desktop. Remember the view per user; first-time users on small desktop widths default to Form view. This is the legibility escape hatch for 65 % fit scales; keep it in scope.

---

## 7. AI & AUTO-FILL THAT ARE ACTUALLY GOOD

- **Describe-to-lines** must handle English **and Hinglish**: "Sold 10 industrial pumps @ 4500 with 18% GST", "Raj ko 5 kg chawal 60 rupaye kilo", "2 nos AC 35k + installation 1500 no gst", "10 pump 4500 each, 12% gst, due 15 days". Pipeline: LLM structured output (zod schema: customer?, lines[{description, qty, unit, rate, rateIsTotal?, discount?, gstPercent?, hsn?}], dates?, notes?) → deterministic normaliser (qty/rate sanity, per-unit vs total, unit aliases) → **diff preview** with confidence flags → Apply. Deterministic fallback parser when AI is down, with ≥40 table-driven tests (including the failing example above, which must yield qty 10, rate 4500, GST 18 %, amount ₹45,000, tax ₹8,100).
- Auto-fill everywhere: customer → address/GSTIN/state/PoS/credit days/last terms/**last rate & last items ("Repeat last sale")**; item → description/HSN/unit/rate/tax/stock; HSN & GST rate suggestions with source + confidence; anomaly checks (duplicate invoice, rate outlier vs last 3, qty > stock, GST on missing GSTIN, backdating beyond lock date) as inline hints.
- AI is **suggest-only**; never auto-applied; every output zod-validated; PII-minimised prompts; rate-limited; server-side keys; feedback thumbs stored.

---

## 8. REMINDERS & FOLLOW-UPS — real channels

Build on the existing outbox (`voucher_reminder_job`, `FOR UPDATE SKIP LOCKED`, quiet hours). Add real provider adapters and the UI around them:

- `WhatsAppProvider`: **Meta WhatsApp Cloud API** (approved _utility_ templates only for business-initiated messages; opt-in required; media/pdf link; inbound webhooks for status + STOP). `SmsProvider`: an Indian provider (e.g. MSG91) with **TRAI DLT** entity/header/template-id fields. `EmailProvider`: Resend with SPF/DKIM/DMARC-aligned sender, unsubscribe header. All behind interfaces so providers can be swapped.
- **Connection UX** per channel in the Remind tab: Not connected → guided connect Sheet (credential paste or embedded signup where supported) → test message to self → Connected. Template manager (create, submit for approval, status Draft/Pending/Approved/Rejected, variables allow-list, live preview).
- **Consent**: per-contact, per-channel opt-in record with source/evidence; STOP/unsubscribe honoured instantly; contact verification (E.164 `+91`, email).
- **Assignment**: each rule can create an internal follow-up task assigned to a team member (avatar picker); assignee notified (in-app + email, optional WhatsApp); "My follow-ups" page/list with snooze/done; escalation ladder after N overdue days; everything audit-logged.
- Voucher-level timeline of scheduled/sent/delivered/read/failed with per-item cancel/snooze/send-now; auto-cancel on payment/void/credit note; regenerate on due-date/amount/contact change.
- Tests: idempotency, quiet hours, consent blocking, rate caps, retries/dead-letter, provider webhook signature + replay, RLS, assignee authorisation.

---

## 9. PAYMENTS — two separate Cashfree integrations (do not mix them)

### 9A. Tenant collects from _its_ customers (the "Collect" tab)

- **Architecture rule:** tenant money must never pass through _our_ merchant account (that would make the platform an unlicensed payment aggregator). Default = **tenant's own Cashfree account** (BYO keys, stored encrypted per tenant). Design `PaymentProvider` so a marketplace/split model (Cashfree's platform product with tenant onboarding/KYC) can be added later; state this decision and the RBI-compliance reasoning in `docs/voucher-entry/PAYMENTS-ARCH.md` and tell the owner to confirm it with their legal/compliance adviser. Verify all API details against Cashfree's **current** docs; cite them.
- Connect flow (step-up auth required): paste keys → _Test connection_ → _Register webhook URL_ → _Send test webhook (signature verified)_ → _₹1 test payment_ → _Go live_. Status pill: Not connected / Test mode / Live / Error — drives every toggle.
- Payment links/orders created **server-side** for the server-computed amount snapshot; regenerate when the amount changes; expiry; partial payments policy; refunds; static UPI QR path labelled "manual confirmation".
- Webhooks: HMAC verify (constant-time) + timestamp window + replay/idempotency by event id; reconcile order/amount/currency against our snapshot (mismatch → hold + alert, never auto-settle); settlement creates the receipt + bill allocation through the service layer; **reconciliation job** polls open links; TDS-short-pay suggestion; gateway-fee expense suggestion.
- Customer **pay page** `/pay/[token]`: ≥128-bit token, read-only invoice summary, rate-limited, `noindex`, strict CSP, expiry/revocation, view tracking.

### 9B. Indisoftpro's own **plan subscription** (the "Subscribe for ₹20" / trial in the sidebar)

- A separate **platform billing** module (own tables, own Cashfree credentials, never mixed with tenant books): plans/prices in DB (not hard-coded; ₹20 is a test value), 14-day trial, checkout via **Cashfree Subscriptions** (UPI AutoPay / e-mandate / cards — verify current product capabilities), plus one-time annual payment option, upgrade/downgrade with defined proration, cancel at period end, **dunning** (retry schedule, grace period, read-only mode, then lock), entitlements/feature gating from the _server-verified_ subscription state (never from client data), billing page (plan, next charge, payment method, invoices), and **GST tax invoices issued by us to the subscriber** (their GSTIN captured, our numbering series).
- Webhooks: signature verified, idempotent, state machine (`trialing → active → past_due → grace → locked/cancelled`), full audit; tests for every transition, duplicate/out-of-order events, and entitlement enforcement.

---

## 10. E-INVOICE & E-WAY BILL — build the pipeline

- `EInvoiceProvider` interface (GSP/ASP adapter + NIC sandbox adapter): build **IRN request JSON** from the voucher (current NIC e-invoice schema version — fetch and cite it), validate locally (mandatory fields, GSTIN/state/PIN/HSN/UoM master mappings, rounding), call IRP, store IRN/Ack no./Ack date/signed invoice/QR (SignedQRCode) immutably, render IRN + QR on the paper, **lock the voucher against edits** after IRN, support cancellation within the permitted window (config), retry with idempotency, error-code mapping to plain-language fixes, status pills (Not applicable / Eligible / Pending / Generated / Cancelled / Failed).
- **Eligibility is config + data driven** (turnover threshold, B2B/export/SEZ rules, exempt/non-GST) — verify current rules from official sources; never hard-code; show "e-invoice required?" guidance, not a hard block.
- **E-way bill**: Part A/B, generate from IRN or standalone, vehicle update, validity, cancel; consignment-value threshold from config; fields in "Transport" chip → real API calls through the same provider interface.
- Per-tenant credentials stored encrypted (step-up to change); sandbox mode with a visible badge; `GATED` until credentials exist, with tests against recorded sandbox fixtures. Document everything in `docs/voucher-entry/EINVOICE.md`.

---

## 11. SECURITY PROGRAM — "as close to 100% as engineering allows"

No honest engineer promises literal 100%. Deliver **defence in depth, verified by tests and tooling, plus a written threat model**, and tell the owner an independent penetration test is required before real money flows.

1. **Threat model** (`docs/voucher-entry/THREAT-MODEL.md`, STRIDE per flow: connect gateway, create link, webhook, pay page, reminders, subscription, e-invoice, templates, file upload, AI) with mitigations mapped to tests. Target **OWASP ASVS L2** (L3 for secrets/payments/webhooks) with a checklist file.
2. **Secrets & keys:** envelope encryption (AES-256-GCM, per-tenant data key, master key from KMS/secret manager, key-id for rotation + rotation script); secrets never returned to the client, never logged, masked in UI (`••••1234`); separate test/live credentials; no secrets in the repo (add `gitleaks`).
3. **AuthZ everywhere:** every server action/route re-checks session + tenant + permission (`payments.manage`, `payments.collect`, `reminders.manage`, `templates.manage`, `einvoice.manage`, `billing.manage`); **IDOR tests** for every id parameter; Postgres **RLS** with isolation tests for every new table.
4. **Step-up authentication** (re-enter password/OTP/TOTP via the existing auth stack) before: connecting/rotating gateway keys, changing bank/UPI details, changing e-invoice credentials, changing the plan/payment method. Email + in-app alert on each; **bank/UPI changes enter a cooling-off flag** (shown on invoices as "recently changed" to admins) to blunt business-email-compromise fraud.
5. **Money integrity:** server-computed amounts only; idempotency keys on every create; row locks / unique constraints against double-settle; amount/currency/order reconciliation; append-only, tamper-evident audit log (hash-chained) for payments, bank-detail changes, template/credential changes, posts/voids.
6. **Web hardening:** strict CSP with nonces, `Strict-Transport-Security`, `X-Content-Type-Options`, frame-ancestors, referrer policy, CSRF protection on actions, SameSite cookies, rate limiting (per IP/user/tenant) on link creation, OTP, webhooks, pay page; SSRF-safe outbound fetches (allow-list hosts, block private ranges); upload validation by magic bytes, size caps, image re-encoding, no SVG uploads for logos, virus-scan hook; output encoding for all template variables; zod on every boundary.
7. **Privacy:** PII-redacted structured logs, data minimisation to providers and AI, retention policy, consent records, DPDP Act/Rules obligations verified and written up in `INDIA-RULES.md`; no card data ever touches our servers (hosted checkout only → PCI SAQ-A).
8. **CI gates** added to the repo: `pnpm audit`/OSV scan, `gitleaks`, Semgrep (or CodeQL) with a security ruleset, ZAP baseline against the dev server, license check, SBOM. Failing high/critical findings fail the build.
9. **Abuse & resilience:** webhook and job dead-letter queues with alerting, back-pressure/rate caps on outbound messages, kill switches per tenant/channel/provider, backup/restore note, incident-response runbook (`docs/security/RUNBOOK.md`).
10. **Security tests (Vitest/Playwright)** — signature valid/invalid/stale/replay; amount mismatch hold; duplicate events; cross-tenant read/write denied; secret never in any server-action return or client bundle (bundle grep); CSRF; rate-limit; SSRF block; upload abuse; step-up required; audit-chain integrity; subscription entitlement tampering from client ignored.

---

## 12. PHASES (one commit each; screenshots + full gates after each)

- **W0 Recon & honesty reset:** read globals.css tokens; reproduce D1–D19 with screenshots; write TOKENS.md, FIELD-MATRIX.md (empty→filled later), SETUP.md skeleton, THREAT-MODEL.md skeleton; remove all fabricated demo data; fix the status-honesty bugs.
- **W1 Tokens, typography, page model:** off-white paper tokens, no-mono rule + test, grid page model (footer inside), correct fit/zoom % and docked status bar, platform-aware shortcuts.
- **W2 Paper content:** business profile dialog, full sale-invoice anatomy, aligned table grid, correct totals/tax (even without a party), walk-in customer, real combobox, title/copy labels, today's-date default.
- **W3 Templates engine & gallery/editor**, thermal paper spec, per-type defaults; snapshot tests.
- **W4 Inspector rebuild (Shopify tabs)** + action bar polish + clipping tests + Form view.
- **W5 Books impact** (data fix, Story/Journal/Reports, beginner/accountant switch) + tests for every flow.
- **W6 AI/auto-fill** (Hinglish parser, diff preview, anomaly hints, ≥40 tests).
- **W7 Messaging providers** (WhatsApp, SMS-DLT, Email), consent, templates, assignee follow-ups, timeline.
- **W8 Tenant collections (Cashfree)**, connect flow, pay page, reconciliation.
- **W9 Platform subscription billing (Cashfree Subscriptions)**, entitlements, dunning, our GST invoices.
- **W10 E-invoice & e-way bill pipeline.**
- **W11 Security program** items not already covered, CI scanners, pen-test checklist, runbook.
- **W12 Visual QA loop & final report.**
  (Security controls from §11 are built _inside_ W7–W10 as you go; W11 verifies and closes gaps.)

---

## 13. DEFINITION OF DONE

1. **Visual scorecard:** every screenshot (blank, 3-line, 14-line/2 pages, each voucher type, each built-in template, inspector tabs, Books sheet, Form view, dark app theme, print preview, mobile; at 1280×720, 1440×900, 1920×1080) scored 1–5 on: paper/desk contrast, off-white token usage, no-mono typography, number formatting, alignment, no clipping/overlap, Shopify-level polish, Indian-invoice authenticity, beginner clarity, completeness vs FIELD-MATRIX. **Any <4 → fix and re-shoot; ≥3 rounds; log in `docs/voucher-entry/v4/CRITIQUE.md`.**
2. **Automated assertions:** fit (paper fully inside desk at Fit), zoom % = width/794, no content outside page boxes, no horizontal overflow in the inspector, header/cell column alignment, no `font-mono`, no raw hex in v3, no fabricated bank/UPI data, axe 0 serious/critical, console clean.
3. **Behaviour:** keyboard-only 3-line sale; the "Sold 10 industrial pumps @ 4500 with 18% GST" case → ₹45,000 + ₹8,100 GST = ₹53,100 with correct CGST/SGST or IGST; template switch re-renders correctly; books narrative per flow; reminder → job → send (provider sandbox/test) → status webhook → timeline; payment link → test webhook → settlement; subscription state machine; e-invoice payload validation against fixtures.
4. **Full gates green:** `pnpm typecheck && pnpm lint && pnpm test && pnpm build` + Playwright E2E + security CI scanners.
5. **Beginner script in `QA.md`:** a non-accountant completes "Sell 2 items to a customer, take ₹500 advance, send on WhatsApp" in <2 min.

## 14. FINAL REPORT

Commit list; before/after screenshot paths; the scorecard; D1–D19 resolution table with proof links; FIELD-MATRIX with statuses; the **evidence-ladder table** for every capability (payments, subscriptions, WhatsApp, SMS, email, e-invoice, e-way bill, AI, templates, books impact) using only the five allowed statuses; SETUP.md (what the human must obtain); security checklist results and open risks; migrations + how to run; env-var names (no values); known limitations. Be blunt about anything not verified.

**Start with W0. Do not ask permission between phases. If any instruction here conflicts with a legal/regulatory fact you verify, follow the verified fact, say so in the report, and keep going.**
</USER_REQUEST>
<ADDITIONAL_METADATA>
The current local time is: 2026-11-13T15:05:24+05:30.
</ADDITIONAL_METADATA>
