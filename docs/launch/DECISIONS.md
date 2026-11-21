# Indisoftpro Launch-Blocker Decisions Log

1. `main` is fast-forwarded to `demo-company` (`677d39c0`); each phase P0..P9 lands via short-lived `launch/p<n>-<slug>` branch and `--ff-only` merge back into `main` without pushing.
2. Env-driven origins support both `ACCOUNTS_ORIGIN`/`APP_ORIGIN` and existing `ACCOUNTS_URL`/`APP_URL` as fallback aliases so existing dev `.env` and CI configs never break.
3. Localhost auth cookies remain host-only (`COOKIE_DOMAIN` unset) since browsers share localhost cookies across `:3000` and `:3001`; production requires `HTTPS` and explicit `COOKIE_DOMAIN`.
4. `emailAndPassword.enabled` remains compatible for optional user-set passwords while primary sign-in uses unified email -> 6-digit OTP (10-min expiry, 5 max attempts, 30s cooldown) or Passkey (WebAuthn).
5. Phone OTP (WhatsApp/SMS) and Apple sign-in are disabled by default behind `NEXT_PUBLIC_AUTH_PHONE_OTP_ENABLED` and `NEXT_PUBLIC_AUTH_APPLE_ENABLED`; Facebook login is omitted as instructed.
6. Multi-tab logout synchronization uses `BroadcastChannel("isp_auth_channel")` + `localStorage` storage event fallback + `pageshow` bfcache revalidation + `Cache-Control: private, no-store` on authenticated HTML/API responses.
7. Company-scoped URLs `/c/{companyHandle}/...` rewrite internally in `apps/app/src/proxy.ts` to `(shell)` routes with header `x-isp-company-handle`, preserving SSR & Server Action routing while guaranteeing URL-wins multi-tab isolation.
8. Unrecognised or unauthorized `/c/{handle}` routes return HTTP 404 (not 403) to prevent company-handle enumeration; renamed handles stay in `company.previous_handles` and 308-redirect to the current handle.
9. Demo companies retain deterministic handles (`aranya-crafts`, `sharma-tiffin`) and always evaluate to active `Scale` entitlements with all demo features enabled (`is_demo = true`).
10. Plan catalog consolidates in `packages/auth/src/plans.ts` (`starter` ₹299/mo, `growth` ₹799/mo, `pro` ₹1,799/mo, `scale` ₹3,999/mo excl. GST; annual = 10× monthly; promo 14-day prices ₹20/₹99/₹199/₹399 incl. 18% GST; zero voucher caps).
11. `FREE_SETUP_DAYS = 3` precedes payment/trial activation; overdue renewals enter `past_due` (7-day grace, writes allowed) then `locked` (writes blocked with unlock CTA, exports/downloads always allowed).
12. Cashfree gateway integration stays behind a provider adapter with `MockSandboxProvider` active in automated tests and local sandbox; RBI e-mandate pre-debit notice timing logged in `docs/billing/CA-REVIEW.md`.
13. All `ownerUserId`, `partyId`, `costCentreId`, `profitCentreId`, and other foreign keys must render through `<EntityCell>` or pre-resolved display names; raw UUIDs in visible UI or CSV exports are treated as failures.
14. Operational index tables migrate to the shared ReUI `DataGrid` + chip `DataToolbar` + `SavedViewTabs`; voucher entry line grids and A4 paper previews remain specialized document editors.
15. Settings `"developer"` / `"API"` routes and navigation entries are completely removed (`404`); company deletion/danger controls move into `Business profile` and `Connected accounts & backup` after step-up re-auth.
16. Chart tokens `--chart-neutral` (`#78757a` light / `#a1a1aa` dark), `--chart-neutral-strong`, and color-blind-safe `--chart-1..8` live centrally in `packages/ui/src/styles/globals.css` and `@indisoftpro/ui` theme helper.
17. Command palette match highlight bug fixed by isolating `<HighlightMatch>` inside an inline `<span>` outside Flex `gap-*` containers and rendering matches as single inline `<mark>` nodes with zero spacing changes.
18. Toast & alert motion/tokens centralize in `packages/ui/src/tokens/alerts-toasts.json` + CSS variables consumed by `toast.tsx` and `alert.tsx`, with live token editing and dev-only disk save in `/dev/ui`.
19. Notifications upgrade to an event-driven pipeline (`notification_event`, `notification`, `notification_preference`, `notification_delivery`) with SSE live stream + polling fallback and inline PO approval actions.
20. Home canvas implements a native zero-extra-dependency 12-column responsive drag/resize grid with keyboard arrow move/resize and undo/redo, powered strictly by `@indisoftpro/services` reporting helpers.
21. Report Studio SQL mode strictly enforces an allowlisted `reporting.rpt_*` view schema, AST read-only single-SELECT parser guard, `BEGIN READ ONLY` + `statement_timeout = 5000ms` + `EXPLAIN` cost guard + `SET LOCAL` RLS tenant/centre variables.
22. Home Canvas stores per-user layout and company custom card definitions in Postgres (`dashboard_layout`, `dashboard_custom_card`) with full-grid fallback presets (`Owner`, `Accountant`, `Sales Ops`, `Minimal`) and company-prefixed links via `useCompanyHref()`.
