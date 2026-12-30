# Coridawn Master Production Backlog

> **Mission:** Build the definitive Indian-first, globally scalable Accounting + Billing + ERP platform—Blinkit-simple for non-accountants and frontline staff, yet deeper and faster than TallyPrime, Zoho Books, and SAP Business One for Chartered Accountants (CAs/CMAs) and multi-entity enterprises.
>
> **Non-Negotiable Engineering Laws (`AGENTS.md` Laws 1–11):**
>
> 1. **Money Law:** Zero JS `number`/float arithmetic (`parseFloat`, `toFixed`, `Math.round`) on money, tax, qty, or rate paths—use `Decimal.js` / integer minor units strictly.
> 2. **DB & RLS Law:** Every tenant table must enforce `ENABLE` + `FORCE ROW LEVEL SECURITY` with strict tenant isolation verified under the non-`BYPASSRLS` app role. Never mutate applied historical migrations.
> 3. **Kernel & Draft-First AI Law:** Every accounting/inventory mutation routes through `@coridawn/kernel` with zero-sum (`debit == credit`) invariants. AI and external connectors strictly stage drafts in `ai_staged_changes` (or explicit approval queues)—never blind auto-posting.
> 4. **Statutory Tax Integrity:** Never hardcode unverified Indian GST/TDS/TCS/MCA/MSME thresholds, rates, or dates; keep all rules effective-dated and data-driven, and flag any statutory ambiguity as `UNRESOLVED` in `docs/ca-signoff.md`.
> 5. **UI & Design Token Law:** Strictly use semantic `oklch` design tokens in `globals.css` (Tailwind v4). Zero hex/rgb literals, zero arbitrary `-[..]` Tailwind values, zero `border` + `shadow` collisions on the same element, and consistent filled Phosphor / rounded-bulk Hugeicons iconography.
> 6. **Unit Economics Law:** Preserve 80–90%+ gross margins across all Cashfree tiers (`Launch ₹0`, `Starter ₹2,499/yr`, `Growth ₹5,999/yr`, `Scale/ERP ₹14,999/yr`, `AI Boosters ₹499/2,500 credits`, `Free CA Partner Portal`) via 4-tier AI routing (`Tier 0` ₹0 deterministic → `Tier 1` `gemini-3.5-flash-lite` with `MINIMAL` thinking & prefix caching → `Tier 2` `gemini-4-hydrogen` → `Tier 3` targeted GCP Document AI fallback only).

---

## Phase 0 — Green Production Baseline (Coordinator: `coridawn-desktop`)

- [x] **P0-00 | Repair Existing CI Baseline on `main` & `coridawn/integration`:** Audit why commit `c76c0be` failed CI (`pnpm typecheck`, `pnpm lint`, `pnpm test:audit`, `pnpm verify:invariants`, `pnpm verify:schema-drift`, and app builds). Fix root causes without disabling any check or test so `main` starts 100% green.
- [ ] **P0-01 | Security Hygiene & Dependency Remediation:** Resolve all 12 Dependabot alerts (2 critical, 3 high, 7 moderate), audit `.env` / secret handling across `apps/app`, `apps/accounts`, and `apps/www`, and verify `pnpm check:privacy` and `pnpm qa:bundle-check` pass cleanly.

---

## Phase 1 — Core Accounting Kernel, Security & Monetization (Coordinator + Lane A)

