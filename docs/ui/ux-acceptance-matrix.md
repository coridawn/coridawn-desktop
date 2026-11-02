# UX Acceptance Matrix

> UX0 — P5.5 UI/UX Foundation. Per-primitive acceptance criteria: API, keyboard behaviour, focus handling, mobile behaviour, states, test file, and screenshot story. Plus a route/feature matrix distinguishing current real functionality from future work.

---

## Shared Primitive Matrix

### Button

| Criterion      | Requirement                                                       |
| -------------- | ----------------------------------------------------------------- |
| **API**        | `variant`, `size`, `disabled`, `loading`, `render` (no `asChild`) |
| **Keyboard**   | Enter/Space activates; Tab focuses                                |
| **Focus**      | Visible focus ring; no focus loss on click                        |
| **Mobile**     | Minimum 44x44px touch target                                      |
| **States**     | Default, Hover, Pressed, Disabled, Loading (spinner)              |
| **Test**       | `packages/ui/src/__tests__/button.test.tsx` (existing)            |
| **Screenshot** | `/dev/ui` gallery shows all variants and sizes                    |

### Table

| Criterion      | Requirement                                                               |
| -------------- | ------------------------------------------------------------------------- |
| **API**        | `Table`, `TableHeader`, `TableBody`, `TableRow`, `TableCell`, `TableHead` |
| **Keyboard**   | Arrow keys navigate (role=grid); Space selects row; Ctrl+A selects all    |
| **Focus**      | Visible focus ring on cell; focus trapped during edit                     |
| **Mobile**     | Horizontal scroll; critical columns pinned                                |
| **States**     | Loading (skeleton), Empty, Error, Normal                                  |
| **Test**       | `packages/ui/src/__tests__/table.test.tsx` (existing)                     |
| **Screenshot** | `/dev/ui` gallery shows dense table with tabular nums                     |

### Dialog

| Criterion      | Requirement                                                                             |
| -------------- | --------------------------------------------------------------------------------------- |
| **API**        | `Dialog`, `DialogTrigger`, `DialogPopup`, `DialogPanel`, `DialogHeader`, `DialogFooter` |
| **Keyboard**   | Escape closes; Tab cycles; focus trapped                                                |
| **Focus**      | Trapped within dialog; restored to trigger on close                                     |
| **Mobile**     | Full-screen dialog                                                                      |
| **States**     | Open, Closed, Loading (in form)                                                         |
| **Test**       | `packages/ui/src/__tests__/dialog.test.tsx` (existing)                                  |
| **Screenshot** | `/dev/ui` gallery shows dialog with form                                                |

### Drawer

| Criterion      | Requirement                                             |
| -------------- | ------------------------------------------------------- |
| **API**        | `Drawer`, `DrawerTrigger`, `DrawerPopup`, `DrawerPanel` |
| **Keyboard**   | Escape closes; Tab cycles; focus trapped                |
| **Focus**      | Trapped within drawer; restored on close                |
| **Mobile**     | Full-screen drawer                                      |
| **States**     | Open, Closed                                            |
| **Test**       | `packages/ui/src/__tests__/drawer.test.tsx` (existing)  |
| **Screenshot** | `/dev/ui` gallery shows drawer                          |

### Form + Field

| Criterion      | Requirement                                                                 |
| -------------- | --------------------------------------------------------------------------- |
| **API**        | `Form`, `Field`, `FieldLabel`, `FieldDescription`, `FieldError`, `Fieldset` |
| **Keyboard**   | Tab navigates; Enter submits (single-line); Escape warns (unsaved)          |
| **Focus**      | First field on mount; first error on submit fail; trapped in dialog         |
| **Mobile**     | Single column; full-screen in dialog                                        |
| **States**     | Default, Focused, Error, Disabled, Loading                                  |
| **Test**       | `packages/ui/src/__tests__/form.test.tsx` (existing)                        |
| **Screenshot** | `/dev/ui` gallery shows form with validation                                |

