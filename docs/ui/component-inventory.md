# Component Inventory

> UX0 — P5.5 UI/UX Foundation. Every component, route, and test in the codebase, audited for reusability, accessibility, state coverage, duplication, and recommended action.

## Packages/UI — Shared Primitives (59 components)

All restyled with our Tailwind v4 tokens from `docs/posthog-ui-spec.md`. No hex colours or arbitrary px in components. Solid foundation.

| Component           | Implementation                                                       | Reusable | Accessibility Issues           | State Coverage    | Duplication | Action                             |
| ------------------- | -------------------------------------------------------------------- | -------- | ------------------------------ | ----------------- | ----------- | ---------------------------------- |
| `accordion`         | coss Accordion                                                       | Yes      | No issues                      | N/A               | None        | **Reuse**                          |
| `alert-dialog`      | coss AlertDialog                                                     | Yes      | No issues                      | N/A               | None        | **Reuse**                          |
| `alert`             | coss Alert with Title, Description, Action                           | Yes      | No issues                      | N/A               | None        | **Reuse**                          |
| `autocomplete`      | coss Autocomplete with popup, input, list, empty                     | Yes      | No issues                      | Empty state       | None        | **Reuse**                          |
| `avatar`            | coss Avatar with Image, Fallback                                     | Yes      | No issues                      | N/A               | None        | **Reuse**                          |
| `badge`             | coss Badge                                                           | Yes      | No issues                      | N/A               | None        | **Reuse**                          |
| `breadcrumb`        | coss Breadcrumb                                                      | Yes      | No issues                      | N/A               | None        | **Reuse** — not yet used in shell  |
| `button`            | coss Button (sizes, variants, chunky)                                | Yes      | No issues                      | Disabled, loading | None        | **Reuse**                          |
| `calendar`          | coss Calendar                                                        | Yes      | No issues                      | N/A               | None        | **Reuse**                          |
| `card`              | coss Card (Header, Title, Description, Panel)                        | Yes      | No issues                      | N/A               | None        | **Reuse**                          |
| `chart`             | Recharts wrapper (Container, Legend, Tooltip)                        | Yes      | `accessibilityLayer` on charts | N/A               | None        | **Reuse**                          |
| `checkbox`          | coss Checkbox                                                        | Yes      | No issues                      | N/A               | None        | **Reuse**                          |
| `checkbox-group`    | coss CheckboxGroup                                                   | Yes      | No issues                      | N/A               | None        | **Reuse**                          |
| `code-block`        | coss CodeBlock                                                       | Yes      | No issues                      | N/A               | None        | **Reuse**                          |
| `collapsible`       | coss Collapsible (Trigger, Panel)                                    | Yes      | No issues                      | N/A               | None        | **Reuse**                          |
| `combobox`          | coss Combobox with popup, input, list, empty                         | Yes      | No issues                      | Empty state       | None        | **Reuse**                          |
| `command`           | coss Command (dialog, input, list, items)                            | Yes      | No issues                      | Empty state       | None        | **Reuse**                          |
| `context-menu`      | coss ContextMenu                                                     | Yes      | No issues                      | N/A               | None        | **Reuse**                          |
| `dialog`            | coss Dialog (Header, Footer, Panel, Trigger)                         | Yes      | Focus trap, scroll lock        | N/A               | None        | **Reuse**                          |
| `drawer`            | coss Drawer (Header, Footer, Panel, Trigger)                         | Yes      | Focus trap                     | N/A               | None        | **Reuse**                          |
| `empty`             | coss Empty (Header, Media, Title, Description, Content)              | Yes      | No issues                      | N/A               | None        | **Reuse**                          |
| `field`             | coss Field (Label, Description, Error)                               | Yes      | No issues                      | N/A               | None        | **Reuse**                          |
| `fieldset`          | coss Fieldset                                                        | Yes      | No issues                      | N/A               | None        | **Reuse**                          |
| `form`              | coss Form                                                            | Yes      | No issues                      | N/A               | None        | **Reuse**                          |
| `frame`             | coss Frame                                                           | Yes      | No issues                      | N/A               | None        | **Reuse**                          |
| `group`             | coss Group                                                           | Yes      | No issues                      | N/A               | None        | **Reuse**                          |
| `icons`             | Centralized icon re-export (Hugeicons stroke, Phosphor fill/duotone) | Yes      | No issues                      | N/A               | None        | **Reuse**                          |
| `input`             | coss Input                                                           | Yes      | No issues                      | Disabled          | None        | **Reuse**                          |
| `input-group`       | coss InputGroup                                                      | Yes      | No issues                      | N/A               | None        | **Reuse**                          |
| `kbd`               | coss Kbd, KbdGroup                                                   | Yes      | No issues                      | N/A               | None        | **Reuse**                          |
| `label`             | coss Label                                                           | Yes      | No issues                      | N/A               | None        | **Reuse**                          |
| `menu`              | coss Menu (Trigger, Popup, Item, Group, Separator, Sub)              | Yes      | No issues                      | N/A               | None        | **Reuse**                          |
| `meter`             | coss Meter (Track, Indicator, Label, Value)                          | Yes      | No issues                      | N/A               | None        | **Reuse**                          |
| `number-field`      | coss NumberField (Input, Increment, Decrement, Group)                | Yes      | No issues                      | N/A               | None        | **Reuse**                          |
| `otp-field`         | coss OTPField                                                        | Yes      | No issues                      | N/A               | None        | **Reuse**                          |
| `pagination`        | coss Pagination                                                      | Yes      | No issues                      | N/A               | None        | **Reuse** — not yet used in routes |
| `popover`           | coss Popover (Trigger, Popup, Title, Description)                    | Yes      | No issues                      | N/A               | None        | **Reuse**                          |
| `preview-card`      | coss PreviewCard                                                     | Yes      | No issues                      | N/A               | None        | **Reuse**                          |
| `progress`          | coss Progress (Track, Indicator)                                     | Yes      | No issues                      | N/A               | None        | **Reuse**                          |
| `radio-group`       | coss RadioGroup                                                      | Yes      | No issues                      | N/A               | None        | **Reuse**                          |
| `scroll-area`       | coss ScrollArea                                                      | Yes      | No issues                      | N/A               | None        | **Reuse**                          |
| `section-label`     | coss SectionLabel                                                    | Yes      | No issues                      | N/A               | None        | **Reuse**                          |
| `segmented-control` | coss SegmentedControl                                                | Yes      | No issues                      | N/A               | None        | **Reuse**                          |
| `select`            | coss Select                                                          | Yes      | No issues                      | N/A               | None        | **Reuse**                          |
| `separator`         | coss Separator                                                       | Yes      | No issues                      | N/A               | None        | **Reuse**                          |
| `sheet`             | coss Sheet                                                           | Yes      | Focus trap                     | N/A               | None        | **Reuse**                          |
| `sidebar`           | coss Sidebar (Header, Content, Footer, Menu, Group)                  | Yes      | No issues                      | Collapsed state   | None        | **Reuse**                          |
| `skeleton`          | coss Skeleton                                                        | Yes      | No issues                      | Loading state     | None        | **Reuse**                          |
| `slider`            | coss Slider                                                          | Yes      | No issues                      | N/A               | None        | **Reuse**                          |
| `spinner`           | coss Spinner                                                         | Yes      | No issues                      | Loading state     | None        | **Reuse**                          |
| `switch`            | coss Switch                                                          | Yes      | No issues                      | N/A               | None        | **Reuse**                          |
| `table`             | coss Table (Header, Body, Row, Cell, Head)                           | Yes      | No issues                      | N/A               | None        | **Reuse**                          |
| `tabs`              | coss Tabs (List, Tab)                                                | Yes      | No issues                      | N/A               | None        | **Reuse**                          |
| `textarea`          | coss Textarea                                                        | Yes      | No issues                      | N/A               | None        | **Reuse**                          |
| `toast`             | coss Toast                                                           | Yes      | No issues                      | N/A               | None        | **Reuse**                          |
| `toggle`            | coss Toggle                                                          | Yes      | No issues                      | Pressed state     | None        | **Reuse**                          |
| `toggle-group`      | coss ToggleGroup                                                     | Yes      | No issues                      | N/A               | None        | **Reuse**                          |
| `toolbar`           | coss Toolbar                                                         | Yes      | No issues                      | N/A               | None        | **Reuse**                          |
| `tooltip`           | coss Tooltip (Trigger, Popup)                                        | Yes      | No issues                      | N/A               | None        | **Reuse**                          |

