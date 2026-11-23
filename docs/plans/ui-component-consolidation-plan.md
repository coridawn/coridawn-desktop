# Full-Monorepo UI/UX Component Consolidation & Design System Consistency Audit + Implementation Plan

> **Status:** Approved with 6 Architectural Revisions  
> **Branch:** `refactor/ui-control-consolidation`  
> **Ground Truth:** `packages/ui/src/styles/globals.css` + `@base-ui/react/*` + Tailwind CSS v4 + `cn()`.

---

## Executive Summary

Across `packages/ui`, `apps/app`, and `apps/accounts`, **60+ UI component files** were audited. Four systemic issues drive visual and behavioral drift:
1. **Fragmented Control Chrome & Shadow Gaps:** `inputControlVariants` (`input.tsx`) and `selectTriggerVariants` (`select.tsx`) are separate CVA definitions with different size sets and AI-state support, while `textarea.tsx`, `number-field.tsx`, `phone-input.tsx`, `centre-picker.tsx`, and `master-picker-combobox.tsx` re-implement control chrome manually. Additionally, `globals.css` has `--p-shadow-input-ai-focus` falling back to `initial`, and `.dark` omits all `--p-shadow-input*` overrides (leaving 13% black borders invisible on `#18181b`).
2. **Parallel Control & Pattern Duplicates:**
   - Selection/Pickers: `multi-select.tsx`, `pill-select.tsx`, `ui/date-selector.tsx`, `patterns/pickers.tsx`, `entry-flow/date-picker.tsx`, `accounts/ui/date-picker.tsx`, `master-picker-combobox.tsx`, `ledger-picker.tsx`, `entity-combobox.tsx`, and `InlineSelect.tsx` all build bespoke `Popover` + `<button>` lists instead of composing `Combobox` / `Select` / `DateField`.
   - Overlays: `dropdown-menu.tsx` (Radix + `asChild`) vs `menu.tsx` (Base UI); `drawer.tsx` embedding a duplicate `DrawerMenu*` suite; backdrop mismatch (`bg-black/45` vs `bg-foreground/32`).
   - Dead/Empty Files: `ui/color-picker.tsx`, `custom-accent-color-picker.tsx`, `ui/date-selector.tsx`, `ledger-picker.tsx`, `ai/prompt-input.tsx`.
3. **Critical Functional & Financial Precision Bugs:**
   - `InlineCurrencyInput.tsx` `evaluateMathExpression` performs intermediate `+`, `-`, `*`, `/` in JS `number` (floats) before wrapping in `Decimal`, violating the `decimal.js` rule.
   - `card.tsx` has typo `x-bg-card` (renders transparent).
   - `states.tsx` uses undefined `bg-danger/10 text-danger` tokens.
   - `hierarchical-combobox.tsx` styles `data-[selected]:bg-surface-selected` without ever setting `data-selected`.
   - `PhoneInput` and `packages/ui/src/components/patterns/gstin-field.tsx` use `localVal ?? value` state that ignores external form resets.
4. **Architectural Boundary Leaks:** `ai-elements/prompt-input.tsx` calls `fetch('/api/assistant/mentions?q=...')` directly from `packages/ui`; `packages/ui/src/components/patterns/gstin-field.tsx` duplicates `GST_STATES` instead of using `@indisoftpro/tax`.

---

## Section A: Exhaustive Component Inventory Matrix

### A1. Selection & Search Controls

