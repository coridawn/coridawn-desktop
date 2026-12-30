# Coridawn Onboarding, Company Creation & Plans/Billing — Phase 1 Audit

**Date:** 2026-12-28
**Scope:** Full Auth → Signup → Company Provisioning → Settings → Plans & Billing lifecycle (read-only audit + Playwright baseline screenshots).
**Screenshots:** [`docs/audit-screenshots/before/`](./audit-screenshots/before/) (desktop `1440×900` + mobile `390×844`, `audit-log.json`: `0` console errors, `0` page errors, `0` failed requests on demo session).

---

## 1. End-to-End Lifecycle Trace (Before)

1. **Signup (`packages/auth/src/hooks.ts:20-58`):**
   Better Auth's `user.create.after` hook silently inserts a `company` row named `user.email.split("@")[0]` with `onboardingCompletedAt: null` and an `owner` membership.
2. **Onboarding Skip (`apps/accounts/src/app/api/onboarding/skip/route.ts:76-156`):**
   Clicking skip silently creates a company named `"<name>'s Business"` / `"My Business"` with `onboardingCompletedAt: new Date()`, `businessType: "retail"`, `stateCode: "27"`.
3. **Root & 0-Company Redirects (`apps/app/src/proxy.ts:194`, `apps/app/src/app/choose/page.tsx:89-91`):**
   Authenticated users with `0` active memberships are redirected cross-subdomain to `${ACCOUNTS_URL}/onboarding` instead of an in-app `/welcome` hub. Pending invitations for the user's email are not surfaced.
4. **Settings Routing (`apps/app/src/app/(shell)/settings/[[...section]]/page.tsx:78-84, 140-149`):**
   - `no-company` redirects to `/onboarding`.
   - Sidebar **Your account → Profile** opens `/settings/profile`, which renders `ProfileSettingsPanel` (**Company setup checklist + Company legal details** — Legal Name, Trade Name, GSTIN, Role). Personal account profile/security lives on a separate subdomain (`apps/accounts/src/app/account/page.tsx`).
5. **Billing & Plans (`packages/db/src/schema/plan.ts:57-80`, `apps/app/src/app/(shell)/billing/page.tsx:28-31`, `packages/services/src/billing/service.ts:165-190`, `packages/services/src/billing/entitlements.ts:22-44`):**
   - `subscription.companyId` and `billing_invoice.companyId` are `NOT NULL` — 0-company users cannot view Billing or Plans (`BillingPage` redirects `NO_COMPANY` to `/onboarding`).
   - Demo companies (`company.is_demo = true`) return a synthetic `{ id: "demo_<id>", planName: "scale", status: "active", interval: "yearly" }` record.
6. **Quota Resolution (`packages/auth/src/entitlement.ts:10-133`, `packages/services/src/accounts/onboarding.ts:210-480`):**
   - `company.is_demo` already exists (`packages/db/src/schema/company.ts:50`).
   - `resolveUserMaxCompanies` excludes `is_demo = true` and `onboarding_completed_at IS NOT NULL`, but forces `maxCompanies = 2` whenever `hasActiveTrialOrSetup` is true.
   - `getUserEntitlements` always reads `starter` limits for `freeCaSeats`/`maxUsers` instead of the user's highest active/trial plan.
   - `provisionOnboardedCompany` does **not** enforce `maxCompanies` quota atomically inside its DB transaction.

---

## 2. Prioritized Findings

### P0 — Critical

| #    | Issue                                                                                                                                                                                                                                                     | Exact Location                                                                                            | Screenshot / Evidence    |
| ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------ |
| P0-1 | **Silent auto-company creation on signup** (creates empty company from email prefix) + **wrong `ensureCompanyMasters` argument signature** inside `try/catch` (expects `{ tx, companyId, userId }`, called as `(company.id, { tx, userId })`)             | `packages/auth/src/hooks.ts:20-58`                                                                        | Code trace               |
| P0-2 | **Silent auto-company creation on onboarding skip** (`"<name>'s Business"` / `"My Business"`, hardcoded retail + MH)                                                                                                                                      | `apps/accounts/src/app/api/onboarding/skip/route.ts:76-156`                                               | Code trace               |
| P0-3 | **Demo company masquerades as paid `Scale · Active` subscription** with Pause AutoPay, Cancel subscription, and `"Next payment scheduled"` date                                                                                                           | `packages/services/src/billing/service.ts:165-190`, `packages/services/src/billing/entitlements.ts:22-44` | `04-billing-desktop.png` |
| P0-4 | **Company-scoped Billing breaks 0-company users** (`NO_COMPANY` redirects to `/onboarding`; `subscription.companyId` is `NOT NULL`)                                                                                                                       | `packages/db/src/schema/plan.ts:57-80`, `apps/app/src/app/(shell)/billing/page.tsx:28-31`                 | Code trace               |
| P0-5 | **Quota enforcement & entitlements drift**: `provisionOnboardedCompany` lacks atomic in-tx quota check; `resolveUserMaxCompanies` forces `maxCompanies = 2` on unpaid trial/setup; `getUserEntitlements` hardcodes `starter` for `freeCaSeats`/`maxUsers` | `packages/auth/src/entitlement.ts:80-133`, `packages/services/src/accounts/onboarding.ts:210-480`         | Code trace               |