**Helpers:**

| File                  | Purpose                             | Action    |
| --------------------- | ----------------------------------- | --------- |
| `lib/highlighter.tsx` | Syntax highlighting for code blocks | **Reuse** |
| `lib/utils.ts`        | `cn()` className merge              | **Reuse** |

---

## Shell Components (7 files)

| Component          | File                   | Implementation                                                                                                                                     | Issues                                                                                                                         | Action                                              |
| ------------------ | ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------- |
| **AppSidebar**     | `app-sidebar.tsx`      | Collapsible sidebar with tabbed Apps/Reports/Chat nav, starred section, command palette, account menu, footer with collapse/notifications/settings | **Imports `reports` from `@/lib/mock`** (rule 4 violation). Notifications button has no handler. Chat tab is placeholder text. | **Refactor** — remove mock data, wire notifications |
| **AppFrame**       | `app-frame.tsx`        | SidebarProvider + SidebarInset + AI panel layout                                                                                                   | No issues                                                                                                                      | **Reuse**                                           |
| **SceneHeader**    | `scene-header.tsx`     | Page title, icon, star button, AI toggle, setup checklist                                                                                          | Star button is dead (no handler, uses SparklesIcon instead of StarIcon).                                                       | **Refactor** — wire or remove star button           |
| **CommandPalette** | `command-palette.tsx`  | Ctrl+K dialog with grouped navigation search, AI fallback                                                                                          | Works well. Limited to static nav items.                                                                                       | **Reuse** — extend in UX1                           |
| **AccountMenu**    | `account-menu.tsx`     | Company switcher, account/profile settings, sign out. Fetches memberships from API. Identicon fallbacks.                                           | Hand-built `ACCOUNTS_URL` from env instead of `packages/config/urls.ts`.                                                       | **Refactor** — use `urls.ts`                        |
| **AiPanel**        | `ai-panel.tsx`         | AI assistant side panel                                                                                                                            | Placeholder                                                                                                                    | **Defer** to UX1                                    |
| **AiPanelContext** | `ai-panel-context.tsx` | React context for AI panel open/close state                                                                                                        | No issues                                                                                                                      | **Reuse**                                           |

