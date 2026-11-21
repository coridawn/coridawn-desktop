# ReUI DataGrid Audit (`docs/ux/GRID-AUDIT.md`)

**Date**: 2026-11-21
**Branch**: `launch/p4-grids-filters-ids`

## ReUI Composition Plan

1. **Surface**: Operational
2. **Archetype**: Table-backed management / Frame stack
3. **Container family**: FramePanel + ReUI `DataGridContainer` (`RECORD_TABLE_LAYOUT` dense tokens)
4. **Density**: Dense (`dense: true`, `size="sm"` on controls)
5. **Regions**: Page Header -> Toolbar / Filters -> `DataGrid` (`DataGridHeader`, sortable `DataGridColumnHeader`, `DataGridTable`, `DataGridPagination`) -> Detail Sheet / Dialogs
6. **States**: Loading (`isLoading` / `Skeleton`), Empty (`Empty` / `EmptyState` / `emptyMessage`), Error (`Alert` with Retry)
7. **Motion**: None beyond installed ReUI primitives (`transition-colors` on hover/row interaction)

---

## Application Grid & Table Inventory

### Operational Indexes, Registers & Summaries — ReUI `DataGrid`

| Route / Component                                                                             | View / Purpose                                                                                     | Status                 |
| --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ---------------------- |
| `apps/app/src/app/(shell)/billing/plans/plans-client.tsx`                                     | Plans Feature Comparison Matrix                                                                    | PASS (ReUI `DataGrid`) |
| `apps/app/src/app/(shell)/billing/billing-client.tsx`                                         | Billing Invoices History                                                                           | PASS (ReUI `DataGrid`) |
| `apps/app/src/app/(shell)/activity/activity-grid.tsx`                                         | Activity & Audit Trail (`EntityCell` + `DataToolbar` filter + sanitized CSV)                       | PASS (ReUI `DataGrid`) |
| `apps/app/src/app/(shell)/reports/reports-index.tsx`                                          | Reports Catalogue (`Favourites`, `Recently viewed`, grouped indexes via `RecordDataGrid`)          | PASS (ReUI `DataGrid`) |
| `apps/app/src/app/(shell)/dashboard/dashboard-view.tsx`                                       | Top 5 Customers, Overdue Invoices, Recent Entries (`RecordDataGrid`)                               | PASS (ReUI `DataGrid`) |
| `apps/app/src/modules/cpc/centres-workspace.tsx`                                              | Cost Centres & Profit Centres master grid + User Access matrix (`EntityCell` + `RecordDataGrid`)   | PASS (ReUI `DataGrid`) |
| `apps/app/src/modules/cpc/cpc-settings-panel.tsx`                                             | Account Group mandatory CPC rule overrides (`RecordDataGrid`)                                      | PASS (ReUI `DataGrid`) |
| `apps/app/src/modules/cpc/needs-allocation-screen.tsx`                                        | Unallocated voucher lines queue with inline accept / split (`RecordDataGrid`)                      | PASS (ReUI `DataGrid`) |
| `apps/app/src/modules/cpc/budgets-workspace.tsx`                                              | Budget vs Actual Variance Report table (`RecordDataGrid`)                                          | PASS (ReUI `DataGrid`) |
| `apps/app/src/modules/cpc/allocations-workspace.tsx`                                          | Allocation Cycles, Transfer Preview, SKF Values, Posted Runs (`RecordDataGrid`, UUID-free `runBy`) | PASS (ReUI `DataGrid`) |
| `apps/app/src/modules/gst/compliance-screen.tsx`                                              | MSME 43B(h) monitor + GSTR-2B Reconciliation lines (`RecordDataGrid`)                              | PASS (ReUI `DataGrid`) |
| `apps/app/src/modules/gst/tds-tcs-screen.tsx`                                                 | TDS/TCS Statutory Register, Charge Master List, FY Rate Schedule (`RecordDataGrid`)                | PASS (ReUI `DataGrid`) |
| `apps/app/src/modules/gst/gst-workspace.tsx`                                                  | GSTR-1 & GSTR-3B registers                                                                         | PASS (ReUI `DataGrid`) |
| `apps/app/src/modules/gst/invoice-queue.tsx`                                                  | E-Invoice / E-Way Bill Queue                                                                       | PASS (ReUI `DataGrid`) |
| `apps/app/src/modules/gst/rates-screen.tsx`                                                   | GST Rates Catalogue                                                                                | PASS (ReUI `DataGrid`) |
| `apps/app/src/modules/accounts/flat-ledger-grid.tsx`                                          | Chart of Accounts / Groups                                                                         | PASS (ReUI `DataGrid`) |
| `apps/app/src/modules/accounts/ledger-vouchers-sheet.tsx`                                     | Ledger Voucher Drill-down                                                                          | PASS (ReUI `DataGrid`) |
| `apps/app/src/modules/parties/parties-screen.tsx`                                             | Customers & Suppliers Index                                                                        | PASS (ReUI `DataGrid`) |
| `apps/app/src/modules/parties/party-profile.tsx`                                              | Party Ledger & Outstanding Bills                                                                   | PASS (ReUI `DataGrid`) |
| `apps/app/src/modules/stock/items-screen.tsx`                                                 | Items Catalogue                                                                                    | PASS (ReUI `DataGrid`) |
| `apps/app/src/modules/stock/stock-screen.tsx`                                                 | Stock Levels & Low Stock Alerts                                                                    | PASS (ReUI `DataGrid`) |
| `apps/app/src/app/(shell)/items/item-detail-grids.tsx`                                        | Item Batches & Stock Ledger Movements                                                              | PASS (ReUI `DataGrid`) |
| `apps/app/src/modules/transactions/entries-grid.tsx`                                          | Day Book & Voucher Registers                                                                       | PASS (ReUI `DataGrid`) |
| `apps/app/src/modules/procurement/purchase-orders-grid.tsx`                                   | Purchase Orders Index                                                                              | PASS (ReUI `DataGrid`) |
| `apps/app/src/modules/procurement/grns-grid.tsx`                                              | Goods Receipt Notes Index                                                                          | PASS (ReUI `DataGrid`) |
| `apps/app/src/modules/bank/bank-screen.tsx`                                                   | Bank Statements & Reconciliation                                                                   | PASS (ReUI `DataGrid`) |
| `apps/app/src/modules/automation/automation-screen.tsx`                                       | Automation Rules, Drafts & Runs                                                                    | PASS (ReUI `DataGrid`) |
| `apps/app/src/modules/import/import-hub-screen.tsx` & `import/[jobId]/import-centre-view.tsx` | Import Hub & Staging/Quarantine/Progress                                                           | PASS (ReUI `DataGrid`) |
| `apps/app/src/modules/reports/report-view.tsx`                                                | Report Engine Output Viewer                                                                        | PASS (ReUI `DataGrid`) |
| `apps/app/src/modules/settings/{company-settings-panels,fiscal-year-settings}.tsx`            | Active Sessions, Team Members & Fiscal Years                                                       | PASS (ReUI `DataGrid`) |

