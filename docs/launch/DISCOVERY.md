# Launch-Blocker Discovery (`Phase 0`)

Date: 2026-11-21
Branch baseline: `main` fast-forwarded to `demo-company` (`677d39c0`)

## 1. Authentication, Sessions & Domains

- **Auth Engine**: Better Auth (`packages/auth/src/auth.ts`, `packages/auth/src/config.ts`). Currently configures Google OAuth + database sessions (`indisoftpro` cookie prefix, `activeCompanyId` additional session field). `emailAndPassword.enabled = false`. Missing: email OTP flow, passkeys (WebAuthn), optional password sign-in, step-up re-auth, TOTP UI, device/session list UI in `/account`, recovery email.
- **Cross-App Session Sharing**:
  - `apps/accounts` (`http://localhost:3001`) serves Better Auth `/api/auth/[...all]` (`apps/accounts/src/app/api/auth/[...all]/route.ts`), `/sign-in`, `/onboarding`, `/logout`.
  - `apps/app` (`http://localhost:3000`) runs `apps/app/src/proxy.ts` checking `auth.api.getSession({ headers: request.headers })` and redirecting unauthenticated requests to `${ACCOUNTS_URL}/sign-in?next=...`.
  - **Defects observed**:
    - `apps/accounts/src/app/page.tsx` does NOT check for an existing authenticated session; signed-in users see the login form.
    - `apps/app/src/components/shell/popovers/user-menu-popover.tsx:85` calls `fetch("/api/auth/sign-out", { method: "POST" })` without `Content-Type: application/json`, returning HTTP `415` in dev logs (`POST /api/auth/sign-out 415`).
    - No `Cache-Control: private, no-store` header on authenticated responses in `proxy.ts`, no bfcache `pageshow` guard, and no cross-tab logout broadcast.
    - Open-redirect handling uses `next` in `accounts` (`callbackFor`) without full origin/path parity with `return_to` across both apps.

## 2. Company Context & Onboarding

- **Company Resolution**: `apps/app/src/lib/tenant-context.ts` resolves the active company exclusively from `session.session.activeCompanyId` (with `membership` check and fallback to most recent non-demo membership). Opening two companies in two browser tabs causes last-writer-wins overwrites on `session.activeCompanyId`.
- **Company URLs**: App routes live directly at `/(shell)/**` (`/sales`, `/items`, `/vouchers`, etc.) without `/c/{companyHandle}` scoping.
- **Onboarding**: `apps/accounts/src/app/onboarding/**` (`onboarding-wizard.tsx`, steps for how-to-start, GSTIN lookup, logo, file upload, Tally bridge, review, finish). Missing welcome role/tool discovery step, company handle assignment, resumable server progress across reload, and integrated trial/plan step.

## 3. Billing, Trial & Entitlements

- **Flags & Guards**: `apps/app/src/lib/billing-flag.ts` (`isBillingEnabled()` defaults `true`, opt-out via `"false"`/`"0"`). `packages/auth/src/entitlement.ts` has legacy `"free"` plan logic bypassed when `NODE_ENV !== "production"`.
- **Billing Service**: `packages/services/src/billing/{types,provider,service,entitlements,dunning,gst-invoice,proration}.ts` and `packages/db/src/schema/plan.ts`. Currently uses tier names `starter | growth | pro | enterprise` with artificial voucher caps (`max_entries_per_month`) and lacks `setup` / `locked` states, ₹20/₹99/₹199/₹399 promo redemption uniqueness checks, CPC/Budget/Allocation/Report Studio entitlements, and server-side guards in all write paths.
- **Billing UI**: `apps/app/src/app/(shell)/billing/{page,billing-client,actions}.tsx` and `apps/app/src/app/(shell)/billing/plans/{page,plans-client}.tsx` (currently `plans-client.tsx` uses ad-hoc `<Table>`).

## 4. Data Grid, Filter Bar, Raw UUIDs, API Settings & Chart Palette

- **Canonical DataGrid & Filter UI**:
  - Canonical implementation: `apps/app/src/modules/stock/items-screen.tsx` + `packages/ui/src/components/reui/data-grid/*` + `packages/ui/src/components/patterns/{data-toolbar,saved-view-tabs,column-manager}.tsx` + `packages/ui/src/lib/table-query.ts`.
  - **Already on `DataGrid` + `DataToolbar`**: `items-screen.tsx`, `stock-screen.tsx`, `parties-screen.tsx`, `entries-grid.tsx`, `purchase-orders-grid.tsx`, `grns-grid.tsx`, `bank-screen.tsx`.
  - **On `DataGrid` without unified chip `DataToolbar`**: `activity-grid.tsx`, `billing-client.tsx`, `import-centre-view.tsx`, `item-detail-grids.tsx`, `flat-ledger-grid.tsx`, `ledger-vouchers-sheet.tsx`, `automation-screen.tsx`, `gst-workspace.tsx`, `invoice-queue.tsx`, `rates-screen.tsx`, `import-hub-screen.tsx`, `party-profile.tsx`, `company-settings-panels.tsx`, `fiscal-year-settings.tsx`.
  - **Bypassing `DataGrid` with raw `<Table>`**: `modules/cpc/centres-workspace.tsx`, `modules/cpc/budgets-workspace.tsx`, `modules/cpc/allocations-workspace.tsx`, `modules/cpc/needs-allocation-screen.tsx`, `modules/cpc/cpc-settings-panel.tsx`, `modules/gst/tds-tcs-screen.tsx`, `modules/procurement/po-release-strategy-builder.tsx`, `billing/plans/plans-client.tsx`, `dashboard/dashboard-view.tsx`, `reports/reports-index.tsx`, `reports/report-view.tsx`. (Voucher entry & A4 paper previews use specialized form/document tables.)