---

## Pattern Components (8 files)

| Component          | File                  | Implementation                                                            | Issues                                                                                        | Action                                                               |
| ------------------ | --------------------- | ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| **ChartCard**      | `chart-card.tsx`      | Recharts area/bar chart with table toggle, SampleBadge                    | Uses mock data via SampleBadge. `Row` type is `Record<string, string \| number>` — too loose. | **Refactor** — tighten types, remove SampleBadge from product routes |
| **EmptyScene**     | `empty-scene.tsx`     | Empty state wrapper with icon, title, description, optional action button | Action button is `disabled` — **dead control**. No real `href` or `onClick`.                  | **Refactor** — accept `actionHref` or `onAction` prop                |
| **FilterBar**      | `filter-bar.tsx`      | Simple flex layout wrapper with start/end slots                           | No filtering logic — pure layout.                                                             | **Reuse** as layout primitive                                        |
| **InfoBanner**     | `info-banner.tsx`     | Dismissible info banner with icon, text, optional action                  | State is local — dismissed state not persisted.                                               | **Reuse** — add localStorage persistence later                       |
| **KpiTile**        | `kpi-tile.tsx`        | Card with label, formatted value, prior comparison                        | Uses `formatINRCompact` from i18n. No issues.                                                 | **Reuse**                                                            |
| **RightRail**      | `right-rail.tsx`      | Aside with title and children, responsive width                           | No issues.                                                                                    | **Reuse**                                                            |
| **SampleBadge**    | `sample-badge.tsx`    | Outline badge reading "Sample data"                                       | **Must not appear in product routes** — rule 4 violation when used with mock data.            | **Keep** only in /dev/gallery                                        |
| **SetupChecklist** | `setup-checklist.tsx` | Quick start popover with progress, steps, locked items, AI suggestions    | **Imports `checklist` from `@/lib/mock`** (rule 4 violation). Local skip state not persisted. | **Refactor** — remove mock data, persist skip state                  |

---

## Product Routes (9 routes, 24 files)

