# Coridawn Autonomous Engineering Backlog

Rules for agents:
- Always pick the FIRST unchecked `- [ ]` task whose dependencies are complete.
- Never check off `- [x]` until all acceptance criteria and CI gates pass.
- If a GitHub Issue has label `ca-feedback`, prioritize it ahead of the queue below.

## Phase 0: Baseline Green CI
- [ ] **P0-00 | Repair Existing CI Baseline on `coridawn/integration`:** Audit why commit `c76c0be` failed CI (`pnpm typecheck`, `pnpm lint`, `pnpm test:audit`, `pnpm verify:invariants`, `pnpm verify:schema-drift`, and app builds). Fix root causes without disabling any check or test so `coridawn/integration` starts 100% green.

## Phase 1: Core Accounting, Compliance & Security Hardening
- [ ] **P1-01 | Immutable MCA Audit Trail (Edit Log):** Enforce append-only voucher and master mutation logs (Rule 3(1), Companies (Accounts) Rules, 2014) in `@coridawn/db` + `@coridawn/kernel` with old/new JSON diffs, actor, timestamp, and CA-exportable Audit Log view. Add unit + RLS tests.
- [ ] **P1-02 | Cross-Tenant RLS Penetration Test Suite:** Audit and expand `pnpm verify:rls` (`scripts/verify-rls.ts`) and `@coridawn/db` integration tests (`pnpm test:db`) so every tenant-scoped table proves `FORCE RLS` and Tenant A cannot SELECT/INSERT/UPDATE/DELETE Tenant B rows under the non-`BYPASSRLS` app role.
- [ ] **P1-03 | Double-Entry Zero-Sum & Tax Engine Hardening:** Enforce balanced debit == credit (`Decimal.js`) invariants in `@coridawn/kernel`, plus complete unit test coverage for CGST/SGST/IGST, RCM, Composition, HSN/SAC, TDS (194C/194J/194I/194H), e-Invoice JSON schema, and GSTR-1/2B/3B exports. Flag any unverified notification as `UNRESOLVED` in `docs/ca-signoff.md`.
- [ ] **P1-04 | Auth, Subdomain Sync, RBAC & Cashfree Billing:** Harden Better Auth session handoff across `apps/accounts` and `apps/app`, enforce `Owner` / `Accountant` / `Staff` / `External CA (Read-Audit)` RBAC guards, and implement Cashfree subscription webhooks with idempotency keys + tier config: Launch (₹0, <₹25L turnover), Starter (₹2,499/yr), Growth (₹5,999/yr), Scale/ERP (₹14,999/yr), AI Boosters (₹499/2,500 credits), plus Free CA Partner Portal.

## Phase 2: "Instant FOMO" Demo Seed Pack & Live CA Sandbox
- [ ] **P2-01 | Realistic 18-Month Indian Demo Company Seeder:** Audit and upgrade existing `scripts/demo/cli.ts` (`pnpm demo:seed`, `demo:rebuild`, `demo:verify`, `demo:credentials`, `demo:guide-check`) and `scripts/seed-demo.ts` to generate 3 rich Indian companies with 18 months of daily transactions:
  1. `Apex Precision Distributors Pvt. Ltd.` (₹14.5 Cr B2B Wholesale, multi-godown stock transfers, batches, e-Invoice IRNs, TDS 194C/194J, debtor aging, and 3 intentional GSTR-2B mismatches for live AI detection).
  2. `Kora Craft Studio` (₹2.1 Cr D2C Retail, high-volume POS/UPI billing, credit notes, SKU reorder alerts, margin heatmaps).
  3. `Verma & Co. Advisory` (₹78L Services, monthly retainers, milestone invoices, project P&L, receipt OCR drafts).
- [ ] **P2-02 | Discord-Style Workspace Switcher & Zero-Signup Interactive Demo:** Add instant company switcher rail and a public "Try Live Demo" route that boots a sandboxed session of the 3 seeded companies with hourly QStash reset so prospects and CA/CMA reviewers can test every feature with zero signup friction.

## Phase 3: Playful Founder UX + Tally-Speed CA/Pro Mode
- [ ] **P3-01 | Dual Workspace Mode (`Founder Simple` vs `CA Pro`):** Add a top-bar persistent mode toggle. `Founder Simple` hides debit/credit jargon, exposes natural-language `Cmd/Ctrl+K` quick actions, Kanban receivables/payables, and plain-English KPI widgets. `CA Pro` activates Tally-compatible shortcuts (`F4` Contra, `F5` Payment, `F6` Receipt, `F7` Journal, `F8` Sales, `F9` Purchase), voucher register density, and keyboard-only entry.
- [ ] **P3-02 | Executive Analytics & Drill-Down Financial Statements:** Build responsive ReUI + OKLCH analytics suite (cash runway, GST liability meter, SKU profitability, debtor/creditor aging buckets, godown gross margin) plus Schedule III Balance Sheet, P&L, and Trial Balance with click-through drill-down to source voucher and MCA audit log.
- [ ] **P3-03 | Desktop/Web/Mobile Polish & Responsive Audit:** Ensure 100% responsive layouts across mobile (390px), tablet (768px), and desktop (1440px) for Home, Vouchers, DataGrid, Inventory, and Reports; verify PWA manifest, offline read-cache banner, empty states, skeletons, and inline retries.

## Phase 4: Agentic AI Copilot & Enterprise ERP
- [ ] **P4-01 | Inline AI Field Suggestions & Draft Engine:** Upgrade `@coridawn/ai` so voucher forms suggest HSN/SAC, GST rate, TDS section, ledger mapping, and narration cleanup with confidence badges and one-click Apply (strictly creating DRAFTS, never auto-posting). Add AI Anomaly Scanner catching duplicate bills, GSTR-2B mismatches, and cash-crunch warnings.
- [ ] **P4-02 | ERP Operations (BOM, 3-Way Match & Bank Recon):** Add Bill of Materials & manufacturing journals, Purchase Order → GRN → Purchase Invoice 3-way variance matching, automated CSV/OFX bank statement auto-reconciliation drafts, and Tally Bridge XML import/export verification.
- [ ] **P4-03 | Pre-Launch E2E & Load Hardening:** Full Playwright E2E suite covering auth, onboarding, all 3 demo companies, voucher creation, GST reports, AI draft acceptance, and Cashfree checkout; verify Lighthouse & query-index performance on 50k voucher rows.