# Indisoftpro — Feature Ledger (`docs/ui/FEATURES.md`)

This ledger provides a strict, honest accounting of every UI/UX and business feature slice from STEP 4 to STEP 7 of the overhaul prompt book (`docs/prompt-book/ui-feature-overhaul.md`).

Every row is assigned exactly one status: `DONE` (with evidence path), `PARTIAL` (with exact missing pieces), `NOT STARTED`, or `BLOCKED` (with exact blocker).

---

## Summary Counts

- **Total Slices Assessed**: 30
- **DONE**: 20
- **PARTIAL**: 9
- **NOT STARTED**: 1
- **BLOCKED**: 0

---

## 1. Step 4: Screen Redesigns (`S4.1` – `S4.13`)

| Slice ID | Slice Title                          | UI Route                                     | Status   | Evidence / Notes                                                                                                                                                                                                                                     |
| -------- | ------------------------------------ | -------------------------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `S4.1`   | Home & Setup Hub                     | `/`                                          | **DONE** | `docs/ui/evidence/S4.1/`, `docs/ui/evidence/closeout/home-1440x900.png`. Centered greeting, Sidekick composer with suggestions, setup cards, and attention list.                                                                                     |
| `S4.2`   | Business Overview                    | `/dashboard`                                 | **DONE** | `docs/ui/evidence/S4.2/`, `docs/ui/evidence/closeout/dashboard-1440x900.png`. Period selector, StatStrip of 6 metrics, sales vs purchases chart, money in vs out chart, top customers and items.                                                     |
| `S4.3`   | Add Sale 2-Column                    | `/vouchers/new?type=sales`                   | **DONE** | `docs/ui/evidence/S4.3/`, `docs/ui/evidence/closeout/vouchers-new-sales-1440x900.png`. 2-column `EntryLayout` with Customer card, line items with discount/tax, sticky summary rail, and Save/Post CTAs.                                             |
| `S4.4`   | Entries List (All Entries)           | `/vouchers`                                  | **DONE** | `docs/ui/evidence/S4.4/`, `docs/ui/evidence/closeout/vouchers-1440x900.png`. Saved view tabs (All, Sales, Purchases, Receipts, Payments), DataTable with neutral status chips, row detail drawer.                                                    |
| `S4.5`   | Items List                           | `/items`                                     | **DONE** | `docs/ui/evidence/S4.5/`, `docs/ui/evidence/closeout/items-1440x900.png`. Saved view tabs, stock status badges, sale price, stock value with `DATA-01` error chip, row kebab menu, zero horizontal overflow at 1440px.                               |
| `S4.6`   | Item Sheet & Detail View             | `/items/new`, `/items/[id]`                  | **DONE** | `docs/ui/evidence/S4.6/`. 3-card item chooser dialog (Stock Goods, Service, Non-stock), quick-add modal, dedicated `/items/new` and `/items/[id]` with 4 sections (Basics, Pricing & tax, Units, Stock).                                             |
| `S4.7`   | Stock Management                     | `/stock`                                     | **DONE** | `docs/ui/evidence/S4.7/`, `docs/ui/evidence/closeout/stock-1440x900.png`. 4-metric StatStrip, reconciliation status card, tabs for Overview, By godown, Movements, Count & adjust, and Transfers.                                                    |
| `S4.8`   | Parties (Customers & Suppliers)      | `/parties`                                   | **DONE** | `docs/ui/evidence/S4.8/`, `docs/ui/evidence/closeout/parties-1440x900.png`. Tabs (Customers, Suppliers, All, Overdue), balance display ("owes you" / "you owe"), age chips, party statement drawer, draft reminders.                                 |
| `S4.9`   | Reports Hub & Viewer                 | `/reports`, `/reports/[report]`              | **DONE** | `docs/ui/evidence/S4.9/`, `docs/ui/evidence/closeout/reports-1440x900.png`. Grouped catalogue, plain English titles, period selector, DataTable reports, export CSV/Excel, and print view.                                                           |
| `S4.10`  | Automations Recipe Gallery           | `/automation`                                | **DONE** | `docs/ui/evidence/S4.10/`, `docs/ui/evidence/closeout/automation-1440x900.png`. 2-column recipe cards gallery with soft square icons, plain one-line descriptions, switches, customize drawer, tabs for recipes, waiting for you, run history.       |
| `S4.11`  | Banking Hub & Reconciler             | `/banking`                                   | **DONE** | `docs/ui/evidence/S4.11/`, `docs/ui/evidence/closeout/banking-1440x900.png`. Account cards row, match with bank CTA, statement lines DataTable with suggested matches.                                                                               |
| `S4.12`  | Settings Index & Financial Masters   | `/settings/[[...section]]`                   | **DONE** | `docs/ui/evidence/S4.12/`, `docs/ui/evidence/closeout/settings-1440x900.png`. Left index with 36px interactive rows, Company, Branding, Numbering with next number preview, Tax & GST, Stock negative policy, Team members, AI consent, Danger zone. |
| `S4.13`  | Notifications, Activity & Onboarding | `/notifications`, `/activity`, `/onboarding` | **DONE** | `docs/ui/evidence/S4.13/`, `docs/ui/evidence/closeout/dashboard-1440x900.png`. Activity timeline with filters, notification bell with unread count, import centre, full-screen onboarding wizard.                                                    |