| Route                                   | Files                                                               | Implementation                                                  | State Coverage                                                      | Issues                                                                                                             | Action                          |
| --------------------------------------- | ------------------------------------------------------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------- |
| **Home** `/`                            | `page.tsx`                                                          | Welcome page with KPI tiles, setup checklist, info banner       | Empty: yes (via EmptyScene). Loading: no. Error: no. Forbidden: no. | **Imports `mockUser` from `@/lib/mock`** (rule 4 violation). Uses SampleBadge.                                     | **Refactor** — remove mock data |
| **Dashboard** `/dashboard`              | `page.tsx`, `dashboard-view.tsx`                                    | KPI tiles, sales trend chart, ageing chart, top customers table | Empty: no. Loading: no. Error: no.                                  | **Imports `kpis`, `salesTrend`, `ageing`, `topCustomers` from `@/lib/mock`** (rule 4 violation). Uses SampleBadge. | **Refactor** — remove mock data |
| **Reports** `/reports`                  | `page.tsx`, `reports-index.tsx`                                     | Report catalogue with table, checkboxes, AI panel               | Empty: no. Loading: no. Error: no.                                  | **Imports `reports` from `@/lib/mock`** (rule 4 violation). Uses SampleBadge.                                      | **Refactor** — remove mock data |
| **Settings** `/settings/[[...section]]` | `page.tsx`, `settings-tree.tsx`                                     | Settings tree navigation                                        | Empty: no. Loading: no. Error: no.                                  | No issues with mock data.                                                                                          | **Reuse**                       |
| **Vouchers List** `/vouchers`           | `page.tsx`, `vouchers-list-client.tsx`, `loading.tsx`, `error.tsx`  | Voucher list placeholder                                        | Loading: yes. Error: yes. Empty: via EmptyScene.                    | No mock data.                                                                                                      | **Reuse**                       |
| **Voucher New** `/vouchers/new`         | `page.tsx`, `loading.tsx`, `error.tsx`                              | New voucher form placeholder                                    | Loading: yes. Error: yes.                                           | No mock data.                                                                                                      | **Reuse**                       |
| **Voucher Detail** `/vouchers/[id]`     | `page.tsx`, `voucher-detail-client.tsx`, `loading.tsx`, `error.tsx` | Voucher detail placeholder                                      | Loading: yes. Error: yes.                                           | No mock data.                                                                                                      | **Reuse**                       |
| **Import Centre** `/import/[jobId]`     | `page.tsx`, `import-centre-view.tsx`, `loading.tsx`, `error.tsx`    | Import job status page                                          | Loading: yes. Error: yes.                                           | No mock data.                                                                                                      | **Reuse**                       |
| **Generic Module** `/[module]`          | `page.tsx`                                                          | Catch-all empty state for unimplemented modules                 | Empty: yes.                                                         | No mock data.                                                                                                      | **Reuse**                       |
| **Shell Layout**                        | `layout.tsx`                                                        | AppFrame wrapper                                                | N/A                                                                 | No issues.                                                                                                         | **Reuse**                       |

### Mock Data Violations (Rule 4)

5 files import from `@/lib/mock` in product routes:

1. `apps/app/src/app/(shell)/dashboard/dashboard-view.tsx` — `ageing`, `kpis`, `salesTrend`, `topCustomers`
2. `apps/app/src/app/(shell)/page.tsx` — `mockUser`
3. `apps/app/src/app/(shell)/reports/reports-index.tsx` — `ReportRow`, `reports`
4. `apps/app/src/components/patterns/setup-checklist.tsx` — `checklist`
5. `apps/app/src/components/shell/app-sidebar.tsx` — `reports`

**Action:** All must be removed. Replace with real API calls or empty states. The `src/lib/mock.ts` file itself is fine — it just must not be imported by product routes.

---

## E2E Tests (2 files)

| Test            | File                  | Coverage                                                                                                                    | Issues                                                                          | Action                                      |
| --------------- | --------------------- | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ------------------------------------------- |
| **Smoke**       | `smoke.spec.ts`       | Shell: home, sidebar collapse, command palette, AI panel, sample data, Hindi locale, accounts onboarding, dev gallery toast | 4 tests. Checks for "Sample data" badge — will break when mock data is removed. | **Refactor** — remove sample data assertion |
| **Route Crawl** | `route-crawl.spec.ts` | Crawls 8 roots, follows same-origin links, checks for console errors and 4xx                                                | No issues.                                                                      | **Reuse**                                   |

