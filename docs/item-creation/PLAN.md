# Item Creation Rebuild — Implementation Plan

**Date**: 2026-11-03  
**Target Reference**: Shopify "Add product" (`docs/reference/d48f2c4e-2e90-41c1-ba42-6aa14fb466ba.png`, `03-add-product-panel-popover.png`)  
**ERP Semantic Reference**: SAP Material Master (`sap-1.png`, `sap-2.png`) for ERP master data coverage (without SAP UI complexity)

---

## 1. Reference Analysis & Visual Deltas (Phase 1)

Comparing the current `apps/app/src/app/(shell)/items/item-form-client.tsx` against the Shopify reference screenshot:

| Element                 | Shopify Reference                                                                                                                                                                                                                                                                                                  | Current Implementation                                               | Delta / Action Required                                                                                                                                                                                        |
| :---------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Top Navigation**      | Round back button (`<`), breadcrumb `Items / Add item` (or `Products / Add product`), center floating dark pill (`Unsaved item · Discard · Save`), right action pill.                                                                                                                                              | Simple back arrow text or static header without floating dirty pill. | Implement circular icon back button, breadcrumb, and a floating fixed/sticky dark pill with white `Save` button that animates in whenever `isDirty` is true. Add `Standard \| Advanced` segmented mode toggle. |
| **Title Input**         | Large borderless heading-style input directly on the canvas (`text-2xl font-semibold bg-transparent border-0`), no card wrapper.                                                                                                                                                                                   | Contained in an input box inside a card.                             | Extract title input outside any card directly onto the canvas; style with `text-2xl font-semibold tracking-tight border-0 shadow-none px-0 focus-visible:ring-0`.                                              |
| **Media Card**          | Large soft-gray rounded card (`bg-surface-secondary/70 rounded-2xl p-8`), centered `+` and label "Upload images, spec sheets or 3D models" framed by soft 3D decorative shapes. Supports drag & drop, multi-file previews, reordering, and primary badge.                                                          | Minimal border box with 3 small icons.                               | Upgrade media card: add elegant SVG decorative 3D geometric shapes (couch, prism, cylinder), multi-image dropzone, thumbnail preview strip with primary image star/badge, and reorder/remove controls.         |
| **Description Card**    | Clean card with full rich-text toolbar: Paragraph style dropdown, Bold, Italic, Underline, Text color, Alignment, Link, Image, Table, Ordered/Unordered lists, Indent/Outdent, Clear formatting, HTML source toggle `</>`. Subtle dashed focus border.                                                             | Basic textarea with placeholder static icons.                        | Implement interactive Rich Text / HTML editor with full toolbar functionality, live HTML toggle, keyboard shortcuts, and dashed focus border.                                                                  |
| **Options Strip**       | Gray strip `+ Add options like alternate unit or pack size` docked directly above the Pricing card.                                                                                                                                                                                                                | Simple button inside a card.                                         | Attach gray header strip to the pricing container with clear toggle state and conversion summary.                                                                                                              |
| **Pricing & Inventory** | Single unified card with hairline dividers: `₹ 0.00` price, pill row (`+ Compare-at`, `+ Cost per item`, `+ Unit price`, `Charge tax` toggle), margin pill, location inventory toggle, quantity with "Available" badge, SKU/Barcode pills, `Sell when out of stock` toggle.                                        | Separate disconnected blocks.                                        | Align card structure with hairline borders, precise token spacing, and expandable pill triggers for optional fields.                                                                                           |
| **Right Rail**          | Status dropdown with descriptive subtitles (Active: sells via selected channels, Draft: not visible, Unlisted: accessible by direct link only). Organization card with label-left, value-right (`Select ↕`) selects for Category, Type, Vendor, Invoice template. Collections & Tags chip rows with `+ Add` pills. | Standard vertical label-above selects.                               | Rebuild right rail to match Shopify's label-left, value-right rhythm. Clicking Category opens searchable hierarchical category popover.                                                                        |
| **Responsive Grid**     | Two-column grid at `≥1100px` (2/3 main, 1/3 right rail), stacks to single column below `1100px` with right rail below main.                                                                                                                                                                                        | Partial responsive layout.                                           | Enforce `grid grid-cols-1 xl:grid-cols-3 gap-6` with right rail stacking properly on smaller viewports.                                                                                                        |

---

## 2. Existing Shared UI Components Inventory

We will reuse and build upon the existing design system components in `packages/ui`:

- **Primitives**: `Button`, `Input`, `Textarea`, `Label`, `Switch`, `Badge`, `Separator`, `Kbd`.
- **Selects & Menus**: `Select`, `SelectTrigger`, `SelectValue`, `SelectPopup`, `SelectItem`, `PillSelect`, `Popover`, `Menu`.
- **Finance & Inventory Inputs**: `MoneyInput`, `Money`, `QuantityInput`, `Quantity`, `DateField`.
- **Feedback & Overlays**: `AlertDialog`, `Dialog`, `Sheet`, `Toast`, `Tooltip`.
- **Navigation & Layout**: `SegmentedControl`, `Tabs` (`TabsList`, `TabsTrigger`, `TabsContent`), `Breadcrumb`.
- **Icons**: HugeIcons via `@indisoftpro/ui/components/ui/icons` (`Stroke.*` and `Fill.*`).

_Rule check: No parallel component duplicates will be created. Necessary improvements are made directly in existing components._

---

## 3. Database Schema & Architecture Analysis