### Exempt Specialized Line Editors, Print Layouts & Compact Cards (`<Table>`)

- `apps/app/src/modules/cpc/budgets-workspace.tsx` (lines 757–943): 12-month inline numerical input spreadsheet editor (`colSpan` totals footer + Select/Input per cell).
- `apps/app/src/modules/procurement/{po-release-strategy-builder,purchase-order-editor,grn-editor,purchase-bill-match-panel}.tsx`: Inline slab/PO/GRN line editors and 3-way match comparison forms.
- `apps/app/src/modules/transactions/components/entry-flow/**`, `components/vouchers/{voucher-entry-form,voucher-preview-modal,inventory-lines-table,bill-allocation-modal}.tsx`: A4 paper voucher composer, GST breakup, and bill-by-bill allocation editors.
- `apps/app/src/app/(shell)/vouchers/[id]/{voucher-detail-client,print/page}.tsx`: Printed A4 invoice / double-entry impact breakdown.
- `apps/app/src/app/(shell)/items/item-editor/components/tabs/{purchasing-tab,variants-bom-tab}.tsx`: Item supplier pricing & BOM variant line editors.
- `apps/app/src/components/assistant/cards/draft-confirmation-card.tsx` & `components/patterns/chart-card.tsx`: Inline AI confirmation compact summary & chart accessible data table toggle.
- `apps/app/src/app/dev/{ui/gallery,icons/contact-sheet}.tsx`: Dev-only component reference sheets.