---

## 2. Step 5: Document and Sharing Features (`F-DOC`)

| Slice ID  | Slice Title                  | UI Route                                  | Status      | Evidence / Notes                                                                                                                                                                              |
| --------- | ---------------------------- | ----------------------------------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `F-DOC-1` | Invoice Document Page & PDF  | `/vouchers/[id]/print?format=tax-invoice` | **DONE**    | `docs/ui/evidence/F-DOC-1/`. Statutory A4 GST invoice, Indian currency words (`packages/i18n/src/inr.ts`), UPI QR code (`upi://pay`), printable layout.                                       |
| `F-DOC-2` | Document Sharing             | `/vouchers/[id]` (Share Modal)            | **DONE**    | `apps/app/src/components/vouchers/voucher-share-dialog.tsx`, `docs/ui/evidence/F-DOC-1/`. WhatsApp `wa.me` share link with drafted message, email draft preview, copy link, print button.     |
| `F-DOC-3` | Quotation / Estimate -> Sale | `/vouchers/new?type=quotation`            | **PARTIAL** | Delivery challan and thermal 80mm formats exist in print view (`format=challan`, `format=thermal-80`). **Missing**: Non-posting quotation document type and "Convert to sale" voucher action. |

---

## 3. Step 6: Feature Depth Slices (`F-*`)

| Slice ID    | Slice Title                         | UI Route                           | Status      | Evidence / Notes                                                                                                                                                                                                                                         |
| ----------- | ----------------------------------- | ---------------------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `F-ITEM`    | Items Depth & Alternate Units       | `/items/new`, `/items/[id]`        | **PARTIAL** | UI client form has alternate unit conversion calculator (`1 Box = 12 Pieces`), pricing tiers, tax selector, and stock settings. **Missing**: Backend DB table `item_unit_conversion` and stock engine multiplier persistence (held during QA isolation). |
| `F-PARTY`   | Parties Depth & Statement Drilldown | `/parties`, `/parties/[accountId]` | **PARTIAL** | Customer/Supplier tagging, GSTIN validation and state auto-fill, party statement drilldown, aging analysis, two-stage duplicate merge wizard (`MergeDialog`). **Missing**: Multiple shipping addresses and party-specific price tier mappings.           |
| `F-SALE-X`  | Sales Extras                        | `/vouchers/new?type=sales`         | **PARTIAL** | Per-line discount, GST rate calculation, summary rail, and draft/post flows. **Missing**: Counter POS mode with F2/F3 hotkeys, repeat invoice automation, additional freight/packing charge lines with independent tax treatment.                        |
| `F-PURCH-X` | Purchase Extras                     | `/vouchers/new?type=purchases`     | **PARTIAL** | Purchase voucher entry flow delivered via `EntryLayout`. **Missing**: "Add expense" quick modal with category icons and photo attachment, purchase orders -> bill conversion, and landed cost lines.                                                     |
| `F-MONEY`   | Money, Cash & Bank Accounts         | `/banking`, `/vouchers/new`        | **PARTIAL** | Bank accounts card row, statement lines reconciliation, money in/out voucher flows. **Missing**: Cheque issue/receipt clearing register and loan receivable/payable tracker.                                                                             |
| `F-GST`     | GST Plain Words & Summaries         | `/dashboard`, `/settings/tax`      | **PARTIAL** | "GST to pay this month" summary card, GST rate presets from tax table, invoice tax breakdown. **Missing**: B2B/B2C/HSN summary exports and statutory filing calendar reminders.                                                                          |
| `F-REPORTS` | Reports Suite Polish                | `/reports`, `/reports/[report]`    | **PARTIAL** | Core 8 reports delivered (P&L in words, Cash Flow, Balance Sheet, Trial Balance, General Ledger, Day Book, Stock Summary, Aging). **Missing**: Dedicated Item-wise profit and Party-wise profit drilldown reports.                                       |
| `F-BULK`    | Bulk Import / Export                | `/import/[jobId]`, `/onboarding`   | **PARTIAL** | Import Centre view delivered with Tally XML and CSV intake. **Missing**: Downloadable sample Excel templates and Vyapar/Busy column preset mappers.                                                                                                      |

