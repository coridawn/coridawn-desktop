# Bill-Wise Engine & Sales Order Cycle — Codebase Discovery

> **Sales Order status**: There is currently **no `sales_order` table, voucher type, service, or route** in the codebase (`VOUCHER_TYPES` in `packages/kernel/src/client.ts` & `packages/kernel/src/index.ts` covers `sales`, `purchase`, `receipt`, `payment`, `journal`, `contra`, `credit_note`, `debit_note`, `delivery_note`, `receipt_note`, `purchase_order`, `memorandum`). Only `docs/product-navigation-map.md` mentions `Sales Order` as a planned label.

---

## 1. Existing Bill-Allocation / Credit-Period / Due-Date Schema, Services & UI

- **`packages/db/src/schema/kernel.ts`**:
  - `account`: `billWiseEnabled`, `creditPeriodDays`, `creditLimit`, `openingBalance`, `openingBalanceType`, `msmeNumber`, `msmeCategory`, `defaultCostCentreId`, `defaultProfitCentreId`.
  - `voucher`: `purchaseOrderId`, `grnId`, `creditDays`, `dueDate`, `dueDateSource` (`'master'|'po'|'bill'|'manual'|'migrated'`).
- **`packages/db/src/schema/inventory.ts`**:
  - `accountOpeningBill` (`account_opening_bill`): `accountId`, `billName`, `billType`, `amount`, `balanceType` (`'Dr'|'Cr'`), `dueDate`, `creditPeriodDays`.
  - `billAllocation` (`bill_allocation`): `voucherId`, `voucherLineId`, `accountId`, `billName`, `billType` (`'new_ref'|'against_ref'|'advance'|'on_account'`), `amount`, `dueDate`, `creditPeriodDays`.
- **`packages/db/src/schema/procurement.ts`**:
  - `purchaseOrder` (`purchase_order`): `paymentTerms`, `creditDays`.
- **`packages/db/migrations/202611200120_v11_phase4-credit-due-date.sql`**:
  - Adds `purchase_order.credit_days`, `voucher.(credit_days, due_date, due_date_source)`, `bill_allocation.credit_days`, and backfills existing rows.
- **`packages/contracts/src/credit-terms.ts`**:
  - `DueDateSource`, `PAYMENT_TERM_PRESETS`, `parsePaymentTermsToDays`, `formatCreditDaysToTerms`, `addDaysIso`, `diffDaysIso`, `describeDueStatus`, `resolveCreditPeriodAndDueDate` (`manualDueDate > billCreditDays > poCreditDays > partyCreditDays > 0`).
- **`packages/contracts/src/voucher-visibility.ts`**:
  - `VOUCHER_SECTION_VISIBILITY` & `getVoucherSectionVisibility`: `billAllocations: true` for `sales`, `purchase`, `credit_note`, `debit_note`, `receipt`, `payment`; `false` for `journal` and `contra`.
- **`packages/services/src/transactions/index.ts`**:
  - `listOpenBills`, `assertAllocationsCovered`, `executePostInTx` (resolves `voucherNumber` placeholder `"__AUTO_VOUCHER_NO__"`, resolves credit days/due date from PO/party, supports inline `paid_full` / `partly_paid` auto-settlement).
- **`packages/services/src/report-queries.ts`**:
  - `loadOpenBills`: Unions `bill_allocation` (`new_ref` / `against_ref`) and `account_opening_bill`.
- **Posted voucher read-only block**:
  - `apps/app/src/app/(shell)/vouchers/[id]/page.tsx` & `voucher-detail-client.tsx`: Under "Account postings", renders `"Bill allocations"` showing `billType`, `billName`, `Bill date`, `Credit`, `Due`, `describeDueStatus` `<Badge>`, and `amount`.
- **Entry flow & forms**:
  - `apps/app/src/lib/procurement/autofill.ts` (`autofillSupplierTerms`)
  - `apps/app/src/modules/transactions/entry-flow-form.tsx`
  - `apps/app/src/modules/transactions/components/entry-flow/sections/party-section.tsx` & `payment-section.tsx` (`allocateOldestFirst`)
  - `apps/app/src/modules/transactions/components/entry-flow/v3/paper/DetailsGrid.tsx` & `AccountingImpactSheet.tsx`
  - `apps/app/src/components/vouchers/bill-allocation-modal.tsx` & `voucher-entry-form.tsx`

## 2. Party, Ledger, Account-Group & Opening Balances