- [ ] **P1-01 | Immutable MCA Audit Trail (Edit Log):** Enforce non-disableable, append-only voucher and master mutation logs (Rule 3(1) / Rule 11(g), Companies (Accounts) Rules, 2014) in `@coridawn/db` + `@coridawn/kernel` with old/new JSONB diffs, actor, reason code, timestamp, hash-chain integrity link, and CA-exportable Audit Trail Verification Pack (Excel + printable PDF). Add unit + RLS tests.
- [ ] **P1-02 | Cross-Tenant RLS Penetration Test Suite:** Audit and expand `pnpm verify:rls` (`scripts/verify-rls.ts`) and `@coridawn/db` integration tests (`pnpm test:db`) so every tenant-scoped table proves `FORCE RLS` and Tenant A cannot SELECT/INSERT/UPDATE/DELETE Tenant B rows under the non-`BYPASSRLS` app role.
- [ ] **P1-03 | Double-Entry Zero-Sum & Tax Engine Hardening:** Enforce balanced `debit == credit` (`Decimal.js`) invariants in `@coridawn/kernel`, plus complete unit test coverage for CGST/SGST/IGST, RCM, Composition, HSN/SAC, TDS (194C/194J/194I/194H), e-Invoice JSON schema, and GSTR-1/2B/3B exports. Flag any unverified notification as `UNRESOLVED` in `docs/ca-signoff.md`.
- [ ] **P1-04 | Auth, Subdomain Sync, RBAC & Cashfree Billing:** Harden Better Auth session handoff across `apps/accounts` and `apps/app`, enforce `Owner` / `Accountant` / `Staff` / `External CA (Read-Audit)` RBAC guards, and implement Cashfree subscription webhooks with idempotency keys + `ai_credit_ledger` metering + tier config: Launch (₹0, <₹25L turnover), Starter (₹2,499/yr), Growth (₹5,999/yr), Scale/ERP (₹14,999/yr), AI Boosters (₹499/2,500 credits), plus Free CA Partner Portal.

---

## Phase 2 — High-Conversion Demo & Multi-Workspace UX (Lane F)

- [ ] **P2-01 | Realistic 18-Month Indian Demo Company Seeder:** Audit and upgrade existing `scripts/demo/cli.ts` (`pnpm demo:seed`, `demo:rebuild`, `demo:verify`, `demo:credentials`, `demo:guide-check`) and `scripts/seed-demo.ts` to generate 3 rich Indian companies with 18 months of daily transactions (FMCG/Retail distributor, Manufacturing/BOM SME, and GST-registered Services/Agency firm) with realistic GST, TDS, MSME, multi-godown stock, and CPC dimensions.
- [ ] **P2-02 | Discord-Style Workspace Switcher & Zero-Signup Interactive Demo:** Add instant company switcher rail and a public "Try Live Demo" route that boots a sandboxed session of the 3 seeded companies with hourly QStash reset so prospects and CA/CMA reviewers can test every feature with zero signup friction.

---

## Phase 3 — Dual-Mode Interface & Executive Analytics (Lane C)

- [ ] **P3-01 | Dual Workspace Mode (`Founder Simple` vs `CA Pro`):** Add a top-bar persistent mode toggle. `Founder Simple` hides debit/credit jargon, exposes natural-language `Cmd/Ctrl+K` quick actions, Kanban receivables/payables, and plain-English KPI widgets. `CA Pro` activates Tally-compatible shortcuts (`F4` Contra, `F5` Payment, `F6` Receipt, `F7` Journal, `F8` Sales, `F9` Purchase), voucher register density, and keyboard-only entry.
- [ ] **P3-02 | Executive Analytics & Drill-Down Financial Statements:** Build responsive ReUI + OKLCH analytics suite (cash runway, GST liability meter, SKU profitability, debtor/creditor aging buckets, godown gross margin) plus Schedule III Balance Sheet, P&L, and Trial Balance with click-through drill-down to source voucher and MCA audit log.
- [ ] **P3-03 | Desktop/Web/Mobile Polish & Responsive Audit:** Ensure 100% responsive layouts across mobile (390px), tablet (768px), and desktop (1440px) for Home, Vouchers, DataGrid, Inventory, and Reports; verify PWA manifest, offline read-cache banner, empty states, skeletons, low-effects mode, and inline retries.

---

## Phase 4 — Core AI Draft Engine, ERP Operations & E2E Baseline (Lanes B, D, F)

- [ ] **P4-01 | Inline AI Field Suggestions & Draft Engine:** Upgrade `@coridawn/ai` so voucher forms suggest HSN/SAC, GST rate, TDS section, ledger mapping, and narration cleanup with confidence badges and one-click Apply (strictly creating DRAFTS, never auto-posting). Add AI Anomaly Scanner catching duplicate bills, GSTR-2B mismatches, negative stock, and cash-crunch warnings.
- [ ] **P4-02 | ERP Operations (BOM, 3-Way Match & Bank Recon):** Add Bill of Materials & manufacturing journals, Purchase Order → GRN → Purchase Invoice 3-way variance matching, automated CSV/OFX bank statement auto-reconciliation drafts, and Tally Bridge XML import/export verification.
- [ ] **P4-03 | Pre-Launch E2E & Load Hardening:** Full Playwright E2E suite covering auth, onboarding, all 3 demo companies, voucher creation, GST reports, AI draft acceptance, and Cashfree checkout; verify Lighthouse & query-index performance on 50k voucher rows.

