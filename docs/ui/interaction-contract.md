# Interaction Contract

> UX0 — P5.5 UI/UX Foundation. Interaction contracts for every shared primitive used across Indisoftpro. Defines API, keyboard behaviour, focus handling, mobile behaviour, and states.

## Product Rules

1. **Fast paths for common tasks** — the most common action is one click
2. **Progressive disclosure** — advanced fields behind expandable sections
3. **No dead controls** — every visible button, link, and icon does something real
4. **No modal for every navigation** — use pages for complex flows, dialogs for quick actions
5. **No success before server confirm** — show loading, then success only after the server returns
6. **No native dialog** — never use `alert()`, `confirm()`, `prompt()`
7. **No technical jargon** — use plain English for financial actions
8. **Defaults visible and editable** — never hide the default value behind a click
9. **No colour-only status** — always pair colour with text or icon
10. **No mock data in product routes** — real data or empty state only

---

## Page Header

**Component:** `SceneHeader`

**API:**

```tsx
function SceneHeader({
  icon: React.ReactNode;       // page icon (e.g., ReceiptIcon)
  title: string;               // page title (e.g., "Sales invoices")
  description?: React.ReactNode; // optional subtitle
  actions?: React.ReactNode;   // right-aligned action buttons
})
```

**Keyboard:** No interactive elements beyond the actions region.

**Focus:** No focusable elements in the header itself; focus lands on the first action button or page content.

**Mobile:** Title and description stack vertically. Actions scroll horizontally if they overflow.

**States:** None — always visible.

---

## Dense Table

**Component:** coss `Table` with accounting-friendly density

**API:**

```tsx
<Table>
  <TableHeader>
    <TableRow>
      <TableHead>Date</TableHead>
      <TableHead>Number</TableHead>
      <TableHead className="text-right">Amount</TableHead>
    </TableRow>
  </TableHeader>
  <TableBody>
    <TableRow>
      <TableCell>01/04/2025</TableCell>
      <TableCell>INV-001</TableCell>
      <TableCell className="text-right tabular-nums">₹18,450.00</TableCell>
    </TableRow>
  </TableBody>
</Table>
```

**Rules:**

- Numeric columns are right-aligned with `tabular-nums`
- Indian number grouping: `18,45,000.00` (lakh), `1,84,50,000.00` (crore)
- Dates displayed as `dd/mm/yyyy`
- Currency prefix `₹` with two decimal places
- No floats — all amounts are decimal strings from the server
- No accounting math in the UI — totals come from the server

**Keyboard:**

- Arrow keys navigate cells (when `role="grid"`)
- Enter opens row detail or edits cell (if approved)
- Space toggles row selection
- Ctrl+A selects all visible rows

**Focus:** Focus visible ring on selected cell. Focus trapped within table during cell editing.

**Mobile:** Table scrolls horizontally. Critical columns (date, number, amount) are pinned; rest scroll.

**States:**

- **Loading:** Skeleton rows with 8 rows of shimmer
- **Empty:** `EmptyScene` with icon, title, description, optional action
- **Error:** Alert with error message and retry button
- **Forbidden:** Alert explaining permission denied
- **Offline:** Alert explaining offline mode

---

## Filters

**Component:** `FilterBar` pattern + filter chips

**API:**

```tsx
<FilterBar
  start={
    <>
      <StatusFilter value={status} onChange={setStatus} />
      <DateFilter from={from} to={to} onChange={setDateRange} />
      <PartyFilter value={party} onChange={setParty} />
    </>
  }
  end={
    <>
      <span className="text-sm">{filterCount} filters</span>
      <Button onClick={clearFilters}>Clear all</Button>
    </>
  }
/>
```

**Rules:**

- Each filter is a chip showing the active value
- Click chip to edit, X to remove
- "Clear all" removes all filters
- Filter count shows number of active filters
- Date presets: Today, This week, This month, This financial year, Custom
- Company timezone and FY context applied automatically

**Keyboard:**

- Tab moves between filter controls
- Enter applies filter
- Escape clears the current filter being edited

