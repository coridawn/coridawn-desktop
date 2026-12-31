# UI & Data-Debt Inventory (`0.4`)

- **Scanned UI files:** 928 (`apps/app/src`, `apps/accounts/src`, `packages/ui/src`)
- **Scanned service cap files:** 38 (`packages/services/src/{reports,stock,accounts,cpc}`)

## Summary Totals

| Category | Metric                                                                                      |            Total |
| -------- | ------------------------------------------------------------------------------------------- | ---------------: |
| a        | Select/Combobox/Dropdown/Picker component definitions                                       |               84 |
| a        | Select/Combobox/Dropdown/Picker JSX usages                                                  |             1779 |
| b        | Nested Card-like containers (`border + rounded` or Card/Frame)                              |              323 |
| c        | Tailwind arbitrary values (`-[`) in class strings                                           |              928 |
| c        | Hex/RGB/HSL literals in className/style                                                     |                5 |
| d        | Truncation utilities (`truncate`, `text-ellipsis`, `line-clamp`, text `overflow-hidden`)    |              403 |
| e        | Shared `DataGrid` / `RecordDataGrid` / `<Table>` / raw `<table>` JSX usages                 | 43 / 18 / 65 / 2 |
| f        | `.limit(` / `.slice(` / `take:` in `packages/services/{reports,stock,accounts,cpc}`         |               96 |
| f        | `.limit(` / `.slice(` / `take:` in report/list UI                                           |              332 |
| g        | Number/date formatting calls (`toFixed`, `Intl.NumberFormat`, `toLocale*`, date `format()`) |              399 |
| h        | Naming / copy strings (`Indi`, `Copilot`, `Assistant`, `Sidekick`, `FreshBooks`)            |              211 |

## (a) Select / Combobox / Dropdown / Picker Components (Top 20 Definitions by JSX Usage)

| Component              | Definition File                                                  | JSX Usages |
| ---------------------- | ---------------------------------------------------------------- | ---------: |
| `SelectItem`           | `packages/ui/src/components/ui/select.tsx`                       |        504 |
| `Select`               | `packages/ui/src/components/ui/select.tsx`                       |        235 |
| `SelectTrigger`        | `packages/ui/src/components/ui/select.tsx`                       |        235 |
| `SelectValue`          | `packages/ui/src/components/ui/select.tsx`                       |        235 |
| `SelectPopup`          | `packages/ui/src/components/ui/select.tsx`                       |        128 |
| `HierarchicalCombobox` | `packages/ui/src/components/ui/hierarchical-combobox.tsx`        |         17 |
| `Combobox`             | `packages/ui/src/components/ui/combobox.tsx`                     |         13 |
| `ComboboxPopup`        | `packages/ui/src/components/ui/combobox.tsx`                     |         13 |
| `ComboboxItem`         | `packages/ui/src/components/ui/combobox.tsx`                     |         13 |
| `ComboboxEmpty`        | `packages/ui/src/components/ui/combobox.tsx`                     |         13 |
| `ComboboxList`         | `packages/ui/src/components/ui/combobox.tsx`                     |         13 |
| `EntityCombobox`       | `apps/app/src/components/patterns/entity-combobox.tsx`           |         12 |
| `ComboboxButton`       | `packages/ui/src/components/ui/combobox.tsx`                     |         10 |
| `ComboboxSearch`       | `packages/ui/src/components/ui/combobox.tsx`                     |         10 |
| `AccountGroupCombobox` | `apps/app/src/components/patterns/account-group-combobox.tsx`    |          9 |
| `ProfitCentrePicker`   | `apps/app/src/components/patterns/centre-picker.tsx`             |          9 |
| `IndianStateCombobox`  | `apps/app/src/components/patterns/indian-state-combobox.tsx`     |          9 |
| `CostCentrePicker`     | `apps/app/src/components/patterns/centre-picker.tsx`             |          7 |
| `InlineSelect`         | `apps/app/src/components/voucher/inline-fields/InlineSelect.tsx` |          7 |
| `GodownPicker`         | `apps/app/src/components/patterns/godown-picker.tsx`             |          6 |

## (b) Nested Card-Like Containers (Top 20 Files + Sample `file:line`)

