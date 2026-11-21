# Indisoftpro Production Launch Readiness Checklist (`Phase 9`)

## 1. Completed Launch Phases (`P0`–`P9`)

- **P0 (`DISCOVERY.md`, `P0-BUGS.md`)**: Root-cause audit of auth, tenancy, billing, data-grid, command palette, notifications, and dashboard/reporting.
- **P1 (`launch-p1-auth`)**: Cross-domain Better Auth (`apps/accounts` ↔ `apps/app`), 6-digit Email OTP signup/login, WebAuthn Passkeys, `/account` security & active sessions, open-redirect defense, multi-tab logout sync, and `Cache-Control: private, no-store`.
- **P2 (`launch-p2-onboarding-isolation`)**: Company-scoped `/c/{companyHandle}` URL routing, 404 anti-enumeration guard, 308 previous-handle redirect, resumable 4-step onboarding, Company Chooser, and CA invitations.
- **P3 (`launch-p3-billing`)**: Consolidated `starter | growth | pro | scale` plans (zero voucher caps), `FREE_SETUP_DAYS = 3` trial flow, ₹20/₹99/₹199/₹399 promo anti-abuse, `past_due` -> `locked` -> `active` lifecycle, Cashfree HMAC webhook verification + replay guard, and server-side entitlements.
- **P4 (`no-raw-uuids`)**: Shared ReUI `DataGrid` + `DataToolbar` migration, `<EntityCell>` / resolved display names (zero raw UUID leakage), removed `/settings/developer`, and 8-color WCAG `>= 3:1` chart tokens.
- **P5 (`launch-p5-command-palette`)**: Fixed Flex `gap` word-splitting highlight bug (`<HighlightMatch>` inline `<mark>`), `/` category filters, `>` action commands, `<Kbd>` shortcuts, and `/c/{handle}` routing.
- **P6 (`launch-p6-alerts-toasts-canvas`)**: Central `alerts-toasts.json` + `.dark` surface/card CSS tokens, ReUI Toast & Alert variants, and `/dev/ui` studio (locked to `404` in production).
- **P7 (`launch-p7-notifications`)**: Event-driven notification pipeline (`notification_event`, `notification`, `notification_preference`, `notification_delivery`), non-blocking SSE stream (`/api/notifications/stream`), `w-95` Bell popover with inline PO approval actions, and `/c/{handle}/notifications` inbox.
- **P8 (`launch-p8-home-report-studio`)**: 12-column responsive Home Canvas (`dashboard_layout`, `dashboard_custom_card`, undo/redo, role presets), Visual Report Studio (`reporting.rpt_*`), and Guarded Scale SQL Studio (`app` read-only role, AST allowlist, `EXPLAIN` cost guard, 5s timeout, `report_studio_audit`).
- **P9 (`launch-p9-hardening-docs`)**: Demo showcase (`aranya-crafts`) upgraded to `Scale` with P7 notifications, Home Canvas custom card, and saved Visual + Guarded SQL studio reports; `/api/qa-auth/latest-otp` removed from `apps/accounts` production bundle; security audit & launch checklist finalized.

## 2. Database Migrations Verified

- `packages/db/migrations/202611211630_launch_p1-auth-security.sql`
- `packages/db/migrations/202611211730_launch_p2-company-handles-onboarding.sql`
- `packages/db/migrations/202611211930_launch_p3-billing-subscriptions.sql`
- `packages/db/migrations/202611212300_launch_p7-notifications-pipeline.sql`
- `packages/db/migrations/202611212350_launch_p8-canvas-report-studio.sql`

## 3. Production Environment Variables Checklist (Names Only)

- **Database & RLS**: `DATABASE_URL`, `DATABASE_URL_ADMIN`
- **Auth & Cross-App Origins**: `BETTER_AUTH_SECRET`, `ACCOUNTS_ORIGIN`, `APP_ORIGIN`, `ACCOUNTS_URL`, `APP_URL`, `NEXT_PUBLIC_ACCOUNTS_URL`, `NEXT_PUBLIC_APP_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`
- **Billing & Cashfree**: `BILLING_ENABLED`, `NEXT_PUBLIC_BILLING_ENABLED`, `BILLING_PROVIDER`, `CASHFREE_APP_ID`, `CASHFREE_SECRET_KEY`, `CASHFREE_ENV`
- **Flags kept OFF / unset in production**: `QA_MODE`, `E2E_TEST_MODE`, `NEXT_PUBLIC_ENABLE_DEMO_SWITCHER`

## 4. Verification Gates Executed

- `pnpm lint`: 14/14 packages passed (0 errors)
- `pnpm typecheck`: 15/15 packages passed (0 errors)
- `pnpm --filter @indisoftpro/config test`: 6 files, 47 tests passed
- `pnpm --filter @indisoftpro/services exec vitest run src/reports/__tests__/report-studio.test.ts src/notifications/__tests__/notifications.test.ts src/__tests__/automation-tenancy.test.ts src/__tests__/billing.test.ts src/__tests__/platform-billing.test.ts src/__tests__/tenant-idor.test.ts src/__tests__/security-hardening.test.ts`: 7 files, 43 tests passed
- `pnpm --filter @indisoftpro/auth test`: 3 files, 8 tests passed
- `pnpm --filter @indisoftpro/db exec vitest run src/__tests__/tenancy.test.ts src/__tests__/rls-meta.test.ts`: 2 files, 9 tests passed
- `pnpm build` & `pnpm qa:bundle-check`: both apps built (`2/2`) and `PASS: no QA session route or secret marker in either production bundle.`
- `pnpm demo:rebuild` & `pnpm demo:verify`: 14/14 checks PASS (`plan=scale, notifs=46 (approvals=37), canvas=1/1, studio=1+1`)
- Playwright E2E regression (`.next-qa`, `QA_MODE=1`):
  - `launch-p1-auth.spec.ts`, `launch-p2-onboarding-isolation.spec.ts`, `launch-p3-billing.spec.ts`, `launch-p6-alerts-toasts-canvas.spec.ts` (2 tests), `launch-p7-notifications.spec.ts`, `launch-p8-home-report-studio.spec.ts`, `launch-p9-prod-safety.spec.ts`, `no-raw-uuids.spec.ts`, `route-crawl.spec.ts`, `settings-rbac-lifecycle.spec.ts` passed (`11 passed` in multi-spec batch), and `launch-p5-command-palette.spec.ts` passed (`1 passed (46.8s)` on re-run after transient `CONNECTION_ENDED`).

## 5. Visual Evidence Inventory (`docs/launch/screens/`)

- `p1-signin.png`, `p1-enroll-passkey.png`, `p1-account-security.png`
- `p2-company-chooser.png`, `p2-onboarding-step1.png`, `p2-onboarding-step3.png`, `p2-onboarding-step4.png`
- `p3-billing-plans.png`, `p3-locked-banner.png`, `p3-trial-footer.png`
- `p4-cost-centres-grid.png`, `p4-reports-grid.png`, `p4-settings-backup.png`
- `p5-command-palette-actions.png`, `p5-command-palette-search.png`
- `p6-dev-ui-charts-emails.png`, `p6-dev-ui-studio.png`
- `p7-notifications-inbox.png`, `p7-notifications-popover.png`
- `p8-home-canvas.png`, `p8-report-studio-visual.png`, `p8-report-studio-sql.png`
