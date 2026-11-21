# Golden Numbers & Accounting Invariants

Verified against `--as-of=2026-11-21` and `--seed=20250401`.

## 1. Opening Balance Sheet (`2025-04-01`, `aranya-crafts`)

| Metric                                               | Expected Exact Value                  |
| :--------------------------------------------------- | :------------------------------------ |
| Opening Balance Sheet Total Assets                   | `₹97,80,000.00`                       |
| Opening Balance Sheet Total Equity & Liabilities     | `₹97,80,000.00`                       |
| Opening Stock Valuation (`StockValuation.reconcile`) | `₹26,10,000.00`                       |
| Opening Stock GL Difference                          | `₹0.00` (`isBalanced: true`)          |
| Opening Accounts Receivable (`getReceivables`)       | `₹14,62,000.00` (5 debtors, 7 bills)  |
| Opening Accounts Payable (`getPayables`)             | `₹9,40,000.00` (5 creditors, 5 bills) |
| `Stock opening` Net Balance                          | `₹0.00`                               |

## 2. Continuous Accounting & Inventory Invariants (`asOf=2026-11-21`)

- **Prior FY Close (`2026-03-31`)**: `isBalanced: true` on Trial Balance & Balance Sheet; `period_lock.locked_upto_date = 2026-03-31`.
- **Current FY (`2026-11-21`)**: `isBalanced: true` on Trial Balance & Balance Sheet.
- **Stock-to-GL Reconciliation**: `difference === "0.00"`, `isBalanced === true`.
- **Negative Stock**: `0` item/godown pairs below zero.
- **Cash & Bank**: `Demo Bank - Current A/c 0041` > `0.00` Dr; `Cash` > `0.00` Dr.
- **Audit Hash Chain**: `verifyAuditChain(companyId).valid === true`.

## 3. CPC & Procurement Golden Numbers

- **Monthly `Rent & Utilities (Area)` (`₹60,000.00` by `SQFT` `3000 : 1000 : 500`)**:
  - `Woodworking` (`CC-PROD-WOOD`): `₹40,000.00`
  - `Showroom Operations` (`CC-SLS-SHOW`): `₹13,333.33`
  - `Corporate Sales` (`CC-SLS-CORP`): `₹6,666.67`
- **Completed Months Post-Allocation Sender Pools (`2026-04-01..2026-10-31`)**: `CC-ADM-HR` and `CC-ADM-IT` net within `₹0.01` (`0` paise).
- **Needs Allocation Queue**: `>= 4` unallocated vouchers (`SMP-UNALLOC-1..4`), plus `1` audited reclassification.
- **Digital Marketing (`CC-SLS-DIG`)**: `₹62,000.00` spend vs `₹50,000.00` Nov Revised budget (MD override) + `₹2,40,000.00` (`₹2,83,200.00` incl. GST) open approved PO commitment.
- **Bank Reconciliation**: `4` matched receipt lines + `6` unmatched statement lines.
- **GSTR-2B Reconciliation**: All `4` statuses present (`matched`, `value_mismatch`, `missing_in_books`, `missing_in_2b`).