---

## Phase 5 — 2026–2027 Indian Statutory & Tax Mastery (Coordinator)

- [ ] **P5-01 | Dual IRP e-Invoicing & Jan 2027 RCM Self-Invoice (`RCMDOM` / `RCMIMP`):** Maintain separate configurable company flags for mandatory e-invoicing coverage (PAN-wide AATO > ₹5 Cr) and the 30-day IRP reporting window (AATO >= ₹10 Cr). Support FORM GST INV-01 v1.2 supply types `RCMDOM` (notified reverse-charge supplies from unregistered Indian vendors) and `RCMIMP` (imports of services), tracking both the Rule 47A 30-day self-invoice issuance clock and the 30-day IRP reporting cutoff, plus a 24-hour IRN cancellation guard routing late reversals to credit notes. Flag unverified notification edge cases as `UNRESOLVED` in `docs/ca-signoff.md`.
- [ ] **P5-02 | GST Invoice Management System (IMS) & Hard-Locked GSTR-3B Workbench:** Build a pre-14th 3-way reconciliation workspace matching purchase registers + GRNs against supplier GSTR-1/IFF/IMS and GSTR-2B JSON imports with fuzzy invoice-number normalization. Support `Accept`, `Reject`, `Pending`, and `Deemed Accepted` tracking, credit-note ITC reduction declarations (full/partial/none), Section 17(5) blocked-credit & Rules 42/43 reversal staging, and an outward "Rejected Records" alert panel so teams amend via GSTR-1A before GSTR-3B hard-locks.
- [ ] **P5-03 | e-Way Bill Lifecycle, Transit Validity & Expiry Radar:** Auto-prefill e-Way Bill payloads from sales/purchase vouchers and delivery challans, support Part-B transporter/vehicle updates, and surface a live expiring-transit board with configurable document-age and validity-extension alerts.
- [ ] **P5-04 | MSME Section 43B(h) 45-Day Payment Radar & MSME-1 Drafts:** Add Udyam registration number, Micro/Small/Medium classification, and written-agreement credit days to vendor masters; build a live 0–15 / 15–45 / 45+ day aging dashboard with Section 43B(h) disallowance risk alerts and half-yearly MSME-1 report exports.
- [ ] **P5-05 | Effective-Dated Tax, HSN/SAC & TDS/TCS Masters:** Convert GST/HSN/SAC/TDS/TCS rate tables to effective-dated schemas (`effective_from`, `effective_to`) so rate revisions never alter historical vouchers, with automated migration/backfill tests.

---

## Phase 6 — Enterprise Controlling Beyond SAP (Lane D + Lane A)

- [ ] **P6-01 | Multi-Entity, Multi-Branch & Multi-GSTIN Consolidation:** Support multiple GSTINs/branches under one PAN and multi-entity group workspaces with inter-branch stock transfers, GST cross-charge vouchers, automatic inter-company elimination journals, per-GSTIN filing packs, and consolidated Trial Balance, P&L, Balance Sheet, and Cash Flow.
- [ ] **P6-02 | Account Aggregator (AA) Bank Feeds & 30/60/90-Day Cash-Flow Forecast:** Add Sahamati-compliant Account Aggregator adapter interface alongside CSV/OFX imports; match partial settlements, TDS-netted receipts, split invoices, and bank charges as reviewable drafts; build a rolling 30/60/90-day cash-flow forecast combining AR/AP aging, recurring bills, GST/TDS outflow dates, and MSME 45-day deadlines.
- [ ] **P6-03 | Month-End Close Cockpit, Accruals/Deferrals & Fixed Asset Register:** Guided period-close checklist with hard period-locking (and audited CA reopen), automated prepaid-expense/deferred-revenue amortization draft schedules, and a Fixed Asset Register supporting Companies Act (SLM/WDV) and Income Tax Act block-of-assets depreciation mapped to Schedule III.
- [ ] **P6-04 | Dimension Budgets, Variance Waterfalls & Real-Time PO/Expense Guardrails:** Extend Cost & Profit Centre (CPC) controlling with monthly/annual budgets by ledger group, CPC, and project; add configurable soft/hard budget-breach alerts on Purchase Orders and expense vouchers, plus drill-through variance waterfalls down to individual voucher lines.
- [ ] **P6-05 | Maker-Checker Approval Chains & Granular RBAC:** Multi-level approval rules (by voucher type, amount threshold, backdated entry, credit note, or bank payment) with approval inbox, audit logs, and read-only External CA / Statutory Auditor workspace role.

