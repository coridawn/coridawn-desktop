# Answers to UI / Accounting Requests

## DATA-01: Negative Stock Opening Values from Tally Import

### 1. Root Cause

In TallyPrime XML exports (`<OPENINGVALUE>-879.09</OPENINGVALUE>`, `<OPENINGVALUE>-37883.93</OPENINGVALUE>`), Tally follows a debit-negative sign convention where asset/debit balances in certain reports are output with a leading negative sign. The import engine previously passed `payload.openingValue` through to the database without normalizing debit-negative values or rejecting negative opening quantities.

### 2. Accounting Rule Applied

Per the owner's accountant review:

- A stock item's opening value is `quantity * rate` and is **strictly non-negative**.
- **Case A (Debit-Negative Convention):** If source quantity is positive (`> 0`) and opening value is negative (`< 0`), it is recognized as Tally's debit-negative convention. The engine stores the absolute value (`|value|`) and logs the conversion in the tie-out reconciliation report (`import_reconciliation` with status `matched` and kind `stock opening value convention`).
- **Case B (Negative Opening Stock):** If source quantity is negative (`< 0`), the row is quarantined under `status = 'quarantined'` with reason code `NEGATIVE_OPENING_STOCK` for explicit owner review.
- **Case C (Derived Value/Rate):** If opening value is missing or 0 while quantity and rate are present, opening value is computed as `quantity * rate`. If rate is 0 while quantity and value are present, rate is computed as `value / quantity`.

### 3. Stock Report vs. Trial Balance Stock Ledger Parity

- **Stock Summary Report:** Calculates total inventory valuation as the sum of weighted-average or opening valuation amounts across non-quarantined stock items. With opening values normalized to positive absolute values, the Stock Summary reports positive opening valuation (e.g. `₹879.09` and `₹37,883.93`).
- **Trial Balance Stock-in-Hand Ledger:** The debit balance on the `Stock-in-hand` account represents asset value (debit positive in Indisoftpro).
- **Tie-out Parity:** Because both the stock item master/opening stock and the perpetual inventory ledger `Stock-in-hand` use positive debit balances, `Stock value` on the Stock report equals the `Stock-in-hand` balance in the Trial Balance with **`difference = 0.00`** (`reconcile()` returns `isBalanced: true`).

### 4. Verification & Regression Tests

- **Kernel Golden Test:** `packages/kernel/src/__tests__/stock-opening-debit-negative.test.ts` (exercises `-879.09`, `-37883.93`, and `-5.0000` negative quantity quarantine against real PostgreSQL `hisab_qa`).
- **Browser Regression Spec:** `apps/app/e2e/qa/items.spec.ts` (`DATA-01 regression: stock item opening value displays positive non-negative values in UI`).
