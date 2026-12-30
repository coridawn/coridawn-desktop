# Phase 1.2 -> Neon UI Handoff (Inventory <-> GL & Stock Recon Banner)

Scope: Backend domain, accounting postings, DB views/migrations, and recon contracts for Phase 1.2 are complete in `@coridawn/contracts`, `@coridawn/db`, `@coridawn/kernel`, `@coridawn/importers`, and `@coridawn/services`. No UI files were redesigned beyond wiring the Stock page recon banner to `view.reconcile` per scope boundary.

## 1. Stock Page Recon Banner (`apps/app/src/modules/stock/stock-screen.tsx`)

`view.reconcile` (`StockReconcile` from `@coridawn/services`) now returns:

```ts
export interface StockLedgerReconcileLine {
  accountId: string;
  accountName: string;
  subledger: Money;
  gl: Money;
  diff: Money;
  isBalanced: boolean;
}

export interface StockReconcile {
  asOf: IsoDate;
  stockValue: Money;
  ledgerBalance: Money;
  difference: Money;
  isBalanced: boolean;
  perLedger?: StockLedgerReconcileLine[];
}
```

### UI Requirements for Neon:

1. Render the recon banner directly from `view.reconcile` (`v_stock_gl_recon` parity) and format all currency figures via `<Money value={...} tabular />` (`D12`).
2. When `view.reconcile.perLedger` contains > 1 mapped `stock_in_hand` account (per-item / per-group mappings), add a collapsible breakdown table or popover showing `accountName | subledger | gl | diff | status`.
3. Never display hardcoded text `"differs from books"` without displaying the exact `<Money value={view.reconcile.difference} tabular />` and offering an explanation/CTA linking to `backfill:stock-gl` or pending-period review.
4. Surface company `inventoryAccountingMode` (`perpetual` vs `periodic`) in Stock Settings (`valuation.setInventoryAccountingMode`), plus item/group ledger overrides (`stock_account_id`, `cogs_account_id`, `adjustment_account_id`, `ppv_account_id`, `grir_account_id`) cleanly using ReUI Select/Combobox primitives.

## 2. Low-Stock vs Out-of-Stock Consistency (`D4`)

All stock status checks share `classifyStockStatus` from `@coridawn/contracts`:

- **Out of stock (`isOutOfStock`)**: `quantity <= 0`
- **Low stock (`isLowStock`)**: `reorderLevel > 0` AND `0 < quantity <= reorderLevel`
- **Needs reorder (`needsReorder`)**: `reorderLevel > 0` AND `quantity <= reorderLevel` (covers both out-of-stock and low-stock items when raising PO suggestions).

Items page (`item-predicates.ts`) and Stock page (`StockValuation.listStockValues`, `getLowStock`) now return exact `isLowStock` and `isOutOfStock` booleans. Ensure Neon aligns the Out-of-Stock KPI card on `stock-screen.tsx` to `view.levels` / `stockValues.filter((r) => r.isOutOfStock)` rather than `items.length - inStockCount` so both Items and Stock screens report identical counts.

## 3. Home / Dashboard Books Health Widget

When rendering Home / Dashboard Books Health cards (`packages/services/src/report-queries.ts` -> `getBalanceSheet` / `getDashboardSummary`), read stock assets exclusively from mapped `stock_in_hand` GL ledgers (which match subledger when `view.reconcile.isBalanced === true`) and surface `view.reconcile.isBalanced` + `view.reconcile.difference` as the Inventory-Books Health badge. Closing stock must never use manual override inputs (`DEC-02` / Phase 1.2).

## 4. Rate Display (`DEC-03`)

Database columns `stock_item.opening_rate`, `stock_opening.rate`, and `stock_movement.rate` are widened to `numeric(18, 6)`. `StockValuation.getLevels()` returns `valuationRate` computed to up to 6dp (minimum 2dp) so `qty * valuationRate` reproduces book value to the exact paisa (`KNOWN_DEFECT_D2_services`). Format unit cost columns in the UI with minimum 4dp display (`DEC-03`) using a tabular monospaced numeric component.
