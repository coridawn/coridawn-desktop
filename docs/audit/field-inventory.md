# Form Field Inventory (`apps/app/src` + `apps/accounts/src`)

- **Scanned files:** 735
- **Total extracted field bindings/schemas:** 1503
- **Unresolved counts:** `fieldName`=73, `entityGuess`=316, `zodSchemaRef`=713, `apiRouteOrAction`=449

## Counts per Entity

| Entity              | Field Entries | Distinct Files | Target Checklist   |
| ------------------- | ------------: | -------------: | ------------------ |
| `voucher_header`    |           346 |             49 | Required entity    |
| `UNRESOLVED`        |           316 |             69 | Module / auxiliary |
| `company_profile`   |           177 |             20 | Required entity    |
| `item`              |           160 |             17 | Required entity    |
| `bridge`            |            93 |             20 | Module / auxiliary |
| `capture`           |            63 |             13 | Module / auxiliary |
| `auth_account`      |            59 |             10 | Module / auxiliary |
| `settings`          |            47 |             11 | Required entity    |
| `cpc_split`         |            33 |              7 | Required entity    |
| `party`             |            31 |              2 | Required entity    |
| `cost_centre`       |            30 |              8 | Required entity    |
| `voucher_line`      |            28 |              3 | Required entity    |
| `bill_allocation`   |            24 |              7 | Required entity    |
| `ledger_account`    |            24 |              3 | Required entity    |
| `godown`            |            22 |              3 | Required entity    |
| `unit`              |            14 |              2 | Required entity    |
| `profit_centre`     |            13 |             11 | Required entity    |
| `stock_group`       |             9 |              2 | Required entity    |
| `additional_charge` |             8 |              2 | Required entity    |
| `stock_category`    |             6 |              2 | Required entity    |

## Required Entity Confirmation Checklist

| Target Entity       | Status  | Count | Sample Files                                                                                                                                                                                                                              |
| ------------------- | ------- | ----: | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `voucher_header`    | PRESENT |   346 | `apps/app/src/app/(shell)/vouchers/[id]/voucher-detail-client.tsx`, `apps/app/src/app/(shell)/vouchers/ai-actions.ts`, `apps/app/src/app/(shell)/vouchers/flow-actions.ts`                                                                |
| `voucher_line`      | PRESENT |    28 | `apps/app/src/modules/transactions/components/entry-flow/sections/items-section.tsx`, `apps/app/src/modules/transactions/components/entry-flow/v3/paper/LineTable/LineTable.tsx`, `apps/app/src/modules/transactions/entry-flow-form.tsx` |
| `additional_charge` | PRESENT |     8 | `apps/app/src/modules/transactions/components/entry-flow/v3/inspector/DocumentTab.tsx`, `apps/app/src/modules/transactions/components/entry-flow/v3/paper/TotalsStack.tsx`                                                                |
| `bill_allocation`   | PRESENT |    24 | `apps/app/src/components/billwise/apply-to-bills-card.tsx`, `apps/app/src/components/billwise/bill-breakup-grid.tsx`, `apps/app/src/components/billwise/bill-drawer.tsx`                                                                  |
| `cpc_split`         | PRESENT |    33 | `apps/app/src/app/(shell)/vouchers/[id]/voucher-detail-client.tsx`, `apps/app/src/components/patterns/allocation-editor-popover.tsx`, `apps/app/src/modules/cpc/allocations-workspace.tsx`                                                |
| `item`              | PRESENT |   160 | `apps/app/src/app/(shell)/items/[itemId]/page.tsx`, `apps/app/src/app/(shell)/items/item-editor/components/master-picker-combobox.tsx`, `apps/app/src/app/(shell)/items/item-editor/components/opening-stock-distribution-card.tsx`       |
| `stock_group`       | PRESENT |     9 | `apps/app/src/app/(shell)/items/item-editor/components/quick-add/group-quick-add.tsx`, `apps/app/src/components/masters/stock-group-form.tsx`                                                                                             |
| `stock_category`    | PRESENT |     6 | `apps/app/src/app/(shell)/items/item-editor/components/quick-add/category-quick-add.tsx`, `apps/app/src/components/masters/stock-category-form.tsx`                                                                                       |
| `unit`              | PRESENT |    14 | `apps/app/src/app/(shell)/items/item-editor/components/quick-add/unit-quick-add.tsx`, `apps/app/src/components/masters/stock-unit-form.tsx`                                                                                               |
| `godown`            | PRESENT |    22 | `apps/app/src/components/masters/godown-form.tsx`, `apps/app/src/components/patterns/godown-opening-stock-grid.tsx`, `apps/app/src/components/patterns/godown-picker.tsx`                                                                 |
| `party`             | PRESENT |    31 | `apps/app/src/modules/parties/parties-screen.tsx`, `apps/app/src/modules/parties/party-profile.tsx`                                                                                                                                       |
| `ledger_account`    | PRESENT |    24 | `apps/app/src/components/patterns/account-group-combobox.tsx`, `apps/app/src/modules/accounts/accounts-screen.tsx`, `apps/app/src/modules/reports/ledger-report-view.tsx`                                                                 |
| `cost_centre`       | PRESENT |    30 | `apps/app/src/app/(shell)/analytics/analytics-client.tsx`, `apps/app/src/components/patterns/cpc-defaults-fields.tsx`, `apps/app/src/modules/cpc/centres-workspace.tsx`                                                                   |
| `profit_centre`     | PRESENT |    13 | `apps/app/src/components/import/import-review-grid.tsx`, `apps/app/src/components/patterns/allocation-editor-popover.tsx`, `apps/app/src/components/patterns/cpc-defaults-fields.tsx`                                                     |
| `company_profile`   | PRESENT |   177 | `apps/accounts/src/app/api/onboarding/autofill/route.ts`, `apps/accounts/src/app/api/onboarding/bridge/[jobId]/companies/route.ts`, `apps/accounts/src/app/api/onboarding/bridge/[jobId]/complete/route.ts`                               |
| `settings`          | PRESENT |    47 | `apps/accounts/src/lib/onboarding-actions.ts`, `apps/app/src/app/(shell)/settings/duplicates/resolve-duplicates-client.tsx`, `apps/app/src/app/api/bridge/v2/settings/route.ts`                                                           |

