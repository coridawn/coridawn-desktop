import { describe, expect, it } from "vitest";
import { FIELD_REGISTRY, type FieldSpec } from "@coridawn/contracts";
import {
  ADVANCED_ITEM_COLUMNS,
  BASIC_ITEM_COLUMNS,
  ENTITY_TARGET_FIELDS,
  FieldMappingEngine,
  MASTER_IMPORT_CATALOG,
  REGISTRY_ADVANCED_ITEM_COLUMNS,
  REGISTRY_BASIC_ITEM_COLUMNS,
  UniversalFileReader,
  generateMasterTemplateXlsx,
  resolveRegistryTargetKey,
  type MappableEntityType,
} from "../index";

function sampleValueForSpec(
  spec: FieldSpec | undefined,
  fallbackKey: string,
  entityType: MappableEntityType,
): string {
  if (!spec?.importer) {
    if (fallbackKey === "drCr") return "Dr";
    if (fallbackKey === "voucherType") return "sales";
    if (fallbackKey === "date") return "2026-04-05";
    if (fallbackKey === "altUnit2") return "CTN";
    if (fallbackKey === "altFactor2") return "24";
    if (fallbackKey === "altRole2") return "sales";
    if (/email/i.test(fallbackKey)) return "synth-import@example.com";
    if (
      /^(is|allow|include|rollup|track|reverse|affects|taxInclusive)/i.test(
        fallbackKey,
      )
    ) {
      return "Yes";
    }
    return "Synthetic Sample";
  }

  const { example, valueType, enumValues, columnKey } = spec.importer;
  const k = (columnKey || spec.key).toLowerCase();

  if (valueType === "gstin" || k.includes("gstin")) return "27AAAAA0000A1Z2";
  if (valueType === "pan" || k === "pan") return "AAAAA0000A";
  if (valueType === "email" || k.includes("email"))
    return "synth-import@example.com";
  if (valueType === "phone" || k.includes("phone")) return "9800000011";
  if (valueType === "hsn" || k.includes("hsn") || k === "saccode") {
    return entityType === "services" ? "998311" : "84713010";
  }
  if (valueType === "boolean") return "Yes";
  if (valueType === "date" || k.includes("date")) {
    if (k.includes("expiry")) return "2027-04-05";
    if (k.includes("validto")) return "2027-03-31";
    return "2026-04-05";
  }
  if (valueType === "enum" && enumValues?.length) return enumValues[0]!;
  if (valueType === "number") {
    if (k.includes("gst") && k.includes("rate")) return "18";
    if (k.includes("numerator")) return "12";
    if (k.includes("denominator")) return "1";
    if (k.includes("factor")) return "12";
    if (k.includes("decimal")) return "2";
    return "100";
  }
  if (example && example.trim() !== "") return example;
  return `Synth ${spec.key}`;
}

describe("p1-4 importer template derivation & registry round-trip", () => {
  it("derives ENTITY_TARGET_FIELDS and MASTER_IMPORT_CATALOG from FIELD_REGISTRY without dropping importable fields", () => {
    const importableSpecs = FIELD_REGISTRY.filter(
      (s) => s.importer?.importable,
    );
    expect(importableSpecs.length).toBeGreaterThan(100);

    for (const spec of importableSpecs) {
      const imp = spec.importer!;
      for (const rawEntity of imp.entities ?? []) {
        const entityType = rawEntity as MappableEntityType;
        const targetKey = resolveRegistryTargetKey(entityType, spec);

        const targets = ENTITY_TARGET_FIELDS[entityType];
        expect(targets).toBeDefined();
        expect(targets.some((t) => t.key === targetKey)).toBe(true);

        const catalog = MASTER_IMPORT_CATALOG[entityType];
        expect(catalog).toBeDefined();
        expect(catalog.advancedColumns.some((c) => c.key === targetKey)).toBe(
          true,
        );
        if (imp.depth === "basic") {
          expect(catalog.basicColumns.some((c) => c.key === targetKey)).toBe(
            true,
          );
        }
      }
    }

    expect(REGISTRY_BASIC_ITEM_COLUMNS.length).toBeGreaterThanOrEqual(
      BASIC_ITEM_COLUMNS.length,
    );
    expect(REGISTRY_ADVANCED_ITEM_COLUMNS.length).toBeGreaterThanOrEqual(
      ADVANCED_ITEM_COLUMNS.length,
    );
  });

  it("auto-maps and preserves every importable FieldSpec across XLSX workbook generation & read-back", async () => {
    const entitiesWithImportableSpecs = new Set<MappableEntityType>();
    for (const s of FIELD_REGISTRY) {
      if (!s.importer?.importable) continue;
      for (const e of s.importer.entities ?? []) {
        entitiesWithImportableSpecs.add(e as MappableEntityType);
      }
    }

    const specByEntityAndTarget = new Map<string, FieldSpec>();
    for (const s of FIELD_REGISTRY) {
      if (!s.importer?.importable) continue;
      for (const e of s.importer.entities ?? []) {
        const key = resolveRegistryTargetKey(e as MappableEntityType, s);
        specByEntityAndTarget.set(`${e}::${key}`, s);
      }
    }

    for (const entityType of entitiesWithImportableSpecs) {
      const catalog = MASTER_IMPORT_CATALOG[entityType];
      const headers = catalog.advancedColumns.map((c) => c.header);
      const syntheticRow = catalog.advancedColumns.map((c, idx) => {
        const matchedSpec = specByEntityAndTarget.get(
          `${entityType}::${c.key}`,
        );
        if (!matchedSpec) {
          const catalogSample = catalog.advancedSamples[0]?.[idx];
          if (catalogSample !== undefined && catalogSample !== "") {
            return catalogSample;
          }
        }
        return sampleValueForSpec(matchedSpec, c.key, entityType);
      });

      const generated = await generateMasterTemplateXlsx(entityType, {
        companyName: "Coridawn Parity QA",
        templateDepth: "advanced",
        includeSampleRows: true,
      });
      const read = UniversalFileReader.read(generated.buffer, {
        filename: generated.filename,
      });

      const dataHeaders = read.headers.filter((h) => h !== "Validation Check");
      expect(dataHeaders).toEqual(headers);

      const mapped = FieldMappingEngine.autoMapColumns({
        entityType,
        headers: dataHeaders,
        sampleRows: [syntheticRow],
      });

      for (const [keyPair, s] of specByEntityAndTarget.entries()) {
        if (!keyPair.startsWith(`${entityType}::`)) continue;
        const targetKey = keyPair.split("::")[1]!;
        expect(
          mapped.columnMap[targetKey],
          `Missing autoMapColumns mapping for ${s.entity}.${s.key} -> ${entityType}.${targetKey}`,
        ).toBeTypeOf("number");
      }

      const transformed = FieldMappingEngine.transformRows({
        entityType,
        rows: [syntheticRow],
        columnMap: mapped.columnMap,
      });

      expect(
        transformed.invalidRows,
        `${entityType}: ${JSON.stringify(transformed.invalidRows)}`,
      ).toEqual([]);
      expect(transformed.validRows.length).toBe(1);
      const vals = transformed.validRows[0]!.values;
      for (const [keyPair] of specByEntityAndTarget.entries()) {
        if (!keyPair.startsWith(`${entityType}::`)) continue;
        const targetKey = keyPair.split("::")[1]!;
        expect(vals[targetKey]).toBeDefined();
        expect(String(vals[targetKey]).trim().length).toBeGreaterThan(0);
      }
    }
  }, 30000);
});
