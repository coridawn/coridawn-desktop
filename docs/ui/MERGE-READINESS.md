# Merge Readiness Dossier (`docs/ui/MERGE-READINESS.md`)

**Branch**: `final-overhaul`  
**Target Integration Branch**: `qa-hardening` (or `main` via coordinator)  
**Status**: **READY TO MERGE: no (fidelity pass complete, awaiting owner review in docs/ui/OWNER-APPROVAL.md)**  
**Evidence Verified**: `docs/ui/evidence/fidelity/` (full `ui:lint` 0 findings, `ui-fidelity.spec.ts` 2/2 passed, 19 side-by-side screenshots across FS-1..FS-9 in `docs/ui/fidelity/INDEX.html`)

---

## 1. Applied Migrations, Packages Touched & Database State

- **QA Test Database**: Port `54341`, database `hisab_qa` (`hisab_qa_e8f47b67a636_postgres`).
- **Production App Ports**: Port `3300` (`apps/app`) and Port `3301` (`apps/accounts`).
- **Packages Touched**:
  - `packages/ui` (Design system tokens, Base UI components, patterns)
  - `packages/ai` (Hinglish normaliser, assistant engine schemas, evaluations)
  - `packages/i18n` (INR currency words formatter)
  - `apps/app` (Application routes, Shopify twin views, billing gating)
  - `apps/accounts` (Onboarding wizard)
- **Drizzle Migrations**: **20/20 applied** (including `0018_auth_rate_limit.sql`, `0019_auth_rate_limit_id.sql`).
- **Dev Lanes**: **12/12 applied** (including `202611021200_lane-g-perf_accounting-indexes.sql`).
- **RLS Enforced**: 55 company tables with `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY`.
- **UI Migrations**: Zero conflicting schema migrations added in `final-overhaul`. Database remains 100% aligned with QA core schema.

---

## 2. Environment Variables & Runtime Flags

| Variable Name              | Required Value in Production / Merge | Purpose                                                                                                                                                                                    |
| -------------------------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `BILLING_ENABLED`          | `false` (default)                    | Server-side gate. When `false`, `/billing` and `/billing/plans` return 404, and nav/search palette omit billing entries. Set to `true` only when Cashfree payment webhooks are configured. |
| `NEXT_PUBLIC_ACCOUNTS_URL` | Set per environment                  | Points app shell to accounts auth subdomain.                                                                                                                                               |
| `DATABASE_URL`             | Provided by environment              | App user database connection pooler.                                                                                                                                                       |
| `DATABASE_OWNER_URL`       | Provided by environment              | Owner database connection for migrations only.                                                                                                                                             |

_Note: In accordance with repository security policies, only environment variable names are listed. No secrets or credentials are stored or printed._

---

## 3. Specialized Overhaul Scripts

- `pnpm ui:lint`: Full automated suite running:
  - **M1 (Static AST)**: Prohibits `font-mono`, raw hex, dashed borders, unauthorized button/input elements, unapproved icon imports.
  - **M2 (Live DOM)**: Playwright headless audits at 1440x900 and 390x844 signed in via QA harness. Asserts max 1 primary CTA, 0 horizontal scroll at 390px, touch target heights >= 36px, and banned word absence.
  - **M3 (Copy Rules)**: Validates visible UI against `docs/ui/COPY.md` banned words list.
- `pnpm ui:shots`: Production screenshot capturer generating desktop and mobile viewport captures across all 13 core routes into `docs/ui/evidence/`.
- `pnpm ui:build`: Isolated production build runner.

---

## 4. Conflict Inventory & Merge Resolution Matrix

The merge between `final-overhaul` and `qa-hardening` was tested on scratch branch `ui-on-qa-trial` (Commit `4930292`). The following 8 files contain merge conflicts, with recommended resolutions:

| Conflicting File                                         | Owner Side  | Nature of Conflict                                                                                          | Recommended Resolution                                                                      |
| -------------------------------------------------------- | ----------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `apps/app/src/app/(shell)/parties/actions.ts`            | Shared      | UI added `createPartyAction`; QA reformatted `checkGstinAction`.                                            | **Keep Both**: Include both `createPartyAction` and QA's formatted `checkGstinAction`.      |
| `apps/app/src/modules/parties/parties-screen.tsx`        | UI Overhaul | UI modernized to Shopify twin with `SavedViewTabs` and `DataToolbar`; QA added ageing columns to old table. | **Take UI Overhaul**: Adopt modern Polaris layout while retaining data fields.              |
| `apps/app/src/modules/settings/fiscal-year-settings.tsx` | UI Overhaul | UI added `className="text-th"`; QA formatted multiline table head.                                          | **Take UI Overhaul**: Retain `<TableHead className="text-th text-end">Actions</TableHead>`. |
| `apps/app/src/modules/stock/items-screen.tsx`            | UI Overhaul | UI modernized to Shopify twin `DataTable` with `DATA-01` error chip; QA added action buttons.               | **Take UI Overhaul**: Adopt overhauled layout and error chip presentation.                  |
| `apps/app/src/modules/stock/stock-screen.tsx`            | UI Overhaul | UI added 4-metric `StatStrip` and `SavedViewTabs`; QA kept old alert box.                                   | **Take UI Overhaul**: Adopt overhauled design system tokens and component hierarchy.        |
| `docs/QA/evidence/phase-0/qa-doctor.txt`                 | QA Agent    | Timestamps and test run metadata.                                                                           | **Take QA Version**: QA owns `docs/QA/`.                                                    |
| `docs/prompt-book/ui-feature-overhaul.md`                | Shared      | Identical file added on both branches with trivial whitespace.                                              | **Take Either**.                                                                            |
| `docs/ui/main-72252a018601.css`                          | UI Overhaul | Extracted Polaris tokens stylesheet.                                                                        | **Take UI Overhaul**.                                                                       |

---

## 5. QA Playwright Specs Requiring Selector Updates

As documented in `docs/ui/MERGE-PREVIEW.md`, modernizing to the Shopify/Polaris design system altered accessible labels and component hierarchies:

1. **`apps/app/e2e/qa/auth-session.spec.ts`**:
   - Company switch items now use accessible label: `page.getByRole("menuitem", { name: "Switch to " + name })`.
   - Item row edit uses row kebab action menu or row click sheet instead of flat button.
2. **`apps/app/e2e/qa/items.spec.ts`**:
   - Toolbar button renamed to `"Units and groups"`.
3. **`apps/app/e2e/qa/bank-category.spec.ts`**:
   - Bank statement upload moved into modal dialog; click `"Import statement"` button before targeting `#statement-file`.
4. **`apps/app/e2e/qa/parties.spec.ts`**:
   - Search uses `DataToolbar` searchbox with placeholder `"Search customers & suppliers by name, phone or GSTIN..."`.
5. **`apps/app/e2e/qa/ai-consent.spec.ts`**:
   - Consent control is Base UI `PillSwitch` with accessible role `switch`.

---

## 6. Verification Summary

- **Static Lint (M1)**: 0 findings.
- **Live DOM (M2)**: 0 findings across 13 routes at 1440x900 and 390x844.
- **Copy Validation (M3)**: 0 findings. Banned words ("ledger", "ledgers", "voucher", "vouchers") swept from visible UI.
- **Visual Capture**: 26 production screenshots saved in `docs/ui/evidence/closeout/`.
- **DATA-01 Defect**: Escalate to QA; UI renders destructive error chip `Negative (val)` instead of clamping or hiding with `.abs()`.
- **Billing Isolation**: Server-side flag `BILLING_ENABLED=false` verified with unit tests (4/4 passing) and route test.
- **Honest Feature Ledger**: 20 DONE, 9 PARTIAL, 1 NOT STARTED, 0 BLOCKED (to be re-audited: "DONE" now requires a side-by-side fidelity image).

## 7. Merge Verdict

**READY TO MERGE: no (owner rejected visuals, fidelity pass in progress).** Owner approval is recorded in `docs/ui/OWNER-APPROVAL.md`; this stays "no" until that file says "approved".