**Focus:** Focus returns to the filter that was changed after apply.

**Mobile:** Filters stack vertically. Filter chips scroll horizontally.

**States:**

- **No filters:** FilterBar shows only "Clear all" hidden
- **Active filters:** Chips visible with count
- **Filtered empty:** "No results match your filters" with "Clear filters" action

---

## View Switcher

**Component:** coss `SegmentedControl` or `Tabs`

**API:**

```tsx
<SegmentedControl
  value={view}
  onChange={setView}
  items={[
    { value: "list", label: "List" },
    { value: "kanban", label: "Board" },
    { value: "calendar", label: "Calendar" },
  ]}
/>
```

**Rules:**

- Offer only views that make sense for the data type
- Preserve filter context when switching views
- Default view is the most common view for the resource
- "Save as view" action to save current configuration

**Keyboard:**

- Arrow keys switch between view options
- Enter confirms selection

**Focus:** Focus remains on the view switcher.

**Mobile:** View switcher becomes a dropdown on narrow screens.

---

## Create / Edit Form

**Component:** coss `Form` + `Field` + `Fieldset`

**API:**

```tsx
<Form onSubmit={handleSubmit}>
  <Fieldset legend="Customer details">
    <Field>
      <FieldLabel required>Customer</FieldLabel>
      <Combobox {...} />
      <FieldDescription>Select or create a customer.</FieldDescription>
      <FieldError>{errors.customer}</FieldError>
    </Field>
  </Fieldset>
  <StickyFormFooter>
    <FormActions
      onSubmit={handleSubmit}
      onSaveDraft={handleSaveDraft}
      onCancel={handleCancel}
    />
  </StickyFormFooter>
</Form>
```

**Rules:**

- Labels above fields, never as placeholders only
- Required fields marked with asterisk (*)
- Optional fields not marked
- System-filled fields show "Auto-filled" indicator
- Error messages below the field, specific and actionable
- Section-level errors above the section
- Multi-column layout on desktop, single column on mobile
- Advanced section collapsed by default
- Sticky footer with Save, Save & New, Cancel

**Keyboard:**

- Tab moves between fields
- Enter submits from single-line fields; Enter creates new line in multiline
- Escape with unsaved changes shows confirmation dialog
- Ctrl+S saves draft

**Focus:**

- Focus lands on first field on mount
- On error, focus lands on first invalid field
- Focus trapped in dialog forms
- Focus restored on dialog close

**Mobile:** Full-screen form. Keyboard pushes content up. Sticky footer remains visible.

**States:**

- **Loading:** Skeleton fields
- **Submitting:** Buttons disabled, spinner shown
- **Success:** Toast after server confirms, navigate to detail or new form
- **Error:** Field-level errors preserved, values preserved
- **Unsaved changes:** Browser beforeunload warning

---

## Dialog

**Component:** coss `Dialog`

**API:**

```tsx
<Dialog open={open} onOpenChange={setOpen}>
  <DialogTrigger render={<Button>New customer</Button>} />
  <DialogPopup>
    <DialogPanel>
      <DialogHeader>
        <DialogTitle>New customer</DialogTitle>
        <DialogDescription>Create a new customer record.</DialogDescription>
      </DialogHeader>
      {/* Form content */}
      <DialogFooter>
        <DialogClose render={<Button variant="outline">Cancel</Button>} />
        <Button type="submit">Create</Button>
      </DialogFooter>
    </DialogPanel>
  </DialogPopup>
</Dialog>
```

**Rules:**

- Use dialog for quick actions (quick-create, confirmations, simple forms)
- Use page for complex forms (voucher entry, multi-step flows)
- No nested dialogs — use drawer or page instead
- Focus trapped within dialog
- Scroll locked when dialog is open
- Escape closes dialog (with unsaved changes warning if needed)

**Keyboard:**

- Escape closes dialog
- Tab cycles within dialog
- Focus trapped

**Focus:**

- Focus trapped within dialog
- Focus lands on first focusable element
- Focus restored to trigger on close

**Mobile:** Full-screen dialog.

