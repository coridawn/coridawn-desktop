import {
  FIELD_REGISTRY,
  getImportableFieldSpecs,
  type FieldSpec,
} from "@coridawn/contracts";
import type { MappableEntityType, TargetFieldDefinition } from "./field-mapper";
import type {
  MasterColumnSpec,
  MasterTemplateSpec,
  TemplateLookupKey,
} from "./master-catalog";

/**
 * Legacy columnKey synonyms between existing importer column definitions and canonical
 * `FIELD_REGISTRY` `importer.columnKey` names so downstream committers keep receiving their
 * expected normalized keys while every registry field & alias auto-maps cleanly.
 */
export const REGISTRY_TO_ENTITY_TARGET_SYNONYMS: Record<
  string,
  Record<string, string>
> = {
  parties: {
    openingBalanceType: "drCr",
    creditPeriodDays: "creditDays",
    gstRegistrationType: "registrationType",
    stateCode: "state",
    addressLine1: "address",
  },
  ledgers: {
    openingBalanceType: "drCr",
    groupName: "group",
    stateCode: "state",
  },
  units: {
    isSimple: "unitType",
    additionalUnit: "secondaryUnit",
  },
  tax_hsn: {
    label: "description",
    hsnSac: "code",
    rate: "gstRate",
    cess: "cessRate",
  },
  items: {
    stockGroupName: "group",
    stockCategoryName: "category",
    baseUnit: "unit",
    godownName: "godown",
    openingQuantity: "openingQty",
    isBatchWise: "batchTracking",
    trackExpiry: "expiryTracking",
  },
  goods: {
    stockGroupName: "group",
    stockCategoryName: "category",
    baseUnit: "unit",
    godownName: "godown",
    openingQuantity: "openingQty",
  },
  services: {
    baseUnit: "unit",
  },
  opening_stock: {
    openingQuantity: "quantity",
    openingRate: "rate",
    openingBatch: "batchName",
    openingMfgDate: "mfgDate",
    openingExpiryDate: "expiryDate",
  },
};

function normaliseAliasToken(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .trim();
}

export function resolveRegistryTargetKey(
  entityType: MappableEntityType,
  spec: FieldSpec,
): string {
  const rawKey = spec.importer?.columnKey || spec.key;
  return REGISTRY_TO_ENTITY_TARGET_SYNONYMS[entityType]?.[rawKey] ?? rawKey;
}

const VALID_LOOKUP_KEYS = new Set<string>([
  "uqc",
  "godownTypes",
  "states",
  "stateCodes",
  "yesNo",
  "taxability",
  "gstRates",
  "calcTypes",
  "itcEligibility",
  "valuationMethods",
  "unitTypes",
  "accountNatures",
  "drCr",
  "itemTypes",
  "voucherTypes",
  "partyTypes",
  "registrationTypes",
  "costCentreTypes",
  "centreStatuses",
  "budgetControlModes",
  "companyGroups",
  "companyUnits",
  "companyGodowns",
  "companyCategories",
  "companyAccountGroups",
  "companyLedgers",
  "companyCostCategories",
  "companyCostCentres",
  "companyProfitCentres",
]);

function mapRegistryLookupKey(
  lookupList: string | undefined,
): TemplateLookupKey | undefined {
  if (!lookupList) return undefined;
  const aliasMap: Record<string, TemplateLookupKey> = {
    itemGstApplicability: "taxability",
    taxCalculationTypes: "calcTypes",
    itemItcEligibility: "itcEligibility",
    accountGroupNatures: "accountNatures",
    gstRegistrationTypes: "registrationTypes",
  };
  const resolved = aliasMap[lookupList] ?? lookupList;
  return VALID_LOOKUP_KEYS.has(resolved)
    ? (resolved as TemplateLookupKey)
    : undefined;
}

/**
 * Derives missing `TargetFieldDefinition` entries and enriches existing aliases from
 * `FIELD_REGISTRY` so `FieldMappingEngine.autoMapColumns` never drops an importable field.
 */
export function applyRegistryToTargetFields(
  entityTargetFields: Record<MappableEntityType, TargetFieldDefinition[]>,
): void {
  const entities = Object.keys(entityTargetFields) as MappableEntityType[];
  for (const entityType of entities) {
    const existing = entityTargetFields[entityType] ?? [];
    const byKey = new Map<string, TargetFieldDefinition>();
    for (const def of existing) {
      byKey.set(def.key, def);
    }

    const importableSpecs = getImportableFieldSpecs(entityType);
    for (const spec of importableSpecs) {
      const imp = spec.importer;
      if (!imp?.importable) continue;
      const targetKey = resolveRegistryTargetKey(entityType, spec);
      const specAliases = [
        targetKey,
        imp.columnKey || spec.key,
        imp.header,
        spec.label,
        ...(imp.aliases ?? []),
      ]
        .filter((v): v is string => typeof v === "string" && v.length > 0)
        .map(normaliseAliasToken)
        .filter((a) => a.length > 0);

      const found = byKey.get(targetKey);
      if (found) {
        const merged = new Set(found.aliases.map(normaliseAliasToken));
        for (const a of specAliases) {
          merged.add(a);
        }
        found.aliases = [...merged];
      } else {
        const created: TargetFieldDefinition = {
          key: targetKey,
          label: imp.header || spec.label,
          required: false,
          aliases: [...new Set(specAliases)],
        };
        existing.push(created);
        byKey.set(targetKey, created);
      }
    }
  }
}

