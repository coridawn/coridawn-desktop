# Indisoftpro Entity System

This document describes how to define, register, and consume entities in Indisoftpro. The Party entity is the reference implementation—copy its structure for new entities.

---

## 1. Entity Definition (`packages/entities/src/*.ts`)

Every entity exports an `EntityDefinition` object registered in `packages/entities/src/index.ts`.

### 1.1 Required Fields

```typescript
import type { EntityDefinition } from "./types";

export const myEntity: EntityDefinition = {
  // Identity
  name: "myEntity",              // kebab-case, used in URLs, permissions, audit
  label: "My Entity",            // English display name
  labelHi: "मेरी एंटिटी",        // Hindi display name (optional - see note)
  description: "What this entity represents",
  aliases: ["alias1", "alias2"], // search aliases (Tally/ERPNext names)

  // Database
  table: "my_entity",            // snake_case table name
  primaryKey: "id",              // usually "id" (uuid)
  tenantColumn: "companyId",     // RLS tenant column

  // Fields (see §2)
  fields: { ... },

  // List configuration (see §3)
  list: { ... },

  // Views (see §4)
  views: { ... },

  // Form sections (see §5)
  form: { ... },

  // Nested forms for 1:N relations (see §6)
  nestedForms?: { ... },

  // Search (see §7)
  search: { ... },

  // Permissions (see §8)
  permissions: { ... },

  // Audit (see §9)
  audit: { ... },

  // Numbering (see §10)
  numbering: { ... },

  // Duplicate detection (see §11)
  duplicateDetection: { ... },

  // Merge (see §12)
  merge: { ... },

  // Quick create (see §13)
  quickCreate: { ... },

  // i18n (see §14)
  i18n: { ... },
};
```

---

## 2. Field Definitions

Each field in `fields` is a `FieldDefinition`:

```typescript
fieldName: {
  type: "text" | "textarea" | "number" | "money" | "quantity" | "percent"
       | "date" | "datetime" | "boolean" | "enum" | "reference" | "uuid"
       | "json" | "tags" | "file" | "richtext",
  label: "Display Label",
  labelHi: "हिंदी लेबल",          // optional
  required?: boolean,
  readOnly?: boolean,
  hidden?: boolean,
  default?: unknown,
  minLength?: number,
  maxLength?: number,
  pattern?: string,               // regex for validation
  min?: number, max?: number, step?: number,
  decimalPlaces?: number,         // for money/quantity/percent
  enum?: string[],                // for type: "enum"
  reference?: string,             // for type: "reference" (entity name)
  searchable?: boolean,
  sortable?: boolean,
  filterable?: boolean,
  units?: string[],               // e.g. ["pcs", "kg"]
  groupBy?: string,               // for board views
  dependsOn?: string,             // conditional field
  tree?: boolean,                 // for hierarchy fields
}
```

**Type Mapping:**

| Type        | UI Component            | Storage        |
| ----------- | ----------------------- | -------------- |
| `text`      | Input                   | varchar        |
| `textarea`  | Textarea                | text           |
| `number`    | NumberField             | numeric(18,4)  |
| `money`     | NumberField (2dp)       | numeric(18,2)  |
| `quantity`  | NumberField (4dp)       | numeric(18,4)  |
| `percent`   | NumberField (2dp)       | numeric(5,2)   |
| `date`      | DatePicker (dd/mm/yyyy) | date           |
| `datetime`  | DateTimePicker          | timestamptz    |
| `boolean`   | Switch                  | boolean        |
| `enum`      | Select                  | varchar        |
| `reference` | Combobox (entity)       | uuid (FK)      |
| `uuid`      | — (hidden)              | uuid           |
| `json`      | — (hidden)              | jsonb          |
| `tags`      | TagsInput               | text[]         |
| `file`      | FileUpload              | uuid (storage) |
| `richtext`  | RichTextEditor          | text           |

---

## 3. List Configuration

```typescript
list: {
  defaultColumns: ["name", "code", "isActive"],  // field names shown by default
  defaultSort: [{ field: "name", direction: "asc" }],
  pageSize: 50,
  density: "comfortable" | "compact",
}
```

---

## 4. Views

Entities can have multiple views. At minimum, a `list` view is required.