| File Path | Exported Symbols | Underlying Primitive | Consumer Import Count | Classification | Rationale |
|---|---|---|---|---|---|
| `packages/ui/src/components/ui/combobox.tsx` | `Combobox`, `ComboboxInput`, `ComboboxButton`, `ComboboxSearch`, `ComboboxPopup`, `ComboboxItem`, `ComboboxActionRow`, `ComboboxChips*`, `useComboboxFilter`, `ComboboxPrimitive` (+17) | `@base-ui/react/combobox` | 13 | `KEEP_CANONICAL` | Canonical Tier 1 searchable/multi/async combobox primitive. |
| `packages/ui/src/components/ui/hierarchical-combobox.tsx` | `HierarchicalCombobox`, `findHierarchicalPath`, `HierarchicalOption`, `HierarchicalComboboxProps` | `Popover` + custom `role="combobox"`/`listbox` | 1 | `KEEP_CANONICAL` | Canonical Tier 1 drill-down tree picker; needs token & `data-selected` fixes. |
| `packages/ui/src/components/ui/autocomplete.tsx` | `Autocomplete`, `AutocompleteInput`, `AutocompletePopup`, `AutocompleteItem`, `useAutocompleteFilter` (+12) | `@base-ui/react/autocomplete` | 2 | `KEEP_CANONICAL` | Canonical Tier 1 free-text autocomplete primitive. |
| `packages/ui/src/components/ui/command.tsx` | `CommandDialog*`, `Command`, `CommandInput`, `CommandList`, `CommandItem`, `CommandFooter` (+11) | `@base-ui/react/dialog` + `Autocomplete` | 1 | `KEEP_CANONICAL` | Canonical Tier 1 command palette composition. |
| `packages/ui/src/components/ui/select.tsx` | `Select`, `SelectDot`, `selectTriggerVariants`, `SelectButton`, `SelectTrigger`, `SelectValue`, `SelectPopup`, `SelectItem` (+14) | `@base-ui/react/select` + `useRender` | 77 | `KEEP_CANONICAL` | Canonical Tier 1 non-searchable select primitive. |
| `packages/ui/src/components/ui/multi-select.tsx` | `MultiSelect`, `MultiSelectOption`, `MultiSelectProps` | `Popover` + custom `<button>` list | 3 | `REFACTOR_TO_THIN_WRAPPER` | Re-implements listbox/chips in `Popover`; wrap `Combobox` (`multiple`). |
| `packages/ui/src/components/ui/pill-select.tsx` | `PillSelect`, `PillSelectOption`, `PillSelectProps` | `Popover` + custom `<button>` list | 2 (0 prod) | `MERGE_INTO_CANONICAL` | Zero production consumers; replaced by `ComboboxButton variant="pill"` + `Combobox`. |
| `packages/ui/src/components/ui/date-selector.tsx` | `DateSelector`, `DateSelectorProps` | `Input` + `Popover` + `Calendar` | 0 | `DELETE_DUPLICATE` | Dead duplicate of `DateField` with DST/validation bugs. |
| `packages/ui/src/components/ui/date-field.tsx` | Re-exports `../patterns/date-field` | Barrel | 10 direct (+17 via `patterns`) | `KEEP_CANONICAL` | Consolidation target for all date inputs. |
| `packages/ui/src/components/patterns/date-field.tsx` | `DateField`, `toIsoDateLocal`, `parseCalendarDate`, `toDisplayDate`, `DateFieldProps` | `Input` + `Popover` + `Calendar` | 27 total | `KEEP_CANONICAL` | Strongest IST/noon-safe date picker; absorb `presets` from `entry-flow/date-picker.tsx`. |
| `packages/ui/src/components/patterns/pickers.tsx` | `PartyPicker`, `ItemPicker`, `PartyOption`, `ItemOption` (+2) | `Combobox` | 1 (`gallery.tsx` only) | `DELETE_DUPLICATE` | Unused in prod; name-collides with `apps/app/src/components/patterns/{party,item}-picker.tsx`. |
| `apps/app/src/components/patterns/entity-combobox.tsx` | `EntityCombobox`, `EntityComboboxProps`, `ComboboxOption` | `Popover` + `Button` + `Input` + custom `listbox` | 3 | `REFACTOR_TO_THIN_WRAPPER` | Keep `recentsKey`/async debounce/windowing, delegate trigger/popup/list to `Combobox`. |
| `apps/app/src/components/patterns/hsn-sac-combobox.tsx` | `HsnSacCombobox`, `HsnSacComboboxProps` | `Combobox` | 5 | `KEEP_CANONICAL` | Tier 3 domain adapter already cleanly wrapping `Combobox`. |
| `apps/app/src/components/patterns/account-group-picker.tsx` | `AccountGroupPicker`, `natureLabel`, `natureBadgeVariant`, `PickerGroupItem`, `AccountGroupPickerProps` | `Popover` + `Button` + custom `listbox` | 6 | `REFACTOR_TO_THIN_WRAPPER` | Keep tree + inline server-action create; migrate trigger/popup chrome to Tier 1. |
| `apps/app/src/components/patterns/centre-picker.tsx` | `CostCentrePicker`, `ProfitCentrePicker`, `SelectableCentreItem` | `Popover` + `Button` + `Dialog` + `Select` | 8 | `REFACTOR_TO_THIN_WRAPPER` | Keep date-validity/AI-suggestion/create dialog; migrate trigger/list to `Combobox`. |
| `apps/app/src/components/patterns/godown-picker.tsx` | `GodownPicker`, `GodownOption`, `GodownPickerProps` | `EntityCombobox` | 3 | `KEEP_CANONICAL` | Tier 3 domain adapter; inherits `EntityCombobox` refactor. |
| `apps/app/src/components/patterns/item-picker.tsx` | `ItemPicker`, `PickerStockItem`, `ItemPickerProps` | `EntityCombobox` + `QuickCreateItemDialog` | 2 | `KEEP_CANONICAL` | Tier 3 domain adapter; inherits `EntityCombobox` refactor. |
| `apps/app/src/components/patterns/ledger-picker.tsx` | `LedgerPicker`, `filterAccountsForPurpose`, `LedgerPickerPurpose`, `LedgerPickerProps` | `Popover` + `Input` + `Button` list | 0 | `DELETE_DUPLICATE` | Zero consumers across repo; redundant custom `Popover` list. |
| `apps/app/src/components/patterns/party-picker.tsx` | `PartyPicker`, `PartyOption`, `PartyPickerProps` | `EntityCombobox` + `Dialog` + `Select` | 4 app + 4 e2e | `KEEP_CANONICAL` | Tier 3 domain adapter; inherits `EntityCombobox` refactor. |
| `apps/app/src/app/(shell)/items/item-editor/components/master-picker-combobox.tsx` | `MasterPickerCombobox`, `MasterOption`, `MasterPickerComboboxProps` | `Popover` + `InputGroup` + `Button` + `Dialog` | 1 | `MERGE_INTO_CANONICAL` | Replace with `Combobox` + `Dialog`. |
| `apps/app/src/components/voucher/inline-fields/InlineEntityCombobox.tsx` | `InlineEntityCombobox`, `EntityOption`, `GstinAutofillPayload`, `InlineEntityComboboxProps` | `Popover` + `Button` + `Input` + `InlineTextarea` | 1 + barrel | `REFACTOR_TO_THIN_WRAPPER` | Keep voucher paper composite (Walk-in/Owner/GSTIN/addresses); delegate popup list to `Combobox`. |
| `apps/app/src/components/voucher/inline-fields/InlineSelect.tsx` | `InlineSelect`, `InlineCombobox`, `InlineSelectOption`, `InlineSelectProps` | `Popover` + `Button` + `Input` | 4 | `REFACTOR_TO_THIN_WRAPPER` | Replace bespoke `Popover` list with `Select` / `Combobox` using `variant="inline"`. |
| `apps/app/src/components/voucher/inline-fields/InlineDatePicker.tsx` | `InlineDatePicker`, `InlineDatePickerProps` | `Popover` + `Select` + `Calendar` + `Input` | 1 + barrel | `REFACTOR_TO_THIN_WRAPPER` | Share IST local-date math & presets with `DateField`; keep voucher `inline` trigger. |
| `apps/app/src/modules/transactions/components/entry-flow/date-picker.tsx` | `DatePicker`, `DatePreset`, `DatePickerProps` | `Input` + `Popover` + `Calendar` | 2 | `MERGE_INTO_CANONICAL` | Absorb `presets` prop into `DateField` and delete. |
| `apps/accounts/src/components/ui/state-select.tsx` | `StateSelect`, `StateSelectProps` | `Combobox` | 1 | `KEEP_CANONICAL` | Clean Tier 3 domain adapter over `Combobox`. |
| `apps/accounts/src/components/ui/date-picker.tsx` | `DatePicker`, `DatePickerProps` | `Input` + `Popover` + `Calendar` | 1 | `DELETE_DUPLICATE` | Replace with `DateField` (`packages/ui`). |