function buildMasterColumnFromSpec(
  entityType: MappableEntityType,
  spec: FieldSpec,
): MasterColumnSpec {
  const imp = spec.importer!;
  const targetKey = resolveRegistryTargetKey(entityType, spec);
  const hintParts = [
    imp.valueType,
    imp.example ? `e.g. ${imp.example}` : "",
  ].filter(Boolean);

  return {
    key: targetKey,
    header: imp.header || spec.label,
    tier: "optional",
    formatHint: `↳ Optional · ${hintParts.join(" · ") || "Registry field"}`,
    ruleDescription: spec.label,
    width: 22,
    lookupKey: mapRegistryLookupKey(imp.lookupList),
  };
}

/**
 * Extends `MASTER_IMPORT_CATALOG` `basicColumns` & `advancedColumns` directly from `FIELD_REGISTRY`
 * and pads sample rows cleanly so every column in `FIELD_REGISTRY` is represented without misalignment.
 */
export function applyRegistryToMasterCatalog(
  catalog: Record<MappableEntityType, MasterTemplateSpec>,
): void {
  const entities = Object.keys(catalog) as MappableEntityType[];
  for (const entityType of entities) {
    const specEntry = catalog[entityType];
    if (!specEntry) continue;

    const basicKeys = new Set(specEntry.basicColumns.map((c) => c.key));
    const advKeys = new Set(specEntry.advancedColumns.map((c) => c.key));
    const importableSpecs = getImportableFieldSpecs(entityType);

    let basicAdded = 0;
    let advAdded = 0;

    for (const fieldSpec of importableSpecs) {
      const imp = fieldSpec.importer;
      if (!imp?.importable) continue;
      const targetKey = resolveRegistryTargetKey(entityType, fieldSpec);

      if (imp.depth === "basic" && !basicKeys.has(targetKey)) {
        specEntry.basicColumns.push(
          buildMasterColumnFromSpec(entityType, fieldSpec),
        );
        basicKeys.add(targetKey);
        basicAdded += 1;
      }

      if (!advKeys.has(targetKey)) {
        specEntry.advancedColumns.push(
          buildMasterColumnFromSpec(entityType, fieldSpec),
        );
        advKeys.add(targetKey);
        advAdded += 1;
      }
    }

    if (basicAdded > 0) {
      for (const row of specEntry.basicSamples) {
        while (row.length < specEntry.basicColumns.length) {
          row.push("");
        }
      }
    }
    if (advAdded > 0) {
      for (const row of specEntry.advancedSamples) {
        while (row.length < specEntry.advancedColumns.length) {
          row.push("");
        }
      }
    }
  }
}

/**
 * Returns full registry-derived column header list for workbook item sheets,
 * preserving base positional columns first so existing workbook parsers remain compatible.
 */
export function deriveCatalogItemHeaders(
  baseHeaders: readonly string[],
  depth: "basic" | "advanced",
): string[] {
  const normExisting = new Set(baseHeaders.map(normaliseAliasToken));
  const out = [...baseHeaders];
  const specs = getImportableFieldSpecs("items").filter(
    (s) => depth === "advanced" || s.importer?.depth === "basic",
  );
  for (const s of specs) {
    const imp = s.importer;
    if (!imp?.header) continue;
    const headerNorm = normaliseAliasToken(imp.header);
    const keyNorm = normaliseAliasToken(imp.columnKey || s.key);
    const aliasNorms = (imp.aliases ?? []).map(normaliseAliasToken);
    if (
      normExisting.has(headerNorm) ||
      normExisting.has(keyNorm) ||
      aliasNorms.some((a) => normExisting.has(a))
    ) {
      continue;
    }
    out.push(imp.header);
    normExisting.add(headerNorm);
    normExisting.add(keyNorm);
  }
  return out;
}

/**
 * Verifies every importable `FieldSpec` in `FIELD_REGISTRY` maps to at least one
 * catalog column & target field across all declared importer entities.
 */
export function listAllImportableRegistryMappings(
  registry: readonly FieldSpec[] = FIELD_REGISTRY,
): Array<{
  specKey: string;
  entityType: MappableEntityType;
  targetKey: string;
  header: string;
}> {
  const out: Array<{
    specKey: string;
    entityType: MappableEntityType;
    targetKey: string;
    header: string;
  }> = [];
  for (const s of registry) {
    if (!s.importer?.importable) continue;
    for (const ent of s.importer.entities ?? []) {
      out.push({
        specKey: `${s.entity}.${s.key}`,
        entityType: ent as MappableEntityType,
        targetKey: resolveRegistryTargetKey(ent as MappableEntityType, s),
        header: s.importer.header || s.label,
      });
    }
  }
  return out;
}
