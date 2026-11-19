# Indisoftpro Shell & Sidebar Rebuild — Measured Specification

**Branch**: `final-sidebar` (branched off `main`)
**Source of truth**: 13 reference screenshots (Shopify September 2026 Admin + current Indisoftpro state).

---

## 1. Visual & Pixel Measurements (Calibrated from Reference Screenshots)

### A. Shell Canvas & Content Card
- **Outer canvas**: Deep near-black (`--shell-bg: #0f0f10` / `#111112`) with subtle top/side framing.
- **Content card**: White (`bg-surface` / `#ffffff`) with `--shell-card-radius: 16px`, inset by `--shell-gutter: 8px` on top, right, and bottom (`pt-2 pr-2 pb-2 pl-0`). Scrolls internally; sidebar never scrolls with page content.

### B. Primary Sidebar (`primary` mode)
- **Width**: `--nav-width: 240px` (was `220px` / `13.75rem`).
- **Top header row** (padding `12px 10px 8px`):
  - Left: Indisoftpro brand mark (`IspLogoIcon`, `24px × 24px`, `ml-1`).
  - Right: Collapse-sidebar toggle button (`30px × 30px`, rounded `8px`, `PanelLeftIcon` `16px`, subtle border/hover `rgba(255,255,255,0.08)`).
- **Company switcher**: Full-width trigger directly below header (`padding: 6px 8px`, radius `10px`, 2 lines: company name `13px/600` white + subtitle `HR (06) · FY 2026-27` `11.5px` muted + `ChevronsUpDownIcon` `14px`).
- **Search pill**: Height `34px`, radius `10px`, background `--shell-search-bg: rgba(255, 255, 255, 0.09)` (hover `0.13`), border `1px solid rgba(255, 255, 255, 0.06)`, left `SearchIcon` (`15px`), `"Search"` (`13px`, muted white), right `Ctrl K` (or `⌘K` on macOS) hint (`12px`, muted).
- **Scrollable nav region**: `flex-1 overflow-y-auto` with thin custom scrollbar (`4px` thumb `rgba(255,255,255,0.22)`) and top/bottom gradient fade masks shown only when scrolled/overflowing.
- **Primary nav row**:
  - Height: `--nav-row-h: 36px`
  - Horizontal padding: `10px`
  - Gap between rows: `--nav-gap: 2px`
  - Radius: `--nav-radius: 10px`
  - Anatomy: `[icon 18px (stroke 1.75)][gap 10px][label 14px/500][trailing chevron or badge]`
  - Inactive text: `rgba(255, 255, 255, 0.72)` (`--shell-text-inactive`); icon `rgba(255, 255, 255, 0.65)`.
  - Hover: background `rgba(255, 255, 255, 0.06)` (`--shell-nav-hover-bg`), text `rgba(255, 255, 255, 0.92)`.
  - Active row: background `rgba(255, 255, 255, 0.12)` (`--shell-active-bg`), subtle 1px top inner highlight `inset 0 1px 0 rgba(255, 255, 255, 0.08)`, text `#ffffff` (`600` weight), icon `#ffffff`.
- **Sub-nav children (nested under Sales / Purchases)**:
  - Height: `--nav-sub-row-h: 32px`
  - Indented `padding-left: 38px` (`10px` row padding + `18px` icon + `10px` gap) so child text aligns exactly under parent text.
  - No icons on children.
  - Animated via CSS Grid (`grid-template-rows: 0fr -> 1fr`, `200ms var(--ease-standard)`).
  - Trailing chevron on expandable parents: rotates `0deg -> 90deg` (or down when open) inside a circular `22px` hover chip (`rounded-full bg-white/10` when expanded). Clicking parent navigates to default route AND expands; clicking chevron toggles only.
- **Group labels (`Business >`, `Books >`)**:
  - `12px/500`, `rgba(255, 255, 255, 0.50)`, trailing chevron (`12px`), `margin-top: 14px`, `margin-bottom: 4px`, click toggles group open/closed (persisted).