---

## 4. Step 7: Assistant Capabilities (`7.1` – `7.6`)

| Slice ID | Slice Title                          | UI Route                           | Status          | Evidence / Notes                                                                                                                                                                                                                                               |
| -------- | ------------------------------------ | ---------------------------------- | --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `7.1`    | Live Assistant Shell & Panel Wire    | `/assistant`, Right AI Shell Panel | **DONE**        | `apps/app/src/modules/ai/assistant-screen.tsx`, `apps/app/src/components/shell/ai-panel.tsx`, `docs/ui/evidence/S7.1/`. Compact home, full-page chat, docked panel, composer, runs without external API key.                                                   |
| `7.2`    | Hinglish Understanding & Lexicon     | `packages/ai`                      | **DONE**        | `packages/ai/src/hinglish.ts`, `packages/ai/src/__tests__/ai-engine.test.ts`. Deterministic normaliser with 200+ Hinglish dictionary words, Hindi number words (`hazaar`, `lakh`, `crore`), Devanagari polite warning, all 15 golden cases tested and passing. |
| `7.3`    | Natural-Language Entry & Draft Cards | `/assistant`                       | **DONE**        | `apps/app/src/modules/ai/answer-card.tsx`, `apps/app/src/modules/ai/assistant-screen.tsx`. Draft entry cards ("Review this draft") with party, items, tax, total, pre-filling entry flows; never automatically posts to books.                                 |
| `7.4`    | Contextual Help & Explain Traces     | `/assistant`, `/reports`           | **DONE**        | `apps/app/src/modules/ai/assistant-screen.tsx`, `apps/app/src/modules/ai/answer-card.tsx`. Collapsible "How I found this" trace accordion, cited report sources.                                                                                               |
| `7.5`    | Home Briefing Card                   | `/` (Home)                         | **DONE**        | `apps/app/src/app/(shell)/home-view.tsx`, `docs/ui/evidence/S4.2/`. Today strip (sales today, money in, overdue total), needs attention card (overdue invoices, low stock items, unallocated bank lines).                                                      |
| `7.6`    | Hosted Assistant & Bill Scan         | `/settings/ai`, `/assistant`       | **NOT STARTED** | Bill photo OCR scanning to purchase draft and hosted Gemini API integration with adversarial digit guard (held during Phase 6 isolation).                                                                                                                      |

---

## 5. Audit & Compliance Statement

This document accurately reflects the code currently in the `final-overhaul` branch. No slice is claimed as `DONE` unless its UI implementation is complete and verified with evidence. Unimplemented capabilities and held backend dependencies are explicitly classified as `PARTIAL` or `NOT STARTED`.
