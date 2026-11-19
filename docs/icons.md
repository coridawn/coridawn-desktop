# Indisoftpro Icon Mapping

This document maps accounting concepts to specific icons to ensure consistency across the application. All icons must use the same icon for the same concept.

## Stroke Icons (Hugeicons)

Used for most UI elements where a clean, modern stroke style is appropriate.

| Concept           | Hugeicons Icon       | Usage                                |
| ----------------- | -------------------- | ------------------------------------ |
| Dashboard/Home    | `HomeIcon`           | Home page, dashboard navigation      |
| Navigation/Menu   | `PanelLeftIcon`      | Sidebar toggle                       |
| Search            | `SearchIcon`         | Search boxes, command palette        |
| Settings          | `SettingsIcon`       | Settings pages, configuration        |
| User/Account      | `UserIcon`           | User profile, account menu           |
| Users/Team        | `UsersIcon`          | Team members, user management        |
| Company/Business  | `BuildingIcon`       | Company selection, business entities |
| Wallet/Money      | `WalletIcon`         | Billing, payments, financial summary |
| Notifications     | `BellIcon`           | Notification bell, alerts            |
| Charts/Analytics  | `BarChart3Icon`      | Analytics, reports, charts           |
| Trend/Performance | `TrendingUpIcon`     | Growth indicators, trends            |
| Reports/Documents | `FileTextIcon`       | Reports, documents, vouchers         |
| Tables/Grid       | `TableIcon`          | Table view, data grid                |
| Grid Layout       | `LayoutGridIcon`     | Grid view options                    |
| Favorites/Star    | `StarIcon`           | Starred items, favorites             |
| Heart/Like        | `HeartIcon`          | Likes, favorites                     |
| Add/Create        | `PlusIcon`           | Create new items, add buttons        |
| Remove/Delete     | `XIcon`              | Close, remove, delete actions        |
| Filter            | `FilterIcon`         | Filter controls                      |
| Calendar          | `CalendarIcon`       | Date pickers, calendar views         |
| Clock/Time        | `ClockIcon`          | Time-based views, history            |
| Refresh           | `RefreshCwIcon`      | Refresh, reload actions              |
| Copy              | `CopyIcon`           | Copy to clipboard                    |
| Link              | `LinkIcon`           | External links, sharing              |
| Chevron Down      | `ChevronDownIcon`    | Expand, dropdowns                    |
| Chevron Right     | `ChevronRightIcon`   | Next, navigate forward               |
| Chevron Up        | `ChevronUpIcon`      | Collapse, move up                    |
| Chevrons Up/Down  | `ChevronsUpDownIcon` | Sort, select dropdowns               |
| More Options      | `MoreHorizontalIcon` | Action menus, overflow               |
| Sign Out          | `LogOutIcon`         | Logout, sign out                     |
| View              | `ViewIcon`           | View toggle                          |
| Hide/View Off     | `ViewOffSlashIcon`   | Hide password, toggle visibility     |
| Info              | `InfoIcon`           | Information, help tooltips           |
| Warning/Triangle  | `TriangleAlertIcon`  | Warnings, alerts                     |
| Circle            | `CircleIcon`         | Radio buttons, status indicators     |
| Check/Rocket      | `RocketIcon`         | Quick start, getting started         |
| Arrow Right       | `ArrowRightIcon`     | Continue, next step                  |

## Filled/Duotone Icons (Phosphor)

Used sparingly for specific UI states where a filled or duotone style provides better visual feedback.

| Concept          | Phosphor Icon                    | Weight  | Usage                            |
| ---------------- | -------------------------------- | ------- | -------------------------------- |
| Loading/Spinner  | `LoaderIcon` (Spinner)           | regular | Loading states, async operations |
| Success/Complete | `CheckCircle2Icon` (CheckCircle) | fill    | Success states, completed items  |
| Warning/Alert    | `AlertTriangleIcon` (Warning)    | fill    | Critical warnings, errors        |

## Icon Usage Guidelines