### Combobox

| Criterion      | Requirement                                                                  |
| -------------- | ---------------------------------------------------------------------------- |
| **API**        | `Combobox`, `ComboboxInput`, `ComboboxList`, `ComboboxItem`, `ComboboxEmpty` |
| **Keyboard**   | Arrow keys navigate; Enter selects; Escape closes; Type to filter            |
| **Focus**      | Trapped in list when open; restored to input on close                        |
| **Mobile**     | Full-screen dropdown                                                         |
| **States**     | Open, Closed, Empty, Loading, Disabled                                       |
| **Test**       | `packages/ui/src/__tests__/combobox.test.tsx` (existing)                     |
| **Screenshot** | `/dev/ui` gallery shows combobox                                             |

### Select

| Criterion      | Requirement                                                           |
| -------------- | --------------------------------------------------------------------- |
| **API**        | `Select`, `SelectTrigger`, `SelectValue`, `SelectPopup`, `SelectItem` |
| **Keyboard**   | Arrow keys navigate; Enter selects; Escape closes                     |
| **Focus**      | Trapped in list when open                                             |
| **Mobile**     | Full-screen dropdown                                                  |
| **States**     | Open, Closed, Disabled                                                |
| **Test**       | `packages/ui/src/__tests__/select.test.tsx` (existing)                |
| **Screenshot** | `/dev/ui` gallery shows select                                        |

### Input

| Criterion      | Requirement                                           |
| -------------- | ----------------------------------------------------- |
| **API**        | `Input` with standard HTML input props                |
| **Keyboard**   | Standard text input                                   |
| **Focus**      | Visible focus ring                                    |
| **Mobile**     | Full-width; keyboard pushes content                   |
| **States**     | Default, Focused, Error, Disabled, Readonly           |
| **Test**       | `packages/ui/src/__tests__/input.test.tsx` (existing) |
| **Screenshot** | `/dev/ui` gallery shows input variants                |

### Checkbox

| Criterion      | Requirement                                              |
| -------------- | -------------------------------------------------------- |
| **API**        | `Checkbox` with `checked`, `onCheckedChange`, `disabled` |
| **Keyboard**   | Space toggles; Tab focuses                               |
| **Focus**      | Visible focus ring                                       |
| **Mobile**     | 44x44px touch target                                     |
| **States**     | Checked, Unchecked, Indeterminate, Disabled              |
| **Test**       | `packages/ui/src/__tests__/checkbox.test.tsx` (existing) |
| **Screenshot** | `/dev/ui` gallery shows checkbox states                  |

### Badge

| Criterion      | Requirement                                                              |
| -------------- | ------------------------------------------------------------------------ |
| **API**        | `Badge` with `variant` (default, outline, success, warning, destructive) |
| **Keyboard**   | Not interactive                                                          |
| **Focus**      | N/A                                                                      |
| **Mobile**     | N/A                                                                      |
| **States**     | Default, Outline, Success, Warning, Destructive                          |
| **Test**       | N/A (presentational)                                                     |
| **Screenshot** | `/dev/ui` gallery shows badge variants                                   |

### Alert

| Criterion      | Requirement                                                             |
| -------------- | ----------------------------------------------------------------------- |
| **API**        | `Alert`, `AlertTitle`, `AlertDescription`, `AlertAction` with `variant` |
| **Keyboard**   | N/A (presentational)                                                    |
| **Focus**      | N/A                                                                     |
| **Mobile**     | Full-width                                                              |
| **States**     | Info, Success, Warning, Error                                           |
| **Test**       | N/A (presentational)                                                    |
| **Screenshot** | `/dev/ui` gallery shows alert variants                                  |

### Empty