### A2. Text, Numeric & AI Prompt Inputs

| File Path | Exported Symbols | Underlying Primitive | Consumer Import Count | Classification | Rationale |
|---|---|---|---|---|---|
| `packages/ui/src/components/ui/input.tsx` | `inputControlVariants`, `InputSize`, `InputVariant`, `InputProps`, `Input`, `InputPrimitive` | `@base-ui/react/input` (or `<input>` for file) | 133 | `KEEP_CANONICAL` | Canonical Tier 1 text input; delegates chrome to shared `control-styles.ts`. |
| `packages/ui/src/components/ui/input-group.tsx` | `inputGroupVariants`, `inputGroupAddonVariants`, `InputGroup*` | `div[role="group"]` + `Input` + `Textarea` | 7 | `KEEP_CANONICAL` | Canonical Tier 1 prefix/suffix addon container. |
| `packages/ui/src/components/ui/textarea.tsx` | `TextareaProps`, `Textarea`, `FieldPrimitive` | `@base-ui/react/field` (`<textarea>`) | 27 | `KEEP_CANONICAL` | Canonical Tier 1 multiline input; consume `controlSurfaceVariants` (never `controlSizeVariants`). |
| `packages/ui/src/components/ui/number-field.tsx` | `NumberField*`, `CursorGrowIcon`, `NumberFieldPrimitive` (+6) | `@base-ui/react/number-field` | 1 | `KEEP_CANONICAL` | Canonical Tier 1 stepped integer/float field; reuse `control-styles.ts`. |
| `packages/ui/src/components/ui/dimension-input.tsx` | `DimensionInput`, `DimensionGuide`, `sanitizeDimension`, `DEFAULT_DIMENSION_UNITS` (+4) | 3× `<input>` + `Select` + `Popover` | 1 | `REFACTOR_TO_THIN_WRAPPER` | Tier 2 pattern; fix float math & invalid shadow. |
| `packages/ui/src/components/ui/otp-field.tsx` | `OTPField`, `OTPFieldInput`, `OTPFieldSeparator`, `OTPFieldPrimitive` | `@base-ui/react/otp-field` | 1 + 1 e2e | `KEEP_CANONICAL` | Canonical Tier 1 OTP primitive. |
| `packages/ui/src/components/ui/money.tsx` | `Money`, `MoneyProps`, `MoneyInput` | `Input` + `decimal.js` | Used across `apps/app` | `KEEP_CANONICAL` | Keep `Money` display; unify `MoneyInput` into Tier 2 `patterns/currency-input.tsx`. |
| `packages/ui/src/components/ui/percent-text.tsx` | `PercentTextProps`, `PercentText`, `Percent`, `PercentInput` | `<span>`; `Input` | 2 | `REFACTOR_TO_THIN_WRAPPER` (`PercentInput`) | Refactor `PercentInput` onto `InputGroup` + fix live `toFixed(2)` cursor-jump bug. |
| `packages/ui/src/components/ui/date-text.tsx` | `DateFormat`, `DateTextProps`, `DateText`, `DateRangeText` | `<span>` + `date-fns` | 23 | `KEEP_CANONICAL` | Display-only component. |
| `packages/ui/src/components/patterns/phone-input.tsx` | `PhoneInputProps`, `PhoneInput` | Custom `<div>` + `<Input unstyled>` | 1 | `REFACTOR_TO_THIN_WRAPPER` | Wrap `InputGroup` + `InputGroupAddon` + `InputGroupInput`; fix stale `localPhone` state. |
| `packages/ui/src/components/patterns/gstin-field.tsx` | `GstinFieldProps`, `GstinField` | `Input` + `Badge` | 2 | `MERGE_INTO_CANONICAL` | Tier 2 UI (`InputGroup` + `Badge`) + optional `onLookup`; remove hardcoded `GST_STATES`. |
| `apps/app/src/components/patterns/gstin-field.tsx` | `GstinFieldDiffItem`, `GstinFieldProps`, `GstinField` | `Input` + `Button` + `Badge` + `Alert` | 1 | `REFACTOR_TO_THIN_WRAPPER` | Tier 3 domain adapter adding `@indisoftpro/tax` `validateGstin` + `/api/gstin/lookup`. |
| `packages/ui/src/components/ai/prompt-input.tsx` | `PromptSlashCommand`, `DEFAULT_COPILOT_SLASH_COMMANDS`, `PromptInput` (+1) | `InputGroup` + `Button` | 0 | `DELETE_DUPLICATE` | Dead legacy duplicate of `ai-elements/prompt-input.tsx`. |
| `packages/ui/src/components/ai-elements/prompt-input.tsx` | `PromptSlashCommand`, `MentionCandidate`, `PromptEffortLevel`, `PromptInput` (+2) | `InputGroup` + `Popover` + `SpeechInput` | 1 | `KEEP_CANONICAL` | Canonical AI prompt input; remove hardcoded `/api/assistant/mentions` fetch. |
| `packages/ui/src/components/ai-elements/speech-input.tsx` | `SpeechInputProps`, `SpeechInput` | `Button` + Web Speech / `MediaRecorder` | 1 | `KEEP_CANONICAL` | Canonical voice input button. |
| `apps/app/src/app/(shell)/items/item-editor/components/currency-input.tsx` | `CurrencyInputProps`, `CurrencyInput` | `InputGroup` | 1 | `MERGE_INTO_CANONICAL` | Replace with Tier 2 `patterns/currency-input.tsx` (`decimal.js` + `InputGroup` + `ai`). |
| `apps/app/src/app/(shell)/items/item-editor/components/numeric-input.tsx` | `NumericInputProps`, `NumericInput` | `InputGroup` | 4 | `MERGE_INTO_CANONICAL` | Replace with Tier 2 `patterns/numeric-input.tsx` (`InputGroup` + `ai` + `decimal.js`). |
| `apps/app/src/components/voucher/inline-fields/InlineCurrencyInput.tsx` | `evaluateMathExpression`, `InlineNumericProps`, `InlineCurrencyInput`, `InlineNumberInput` | `Button` → `Input` | 2 | `REFACTOR_TO_THIN_WRAPPER` | Keep inline voucher UX; rewrite `evaluateMathExpression` in pure `decimal.js`. |
| `apps/app/src/components/voucher/inline-fields/InlineTextField.tsx` | `InlineTextFieldProps`, `InlineTextField` | `Button` → `Input` | 3 | `REFACTOR_TO_THIN_WRAPPER` | Use `variant="inline"` `Input` & fix `Escape` revert bug. |
| `apps/app/src/components/voucher/inline-fields/InlineTextarea.tsx` | `InlineTextareaProps`, `InlineTextarea` | `Button` → `Textarea` | 2 | `REFACTOR_TO_THIN_WRAPPER` | Fix `maxRows` ignored prop & `Escape` revert bug. |

