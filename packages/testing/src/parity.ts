import { existsSync, readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { isTable } from "drizzle-orm";
import { getTableConfig } from "drizzle-orm/pg-core";
import { schema as dbSchema } from "@coridawn/db";
import {
  FIELD_REGISTRY,
  itemFormSchema,
  openingBalanceFormRowSchema,
  itemUnitConversionFormRowSchema,
  itemTaxSlabFormRowSchema,
  itemSupplierRowSchema,
  resolveInventoryField,
  type FieldEntity,
  type FieldSpec,
} from "@coridawn/contracts";
import {
  godownFormSchema,
  partyFormSchema,
  stockGroupFormSchema,
  stockCategoryFormSchema,
  stockUnitFormSchema,
  stockItemFormSchema,
} from "@coridawn/validation/masters";

export const REQUIRED_PARITY_ENTITIES: readonly FieldEntity[] = [
  "company",
  "settings",
  "account_group",
  "account",
  "party",
  "godown",
  "unit",
  "stock_group",
  "stock_category",
  "stock_item",
  "voucher",
  "voucher_line",
  "voucher_stock_line",
  "additional_charge",
  "bill_allocation",
  "cpc_split",
  "tax_rate",
  "cost_centre",
  "profit_centre",
];

/**
 * Infrastructure, audit, RLS, bridge sync, and legacy paise shadow columns
 * excluded from the registered-business-column check.
 */
export const SYSTEM_COLUMNS_ALLOWLIST: Record<string, ReadonlySet<string>> = {
  "*": new Set([
    "id",
    "company_id",
    "created_at",
    "updated_at",
    "created_by",
    "updated_by",
    "tally_guid",
    "import_job_id",
    "source_guid",
    "version",
  ]),
  company: new Set([
    "owner_user_id",
    "onboarding_completed_at",
    "deleted_at",
    "purge_after",
    "delete_requested_by",
    "domain_verify_token",
    "domain_verified_at",
  ]),
  godown: new Set(["hierarchy_path", "depth"]),
  stock_group: new Set(["hierarchy_path", "depth"]),
  stock_category: new Set(["hierarchy_path", "depth"]),
  cost_centre: new Set(["path", "depth"]),
  profit_centre: new Set(["path", "depth"]),
  tax_rate: new Set(["verified"]),
  stock_item: new Set(["verified"]),
  bill_allocation: new Set(["amount_paise"]),
  cost_centre_allocation: new Set(["amount_paise"]),
  voucher: new Set(["source_voucher_id"]),
};

export interface ParityManifestItem {
  id: string;
  entity: string;
  field: string;
  failure:
    | "dropped-in-zod"
    | "no-column"
    | "not-hydrated"
    | "transform-mismatch"
    | "not-importable";
  files: string[];
  exactFixSteps: string[];
  status: "open" | "fixed";
}

export interface ParityManifestFile {
  generatedAt: string;
  branch: string;
  summary: {
    totalOpen: number;
    byFailure: Record<string, number>;
  };
  items: ParityManifestItem[];
}

export interface ParityVerificationResult {
  ok: boolean;
  totalSpecs: number;
  storedSpecs: number;
  missingEntities: FieldEntity[];
  invalidSpecs: Array<{ entity: string; key: string; reason: string }>;
  summary: string;
}

export interface FullParityOptions {
  registry?: readonly FieldSpec[];
  requiredEntities?: readonly FieldEntity[];
  repoRoot?: string;
  inventoryPath?: string;
  manifestPath?: string;
  /** When true, fail if any manifest item still has status === "open". */
  strict?: boolean;
}

export interface FullParityResult {
  ok: boolean;
  strict: boolean;
  totalSpecs: number;
  storedSpecs: number;
  missingEntities: FieldEntity[];
  duplicateKeys: string[];
  invalidSpecs: Array<{ entity: string; key: string; reason: string }>;
  missingDbColumns: Array<{
    entity: string;
    key: string;
    table: string;
    column: string;
    reason: string;
  }>;
  unregisteredDbColumns: Array<{ table: string; column: string }>;
  unmappedInventoryFields: Array<{
    entityGuess: string;
    fieldName: string;
    file: string;
    reason: string;
  }>;
  brokenInventoryMappings: Array<{
    entityGuess: string;
    fieldName: string;
    target: string;
  }>;
  zodStrippedFields: Array<{
    entity: string;
    key: string;
    zodPath: string;
    trackedInManifest: boolean;
  }>;
  openManifestNoColumn: ParityManifestItem[];
  openManifestItems: ParityManifestItem[];
  inventoryStats: {
    total: number;
    mapped: number;
    uiOnly: number;
    unmapped: number;
  };
  summary: string;
}

function getRepoRoot(): string {
  const dir =
    typeof import.meta.dirname === "string"
      ? import.meta.dirname
      : dirname(fileURLToPath(import.meta.url));
  return resolve(dir, "../../..");
}

function introspectDbTables(): Map<string, Set<string>> {
  const map = new Map<string, Set<string>>();
  for (const val of Object.values(dbSchema)) {
    if (val && typeof val === "object" && isTable(val)) {
      const cfg = getTableConfig(val);
      map.set(cfg.name, new Set(cfg.columns.map((c) => c.name)));
    }
  }
  return map;
}

function getKnownZodShapes(): Record<string, Record<string, unknown>> {
  const raw: Record<string, { shape?: Record<string, unknown> }> = {
    itemFormSchema,
    openingBalanceFormRowSchema,
    itemUnitConversionFormRowSchema,
    itemTaxSlabFormRowSchema,
    itemSupplierRowSchema,
    godownFormSchema,
    partyFormSchema,
    stockGroupFormSchema,
    stockCategoryFormSchema,
    stockUnitFormSchema,
    stockItemFormSchema,
  };
  const out: Record<string, Record<string, unknown>> = {};
  for (const [name, zObj] of Object.entries(raw)) {
    if (zObj && typeof zObj === "object" && zObj.shape) {
      out[name] = zObj.shape;
    }
  }
  return out;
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
  const missingEntities = requiredEntities.filter(
    (e) => !presentEntities.has(e),
  );
  const invalidSpecs: Array<{ entity: string; key: string; reason: string }> =
    [];

  for (const spec of registry) {
    if (spec.persistence === "stored") {
      if (!spec.ui.formPath.trim() || !spec.api.zodPath.trim()) {
        invalidSpecs.push({
          entity: spec.entity,
          key: spec.key,
          reason:
            "Stored field must specify non-empty ui.formPath and api.zodPath.",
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
    summary = `Parity registry incomplete: FIELD_REGISTRY is empty (0 specs registered). Missing required entities: ${missingEntities.join(", ")}.`;
  } else if (!ok) {
    summary = `Parity check failed: missingEntities=[${missingEntities.join(", ")}], invalidSpecs=${String(invalidSpecs.length)}.`;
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

/**
 * Full static persistence-parity gate (`pnpm verify:parity`):
 * 1) Validates `FIELD_REGISTRY` completeness and uniqueness.
 * 2) Cross-checks every `stored` FieldSpec against Drizzle `pgTable` introspection (`no-column`)
 *    and ensures every non-system column on parity tables is registered (`unregistered-column`).
 * 3) Cross-checks shared Zod schemas against `FIELD_REGISTRY` to catch `dropped-in-zod` fields.
 * 4) Cross-checks every entry in `docs/audit/field-inventory.json` to ensure zero `unmapped` UI fields.
 * 5) Reads `docs/audit/PARITY-MANIFEST.json`; untracked failures or open `no-column` entries fail immediately,
 *    and `--strict` fails if any manifest item remains `"open"`.
 */
export function verifyFullParity(
  options: FullParityOptions = {},
): FullParityResult {
  const registry = options.registry ?? FIELD_REGISTRY;
  const requiredEntities = options.requiredEntities ?? REQUIRED_PARITY_ENTITIES;
  const repoRoot = options.repoRoot ?? getRepoRoot();
  const inventoryPath =
    options.inventoryPath ??
    resolve(repoRoot, "docs/audit/field-inventory.json");
  const manifestPath =
    options.manifestPath ??
    resolve(repoRoot, "docs/audit/PARITY-MANIFEST.json");
  const strict = Boolean(options.strict);

  const basic = verifyParityRegistry(registry, requiredEntities);
  const seenKeys = new Set<string>();
  const duplicateKeys: string[] = [];
  const specIndex = new Set<string>();

  for (const spec of registry) {
    const id = `${spec.entity}.${spec.key}`;
    if (seenKeys.has(id)) {
      duplicateKeys.push(id);
    }
    seenKeys.add(id);
    specIndex.add(id);
  }

  // 1. Load manifest if present
  let manifestItems: ParityManifestItem[] = [];
  if (existsSync(manifestPath)) {
    const parsed = JSON.parse(
      readFileSync(manifestPath, "utf8"),
    ) as ParityManifestFile;
    manifestItems = Array.isArray(parsed.items) ? parsed.items : [];
  }
  const openManifestItems = manifestItems.filter(
    (item) => item.status === "open",
  );
  const openManifestNoColumn = openManifestItems.filter(
    (item) => item.failure === "no-column",
  );
  const openDroppedInZodKeys = new Set(
    openManifestItems
      .filter((item) => item.failure === "dropped-in-zod")
      .map((item) => `${item.entity}.${item.field}`),
  );

  // 2. Drizzle table & column introspection
  const dbTables = introspectDbTables();
  const missingDbColumns: FullParityResult["missingDbColumns"] = [];
  const registeredColsByTable = new Map<string, Set<string>>();

  for (const spec of registry) {
    if (spec.persistence !== "stored") continue;
    if (!registeredColsByTable.has(spec.db.table)) {
      registeredColsByTable.set(spec.db.table, new Set());
    }
    registeredColsByTable.get(spec.db.table)!.add(spec.db.column);

    const cols = dbTables.get(spec.db.table);
    if (!cols) {
      missingDbColumns.push({
        entity: spec.entity,
        key: spec.key,
        table: spec.db.table,
        column: spec.db.column,
        reason: `Table '${spec.db.table}' not found in @coridawn/db schema`,
      });
    } else if (!cols.has(spec.db.column)) {
      missingDbColumns.push({
        entity: spec.entity,
        key: spec.key,
        table: spec.db.table,
        column: spec.db.column,
        reason: `Column '${spec.db.table}.${spec.db.column}' not found in Drizzle schema`,
      });
    }
  }

  const globalSystemCols = SYSTEM_COLUMNS_ALLOWLIST["*"] ?? new Set<string>();
  const unregisteredDbColumns: FullParityResult["unregisteredDbColumns"] = [];
  for (const [tableName, registeredCols] of registeredColsByTable.entries()) {
    const dbCols = dbTables.get(tableName);
    if (!dbCols) continue;
    const tableAllowlist = SYSTEM_COLUMNS_ALLOWLIST[tableName];
    for (const col of dbCols) {
      if (
        !registeredCols.has(col) &&
        !globalSystemCols.has(col) &&
        !tableAllowlist?.has(col)
      ) {
        unregisteredDbColumns.push({ table: tableName, column: col });
      }
    }
  }

  // 3. Zod schema shape introspection
  const zodShapes = getKnownZodShapes();
  const zodStrippedFields: FullParityResult["zodStrippedFields"] = [];
  for (const spec of registry) {
    if (spec.persistence !== "stored") continue;
    const [root, fieldName] = spec.api.zodPath.split(".");
    if (!root || !fieldName) continue;
    const shape = zodShapes[root];
    if (shape && !(fieldName in shape)) {
      const tracked = openDroppedInZodKeys.has(`${spec.entity}.${spec.key}`);
      zodStrippedFields.push({
        entity: spec.entity,
        key: spec.key,
        zodPath: spec.api.zodPath,
        trackedInManifest: tracked,
      });
    }
  }

  // 4. UI field inventory verification
  const unmappedInventoryFields: FullParityResult["unmappedInventoryFields"] =
    [];
  const brokenInventoryMappings: FullParityResult["brokenInventoryMappings"] =
    [];
  let invTotal = 0;
  let invMapped = 0;
  let invUiOnly = 0;
  let invUnmapped = 0;

  if (existsSync(inventoryPath)) {
    const inv = JSON.parse(readFileSync(inventoryPath, "utf8")) as {
      fields?: Array<{
        entityGuess: string;
        fieldName: string;
        file?: string;
        formComponent?: string;
      }>;
    };
    const records = inv.fields ?? [];
    invTotal = records.length;
    for (const rec of records) {
      const res = resolveInventoryField(rec, registry);
      if (res.status === "mapped") {
        invMapped += 1;
        const target = `${res.entity ?? ""}.${res.key ?? ""}`;
        if (!specIndex.has(target)) {
          brokenInventoryMappings.push({
            entityGuess: rec.entityGuess,
            fieldName: rec.fieldName,
            target,
          });
        }
      } else if (res.status === "ui-only") {
        invUiOnly += 1;
        if (!res.uiOnlyReason?.trim()) {
          unmappedInventoryFields.push({
            entityGuess: rec.entityGuess,
            fieldName: rec.fieldName,
            file: rec.file ?? "",
            reason: "ui-only resolution missing uiOnlyReason",
          });
        }
      } else {
        invUnmapped += 1;
        unmappedInventoryFields.push({
          entityGuess: rec.entityGuess,
          fieldName: rec.fieldName,
          file: rec.file ?? "",
          reason: res.uiOnlyReason ?? "unmapped",
        });
      }
    }
  }

  const untrackedZodDrops = zodStrippedFields.filter(
    (z) => !z.trackedInManifest,
  );
  const manifestBlocks =
    openManifestNoColumn.length > 0 || (strict && openManifestItems.length > 0);

  const ok =
    basic.ok &&
    duplicateKeys.length === 0 &&
    missingDbColumns.length === 0 &&
    unregisteredDbColumns.length === 0 &&
    unmappedInventoryFields.length === 0 &&
    brokenInventoryMappings.length === 0 &&
    untrackedZodDrops.length === 0 &&
    !manifestBlocks;

  const summary = ok
    ? `Parity PASS (${strict ? "strict" : "manifest-aware"}): ${String(basic.totalSpecs)} specs (${String(basic.storedSpecs)} stored), 0 no-column, 0 unregistered DB cols, ${String(invTotal)} UI fields (${String(invMapped)} mapped, ${String(invUiOnly)} ui-only, 0 unmapped), ${String(zodStrippedFields.length)} Zod drops (${String(openManifestItems.length)} open manifest items).`
    : `Parity FAIL: missingEntities=${String(basic.missingEntities.length)}, duplicates=${String(duplicateKeys.length)}, noColumn=${String(missingDbColumns.length)}, unregCols=${String(unregisteredDbColumns.length)}, unmappedUi=${String(unmappedInventoryFields.length)}, brokenUiMap=${String(brokenInventoryMappings.length)}, untrackedZod=${String(untrackedZodDrops.length)}, openNoCol=${String(openManifestNoColumn.length)}, strictOpen=${strict ? String(openManifestItems.length) : "0"}.`;

  return {
    ok,
    strict,
    totalSpecs: basic.totalSpecs,
    storedSpecs: basic.storedSpecs,
    missingEntities: basic.missingEntities,
    duplicateKeys,
    invalidSpecs: basic.invalidSpecs,
    missingDbColumns,
    unregisteredDbColumns,
    unmappedInventoryFields,
    brokenInventoryMappings,
    zodStrippedFields,
    openManifestNoColumn,
    openManifestItems,
    inventoryStats: {
      total: invTotal,
      mapped: invMapped,
      uiOnly: invUiOnly,
      unmapped: invUnmapped,
    },
    summary,
  };
}
