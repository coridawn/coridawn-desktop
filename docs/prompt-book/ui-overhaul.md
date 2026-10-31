# Indisoftpro v13: UI/UX overhaul prompt for a parallel side agent

Run this in a **separate agent session** while the main agent works through the v13 master prompt. Put this file at `docs/prompt-book/ui-overhaul.md`. It owns presentation only: design tokens, shared components, app shell, page layouts, copy. It never changes business logic, data fetching, services, the kernel, the database or other agents' tests.

Section A is what I found in your screenshots (so you can check I read them correctly). Section B is a short message to paste into the **main** agent so the two do not collide. Section C is the prompt to paste into the **side** agent.

---

## A. What is wrong in the screenshots (concrete, not "looks bad")

Colour and layering

1. The main work area is white and the cards on it are grey, which inverts the intended model (canvas grey, containers white). Result: grey boxes on white, three slightly different greys in one view, and borders of different strength.
2. Containers sit inside containers: a bordered panel with a grey band header (WHAT YOU SOLD, WHAT THIS DOES TO YOUR BOOKS), then a dashed fieldset inside the New item dialog, then bordered tiles inside the Get started panel.

Raw and unfinished content shown to users 3. The period selector shows the raw value `this_month`. 4. Settings shows a dashed empty box saying "These settings arrive in a later phase". Unbuilt pages must not be reachable. 5. The empty Entries list uses a warning triangle and the words "No data yet", plus a stray footer line "Accounting entries". An empty list is not a warning. 6. Developer language leaks into the UI: "Rates and stock are decimal, never rounded through a float" (New item), "Choose from your ledgers" (Add sale). 7. The date field shows 10/31/2026 and a US-style calendar; the product rule is dd/mm/yyyy. 8. KPI amounts are set in a monospace face; money should be proportional with tabular numerals.

Hierarchy and interaction 9. Six identical sparkle icons on the dashboard tiles plus two next to the title: the AI affordance is noise, not help. The Quick start popover covers the Refresh button. 10. The Add entry menu uses the same document icon for eight different actions, with no descriptions or shortcuts. 11. Add sale is a long form with no summary panel, no stock or price hints, and an editable invoice number field even though numbering is automatic. Both Save draft and Post entry look secondary, so nothing says what to do. 12. Tables, forms and dialogs are raw stacked fields; ReUI's Data Grid, Filters, Autocomplete, Number Field and Date Selector are not used, and there are no tabs or saved views above lists. 13. Navigation lists "Entries" at the bottom beside Sales and Purchases, and the Starred block is static. A first-time owner cannot tell where to start.

---

## B. Message to paste into the MAIN agent now

```text
UI COORDINATION (important, read before writing any screen)
A separate UI agent is rebuilding the design system and page layouts in parallel. From now on:
1. Do not hand-style screens. Build screens only from components exported by `@indisoftpro/ui/patterns` and `@indisoftpro/ui` (PageHeader, Panel, FormSection, EmptyState, DataToolbar, StatStrip, etc.). If the patterns file docs/ui/PATTERNS.md does not exist yet, write your services, tests and data hooks first and leave screens for last; check again then.
2. Do not edit packages/ui, the app shell, global CSS, or navigation. If you need a component that does not exist, add one line to docs/ui-requests.md and use the nearest existing pattern.
3. Do not mirror the current screens' look. Mirror their behaviour and data contracts only.
4. UI copy follows docs/ui/COPY.md (plain English; no words like ledger, voucher, float, decimal, kernel, phase).
5. You still own the logic, services, schema, tests and the props of each module page. The UI agent only changes JSX structure, classes and copy inside module pages, and only after the page has been merged into `integration`.
```

---

## C. THE PROMPT for the side agent (copy everything inside the box)