### A3. Other Component Families (Buttons, Overlays, Badges, Forms, Alerts, Tabs/Cards, Grids, AI)

| Family | File Path | Exported Symbols | Underlying Primitive | Consumer Count | Classification | Rationale |
|---|---|---|---|---|---|---|
| **Buttons** | `packages/ui/src/components/ui/button.tsx` | `Button`, `buttonVariants`, `ButtonProps` | `@base-ui/react/use-render` | 273 | `KEEP_CANONICAL` | Deduplicate identical variant aliases; refine `loading` a11y. |
| | `packages/ui/src/components/ui/toggle.tsx` | `Toggle`, `toggleVariants`, `TogglePrimitive` | `@base-ui/react/toggle` | 1 (26 refs) | `KEEP_CANONICAL` | Align radius/disabled tokens with `Button`. |
| | `packages/ui/src/components/ui/toggle-group.tsx` | `ToggleGroup*`, `ToggleGroupPrimitive` (5) | `@base-ui/react/toggle-group` | 0 | `KEEP_CANONICAL` | Fix context override bug & hairline CSS. |
| | `packages/ui/src/components/ui/segmented-control.tsx` | `SegmentedControl*` (6) | Custom `div` + `button` | 2 | `REFACTOR_TO_THIN_WRAPPER` | Migrate onto `@base-ui/react/tabs` or `radio-group` + `h-control-*` tokens. |
| | `packages/ui/src/components/patterns/quick-add-menu.tsx` | `QuickAddMenu`, `QuickAddMenuProps` | `Menu` + `Button` | 0 path (2 refs) | `KEEP_CANONICAL` | Fix double `p-1` & duplicate `aria-label`. |
| | `apps/app/src/components/voucher/inline-fields/DocumentDashedAddButton.tsx` | `DocumentDashedAddButton`, `PolarisActionPill` (+2) | `Button` | 1 path | `REFACTOR_TO_THIN_WRAPPER` | Fix `border-dashed`, `text-semibold` typo, and `PolarisActionPill` height override. |
| **Overlays** | `packages/ui/src/components/ui/dialog.tsx` | `Dialog*` (16 exports) | `@base-ui/react/dialog` | 58 | `KEEP_CANONICAL` | Unify backdrop on `bg-backdrop` (`--backdrop`), standardize title/close tokens. |
| | `packages/ui/src/components/ui/alert-dialog.tsx` | `AlertDialog*` (15 exports) | `@base-ui/react/alert-dialog` | 4 | `KEEP_CANONICAL` | Unify backdrop on `bg-backdrop` & title with `dialog.tsx`. |
| | `packages/ui/src/components/ui/sheet.tsx` | `Sheet*` (15 exports) | `@base-ui/react/dialog` | 11 | `KEEP_CANONICAL` | Unify backdrop on `bg-backdrop`. |
| | `packages/ui/src/components/ui/drawer.tsx` | `Drawer*`, `DrawerMenu*` (25+ exports) | `@base-ui/react/drawer` | 2 | `KEEP_CANONICAL` | Unify backdrop on `bg-backdrop`; remove duplicate `DrawerMenu*` suite & fix destructive text. |
| | `packages/ui/src/components/ui/popover.tsx` | `Popover*` (7 exports) | `@base-ui/react/popover` | 46 | `KEEP_CANONICAL` | Align open/close animation with Base UI `data-starting-style` + `duration-fast`. |
| | `packages/ui/src/components/ui/menu.tsx` | `Menu*` + 17 `DropdownMenu*` aliases | `@base-ui/react/menu` | 12 | `KEEP_CANONICAL` | Canonical menu primitive; replace inline SVGs with `icons.tsx`. |
| | `packages/ui/src/components/ui/dropdown-menu.tsx` | `DropdownMenu*` (15 exports) | `radix-ui` (`asChild`) | 3 | `DELETE_DUPLICATE` | Legacy Radix fork violating `no-asChild`; migrate 3 consumers to `menu.tsx`. |
| | `packages/ui/src/components/ui/context-menu.tsx` | `ContextMenu*` (16 exports) | `@base-ui/react/context-menu` | 0 | `KEEP_CANONICAL` | Replace inline SVGs with `icons.tsx`. |
| | `packages/ui/src/components/patterns/detail-sheet.tsx` | `DetailSheet`, `QuickDialog` (+2) | `Sheet` + `Dialog` | 1 path | `KEEP_CANONICAL` | Remove `sm:max-w-[560px]` & `text-title` overrides. |
| **Badges** | `packages/ui/src/components/reui/badge.tsx` | `Badge`, `badgeVariants`, `BadgeProps` | `@base-ui/react/use-render` | 132 | `KEEP_CANONICAL` | Deduplicate identical `*-light` vs base variant pairs. |
| | `packages/ui/src/components/ui/item-chip.tsx` | `ItemChip`, `ItemAvatarChip`, `ItemSelectChip` | Raw `div` + `Badge` | 0 | `DELETE_DUPLICATE` | Unused; has `w-3 h-3`/`w-4 h-4` bug, wrong icon, and `div[onClick]` a11y bug. |
| | `packages/ui/src/components/ui/party-chip.tsx` | `PartyChip`, `PartyAvatarChip`, `PartySelectChip` | Raw `div` + `Badge` | 0 | `DELETE_DUPLICATE` | Unused; same bugs as `item-chip.tsx`. |
| | `apps/app/src/components/report-studio/indi-sparkle-badge.tsx` | `IndiSparkleBadge`, `IndiInlineSparkle` | Raw `span` | 1 | `REFACTOR_TO_THIN_WRAPPER` | Wrap `Badge variant="ai-light"`. |
| **Forms** | `packages/ui/src/components/ui/checkbox.tsx` | `Checkbox`, `CheckboxProps` | `@base-ui/react/checkbox` | 23 | `KEEP_CANONICAL` | Replace `rounded-[4px]` with `rounded-sm`. |
| | `packages/ui/src/components/ui/switch.tsx` | `Switch`, `SwitchPrimitive` | `@base-ui/react/switch` | 39 | `KEEP_CANONICAL` | Replace `translate-x-[14px]` & add `aria-invalid` ring. |
| | `packages/ui/src/components/ui/label.tsx` | `Label` | `useRender` (`<label>`) | 89 | `KEEP_CANONICAL` | Add `data-disabled` styling parity with `FieldLabel`. |
| **Alerts/States** | `packages/ui/src/components/ui/alert.tsx` | `Alert`, `AlertTitle`, `AlertDescription`, `AlertAction` | `div[role="alert"]` | 45 | `KEEP_CANONICAL` | Replace raw `<button>` dismiss with `<Button>`; remove `weight="fill"` prop drift. |
| | `packages/ui/src/components/ui/empty.tsx` | `Empty*` (6) | Raw `div`s | 15 | `KEEP_CANONICAL` | Fix `EmptyDescription` `<p>` vs `<div>` mismatch. |
| | `packages/ui/src/components/patterns/states.tsx` | `EmptyState`, `ErrorState`, `ForbiddenState` (+3) | Raw `div`s + `Button` | 11 | `REFACTOR_TO_THIN_WRAPPER` | Fix undefined `bg-danger/10 text-danger` & compose `Empty*`. |
| | `apps/app/src/components/patterns/info-banner.tsx` | `InfoBanner` | Raw `div[role="status"]` + `Button` | 3 | `REFACTOR_TO_THIN_WRAPPER` | Compose `Alert variant="info"` instead of custom banner div. |
| **Tabs/Cards** | `packages/ui/src/components/ui/tabs.tsx` | `Tabs*`, `TabsTrigger`, `TabsContent` | `@base-ui/react/tabs` | 14 | `KEEP_CANONICAL` | Fix L91 hardcoded `h-6` overriding `size`. |
| | `packages/ui/src/components/ui/card.tsx` | `Card`, `CardFrame*`, `CardHeader`, `CardTitle` (+8) | `useRender` | 16 | `KEEP_CANONICAL` | **Critical fix:** `x-bg-card` typo on L15; resolve `flex grid` conflict. |
| | `packages/ui/src/components/ui/frame.tsx` | `Frame*` (6) | Plain HTML | 31 | `KEEP_CANONICAL` | Align `px-5 py-4` to `px-card-pad py-card-pad-sm`. |
| | `packages/ui/src/components/ui/accordion.tsx` | `Accordion*` (5) | `@base-ui/react/accordion` | 0 | `KEEP_CANONICAL` | Remove `transition-all` & `ring-[3px]`, add `motion-reduce:transition-none`. |
| | `packages/ui/src/components/patterns/saved-view-tabs.tsx` | `SavedViewTabs*` | Hand-rolled `tablist` + `Popover` | 9 | `REFACTOR_TO_THIN_WRAPPER` | Fix invalid `tablist` ARIA children & add roving tabindex. |
| | `packages/ui/src/components/patterns/page-header.tsx` & `stat-strip.tsx` | `PageHeader`, `StatStrip` | `<header>` / `<div>` + `Button` | 1 / 3 | `KEEP_CANONICAL` | Add `aria-label` & `focus-visible:opacity-100` to icon-only buttons. |
| | `apps/app/src/components/assistant/cards/kpi-card.tsx` | `KpiCard`, `KpiCardProps` | `<div>` + `<svg>` + `Money` | 1 | `REFACTOR_TO_THIN_WRAPPER` | Replace raw `text-emerald-500` & custom badge `<span>` with ReUI `<Badge>`. |
| **Color Pickers** | `packages/ui/src/components/ui/color-picker.tsx` & `custom-accent-color-picker.tsx` | None (0 bytes) | Empty | 0 | `DELETE_DUPLICATE` | Empty dead files. |
| **Deferred (Wave 5)** | `packages/ui/src/components/ui/data-grid.tsx` | `DataGrid` (3,077L) | `@tanstack/react-table` v8 | 3 | `DEFER_WAVE_5` | Legacy v8 grid; migrate 3 consumers to `reui/data-grid` in separate PR. |
| | `packages/ui/src/components/ai/{conversation,message,suggestion,trace}.tsx` | `MessageScroller*`, `Message`, `Bubble*`, `Suggestion`, `Trace*` | Custom observers + `react-markdown` | 8 (`ai` barrel) | `DEFER_WAVE_5` | Consolidate `ai/*` into `ai-elements/*` in separate PR. |

