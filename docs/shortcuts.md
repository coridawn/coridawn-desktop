# Indisoftpro Keyboard Shortcuts

Global and contextual shortcuts for power users. All shortcuts use the `Command` (Mac) / `Ctrl` (Windows/Linux) key unless noted.

---

## Global Shortcuts

| Shortcut     | Action                                       | Context  |
| ------------ | -------------------------------------------- | -------- |
| `Ctrl+K`     | Open Command Palette                         | Anywhere |
| `Ctrl+B`     | Toggle Sidebar Collapse                      | Anywhere |
| `Ctrl+/`     | Show Keyboard Shortcuts Overlay              | Anywhere |
| `Esc`        | Close dialog/drawer/popover, clear selection | Anywhere |
| `Ctrl+S`     | Save (form/drawer)                           | In form  |
| `Ctrl+Enter` | Submit form                                  | In form  |

---

## Navigation

| Shortcut     | Action                    | Context  |
| ------------ | ------------------------- | -------- |
| `G` then `D` | Go to Dashboard           | Anywhere |
| `G` then `R` | Go to Reports             | Anywhere |
| `G` then `P` | Go to Parties             | Anywhere |
| `G` then `I` | Go to Items               | Anywhere |
| `G` then `V` | Go to Vouchers            | Anywhere |
| `G` then `S` | Go to Settings            | Anywhere |
| `Alt+←`      | Back (browser history)    | Anywhere |
| `Alt+→`      | Forward (browser history) | Anywhere |

---

## Command Palette (`Ctrl+K`)

| Shortcut     | Action                                                   |
| ------------ | -------------------------------------------------------- |
| `↑` / `↓`    | Navigate results                                         |
| `Enter`      | Execute selected                                         |
| `Ctrl+Enter` | Open in new tab                                          |
| `Esc`        | Close palette                                            |
| Type `/`     | Filter by category (Starred, Pages, Accounting, Actions) |

---

## DataGrid (List Views)

### Navigation

| Shortcut        | Action                         |
| --------------- | ------------------------------ |
| `↑` / `↓`       | Move row selection             |
| `←` / `→`       | Move cell focus (in edit mode) |
| `Home` / `End`  | First / last row               |
| `PgUp` / `PgDn` | Page up/down                   |
| `Ctrl+Home`     | First row                      |
| `Ctrl+End`      | Last row                       |

### Selection

| Shortcut      | Action                           |
| ------------- | -------------------------------- |
| `Space`       | Toggle row selection             |
| `Shift+Space` | Select range (anchor to current) |
| `Ctrl+A`      | Select all rows (filtered)       |
| `Esc`         | Clear selection                  |

### Editing

| Shortcut                  | Action                                    |
| ------------------------- | ----------------------------------------- |
| `Enter` / `F2`            | Start editing focused cell                |
| `Tab`                     | Commit & move right                       |
| `Shift+Tab`               | Commit & move left                        |
| `Enter` (editing)         | Commit & move down                        |
| `Shift+Enter` (editing)   | Commit & move up                          |
| `Esc` (editing)           | Cancel edit                               |
| `Ctrl+D`                  | Fill down (copy value to selected rows)   |
| `Ctrl+R`                  | Fill right (copy value to selected cells) |
| `Ctrl+Z`                  | Undo                                      |
| `Ctrl+Shift+Z` / `Ctrl+Y` | Redo                                      |

### Clipboard

| Shortcut       | Action                                  |
| -------------- | --------------------------------------- |
| `Ctrl+C`       | Copy selected cells/rows as TSV         |
| `Ctrl+V`       | Paste TSV into grid (validates columns) |
| `Ctrl+Shift+C` | Copy with headers                       |

### Column Operations

| Shortcut       | Action                        |
| -------------- | ----------------------------- |
| `Ctrl+Shift+H` | Hide selected column          |
| `Ctrl+Shift+U` | Unhide columns (opens picker) |
| `Ctrl+Shift+P` | Pin column left               |
| `Ctrl+Shift+O` | Pin column right              |

### View & Toolbar

| Shortcut       | Action                       |
| -------------- | ---------------------------- |
| `Shift+?`      | Show shortcuts overlay       |
| `F`            | Focus toolbar search         |
| `/`            | Focus column filter (header) |
| `Ctrl+Shift+F` | Open filter builder          |
| `Ctrl+E`       | Export (CSV/XLSX)            |
| `Ctrl+P`       | Print view                   |

### Row Expansion

| Shortcut              | Action       |
| --------------------- | ------------ |
| `→` (on parent row)   | Expand row   |
| `←` (on expanded row) | Collapse row |
| `Ctrl+→`              | Expand all   |
| `Ctrl+←`              | Collapse all |

---

## Tree View

| Shortcut          | Action                         |
| ----------------- | ------------------------------ |
| `→`               | Expand node                    |
| `←`               | Collapse node / move to parent |
| `↑` / `↓`         | Navigate nodes                 |
| `Enter` / `Space` | Select node                    |
| `Ctrl+→`          | Expand all descendants         |
| `Ctrl+←`          | Collapse all descendants       |
| `F2`              | Inline rename (if enabled)     |
| `Insert`          | Add child (if enabled)         |
| `Delete`          | Delete node (if enabled)       |
| `Drag`            | Reparent (if draggable)        |

---

## Board View (Kanban)

