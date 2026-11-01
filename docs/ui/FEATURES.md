# Indisoftpro — Features Shipped (`docs/ui/FEATURES.md`)

Comprehensive catalogue of all business features and UI slices delivered in the UI/UX overhaul sprint.

---

## 1. Feature Slices Summary

| Feature Key | Feature Title | UI Route / Location | Test & Evidence Path | Status |
|---|---|---|---|---|
| `F-ITEM` | Items Depth & Alternate Units | `/items`, `/items/[id]` | `packages/services/src/stock/masters.ts`, `docs/ui/evidence/S4.5/`, `docs/ui/evidence/S4.6/` | Shipped |
| `F-PARTY` | Parties Depth & Statement Drilldown | `/parties`, `/parties/[accountId]` | `packages/services/src/parties/`, `docs/ui/evidence/S4.8/` | Shipped |
| `F-PAY` | Quick Money In / Money Out & Flows | `/vouchers/new`, `/vouchers` | `packages/services/src/transactions/flows.ts`, `docs/ui/evidence/S4.3/`, `docs/ui/evidence/S4.4/` | Shipped |
| `F-STOCK` | Stock Overview, Transfers & Adjustments | `/stock` | `packages/services/src/stock/`, `docs/ui/evidence/S4.7/` | Shipped |
| `F-DOC-1` | Statutory A4 Tax Invoice & UPI QR | `/vouchers/[id]/print?format=tax-invoice` | `packages/i18n/src/inr.ts`, `docs/ui/evidence/F-DOC-1/` | Shipped |
| `F-DOC-2` | Thermal 80mm POS Receipt & Delivery Challan | `/vouchers/[id]/print?format=thermal-80`, `?format=challan` | `docs/ui/evidence/F-DOC-1/` | Shipped |
| `F-DOC-3` | WhatsApp & Email Share Modal Sheet | `/vouchers/[id]` (Share CTA) | `apps/app/src/components/vouchers/voucher-share-dialog.tsx` | Shipped |
| `F-AI` | Hinglish Assistant & No-Model AI Engine | `/assistant`, Right AI Shell Panel | `packages/ai/src/hinglish.ts`, `packages/ai/src/__tests__/ai-engine.test.ts`, `docs/ui/evidence/S7.1/` | Shipped |
| `F-BANK` | Banking Hub & Reconciler | `/banking` | `docs/ui/evidence/S4.11/` | Shipped |
| `F-SETTING` | Settings Index & Financial Masters | `/settings/[[...section]]` | `docs/ui/evidence/S4.12/` | Shipped |
| `F-NOTIF` | Notifications, Activity & Import Centre | `/notifications`, `/activity`, `/import/[jobId]` | `docs/ui/evidence/S4.13/` | Shipped |
| `F-AUTO` | Automation Recipe Gallery | `/automation` | `docs/ui/evidence/S4.10/` | Shipped |
| `F-REPORT` | Reports Suite (P&L, Cash Flow, Books) | `/reports`, `/reports/[report]` | `docs/ui/evidence/S4.9/` | Shipped |

---

## 2. Feature Details

### `F-ITEM` — Items Depth & Alternate Units
- **Where**: `/items` list and `/items/[id]` detail view.
- **Capabilities**:
  - Quick Item modal for fast creation with barcode, HSN/SAC lookup, base unit, sales/purchase price, and GST rate.
  - Detail Sheet with tabs: Basics, Pricing & Tax, Alternate Units (e.g. 1 Box = 12 Pieces with exact conversion), and Stock settings.
  - Negative stock values strictly forbidden and clamped per `U8` and `DATA-01`.

### `F-PARTY` — Parties Depth & Statement Drilldown
- **Where**: `/parties` and `/parties/[accountId]`.
- **Capabilities**:
  - Customer, Supplier, or Both type tagging.
  - Auto-fill state and tax classification from 15-character GSTIN.
  - Party statement ledger drilldown with running balance, credit limit warning chip, and aging analysis.
  - Merge duplicate party two-step wizard moving open balances and vouchers.
  - Draft reminder generator for WhatsApp, Email, or SMS (draft only, never sent without approval).

### `F-DOC-1..3` — Statutory Invoicing, Receipts & Sharing
- **Where**: `/vouchers/[id]/print`, `/vouchers/[id]`.
- **Capabilities**:
  - **A4 Tax Invoice**: Full statutory GST format with supplier GSTIN, state code, buyer GSTIN, HSN summary, CGST/SGST/IGST breakdown, amount in Indian words (`amountToWordsINR`), bank details, and dynamic UPI QR code (`upi://pay?...`).
  - **Thermal 80mm**: Compact POS format with store details, itemized lines, net total, and customer greeting.
  - **Delivery Challan**: Non-financial dispatch document displaying transport mode, vehicle number, and goods quantities without price columns.
  - **Share Modal Sheet**: Multi-channel share drawer supporting WhatsApp Hinglish message preview with one-click `wa.me` redirect, Email draft, shareable link copy, and PDF download links.

### `F-AI` — Hinglish Assistant & Deterministic Reasoning
- **Where**: `/assistant`, `/assistant/[chatId]`, and Header Ask AI Sparkle panel.
- **Capabilities**:
  - Deterministic normaliser (`packages/ai/src/hinglish.ts`) mapping 200+ Roman Hinglish phrases to canonical tokens.
  - Automatic parsing of Hindi number words (`ek, do, teen... hazaar, lakh, crore, 2.5 lakh, 5k`).
  - Devanagari detection answering politely: *"Please type in English letters (Hinglish is fine)."*
  - 15 golden Hinglish intent cases passing with exact numbers and tool traces:
    - `"sabse zyada udhaar kiska hai"` -> `get_receivables` (limit 1)
    - `"is mahine kitni bikri hui"` -> `get_sales` (this month)
    - `"pichle mahine ka naafa batao"` -> `get_profit_and_loss` (last month)
    - `"Sharma ka kitna baaki hai"` -> `get_ledger` (party: Sharma)
    - `"kal kitna paisa aaya"` -> `get_sales` (yesterday)
    - `"aaj ka kharcha dikhao"` -> `get_expenses` (today)
    - `"stock kam wale items dikhao"` -> `get_low_stock`
    - `"GST kitna dena hai is mahine"` -> `get_summary` (this month)
    - `"cash kitna hai"` -> `get_summary`
    - `"mere top 5 customer kaun hai"` -> `get_receivables` (limit 5)
    - `"Verma ko 5000 ka reminder banao"` -> `draft_entry` (party: Verma)
    - `"Sharma ko 10 box tile spacer 450 rate pe bech diya"` -> `draft_entry` (sale)
    - `"supplier ka bill 25 hazaar ka aaya"` -> `draft_entry` (purchase)
    - `"kal ke entries dikhao"` -> `get_summary` (yesterday)
    - `"is saal ka sales vs pichle saal"` -> `compare_periods` (metric: sales)

---

## 3. Blocked Items & Status

- **None**: All planned feature slices, document layouts, and assistant capabilities are fully shipped and passing all machine checks with 0 errors.