## `UNRESOLVED` Field Bindings

### `fieldName === "UNRESOLVED"`

- `apps/app/src/components/billwise/settlement-workspace.tsx` (`SettlementWorkspace` / `<Checkbox>`, entity=`bill_allocation`)
- `apps/app/src/components/billwise/settlement-workspace.tsx` (`SettlementWorkspace` / `<Input>`, entity=`bill_allocation`)
- `apps/app/src/app/(shell)/import/[jobId]/import-centre-view.tsx` (`ImportCentreView` / `<AccountGroupCombobox>`, entity=`bridge`)
- `apps/app/src/components/import/guided-import-wizard.tsx` (`GuidedImportWizard` / `<FileUpload>`, entity=`bridge`)
- `apps/app/src/components/import/guided-import-wizard.tsx` (`GuidedImportWizard` / `<Select>`, entity=`bridge`)
- `apps/app/src/modules/import/import-hub-screen.tsx` (`ImportHubScreen` / `<FileUpload>`, entity=`bridge`)
- `apps/app/src/modules/capture/capture-inbox-client.tsx` (`CaptureInboxClient` / `<Input>`, entity=`capture`)
- `apps/app/src/modules/capture/scan-stock-count-sheet.tsx` (`ScanStockCountSheet` / `<Input>`, entity=`capture`)
- `apps/app/src/modules/capture/scan-stock-count-sheet.tsx` (`ScanStockCountSheet` / `<Select>`, entity=`capture`)
- `apps/accounts/src/app/onboarding/onboarding-wizard.tsx` (`OnboardingWizard` / `<Switch>`, entity=`company_profile`)
- `apps/accounts/src/app/onboarding/onboarding-wizard.tsx` (`OnboardingWizard` / `<FileUpload>`, entity=`company_profile`)
- `apps/accounts/src/app/onboarding/steps/step-file-upload.tsx` (`StepFileUpload` / `<Input>`, entity=`company_profile`)
- `apps/accounts/src/app/onboarding/steps/step-logo.tsx` (`StepLogo` / `<Input>`, entity=`company_profile`)
- `apps/app/src/components/onboarding/dual-path-onboarding-wizard.tsx` (`DualPathOnboardingWizard` / `<FileUpload>`, entity=`company_profile`)
- `apps/app/src/components/onboarding/dual-path-onboarding-wizard.tsx` (`DualPathOnboardingWizard` / `<Input>`, entity=`company_profile`)
- `apps/app/src/components/onboarding/dual-path-onboarding-wizard.tsx` (`DualPathOnboardingWizard` / `<IndianStateCombobox>`, entity=`company_profile`)
- `apps/app/src/modules/settings/company-settings-panels.tsx` (`TeamSettingsPanel` / `<Select>`, entity=`company_profile`)
- `apps/app/src/modules/transactions/components/entry-flow/v3/dialogs/BusinessProfileDialog.tsx` (`BusinessProfileDialog` / `<Input>`, entity=`company_profile`)
- `apps/app/src/modules/cpc/centres-workspace.tsx` (`CentresWorkspace` / `<Checkbox>`, entity=`cost_centre`)
- `apps/app/src/modules/cpc/centres-workspace.tsx` (`CentresWorkspace` / `<HierarchicalCombobox>`, entity=`cost_centre`)
- `apps/app/src/modules/cpc/centres-workspace.tsx` (`CentresWorkspace` / `<Select>`, entity=`cost_centre`)
- `apps/app/src/components/patterns/allocation-editor-popover.tsx` (`AllocationEditorPopover` / `<Select>`, entity=`cpc_split`)
- `apps/app/src/modules/cpc/needs-allocation-screen.tsx` (`NeedsAllocationScreen` / `<AllocationEditorPopover>`, entity=`cpc_split`)
- `apps/app/src/components/patterns/godown-picker.tsx` (`GodownPicker` / `<HierarchicalCombobox>`, entity=`godown`)
- `apps/app/src/app/(shell)/items/[itemId]/page.tsx` (`ItemPage` / `<Input>`, entity=`item`)
- `apps/app/src/app/(shell)/items/item-editor/components/master-picker-combobox.tsx` (`MasterPickerCombobox` / `<Select>`, entity=`item`)
- `apps/app/src/app/(shell)/items/item-editor/components/tabs/purchasing-tab.tsx` (`PurchasingTab` / `<Select>`, entity=`item`)
- `apps/app/src/app/(shell)/items/item-editor/components/tabs/variants-bom-tab.tsx` (`VariantsBomTab` / `<Select>`, entity=`item`)
- `apps/app/src/components/masters/quick-item-service-dialog.tsx` (`QuickItemServiceDialog` / `<Select>`, entity=`item`)
- `apps/app/src/components/patterns/account-group-combobox.tsx` (`AccountGroupCombobox` / `<HierarchicalCombobox>`, entity=`ledger_account`)
- `apps/app/src/modules/parties/parties-screen.tsx` (`EditPartyDialog` / `<Input>`, entity=`party`)
- `apps/app/src/modules/parties/parties-screen.tsx` (`ImportDialog` / `<Input>`, entity=`party`)
- `apps/app/src/modules/settings/appearance-settings.tsx` (`AppearanceSettingsPanel` / `<Switch>`, entity=`settings`)
- `apps/app/src/components/masters/stock-unit-form.tsx` (`StockUnitForm` / `<Switch>`, entity=`unit`)
- `apps/app/src/app/(shell)/analytics/analytics-client.tsx` (`AnalyticsClient` / `<Switch>`, entity=`UNRESOLVED`)
- `apps/app/src/app/(shell)/billing/checkout/checkout-client.tsx` (`CheckoutClient` / `<Switch>`, entity=`UNRESOLVED`)
- `apps/app/src/app/s/companion-client.tsx` (`CompanionClient` / `<Input>`, entity=`UNRESOLVED`)
- `apps/app/src/components/assistant/indi-workspace.tsx` (`IndiWorkspace` / `<Input>`, entity=`UNRESOLVED`)
- `apps/app/src/components/patterns/centre-picker.tsx` (`SharedCentrePicker` / `<HierarchicalCombobox>`, entity=`UNRESOLVED`)
- `apps/app/src/components/patterns/cpc-defaults-fields.tsx` (`CpcAnalysisDefaultsSection` / `<Select>`, entity=`UNRESOLVED`)
- `apps/app/src/modules/automation/automation-screen.tsx` (`AutomationScreen` / `<Input>`, entity=`UNRESOLVED`)
- `apps/app/src/modules/automation/automation-screen.tsx` (`AutomationScreen` / `<Select>`, entity=`UNRESOLVED`)
- `apps/app/src/modules/bank/bank-screen.tsx` (`BankScreen` / `<Input>`, entity=`UNRESOLVED`)
- `apps/app/src/modules/cpc/budgets-workspace.tsx` (`BudgetsWorkspace` / `<Input>`, entity=`UNRESOLVED`)
- `apps/app/src/modules/cpc/cpc-reports-suite.tsx` (`CpcReportsSuite` / `<Switch>`, entity=`UNRESOLVED`)
- `apps/app/src/modules/cpc/cpc-wizard.tsx` (`CpcSetupWizard` / `<Select>`, entity=`UNRESOLVED`)
- `apps/app/src/modules/gst/compliance-screen.tsx` (`ComplianceScreen` / `<Input>`, entity=`UNRESOLVED`)
- `apps/app/src/modules/reports/report-view.tsx` (`ReportView` / `<AccountGroupCombobox>`, entity=`UNRESOLVED`)
- `apps/app/src/modules/reports/report-view.tsx` (`ReportView` / `<Select>`, entity=`UNRESOLVED`)
- `apps/app/src/components/sales-order/sales-order-detail.tsx` (`SalesOrderDetail` / `<Input>`, entity=`voucher_header`)
- `apps/app/src/components/vouchers/voucher-share-dialog.tsx` (`VoucherShareDialog` / `<Input>`, entity=`voucher_header`)
- `apps/app/src/modules/custom-docs/custom-doc-entry-form.tsx` (`CustomDocEntryForm` / `<Checkbox>`, entity=`voucher_header`)
- `apps/app/src/modules/custom-docs/custom-doc-entry-form.tsx` (`CustomDocEntryForm` / `<Textarea>`, entity=`voucher_header`)
- `apps/app/src/modules/custom-docs/custom-doc-entry-form.tsx` (`CustomDocEntryForm` / `<DateField>`, entity=`voucher_header`)
- `apps/app/src/modules/custom-docs/custom-doc-entry-form.tsx` (`CustomDocEntryForm` / `<EntityCombobox>`, entity=`voucher_header`)
- `apps/app/src/modules/custom-docs/custom-doc-entry-form.tsx` (`CustomDocEntryForm` / `<Input>`, entity=`voucher_header`)
- `apps/app/src/modules/custom-docs/custom-doc-entry-form.tsx` (`CustomDocEntryForm` / `<Select>`, entity=`voucher_header`)
- `apps/app/src/modules/custom-docs/custom-doc-wizard.tsx` (`CustomDocWizard` / `<Checkbox>`, entity=`voucher_header`)
- `apps/app/src/modules/transactions/components/entry-flow/sections/notes-attachments-section.tsx` (`NotesAttachmentsSection` / `<Input>`, entity=`voucher_header`)
- `apps/app/src/modules/transactions/components/entry-flow/sections/party-section.tsx` (`PartySection` / `<Select>`, entity=`voucher_header`)
- `apps/app/src/modules/transactions/components/entry-flow/sections/tax-totals-section.tsx` (`TaxTotalsSection` / `<Select>`, entity=`voucher_header`)
- `apps/app/src/modules/transactions/components/entry-flow/v3/dialogs/DigitalSignatureDialog.tsx` (`DigitalSignatureDialog` / `<Input>`, entity=`voucher_header`)
- `apps/app/src/modules/transactions/components/entry-flow/v3/inspector/DocumentTab.tsx` (`DocumentTab` / `<Input>`, entity=`voucher_header`)
- `apps/app/src/modules/transactions/components/entry-flow/v3/inspector/DocumentTab.tsx` (`DocumentTab` / `<Select>`, entity=`voucher_header`)
- `apps/app/src/modules/transactions/components/entry-flow/v3/paper/DetailsGrid.tsx` (`DetailsGrid` / `<InlineSelect>`, entity=`voucher_header`)
- `apps/app/src/modules/transactions/components/entry-flow/v3/paper/DetailsGrid.tsx` (`DetailsGrid` / `<InlineTextField>`, entity=`voucher_header`)
- `apps/app/src/modules/transactions/components/entry-flow/v3/paper/flows/ContraPaper.tsx` (`ContraPaper` / `<Input>`, entity=`voucher_header`)
- `apps/app/src/modules/transactions/components/entry-flow/v3/paper/flows/ContraPaper.tsx` (`ContraPaper` / `<Combobox>`, entity=`voucher_header`)
- `apps/app/src/modules/transactions/components/entry-flow/v3/paper/flows/JournalPaper.tsx` (`JournalPaper` / `<Combobox>`, entity=`voucher_header`)
- `apps/app/src/modules/transactions/components/entry-flow/v3/paper/flows/ReceiptPaper.tsx` (`ReceiptPaper` / `<Input>`, entity=`voucher_header`)
- `apps/app/src/modules/transactions/components/entry-flow/v3/paper/flows/ReceiptPaper.tsx` (`ReceiptPaper` / `<Combobox>`, entity=`voucher_header`)
- `apps/app/src/modules/transactions/components/entry-flow/v3/paper/TotalsStack.tsx` (`TotalsStack` / `<Select>`, entity=`voucher_header`)
- `apps/app/src/modules/transactions/components/entry-flow/v3/paper/LineTable/LineTable.tsx` (`LineTable` / `<FefoBatchPicker>`, entity=`voucher_line`)

