# Navigation Architecture Discovery

## 1. File Paths & Core Manifests

- **Navigation Manifest**: `apps/app/src/config/nav-manifest.ts`
  - Defines `NavEntry`, `navEntrySchema`, `NAV_MANIFEST`, `NAV_BY_ID`.
  - Exports functions: `getSidebarMainEntries()`, `getSidebarChildren(parentId)`, `getSidebarSectionEntries(section, hideAdvanced)`, `getSettingsEntries(includeBilling)`, `resolveSettingsEntry(rawSection)`, `isNavEntryActive(entry, pathname, searchParams)`.
  - Icon mapping is decoupled via `NavIconName` and `apps/app/src/components/shell/nav-icons.tsx` (`getNavIcon(name)`).
- **Primary Shell & Layout**:
  - `apps/app/src/app/(shell)/layout.tsx`: Wraps shell children in `<AppFrame initialTenant={tenant} initialPrefs={initialPrefs}>{children}</AppFrame>`.
  - `apps/app/src/components/shell/app-frame.tsx`: Mounts `SidebarProvider`, desktop `PrimarySidebar` + `SettingsSidebar` (when `isSettingsMode`), mobile `Sheet` drawer with `forceExpanded`, and `CommandPalette`.
- **Primary Sidebar**: `apps/app/src/components/shell/primary-sidebar.tsx`
  - Renders the primary navigation list (`w-nav` when expanded, `w-nav-rail` when collapsed into a rail).
  - Handles accordion state (`expandedParents`), hover flyout (`RailFlyoutItem`), search shortcut button, company switcher popover, and trial footer.
- **Secondary (Settings) Sidebar**: `apps/app/src/components/shell/settings-sidebar.tsx`
  - Rendered when `isSettingsMode === true`.
  - Uses `w-nav-secondary` (240px / 15rem), `border-l border-shell-border`, `shell-nav-scroll`, and sliding enter animation (`translate-x-0 opacity-100` from `-translate-x-3 opacity-0`).
- **Shell Context & State**: `apps/app/src/components/shell/shell-context.tsx`
  - Exposes `isSettingsMode`, `isRail`, `collapsed`, `hideAdvanced`, `openGroups`, `mobileDrawerOpen`, `commandOpen`, and toggle/setter actions.
- **Preferences & Persistence**: `apps/app/src/lib/shell-preferences.ts`
  - Cookie: `isp_shell_prefs` (max-age 1 year, path `/`, SameSite `Lax`).
  - LocalStorage: `isp_shell_prefs_v1`.
  - SessionStorage: `isp_last_non_settings_route` (restores previous location when leaving Settings).
- **Command Palette**: `apps/app/src/components/shell/command-palette.tsx`
  - Global `Ctrl K` modal searching `NAV_MANIFEST` pages, reports, settings, and quick actions.

---

## 2. How `isRail` & `isSettingsMode` Work Today

1. **`isSettingsMode`**:
   - Evaluated as `pathname.startsWith("/settings")`.
2. **`isRail`**:
   - Evaluated in `shell-context.tsx` as `isSettingsMode || prefs.collapsed`.
   - When in `/settings/*`, `isRail` is automatically forced to `true` on desktop so the primary sidebar collapses to a compact rail (`w-nav-rail` = 48px / 3rem), while `SettingsSidebar` occupies `w-nav-secondary` (240px / 15rem) immediately to its right.
   - Crucially, entering settings mode does **not** overwrite `prefs.collapsed` in cookies/localStorage. When the user exits settings mode (`leaveSettings()`), `isSettingsMode` becomes `false`, and `isRail` reverts cleanly to the user's explicit `prefs.collapsed` preference.
3. **Mobile Drawer Behavior**:
   - Below 768px (`md`), `PrimarySidebar` is rendered inside a `SheetPopup` drawer with prop `forceExpanded={true}`, ensuring the rail mode is never forced inside the mobile drawer.

---

## 3. Storage & Persistence Analysis

- **Storage Key**: `SHELL_PREFS_STORAGE_KEY = "isp_shell_prefs_v1"` in `localStorage`.
- **Cookie Key**: `SHELL_PREFS_COOKIE = "isp_shell_prefs"` in document cookies (and read server-side in layout/SSR).
- **Schema**:
  ```ts
  collapsed: boolean;
  hideAdvanced: boolean;
  openGroups: {
    business: boolean;
    books: boolean;
  }
  ```
- **Secondary Sidebar Collapse State**:
  - Currently, only the primary rail has a persistence mechanism.
  - To support collapsing secondary sidebars per section without drifting from URLs or clobbering other sections, we persist secondary collapsed states per section (e.g. `secondaryCollapsed: Record<string, boolean>`) in the shell preferences storage.

---

## 4. Design Tokens & Classes

- `w-nav`: 240px (`15rem`) — standard primary sidebar width.
- `w-nav-rail`: 48px (`3rem`) — collapsed primary rail width.
- `w-nav-secondary`: 240px (`15rem`) — secondary section sidebar width.
- `h-nav-row`: 32px (`2rem`) — standard nav entry row height.
- `h-nav-sub-row`: 28px (`1.75rem`) — sub-item row height.
- `text-label`: 13px (`0.8125rem`, line height `1.125rem`, font-weight 500).
- `shell-nav-active`: `#1f1f23` background with `text-white font-semibold`.
- `shell-bg`: `#0d0d0e` (or `#111213`).
- `shell-border`: `#1f1f23` (or `rgba(255,255,255,0.08)`).
- `shell-text`: `#8a8a8e` (neutral muted).
- `shell-nav-hover-bg`: `rgba(255, 255, 255, 0.05)`.
- `duration-base` (200ms) & `ease-enter` (`cubic-bezier(0, 0, 0.2, 1)`).

---

## 5. Duplicate Destinations & Routes Audit

1. **`Home` (`/`) vs `Dashboard` (`/dashboard`)**:
   - `apps/app/src/app/(shell)/page.tsx` (`HomeView`) already includes all KPI blocks, overdue invoice tables, recent entries, cashflow charts, and quick-action pills.
   - `apps/app/src/app/(shell)/dashboard/page.tsx` (`DashboardView`) displays a subset of the same metrics.
   - **Decision**: Merge `Dashboard` into `Home`. Redirect `/dashboard` to `/`. Add `dashboard`, `overview`, and `summary` as aliases on `Home`.
2. **`Customers & Suppliers` (`/parties`)**:
   - `apps/app/src/app/(shell)/parties/page.tsx` displays parties filtered by `?side=debtor` (Customers) or `?side=creditor` (Suppliers).
   - When navigated without `?side=`, it is merely a combined list with no unique financial reporting capability beyond what the dedicated pages provide.
   - **Decision**: Remove the redundant top-level `parties` entry from the primary sidebar. Redirect bare `/parties` to `/parties?side=debtor`. Keep `sales.customers` (`/parties?side=debtor`) and `purchases.suppliers` (`/parties?side=creditor`).
3. **Inventory Routes (`/items`, `/stock`)**:
   - The app has `/items` (catalog) and `/stock` (warehouse stock).
   - No dedicated `/godowns` or `/stock-transfers` page routes exist as top-level screens.
   - Inventory has 2 children (`items`, `stock`) and will remain an inline accordion (`2 < 5`).
