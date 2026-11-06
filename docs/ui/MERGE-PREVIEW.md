# Merge Preview: `final-overhaul` into `qa-hardening`

**Branch**: `ui-on-qa-trial` (scratch branch merged from `final-overhaul` with `qa-hardening`)  
**Audience**: Repository Owner & Integrating Agent  
**Status**: Read-only preview report. Scratch branch preserved for merge verification.

---

## 1. Conflict Inventory & Recommended Resolution

| File                                                     | Owner       | Nature of Conflict                                                                                                                                                | Recommended Resolution                                                                                                                               |
| -------------------------------------------------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/app/src/app/(shell)/parties/actions.ts`            | Shared      | UI added `createPartyAction`; QA reformatted `checkGstinAction`.                                                                                                  | **Keep both**: Retain `createPartyAction` (required by party creation modal) and adopt QA's formatted `checkGstinAction`.                            |
| `apps/app/src/modules/parties/parties-screen.tsx`        | UI Overhaul | UI overhaul redesigned table into Shopify twin with `SavedViewTabs` and `DataToolbar`; QA added ageing columns to legacy table.                                   | **Keep UI overhaul**: Retain modern PostHog/Shopify twin layout, tabs, toolbar, and modal forms while ensuring ageing bucket data fields are mapped. |
| `apps/app/src/modules/settings/fiscal-year-settings.tsx` | UI Overhaul | UI added `className="text-th"`; QA formatted multiline `Actions` table head.                                                                                      | **Keep UI overhaul**: Retain `<TableHead className="text-th text-end">Actions</TableHead>`.                                                          |
| `apps/app/src/modules/stock/items-screen.tsx`            | UI Overhaul | UI overhaul replaced old card table with Shopify twin `DataTable`, `SavedViewTabs`, and `Negative (val)` error chip for `DATA-01`; QA added minor action buttons. | **Keep UI overhaul**: Retain overhauled design and components.                                                                                       |
| `apps/app/src/modules/stock/stock-screen.tsx`            | UI Overhaul | UI overhaul added 4-metric `StatStrip`, reconciliation status card, and `SavedViewTabs`; QA kept old alert box and flat table.                                    | **Keep UI overhaul**: Retain overhauled design system tokens and component hierarchy.                                                                |
| `docs/QA/evidence/phase-0/qa-doctor.txt`                 | QA Agent    | Differing test timestamps and migration counts (16/16 vs 20/20).                                                                                                  | **Take QA version**: QA owns `docs/QA/`. Adopt 20/20 Drizzle migrations and 12/12 lane migrations.                                                   |
| `docs/prompt-book/ui-feature-overhaul.md`                | Shared      | Identical file added on both branches with trivial markdown whitespace diffs.                                                                                     | **Take either** (HEAD or QA).                                                                                                                        |
| `docs/ui/main-72252a018601.css`                          | UI Overhaul | Identical Shopify CSS token definitions added with formatting variations.                                                                                         | **Take UI version**.                                                                                                                                 |

---

## 2. QA Playwright Specs Impacted by UI Overhaul

The UI overhaul modernized screen layouts, table density, accessible roles, and button labels to match Shopify Admin twins and PostHog design language. The following QA Playwright tests fail against the overhauled UI and require selector/flow alignment:

### 1. `apps/app/e2e/qa/auth-session.spec.ts`

- **Test**: `company switch updates the server-side active company` (Line 118)
  - **Old Selector**: `page.getByRole("menuitem", { name: firstName })`
  - **New Selector**: `page.getByRole("menuitem", { name: "Switch to " + firstName })`
  - **Reason**: `account-menu.tsx` added `aria-label={"Switch to " + company.name}` on company switch menu items for accessibility.

- **Test**: `cross-user company and entity access is denied` (Line 498)
  - **Old Selector**: `page.getByRole("button", { name: "Edit " + privateItemName })`
  - **New Selector**: `page.getByRole("button", { name: "Open item actions" })` or click the item row to open `DetailSheet`.
  - **Reason**: Legacy flat row buttons were replaced with the standard Shopify row action menu (`...`) and clickable row detail sheet.

### 2. `apps/app/e2e/qa/items.spec.ts`

- **Test**: `item master screen creates units, godowns, and groups` (Line 40)
  - **Old Selector**: `page.getByRole("button", { name: "Units, godowns and groups" })`
  - **New Selector**: `page.getByRole("button", { name: "Units and groups" })` (or update button label to match both).
  - **Reason**: The toolbar secondary button was renamed for brevity on standard displays.

### 3. `apps/app/e2e/qa/bank-category.spec.ts`

- **Test**: `bank categories teach rules, suggest similar lines, and show reconciliation difference` (Line 111)
  - **Old Selector**: `page.locator("#statement-file")` (assumed directly present on page)
  - **New Flow**: Must first click `page.getByRole("button", { name: "Import statement" }).click()`
  - **Reason**: Statement file upload was moved from an unstyled inline form into a dedicated `Import statement` dialog.

### 4. `apps/app/e2e/qa/parties.spec.ts`

- **Test**: `party search, GSTIN validation, credit terms, and reminder drafts` (Lines 74, 85)
  - **Old Search Selector**: `page.getByRole("searchbox", { name: "Search parties" })`
  - **New Search Selector**: `page.getByPlaceholder("Search customers & suppliers by name, phone or GSTIN...")` or `page.getByRole("searchbox")`
  - **Old Edit Selector**: `page.getByRole("button", { name: "Edit " + partyName })`
  - **New Edit Selector**: Row menu action or row click to open edit sheet.
  - **Reason**: Redesigned `parties-screen.tsx` uses `DataToolbar` search input and Shopify dense row actions.

### 5. `apps/app/e2e/qa/ai-consent.spec.ts` & `apps/app/e2e/qa/ai-panel.spec.ts`

- **Test**: `company owner can enable and revoke hosted AI consent`
  - **Old Selector**: Unstyled toggle/checkbox on `/settings/ai`
  - **New Selector**: Base UI PillSwitch in `ai-settings.tsx` with role `switch` and label `Hosted AI assistant features`.
- **Test**: `shell AI panel answers a book question and opens the saved conversation`
  - **Old Selector**: Legacy floating AI panel trigger
  - **New Selector**: Sidebar search palette / AI panel trigger or full-page `/assistant` route.

---

## 3. UI Owner Verification Status

- Full `pnpm ui:lint` (M1 static, M2 DOM across all 13 routes at 1440x900 & 390x844 signed in, M3 copy): **0 findings, 100% PASS**
- Full `pnpm ui:shots`: **26 screenshots captured** under `docs/ui/evidence/closeout/`
- Zero hardcoded mock meters, demo countdowns, or prices in product routes.
- Billing completely gated behind `BILLING_ENABLED` server-side flag (404 and hidden navigation verified).
- Negative stock opening values flagged with `Negative (val)` error chip per `DATA-01`.