| File                                                                                    | Nested Hits |
| --------------------------------------------------------------------------------------- | ----------: |
| `apps/app/src/app/(shell)/home-view.tsx`                                                |          27 |
| `apps/app/src/components/onboarding/dual-path-onboarding-wizard.tsx`                    |          14 |
| `apps/app/src/app/(shell)/vouchers/[id]/voucher-detail-client.tsx`                      |           9 |
| `apps/app/src/modules/cpc/budgets-workspace.tsx`                                        |           8 |
| `apps/app/src/modules/import/import-hub-screen.tsx`                                     |           8 |
| `apps/app/src/app/(shell)/reports/studio/report-studio-workspace.tsx`                   |           8 |
| `apps/app/src/components/masters/quick-item-service-dialog.tsx`                         |           7 |
| `apps/app/src/modules/bridge/bridge-settings-client.tsx`                                |           7 |
| `apps/app/src/components/masters/hierarchy-tree-view.tsx`                               |           6 |
| `apps/app/src/modules/cpc/needs-allocation-screen.tsx`                                  |           6 |
| `apps/app/src/modules/custom-docs/custom-doc-wizard.tsx`                                |           6 |
| `apps/app/src/modules/cpc/cpc-settings-panel.tsx`                                       |           5 |
| `apps/app/src/modules/parties/party-profile.tsx`                                        |           5 |
| `apps/app/src/app/(shell)/billing/billing-client.tsx`                                   |           5 |
| `apps/app/src/app/dev/ui/email-preview-studio.tsx`                                      |           5 |
| `apps/app/src/app/dev/ui/sections/workbench-forms.tsx`                                  |           5 |
| `apps/app/src/app/dev/ui/sections/workbench-grids.tsx`                                  |           5 |
| `apps/app/src/app/dev/ui/sections/workbench-primitives.tsx`                             |           5 |
| `apps/app/src/modules/transactions/components/entry-flow/v3/assistant/AssistantBar.tsx` |           5 |
| `apps/app/src/app/s/companion-client.tsx`                                               |           4 |

Sample occurrences (first 20):

- `apps/accounts/src/app/sign-in-form.tsx:405`: `<span>` (class:border+rounded) inside `<Card>` (line 346)
- `apps/accounts/src/app/sign-in-form.tsx:432`: `<span>` (class:border+rounded) inside `<Card>` (line 346)
- `apps/accounts/src/app/sign-in-form.tsx:453`: `<span>` (class:border+rounded) inside `<Card>` (line 346)
- `packages/ui/src/components/patterns/table-filter-bar.tsx:283`: `<span>` (class:border+rounded) inside `<div>` (line 143)
- `packages/ui/src/components/ui/chart.tsx:222`: `<div>` (class:border+rounded) inside `<div>` (line 191)
- `packages/ui/src/components/ui/form-card.tsx:189`: `<CardPanel>` (component:CardPanel) inside `<FormCard>` (line 164)
- `packages/ui/src/components/ui/kanban.tsx:46`: `<div>` (class:border+rounded) inside `<div>` (line 32)
- `apps/app/src/app/(shell)/home-view.tsx:332`: `<FramePanel>` (component:FramePanel) inside `<Frame>` (line 331)
- `apps/app/src/app/(shell)/home-view.tsx:342`: `<FramePanel>` (component:FramePanel) inside `<Frame>` (line 341)
- `apps/app/src/app/(shell)/home-view.tsx:348`: `<FramePanel>` (component:FramePanel) inside `<Frame>` (line 347)
- `apps/app/src/app/(shell)/home-view.tsx:417`: `<FramePanel>` (component:FramePanel) inside `<Frame>` (line 397)
- `apps/app/src/app/(shell)/home-view.tsx:444`: `<div>` (class:border+rounded) inside `<FramePanel>` (line 417)
- `apps/app/src/app/(shell)/home-view.tsx:450`: `<div>` (class:border+rounded) inside `<FramePanel>` (line 417)
- `apps/app/src/app/(shell)/home-view.tsx:456`: `<div>` (class:border+rounded) inside `<FramePanel>` (line 417)
- `apps/app/src/app/(shell)/home-view.tsx:565`: `<FramePanel>` (component:FramePanel) inside `<Frame>` (line 550)
- `apps/app/src/app/(shell)/home-view.tsx:592`: `<div>` (class:border+rounded) inside `<FramePanel>` (line 565)
- `apps/app/src/app/(shell)/home-view.tsx:606`: `<div>` (class:border+rounded) inside `<FramePanel>` (line 565)
- `apps/app/src/app/(shell)/home-view.tsx:713`: `<FramePanel>` (component:FramePanel) inside `<Frame>` (line 696)
- `apps/app/src/app/(shell)/home-view.tsx:837`: `<FramePanel>` (component:FramePanel) inside `<Frame>` (line 823)
- `apps/app/src/app/(shell)/home-view.tsx:840`: `<div>` (class:border+rounded) inside `<FramePanel>` (line 837)