- **Raw UUID Bug**: `apps/app/src/modules/cpc/centres-workspace.tsx:1033` renders `{row.ownerUserId ?? "Unassigned"}` directly in Cost Centres and Profit Centres tables.
- **API / Developer Settings**: Present in `apps/app/src/app/(shell)/settings/[[...section]]/settings-tree.tsx` (`id: "developer"`), `page.tsx`, `actions.ts`, `modules/settings/company-settings-panels.tsx` (`DeveloperSettingsPanel`), `config/nav-manifest.ts` (`settings.developer`), and referenced in `e2e/settings-rbac-lifecycle.spec.ts` / `e2e/no-dead-controls.spec.ts`.
- **Chart Palette**: `packages/ui/src/components/ui/chart.tsx` and `packages/ui/src/styles/globals.css`. Lacks dedicated `--chart-neutral` / `--chart-neutral-strong` / 8-color color-blind-safe semantic tokens verified for WCAG `>= 3:1` contrast.

## 5. Command Palette (`Ctrl+K`)

- **File**: `apps/app/src/components/shell/command-palette.tsx` (`1,101` lines).
- **Spacing Bug**: Line `980` renders `<HighlightMatch text={item.title} query={query} />` directly inside `<span className="flex items-center gap-1.5 truncate text-sm text-foreground">`, causing Flexbox `gap-1.5` (`6px`) to separate the `<strong>` match span from adjacent text fragments (`"Sal es"`, `"Sal es › Sales register"`).
- **UI Gaps**: Missing `/` category filter popup trigger, real `<Kbd>` keycaps for `Ctrl ⇧ ↵` open-in-new-tab, per-type icon distinction across accounts/parties/items/entries/actions, and Shopify-style grouped empty/no-result states with company-scoped `/c/{handle}` links.

## 6. Toasts, Alerts & Dev Design Canvas

- **Toasts**: `packages/ui/src/components/ui/toast.tsx` (328 lines, built on `@base-ui/react/toast`). Lacks central JSON+CSS token configuration, named animation presets (`Subtle`, `Slide`, `Spring`, `Fade`), `promise()`/`warning`/`info`/`persistent` ergonomic helpers, pause-on-hidden, max-3 stacking controls, and swipe/Esc parity across both apps.
- **Alerts**: `packages/ui/src/components/ui/alert.tsx` (85 lines). Needs `page`, `card`, `inline`, `compact`, `neutral`/`critical` variants and optional dismissible/persisted dismissal support.
- **Dev Design Canvas**: `apps/app/src/app/dev/ui/{page,gallery}.tsx` (gated in prod via `NODE_ENV === "production" && ENABLE_DEV_UI !== "1" -> notFound()`). Currently 2,214 lines showcasing components; needs interactive Alerts & Toasts token studio + Chart Palette showcase + Transactional Email Templates preview.

## 7. Notifications & Inbox

- **Schema & Service**: `packages/db/src/schema/automation.ts` has minimal `notification` table (`companyId`, `kind`, `title`, `body`, `link`, `dedupeKey`, `readAt`). Missing `notification_event`, `notification_preference`, `notification_delivery`, user-scoping, categories (`action_required`, `mention`, `alert`, `update`), snooze/archive, inline PO approval actions, SSE live stream, and a dedicated Inbox page (`/notifications`).
- **Popover**: `apps/app/src/components/shell/popovers/alerts-popover.tsx` polls via server action `getAutomationOverviewAction()` on open.

## 8. Home Dashboard & Reporting

- **Home**: `apps/app/src/app/(shell)/home-view.tsx` (`2,004` lines) + `apps/app/src/lib/dashboard-data.ts`. Static layout without 12-column drag/resize grid, breakpoint persistence, card gallery drawer, or custom Report Studio cards.
- **Reports**: `apps/app/src/modules/reports/**` & `packages/services/src/reports/**`. Standard financial/GST/CPC reports exist, but visual + guarded SQL Report Studio (`reporting.rpt_*` views + AST SQL guard + AI query helper) does not yet exist.