---

## Phase 7 — Smart Capture Hub, Paper-to-Books & Agentic Automations (Lane B)

- [ ] **P7-01 | Dedicated Smart Capture Hub (`/capture`) & Adaptive Barcode/QR Actions:** Build a unified scanning workspace (phone camera with tap-to-focus/torch/zoom, paired phone-to-desktop live scan, USB/Bluetooth HID barcode gun listener, drag-drop PDF/image). Resolve scanned barcodes/SKUs/GST-QR/UPI-QR locally first (`₹0` compute), and rank contextual post-scan actions (Add to Active Bill, Receive GRN, Adjust Stock, Create New Item with AI Autofill, Lookup Ledger/Party) using a `user_action_preferences` habit table (`tenant_id`, `user_id`, `role`, `context_route`, `action_key`, `frequency`, `last_used_at`) so the app adapts to each user automatically.
- [ ] **P7-02 | Paper-to-Books ("Rough Slip / Kachcha Parchi" → Perfect Double-Entry + Auto-Masters):** Let users photograph handwritten slips, rough purchase/sales lists, or printed vendor bills and automatically generate: (a) missing Party/Item/Unit master drafts, (b) 100% balanced `Decimal.js` GST/TDS vouchers via `@coridawn/kernel`, and (c) dual-mode explanations—a **Founder Plain-English Summary Card** plus an expandable **CA Accounting Breakdown** (exact Dr/Cr lines, HSN/SAC, CGST/SGST/IGST split, ITC eligibility)—staged in `ai_staged_changes` for 1-tap approval.
- [ ] **P7-03 | 4-Tier Cost-Optimized AI Router, GCP Offloading & Credit Ledger Enforcement:** Enforce strict tiering (`Tier 0` deterministic → `Tier 1` `gemini-3.5-flash-lite` with `MINIMAL` thinking & prefix caching → `Tier 2` `gemini-4-hydrogen` for handwriting/complex reasoning → `Tier 3` Google Cloud Storage `asia-south1` 90-day lifecycle + Cloud Tasks async queues + Document AI Invoice Parser fallback only on low-confidence tables). Wire atomic `ai_credit_ledger` checks and Cashfree Booster upsell prompts.
- [ ] **P7-04 | No-Code ERP Playbooks & Hinglish Voice-to-Voucher:** Build a `Trigger → Condition → Draft Action` automation engine (e.g., low stock → draft PO; 7 days pre-MSME 45-day cutoff → Owner alert + draft payment batch; Cashfree settlement → draft Receipt) and upgrade real-time Hinglish voice capture so spoken billing commands produce live structured GST drafts.

---

## Phase 8 — Blinkit-Speed Mobile, Local-Cloud Desktop App & Real-Time Sync (Lane C)

- [ ] **P8-01 | Notion/Airtable-Grade Customizable DataGrid Views & Team Presets:** Upgrade all core registers with saved personal/shared views: column visibility, pinning, drag-resize, multi-column sorting, filter pill builders, grouping, density toggles, relational record redirects, and WYSIWYG XLSX/CSV export.
- [ ] **P8-02 | Interactive Drag-and-Drop Role Dashboards & Visual Document Designer:** Build reorderable KPI dashboards (strictly semantic `oklch` tokens + filled Phosphor icons) with starter layouts for Business Owner, Accountant, and CA/CMA, plus a visual Invoice/Document Designer (live PDF preview, UPI QR, bank/terms blocks) and a read-only Self-Serve Client Statement Portal.
- [ ] **P8-03 | Local-Cloud Downloadable Desktop App (Tauri v2):** Package Coridawn as a lightweight (~15 MB) native Windows/macOS Tauri v2 desktop app running both cloud-synced and locally: **embed the local TallyPrime XML connector natively inside the desktop Rust/Node sidecar so `Coridawn-Bridge.exe` is NOT required for desktop app users**, plus local SQLite offline queue, native ESC/POS thermal receipt & barcode label printing, and USB barcode gun hooks.
- [ ] **P8-04 | Blinkit-Speed Mobile App Shell & Real-Time Multi-Device Sync:** Build a native-feel installable PWA + Capacitor/Tauri Mobile shell with bottom navigation (`Home`, `Bill`, **Center Scan FAB**, `Stock/Parties`, `Copilot`), 1-thumb quick billing, and RLS-scoped **Supabase Realtime** + IndexedDB/SQLite offline outbox sync (phone scans appear on desktop in <200ms; offline sales sync cleanly via idempotency keys when back online).