### Current Schema (`packages/db/src/schema/inventory.ts`, `tax.ts`)

- `stock_item`: id, companyId, name, alias, description, stockGroupId, unitId, altUnit, altConversion, hsnSac, gstRate, gstSupplyType, mrp, reorderLevel, minimumOrderQty, openingQuantity, openingRate, openingValue, isBatchWise, isSerialWise, isActive, standardCost, standardSellingPrice.
- `unit`: id, companyId, name, symbol, isSimple, decimalPlaces, baseUnit, additionalUnit, conversion.
- `godown`: id, companyId, name, parentName, alias.
- `stock_group`: id, companyId, name, parentId, isPrimary.
- `stock_category`: id, companyId, name.
- `stock_opening`: id, companyId, stockItemId, godownId, quantity, rate, value, batchName, serialNumber.
- `hsn_sac_master`: id, code, description, unit, isService, cgstRate, sgstRate, igstRate, cessRate, effectiveFrom, effectiveTo, notificationRef, isActive.
- `tax_rate`: id, hsnSacCode, transactionNature, registrationType, placeOfSupply, cgstRate, sgstRate, igstRate, cessRate, isReverseCharge, itcEligibility, effectiveFrom, effectiveTo.

### Gaps & Schema Extensions Needed

1. **Official HSN/SAC Master & Effective-Dated GST Rates**:
   - Seed official GST HSN codes (goods chapters 01-98) and SAC codes (services chapter 99) with real GST rates (0%, 5%, 12%, 18%, 28%), UQC codes, and effective dates.
2. **Draft Autosave**:
   - `item_form_draft` table: `id`, `companyId`, `userId`, `draftKey`, `payload` (JSONB), `updatedAt`.
3. **Advanced View Customizations & Preferences**:
   - `item_view_preference` table: `id`, `companyId`, `userId`, `activeViews` (text array), `mode` ('standard' | 'advanced').
4. **Extended Item Attributes for Advanced Views**:
   - Custom fields, variants, BOM items, compliance (country of origin, e-invoice flag), accounting ledger mapping, and internal notes.

---

## 4. Phase-by-Phase Roadmap

### Phase 1: Pixel-Level Shopify Alignment

- Sticky/floating dirty pill: "Unsaved item" · Discard · Save (white pill).
- Circular back button `<` and breadcrumbs.
- Title: Borderless headline directly on canvas.
- Media upload card: SVG product illustrations, multi-upload drag-and-drop, preview cards, primary tag.
- Description card: Rich-text formatting toolbar (Paragraph styles, formatting buttons, HTML source toggle, dashed focus).
- Pricing & Inventory: Hairline divider card rhythm, expandable pill triggers, margin calculation.
- Right rail: Status dropdown with descriptions, label-left/value-right organization card, Category popover tree, Collection & Tag chips.

### Phase 2: Standard & Advanced Modes

- Segmented mode toggle: `Standard | Advanced` with persistent preference.
- Standard mode: Horizontal tab strip (Basic, Units, Tax, HSN/SAC, Inventory) with AI sparkle dots and validation badges.
- Advanced mode: Adds `+ Add view` popover with ERP modules (Sales, Purchasing, Accounting, Stock Control, Variants, Manufacturing, Compliance, Identifiers, Attachments, Custom Fields, Notes & History).
- Safe view removal warning if view contains data.
- Item type aware defaults (Service disables Inventory, sets SAC).

### Phase 3: Smart HSN/SAC and Tax Autofill

- Official HSN/SAC dataset seeded into `hsn_sac_master` with effective-dated rates.
- Trigram similarity + full-text candidate retrieval + Indian trade synonym dictionary + company item history lookup.
- Pluggable AI re-ranking adapter with fallback to pure retrieval when AI is unavailable.
- Debounced suggestion triggers (on title blur & 800ms description idle).
- Shopify-styled suggestion banner: "Suggested: HSN 3926 · 18% GST · Unit: PCS" [Apply] [Choose another] [Dismiss].
- Field provenance tracking (`user | suggested | default`) with sparkle markers and one-click undo. Never overwrite user edits.
- Tax tab statutory rate preview (CGST/SGST/IGST breakdown, turnover-based digit requirement hints).

### Phase 4: Data Model & API

- Schema extensions and migrations.
- Server actions with Zod validation.
- Draft autosave every 3 seconds when dirty, with prompt restore on return.
- "Save", "Save and add another", "Duplicate item" actions.
- Company tenancy scoping enforced on all operations.

### Phase 5: Form Engineering & A11y

- Single form state across tabs with Zod schema.
- Keyboard shortcuts: `Ctrl+S` (Save), `Ctrl+K` (Search/Category), `Esc` (Dismiss), tab arrow navigation.
- Accessible ARIA tabs and comboboxes.
- Responsive layout and reduced motion support.

### Phase 6: Simplicity Pass

- Verify 1-step creation for title-only items.
- Minimal clicks: Title → Apply suggestion → Price → Save.

### Phase 7 & 8: Tests & Quality Gates

- Unit tests: Retrieval, validation against master, provenance preservation, unit conversions, tax math.
- Integration tests: Server actions, company scoping, draft restore.
- E2E / browser tests and visual fidelity screenshots at 1920×1080 and 1440×900 in light and dark mode.
- Typecheck and lint validation.

### Phase 9: Final Report

- Comprehensive documentation in `docs/item-creation/REPORT.md`.