```typescript
views: {
  list: {
    type: "list",
    label: "List",
    default: true,
    description: "Tabular view...",
    defaultColumns: ["name", "code", "isActive"],
    defaultSort: [{ field: "name", direction: "asc" }],
    pageSize: 50,
    density: "comfortable",
    selectable: true,
    resizableColumns: true,
    reorderableColumns: true,
  },
  tree?: {
    type: "tree",
    label: "Tree",
    default: false,
    hierarchyField: "parentId",    // self-referencing FK
    labelField: "name",
    columns: ["name", "code", "balance"],
    defaultExpandLevel: 2,
    persistExpansion: true,
    draggable: true,
    preventCycles: true,
    inlineAddChild: true,
    keyboardNavigation: true,
  },
  board?: {
    type: "board",
    label: "Board",
    groupBy: "status",             // enum field
    swimlaneBy?: "priority",
    cardFields: ["name", "amount"],
    columnTotalField: "amount",
    columnTotalFormat: "money",
    virtualized: true,
    keyboardMove: true,
  },
  gallery?: { ... },
  report?: { ... },
  calendar?: { ... },
  timeline?: { ... },
}
```

---

## 5. Form Sections

```typescript
form: {
  sections: [
    {
      name: "basic",
      label: "Basic Information",
      columns: 2,                    // 1, 2, or 3
      fields: ["name", "code", "parentId", "isActive"],
    },
    {
      name: "advanced",
      label: "Advanced",
      columns: 1,
      fields: ["tallyGuid", "sortOrder"],
      conditional: "user.role === 'admin'",  // optional
    },
  ],
}
```

---

## 6. Nested Forms (1:N Relations)

For child entities (addresses, contacts, bank details):

```typescript
nestedForms: {
  addresses: {
    label: "Addresses",
    entity: "partyAddress",          // child entity name
    fields: ["type", "line1", "city", "stateCode", "pinCode", "isDefault"],
    minRows: 1,
    maxRows: 10,
  },
  contacts: {
    label: "Contacts",
    entity: "partyContact",
    fields: ["name", "phone", "email", "isPrimary", "isWhatsApp"],
    minRows: 1,
    maxRows: 20,
  },
}
```

The child entity must also be defined in `packages/entities`.

---

## 7. Search

```typescript
search: {
  fields: ["name", "code", "gstin", "pan"],
  fullText: true,
  transliteration: true,  // Hindi phonetic search
}
```

---

## 8. Permissions

```typescript
permissions: {
  view: "myEntity.view",
  create: "myEntity.create",
  edit: "myEntity.edit",
  delete: "myEntity.delete",
  merge: "myEntity.merge",
  import: "myEntity.import",
  export: "myEntity.export",
  // Optional: approve, post, reverse for voucher-like entities
}
```

Checked automatically by:

- API routes (`defineRoute` guards)
- FormKit (field-level disable)
- DataGrid (toolbar actions)

---

## 9. Audit

```typescript
audit: {
  enabled: true,
  sensitiveFields: ["pan", "gstin", "bankAccount"],
  trackCreate: true,
  trackUpdate: true,
  trackDelete: true,
  trackMerge: true,
}
```

- Inserts row in `audit_log` per mutation
- `sensitiveFields` redacted in before/after JSON
- App role has INSERT/SELECT only on `audit_log` (no UPDATE/DELETE)

---

## 10. Numbering

```typescript
numbering: {
  enabled: true,
  prefix: "ENT",
  padding: 6,
  restartOnFy: true,
  seriesField?: "voucherTypeId",  // for multi-series
}
```

- Gapless allocation via `packages/kernel` numbering sequences
- Used for vouchers, invoices, documents of record

---

## 11. Duplicate Detection

```typescript
duplicateDetection: {
  enabled: true,
  fields: ["name", "gstin", "pan"],
  fuzzyFields: ["name"],
  threshold: 0.85,  // 0-1 similarity
}
```

- Runs on create/import
- Shows preview with match score
- User chooses: create new / merge / cancel

---

## 12. Merge

```typescript
merge: {
  enabled: true,
  strategy: "keep-balances" | "keep-first" | "keep-last" | "manual",
  previewRequired: true,
}
```

- `keep-balances`: sums numeric fields, concatenates text
- Preview shows before/after for every field
- Requires `merge` permission

---