---

## Section B: Four-Dimension Diagnostic Audit

1. **Design Token & Styling Drift:**
   - `globals.css`: `--p-shadow-input-ai-focus` falls back to `initial` in normal contrast mode (wiping out AI focus shadows); `.dark` lacks all `--p-shadow-input*` overrides (13% black borders invisible on `#18181b`).
   - Raw palette & hex: `dimension-input.tsx` (`stroke-blue-600`, `stroke-red-500`, `stroke-green-600`), `kpi-card.tsx` (`text-emerald-500`), `apps/app/src/app/globals.css` (`html[data-contrast="high"]` light-only hexes), `dialog.tsx` (`bg-black/45` vs `bg-foreground/32` in `alert-dialog.tsx`/`sheet.tsx`/`drawer.tsx` — unified to `--backdrop` / `bg-backdrop`).
   - Typos & undefined tokens: `card.tsx:15` (`x-bg-card`), `states.tsx:99` (`bg-danger/10 text-danger`), `DocumentDashedAddButton.tsx:31` (`text-semibold`), `InlineEntityCombobox.tsx:664` & `InlineSelect.tsx:198` (`pointer-events none`), `drawer.tsx:445` (`text-destructive-foreground`).
   - Arbitrary px/non-token values: `accordion.tsx:36` (`transition-all`, `ring-[3px]`), `checkbox.tsx:28` (`rounded-[4px]`), `switch.tsx:59-62` (`translate-x-[14px]`), `multi-select.tsx:140,232` (`max-w-[120px]`, `rounded-[4px]`), `dimension-input.tsx:440,512` (`h-[calc(100%-6px)]`), `data-toolbar.tsx:192-194` (`min-w-[240px]`), `detail-sheet.tsx:53` (`sm:max-w-[560px]`), `info-banner.tsx:22` (`min-w-[180px]`).
   - Ineffective invalid/AI borders: `entity-combobox.tsx:301` & `dimension-input.tsx:407` use `border-destructive` on `border-0` controls; `currency-input.tsx:71-72` & `numeric-input.tsx:51-54` use `border-ai/60` and `h-7!`/`h-8!`/`h-9!`.