---

## Drawer

**Component:** coss `Drawer`

**API:**

```tsx
<Drawer open={open} onOpenChange={setOpen}>
  <DrawerTrigger render={<Button>Details</Button>} />
  <DrawerPopup>
    <DrawerPanel>
      <DrawerHeader>
        <DrawerTitle>Invoice details</DrawerTitle>
      </DrawerHeader>
      {/* Content */}
    </DrawerPanel>
  </DrawerPopup>
</Drawer>
```

**Rules:**

- Use drawer for side-by-side detail views on desktop
- Use drawer for complex forms that don't need a full page
- Drawer slides from right
- Escape closes drawer

**Keyboard:**

- Escape closes drawer
- Tab cycles within drawer
- Focus trapped

**Mobile:** Full-screen drawer.

---

## Destructive Confirmation

**Component:** coss `AlertDialog`

**API:**

```tsx
<AlertDialog open={open} onOpenChange={setOpen}>
  <AlertDialogTrigger render={<Button variant="destructive">Delete</Button>} />
  <AlertDialogPopup>
    <AlertDialogPanel>
      <AlertDialogHeader>
        <AlertDialogTitle>Delete this invoice?</AlertDialogTitle>
        <AlertDialogDescription>
          This will remove INV-001 and all its lines. This cannot be undone.
        </AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel>Cancel</AlertDialogCancel>
        <AlertDialogAction variant="destructive">Delete</AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogPanel>
  </AlertDialogPopup>
</AlertDialog>
```

**Rules:**

- Always explain the downstream effect
- Use domain-specific language ("Cancel this invoice" not "Delete record")
- Destructive action is the primary button (red)
- Cancel is the default (Escape)
- Never auto-confirm destructive actions

**Keyboard:**

- Escape cancels
- Enter confirms the destructive action
- Tab cycles between Cancel and Action

**Focus:**

- Focus trapped
- Focus lands on Cancel button
- Focus restored to trigger on close

---

## Toast / Inline Feedback

**Component:** coss `Toast`

**API:**

```tsx
// Success — only after server confirms
toast.success("Invoice saved", { description: "INV-001 has been posted." });

// Error — mapped to human message
toast.error("Could not save", {
  description: "Customer ABC is blocked. Request ID: req_123.",
});

// Info — non-blocking notification
toast.info("Draft saved", { description: "Your changes are saved as draft." });
```

**Rules:**

- Success toast only after server returns success
- Error toast shows human message and request ID
- Info toast for non-blocking notifications
- Auto-dismiss after 5 seconds
- Action button for retry on error
- No fake progress — show real progress only

**Keyboard:**

- Escape dismisses toast
- Tab focuses action button if present

**Mobile:** Toast appears at bottom of screen.

---

## Empty State

**Component:** `EmptyScene` pattern

**API:**

```tsx
<EmptyScene
  icon={ReceiptIcon}
  title="No invoices yet"
  description="Create your first sales invoice to get started."
  actionHref="/vouchers/new"
  actionLabel="New invoice"
/>
```

**Rules:**

- Icon related to the content
- Clear title explaining what's empty
- Helpful description
- Concrete next action (not disabled button)
- Filtered empty: "No results match your filters" with "Clear filters" action

**States:**

- **First use:** Encouraging message with CTA
- **Filtered empty:** Suggest clearing filters
- **Permission denied:** Explain why user can't see data

---

## Loading State

**Component:** coss `Skeleton` + `Spinner`

**API:**

```tsx
// Table loading — skeleton rows
<Skeleton className="h-8 w-full" />
<Skeleton className="h-8 w-full" />
<Skeleton className="h-8 w-full" />

// Button loading — spinner
<Button disabled>
  <Spinner className="size-4" />
  Saving...
</Button>
```

**Rules:**

- Skeleton matches the layout of the content
- Spinner in buttons shows action is in progress
- No fake progress bars
- Loading state is brief (<2 seconds); after 2 seconds show progress indicator

---

## Error State

**Component:** coss `Alert`

**API:**

