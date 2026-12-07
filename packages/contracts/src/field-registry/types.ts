/**
 * Field Persistence-Parity Contract (Invariant I12).
 *
 * Every editable/displayable business field across forms, APIs, importers, and DB
 * tables is catalogued here so `pnpm verify:parity` can verify form -> API -> DB -> GET -> hydrate parity.
 */

export type FieldKind =
  | "money"
  | "rate"
  | "qty"
  | "ratio"
  | "text"
  | "date"
  | "enum"
  | "ref"
  | "bool"
  | "json";

export type FieldPersistence = "stored" | "derived" | "ui-only";

export type FieldRoundTripMode = "exact" | "normalized";

export type FieldEntity =
  | "company"
  | "settings"
  | "account_group"
  | "account"
  | "party"
  | "godown"
  | "unit"
  | "stock_group"
  | "stock_category"
  | "stock_item"
  | "voucher"
  | "voucher_line"
  | "voucher_stock_line"
  | "additional_charge"
  | "bill_allocation"
  | "cpc_split"
  | "tax_rate"
  | "cost_centre"
  | "profit_centre";

export type FieldImporterDepth = "basic" | "advanced";

export type FieldImporterValueType =
  | "string"
  | "number"
  | "boolean"
  | "date"
  | "enum"
  | "gstin"
  | "pan"
  | "hsn"
  | "email"
  | "phone";

export interface FieldImporterSpec {
  /** Whether this field can be imported/exported in spreadsheet templates. */
  importable: boolean;
  /** Basic (quickstart) vs advanced (full compliance/hierarchy) template tier. */
  depth: FieldImporterDepth;
  /** Header text in generated Excel/CSV templates. */
  header?: string;
  /** Canonical column key in importer payloads when distinct from FieldSpec.key. */
  columnKey?: string;
  /** Entity keys in importer catalog (`goods`, `services`, `parties`, `ledgers`, etc.). */
  entities?: readonly string[];
  /** Accepted header aliases (lowercase or display strings). */
  aliases?: readonly string[];
  /** Importer datatype hint. */
  valueType?: FieldImporterValueType;
  /** Whether column is mandatory in importer templates. */
  required?: boolean;
  /** Named static lookup list key (for dropdown validation). */
  lookupList?: string;
  /** Enum options when valueType === "enum" and lookupList is not set. */
  enumValues?: readonly string[];
  /** Example value for sample rows. */
  example?: string;
  /** Guidance note shown in spreadsheet comments / column guide. */
  helpText?: string;
  /** Section heading in template sheet. */
  section?: string;
}

export interface FieldSpec {
  entity: FieldEntity;
  key: string;
  label: string;
  kind: FieldKind;
  ui: {
    formPath: string;
    component: string;
  };
  api: {
    zodPath: string;
  };
  db: {
    table: string;
    column: string;
    transform?: string;
  };
  persistence: FieldPersistence;
  precision?: number;
  roundTrip: FieldRoundTripMode;
  /** Required explanation when persistence === "ui-only" or derived display field. */
  uiOnlyReason?: string;
  /** Importer metadata so spreadsheet templates and field mappers derive from FIELD_REGISTRY. */
  importer?: FieldImporterSpec;
}