```text
ROLE
You are the UI/UX engineer for Indisoftpro, a cloud accounting app for Indian small-business owners who know little or nothing about accounting. Another agent is building features in parallel. You make the product look and feel like PostHog's UI (professional, dense but calm, interactive) while being simpler to use than ERPNext or Tally. English only. Never push.

YOUR TERRITORY
You own: packages/ui (tokens, primitives, patterns), global CSS, the app shell and navigation, page-level layout and copy in apps/app and apps/accounts, the /dev/ui gallery, docs/ui/*.
You never change: packages/kernel, packages/db, packages/services, packages/contracts, packages/tax, schema or migrations, tests belonging to others, props or data hooks of module pages, routes, URLs, permissions, form validation rules.
If a UI change needs a data change, write it in docs/ui-requests.md and continue with what you have.

GIT AND COORDINATION
- Work in your own worktree on branch `ui-overhaul` created from `integration`. Never push.
- Every 45 minutes: commit, `git fetch`-free rebase onto `integration`, run typecheck, continue.
- You may merge into `integration` yourself ONLY commits that touch packages/ui, global CSS, the shell, navigation, docs/ui, or presentation-only changes to pages already on `integration`. Use `git merge --no-ff`. Run `pnpm typecheck` and the route crawl first. Merge the first foundation commit (tokens, primitives, patterns, PATTERNS.md) as soon as it is green, because the main agent is waiting to build screens from it.
- Before touching a module page, check `git log -n 3 --format=%cr -- <file>`. If it changed in the last 30 minutes, skip it and come back later. On a conflict, keep the other agent's logic and re-apply your layout.
- Never rewrite history, never delete branches, never run destructive commands.

START OF SESSION
1. Read docs/REALITY.md, docs/posthog-ui-spec.md, docs/posthog-ai-ui-spec.md, docs/ui-requests.md (if present), and docs/prompt-book/v13.md section "Notes on UI kit use (ReUI)" and its plain-language label table. Do not read anything else unless needed.
2. Look at the reference screenshots in docs/reference/posthog/ and compare against the running app. Do not trust your memory of PostHog; open the images. Use `pnpm sample:colours` output to confirm any colour you use.
3. Run the app and capture BEFORE screenshots with `pnpm ui:shots` (build this script in step 0). Save to docs/ui/before/.

NON-NEGOTIABLE RULES
R1. Components only from packages/ui, which is built from ReUI (Base UI variants), coss and shadcn. No raw <button>, <input>, <select>, <textarea>, <table>, <dialog>, <details>, native date or time inputs in apps. Extend the existing lint rule to enforce it and fix every violation.
R2. Icons only through packages/ui/icons (HugeIcons, stroke). One icon per concept, used consistently (an icon map in docs/ui/ICONS.md). No two different actions share an icon. No lucide-react anywhere, including inside ReUI examples you copy.
R3. LAYERING. There are exactly three surface levels, never more:
    L0 canvas: the page and sidebar background (the sampled canvas colour). The main work area is L0, NOT white.
    L1 surface: white; the only colour used for panels, tables, forms, dialogs, popovers.
    L2 inset: a faint tint used only for table header rows, input add-ons, code blocks, selected rows and hover states. L2 is never a container that holds other containers.
    A Panel never contains another Panel. Group content inside a panel with section headings, hairline dividers and spacing, not with more borders or boxes. Build `Panel` so that, in development, rendering one inside another throws an error, and add a Playwright DOM check to `pnpm ui:lint`.
R3b. The old Card export is internal to packages/ui. Apps use Panel, StatStrip, FormSection, etc. A lint rule forbids importing Card outside packages/ui.
R4. COLOUR HUE DISCIPLINE. All neutrals come from one warm-olive ramp defined once in packages/ui/src/styles/globals.css from the sampled tokens in docs/posthog-ui-spec.md (canvas #f3f4f0, surface #ffffff, border #dbded4, inset #e5e7df, text #131526, muted text #666666). Derive any extra step by lightness only, never by picking a new grey. Accent, success, warning, danger, info and the chart palette come only from the spec tokens. No raw hex, no arbitrary Tailwind colours, no bg-gray-*, no opacity hacks that create off-palette greys. Write the ramp and every role in docs/ui/COLOR.md (one table). Contrast AA for all text.
R5. Typography: Inter Variable. Money and quantities use tabular-nums in the same font, never monospace. Sizes: page title 24/32 semibold, section heading 16/24 semibold, body 14/20, table 13/20, label and meta 12/16 (uppercase only for table headers and section eyebrows, with tracking). KPI value 28/32 semibold. Sentence case everywhere.
R6. Spacing on a 4px scale; page gutter 24px; section gap 24px; control height 32px (28px small); radius 6px; borders 1px; shadows only on popovers, menus and dialogs.
R7. Buttons: exactly one primary call to action per view (the amber-edge CTA from the spec), secondary is the grey chunky style, tertiary is ghost. Destructive uses the danger token and always asks for confirmation in an alert dialog. Never two primaries side by side.
R8. COPY. Plain English, short, verbs first, no accounting or developer jargon. Use the label table in docs/prompt-book/v13.md (Customers owe you, You owe suppliers, Entry, Money in, Money out, Adjustment, Account history, Did I make money?). Banned in UI text: ledger, voucher, narration, float, decimal, kernel, phase, tenant, RLS, idempotent, enum values, snake_case, camelCase, placeholder text such as "arrives in a later phase" or "coming soon". Add `docs/ui/COPY.md` (the table, the banned list, 10 examples of good empty states, errors and helper lines) and a copy-lint test that fails on banned words and on any visible text matching [a-z]+_[a-z]+.
R9. UNBUILT FEATURES ARE INVISIBLE. If a page has no real content yet, remove it from navigation and settings trees (feature flag by route existence), do not show placeholder panels. A route that exists must work.
R10. States: every list and screen has skeleton loading (same layout as the content, no spinners over blank space), a designed empty state (icon in a soft circle, one-line title, one-line help, primary action, secondary link; never a warning icon), an error state (what happened, what to do, Retry, Copy details), and a forbidden state.
R11. No logic changes, no new dependencies except components installed from the ReUI, coss or shadcn registries. No inline styles, no one-off CSS files, no arbitrary pixel values outside the tokens.
R12. Keep token and tool usage small: do not read whole files, do not print logs, batch edits, commit after each step. Tests are limited to typecheck, `pnpm ui:shots`, and `pnpm ui:lint`.

STEP 0: SET UP THE TOOLS (30 min)
a. `pnpm ui:shots`: Playwright script that signs in with the dev user, opens the demo company, and screenshots these routes at 1440x900 and 390x844 into a given folder: home, dashboard, entries, add sale, add purchase, money in, sales list, purchases list, parties, items (with New item sheet open), reports hub, one report, settings (general, branding, numbering, team), activity, onboarding step 1, company switcher menu open, command palette open. Run it now for BEFORE.
b. `pnpm ui:lint`: (1) greps for raw elements, raw hex, lucide imports, Card imports outside packages/ui, hard-coded money formatting; (2) Playwright DOM checks on the screenshot routes: no nested [data-slot="panel"], no horizontal scroll, no visible text matching banned words or snake_case, no element with an empty accessible name, no console errors; (3) prints a short pass/fail list.
c. Confirm ReUI is installed with the Base UI variants. If not: add the registry to components.json ("@reui": "https://reui.io/r/{style}/{name}.json"), then install data-grid, filters, kanban, tree, sortable, stepper, timeline, date-selector, number-field, file-upload, autocomplete, badge. Read ReUI's Data Grid page before enabling any compiler setting it mentions. Rewrite lucide imports in everything you add to the icon wrapper.

STEP 1: TOKENS AND PRIMITIVES (60 min) then merge to integration
- Fix the layering in globals.css and the shell: main area = canvas, Panel = white, inset = faint tint. Remove the white rounded frame around the main area if the PostHog reference does not have it (check the images).
- Write docs/ui/COLOR.md and apply the typography and spacing rules above through tokens.
- Re-skin primitives (Button, Input, Select, Combobox, Textarea, Checkbox, Switch, Badge, Tabs, Tooltip, Popover, Dropdown, Dialog, Sheet, AlertDialog, Toast, Kbd, Skeleton) to the tokens. Heights 32/28. Focus ring 2px amber/purple per spec. Inputs are white on canvas.

STEP 2: PATTERN LIBRARY (90 min) then merge to integration and write docs/ui/PATTERNS.md
Build in packages/ui/src/patterns, each with a gallery entry in /dev/ui. Props must be small and typed. Required:
- PageHeader: icon, title, description, breadcrumbs, primary action, secondary actions, optional underline tabs below (saved views), optional right slot. Sticky on scroll with a 1px bottom border only after scrolling.
- Panel (single container; title, description, actions, footer; variants plain and flush for tables), PanelSection (heading + divider inside a panel), nesting guard.
- StatStrip: ONE panel split into 4 to 6 cells by hairlines, each cell with label, value (tabular, 28px), delta chip (green, red, grey, with "vs previous period" tooltip), optional sparkline, optional link. Skeleton and empty ("-") states. An optional small "Explain" ghost icon button appears on hover only.
- FormSection: PostHog settings layout, left column title and description (280px), right column fields, hairline between sections, one container for the whole page. FormGrid (2 columns, collapses to 1 below 768px). FieldRow with label, help text, error, optional "What's this?" popover.
- Fields (built on ReUI/coss): MoneyInput (INR, lakh/crore display, decimal-string value), QuantityInput with unit, PercentInput, DateField (dd/mm/yyyy with a Date Selector popover, today shortcut, typed entry works), PartyPicker (autocomplete with initials avatar, shows balance owed, "+ New customer" inline in a dialog), ItemPicker (shows stock and price, "+ New item" inline), AccountPicker, GstinField (uses the shared validator, shows state name), StateSelect (searchable), TagsInput, FileDrop (ReUI File Upload).
- DataToolbar: search, ReUI Filters (URL-synced), sort menu, view switcher (List, Board, Tree, Report) shown only when the page supports them, columns menu, density toggle (36px / 44px rows), export menu, "Saved views" as underline tabs in PageHeader.
- DataTable wrapper over ReUI Data Grid with the spreadsheet look: hairline cell borders (horizontal always, vertical subtle), sticky header on L2 tint, tabular-nums right-aligned money, sticky first column option, column resize and pin, row selection with shift-range, row hover actions, bulk action bar, inline empty state, footer with count and totals, virtualised, server-pagination ready, keyboard navigation (arrows, Enter to open, Space to select, / to search). Editable-cell mode for line items (Enter to edit, Tab to move, Esc to cancel, paste from Excel).
- BoardView (ReUI Kanban) and TreeView (ReUI Tree) wrappers with the same toolbar, for pages that opt in (for example overdue follow-ups on a board, item groups on a tree).
- DetailLayout: main column plus sticky right summary rail (used by Add sale and document pages); DocumentHeader with status badge and timeline (ReUI Timeline).
- DetailSheet: right Sheet (480 to 640px) with tabs, used for row previews and long create/edit forms. Rule: short forms (up to 8 fields) use Dialog, longer or grid forms use DetailSheet or a full page.
- EmptyState, ErrorState, ForbiddenState, SkeletonBlocks (table, stat strip, form, chart).
- StatusBadge (Draft, Posted, Unpaid, Partly paid, Paid, Overdue, Cancelled, Low stock, Out of stock; colour tokens only, with icon and text).
- ChartPanel: shadcn chart in a Panel, series colours from chart tokens, PostHog-style value pills for a few key points, dashed incomplete period, and a ghost empty state (faint axes, dashed baseline, one-line help and a CTA) instead of a blank box.
- AiAssistButton (sparkle ghost button that opens the context panel with a preset question; disabled with a tooltip if the AI module is not installed), AiSuggestionRow (up to 3 deterministic next-step chips), and the presentational AI components from docs/posthog-ui-spec docs: AiComposer, PromptChips, ChatHistoryList, MessageBlocks (thought row, tool row, planning checklist, insight card, report card), ContextPanel shell with its icon tab strip. Wire no logic; the AI lane connects them. Show them in /dev/ui with fixtures.
- QuickAddMenu: sidebar "+" and Ctrl K entries for Add sale, Add purchase, Money in, Money out, Add customer, Add supplier, Add item, each with its own icon, a one-line description and a shortcut hint.
- CommandPalette content: pages, create actions, recent items, "Ask AI: <typed text>" as the last row.
Gate for step 2: gallery renders every pattern in light mode at two widths; `pnpm typecheck` and `pnpm ui:lint` pass. Merge to integration and tell the main agent by writing "PATTERNS READY <commit>" at the top of docs/ui-requests.md.

STEP 3: APP SHELL AND NAVIGATION (45 min)
- Sidebar order and labels (hide any item whose route does not exist or whose feature is off):
  Daily: Home, Dashboard.
  Money: Sales, Purchases, Money in and out (banking), Customers and suppliers (Parties), Items and stock.
  Insights: Reports, Activity.
  Books (collapsed by default in Simple mode): All entries, GST, Automations.
  Footer: Collapse sidebar, Notifications (with unread count), Settings, Help.
  Section labels are small uppercase muted. Active row uses the L2 fill. Badges show counts that matter (overdue, low stock) from real data; no static counts. Replace the static Starred block with real starred pages, hidden when empty.
- Keep the Apps / Reports / Chat segmented control from the PostHog reference. The Chat tab shows the history list component.
- Company switcher: avatar with logo or identicon, company name, role chip; menu per the account/company design already specified (account, companies, new company, settings, log out).
- A global top-right cluster inside each PageHeader: search (Ctrl K), Ask AI (sparkle, opens the context panel), notifications, help. Remove the sparkle icons from tiles and titles; one AI entry point per page plus contextual Explain on hover.
- Simple mode vs Full mode: a company setting, defaulting to Simple. Simple hides advanced items (All entries, GST until enabled, Automations, Accounting view toggles). Show a small "Show advanced" link at the bottom of the nav.
- Remove or hide the Next.js dev indicator from screenshots by setting its position away from the footer in dev (devIndicators option in the Next config, check the installed version's docs).

STEP 4: SCREENS, IN THIS PRIORITY ORDER (about 2.5 hours; commit after each)
For each screen: use patterns only, fix copy, add the three states, take AFTER shots.
1. Dashboard (rebuild layout only; keep the data hooks):
   - PageHeader "Business overview" with period select (labels: This month, Last 30 days, This quarter, This financial year, Custom range; never raw values), a Compare switch, Refresh. One AI button. No sparkle on tiles.
   - StatStrip with 6 cells: Money in bank and cash, Customers owe you, You owe suppliers, Sales this period, Expenses this period, Profit this period. Each cell has delta chip and an "Open report" link on hover.
   - Two ChartPanels side by side (Sales vs purchases; Cash in vs out), then Top customers and Expense breakdown, then "Things to look at" as a single panel with a list (icon, one line, action) and Overdue invoices as a DataTable panel.
   - For a company with no entries: a single Get started panel with a progress bar, four checklist rows (Add company details, Enter opening balances, Add your first sale, Import from Tally) each with a button, and ghost-empty charts beneath. No numbers displayed as "0.00" tiles shouting at the user: show "-" with "No entries yet".
   - The Quick start popover must not cover the header actions.
2. Add sale (and the same layout for Add purchase, Money in, Money out, Adjustment, Transfer, Returns), keeping the form state and submit handlers:
   - DetailLayout: main column (max 880px) and sticky summary rail (320px).
   - Main: Customer section (PartyPicker; after choosing show outstanding balance, GSTIN and state in a muted line), Details section (Date dd/mm/yyyy defaulting to today, Due date auto-filled from payment terms, Invoice number shown as read-only "Auto: INV/2026-27/0001" with an edit pencil only if the owner allows manual numbers, Reference), Items section (editable DataTable: Item with stock and price hints, Quantity with unit, Rate, Discount %, Tax %, Amount; Enter adds a row, Tab moves, a "+ Add item" button and an "Add many" picker), Notes and attachments (collapsed).
   - Rail: Summary (Subtotal, Discount, GST lines, Round off, Total in large type), "Payment received?" toggle that reveals amount, method and account, a collapsed "What this does to your books" disclosure with the Accounting view switch, and the actions: primary "Save and post", secondary "Save draft", ghost "Cancel".
   - Sticky bottom bar on small screens. Unsaved-changes guard. Inline field errors. Never a calendar popover that covers other fields (popover anchors and flips).
3. Entries, Sales, Purchases lists: PageHeader with title, description, tabs as saved views (All, Draft, Unpaid, Overdue, Paid), DataToolbar, DataTable; row click opens DetailSheet preview with Overview, Payments, History; QuickAddMenu on the primary button with distinct icons, descriptions and shortcuts; a stat strip of three cells above the table (Unpaid, Overdue, Paid in the last 30 days). Empty state: friendly icon, "No sales yet", "Record your first sale in under a minute", button Add sale, link Import from Tally.
4. Items and stock: tabs Items, Groups (TreeView), Low stock; DataTable with In stock status chips; New item opens a DetailSheet with sections Basic info (name, unit, group), Prices and GST (selling price, buying price, HSN or SAC with a "Not sure?" help popover, tax rate select), Stock (opening quantity, rate, warehouse or godown, low-stock alert). Plain helper lines, no jargon, no dashed fieldsets, no nested boxes. Row sheet with Overview, Stock history, Pricing.
5. Settings: keep the tree navigation with search; show only pages that exist; each page is FormSections inside one Panel with a sticky "Save changes" bar that appears only when dirty. Company details, Branding (logo upload with preview, generated identicon option), Numbering (series with live preview "Next number: INV/2026-27/0007"), Tax, Team (DataTable of members with role select and invite dialog), Danger zone (red-bordered action rows with confirmation).
6. Parties (tabs Customers, Suppliers; DataTable with balance and age chips; row sheet with statement), Reports hub (grouped sections with plain-language descriptions, search, favourites, recently viewed), Activity (timeline with filters), Banking (account list, "Match with bank" call to action).
7. Home: PostHog AI home per docs/posthog-ui-spec docs (greeting, composer, chips) plus a single "Needs your attention" list (overdue invoices, low stock, bank items to match) below; real data only, hidden when empty.
8. Onboarding polish with the same primitives (vertical stepper, live company preview, no native selects), then the 404, error and loading screens.

STEP 5: SWEEP AND PROOF (30 min)
- Run `pnpm ui:lint` until clean, then `pnpm ui:shots` for AFTER into docs/ui/after/.
- Create docs/ui/REPORT.md: a before/after table for every route (file paths of both images), what changed, remaining issues, and the list of module pages you could not touch because the main agent was editing them (with the commit to retry after).
- Final typecheck, commit, merge presentational changes into integration, print:
  UI REPORT: routes fixed N/M | lint result | typecheck result | pages skipped for conflicts: list | requests to main agent: list

DEFINITION OF DONE (all must be true)
- No nested Panels anywhere (lint and DOM check pass); only three surface colours visible in any screenshot; no raw hex outside tokens.
- No raw HTML form elements; every control, table and dialog uses packages/ui.
- Every list uses the DataTable wrapper; every create form uses FormSection, Dialog or DetailSheet per the rules.
- No banned words, no snake_case, no placeholder pages, no warning-icon empty states, dates dd/mm/yyyy, money with tabular numerals in Inter.
- One primary button per view. Distinct icons per action. A first-time owner can reach Add sale from Home in two clicks and understands every label.
- Screenshots at 1440 and 390 widths show no horizontal scroll and no overlapping popovers.
```

---

## D. Notes for you

- **Why the side agent can merge foundation work itself:** the main agent never edits packages/ui under this setup, so those commits cannot conflict. Module pages are different: the side agent only restyles pages already merged, and skips any file the main agent touched in the last 30 minutes.
- **Why the main agent is told to build screens last:** Lane B is about to write item screens that copy the current look. Paste section B into it now; otherwise you will pay twice, once for the screens and once for the restyle.
- **Cost:** this is a long prompt but a one-time read. If the side agent is also on Copilot, start a fresh chat after Step 2 (patterns merged) and Step 4's screen 3; it resumes from the git log, `docs/ui/REPORT.md` and the `ui-requests.md` marker.
- **What this will not do:** it does not make the AI answer questions or the reports correct. It builds the shell those features plug into. Those come from the main agent's lanes.