2. **Variant & API Contract Drift:**
   - `size` inconsistency (`xs`–`xl` in `Input`, `xs`–`lg` in `Select`, `sm`–`lg` in `Textarea`, hardcoded `sm` in `EntityCombobox`, none in `DateField`).
   - `variant` inconsistency (`outline | soft | ghost` vs `pill | input` vs none).
   - `invalid` vs `aria-invalid`; `ai` (`data-ai="true"`) missing on `SelectTrigger`, `ComboboxButton`, `EntityCombobox`, `DateField`, `NumberField`.

3. **Functional & UX/A11y Parity Gaps:**
   - Missing `role="listbox"`/`role="option"` & ArrowUp/Down in `multi-select.tsx`, `pill-select.tsx`, `centre-picker.tsx`, `ledger-picker.tsx`, `master-picker-combobox.tsx`, `InlineSelect.tsx`, `InlineEntityCombobox.tsx`.
   - `InlineCurrencyInput.tsx` `evaluateMathExpression` uses JS floats before `Decimal`.
   - `InlineDatePicker.tsx` uses UTC `.toISOString().slice(0, 10)` (IST off-by-one bug).
   - `PhoneInput` & `patterns/gstin-field.tsx` `localVal ?? value` ignores external form resets.
   - `saved-view-tabs.tsx` invalid `tablist` children; `page-header.tsx` & `stat-strip.tsx` missing `aria-label` on icon buttons.