```tsx
<Alert variant="error">
  <AlertTitle>Could not load invoices</AlertTitle>
  <AlertDescription>
    The server is temporarily unavailable. Please try again. Request ID: req_123
  </AlertDescription>
  <AlertAction render={<Button onClick={retry}>Retry</Button>} />
</Alert>
```

**Rules:**

- Human message, no technical jargon
- Request ID visible for support
- Retry button
- Map server errors to human messages

---

## Forbidden State

**Component:** coss `Alert` + `Empty`

**API:**

```tsx
<Empty>
  <EmptyMedia variant="icon">
    <LockIcon />
  </EmptyMedia>
  <EmptyTitle>Access restricted</EmptyTitle>
  <EmptyDescription>
    Your role does not permit viewing sales invoices. Contact your admin to
    request access.
  </EmptyDescription>
</Empty>
```

**Rules:**

- Never disclose other tenant's data
- Explain why access is denied
- Suggest next action (contact admin)
- No technical error codes

---

## Offline State

**Component:** coss `Alert`

**API:**

```tsx
<Alert variant="warning">
  <AlertTitle>You are offline</AlertTitle>
  <AlertDescription>Changes will be saved when you reconnect.</AlertDescription>
</Alert>
```

**Rules:**

- Show offline banner at top of page
- Disable submit buttons
- Queue changes locally
- Retry on reconnect

---

## Pagination

**Component:** coss `Pagination`

**API:**

```tsx
<Pagination
  currentPage={page}
  totalPages={totalPages}
  onPageChange={setPage}
  totalCount={totalCount}
/>
```

**Rules:**

- Server-side pagination for large datasets
- Show total count with "X of Y" semantics
- Page size selector (25, 50, 100)
- URL-persisted page number

**Keyboard:**

- Arrow keys navigate pages
- Home goes to first page
- End goes to last page

---

## Bulk Action Bar

**Component:** Sticky bar on row selection

**API:**

```tsx
{
  selectedCount > 0 && (
    <div className="sticky top-0 z-10 flex items-center gap-2 border-b bg-card px-4 py-2">
      <span className="text-sm">{selectedCount} selected</span>
      <Button variant="destructive" onClick={handleDelete}>
        Delete
      </Button>
      <Button onClick={handleExport}>Export</Button>
    </div>
  );
}
```

**Rules:**

- Appears when rows are selected
- Shows affected count
- Actions are permission-checked
- "Deselect all" option

---

## Audit History

**Component:** Timeline in drawer or side panel

**API:**

```tsx
<AuditTimeline events={events}>
  {({ item }) => (
    <AuditEvent>
      <AuditEventTime>{item.timestamp}</AuditEventTime>
      <AuditEventUser>{item.user}</AuditEventUser>
      <AuditEventAction>{item.action}</AuditEventAction>
      <AuditEventDetails>{item.details}</AuditEventDetails>
    </AuditEvent>
  )}
</AuditTimeline>
```

**Rules:**

- Chronological order, newest first
- Shows who, what, when
- Diff view for field changes
- Immutable — cannot be edited

---

## Attachments

**Component:** File list with upload button

**API:**

```tsx
<AttachmentList attachments={attachments}>
  <AttachmentUpload onUpload={handleUpload} />
  {(attachment) => (
    <AttachmentItem
      name={attachment.name}
      size={attachment.size}
      type={attachment.type}
      onDownload={handleDownload}
      onDelete={handleDelete}
    />
  )}
</AttachmentList>
```

**Rules:**

- Show file name, size, type icon
- Download on click
- Delete with confirmation
- Progress indicator for upload
- Max file size enforced

---

## Help Text

**Component:** `FieldDescription` + `Tooltip`

**API:**

```tsx
<Field>
  <FieldLabel>GST rate</FieldLabel>
  <Select {...} />
  <FieldDescription>
    The GST rate applicable to this item.
    <Tooltip>
      <TooltipTrigger render={<Link>What is GST?</Link>} />
      <TooltipPopup>
        Goods and Services Tax is an indirect tax levied on the supply of goods and services.
      </TooltipPopup>
    </Tooltip>
  </FieldDescription>
</Field>
```