| Criterion      | Requirement                                                                            |
| -------------- | -------------------------------------------------------------------------------------- |
| **API**        | `Empty`, `EmptyHeader`, `EmptyMedia`, `EmptyTitle`, `EmptyDescription`, `EmptyContent` |
| **Keyboard**   | N/A (presentational)                                                                   |
| **Focus**      | N/A                                                                                    |
| **Mobile**     | Centered content                                                                       |
| **States**     | Icon, Illustration                                                                     |
| **Test**       | N/A (presentational)                                                                   |
| **Screenshot** | `/dev/ui` gallery shows empty states                                                   |

### Skeleton

| Criterion      | Requirement                                 |
| -------------- | ------------------------------------------- |
| **API**        | `Skeleton` with className for sizing        |
| **Keyboard**   | N/A                                         |
| **Focus**      | N/A                                         |
| **Mobile**     | N/A                                         |
| **States**     | Shimmer animation (respects reduced-motion) |
| **Test**       | N/A (presentational)                        |
| **Screenshot** | `/dev/ui` gallery shows skeleton            |

### Toast

| Criterion      | Requirement                                                                   |
| -------------- | ----------------------------------------------------------------------------- |
| **API**        | `toast.success()`, `toast.error()`, `toast.info()` with title and description |
| **Keyboard**   | Escape dismisses; Tab focuses action                                          |
| **Focus**      | Auto-focus on new toast                                                       |
| **Mobile**     | Bottom of screen                                                              |
| **States**     | Success, Error, Info, Warning                                                 |
| **Test**       | E2E smoke test verifies toast                                                 |
| **Screenshot** | `/dev/ui` gallery shows toast                                                 |

### Tabs

| Criterion      | Requirement                                                 |
| -------------- | ----------------------------------------------------------- |
| **API**        | `Tabs`, `TabsList`, `TabsTab` with `value`, `onValueChange` |
| **Keyboard**   | Arrow keys switch tabs; Tab moves to panel content          |
| **Focus**      | Visible focus ring on active tab                            |
| **Mobile**     | Scrollable tab list                                         |
| **States**     | Active, Inactive, Disabled                                  |
| **Test**       | `packages/ui/src/__tests__/tabs.test.tsx` (existing)        |
| **Screenshot** | `/dev/ui` gallery shows tabs                                |

### Tooltip

| Criterion      | Requirement                                             |
| -------------- | ------------------------------------------------------- |
| **API**        | `Tooltip`, `TooltipTrigger`, `TooltipPopup`             |
| **Keyboard**   | Tab focuses trigger; tooltip appears on focus           |
| **Focus**      | N/A                                                     |
| **Mobile**     | Tap to show                                             |
| **States**     | Visible, Hidden                                         |
| **Test**       | `packages/ui/src/__tests__/tooltip.test.tsx` (existing) |
| **Screenshot** | `/dev/ui` gallery shows tooltip                         |

### Sidebar

| Criterion      | Requirement                                                                  |
| -------------- | ---------------------------------------------------------------------------- |
| **API**        | `Sidebar`, `SidebarHeader`, `SidebarContent`, `SidebarFooter`, `SidebarMenu` |
| **Keyboard**   | Arrow keys navigate menu items; Enter activates                              |
| **Focus**      | Visible focus ring on menu item                                              |
| **Mobile**     | Drawer with overlay and focus trap                                           |
| **States**     | Expanded, Collapsed, Mobile drawer                                           |
| **Test**       | E2E smoke test verifies collapse                                             |
| **Screenshot** | `/dev/ui` gallery shows sidebar variants                                     |

### Command Palette

| Criterion      | Requirement                                                             |
| -------------- | ----------------------------------------------------------------------- |
| **API**        | `Command`, `CommandInput`, `CommandList`, `CommandItem`, `CommandGroup` |
| **Keyboard**   | Ctrl+K opens; Arrow keys navigate; Enter selects; Escape closes         |
| **Focus**      | Trapped within palette; restored on close                               |
| **Mobile**     | Full-screen                                                             |
| **States**     | Open, Closed, Empty results                                             |
| **Test**       | E2E smoke test verifies search                                          |
| **Screenshot** | `/dev/ui` gallery shows command palette                                 |

### Card

