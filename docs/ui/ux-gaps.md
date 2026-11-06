# UX Gaps

> UX0 — P5.5 UI/UX Foundation. Verified findings vs. assumptions, each gap with severity, affected route/component, and planned resolution phase.

## Verified Findings

These are confirmed by inspecting the current codebase.

### Critical

| #   | Gap                                                            | Affected                                             | Evidence                                                                                                                                 | Resolution                                                            |
| --- | -------------------------------------------------------------- | ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| V1  | Mock data in product routes — 5 files import from `@/lib/mock` | Dashboard, Home, Reports, SetupChecklist, AppSidebar | `grep_search` confirms imports in `dashboard-view.tsx`, `page.tsx` (home), `reports-index.tsx`, `setup-checklist.tsx`, `app-sidebar.tsx` | UX1 — remove all imports, replace with real API calls or empty states |
| V2  | Dead Star button in SceneHeader — no handler, wrong icon       | All pages using SceneHeader                          | `scene-header.tsx` line 30-32: Button with `aria-label="Star"` and no `onClick`, uses `SparklesIcon` instead of a star icon              | UX1 — wire star functionality or remove button                        |
| V3  | Dead action button in EmptyScene — always disabled             | All empty states                                     | `empty-scene.tsx` line 34: `<Button disabled>` with no `onAction` or `actionHref` prop                                                   | UX1 — accept `actionHref` or `onAction` prop, remove `disabled`       |
| V4  | Notifications button has no handler                            | AppSidebar footer                                    | `app-sidebar.tsx` line 229-243: Button with no `onClick` or `render` prop                                                                | UX1 — wire notification centre or remove button                       |

### High

| #   | Gap                                          | Affected    | Evidence                                                                                                            | Resolution                                                   |
| --- | -------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| V5  | No breadcrumbs in shell                      | All routes  | Breadcrumb component exists in `packages/ui` but is not imported in shell                                           | UX1 — add breadcrumb bar below shell header                  |
| V6  | No notification centre                       | AppSidebar  | Notifications button exists but has no popover or page                                                              | UX1 — build notification centre                              |
| V7  | No company/FY context persistently visible   | All routes  | AccountMenu shows company switcher, but no persistent company/FY display in workspace                               | UX1 — add company and financial year to page header or shell |
| V8  | AccountMenu hand-builds ACCOUNTS_URL         | AccountMenu | `account-menu.tsx` line 36-37: `process.env.NEXT_PUBLIC_ACCOUNTS_URL` directly instead of `packages/config/urls.ts` | UX1 — use `urls.ts`                                          |
| V9  | No loading state on Home, Dashboard, Reports | 3 routes    | No `loading.tsx` files in these route directories                                                                   | UX1 — add loading.tsx with skeleton                          |
| V10 | No forbidden (403) state on any route        | All routes  | No `forbidden.tsx` or 403 handling                                                                                  | UX1 — add forbidden state pattern                            |
| V11 | No offline state on any route                | All routes  | No offline detection or UI                                                                                          | Defer to UX2                                                 |

### Medium

| #   | Gap                                       | Affected    | Evidence                                                    | Resolution                                     |
| --- | ----------------------------------------- | ----------- | ----------------------------------------------------------- | ---------------------------------------------- |
| V12 | Chat tab is placeholder text              | AppSidebar  | `app-sidebar.tsx` line 201-206: static paragraph            | Defer to UX1                                   |
| V13 | AI panel is placeholder                   | AppFrame    | `ai-panel.tsx` exists but is minimal                        | Defer to UX1                                   |
| V14 | SetupChecklist skip state not persisted   | SceneHeader | Local `useState` — resets on navigation                     | UX1 — persist in localStorage                  |
| V15 | InfoBanner dismiss state not persisted    | Home        | Local `useState` — resets on navigation                     | UX1 — persist in localStorage                  |
| V16 | ChartCard `Row` type too loose            | Dashboard   | `Record<string, string \| number>` allows any keys          | UX1 — tighten with typed config                |
| V17 | Smoke test checks for "Sample data" badge | E2E         | `smoke.spec.ts` line 42: `getByText("Sample data")`         | UX1 — remove assertion after mock data removal |
| V18 | Pagination component unused               | All tables  | `packages/ui/pagination.tsx` exists but no route imports it | UX1 — add to voucher list                      |
| V19 | Breadcrumb component unused               | Shell       | `packages/ui/breadcrumb.tsx` exists but no route imports it | UX1 — add to shell                             |

### Low

| #   | Gap                                      | Affected       | Evidence                             | Resolution                             |
| --- | ---------------------------------------- | -------------- | ------------------------------------ | -------------------------------------- |
| V20 | No keyboard shortcut documentation       | All routes     | No `docs/keyboard-shortcuts.md`      | UX0 — document in interaction contract |
| V21 | No accessibility targets documented      | All routes     | No WCAG target stated                | UX0 — document in interaction contract |
| V22 | No mobile responsive strategy documented | All routes     | No responsive breakpoints documented | UX0 — document in interaction contract |
| V23 | No interaction contracts documented      | All primitives | No `docs/ui/interaction-contract.md` | UX0 — create now                       |
| V24 | No UX acceptance matrix                  | All primitives | No `docs/ui/ux-acceptance-matrix.md` | UX0 — create now                       |
| V25 | No product navigation map                | All routes     | No `docs/product-navigation-map.md`  | UX0 — create now                       |