**Rules:**

- Inline help for field-level context
- "What is this?" links for accounting terms
- Plain English explanations
- Examples where helpful

---

## Keyboard Shortcuts

| Shortcut   | Action                | Context           |
| ---------- | --------------------- | ----------------- |
| Ctrl+K     | Open command palette  | Global            |
| Ctrl+B     | Toggle sidebar        | Global            |
| Ctrl+S     | Save draft            | Form              |
| Escape     | Close dialog / cancel | Dialog, Drawer    |
| Enter      | Submit form           | Single-line field |
| Enter      | New line              | Multiline field   |
| Tab        | Next field            | Form              |
| Shift+Tab  | Previous field        | Form              |
| Arrow keys | Navigate table cells  | Table (role=grid) |
| Space      | Toggle row selection  | Table             |
| Ctrl+A     | Select all rows       | Table             |

**Rules:**

- No browser-conflicting shortcuts
- No system-conflicting shortcuts
- Visible shortcut hints in UI
- Shortcuts documented in command palette footer

---

## Accessibility Targets

- **WCAG 2.2 AA** compliance
- **Keyboard navigation** for all interactive elements
- **Focus visible** on all focusable elements
- **Screen reader** announcements for state changes
- **Contrast ratio** 4.5:1 minimum for text, 3:1 for large text
- **Reduced motion** respected — no animation when `prefers-reduced-motion: reduce`
- **Zoom to 200%** without content loss
- **Minimum target size** 44x44 CSS pixels

---

## Content Style Guide

### Copy Rules

1. **Plain English** — no technical jargon in end-user copy
2. **Short action labels** — "Save" not "Save changes to database"
3. **Indian terminology** — "Financial year" not "Fiscal year", "Lakh" not "100,000"
4. **Indian currency** — "₹18.45 L" not "INR 184,500.00"
5. **Indian date** — "01/04/2025" (dd/mm/yyyy)
6. **Non-judgmental errors** — "Could not save" not "You failed to save"
7. **No backend jargon** — "Customer record" not "Customer entity"

### Status Badges

| Status    | Colour      | Label     |
| --------- | ----------- | --------- |
| Draft     | Muted       | Draft     |
| Posted    | Success     | Posted    |
| Cancelled | Warning     | Cancelled |
| Pending   | Info        | Pending   |
| Overdue   | Destructive | Overdue   |

### Number Formatting

- **Money:** `₹18,45,000.00` (Indian grouping, two decimals)
- **Compact:** `₹18.45 L` (lakh), `₹1.85 Cr` (crore)
- **Dates:** `01/04/2025` (dd/mm/yyyy)
- **Percentages:** `18.5%` (one decimal)
- **Quantities:** `1,250` (Indian grouping, no decimals for whole numbers)

---

## Dialog vs. Page Decision Criteria

| Use Dialog When         | Use Page When            |
| ----------------------- | ------------------------ |
| Simple form (<5 fields) | Complex form (>5 fields) |
| Quick-create            | Multi-step flow          |
| Confirmation            | Voucher entry            |
| Settings toggle         | Report builder           |
| Single action           | Import wizard            |

---

## Toast vs. Inline Feedback

| Use Toast When            | Use Inline When         |
| ------------------------- | ----------------------- |
| Non-blocking notification | Field-level error       |
| Success after action      | Section-level error     |
| Info message              | Form validation         |
| Global state change       | Specific field feedback |

---

## Optimistic Update Policy

- **Allowed:** UI state changes that are reversible (toggle, select)
- **Not allowed:** Any mutation that writes to the server (save, delete, post)
- **Rollback:** If server rejects, revert UI and show error toast
- **Draft autosave:** Every 30 seconds with conflict detection

---

## Unsaved Changes Warning

- **Browser beforeunload** warning when form is dirty
- **Escape confirmation** dialog when form has unsaved changes
- **Navigation warning** when leaving form with unsaved changes
- **No warning** for read-only pages