| Shortcut            | Action                           |
| ------------------- | -------------------------------- |
| `←` / `→`           | Move card between columns        |
| `↑` / `↓`           | Move card within column          |
| `Enter`             | Open card detail                 |
| `N`                 | Quick-add card to focused column |
| `Ctrl+←` / `Ctrl+→` | Move column left/right           |

---

## Forms (Drawer/Dialog/Page)

| Shortcut                | Action                             |
| ----------------------- | ---------------------------------- |
| `Tab`                   | Next field                         |
| `Shift+Tab`             | Previous field                     |
| `Enter` (in last field) | Submit                             |
| `Ctrl+Enter`            | Submit (any field)                 |
| `Esc`                   | Close without saving               |
| `Ctrl+S`                | Save                               |
| `Alt+↑` / `Alt+↓`       | Move field up/down (in FieldGroup) |

### DatePicker (dd/mm/yyyy)

| Shortcut                  | Action             |
| ------------------------- | ------------------ |
| `←` / `→`                 | Day -1 / +1        |
| `↑` / `↓`                 | Week -1 / +1       |
| `PgUp` / `PgDn`           | Month -1 / +1      |
| `Ctrl+PgUp` / `Ctrl+PgDn` | Year -1 / +1       |
| `Home`                    | First day of month |
| `End`                     | Last day of month  |
| `Enter`                   | Confirm date       |
| `Esc`                     | Cancel             |

---

## Document Page (Record Detail)

| Shortcut           | Action                                       |
| ------------------ | -------------------------------------------- |
| `Tab` (repeated)   | Cycle: Header → Tabs → Tab content → Actions |
| `1`..`9`           | Switch to tab N (if visible)                 |
| `Ctrl+1`..`Ctrl+9` | Switch to tab N (any)                        |
| `E`                | Edit (opens drawer)                          |
| `D`                | Duplicate                                    |
| `P`                | Print / PDF                                  |
| `H`                | Toggle activity/history panel                |

---

## Import Centre

| Shortcut | Action            |
| -------- | ----------------- |
| `R`      | Run import        |
| `T`      | Retry quarantined |
| `F`      | Refresh status    |

---

## AI Assistant

| Shortcut       | Action                      |
| -------------- | --------------------------- |
| `Ctrl+Shift+A` | Toggle AI panel             |
| `Ctrl+Shift+D` | Create draft from selection |
| `Esc`          | Close AI panel              |

---

## Quick Create (On-the-Go)

Triggered from combobox "Create new..." or `Ctrl+Alt+N`:

| Shortcut     | Action                    |
| ------------ | ------------------------- |
| `Ctrl+Alt+N` | New party (from voucher)  |
| `Ctrl+Alt+I` | New item (from voucher)   |
| `Ctrl+Alt+L` | New ledger (from voucher) |

Inside quick-create drawer: same as Forms shortcuts.

---

## Accessibility Notes

- All shortcuts work with screen readers (announced via `aria-keyshortcuts`)
- Focus visible: `focus-visible:ring-2 focus-visible:ring-ring`
- No keyboard traps (Tab cycles, Esc exits)
- High contrast mode respected (system preference)
- Reduced motion respected (animations disabled)

---

## Customization

Shortcuts are defined in:

- `packages/ui/components/data-grid/components/KeyboardShortcutsOverlay.tsx` (DataGrid)
- `packages/ui/components/shell/command-palette.tsx` (Command Palette)
- `packages/ui/components/shell/app-sidebar.tsx` (Sidebar toggle)

To add a shortcut:

1. Add to the relevant component's shortcut registry
2. Update this document
3. Test keyboard-only flow

---

## Cheat Sheet (Printable)

```
┌─────────────────────────────────────────────────────────────┐
│                    INDISOFTPRO SHORTCUTS                    │
├─────────────────────────────────────────────────────────────┤
│ GLOBAL                                                      │
│   Ctrl+K        Command Palette        Ctrl+B  Sidebar      │
│   Ctrl+/        Shortcuts Overlay      Esc     Close        │
├─────────────────────────────────────────────────────────────┤
│ DATAGRID                                                    │
│   ↑↓            Navigate rows        Space   Toggle select  │
│   Enter/F2      Edit cell              Tab     Commit →     │
│   Shift+Tab     Commit ←               Ctrl+D  Fill down    │
│   Ctrl+R        Fill right             Ctrl+Z  Undo         │
│   Ctrl+C/V      Copy/Paste TSV         Shift+?  Overlay     │
│   F             Search                 /       Column filter│
│   Ctrl+E        Export                 Ctrl+P  Print        │
├─────────────────────────────────────────────────────────────┤
│ TREE                                                        │
│   →←            Expand/Collapse      F2      Rename        │
│   Insert        Add child            Delete  Delete        │
├─────────────────────────────────────────────────────────────┤
│ BOARD                                                       │
│   ←→            Move between cols    ↑↓      Within col    │
│   N             Quick-add card                                │
├─────────────────────────────────────────────────────────────┤
│ FORMS                                                       │
│   Tab           Next field         Ctrl+S  Save            │
│   Enter         Submit               Esc     Cancel        │
├─────────────────────────────────────────────────────────────┤
│ DOCUMENT PAGE                                               │
│   1-9           Switch tab           E       Edit          │
│   D             Duplicate            P       Print/PDF      │
└─────────────────────────────────────────────────────────────┘
```