---

## /dev/ui Gallery

| File          | Lines | Purpose                                                                                                                                           | Issues                                     | Action    |
| ------------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ | --------- |
| `gallery.tsx` | 949   | Comprehensive showcase of all shared primitives with tokens, type scale, icons, shell variants, nav states, statuses, overlays, responsive states | No issues. Mock fixtures are allowed here. | **Reuse** |

---

## Summary

### What's Working Well

- **59 coss-based components** in `packages/ui` provide a solid, tokenized foundation
- **Shell** is PostHog-inspired with collapsible sidebar, command palette, account menu, AI panel
- **Token system** is clean — no hex colours or arbitrary px in components
- **Icons** are centralized through `packages/ui/icons` with lint rule
- **Gallery** at `/dev/ui` validates all primitives visually
- **Voucher routes** have loading.tsx and error.tsx files — good state coverage pattern
- **Route crawl** e2e test catches console errors and 4xx

### Critical Gaps

| Gap                                          | Severity                        | Affected                                             | Resolution Phase       |
| -------------------------------------------- | ------------------------------- | ---------------------------------------------------- | ---------------------- |
| Mock data in 5 product route files           | **Critical** — rule 4 violation | Dashboard, Home, Reports, SetupChecklist, AppSidebar | UX0 (docs) / UX1 (fix) |
| Dead Star button in SceneHeader              | High                            | All pages using SceneHeader                          | UX1                    |
| Dead action button in EmptyScene             | High                            | All empty states                                     | UX1                    |
| Notifications button has no handler          | Medium                          | AppSidebar footer                                    | UX1                    |
| No breadcrumbs in shell                      | Medium                          | All routes                                           | UX1                    |
| No notification centre                       | Medium                          | AppSidebar                                           | UX1                    |
| No company/FY context persistently visible   | Medium                          | All routes                                           | UX1                    |
| AccountMenu hand-builds ACCOUNTS_URL         | Medium                          | AccountMenu                                          | UX1                    |
| No loading state on Home, Dashboard, Reports | Medium                          | 3 routes                                             | UX1                    |
| No forbidden/offline states on any route     | Medium                          | All routes                                           | UX1                    |
| Breadcrumb component exists but unused       | Low                             | Shell                                                | UX1                    |
| Pagination component exists but unused       | Low                             | All tables                                           | UX1                    |
| Chat tab is placeholder                      | Low                             | AppSidebar                                           | Defer to UX1           |
| AI panel is placeholder                      | Low                             | AppFrame                                             | Defer to UX1           |
| SetupChecklist skip state not persisted      | Low                             | SceneHeader                                          | UX1                    |
| InfoBanner dismiss state not persisted       | Low                             | Home                                                 | UX1                    |

### Duplication

- No duplicated implementations found. All routes use shared primitives from `packages/ui`.
- No one-off table or form implementations in product routes.

### Component Ownership

| Owner                              | Components                                                                                    |
| ---------------------------------- | --------------------------------------------------------------------------------------------- |
| `packages/ui`                      | All 59 shared primitives + icons + utils                                                      |
| `apps/app/src/components/shell`    | AppSidebar, AppFrame, SceneHeader, CommandPalette, AccountMenu, AiPanel                       |
| `apps/app/src/components/patterns` | ChartCard, EmptyScene, FilterBar, InfoBanner, KpiTile, RightRail, SampleBadge, SetupChecklist |

### Action Categories

| Action                        | Count | Components                                                                                                                                                                                                                 |
| ----------------------------- | ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Reuse** (no changes needed) | 55    | Most packages/ui primitives, AppFrame, AiPanelContext, FilterBar, InfoBanner, KpiTile, RightRail, Settings routes, Voucher routes, Import route, generic module, gallery, route crawl                                      |
| **Refactor** (needs changes)  | 8     | AppSidebar (mock data), SceneHeader (dead star), AccountMenu (URL), SetupChecklist (mock data), EmptyScene (dead button), ChartCard (types), Home/Dashboard/Reports routes (mock data), smoke test (sample data assertion) |
| **Replace**                   | 0     | —                                                                                                                                                                                                                          |
| **Defer**                     | 2     | AiPanel (placeholder), Chat tab (placeholder)                                                                                                                                                                              |
