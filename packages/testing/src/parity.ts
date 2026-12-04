import {
  FIELD_REGISTRY,
  type FieldEntity,
  type FieldSpec,
} from "@indisoftpro/contracts";

export const REQUIRED_PARITY_ENTITIES: readonly FieldEntity[] = [
  "company",
  "account",
  "godown",
  "stock_item",
  "voucher",
  "voucher_line",
];

export interface ParityVerificationResult {
  ok: boolean;
  totalSpecs: number;
  storedSpecs: number;
  missingEntities: FieldEntity[];
  invalidSpecs: Array<{ entity: string; key: string; reason: string }>;
  summary: string;
}

/**
 * Validates that `FIELD_REGISTRY` defines complete form->API->DB->GET parity specs
 * for all core accounting entities and every `stored` spec declares valid paths.
 */
export function verifyParityRegistry(
  registry: readonly FieldSpec[] = FIELD_REGISTRY,
  requiredEntities: readonly FieldEntity[] = REQUIRED_PARITY_ENTITIES,
): ParityVerificationResult {
  const presentEntities = new Set(registry.map((spec) => spec.entity));
  const missingEntities = requiredEntities.filter((e) => !presentEntities.has(e));
  const invalidSpecs: Array<{ entity: string; key: string; reason: string }> = [];

  for (const spec of registry) {
    if (spec.persistence === "stored") {
      if (!spec.ui.formPath.trim() || !spec.api.zodPath.trim()) {
        invalidSpecs.push({
          entity: spec.entity,
          key: spec.key,
          reason: "Stored field must specify non-empty ui.formPath and api.zodPath.",
        });
      }
      if (!spec.db.table.trim() || !spec.db.column.trim()) {
        invalidSpecs.push({
          entity: spec.entity,
          key: spec.key,
          reason: "Stored field must specify db.table and db.column.",
        });
      }
    }
  }

  const storedSpecs = registry.filter((s) => s.persistence === "stored").length;
  const ok =
    registry.length > 0 &&
    missingEntities.length === 0 &&
    invalidSpecs.length === 0;

  let summary: string;
  if (registry.length === 0) {
    summary =
      `Parity registry incomplete: FIELD_REGISTRY is empty (0 specs registered). Missing required entities: ${missingEntities.join(", ")}.`;
  } else if (!ok) {
    summary =
      `Parity check failed: missingEntities=[${missingEntities.join(", ")}], invalidSpecs=${String(invalidSpecs.length)}.`;
  } else {
    summary = `Parity registry valid: ${String(registry.length)} specs (${String(storedSpecs)} stored) covering all ${String(requiredEntities.length)} core entities.`;
  }

  return {
    ok,
    totalSpecs: registry.length,
    storedSpecs,
    missingEntities,
    invalidSpecs,
    summary,
  };
}