| Criterion      | Requirement                                                       |
| -------------- | ----------------------------------------------------------------- |
| **API**        | `Card`, `CardHeader`, `CardTitle`, `CardDescription`, `CardPanel` |
| **Keyboard**   | N/A (layout)                                                      |
| **Focus**      | N/A                                                               |
| **Mobile**     | Full-width                                                        |
| **States**     | Default, Elevated                                                 |
| **Test**       | N/A (layout)                                                      |
| **Screenshot** | `/dev/ui` gallery shows card                                      |

### Progress

| Criterion      | Requirement                                                   |
| -------------- | ------------------------------------------------------------- |
| **API**        | `Progress`, `ProgressTrack`, `ProgressIndicator` with `value` |
| **Keyboard**   | N/A                                                           |
| **Focus**      | N/A                                                           |
| **Mobile**     | N/A                                                           |
| **States**     | Indeterminate, Determined                                     |
| **Test**       | N/A (presentational)                                          |
| **Screenshot** | `/dev/ui` gallery shows progress                              |

### Switch

| Criterion      | Requirement                                            |
| -------------- | ------------------------------------------------------ |
| **API**        | `Switch` with `checked`, `onCheckedChange`, `disabled` |
| **Keyboard**   | Space/Enter toggles; Tab focuses                       |
| **Focus**      | Visible focus ring                                     |
| **Mobile**     | 44x44px touch target                                   |
| **States**     | On, Off, Disabled                                      |
| **Test**       | `packages/ui/src/__tests__/switch.test.tsx` (existing) |
| **Screenshot** | `/dev/ui` gallery shows switch                         |

### Separator

| Criterion      | Requirement                                           |
| -------------- | ----------------------------------------------------- |
| **API**        | `Separator` with `orientation` (horizontal, vertical) |
| **Keyboard**   | N/A                                                   |
| **Focus**      | N/A                                                   |
| **Mobile**     | N/A                                                   |
| **States**     | Horizontal, Vertical                                  |
| **Test**       | N/A (presentational)                                  |
| **Screenshot** | `/dev/ui` gallery shows separator                     |

### Spinner

| Criterion      | Requirement                         |
| -------------- | ----------------------------------- |
| **API**        | `Spinner` with className for sizing |
| **Keyboard**   | N/A                                 |
| **Focus**      | N/A                                 |
| **Mobile**     | N/A                                 |
| **States**     | Spinning (respects reduced-motion)  |
| **Test**       | N/A (presentational)                |
| **Screenshot** | `/dev/ui` gallery shows spinner     |

### Pagination

| Criterion      | Requirement                                                   |
| -------------- | ------------------------------------------------------------- |
| **API**        | `Pagination` with `currentPage`, `totalPages`, `onPageChange` |
| **Keyboard**   | Arrow keys navigate; Home/End jump to first/last              |
| **Focus**      | Visible focus ring on page button                             |
| **Mobile**     | Simplified: prev/next only                                    |
| **States**     | First page, Last page, Middle page                            |
| **Test**       | Not yet tested — deferred to UX1                              |
| **Screenshot** | `/dev/ui` gallery shows pagination                            |

### Collapsible

| Criterion      | Requirement                                                 |
| -------------- | ----------------------------------------------------------- |
| **API**        | `Collapsible`, `CollapsibleTrigger`, `CollapsiblePanel`     |
| **Keyboard**   | Enter/Space toggles; Arrow keys skip to content             |
| **Focus**      | Visible focus ring on trigger                               |
| **Mobile**     | Full-width trigger                                          |
| **States**     | Open, Closed                                                |
| **Test**       | `packages/ui/src/__tests__/collapsible.test.tsx` (existing) |
| **Screenshot** | `/dev/ui` gallery shows collapsible                         |

### Popover