### P1 — High

| #    | Issue                                                                                                                                                                                                                                                                                                                                                            | Exact Location                                                                                                           | Screenshot / Evidence                                                |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------- |
| P1-1 | **"Your account → Profile" opens Company Profile** (Legal Name, GSTIN, Company checklist) instead of personal account profile                                                                                                                                                                                                                                    | `apps/app/src/app/(shell)/settings/[[...section]]/page.tsx:140-149`                                                      | `03-settings-profile-desktop.png`, `08-account-security-desktop.png` |
| P1-2 | **Contradictory Trial / Plan copy** — sidebar hardcodes `"Subscribe for ₹20"` regardless of mandate/trial/past-due state; `/billing/plans` shows `"13d trial active"` at top simultaneously with `"14-day trial"` badges on every card; lacks icon + outcome title + subtext features, `"Everything in [Tier], and:"`, recommender strip, and confirmation modal | `apps/app/src/components/shell/primary-sidebar.tsx:1718-1740`, `apps/app/src/app/(shell)/billing/plans/plans-client.tsx` | `05-billing-plans-desktop.png` + user screenshot                     |
| P1-3 | **No live DB usage meters, no Cashfree mandate/UPI AutoPay status card, no editable B2B GSTIN Billing Profile** (static `"15 max"`, `"50 + 5 CA"`, hardcoded supplier GSTIN)                                                                                                                                                                                     | `apps/app/src/app/(shell)/billing/billing-client.tsx`                                                                    | `04-billing-desktop.png`                                             |
| P1-4 | **MONEY LAW violation**: `Number(selectedInvoice.amount) + Number(selectedInvoice.taxAmount)`                                                                                                                                                                                                                                                                    | `apps/app/src/app/(shell)/billing/billing-client.tsx:665-672`                                                            | Code trace                                                           |
| P1-5 | **No `/welcome` hub**: onboarding shows only 2 choices (`Start Fresh` vs `Import`), omits role/intent fork (`Founder` vs `CA/CMA`), omits pending invitations with 1-click accept, omits 1-click `Explore Sample Company`, omits live quota indicator                                                                                                            | `apps/app/src/app/onboarding/page.tsx`, `apps/app/src/proxy.ts:194`, `apps/app/src/app/choose/page.tsx:89-91`            | `07-onboarding-desktop.png`                                          |

### P2 — UX / Polish

| #    | Issue                                                                                                     | Exact Location                                                | Screenshot / Evidence                                  |
| ---- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------ |
| P2-1 | **Mobile bottom nav overlaps bottom cards** on `/billing` and `/billing/plans` (needs `pb-24 md:pb-10`)   | `apps/app/src/app/(shell)/billing/page.tsx`, `plans/page.tsx` | `04-billing-mobile.png`, `05-billing-plans-mobile.png` |
| P2-2 | **Checkout lacks clear Cashfree mandate & post-trial renewal summary**                                    | `apps/app/src/app/(shell)/billing/checkout/`                  | `06-billing-checkout-desktop.png`                      |
| P2-3 | **Pre-existing unrelated test failures on `main`** (`sidebar-fluid-dom.test.tsx`, `nav-manifest.test.ts`) | Logged for awareness; outside Phase 2 scope                   | Prior CI output                                        |

---

## 3. Migration & Rollback Plan (Phase 2)

### Additive Migration (`packages/db/migrations/202612281630_p2_account-billing-profile.sql`)

- **`company`:** Keep existing `is_demo boolean NOT NULL DEFAULT false`. No destructive change needed.
- **`"user"`:** Add nullable `account_persona text` (`'founder' | 'accountant'`), `phone text`, `default_mode text` (if missing) — strictly additive and reversible.
- **`account_billing_profile`:** New user-scoped table (`user_id` PK/unique, `legal_name`, `gstin`, `state_code`, `billing_email`, `address`, `city`, `pincode`, `updated_at`) with `FORCE RLS` and `user_id = current_setting('app.user_id', true)` policy so B2B GSTIN billing details work cleanly with `0`, `1`, or `N` companies.

### Rollback

- All schema changes are strictly additive: dropping `account_billing_profile` and the added nullable columns on `"user"` restores the previous schema with zero data loss.
- Application code changes keep `/settings/profile` and `/c/[slug]/settings/profile` working (no broken links/404s) while introducing `/settings/account` and `/c/[slug]/settings/company`.
- Uncommitted/existing illustration work (`fa4625a5`, `3668bfe3`) is untouched.

---

## 4. Phase 1 Gate Status

- [x] Full codebase lifecycle trace with exact paths & line numbers
- [x] Playwright desktop (`1440×900`) & mobile (`390×844`) screenshots in `docs/audit-screenshots/before/`
- [x] Audit report & migration/rollback plan written
- **Next:** Proceed to Phase 2 (Part A: decouple signup, schema & quota; Part B: `/welcome` & `/companies/new`; Part C: `/billing`, `/billing/plans`, sidebar widget).
