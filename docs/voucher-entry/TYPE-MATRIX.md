# Voucher Type Matrix Across Form Factors (Phase R11)

**Date:** 2026-11-13  
**Status:** `VERIFIED-E2E`  
**Test Suite:** `apps/app/e2e/qa/r11-type-matrix.spec.ts`  
**Results:** **16/16 PASSED** (58.3s against production Next.js build)

---

## 1. Summary Matrix

| #   | Money Event / Voucher Flow       | Flow ID           | Kernel Type   | Statutory / Blueprint Title | Desktop (1366×768)               | Mobile (390×844)                          | Verification Status |
| --- | -------------------------------- | ----------------- | ------------- | --------------------------- | -------------------------------- | ----------------------------------------- | ------------------- |
| 1   | **Sales Invoice**                | `sale`            | `sales`       | TAX INVOICE                 | `PASS` (0 overflow, active post) | `PASS` (touch target >= 44px, sticky bar) | `VERIFIED-E2E`      |
| 2   | **Purchase Bill**                | `purchase`        | `purchase`    | PURCHASE BILL               | `PASS` (0 overflow, active post) | `PASS` (touch target >= 44px, sticky bar) | `VERIFIED-E2E`      |
| 3   | **Credit Note (Sale Return)**    | `sale-return`     | `credit_note` | CREDIT NOTE                 | `PASS` (0 overflow, active post) | `PASS` (touch target >= 44px, sticky bar) | `VERIFIED-E2E`      |
| 4   | **Debit Note (Purchase Return)** | `purchase-return` | `debit_note`  | DEBIT NOTE                  | `PASS` (0 overflow, active post) | `PASS` (touch target >= 44px, sticky bar) | `VERIFIED-E2E`      |
| 5   | **Receipt Voucher (Money In)**   | `money-in`        | `receipt`     | RECEIPT VOUCHER             | `PASS` (0 overflow, active post) | `PASS` (touch target >= 44px, sticky bar) | `VERIFIED-E2E`      |
| 6   | **Payment Voucher (Money Out)**  | `money-out`       | `payment`     | PAYMENT VOUCHER             | `PASS` (0 overflow, active post) | `PASS` (touch target >= 44px, sticky bar) | `VERIFIED-E2E`      |
| 7   | **Journal Voucher (Adjustment)** | `adjustment`      | `journal`     | JOURNAL VOUCHER             | `PASS` (0 overflow, active post) | `PASS` (touch target >= 44px, sticky bar) | `VERIFIED-E2E`      |
| 8   | **Contra Voucher (Transfer)**    | `transfer`        | `contra`      | CONTRA VOUCHER              | `PASS` (0 overflow, active post) | `PASS` (touch target >= 44px, sticky bar) | `VERIFIED-E2E`      |

---

## 2. Route & Mapping Verification

- **URL Aliases:** Updated `NewVoucherPage` router in `apps/app/src/app/(shell)/vouchers/new/page.tsx` to handle all statutory aliases cleanly:
  - `?type=sale` / `?flow=sale` → Sales Invoice
  - `?type=purchase` / `?flow=purchase` → Purchase Bill
  - `?type=credit_note` / `?type=sale-return` / `?flow=sale-return` → Credit Note
  - `?type=debit_note` / `?type=purchase-return` / `?flow=purchase-return` → Debit Note
  - `?type=receipt` / `?type=money-in` / `?flow=money-in` → Receipt Voucher
  - `?type=payment` / `?type=money-out` / `?flow=money-out` → Payment Voucher
  - `?type=journal` / `?type=adjustment` / `?flow=adjustment` → Journal Voucher
  - `?type=contra` / `?type=transfer` / `?flow=transfer` → Contra Voucher
- **Fallback Chooser:** Unrecognized query params gracefully display the "What happened? Pick the event" grid without throwing runtime errors or unhandled exceptions.

---

## 3. Responsive Layout Integrity

- **Desktop (1366×768):**
  - Form and Paper canvas render without page-level horizontal overflow (`assertNoOverflow` verified).
  - Primary Post/Save button in 56px TopBar is immediately reachable and interactable.
  - ReviewPopover and Inspector Rail collapse appropriately to prioritize data entry fields.
- **Mobile (390×844):**
  - MobileStacked layout presents accessible touch targets (all primary inputs and buttons >= 44px).
  - Floating bottom action bar provides direct, persistent access to `Save Draft` and `Post`.
  - Zero lateral horizontal scrolling on narrow viewports.
