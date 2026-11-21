# Aranya Crafts & Gifting — Presenter Demo Guide

Target Company: **Aranya Crafts & Gifting Private Limited** (`aranya-crafts`)
Companion Starter: **Sharma Tiffin & Catering (Demo)** (`sharma-tiffin`)
Default Anchor: `--as-of=2026-11-21`

## 1. Pre-Demo Setup

```powershell
pnpm demo:rebuild -- --company=all --as-of=2026-11-21
pnpm demo:verify -- --company=showcase --as-of=2026-11-21
```

In development (`NODE_ENV !== "production"` and `NEXT_PUBLIC_ENABLE_DEMO_SWITCHER=true`), use the **Switch persona** popover in the top-right header to jump between all 8 personas without signing out.

## 2. 10-Minute Executive Walkthrough (Arjun Mehta — Owner)

1. **Home (`/`)**: Show KPI cards, bank & cash balances, receivables/payables, and the dismissible **Demo** badge.
2. **Sales Invoices (`/sales`)**: Filter by B2B, SEZ (`Vanguard Global SEZ`), and Walk-in Counter sales; open an invoice to show the custom Aranya Crafts SVG logo, e-Invoice IRN (`MOCK`), and e-Way bill.
3. **Purchase Orders (`/purchases/orders`)**: Show all 4 release slabs and lifecycle states (`Draft`, `Pending L1`, `Pending L2`, `Approved`, `Partially Received`, `Cancelled`).
4. **Cost & Profit Centres (`/accounting/cost-centres`, `/accounting/profit-centres`)**: Show the 3-level department hierarchy, 5 project centres, and channel-wise Profit Centres.
5. **Budgets (`/accounting/budgets`)**: Open `FY Department Operating Budget (Rev 1)` -> highlight **Digital Marketing (`CC-SLS-DIG`)** breach (`₹62,000` vs `₹50,000` cap with MD override) + `₹2,40,000` open PO commitment.
6. **Indi AI (`Ctrl+J`)**: Run Prompt #1 or #4 from [INDI-PROMPTS.md](./INDI-PROMPTS.md).

## 3. Accountant & GST Deep-Dive (Priya Nair — Senior Accountant)

1. **Needs Allocation Queue (`/reports/needs-allocation`)**: Show the 4 unallocated `Sample Courier & Misc Expense` entries (`SMP-UNALLOC-1..4`), plus the audited reclassification trail.
2. **Cost Allocation Cycles (`/accounting/cost-allocation`)**: Inspect `Rent & Utilities (Area)` (`3000:1000:500` Sq Ft -> `₹40,000.00 / ₹13,333.33 / ₹6,666.67`) and confirm `CC-ADM-HR` & `CC-ADM-IT` net to `₹0.00` for completed months (`Apr–Oct`).
3. **Banking (`/banking`)**: Show `Demo Bank - Current A/c 0041` with matched receipts and the 6 unmatched lines ready for interactive reconciliation.
4. **GST & GSTR-2B (`/gst`, `/gst/e-invoices`)**: Inspect `Matched`, `Value Mismatch`, `Missing in Books`, and `Missing in 2B` rows.
5. **Import Pack (`/accounting/imports`)**: Upload any file from `demo/import-pack/` to demonstrate row-level validation & quarantine on the 1 intentional error row.

## 4. Subtree RBAC & Audit Walkthrough

- Switch to **Devendra Sharma** (`prod_head`) -> open `/accounting/cost-centres` and `/reports/cc-summary` -> only the **11 `CC-PROD*` Production centres** are visible.
- Switch to **CA Rajesh Gupta** (`ca_auditor`) -> open `/reports/trial-balance`, `/reports/balance-sheet`, and `/activity` (verify intact audit hash chain & `PO_SOD_SELF_APPROVAL_BLOCKED`).

## 5. Simple Mode Comparison

Switch company to **Sharma Tiffin & Catering (Demo)** (`sharma-tiffin`) to show clean composition-GST books without CPC or multi-godown complexity.