- **Footer (non-scrolling)**:
  - `Settings` row + `Hide advanced` toggle row + alerts bell button (with red unread badge `bg-red-500 text-white text-[10px]`).
  - Divider `1px solid rgba(255, 255, 255, 0.10)`.
  - **Bottom glow + Trial card**: Multi-stop CSS gradient fading from transparent `#0f0f10` through deep olive (`rgba(75, 124, 0, 0.35)`) into vibrant lime (`rgba(131, 204, 0, 0.55)`) at the bottom edge with a soft radial glow behind the card.
  - Trial row: light-green pill chip (`bg-lime-300 text-lime-950`, dot + `"14-day free trial"` / real subscription status) + plan name (`"Growth"`) on right, above full-width white pill CTA button (`rounded-full bg-white text-black font-semibold h-9`, `"Plans from ₹299/mo"`).

### C. Collapsed Rail (`rail` mode & `settings` primary column)
- **Width**: `--nav-rail-width: 56px`.
- Icons centered (`36px × 36px` hit targets, `rounded-[10px]`).
- Labels fade out in `80ms` on collapse; fade in with `60ms` delay on expand (`whitespace-nowrap overflow-hidden`).
- Group labels collapse into thin horizontal divider lines (`w-6 h-px bg-white/12 mx-auto my-2`).
- Tooltips on right side (`Base UI Tooltip`, `400ms` delay).
- Expandable items (`Sales`, `Purchases`) open a flyout popover to the right on hover-intent (`120ms` open / `200ms` close grace) or keyboard (`Enter` / `ArrowRight`).
- Bottom pinned: Settings icon (circular active highlight `rounded-full bg-white/18` in Settings mode), Bell icon with unread badge, square company avatar (`28px × 28px`, `rounded-md`).

### D. Secondary Settings Sidebar (`settings` mode)
- Triggered automatically when `pathname.startsWith("/settings")`.
- Primary sidebar collapses to `--nav-rail-width: 56px`.
- Secondary column (`--nav-secondary-width: 240px`) mounts immediately right of the rail with a `1px solid rgba(255,255,255,0.08)` left separator and enters at `+60ms` (`translateX(-12px) opacity 0 -> 0 / 1`, `200ms var(--ease-enter)`).
- Contents (top to bottom):
  1. Back header: `‹ Settings` button (`text-sm font-semibold text-white`) — returns to last non-settings route from `sessionStorage` (fallback `/`) and restores previous sidebar collapsed/expanded preference.
  2. Settings search input (`h-8 rounded-lg bg-white/10 text-xs`, filters settings by title, description, and keywords).
  3. Company identity card: square avatar + company name + secondary line (`GSTIN` or `HR (06) · FY 2026-27`), clicks open Company Switcher popover.
  4. Flat icon + label list of all settings sections from `nav-manifest.ts` (no group headings, matching Shopify Settings screenshot).
  5. Pinned bottom user card: circular initials avatar + user name + email, clicks open User Menu popover.

### E. Popovers (Light surface over dark sidebar, matching Shopify)
- **Company Switcher**: White card (`rounded-2xl shadow-dialog border border-border`), header `SWITCH COMPANY` + `+` button, company rows with identicon + name + checkmark on active + `Owner/Admin` badge, divider, `+ New company`, `Company settings`, `Invite members`, divider, user block (avatar, name, email), `Log out`.
- **Alerts Popover**: White card (`w-96 rounded-2xl`), header `Alerts` + filter toggle (All / Unread) + `Mark all as read` button, alert rows with blue unread dot (`size-2 rounded-full bg-blue-700`), category + relative time, bold title, 1-line description, footer `"No more alerts"` when exhausted. Data sourced from real `getAutomationOverviewAction()` notifications table.
- **User Menu**: Name/email header, `Profile` (`/settings/profile`), `Help Center` (opens Indi assistant with help guide), `Keyboard shortcuts` (opens shortcuts modal), `Log out`.