## (c) Tailwind Arbitrary Values (`-[`) & Color Literals (Top 20 Files)

| File                                                            | Arbitrary `-[` | Hex/RGB/HSL | Total |
| --------------------------------------------------------------- | -------------: | ----------: | ----: |
| `packages/ui/src/components/reui/data-grid/data-grid-table.tsx` |             77 |           0 |    77 |
| `packages/ui/src/components/ui/drawer.tsx`                      |             75 |           0 |    75 |
| `packages/ui/src/components/ui/sidebar.tsx`                     |             70 |           0 |    70 |
| `packages/ui/src/components/ui/toast.tsx`                       |             70 |           0 |    70 |
| `packages/ui/src/components/reui/data-grid/data-grid.tsx`       |             54 |           0 |    54 |
| `packages/ui/src/components/ui/combobox.tsx`                    |             32 |           0 |    32 |
| `packages/ui/src/components/ui/code-block.tsx`                  |             30 |           0 |    30 |
| `packages/ui/src/components/ui/context-menu.tsx`                |             27 |           0 |    27 |
| `packages/ui/src/components/ui/menu.tsx`                        |             25 |           0 |    25 |
| `packages/ui/src/components/ui/calendar.tsx`                    |             24 |           0 |    24 |
| `packages/ui/src/components/ui/input-group.tsx`                 |             24 |           0 |    24 |
| `packages/ui/src/components/ui/autocomplete.tsx`                |             23 |           0 |    23 |
| `packages/ui/src/components/ui/group.tsx`                       |             19 |           0 |    19 |
| `packages/ui/src/components/ui/slider.tsx`                      |             18 |           0 |    18 |
| `packages/ui/src/components/ui/table.tsx`                       |             17 |           0 |    17 |
| `packages/ui/src/components/ui/tabs.tsx`                        |             16 |           0 |    16 |
| `packages/ui/src/components/ui/card.tsx`                        |             13 |           0 |    13 |
| `packages/ui/src/components/ui/command.tsx`                     |             13 |           0 |    13 |
| `packages/ui/src/components/ui/sheet.tsx`                       |             12 |           0 |    12 |
| `packages/ui/src/components/ui/dialog.tsx`                      |             11 |           0 |    11 |

## (d) Text Truncation Utilities (Top 20 Files)

Breakdown: `truncate`=356, `text-ellipsis`=4, `line-clamp`=7, text `overflow-hidden`=36