| Criterion      | Requirement                                             |
| -------------- | ------------------------------------------------------- |
| **API**        | `Popover`, `PopoverTrigger`, `PopoverPopup`             |
| **Keyboard**   | Escape closes; Tab cycles; focus trapped                |
| **Focus**      | Trapped within popover; restored on close               |
| **Mobile**     | Full-screen                                             |
| **States**     | Open, Closed                                            |
| **Test**       | `packages/ui/src/__tests__/popover.test.tsx` (existing) |
| **Screenshot** | `/dev/ui` gallery shows popover                         |

### AlertDialog

| Criterion      | Requirement                                                                 |
| -------------- | --------------------------------------------------------------------------- |
| **API**        | `AlertDialog`, `AlertDialogTrigger`, `AlertDialogPopup`, `AlertDialogPanel` |
| **Keyboard**   | Escape cancels; Enter confirms; Tab cycles                                  |
| **Focus**      | Trapped; lands on Cancel; restored on close                                 |
| **Mobile**     | Full-screen                                                                 |
| **States**     | Open, Closed                                                                |
| **Test**       | `packages/ui/src/__tests__/alert-dialog.test.tsx` (existing)                |
| **Screenshot** | `/dev/ui` gallery shows alert dialog                                        |

---

## Route / Feature Matrix

### Current Real Functionality (P5.5 — Verified)

| Route             | Feature                          | Status                           | Data Source  | States                |
| ----------------- | -------------------------------- | -------------------------------- | ------------ | --------------------- |
| `/` (Home)        | Welcome page, setup checklist    | **Mock data** — rule 4 violation | `@/lib/mock` | Empty only            |
| `/dashboard`      | KPI tiles, charts, top customers | **Mock data** — rule 4 violation | `@/lib/mock` | None                  |
| `/reports`        | Report catalogue with table      | **Mock data** — rule 4 violation | `@/lib/mock` | None                  |
| `/settings`       | Settings tree navigation         | **Real** — works                 | API          | None                  |
| `/vouchers`       | Voucher list placeholder         | **Real** — empty state           | API          | Loading, Error, Empty |
| `/vouchers/new`   | New voucher form placeholder     | **Real** — empty state           | API          | Loading, Error        |
| `/vouchers/[id]`  | Voucher detail placeholder       | **Real** — empty state           | API          | Loading, Error        |
| `/import/[jobId]` | Import job status                | **Real** — works                 | API          | Loading, Error        |
| `/[module]`       | Generic empty state              | **Real** — works                 | N/A          | Empty                 |
| `/dev/ui`         | UI gallery                       | **Real** — works                 | Fixtures     | All                   |

### Future Work (P6+)

| Route            | Feature                          | Phase | Data Source | States Needed                    |
| ---------------- | -------------------------------- | ----- | ----------- | -------------------------------- |
| `/sales`         | Sales invoices list and entry    | P6    | API         | Loading, Empty, Error, Forbidden |
| `/purchases`     | Purchase bills list and entry    | P6    | API         | Loading, Empty, Error, Forbidden |
| `/banking`       | Bank accounts and reconciliation | P6    | API         | Loading, Empty, Error, Forbidden |
| `/parties`       | Customer and supplier management | P6    | API         | Loading, Empty, Error, Forbidden |
| `/items`         | Item master management           | P6    | API         | Loading, Empty, Error, Forbidden |
| `/activity`      | Activity feed                    | P6    | API         | Loading, Empty                   |
| `/notifications` | Notification centre              | P6    | API         | Loading, Empty                   |

---

## Lint Rules for UI

### Enforced Rules

| Rule                           | Description             | Enforcement        |
| ------------------------------ | ----------------------- | ------------------ |
| No `href="#"`                  | Dead links              | ESLint rule        |
| No empty `onClick`             | Dead buttons            | Code review        |
| No `console.log`               | Use logger              | ESLint rule        |
| No `alert/confirm/prompt`      | Native dialogs banned   | ESLint rule        |
| No `any` types                 | TypeScript strict       | tsconfig           |
| No hex in components           | Use tokens              | ESLint rule        |
| No direct icon imports         | Use `packages/ui/icons` | ESLint rule        |
| No `asChild`                   | Use `render` prop       | ESLint rule        |
| No mock data in product routes | Rule 4                  | ESLint import rule |