---

## Assumptions

These need verification in UX1 or later.

### Shell & Navigation

| #   | Assumption                                                           | Risk                                                | Verification                 |
| --- | -------------------------------------------------------------------- | --------------------------------------------------- | ---------------------------- |
| A1  | The coss Sidebar collapse animation works smoothly at 60fps          | Medium — jank on low-end devices                    | UX1 — profile sidebar toggle |
| A2  | The command palette search is fast enough for 100+ nav items         | Medium — current implementation filters client-side | UX1 — test with full nav     |
| A3  | The tabbed Apps/Reports/Chat layout in sidebar works for power users | Medium — may need flat nav                          | UX1 — user feedback          |
| A4  | The AI panel side-by-side layout works on 1280px viewport            | Medium — may need overlay on narrow screens         | UX1 — test at 1280px         |
| A5  | The AccountMenu company switcher fetch is fast enough                | Low — Supabase is local                             | UX1 — measure                |

### Components

| #   | Assumption                                                  | Risk                                          | Verification                    |
| --- | ----------------------------------------------------------- | --------------------------------------------- | ------------------------------- |
| A6  | coss Dialog provides focus trap and scroll lock             | Low — coss is built on Radix                  | UX1 — verify with screen reader |
| A7  | coss Table is sufficient for dense accounting data          | Medium — may need DataGrid for large datasets | UX1 — test with 100 rows        |
| A8  | Recharts is sufficient for all chart needs                  | Low — area and bar charts work                | UX1 — verify pie, donut needs   |
| A9  | The current token system covers all coss component variants | Low — tokens are comprehensive                | UX1 — audit unused variants     |
| A10 | Hugeicons + Phosphor icon sets cover all needed icons       | Medium — may miss accounting-specific icons   | UX1 — audit icon usage          |

### Patterns

| #   | Assumption                                                     | Risk                              | Verification                |
| --- | -------------------------------------------------------------- | --------------------------------- | --------------------------- |
| A11 | ChartCard's table toggle is the right pattern for chart detail | Medium — may need drill-down      | UX1 — user feedback         |
| A12 | KpiTile's format is sufficient for all KPI needs               | Low — simple and clean            | UX1 — verify with real data |
| A13 | RightRail's responsive width (xl:w-72) is correct              | Low — standard pattern            | UX1 — verify at breakpoints |
| A14 | SetupChecklist's popover pattern is discoverable               | Medium — may need onboarding tour | UX1 — user feedback         |

### Routes

| #   | Assumption                                                              | Risk                          | Verification                  |
| --- | ----------------------------------------------------------------------- | ----------------------------- | ----------------------------- |
| A15 | The voucher routes' loading.tsx pattern is sufficient                   | Low — Next.js streaming works | UX1 — verify streaming        |
| A16 | The settings tree navigation works for deep settings                    | Medium — may need search      | UX1 — test with full settings |
| A17 | The generic [module] empty state is sufficient for unimplemented routes | Low — clear message           | UX1 — verify copy             |

### Testing

| #   | Assumption                                         | Risk                           | Verification                       |
| --- | -------------------------------------------------- | ------------------------------ | ---------------------------------- |
| A18 | The route crawl test catches all console errors    | Medium — may miss async errors | UX1 — verify with artificial error |
| A19 | The smoke test covers the critical user path       | Low — 4 tests cover shell      | UX1 — verify coverage              |
| A20 | Playwright is sufficient for accessibility testing | Medium — may need axe-core     | UX1 — add axe test                 |

---

## Environment Limitations

| #   | Limitation                                         | Impact                                     | Workaround                   |
| --- | -------------------------------------------------- | ------------------------------------------ | ---------------------------- |
| E1  | Windows dev environment — no native `axe` CLI      | Accessibility testing requires browser     | Use Playwright with axe-core |
| E2  | No staging environment — only localhost            | Cannot test multi-tenant scenarios locally | Use synthetic data in tests  |
| E3  | No real bank statements for reconciliation testing | Cannot test bank reconciliation flow       | Use synthetic CSV fixtures   |
| E4  | No real GSTN portal access for e-invoice testing   | Cannot test IRN generation                 | Mock the QStash webhook      |

---

## Deferred Items

| #   | Item                                        | Reason                             | Target Phase |
| --- | ------------------------------------------- | ---------------------------------- | ------------ |
| D1  | Full notification centre with activity feed | Requires backend API               | UX1          |
| D2  | Company/FY persistent context               | Requires session API               | UX1          |
| D3  | Breadcrumb implementation                   | Requires route metadata            | UX1          |
| D4  | Offline state handling                      | Requires service worker            | UX2          |
| D5  | Forbidden (403) state pattern               | Requires RBAC                      | UX1          |
| D6  | AI panel functionality                      | Requires Vercel AI SDK integration | UX1          |
| D7  | Chat tab functionality                      | Requires AI conversation API       | UX2          |
| D8  | Pagination in voucher list                  | Requires server-side pagination    | UX1          |
| D9  | Saved views in reports                      | Requires backend persistence       | UX2          |
| D10 | Export functionality (CSV, XLSX)            | Requires export API                | UX2          |
