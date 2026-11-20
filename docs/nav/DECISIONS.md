# Navigation Overhaul Architectural Decisions

- **D-01 (Home & Dashboard Merge)**: Merged the duplicate `/dashboard` into `/` (Home) because `HomeView` already contains all KPI metrics, cashflow charts, and recent activity; `/dashboard` redirects to `/` with 308/307.
- **D-02 (Customers & Suppliers Resolution)**: Removed the top-level "Customers & Suppliers" item; Customers lives under Sales (`/parties?side=debtor`) and Suppliers lives under Purchases (`/parties?side=creditor`); bare `/parties` redirects to `/parties?side=debtor`.
- **D-03 (Inventory Presentation)**: Inventory contains 2 declared children ("Items" and "Stock"), so per the 5-item threshold rule, it resolves to `"inline"` accordion.
- **D-04 (Secondary Nav Minimum Children)**: Set `SECONDARY_NAV_MIN_CHILDREN = 5`; Sales (5), Purchases (7), and Accounting (5) resolve to `"secondary"`.
- **D-05 (Secondary Persistence)**: Section secondary sidebar collapse state is stored per section id in `ShellPrefs` under `secondaryCollapsed: Record<string, boolean>`.
- **D-06 (Keyboard Shortcut)**: Used `]` for toggling secondary sidebar collapse when in a secondary section, while preserving `[` for primary sidebar collapse.
- **D-07 (Settings Search Input)**: Replaced un-typeable ghost button in `SettingsSidebar` with a controlled text `<input>` maintaining identical styling and accessibility.
- **D-08 (SSR & Hydration)**: Section secondary active state is derived synchronously from the pathname on SSR to eliminate layout shift and client-side flashes.