---

## Screenshot Stories

Each primitive must have a screenshot story in `/dev/ui` gallery:

| Primitive       | Desktop | Tablet | Mobile |
| --------------- | ------- | ------ | ------ |
| Button          | ✅      | ✅     | ✅     |
| Table           | ✅      | ✅     | ✅     |
| Dialog          | ✅      | ✅     | ✅     |
| Form            | ✅      | ✅     | ✅     |
| Combobox        | ✅      | ✅     | ✅     |
| Select          | ✅      | ✅     | ✅     |
| Badge           | ✅      | ✅     | ✅     |
| Alert           | ✅      | ✅     | ✅     |
| Empty           | ✅      | ✅     | ✅     |
| Toast           | ✅      | ✅     | ✅     |
| Tabs            | ✅      | ✅     | ✅     |
| Sidebar         | ✅      | ✅     | ✅     |
| Card            | ✅      | ✅     | ✅     |
| Skeleton        | ✅      | ✅     | ✅     |
| Progress        | ✅      | ✅     | ✅     |
| Switch          | ✅      | ✅     | ✅     |
| Checkbox        | ✅      | ✅     | ✅     |
| Tooltip         | ✅      | ✅     | ✅     |
| Popover         | ✅      | ✅     | ✅     |
| Drawer          | ✅      | ✅     | ✅     |
| AlertDialog     | ✅      | ✅     | ✅     |
| Pagination      | ✅      | ✅     | ✅     |
| Collapsible     | ✅      | ✅     | ✅     |
| Command Palette | ✅      | ✅     | ✅     |

---

## Accessibility Verification Plan

| Test                | Method             | Target                   |
| ------------------- | ------------------ | ------------------------ |
| Keyboard navigation | Manual walkthrough | All routes               |
| Focus visible       | Visual inspection  | All interactive elements |
| Screen reader       | NVDA / VoiceOver   | Shell, forms, tables     |
| Contrast ratio      | axe DevTools       | All text and UI          |
| Reduced motion      | OS setting         | All animations           |
| Zoom 200%           | Browser zoom       | All routes               |
| Touch targets       | Mobile inspection  | All interactive elements |
| ARIA labels         | axe DevTools       | All routes               |
| Heading structure   | axe DevTools       | All routes               |
| Landmark structure  | axe DevTools       | All routes               |

---

## Performance Budgets

| Metric                  | Budget | Measurement    |
| ----------------------- | ------ | -------------- |
| First Contentful Paint  | <2s    | Lighthouse     |
| Time to Interactive     | <5s    | Lighthouse     |
| Table render (100 rows) | <100ms | Synthetic test |
| Form input latency      | <16ms  | Synthetic test |
| Route transition        | <500ms | Playwright     |
| Command palette open    | <100ms | Playwright     |

---

## Decisions

### WCAG 2.2 AA Target

**Decision:** Target WCAG 2.2 AA for all user-facing content. This means:

- Contrast ratio 4.5:1 for normal text, 3:1 for large text
- Keyboard accessible for all interactive elements
- Focus visible on all focusable elements
- No content that flashes more than 3 times per second
- Error identification and suggestion in forms
- On-input validation where possible

### coss Base UI as Foundation

**Decision:** Use coss Base UI components as the foundation, restyled with our Tailwind v4 tokens. No competing framework will be installed. All new components extend the existing coss primitives.

### Indian Number Formatting

**Decision:** All financial numbers use Indian grouping (lakh/crore) with the `formatINR` and `formatINRCompact` functions from `@indisoftpro/i18n`. The UI never computes financial totals — all totals come from the server.

### No Mock Data in Product Routes

**Decision:** Enforced by lint rule. `src/lib/mock.ts` may be imported only from tests, stories, and `/dev`. Product routes must use real API calls or empty states.