- **`packages/db/src/schema/kernel.ts`**: `account_group`, `account` (`isParty`, `partyType`: `'debtor'|'creditor'`), `account_balance`. (`party.ts` tables stay unused; parties live on `account`.)
- **`packages/services/src/parties/index.ts`**: `createPartyService` (`listParties`, `getParty`, `createParty`, `updateParty`, `mergeParties`, `previewParties`, `importParties`, `createReminderDraft`, `listReminderDrafts`). Does not create/edit `account_opening_bill` rows yet.
- **`packages/services/src/accounts/index.ts`**: `setLedgerOpeningBalance` (rejects `is_party = true`), `createLedger`, `updateLedger`, `rebuildLedgerBalance`.
- **UI**: `apps/app/src/modules/parties/parties-screen.tsx`, `party-profile.tsx`, `apps/app/src/modules/accounts/accounts-screen.tsx`, `flat-ledger-grid.tsx`.

## 3. Kernel Posting Engine & Flow Postings

- **`packages/kernel/src/client.ts` & `packages/kernel/src/index.ts`**:
  - `createDraftVoucher`, `updateDraftVoucher`, `postVoucher` (Dr = Cr, period lock, `getNextVoucherNumber`, `account_balance`), `createAndPostVoucher`, `reverseVoucher` (note: does not reverse `bill_allocation`), `amendVoucher`, `verifyBooksHealth`, `reconcileAccountBalances`.
- **`packages/services/src/transactions/flows.ts`**: `ENTRY_FLOWS`, `POSTING_LEDGER_MAP`, `buildFlowLines`:
  - `sale` (`sales`), `purchase` (`purchase`), `sale-return` (`credit_note`), `purchase-return` (`debit_note`), `money-in` (`receipt`), `money-out` (`payment`), `adjustment` (`journal`).

## 4. PO -> GRN -> Bill Chain, Approvals & Stock/COGS

- **`packages/db/src/schema/procurement.ts`**: `purchase_order`, `purchase_order_line`, `goods_receipt_note`, `grn_line`, `grn_purchase_order`, `purchase_bill_match`, `po_release_strategy*`, `purchase_order_approval*`.
- **`packages/services/src/procurement/index.ts` & `release-strategy.ts`**: `createPurchaseOrder`, `createGrn`, `listBillableProcurementSources`, `evaluateThreeWayMatchInTx`, `finalizePurchaseBillProcurementInTx`, `submitPoForApproval`, `actOnPoApproval`.
- **`packages/services/src/stock/valuation.ts` & `postings.ts`**: Moving weighted average per item & godown, `recordStockMovementInTx` (`Dr Cost of goods sold / Cr Stock-in-hand`), `resolveCompanyGodownPolicy`.
- **UI**: `apps/app/src/modules/procurement/purchase-order-editor.tsx`, `grn-editor.tsx`, `purchase-bill-match-panel.tsx`, `po-release-strategy-builder.tsx`.

## 5. Tally, Bank Reconciliation, Reports & Automations

- **Tally**: `packages/kernel/src/migration/tally.ts` (`mapLedgerOpeningBills`, `mapBillAllocations`), `commit.ts`, `packages/services/src/tally/xml-export.ts` (`exportFullTallyXml`).
- **Bank**: `packages/db/src/schema/bank.ts`, `packages/services/src/bank/index.ts` (`suggest`, `confirmMatch`), `apps/app/src/modules/bank/bank-screen.tsx`.
- **Reports**: `packages/contracts/src/engines.ts` (`AgeingBucket`, `OutstandingRow` with `msmeStatus`), `packages/services/src/report-queries.ts` (`loadOpenBills`, `loadPartyAgeingSummary`, `outstandingReport`), `packages/services/src/reports/registers.ts`, `apps/app/src/lib/report-catalogue.ts`.
- **Reminders / Notifications / Automations**: `packages/db/src/schema/automation.ts`, `packages/services/src/reminders/index.ts`, `packages/services/src/automation/index.ts`, `packages/services/src/notifications/index.ts`.

## 6. Entitlements, Permissions, Nav, Palette, Starred, Home, Demo, DataGrid

- **Entitlements**: `packages/config/src/plans.ts` (`PlanFeatureKey`), `packages/services/src/billing/entitlements.ts`.
- **RBAC**: `packages/services/src/security/rbac.ts`, `apps/app/src/lib/tenant-context.ts`.
- **Nav & Palette & Starred**: `apps/app/src/config/nav-manifest.ts`, `navigation.ts`, `docs/product-navigation-map.md`, `apps/app/src/components/shell/command-palette.tsx`, `packages/services/src/nav-favorites.ts`.
- **Home Canvas**: `packages/services/src/dashboard/types.ts`, `apps/app/src/lib/dashboard-data.ts`, `apps/app/src/app/(shell)/home-view.tsx`, `apps/app/src/components/home-canvas/home-canvas-workspace.tsx`.
- **Demo Seeder**: `scripts/demo/cli.ts`, `scripts/demo/showcase/foundation.ts`, `simulator.ts`, `cpc-layer.ts`.
- **DataGrid**: `apps/app/src/components/patterns/record-data-grid.tsx`.