### F. Command Search Modal (`Ctrl/⌘+K` or `/`)
- Width `max-w-[640px]` (`w-[calc(100vw-16px)]` on mobile), top offset `12vh`, `rounded-2xl`, white surface, dimmed backdrop (`bg-black/50`).
- Header: `SearchIcon`, input (`placeholder="Search pages, reports, settings, accounts, parties, items…"`), clear (`X`) button, filter popover trigger (`SlidersHorizontal` / `Filter`).
- Result-type chips bar with live counts: `All`, `Pages`, `Reports`, `Settings`, `Actions`, `Accounts`, `Parties`, `Items`, `Entries` (hide zero-count chips; active chip filled).
- Results list (`max-h-[420px] overflow-y-auto`): grouped by type; each row has `16px` icon, title with matched substring in `<strong>` (not yellow highlight), muted 1-line description, right-aligned kind tag & shortcut. First result auto-selected.
- Empty query: `Recent` (last 8 opened, persisted in `localStorage`) + `Suggested` actions (`Add sale`, `Add purchase`, `Add receipt`, `Add account`, `Add party`).
- Loading state: instant local Tier 1 results render immediately (<50ms), `"Searching your books…"` subtle shimmer row below until Tier 2 returns.
- Footer bar with keycap hints: `↑↓ navigate`, `↵ Open`, `Ctrl ↵ Ask Indi`, `Esc Close`.

---

## 2. CSS Tokens to Add to `packages/ui/src/styles/globals.css`

```css
/* Layout geometry */
--nav-width: 240px;
--nav-rail-width: 56px;
--nav-secondary-width: 240px;
--nav-row-h: 36px;
--nav-sub-row-h: 32px;
--nav-radius: 10px;
--nav-gap: 2px;
--shell-card-radius: 16px;
--shell-gutter: 8px;

/* Motion tokens */
--motion-fast: 120ms;
--motion-base: 200ms;
--motion-slow: 280ms;
--ease-standard: cubic-bezier(0.2, 0, 0, 1);
--ease-enter: cubic-bezier(0, 0, 0, 1);
--ease-exit: cubic-bezier(0.3, 0, 1, 1);

/* Shell surfaces & glow */
--shell-bg: #111112;
--shell-text: rgba(255, 255, 255, 0.74);
--shell-hover-text: #ffffff;
--shell-text-muted: rgba(255, 255, 255, 0.52);
--shell-active-bg: rgba(255, 255, 255, 0.12);
--shell-active-highlight: rgba(255, 255, 255, 0.08);
--shell-hover-bg: rgba(255, 255, 255, 0.08);
--shell-nav-hover-bg: rgba(255, 255, 255, 0.06);
--shell-search-bg: rgba(255, 255, 255, 0.09);
--shell-border: rgba(255, 255, 255, 0.10);
--shell-glow-olive: rgba(75, 124, 0, 0.34);
--shell-glow-lime: rgba(131, 204, 0, 0.56);
```

---

## 3. Current File Map & Refactoring Plan

