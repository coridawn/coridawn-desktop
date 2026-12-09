# Phase 1.3 -> Neon 1.6 UI Handoff

Zero React/TSX UI components were edited in Phase 1.3. All backend contracts, database schema/triggers, kernel lifecycle transitions, audit hash chain, REST timeline endpoint, and services helpers are live on `coridawn/p1-3`.

The UI work below is queued for Neon 1.6 to consume the Phase 1.3 contracts without hardcoding voucher rules, status strings, book explanations, or flat header fallbacks.

## 1. Document Type Capabilities & Forbidden/Mandatory Fields (D8, DEC-06)

Consume `DOC_TYPE_CAPABILITIES_REGISTRY`, `getDocTypeCapabilities()`, `validateCreditDebitNoteLinking()`, and `evaluateCreditNoteSec34Deadline()` from `@coridawn/contracts` (or re-exported from `@coridawn/services/transactions`).

| UI File | Current Defect / Hardcoding | Replace With |
| --- | --- | --- |
| `apps/app/src/modules/transactions/components/entry-flow/v3/paper/DetailsGrid.tsx` | Always renders Due Date / Credit Terms (`creditDays`, `dueDate`), PO `#` (`poNumber`), and Transport / E-Way / Vehicle details (`transportDetails`) regardless of document type. | Gate each block on `caps.allowedFields.includes("dueDate")` / `"poNumber"` / `"eWayBillVehicle"`, disable/hide forbidden fields (e.g. `credit_note` and `debit_note` disallow `dueDate`, `eWayBillVehicle`, `defaultTerms`), require `caps.mandatoryFields` (`originalInvoiceLink`, `reasonCode` on CN/DN; `supplierInvoiceNumber` on `purchase`). Show `Sec. 34(2)` commercial-only badge when `evaluateCreditNoteSec34Deadline()` returns `gstTreatment === "commercial_only"`. |
| `apps/app/src/modules/transactions/components/entry-flow/v3/paper/FooterBlocks.tsx` | Always shows Bank/UPI QR payment block (`hasUpiQr`) and B2B invoice default terms (`SUGGESTED_B2B_TERMS`) on Credit Notes / Debit Notes / non-invoice vouchers. | Gate Bank/UPI block on `caps.allowedFields.includes("bankAndUpiBlock")` and default terms on `caps.allowedFields.includes("defaultTerms")`. |
| `apps/app/src/modules/transactions/components/entry-flow/v3/paper/PageHeader.tsx` | Renders green verified checkmark purely on `voucherNumberUnique` (line ~181), even when voucher is a Draft (`"DRAFT"`) or Reversed/Cancelled. | Gate verified tick on `caps.showVerifiedBadge && voucher.status === "posted" && !voucher.isCancelled && voucherNumberUnique`. |

## 2. Generated Accounting Effects ("What this does to your books") (D7, DEC-05)

Consume `generateVoucherEffectExplanation()` from `@coridawn/contracts` / `@coridawn/services/transactions`.

| UI File | Current Defect / Hardcoding | Replace With |
| --- | --- | --- |
| `apps/app/src/modules/transactions/components/entry-flow/v3/inspector/BooksTab.tsx` | `getBooksFlowMeta()` contains hardcoded `"Income increases (Net taxable sales value)"` and `"Revenue Adjustment (AS 9)"` fallback phrasing. | Call `generateVoucherEffectExplanation({ voucherType, partyName, lines })` so purchase never mentions `"income"` or `"AS 9"`, credit notes show income decrease / reversal wording accurately, and debit/credit effects follow account normal balance. |

## 3. Lifecycle Status Badges, Draft Reference & Timeline (D6, DEC-05)

Consume `deriveVoucherStatusBadge()`, `VOUCHER_LIFECYCLE_STATES` from `@coridawn/kernel`, and `GET /api/timeline/:entity/:id` (`apps/app/src/app/api/timeline/[entity]/[id]/route.ts`).

| UI File | Current Defect / Hardcoding | Replace With |
| --- | --- | --- |
| `apps/app/src/app/(shell)/vouchers/[id]/voucher-detail-client.tsx` | Lines 185 & 382: `voucher.status === "posted" ? "Posted" : "Draft"` mislabels `reversed`, `cancelled`, and `amended` vouchers as `"Draft"`. | Replace with `deriveVoucherStatusBadge(voucher)` (`Posted`, `Draft`, `Cancelled`, `Reversed`, `Amended`) and display `voucher.draftRef` (`DRF-...`) for drafts while keeping `voucher.voucherNumber === "DRAFT"`. Wire voucher/entity activity drawer to `GET /api/timeline/voucher/:id`. |

## 4. Company Paper Header (`tradeName` primary) & Owner Capital Ledger (D9, DEC-09)

Consume `resolvePaperCompanyHeader()` from `@coridawn/services/transactions` (`document-viewmodel.ts`).

| UI File | Current Defect / Hardcoding | Replace With |
| --- | --- | --- |
| `apps/app/src/modules/transactions/components/entry-flow/v3/paper/PageHeader.tsx` | Line 70: `const companyName = companyProfile.legalName || "Your Business Name"` prefers `legalName` over `tradeName`. | Use `resolvePaperCompanyHeader(companyProfile)` (`primaryName = tradeName || legalName`, secondary smaller `legalName` when distinct, branch GSTIN override, zero fallback to `user` email/name). |
| Company/Party pickers | Must not hardcode or duplicate `"Owner / Proprietor"` for non-proprietorship entities. | Query ledgers from `@coridawn/db` / `@coridawn/services` (`code === "OWNER_CAP"` or `reservedKey === "capital_account"` only for `sole_proprietorship`/`proprietorship`). |

## 5. Line Table Print Rules (D14) & Structured Party / Godown Fields (D15, D16, DEC-12)

| UI File | Current Defect / Gap | Replace With |
| --- | --- | --- |
| `apps/app/src/modules/transactions/components/entry-flow/v3/paper/LineTable/LineTable.tsx` | Live `in stock` badge, editable HSN input chrome, and fixed `w-16` GST% cell clip during print (`KNOWN_DEFECT_D14`). | Hide live stock/input controls under `voucher-no-print` / print CSS and allow GST% column width to accommodate `18.00%` + amount cleanly. |
| Party create/edit forms | Flat `address` textarea without structured lines, PIN, city, separated phone, or extraction-review indicator. | Bind `addressLine1`, `addressLine2`, `city`, `stateCode`, `pincode`, `phone`, `email`, and surface a subtle review prompt when `phoneExtractedReview === true`. |
| Godown forms & stock transfer UI | Godown address/city/state/GSTIN fields and cross-GSTIN taxable transfer badge (`isCrossGstinTransfer`). | Bind `godown.address`, `city`, `stateCode`, `pincode`, `gstin` (`branchGstin` kept in sync), auto-select `resolveDefaultGodown()`, and warn/tag `taxableTransfer` when `sourceGstin !== destGstin`. |