---

## Phase 9 — Connectors & Integrations Ecosystem (Lane E)

- [ ] **P9-01 | Core Connector — Bidirectional TallyPrime Sync (Native Desktop + `Coridawn-Bridge.exe`):** Build unified two-way TallyPrime integration supporting **Pull (Tally → Coridawn)**, **Push (Coridawn → Tally)**, and **Bidirectional Sync** with conflict resolution, selective row drop, AI-assisted ledger/SKU mapping, and automated Trial Balance + Stock Value parity checks. Route automatically over direct local Tally XML (`localhost:9000`) when running in the Tauri local-cloud desktop app, and seamlessly fall back to `Coridawn-Bridge.exe` for browser-only users.
- [ ] **P9-02 | Multi-ERP Migration Hub (BUSY, Vyapaar, Marg, Zoho Books, QuickBooks):** Unify XML/CSV/JSON migration wizards behind a shared staging & parity verification pipeline with one-click staged-batch rollback.
- [ ] **P9-03 | Meta WhatsApp Business Cloud API Connector (Two-Way Commerce & Intake):** Enable 1-click GST invoice & ledger PDF delivery with embedded Cashfree Dynamic UPI QR/Payment Links, automated polite payment/MSME reminders, a conversational WhatsApp assistant (query party balances/stock or voice-draft invoices), and **Forward-to-WhatsApp Bill Intake** (forwarding a vendor bill image/PDF drops an extracted draft straight into Coridawn's Draft Inbox).
- [ ] **P9-04 | Meta Facebook & Instagram Commerce + Marketing Connectors:** Connect Meta Commerce Manager / Instagram Shop / Messenger orders to auto-draft Coridawn Sales Orders & sync inventory stock levels, plus ingest Meta Ads invoices automatically tagged to Marketing Cost Centres.
- [ ] **P9-05 | Team Chat & Workspace Connectors (Slack, Microsoft Teams, Telegram, Discord, Google Workspace & M365):** Ship 1-click chat approval cards for Maker-Checker vouchers/POs/budget alerts, daily Founder P&L/Cash digests, Gmail/Outlook auto-ingestion of vendor PDF bills into the Draft Inbox, and Google Sheets/Drive scheduled report exports.
- [ ] **P9-06 | E-Commerce, Payments, Logistics & Open Webhook/API Platform:** Build pluggable connectors for Shopify, WooCommerce, Amazon/Flipkart/ONDC settlements (auto-reconciling marketplace fees & TCS), Cashfree Auto-Collect/Payouts, Shiprocket/Delhivery shipping & e-Way Bill sync, plus tenant-scoped API keys, signed outbound webhooks, and Zapier/n8n/Make templates.

---

## Phase 10 — Final Production Hardening & Launch Readiness (Lane F + Coordinator)

- [ ] **P10-01 | Full-Stack Security, DPDP & Performance Audit:** Complete OWASP API Top 10 review, verify DPDP Act consent/export/deletion flows, validate zero PII/UUID leaks across UI and logs, and confirm <150ms p95 query performance on 50k vouchers per tenant.
- [ ] **P10-02 | End-to-End Multi-Device & Connector Verification Suite:** Playwright + Tauri + Connector mock E2E covering phone-to-desktop live scan, offline-to-online recovery, bidirectional TallyPrime parity, WhatsApp bill intake, Cashfree webhooks, and 2026/2027 GST exports.
- [ ] **P10-03 | CA/CMA Final Sign-Off & Production Cutover:** Resolve every `UNRESOLVED` item in `docs/ca-signoff.md`, verify `coridawn-website` (`coridawn.com`) pricing/docs alignment, run production migration rehearsal with `scripts/db-migrate-prod.mjs`, and cut production release tag.
