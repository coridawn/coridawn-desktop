# Bill-Wise Engine & Sales Order Cycle

Production-grade **Bill-by-Bill ("Against which bill?")** accounting and **Sales Order Cycle** for Indisoftpro.

## Architecture & Guarantees

- **Integer Paise & `decimal.js`**: All bill amounts, allocations, instalments, write-off tolerances, and reconciliation totals are stored and computed in integer paise (`bigint` / `number`) with `decimal.js` for decimal string conversions. Zero floating-point arithmetic.
- **Database Concurrency & RLS**:
  - `bill_references`, `bill_instalments`, `bill_settings`, `bill_audit_log`, `sales_quotation`, `sales_order`, `sales_order_approval`, `stock_reservation`, `delivery_note`, `document_links` all enforce `tenant_id` / `company_id` RLS and grant permissions to `app` / `indisoftpro_app`.
  - Allocation and settlement run inside `withTenantTx` with `SELECT ... FOR UPDATE` row locks on `bill_references` to prevent concurrent double-settlement.
  - Voucher posting (`packages/services/src/transactions/index.ts`) hooks `syncBillWiseForPostedVoucherInTx` on post and `reverseBillAllocationsInTx` on amend/cancel.
- **Sign & Side Rules**:
  - `new_ref` / `opening`: Debtors (`Dr`), Creditors (`Cr`)
  - `against_ref` / `advance`: Opposite sign to settle/create advance credit
  - `on_account`: Unlinked party payment/receipt awaiting knock-off in `/sales/settle` or `/purchases/settle`
- **Reports & Statutory Compliance**:
  - Bill-wise Outstanding & Ageing (`Not due`, `1–30`, `31–60`, `61–90`, `90+` days)
  - MSME Section 43B(h) 45-day payment tracker (`due_in_15`, `overdue_45`, `ok`)
  - Customer Credit Control check (outstanding + open SO exposure vs `credit_limit` and overdue days)
  - Party Statement & Payment Reminder Drafts
- **Sales Order Cycle**:
  - `Quotation` → `Convert to Sales Order` → `Submit` (auto-confirm or multi-step Approval) → `Stock Reservation` → `Partial/Full Delivery Note` (`recordStockMovementInTx`) → `Partial/Full Sales Invoice` → `Advance Receipt` → `Cancellation` (releases active reservations).
- **Tally & Excel Integration**:
  - `packages/services/src/tally/xml-export.ts` emits `<BILLALLOCATIONS.LIST>` (`New Ref`, `Agst Ref`, `Advance`, `On Account`) verifiable by `@indisoftpro/kernel`'s `parseXml` / `extractEntity`.