4. **Architectural Boundary Violations:**
   - `ai-elements/prompt-input.tsx` calls `fetch('/api/assistant/mentions?q=...')` in `packages/ui`.
   - `packages/ui/src/components/patterns/gstin-field.tsx` duplicates `GST_STATES`.
   - `dropdown-menu.tsx` wraps `radix-ui` with `asChild`.

---

## Section C: Target 3-Tier Component Architecture & Unified Control Contract

### 1. 3-Tier Taxonomy Rules
- **Tier 1 (`packages/ui/src/components/ui`):** Canonical headless-backed primitives (`Input`, `InputGroup`, `Textarea`, `Select`, `Combobox`, `HierarchicalCombobox`, `Autocomplete`, `Command`, `NumberField`, `OTPField`, `Button`, `Toggle`, `Checkbox`, `Switch`, `Dialog`, `AlertDialog`, `Sheet`, `Drawer`, `Popover`, `Menu`, `Tooltip`, `Tabs`, `Card`, `Frame`, `Table`, `Alert`, `Toast`, `Empty`, `reui/badge`, `reui/data-grid`).
- **Tier 2 (`packages/ui/src/components/patterns`):** Domain-agnostic compositions (`DateField`, `CurrencyInput`, `NumericInput`, `DimensionInput`, `PhoneInput`, `PercentInput`, `GstinField`, `MultiSelect`, `DataToolbar`, `DetailSheet`, `SavedViewTabs`).
- **Tier 3 (`apps/*/src/components/**`):** Pure domain adapters (`EntityCombobox`, `PartyPicker`, `ItemPicker`, `GodownPicker`, `AccountGroupPicker`, `CostCentrePicker`, `ProfitCentrePicker`, `HsnSacCombobox`, `StateSelect`, `apps/app/.../GstinField`, `Inline*`).

### 2. Shared Control Style Contract (`packages/ui/src/lib/control-styles.ts`)
Split into:
- **`controlSurfaceVariants`**: Shared by ALL controls (`Input`, `InputGroup`, `Textarea`, `NumberFieldGroup`, `SelectTrigger`, `ComboboxButton`, `HierarchicalCombobox`, `DateField`, `MultiSelect`).
- **`controlSizeVariants`**: Single-line height/padding/font/icon tokens ONLY (never applied to `Textarea`).

Canonical `size`: `"xs" | "sm" | "md" | "lg" | "xl"` (default `"md"`). `@deprecated` shim: `"default"` → `"md"`.  
Canonical `variant`: `"default" | "inline" | "pill" | "ghost"` (default `"default"`). `@deprecated` shims: `"outline"` → `"default"`, `"soft"` → `"pill"`.

| `size` | Height Token | Horizontal Padding | Font Token | Icon Size | Radius Token |
|---|---|---|---|---|---|
| `xs` | `h-control-xs` (24px) | `px-2` / `gap-1` | `text-label` | `size-3.5` | `rounded-control` |
| `sm` | `h-control-sm` (28px) | `px-2.5` / `gap-1.5` | `text-label` | `size-3.5` | `rounded-control` |
| `md` | `h-control-md` (32px) | `px-3` / `gap-2` | `text-label` | `size-4` | `rounded-control` |
| `lg` | `h-control-lg` (36px) | `px-3.5` / `gap-2` | `text-body` | `size-4` | `rounded-control` |
| `xl` | `h-control-xl` (40px) | `px-3.5` / `gap-2` | `text-body` | `size-4.5` | `rounded-control` |

| `variant` | Surface & Border |
|---|---|
| `default` | `w-full bg-surface text-foreground shadow-input hover:shadow-input-strong` |
| `inline` | `w-auto bg-transparent text-foreground shadow-none border-b border-dashed border-transparent hover:border-border-strong focus-within:bg-surface focus-within:shadow-input-focus data-popup-open:bg-surface data-popup-open:shadow-input-focus` |
| `pill` | `w-auto rounded-full bg-surface-secondary text-foreground shadow-none hover:bg-surface-hover focus-visible:bg-surface focus-visible:shadow-input-focus data-popup-open:bg-surface data-popup-open:shadow-input-focus` |
| `ghost` | `w-auto bg-transparent text-foreground shadow-none hover:bg-surface-hover focus-visible:bg-surface focus-visible:shadow-input-focus data-popup-open:bg-surface data-popup-open:shadow-input-focus` |

State contract:
- `invalid={true}` automatically sets `aria-invalid="true"` (triggering `shadow-input-critical` / `shadow-input-critical-focus`).
- `ai={true}` automatically sets `data-ai="true"` (triggering `shadow-input-ai` / `shadow-input-ai-focus`).
- Before making `SelectTrigger` / `ComboboxButton` default to `w-full` (`default` variant), audit existing toolbar usages expecting shrink-to-fit width and pass `variant="pill"` / `variant="ghost"` or `className="w-auto"`.

### 3. `globals.css` Additions (Wave 0)
- Define real `--p-shadow-input-ai-focus` in `:root` and `.dark` (matching `--p-shadow-input-focus` with `--p-color-border-ai-secondary`).
- Add `.dark` overrides for `--p-shadow-input`, `--p-shadow-input-strong`, `--p-shadow-input-focus`, `--p-shadow-input-critical`, `--p-shadow-input-critical-focus`, `--p-shadow-input-disabled`, and `--p-shadow-input-ai-focus`.
- Add `--backdrop: rgba(0, 0, 0, 0.45)` in `:root` and `--backdrop: rgba(0, 0, 0, 0.65)` in `.dark`, mapped to `--color-backdrop: var(--backdrop)` in `@theme inline` so `bg-backdrop` works in both modes.
- Fix `html[data-contrast="high"]` in `apps/app/src/app/globals.css` to support `.dark[data-contrast="high"]`.