| File                                                                                             | `truncate` | `text-ellipsis` | `line-clamp` | `overflow-hidden` | Total |
| ------------------------------------------------------------------------------------------------ | ---------: | --------------: | -----------: | ----------------: | ----: |
| `apps/app/src/components/shell/primary-sidebar.tsx`                                              |         12 |               0 |            0 |                 5 |    17 |
| `apps/app/src/modules/stock/masters-workspace.tsx`                                               |         16 |               0 |            0 |                 0 |    16 |
| `packages/ui/src/components/ui/hierarchical-combobox.tsx`                                        |         12 |               0 |            0 |                 1 |    13 |
| `apps/app/src/app/(shell)/home-view.tsx`                                                         |         10 |               0 |            0 |                 0 |    10 |
| `apps/app/src/modules/transactions/components/entry-flow/v3/inspector/BooksTab.tsx`              |         10 |               0 |            0 |                 0 |    10 |
| `apps/app/src/components/assistant/indi-workspace.tsx`                                           |          6 |               0 |            0 |                 1 |     7 |
| `packages/ui/src/components/ai-elements/prompt-input.tsx`                                        |          6 |               0 |            0 |                 0 |     6 |
| `apps/app/src/modules/capture/smart-scan-card.tsx`                                               |          6 |               0 |            0 |                 0 |     6 |
| `apps/app/src/modules/procurement/procurement-source-picker-dialog.tsx`                          |          6 |               0 |            0 |                 0 |     6 |
| `packages/ui/src/components/reui/data-grid/data-grid-table.tsx`                                  |          2 |               2 |            0 |                 2 |     6 |
| `apps/app/src/app/s/companion-client.tsx`                                                        |          4 |               0 |            0 |                 1 |     5 |
| `apps/app/src/components/patterns/entity-combobox.tsx`                                           |          5 |               0 |            0 |                 0 |     5 |
| `apps/app/src/components/shell/settings-sidebar.tsx`                                             |          3 |               0 |            0 |                 2 |     5 |
| `apps/app/src/components/voucher/inline-fields/InlineSelect.tsx`                                 |          4 |               0 |            0 |                 1 |     5 |
| `apps/app/src/modules/transactions/components/entry-flow/v3/sheets/AccountingImpactSheet.tsx`    |          5 |               0 |            0 |                 0 |     5 |
| `apps/app/src/modules/transactions/components/entry-flow/v3/paper/LineTable/FefoBatchPicker.tsx` |          5 |               0 |            0 |                 0 |     5 |
| `packages/ui/src/components/analytics/kpi-sparkline-card.tsx`                                    |          4 |               0 |            0 |                 0 |     4 |
| `packages/ui/src/components/patterns/page-header.tsx`                                            |          4 |               0 |            0 |                 0 |     4 |
| `packages/ui/src/components/patterns/table-filter-bar.tsx`                                       |          4 |               0 |            0 |                 0 |     4 |
| `packages/ui/src/components/ui/combobox.tsx`                                                     |          3 |               0 |            0 |                 1 |     4 |

## (e) Table Implementations & Sticky/Resize/Pinning Files

- `DataGrid` files: 31, `RecordDataGrid` files: 11, UI `<Table>` files: 53, Raw `<table>` files: 2
- Files with sticky/resize/pinning/tanstack-table code (44):
- `packages/ui/src/components/patterns/entry-layout.tsx`: sticky
- `packages/ui/src/components/ui/data-grid.tsx`: resize, sticky, tanstack-table
- `apps/app/src/app/(shell)/home-view.tsx`: tanstack-table
- `apps/app/src/components/import/import-review-grid.tsx`: resize, sticky, tanstack-table
- `apps/app/src/components/patterns/column-manager.tsx`: pinning
- `apps/app/src/components/patterns/record-data-grid.tsx`: tanstack-table
- `apps/app/src/modules/accounts/flat-ledger-grid.tsx`: pinning, sticky, tanstack-table
- `apps/app/src/modules/accounts/ledger-vouchers-sheet.tsx`: tanstack-table
- `apps/app/src/modules/ai/answer-card.tsx`: tanstack-table
- `apps/app/src/modules/automation/automation-screen.tsx`: tanstack-table
- `apps/app/src/modules/bank/bank-screen.tsx`: tanstack-table
- `apps/app/src/modules/cpc/centres-workspace.tsx`: tanstack-table
- `apps/app/src/modules/gst/compliance-screen.tsx`: tanstack-table
- `apps/app/src/modules/gst/gst-workspace.tsx`: tanstack-table
- `apps/app/src/modules/gst/invoice-queue.tsx`: tanstack-table
- `apps/app/src/modules/gst/rates-screen.tsx`: tanstack-table
- `apps/app/src/modules/parties/parties-screen.tsx`: pinning, tanstack-table
- `apps/app/src/modules/parties/party-profile.tsx`: tanstack-table
- `apps/app/src/modules/procurement/grn-editor.tsx`: sticky
- `apps/app/src/modules/procurement/grns-grid.tsx`: tanstack-table

## (f) `.limit(` / `.slice(` / `take:` in Services & Report/List UI (Top 20 Files)

