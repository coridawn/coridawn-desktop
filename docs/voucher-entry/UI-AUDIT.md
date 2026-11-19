# Indisoftpro UI Audit — Voucher Entry Form v2

Date: 2026-11-13  
Feature: Voucher Entry Form v2 Redesign (FreshBooks Clarity + Shopify Polaris Admin Fluidity)  
Location: `packages/ui` and `apps/app/src/modules/transactions/components/entry-flow`

---

## 1. Inventory of `@indisoftpro/ui` Components

All components installed in `packages/ui/src/components/ui/*` and `components/reui/*` mapped to their target roles in the redesigned Voucher Entry Studio:

| Installed Component | Source                                        | Target Role in Voucher Entry v2                                                                                    |
| ------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `button.tsx`        | `@indisoftpro/ui/components/ui/button`        | Primary action (`Post`), secondary actions (`Save draft`, `Cancel`), split dropdown buttons, ghost icon triggers   |
| `card.tsx`          | `@indisoftpro/ui/components/ui/card`          | Right rail Polaris-grade setting cards (`RailCard`) with 12px radius, hairline border, calm background             |
| `date-selector.tsx` | `@indisoftpro/ui/components/ui/date-selector` | Document issue date and due date picking with calendar popover and typed input                                     |
| `popover.tsx`       | `@indisoftpro/ui/components/ui/popover`       | DatePicker popups, "Review (n)" pre-post checks, row "More" options, Record Payment modal, Tax settings popup      |
| `calendar.tsx`      | `@indisoftpro/ui/components/ui/calendar`      | Interactive date picking calendar inside `DatePicker`                                                              |
| `combobox.tsx`      | `@indisoftpro/ui/components/ui/combobox`      | Searchable customer/supplier picker (`Billed to`) and line-item picker with auto-fill                              |
| `select.tsx`        | `@indisoftpro/ui/components/ui/select`        | GST tax rates, reminder channels, template selectors, term snippets                                                |
| `dropdown-menu.tsx` | `@indisoftpro/ui/components/ui/dropdown-menu` | Split post button menu (`Post & send`, `Post & print`, `Post & new`), action bar `⋯` menu, "Insert terms ▾" menu   |
| `sheet.tsx`         | `@indisoftpro/ui/components/ui/sheet`         | Right-side drawer for Reminders editor, Look & Feel style customizer, and mobile settings rail on screens < 1280px |
| `dialog.tsx`        | `@indisoftpro/ui/components/ui/dialog`        | Shortcuts modal (`?`), Templates dialog, AI natural language describe dialog, Quick Create Customer/Item modal     |
| `table.tsx`         | `@indisoftpro/ui/components/ui/table`         | HSN/SAC tax breakup table, Dr/Cr journal view, open bills allocation table                                         |
| `badge.tsx`         | `@indisoftpro/ui/components/reui/badge`       | Status badges (`Draft`, `Saved`, `Posted`), GST rate pills, tag chips                                              |
| `switch.tsx`        | `@indisoftpro/ui/components/ui/switch`        | Online payments toggle, bank details toggle, UPI QR toggle, prices include GST switch                              |
| `toggle-group.tsx`  | `@indisoftpro/ui/components/ui/toggle-group`  | Reminder channel selectors (Email, WhatsApp, SMS) with unconfigured/disabled states                                |
| `tabs.tsx`          | `@indisoftpro/ui/components/ui/tabs`          | "How this affects your books" (Plain English vs. Dr / Cr Journal)                                                  |
| `tooltip.tsx`       | `@indisoftpro/ui/components/ui/tooltip`       | Truncated item names, keyboard shortcuts, field helpers, honest capability disclaimers                             |
| `input.tsx`         | `@indisoftpro/ui/components/ui/input`         | Styled form inputs, natural date input, quantity, rate, discount values                                            |
| `input-group.tsx`   | `@indisoftpro/ui/components/ui/input-group`   | `₹` currency prefixes and `%` / unit suffixes (`Nos`, `Kg`)                                                        |
| `textarea.tsx`      | `@indisoftpro/ui/components/ui/textarea`      | Auto-growing notes and terms areas without resizable drag handles                                                  |
| `kbd.tsx`           | `@indisoftpro/ui/components/ui/kbd`           | Keyboard shortcut badges inside tooltips, action bar `⋯` menu, and cheat sheet                                     |
| `separator.tsx`     | `@indisoftpro/ui/components/ui/separator`     | Hairline dividers between setting rows and document sections                                                       |
| `skeleton.tsx`      | `@indisoftpro/ui/components/ui/skeleton`      | Initial loading states for company profile, customer master, item masters                                          |
| `alert.tsx`         | `@indisoftpro/ui/components/ui/alert`         | Blocking pre-post validation alerts on submit attempt                                                              |
| `avatar.tsx`        | `@indisoftpro/ui/components/ui/avatar`        | Company logo display and upload box                                                                                |
| `file-upload.tsx`   | `@indisoftpro/ui/components/ui/file-upload`   | Drag-and-drop attachment dropzone with file chips                                                                  |
| `toast.tsx`         | `@indisoftpro/ui/components/ui/toast`         | Sonner notifications for autosave, copy details, validation warnings                                               |
| `icons.tsx`         | `@indisoftpro/ui/components/ui/icons`         | Unified icon primitives (`CheckmarkCircle02Icon`, `Calendar03Icon`, `SparklesIcon`, etc.)                          |

---

## 2. Banned Controls & Enforced Replacements

| Banned Control                         | Reason                                                  | Required Replacement                                                                                                  |
| -------------------------------------- | ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `<input type="date">`                  | Clipped browser-native date pickers, inconsistent OS UI | Custom `DatePicker` composed of `Popover`, `Calendar`, and `Input` with shortcuts (`t`, `y`, `+7`, `+30`) and presets |
| `<input type="file">`                  | Native `Browse… No files selected` styling              | Styled `FileUpload` / dropzone with drag-and-drop and chip previews                                                   |
| `<input type="checkbox">`              | Inconsistent browser checkboxes                         | `@indisoftpro/ui/components/ui/checkbox`                                                                              |
| Native `<select>`                      | Unstyled browser dropdowns without design tokens        | `@indisoftpro/ui/components/ui/select` or `combobox`                                                                  |
| Native `<textarea>` with resize handle | Resizable boxes distorting document layout              | Auto-growing `@indisoftpro/ui/components/ui/textarea` without resize handles                                          |
| Raw `<table>`                          | Breaks token consistency and padding                    | `@indisoftpro/ui/components/ui/table` (`Table`, `TableHeader`, `TableRow`, `TableCell`)                               |
| Ad-hoc `div` clickable buttons         | Inaccessible, lacks focus ring and keyboard controls    | Base UI `Button` or Base UI accessible triggers with `render`                                                         |
| ALL-CAPS accordion bars in paper       | Makes an invoice look like a form                       | Flat FreshBooks document flow; accordions move to the right rail                                                      |

---

## 3. New Shared Primitives to Add

1. **`InlineEditable`**:
   - Renders as plain high-fidelity document text until hover or focus.
   - On hover: subtle hairline underline.
   - On focus/click: active input ring with instant keyboard editing.
   - Used for: Document Title ("Tax Invoice"), Invoice Number ("INV-0001"), Notes, and Terms.
2. **`RailCard`**:
   - Polaris-grade 320px collapsible card with title, summary status chip, smooth collapse/expand.
   - Contains 56px setting rows with label left, control right, hairline dividers, and zero overlap.
   - Supports global "Expand all" / "Collapse all" control from the action bar.