1. **Consistency**: Always use the mapped icon for a given concept. Do not substitute with similar icons.
2. **Stroke vs Filled**: Default to stroke icons (Hugeicons). Use filled/duotone (Phosphor) only for specific states (loading, success, warning).
3. **Import**: All icons must be imported from `@indisoftpro/ui/components/ui/icons`. Direct imports from `@hugeicons/*` or `@phosphor-icons/*` are prohibited.
4. **Size**: Default icon size is 20px for most UI elements. Use 16px for small badges, 24px for larger headers.
5. **Stroke Width**: Hugeicons use default stroke width (matches 14px text density). Phosphor icons use `weight="regular"` by default, `weight="fill"` for filled states.
6. **Color**: Icons inherit text color. Use `text-primary` for active states, `text-muted-foreground` for inactive.

## Migration from Lucide

The following Lucide icons have been replaced with Hugeicons equivalents:

| Lucide           | Hugeicons                                 | Notes                    |
| ---------------- | ----------------------------------------- | ------------------------ |
| `PanelLeft`      | `PanelLeftIcon`                           | Direct equivalent        |
| `Search`         | `SearchIcon`                              | Direct equivalent        |
| `Settings`       | `SettingsIcon`                            | Direct equivalent        |
| `User`           | `UserIcon`                                | Direct equivalent        |
| `Users`          | `UsersIcon`                               | Direct equivalent        |
| `Building`       | `BuildingIcon`                            | Direct equivalent        |
| `Wallet`         | `WalletIcon`                              | Direct equivalent        |
| `Bell`           | `BellIcon`                                | Direct equivalent        |
| `BarChart3`      | `BarChart3Icon`                           | Direct equivalent        |
| `TrendingUp`     | `TrendingUpIcon`                          | Direct equivalent        |
| `FileText`       | `FileTextIcon`                            | Direct equivalent        |
| `Table`          | `TableIcon`                               | Direct equivalent        |
| `LayoutGrid`     | `LayoutGridIcon`                          | Direct equivalent        |
| `Star`           | `StarIcon`                                | Direct equivalent        |
| `Heart`          | `HeartIcon`                               | Direct equivalent        |
| `Plus`           | `PlusIcon`                                | Direct equivalent        |
| `X`              | `XIcon`                                   | Direct equivalent        |
| `Filter`         | `FilterIcon`                              | Direct equivalent        |
| `Calendar`       | `CalendarIcon`                            | Direct equivalent        |
| `Clock`          | `ClockIcon`                               | Direct equivalent        |
| `RefreshCw`      | `RefreshCwIcon`                           | Direct equivalent        |
| `Copy`           | `CopyIcon`                                | Direct equivalent        |
| `Link`           | `LinkIcon`                                | Direct equivalent        |
| `ChevronDown`    | `ChevronDownIcon`                         | Direct equivalent        |
| `ChevronRight`   | `ChevronRightIcon`                        | Direct equivalent        |
| `ChevronUp`      | `ChevronUpIcon`                           | Direct equivalent        |
| `ChevronsUpDown` | `ChevronsUpDownIcon`                      | Direct equivalent        |
| `MoreHorizontal` | `MoreHorizontalIcon`                      | Direct equivalent        |
| `LogOut`         | `LogOutIcon`                              | Direct equivalent        |
| `View`           | `ViewIcon`                                | Direct equivalent        |
| `ViewOff`        | `ViewOffSlashIcon`                        | Direct equivalent        |
| `Info`           | `InfoIcon`                                | Direct equivalent        |
| `TriangleAlert`  | `TriangleAlertIcon`                       | Direct equivalent        |
| `Circle`         | `CircleIcon`                              | Direct equivalent        |
| `Rocket`         | `RocketIcon`                              | Direct equivalent        |
| `ArrowRight`     | `ArrowRightIcon`                          | Direct equivalent        |
| `Loader2`        | `LoaderIcon` (Phosphor Spinner)           | Filled for loading state |
| `CheckCircle2`   | `CheckCircle2Icon` (Phosphor CheckCircle) | Filled for success state |
| `AlertTriangle`  | `AlertTriangleIcon` (Phosphor Warning)    | Filled for warning state |