### Files to Create
- `apps/app/src/config/nav-manifest.ts` — Single zod-validated source of truth for all pages, reports, settings, and actions.
- `apps/app/src/config/__tests__/nav-manifest.test.ts` — Unit test verifying every `app/(shell)/**/page.tsx` route is covered by the manifest and every manifest `href` resolves to an existing route.
- `apps/app/src/lib/shell-preferences.ts` — Cookie-backed (`isp_shell_prefs`) + `localStorage` fallback helpers (server-read in `(shell)/layout.tsx` to guarantee zero hydration flash).
- `apps/app/src/components/shell/shell-context.tsx` — Client state provider for `collapsed`, `openGroups`, `expandedParents`, `hideAdvanced`, `settingsMode`, `lastNonSettingsRoute`, `mobileDrawerOpen`, `commandOpen`.
- `apps/app/src/components/shell/primary-sidebar.tsx` — Expanded primary sidebar + collapsed icon rail with Base UI tooltips & flyouts.
- `apps/app/src/components/shell/settings-sidebar.tsx` — Secondary Settings sidebar (back header, settings search, company identity card, flat settings nav, pinned user card).
- `apps/app/src/components/shell/popovers/company-switcher-popover.tsx` — Base UI Popover company switcher.
- `apps/app/src/components/shell/popovers/alerts-popover.tsx` — Base UI Popover alerts panel backed by real notifications.
- `apps/app/src/components/shell/popovers/user-menu-popover.tsx` — Base UI Popover user menu + Keyboard Shortcuts dialog.
- `apps/app/src/lib/search/local-search.ts` — Tier 1 fuzzy search engine (`minisearch`) over `nav-manifest.ts`.
- `apps/app/src/app/api/search/route.ts` — Upgraded Tier 2 entity search (accounts, parties, items, vouchers incl. amount matching, active-company RLS scoped, limit 5 per type).
- `apps/app/src/app/api/search/ai/route.ts` — Tier 3 Ask Indi server-side routing endpoint (NVIDIA NIM via existing `packages/ai`, zod-validated manifest-only JSON, 1.5s timeout, 60s per-user cache, rate limit).

### Files to Refactor
- `packages/ui/src/styles/globals.css` — Add layout/motion/shell tokens, custom thin sidebar scrollbar, reduced-motion overrides.
- `apps/app/src/app/(shell)/layout.tsx` — Read persisted shell cookie on the server and pass `initialShellPrefs` to `AppFrame`.
- `apps/app/src/components/shell/app-frame.tsx` — Rebuild shell grid (`rail` / `primary` / `settings` + white content card + mobile drawer).
- `apps/app/src/components/shell/command-palette.tsx` — Rebuild into full Shopify-style Command Search Modal (Tier 1 + Tier 2 + Tier 3).
- `apps/app/src/components/shell/frame-header.tsx` — Derive breadcrumbs from `nav-manifest.ts`, add mobile hamburger trigger, keep AI toggle.
- `apps/app/src/config/navigation.ts` — Thin compatibility re-export from `nav-manifest.ts` so no existing imports break.
- `apps/app/src/app/(shell)/settings/[[...section]]/page.tsx` — Remove `<SettingsTree />` (replaced by `SettingsSidebar` in the shell).

### Files to Delete (Phase 5 / Phase 10)
- `apps/app/src/app/(shell)/settings/[[...section]]/settings-tree.tsx` (replaced by `SettingsSidebar` + `nav-manifest.ts`, keeping `resolveSectionId` in `nav-manifest.ts`).
- Legacy duplicated nav code in `apps/app/src/components/shell/app-sidebar.tsx` and `apps/app/src/components/shell/account-menu.tsx` once superseded.

---

## 4. Known Bugs Addressed in This Rebuild
1. **Canonical label mismatch**: `primaryNav` previously had `label: "Money"` for `/banking` while the sidebar rendered `"Banking"`. Fixed via `nav-manifest.ts` canonical `title: "Banking"` with `keywords: ["money", "bank", "cash", "reconciliation", "upi"]`.
2. **Parent search missing sub-pages**: Searching `"Sales"` in Tier 1 fuzzy index weights `parentTitle: 1.5` so `"Sales"` returns Sales + Invoices, Credit notes, Payment receipts, Customers, Sales register.
3. **Settings chrome**: Replaces the old `"Back to app"` full-width settings sidebar and grouped headings with the rail + flat secondary Settings sidebar pattern.
4. **Fuzzy search dependency**: Neither `minisearch` nor `fuse.js` is currently installed; will install `minisearch` (lightweight, zero-dep, prefix + fuzzy + field weights) in Phase 7 per Section 9.