| File                                                                       | Scope    | `.limit(` | `.slice(` | `take:` | Total |
| -------------------------------------------------------------------------- | -------- | --------: | --------: | ------: | ----: |
| `packages/services/src/accounts/onboarding.ts`                             | services |         6 |         6 |       0 |    12 |
| `packages/ui/src/components/ui/code-editor.tsx`                            | ui       |         0 |        11 |       0 |    11 |
| `packages/services/src/stock/hsn-suggestions.ts`                           | services |         0 |         9 |       0 |     9 |
| `packages/services/src/cpc/masters.ts`                                     | services |         0 |         9 |       0 |     9 |
| `packages/ui/src/components/ui/hierarchical-combobox.tsx`                  | ui       |         0 |         9 |       0 |     9 |
| `apps/app/src/components/onboarding/dual-path-onboarding-wizard.tsx`       | ui       |         0 |         9 |       0 |     9 |
| `packages/services/src/reports/sql-tokenizer.ts`                           | services |         0 |         8 |       0 |     8 |
| `packages/services/src/cpc/budgets.ts`                                     | services |         0 |         8 |       0 |     8 |
| `apps/app/src/components/report-studio/sql-editor-card.tsx`                | ui       |         0 |         8 |       0 |     8 |
| `apps/app/src/components/shell/command-palette.tsx`                        | ui       |         0 |         8 |       0 |     8 |
| `apps/app/src/app/(shell)/vouchers/actions.ts`                             | ui       |         5 |         3 |       0 |     8 |
| `packages/services/src/reports/sql-refiner.ts`                             | services |         0 |         7 |       0 |     7 |
| `packages/ui/src/components/patterns/date-field.tsx`                       | ui       |         0 |         7 |       0 |     7 |
| `apps/app/src/modules/gst/gst-workspace.tsx`                               | ui       |         0 |         7 |       0 |     7 |
| `packages/services/src/reports/studio.ts`                                  | services |         0 |         6 |       0 |     6 |
| `packages/ui/src/components/reui/color-picker.tsx`                         | ui       |         0 |         6 |       0 |     6 |
| `apps/app/src/modules/bank/bank-screen.tsx`                                | ui       |         0 |         6 |       0 |     6 |
| `apps/accounts/src/app/onboarding/onboarding-wizard.tsx`                   | ui       |         0 |         6 |       0 |     6 |
| `packages/ui/src/components/data-grid/hooks/useUndoRedo.ts`                | ui       |         0 |         6 |       0 |     6 |
| `apps/app/src/modules/transactions/components/entry-flow/indian-states.ts` | ui       |         0 |         6 |       0 |     6 |

## (g) Number & Date Formatting Calls (Top 20 Files)

Breakdown: `toFixed`=362, `Intl.NumberFormat`=4, `toLocaleString`=23, `toLocaleDateString`=10, `format()`=0

