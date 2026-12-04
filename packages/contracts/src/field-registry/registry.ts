import type { FieldEntity, FieldSpec } from "./types";

/**
 * Authoritative field parity registry (populated per entity in Phase 1+).
 * Intentionally empty in 0.2 so `pnpm verify:parity` enforces full registration before completion.
 */
export const FIELD_REGISTRY: readonly FieldSpec[] = [] as const;

export function getFieldSpecsForEntity(entity: FieldEntity): readonly FieldSpec[] {
  return FIELD_REGISTRY.filter((spec) => spec.entity === entity);
}

export function getStoredFieldSpecs(entity?: FieldEntity): readonly FieldSpec[] {
  return FIELD_REGISTRY.filter(
    (spec) => spec.persistence === "stored" && (!entity || spec.entity === entity),
  );
}
