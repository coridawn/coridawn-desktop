import type { FieldEntity, FieldSpec } from "./types";
import { COMPANY_AND_SETTINGS_FIELDS } from "./entities/company-and-settings";
import { ACCOUNTS_AND_PARTIES_FIELDS } from "./entities/accounts-and-parties";
import { INVENTORY_MASTERS_FIELDS } from "./entities/inventory-masters";
import { STOCK_ITEM_FIELDS } from "./entities/stock-item";
import { VOUCHERS_AND_CPC_FIELDS } from "./entities/vouchers-and-cpc";

/**
 * Authoritative field parity registry (Invariant I12).
 * Maps every business field across core entities through form -> zod -> Drizzle column -> hydrator -> importer.
 */
export const FIELD_REGISTRY: readonly FieldSpec[] = [
  ...COMPANY_AND_SETTINGS_FIELDS,
  ...ACCOUNTS_AND_PARTIES_FIELDS,
  ...INVENTORY_MASTERS_FIELDS,
  ...STOCK_ITEM_FIELDS,
  ...VOUCHERS_AND_CPC_FIELDS,
];

/**
 * UI-only and derived non-DB controls explicitly catalogued so every field in
 * `docs/audit/field-inventory.json` is either persisted in `FIELD_REGISTRY` or
 * documented with an explicit reason.
 */
export const UI_ONLY_FIELD_SPECS: readonly FieldSpec[] = [
  {
    entity: "voucher",
    key: "autoRoundOff",
    label: "Auto Round-Off Switch",
    kind: "bool",
    ui: { formPath: "autoRoundOff", component: "Switch" },
    api: { zodPath: "uiOnly.autoRoundOff" },
    db: { table: "", column: "" },
    persistence: "ui-only",
    roundTrip: "exact",
    uiOnlyReason:
      "Computes and populates voucher.roundOff before posting; not separately stored",
  },
  {
    entity: "voucher_line",
    key: "discountMode",
    label: "Line Discount Mode (% vs Amount)",
    kind: "enum",
    ui: { formPath: "discountMode", component: "Select" },
    api: { zodPath: "uiOnly.discountMode" },
    db: { table: "", column: "" },
    persistence: "ui-only",
    roundTrip: "exact",
    uiOnlyReason:
      "Client toggle converting percentage input into stored voucher_stock_line.discount amount",
  },
  {
    entity: "voucher_line",
    key: "pasteText",
    label: "Quick Paste Items Textarea",
    kind: "text",
    ui: { formPath: "pasteText", component: "Textarea" },
    api: { zodPath: "uiOnly.pasteText" },
    db: { table: "", column: "" },
    persistence: "ui-only",
    roundTrip: "exact",
    uiOnlyReason: "Parsed client-side into voucher_stock_line rows",
  },
  {
    entity: "stock_item",
    key: "openingValuePreview",
    label: "Opening Stock Total Value",
    kind: "money",
    precision: 2,
    ui: { formPath: "openingValue", component: "CurrencyInput" },
    api: { zodPath: "itemFormSchema.openingValue" },
    db: { table: "stock_item", column: "opening_value" },
    persistence: "derived",
    roundTrip: "normalized",
    uiOnlyReason:
      "Derived from openingQuantity * openingRate (value authoritative on edit)",
  },
];

export function getFieldSpecsForEntity(
  entity: FieldEntity,
): readonly FieldSpec[] {
  return FIELD_REGISTRY.filter((spec) => spec.entity === entity);
}

export function getStoredFieldSpecs(
  entity?: FieldEntity,
): readonly FieldSpec[] {
  return FIELD_REGISTRY.filter(
    (spec) =>
      spec.persistence === "stored" && (!entity || spec.entity === entity),
  );
}

export function getImportableFieldSpecs(
  importerEntity?: string,
): readonly FieldSpec[] {
  return FIELD_REGISTRY.filter(
    (spec) =>
      spec.importer?.importable &&
      (!importerEntity || spec.importer.entities?.includes(importerEntity)),
  );
}

export function getFieldSpecByKey(
  entity: FieldEntity,
  key: string,
): FieldSpec | undefined {
  return FIELD_REGISTRY.find((s) => s.entity === entity && s.key === key);
}