## 13. Quick Create (On-the-Go)

```typescript
quickCreate: {
  enabled: true,
  fields: ["name", "role", "mobile", "gstin"],
}
```

- Triggered from voucher entry, combobox "Create new..."
- Opens minimal drawer with only these fields
- On save, returns new record ID to parent form

---

## 14. i18n

```typescript
i18n: {
  hi: {
    entity: "मेरी एंटिटी",
    entities: "मेरी एंटिटीज़",
    create: "नई एंटिटी बनाएँ",
    edit: "एंटिटी संपादित करें",
    view: "एंटिटी देखें",
    delete: "एंटिटी हटाएँ",
    merge: "एंटिटी मर्ज करें",
    import: "एंटिटी आयात करें",
    export: "एंटिटी निर्यात करें",
  },
}
```

**Note:** Hindi labels are optional. If omitted, English labels are used. The i18n system falls back gracefully.

---

## 15. Registration

In `packages/entities/src/index.ts`:

```typescript
import { registerEntity } from "./types";
import { myEntity } from "./my-entity";

registerEntity(myEntity);

export { myEntity } from "./my-entity";
```

Then add to `getAllEntityDefinitions()` and `entityGroups`.

---

## 16. Consuming an Entity

### 16.1 List Page (`/my-entity`)

```tsx
// app/(shell)/my-entity/page.tsx
import { getEntity } from "@indisoftpro/entities";
import { EntityListPage } from "@indisoftpro/ui/components/entity";

const entity = getEntity("myEntity");

export default function MyEntityListPage() {
  return <EntityListPage entity={entity} />;
}
```

`EntityListPage` (to be built) renders:

- DataGrid with `entity.views.list` config
- Toolbar: search, filters, saved views, export, new
- View switcher tabs (list/tree/board/gallery)

### 16.2 Create/Edit Drawer

```tsx
import { EntityFormDrawer } from "@indisoftpro/ui/components/entity";

<EntityFormDrawer
  entity={entity}
  mode="create"  // or "edit"
  initialData={...}
  onSuccess={() => router.refresh()}
/>
```

### 16.3 Document Page (`/my-entity/[id]`)

```tsx
// app/(shell)/my-entity/[id]/page.tsx
import { EntityDocumentPage } from "@indisoftpro/ui/components/entity";

export default function MyEntityDocumentPage({ params }) {
  return <EntityDocumentPage entity={entity} id={params.id} />;
}
```

Renders tabs for each view in `entity.views`:

- Overview (read-only form)
- Activity (audit log)
- Linked Documents (related entities)
- Attachments

---

## 17. Checklist for New Entity

- [ ] Define `EntityDefinition` in `packages/entities/src/<name>.ts`
- [ ] Export and register in `packages/entities/src/index.ts`
- [ ] Add to `entityGroups` for sidebar navigation
- [ ] Create database migration (table, indexes, RLS policies)
- [ ] Add seed data if predefined (e.g., account groups)
- [ ] Create API routes (list, get, create, update, delete, merge, import, export)
- [ ] Add permissions to RBAC system
- [ ] Build list page (`/my-entity`) using `EntityListPage`
- [ ] Build document page (`/my-entity/[id]`) using `EntityDocumentPage`
- [ ] Test: create, edit, filter, save view, switch views, bulk action, export
- [ ] Test: keyboard-only navigation
- [ ] Test: axe accessibility
- [ ] Add to route crawl e2e test
- [ ] Document in `docs/entities.md` (this file)

---

## 18. Reference: Party Entity

The Party entity (`packages/entities/src/party.ts`) is the canonical reference. It demonstrates:

- **Fields**: 37 fields including nested (addresses, contacts, bankDetails)
- **Views**: list (default), tree (by customerCategory), board (by role)
- **Form**: 5 sections (basic, commercial, tax, contact, other)
- **Nested forms**: addresses, contacts, bankDetails
- **Search**: 6 fields + fullText + transliteration
- **Permissions**: 7 actions
- **Audit**: 5 sensitive fields, all operations tracked
- **Quick create**: 5 fields for on-the-go from voucher entry
- **Duplicate detection**: 5 fields + fuzzy on name/legalName
- **Merge**: keep-balances strategy with preview

Copy `party.ts` as a template and modify for your entity.
