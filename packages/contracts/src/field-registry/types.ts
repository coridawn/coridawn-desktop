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
  | "account_group"
  | "account"
  | "party"
  | "godown"
  | "unit"
  | "stock_item"
  | "voucher"
  | "voucher_line"
  | "voucher_stock_line"
  | "tax_rate"
  | "cost_centre"
  | "profit_centre";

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
}