### `entityGuess === "UNRESOLVED"`

- `apps/accounts/src/app/api/gstin/lookup/route.ts` (`UNRESOLVED` / `gstin` via `zod:z.object`)
- `apps/accounts/src/app/api/qa-session/route.qa.ts` (`UNRESOLVED` / `companyId` via `zod:z.object`)
- `apps/accounts/src/app/api/qa-session/route.qa.ts` (`UNRESOLVED` / `email` via `zod:z.object`)
- `apps/accounts/src/app/api/qa-session/route.qa.ts` (`UNRESOLVED` / `name` via `zod:z.object`)
- `apps/accounts/src/app/api/qa-session/route.qa.ts` (`UNRESOLVED` / `role` via `zod:z.object`)
- `apps/accounts/src/components/ui/state-select.tsx` (`StateSelect` / `selectedItem` via `Combobox`)
- `apps/app/src/app/(shell)/activity/page.tsx` (`ActivityPage` / `action` via `Input`)
- `apps/app/src/app/(shell)/activity/page.tsx` (`ActivityPage` / `entity` via `Input`)
- `apps/app/src/app/(shell)/activity/page.tsx` (`ActivityPage` / `from` via `Input`)
- `apps/app/src/app/(shell)/activity/page.tsx` (`ActivityPage` / `to` via `Input`)
- `apps/app/src/app/(shell)/analytics/analytics-client.tsx` (`AnalyticsClient` / `compactFormat` via `Switch`)
- `apps/app/src/app/(shell)/analytics/analytics-client.tsx` (`AnalyticsClient` / `compareEnabled` via `Switch`)
- `apps/app/src/app/(shell)/analytics/analytics-client.tsx` (`AnalyticsClient` / `periodKey` via `Select`)
- `apps/app/src/app/(shell)/analytics/analytics-client.tsx` (`AnalyticsClient` / `UNRESOLVED` via `Switch`)
- `apps/app/src/app/(shell)/analytics/live/live-client.tsx` (`LiveViewClient` / `autoRefresh` via `Switch`)
- `apps/app/src/app/(shell)/analytics/live/live-client.tsx` (`LiveViewClient` / `compactFormat` via `Switch`)
- `apps/app/src/app/(shell)/billing/checkout/checkout-client.tsx` (`CheckoutClient` / `UNRESOLVED` via `Switch`)
- `apps/app/src/app/(shell)/dashboard/dashboard-view.tsx` (`DashboardView` / `selection.compare` via `Switch`)
- `apps/app/src/app/(shell)/dashboard/dashboard-view.tsx` (`DashboardView` / `selection.custom.from` via `DateField`)
- `apps/app/src/app/(shell)/dashboard/dashboard-view.tsx` (`DashboardView` / `selection.custom.to` via `DateField`)
- `apps/app/src/app/(shell)/dashboard/dashboard-view.tsx` (`DashboardView` / `selection.key` via `Select`)
- `apps/app/src/app/(shell)/gst/e-invoices/page.tsx` (`EInvoicesPage` / `from` via `DateField`)
- `apps/app/src/app/(shell)/gst/e-invoices/page.tsx` (`EInvoicesPage` / `to` via `DateField`)
- `apps/app/src/app/(shell)/home-view.tsx` (`HomeView` / `prompt` via `Input`)
- `apps/app/src/app/(shell)/reports/studio/report-studio-workspace.tsx` (`ReportStudioWorkspace` / `saveDesc` via `Input`)
- `apps/app/src/app/(shell)/reports/studio/report-studio-workspace.tsx` (`ReportStudioWorkspace` / `saveName` via `Input`)
- `apps/app/src/app/(shell)/reports/studio/report-studio-workspace.tsx` (`ReportStudioWorkspace` / `saveShared` via `Switch`)
- `apps/app/src/app/(shell)/reports/studio/report-studio-workspace.tsx` (`ReportStudioWorkspace` / `visualSpec.chartType` via `Select`)
- `apps/app/src/app/(shell)/reports/studio/report-studio-workspace.tsx` (`ReportStudioWorkspace` / `visualSpec.datasetKey` via `Select`)
- `apps/app/src/app/(shell)/reports/studio/report-studio-workspace.tsx` (`ReportStudioWorkspace` / `visualSpec.dimension` via `Select`)
- `apps/app/src/app/(shell)/reports/studio/report-studio-workspace.tsx` (`ReportStudioWorkspace` / `visualSpec.fromDate` via `DateField`)
- `apps/app/src/app/(shell)/reports/studio/report-studio-workspace.tsx` (`ReportStudioWorkspace` / `visualSpec.measureField` via `Select`)
- `apps/app/src/app/(shell)/reports/studio/report-studio-workspace.tsx` (`ReportStudioWorkspace` / `visualSpec.measureFn` via `Select`)
- `apps/app/src/app/(shell)/reports/studio/report-studio-workspace.tsx` (`ReportStudioWorkspace` / `visualSpec.toDate` via `DateField`)
- `apps/app/src/app/api/ai/form-autofill/route.ts` (`UNRESOLVED` / `confidence` via `zod:z.object`)
- `apps/app/src/app/api/ai/form-autofill/route.ts` (`UNRESOLVED` / `fields` via `zod:z.object`)
- `apps/app/src/app/api/ai/form-autofill/route.ts` (`UNRESOLVED` / `missingMasters` via `zod:z.object`)
- `apps/app/src/app/api/ai/form-autofill/route.ts` (`UNRESOLVED` / `reasoning` via `zod:z.object`)
- `apps/app/src/app/api/assistant/adaptation/route.ts` (`UNRESOLVED` / `candidateLabel` via `zod:z.object`)
- `apps/app/src/app/api/assistant/adaptation/route.ts` (`UNRESOLVED` / `candidateValue` via `zod:z.object`)
- `apps/app/src/app/api/assistant/adaptation/route.ts` (`UNRESOLVED` / `featureKey` via `zod:z.object`)
- `apps/app/src/app/api/assistant/adaptation/route.ts` (`UNRESOLVED` / `outcome` via `zod:z.object`)
- `apps/app/src/app/api/assistant/adaptation/route.ts` (`UNRESOLVED` / `signalKind` via `zod:z.object`)
- `apps/app/src/app/api/assistant/adaptation/route.ts` (`UNRESOLVED` / `subjectKey` via `zod:z.object`)
- `apps/app/src/app/api/gstin/lookup/route.ts` (`UNRESOLVED` / `excludeAccountId` via `zod:z.object`)
- `apps/app/src/app/api/gstin/lookup/route.ts` (`UNRESOLVED` / `forceRefresh` via `zod:z.object`)
- `apps/app/src/app/api/gstin/lookup/route.ts` (`UNRESOLVED` / `gstin` via `zod:z.object`)
- `apps/app/src/app/api/gstin/lookup/route.ts` (`UNRESOLVED` / `includeTrack` via `zod:z.object`)
- `apps/app/src/app/api/invitations/accept/route.ts` (`UNRESOLVED` / `token` via `zod:z.object`)
- `apps/app/src/app/api/qa-session/route.qa.ts` (`UNRESOLVED` / `companyId` via `zod:z.object`)
- `apps/app/src/app/api/qa-session/route.qa.ts` (`UNRESOLVED` / `email` via `zod:z.object`)
- `apps/app/src/app/api/qa-session/route.qa.ts` (`UNRESOLVED` / `name` via `zod:z.object`)
- `apps/app/src/app/api/qa-session/route.qa.ts` (`UNRESOLVED` / `role` via `zod:z.object`)
- `apps/app/src/app/api/search/ai/route.ts` (`UNRESOLVED` / `financialYear` via `zod:z.object`)
- `apps/app/src/app/api/search/ai/route.ts` (`UNRESOLVED` / `hideAdvanced` via `zod:z.object`)
- `apps/app/src/app/api/search/ai/route.ts` (`UNRESOLVED` / `pathname` via `zod:z.object`)
- `apps/app/src/app/api/search/ai/route.ts` (`UNRESOLVED` / `query` via `zod:z.object`)
- `apps/app/src/app/api/search/ai/route.ts` (`UNRESOLVED` / `stateCode` via `zod:z.object`)
- `apps/app/src/app/s/companion-client.tsx` (`CompanionClient` / `manualText` via `Input`)
- `apps/app/src/app/s/companion-client.tsx` (`CompanionClient` / `pinInput` via `Input`)
- `apps/app/src/app/s/companion-client.tsx` (`CompanionClient` / `UNRESOLVED` via `Input`)
- `apps/app/src/components/assistant/clarification-dock.tsx` (`ClarificationDock` / `customText` via `Input`)
- `apps/app/src/components/assistant/indi-message-parts.tsx` (`IndiMessageItem` / `feedbackNote` via `Input`)
- `apps/app/src/components/assistant/indi-workspace.tsx` (`IndiWorkspace` / `historySearch` via `Input`)
- `apps/app/src/components/assistant/indi-workspace.tsx` (`IndiWorkspace` / `renameDraft` via `Input`)
- `apps/app/src/components/assistant/indi-workspace.tsx` (`IndiWorkspace` / `UNRESOLVED` via `Input`)
- `apps/app/src/components/assistant/workspace-review-frame.tsx` (`WorkspaceReviewFrame` / `fields.buyingPrice` via `Input`)
- `apps/app/src/components/assistant/workspace-review-frame.tsx` (`WorkspaceReviewFrame` / `fields.date` via `Input`)
- `apps/app/src/components/assistant/workspace-review-frame.tsx` (`WorkspaceReviewFrame` / `fields.defaultGstRate` via `Input`)
- `apps/app/src/components/assistant/workspace-review-frame.tsx` (`WorkspaceReviewFrame` / `fields.defaultHsnSac` via `Input`)
- `apps/app/src/components/assistant/workspace-review-frame.tsx` (`WorkspaceReviewFrame` / `fields.gstin` via `Input`)
- `apps/app/src/components/assistant/workspace-review-frame.tsx` (`WorkspaceReviewFrame` / `fields.gstRate` via `Input`)
- `apps/app/src/components/assistant/workspace-review-frame.tsx` (`WorkspaceReviewFrame` / `fields.hsnSac` via `Input`)
- `apps/app/src/components/assistant/workspace-review-frame.tsx` (`WorkspaceReviewFrame` / `fields.itemName` via `Input`)
- `apps/app/src/components/assistant/workspace-review-frame.tsx` (`WorkspaceReviewFrame` / `fields.itemType` via `Select`)
- `apps/app/src/components/assistant/workspace-review-frame.tsx` (`WorkspaceReviewFrame` / `fields.name` via `Input`)
- `apps/app/src/components/assistant/workspace-review-frame.tsx` (`WorkspaceReviewFrame` / `fields.parentName` via `Input`)
- `apps/app/src/components/assistant/workspace-review-frame.tsx` (`WorkspaceReviewFrame` / `fields.partyName` via `Input`)
- `apps/app/src/components/assistant/workspace-review-frame.tsx` (`WorkspaceReviewFrame` / `fields.phone` via `Input`)
- `apps/app/src/components/assistant/workspace-review-frame.tsx` (`WorkspaceReviewFrame` / `fields.quantity` via `Input`)
- `apps/app/src/components/assistant/workspace-review-frame.tsx` (`WorkspaceReviewFrame` / `fields.rate` via `Input`)
- `apps/app/src/components/assistant/workspace-review-frame.tsx` (`WorkspaceReviewFrame` / `fields.role` via `Select`)
- `apps/app/src/components/assistant/workspace-review-frame.tsx` (`WorkspaceReviewFrame` / `fields.sellingPrice` via `Input`)
- `apps/app/src/components/assistant/workspace-review-frame.tsx` (`WorkspaceReviewFrame` / `fields.shouldQuantitiesBeAdded` via `Switch`)
- `apps/app/src/components/assistant/workspace-review-frame.tsx` (`WorkspaceReviewFrame` / `fields.stateCode` via `Input`)
- `apps/app/src/components/assistant/workspace-review-frame.tsx` (`WorkspaceReviewFrame` / `fields.unitSymbol` via `Input`)
- `apps/app/src/components/duplicates/duplicate-hint.tsx` (`DuplicateHint` / `acknowledged` via `Checkbox`)
- `apps/app/src/components/home-canvas/home-canvas-workspace.tsx` (`HomeCanvasWorkspace` / `presetKey` via `Select`)
- `apps/app/src/components/home-canvas/home-canvas-workspace.tsx` (`HomeCanvasWorkspace` / `wizAgg` via `Select`)
- `apps/app/src/components/home-canvas/home-canvas-workspace.tsx` (`HomeCanvasWorkspace` / `wizChart` via `Select`)
- `apps/app/src/components/home-canvas/home-canvas-workspace.tsx` (`HomeCanvasWorkspace` / `wizCompare` via `Select`)
- `apps/app/src/components/home-canvas/home-canvas-workspace.tsx` (`HomeCanvasWorkspace` / `wizGroup` via `Select`)
- `apps/app/src/components/home-canvas/home-canvas-workspace.tsx` (`HomeCanvasWorkspace` / `wizMetric` via `Select`)
- `apps/app/src/components/home-canvas/home-canvas-workspace.tsx` (`HomeCanvasWorkspace` / `wizSpan` via `Select`)
- `apps/app/src/components/home-canvas/home-canvas-workspace.tsx` (`HomeCanvasWorkspace` / `wizTitle` via `Input`)
- `apps/app/src/components/patterns/centre-picker.tsx` (`SharedCentrePicker` / `newCode` via `Input`)
- `apps/app/src/components/patterns/centre-picker.tsx` (`SharedCentrePicker` / `newName` via `Input`)
- `apps/app/src/components/patterns/centre-picker.tsx` (`SharedCentrePicker` / `newType` via `Select`)
- `apps/app/src/components/patterns/centre-picker.tsx` (`SharedCentrePicker` / `UNRESOLVED` via `HierarchicalCombobox`)
- `apps/app/src/components/patterns/centre-picker.tsx` (`SharedCentrePicker` / `value` via `HierarchicalCombobox`)
- ... and 216 more in `field-inventory.json`