| File                                                                                          | `toFixed` | `Intl.NumberFormat` | `toLocaleString` | `toLocaleDateString` | `format()` | Total |
| --------------------------------------------------------------------------------------------- | --------: | ------------------: | ---------------: | -------------------: | ---------: | ----: |
| `apps/app/src/lib/report-data.ts`                                                             |        34 |                   0 |                0 |                    0 |          0 |    34 |
| `apps/app/src/modules/transactions/hooks/useVoucherCalculations.ts`                           |        26 |                   0 |                0 |                    0 |          0 |    26 |
| `apps/app/src/lib/dashboard-data.ts`                                                          |        17 |                   0 |                0 |                    0 |          0 |    17 |
| `apps/app/src/modules/gst/gst-workspace.tsx`                                                  |        15 |                   0 |                0 |                    0 |          0 |    15 |
| `apps/app/src/modules/transactions/components/entry-flow/v3/paper/TotalsStack.tsx`            |        12 |                   0 |                0 |                    0 |          0 |    12 |
| `apps/app/src/components/patterns/allocation-editor-popover.tsx`                              |        10 |                   0 |                0 |                    0 |          0 |    10 |
| `apps/app/src/lib/procurement/autofill.ts`                                                    |        10 |                   0 |                0 |                    0 |          0 |    10 |
| `apps/app/src/modules/transactions/components/entry-flow/v3/sheets/AccountingImpactSheet.tsx` |        10 |                   0 |                0 |                    0 |          0 |    10 |
| `packages/ui/src/components/ai-elements/interactive-chart.tsx`                                |         7 |                   0 |                2 |                    0 |          0 |     9 |
| `packages/ui/src/components/analytics/format-metric.ts`                                       |         9 |                   0 |                0 |                    0 |          0 |     9 |
| `apps/app/src/modules/transactions/entry-flow-form.tsx`                                       |         9 |                   0 |                0 |                    0 |          0 |     9 |
| `apps/app/src/modules/transactions/hydrate-initial-flow.ts`                                   |         9 |                   0 |                0 |                    0 |          0 |     9 |
| `packages/ui/src/components/data-grid/cell-types/index.tsx`                                   |         7 |                   0 |                2 |                    0 |          0 |     9 |
| `apps/app/src/app/(shell)/home-view.tsx`                                                      |         7 |                   0 |                0 |                    0 |          0 |     7 |
| `apps/app/src/components/vouchers/voucher-entry-form.tsx`                                     |         7 |                   0 |                0 |                    0 |          0 |     7 |
| `apps/app/src/modules/parties/parties-screen.tsx`                                             |         7 |                   0 |                0 |                    0 |          0 |     7 |
| `packages/ui/src/components/ui/money.tsx`                                                     |         6 |                   0 |                0 |                    0 |          0 |     6 |
| `apps/app/src/modules/cpc/budgets-workspace.tsx`                                              |         6 |                   0 |                0 |                    0 |          0 |     6 |
| `packages/ui/src/components/patterns/currency-input.tsx`                                      |         5 |                   0 |                0 |                    0 |          0 |     5 |
| `packages/ui/src/components/data-grid/utils/expressionParser.ts`                              |         4 |                   0 |                1 |                    0 |          0 |     5 |

## (h) UI Copy Terms (`Indi`, `Copilot`, `Assistant`, `Sidekick`, `FreshBooks`)

Breakdown: `Indi`=43, `Copilot`=19, `Assistant`=132, `Sidekick`=12, `FreshBooks`=5

Top 20 occurrences:

- [Assistant] `apps/app/src/config/nav-manifest.ts:1180`: "assistant"
- [Indi] `apps/app/src/config/nav-manifest.ts:1182`: "Indi AI Assistant"
- [Assistant] `apps/app/src/config/nav-manifest.ts:1182`: "Indi AI Assistant"
- [Indi] `apps/app/src/config/nav-manifest.ts:1183`: "Chat with Indi to draft entries, query books, and check GST."
- [Assistant] `apps/app/src/config/nav-manifest.ts:1184`: "/assistant"
- [Assistant] `apps/app/src/config/nav-manifest.ts:1186`: "assistant"
- [Copilot] `apps/app/src/config/nav-manifest.ts:1186`: "copilot"
- [Assistant] `apps/app/src/config/nav-manifest.ts:1562`: "settings.assistant"
- [Assistant] `apps/app/src/config/nav-manifest.ts:1564`: "AI assistant"
- [Assistant] `apps/app/src/config/nav-manifest.ts:1567`: "/settings/assistant"
- [Assistant] `apps/app/src/config/nav-manifest.ts:1571`: "ai assistant"
- [Assistant] `apps/app/src/config/nav-manifest.ts:1572`: "what-the-assistant-knows"
- [Indi] `apps/app/src/config/nav-manifest.ts:1766`: "Ask Indi AI assistant"
- [Assistant] `apps/app/src/config/nav-manifest.ts:1766`: "Ask Indi AI assistant"
- [Indi] `apps/app/src/config/nav-manifest.ts:1767`: "Open the Indi side panel to ask accounting or GST questions."
- [Assistant] `apps/app/src/config/nav-manifest.ts:1770`: "assistant"
- [Indi] `apps/app/src/lib/report-catalogue.ts:232`: "Live-refreshing custom financial and operational reports generated by Indi."
- [Assistant] `packages/ui/src/components/ai/generative-report-card.tsx:127`: "assistant-report-card"
- [Assistant] `packages/ui/src/components/ai/message.tsx:41`: "assistant"
- [Assistant] `packages/ui/src/components/ai/navigation-action-card.tsx:35`: "assistant-navigation-card"