---

## Section D: Phased, Zero-Regression Implementation Plan

- **Wave 0: Foundation & Guardrails**
  - Create `packages/ui/src/lib/control-styles.ts` (`controlSurfaceVariants`, `controlSizeVariants`, `normalizeControlSize`, `normalizeControlVariant`, `ControlSize`, `ControlVariant`, `ControlCommonProps`).
  - Fix `packages/ui/src/styles/globals.css` (`--p-shadow-input-ai-focus`, `.dark` `--p-shadow-input*` overrides, `--backdrop` / `--color-backdrop`).
  - Fix `apps/app/src/app/globals.css` (`.dark[data-contrast="high"]`).
  - Update ESLint config (`packages/config/eslint/no-raw-design-tokens.js` / `eslint.config.js`) to flag raw palette classes, `rounded-[`, `h-[`, `text-[` as `"warn"` during Waves 0–3 (promoted to `"error"` in Wave 4).
- **Wave 1: Canonical Tier 1 Primitives**
  - Refactor `input.tsx`, `input-group.tsx`, `textarea.tsx`, `number-field.tsx`, `select.tsx`, `combobox.tsx`, `hierarchical-combobox.tsx`, `button.tsx`, `card.tsx` (`x-bg-card`), `tabs.tsx`, `frame.tsx`, `accordion.tsx`, `checkbox.tsx`, `switch.tsx`, `dialog.tsx`/`alert-dialog.tsx`/`sheet.tsx`/`drawer.tsx` (`bg-backdrop`, remove `DrawerMenu*`), `popover.tsx`, `menu.tsx`, `context-menu.tsx`, `alert.tsx`, `empty.tsx`, `reui/badge.tsx`, `ai-elements/prompt-input.tsx` (`onSearchMentions`).
  - Audit toolbar `SelectTrigger`/`ComboboxButton` shrink-to-fit usages before `w-full` default.
  - Migrate 3 `dropdown-menu.tsx` consumers to `menu.tsx`.
- **Wave 2: Tier 2 Composed Patterns**
  - Create `packages/ui/src/components/patterns/currency-input.tsx` (unifying `MoneyInput` + `item-editor/currency-input.tsx` with `decimal.js` + `InputGroup` + `ai`) and `packages/ui/src/components/patterns/numeric-input.tsx`.
  - Refactor `date-field.tsx` (`size`, `readOnly`, `presets`, `ai`), `phone-input.tsx`, `dimension-input.tsx`, `percent-text.tsx` (`PercentInput`), `multi-select.tsx` (wrap `Combobox` multiple), `gstin-field.tsx`, `states.tsx`, `saved-view-tabs.tsx`, `page-header.tsx`, `stat-strip.tsx`, `data-toolbar.tsx`, `quick-add-menu.tsx`, `detail-sheet.tsx`.
- **Wave 3: Tier 3 Domain Adapters & Consumer Migration**
  - Refactor `entity-combobox.tsx`, `account-group-picker.tsx`, `centre-picker.tsx`, `apps/app/.../gstin-field.tsx`, `info-banner.tsx`, `kpi-tile.tsx`, `kpi-card.tsx`, `InlineCurrencyInput.tsx` (pure `decimal.js` `evaluateMathExpression`), `InlineSelect.tsx`, `InlineEntityCombobox.tsx`, `InlineDatePicker.tsx`, `InlineTextField.tsx`, `InlineTextarea.tsx`, `DocumentDashedAddButton.tsx`, `indi-workspace.tsx`.
  - Migrate `overview-tab.tsx` (`MasterPickerCombobox` → `Combobox`, `currency-input` / `numeric-input` → Tier 2), `entry-flow` `date-picker.tsx` → `DateField`, `accounts/ui/date-picker.tsx` → `DateField`.
  - Codemod `@deprecated` `"outline"`/`"soft"`/`"default"` size/variant usages.
- **Wave 4: Dead-Code Removal & Lint Promotion**
  - Delete verified 0-consumer files (`pill-select.tsx`, `date-selector.tsx`, `patterns/pickers.tsx`, `dropdown-menu.tsx`, `ui/color-picker.tsx`, `item-chip.tsx`, `party-chip.tsx`, `ledger-picker.tsx`, `item-editor/{master-picker-combobox,currency-input,numeric-input}.tsx`, `entry-flow/date-picker.tsx`, `custom-accent-color-picker.tsx`, `accounts/ui/date-picker.tsx`).
  - Promote ESLint raw-token / arbitrary-value guardrail from `"warn"` to `"error"`.
- **Wave 5 (Deferred — Separate PR after Wave 4):**
  - Migrate `packages/ui/src/components/ui/data-grid.tsx` (TanStack v8 → `reui/data-grid` v9) and `packages/ui/src/components/ai/*` → `ai-elements/*`.

---

## Section E: Visual & Functional QA Verification Gate

- `/dev/ui/gallery` side-by-side matrix across `xs`–`xl`, `default`/`inline`/`pill`/`ghost`, and `default`/`hover`/`focus`/`open`/`invalid`/`disabled`/`ai` in light, `.dark`, and `.voucher-a4-sheet`.
- Playwright screenshot captures (`1440×900` & `390×844`) for Item Editor, Voucher Entry Studio, Master/Entity Pickers, and Settings/Modals.
