import { sql } from "drizzle-orm";
import { createSql, withTenantTx } from "@indisoftpro/db";
import type { ReportScope } from "@indisoftpro/contracts";

type Sql = ReturnType<typeof createSql>;
import { normaliseHeader, parseDelimitedText } from "../csv";
import {
  assertCpcPermission,
  createCostCategory,
  createCostCategoryInTx,
  createCostCentre,
  createCostCentreInTx,
  createProfitCentre,
  listCostCategories,
  listCostCategoriesInTx,
  listCostCentres,
  listCostCentresInTx,
  listProfitCentres,
  updateCostCentre,
  updateProfitCentre,
  writeCpcAudit,
} from "./masters";
import {
  BUDGET_CONTROL_MODES,
  COST_CENTRE_TYPES,
  CpcValidationError,
  type BudgetControlMode,
  type CentreStatus,
  type CostCentreType,
  type ProfitCentreRow,
} from "./types";

const pgClient = createSql();
const MAX_IMPORT_ROWS = 5000;

/** Formula-injection-safe CSV cell serialization (§8.3). */
export function safeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const needsFormulaGuard = /^[=+\-@\t\r]/.test(raw);
  const safe = needsFormulaGuard ? `'${raw}` : raw;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replaceAll('"', '""')}"`;
  }
  return safe;
}

export function buildCsvDocument(headers: string[], rows: unknown[][]): string {
  const lines = [
    headers.map(safeCsvCell).join(","),
    ...rows.map((r) => r.map(safeCsvCell).join(",")),
  ];
  return lines.join("\r\n");
}

export function getCpcMastersCsvTemplate(
  kind: "cost_centre" | "profit_centre",
): string {
  if (kind === "cost_centre") {
    return buildCsvDocument(
      [
        "code",
        "name",
        "alias",
        "category",
        "parent_code",
        "profit_centre",
        "type",
        "status",
        "valid_from",
        "valid_to",
        "budget_control_mode",
        "sort_order",
        "notes",
      ],
      [
        [
          "PROD",
          "Production",
          "Shop Floor",
          "Primary Cost Category",
          "",
          "",
          "production",
          "active",
          "2026-04-01",
          "",
          "warn",
          "10",
          "Main shop floor",
        ],
        [
          "PROD-MACH",
          "Machining",
          "CNC Dept",
          "Primary Cost Category",
          "PROD",
          "",
          "production",
          "active",
          "2026-04-01",
          "",
          "warn",
          "20",
          "CNC line",
        ],
      ],
    );
  }
  return buildCsvDocument(
    [
      "code",
      "name",
      "parent_code",
      "gstin",
      "status",
      "valid_from",
      "valid_to",
      "notes",
    ],
    [
      [
        "RETAIL",
        "Retail Stores",
        "",
        "",
        "active",
        "2026-04-01",
        "",
        "Offline stores",
      ],
      [
        "ONLINE",
        "Online D2C",
        "",
        "",
        "active",
        "2026-04-01",
        "",
        "Website & marketplaces",
      ],
    ],
  );
}

export interface DryRunImportRowError {
  rowNumber: number;
  code: string;
  name: string;
  error: string;
}

export interface MastersDryRunResult {
  totalRows: number;
  validCount: number;
  errorCount: number;
  errors: DryRunImportRowError[];
  errorReportCsv: string;
  preview: Array<{
    rowNumber: number;
    code: string;
    name: string;
    alias?: string | null;
    parentCode: string | null;
    categoryName: string | null;
    defaultProfitCentreId?: string | null;
    defaultProfitCentreName?: string | null;
    hasProfitCentreColumn?: boolean;
    type: CostCentreType;
    status: CentreStatus;
    validFrom?: string | null;
    validTo?: string | null;
    budgetControlMode?: BudgetControlMode | null;
    sortOrder?: number;
    notes?: string | null;
    hasOptionalColumns?: {
      alias: boolean;
      validFrom: boolean;
      validTo: boolean;
      budgetControlMode: boolean;
      sortOrder: boolean;
      notes: boolean;
    };
    action: "create" | "update";
  }>;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export interface ProfitCentreLookupEntry {
  id: string;
  name: string;
  code: string;
  status: string;
}

export function buildProfitCentreLookup(
  profitCentres: ReadonlyArray<
    Pick<ProfitCentreRow, "id" | "name" | "code" | "status">
  >,
): Map<string, ProfitCentreLookupEntry> {
  const lookup = new Map<string, ProfitCentreLookupEntry>();
  for (const pc of profitCentres) {
    const entry: ProfitCentreLookupEntry = {
      id: pc.id,
      name: pc.name,
      code: pc.code,
      status: pc.status,
    };
    const normName = pc.name.trim().toLowerCase();
    if (normName && !lookup.has(normName)) {
      lookup.set(normName, entry);
    }
    const normCode = pc.code.trim().toLowerCase();
    if (normCode) {
      lookup.set(normCode, entry);
      lookup.set(`${normName} (${normCode})`, entry);
    }
  }
  return lookup;
}

export function resolveProfitCentreRef(
  lookup: ReadonlyMap<string, ProfitCentreLookupEntry>,
  rawValue: string | null | undefined,
):
  | { ok: true; id: string | null; name: string | null }
  | { ok: false; error: string } {
  const trimmed = (rawValue ?? "").trim();
  if (!trimmed) {
    return { ok: true, id: null, name: null };
  }
  const matched = lookup.get(trimmed.toLowerCase());
  if (!matched) {
    return {
      ok: false,
      error: `Profit centre "${trimmed}" not found — pick one from the dropdown.`,
    };
  }
  if (matched.status === "closed") {
    return {
      ok: false,
      error: `Profit centre "${trimmed}" is closed and cannot be assigned.`,
    };
  }
  return { ok: true, id: matched.id, name: matched.name };
}

function hasAnyHeader(
  colIndex: Map<string, number>,
  ...keys: string[]
): boolean {
  return keys.some((k) => colIndex.has(k));
}

export async function dryRunImportCpcMastersCsv(
  scope: ReportScope,
  kind: "cost_centre" | "profit_centre",
  csvText: string,
  customClient?: Sql,
): Promise<MastersDryRunResult> {
  const parsed = parseDelimitedText(csvText);
  if (parsed.rows.length > MAX_IMPORT_ROWS) {
    throw new Error(
      `Import file exceeds maximum limit of ${MAX_IMPORT_ROWS} rows.`,
    );
  }

  const colIndex = new Map<string, number>();
  parsed.headers.forEach((h, i) => colIndex.set(normaliseHeader(h), i));
  const cell = (row: string[], ...keys: string[]) => {
    for (const k of keys) {
      const idx = colIndex.get(k);
      if (idx !== undefined) return (row[idx] ?? "").trim();
    }
    return "";
  };

  const existingCodes = new Set<string>();
  let pcLookup = new Map<string, ProfitCentreLookupEntry>();
  if (kind === "cost_centre") {
    const [existing, profitCentres] = await Promise.all([
      listCostCentres(scope, undefined, customClient),
      listProfitCentres(scope, undefined, customClient),
    ]);
    for (const c of existing) existingCodes.add(c.code.toLowerCase());
    pcLookup = buildProfitCentreLookup(profitCentres);
  } else {
    const existing = await listProfitCentres(scope, undefined, customClient);
    for (const p of existing) existingCodes.add(p.code.toLowerCase());
  }

  const hasProfitCentreCol = hasAnyHeader(
    colIndex,
    "profitcentre",
    "profitcentrename",
    "profitcentrecode",
    "defaultprofitcentre",
    "profitcenter",
    "pc",
  );
  const hasOptionalColumns = {
    alias: hasAnyHeader(colIndex, "alias"),
    validFrom: hasAnyHeader(colIndex, "validfrom", "effectivefrom"),
    validTo: hasAnyHeader(colIndex, "validto", "effectiveto"),
    budgetControlMode: hasAnyHeader(
      colIndex,
      "budgetcontrolmode",
      "budgetcontrol",
    ),
    sortOrder: hasAnyHeader(colIndex, "sortorder"),
    notes: hasAnyHeader(colIndex, "notes", "description"),
  };

  const fileCodes = new Map<string, string | null>();
  const errors: DryRunImportRowError[] = [];
  const preview: MastersDryRunResult["preview"] = [];

  for (let i = 0; i < parsed.rows.length; i++) {
    const row = parsed.rows[i]!;
    const rowNumber = parsed.rowNumbers?.[i] ?? i + 2;
    const code = cell(row, "code", "centrecode").toUpperCase();
    const name = cell(row, "name", "centrename");
    const alias = cell(row, "alias") || null;
    const parentCode = cell(row, "parentcode", "parent") || null;
    const categoryName = cell(row, "category", "costcategory") || null;
    const profitCentreRaw = cell(
      row,
      "profitcentre",
      "profitcentrename",
      "profitcentrecode",
      "defaultprofitcentre",
      "profitcenter",
      "pc",
    );
    const typeRaw = (cell(row, "type") || "other").toLowerCase();
    const statusRaw = (cell(row, "status") || "active").toLowerCase();
    const validFrom = cell(row, "validfrom", "effectivefrom") || null;
    const validTo = cell(row, "validto", "effectiveto") || null;
    const budgetControlRaw = cell(
      row,
      "budgetcontrolmode",
      "budgetcontrol",
    ).toLowerCase();
    const sortOrderRaw = cell(row, "sortorder");
    const notes = cell(row, "notes", "description") || null;

    if (!code) {
      errors.push({ rowNumber, code, name, error: "Code is required." });
      continue;
    }
    if (!name) {
      errors.push({ rowNumber, code, name, error: "Name is required." });
      continue;
    }
    if (fileCodes.has(code.toLowerCase())) {
      errors.push({
        rowNumber,
        code,
        name,
        error: `Duplicate code "${code}" inside file.`,
      });
      continue;
    }
    if (
      kind === "cost_centre" &&
      !(COST_CENTRE_TYPES as readonly string[]).includes(typeRaw)
    ) {
      errors.push({
        rowNumber,
        code,
        name,
        error: `Invalid type "${typeRaw}". Expected one of: ${COST_CENTRE_TYPES.join(", ")}.`,
      });
      continue;
    }
    if (!["active", "blocked", "closed"].includes(statusRaw)) {
      errors.push({
        rowNumber,
        code,
        name,
        error: `Invalid status "${statusRaw}". Expected active, blocked, or closed.`,
      });
      continue;
    }

    let defaultProfitCentreId: string | null = null;
    let defaultProfitCentreName: string | null = null;
    if (kind === "cost_centre" && profitCentreRaw) {
      const pcRes = resolveProfitCentreRef(pcLookup, profitCentreRaw);
      if (!pcRes.ok) {
        errors.push({
          rowNumber,
          code,
          name,
          error: pcRes.error,
        });
        continue;
      }
      defaultProfitCentreId = pcRes.id;
      defaultProfitCentreName = pcRes.name;
    }

    if (validFrom && !ISO_DATE_RE.test(validFrom)) {
      errors.push({
        rowNumber,
        code,
        name,
        error: `Invalid valid_from date "${validFrom}". Expected YYYY-MM-DD.`,
      });
      continue;
    }
    if (validTo && !ISO_DATE_RE.test(validTo)) {
      errors.push({
        rowNumber,
        code,
        name,
        error: `Invalid valid_to date "${validTo}". Expected YYYY-MM-DD.`,
      });
      continue;
    }
    if (validFrom && validTo && validTo < validFrom) {
      errors.push({
        rowNumber,
        code,
        name,
        error: "valid_to cannot be earlier than valid_from.",
      });
      continue;
    }

    let budgetControlMode: BudgetControlMode | null = null;
    if (kind === "cost_centre" && budgetControlRaw) {
      if (
        !(BUDGET_CONTROL_MODES as readonly string[]).includes(budgetControlRaw)
      ) {
        errors.push({
          rowNumber,
          code,
          name,
          error: `Invalid budget_control_mode "${budgetControlRaw}". Expected one of: ${BUDGET_CONTROL_MODES.join(", ")}.`,
        });
        continue;
      }
      budgetControlMode = budgetControlRaw as BudgetControlMode;
    }

    let sortOrder = 0;
    if (kind === "cost_centre" && sortOrderRaw) {
      if (!/^\d+$/.test(sortOrderRaw)) {
        errors.push({
          rowNumber,
          code,
          name,
          error: `Invalid sort_order "${sortOrderRaw}". Expected integer 0-9999.`,
        });
        continue;
      }
      sortOrder = Number.parseInt(sortOrderRaw, 10);
      if (sortOrder < 0 || sortOrder > 9999) {
        errors.push({
          rowNumber,
          code,
          name,
          error: `Invalid sort_order "${sortOrderRaw}". Expected integer 0-9999.`,
        });
        continue;
      }
    }

    fileCodes.set(
      code.toLowerCase(),
      parentCode ? parentCode.toLowerCase() : null,
    );
    preview.push({
      rowNumber,
      code,
      name,
      alias,
      parentCode,
      categoryName,
      defaultProfitCentreId,
      defaultProfitCentreName,
      hasProfitCentreColumn: hasProfitCentreCol,
      type: typeRaw as CostCentreType,
      status: statusRaw as CentreStatus,
      validFrom,
      validTo,
      budgetControlMode,
      sortOrder,
      notes,
      hasOptionalColumns,
      action: existingCodes.has(code.toLowerCase()) ? "update" : "create",
    });
  }

  const errorReportCsv = buildCsvDocument(
    ["row_number", "code", "name", "error"],
    errors.map((e) => [e.rowNumber, e.code, e.name, e.error]),
  );

  return {
    totalRows: parsed.rows.length,
    validCount: preview.length,
    errorCount: errors.length,
    errors,
    errorReportCsv,
    preview,
  };
}

export async function commitImportCpcMastersCsv(
  scope: ReportScope,
  kind: "cost_centre" | "profit_centre",
  csvText: string,
  customClient?: Sql,
): Promise<{
  created: number;
  updated: number;
  errors: DryRunImportRowError[];
}> {
  const dry = await dryRunImportCpcMastersCsv(
    scope,
    kind,
    csvText,
    customClient,
  );
  if (dry.errors.length > 0) {
    return { created: 0, updated: 0, errors: dry.errors };
  }

  let created = 0;
  let updated = 0;

  if (kind === "cost_centre") {
    const categories = await listCostCategories(scope, customClient);
    const catByName = new Map(
      categories.map((c) => [c.name.toLowerCase(), c.id]),
    );
    const primaryCat = categories.find((c) => c.isPrimary) ?? categories[0]!;
    const existing = await listCostCentres(scope, undefined, customClient);
    const idByCode = new Map(existing.map((c) => [c.code.toLowerCase(), c.id]));

    let remaining = [...dry.preview];
    for (let pass = 0; pass < 7 && remaining.length > 0; pass++) {
      const next: typeof remaining = [];
      for (const row of remaining) {
        const parentId = row.parentCode
          ? (idByCode.get(row.parentCode.toLowerCase()) ?? null)
          : null;
        if (row.parentCode && !parentId) {
          next.push(row);
          continue;
        }
        let categoryId = primaryCat.id;
        if (row.categoryName) {
          const matchedCat = catByName.get(row.categoryName.toLowerCase());
          if (matchedCat) {
            categoryId = matchedCat;
          } else {
            const newCat = await createCostCategory(
              scope,
              {
                code: row.categoryName
                  .toUpperCase()
                  .replace(/[^A-Z0-9]+/g, "_")
                  .slice(0, 20),
                name: row.categoryName,
              },
              customClient,
            );
            catByName.set(newCat.name.toLowerCase(), newCat.id);
            categoryId = newCat.id;
          }
        }

        const existingId = idByCode.get(row.code.toLowerCase());
        if (existingId) {
          await updateCostCentre(
            scope,
            existingId,
            {
              name: row.name,
              parentId,
              type: row.type,
              status: row.status,
              ...(row.hasProfitCentreColumn
                ? { defaultProfitCentreId: row.defaultProfitCentreId ?? null }
                : {}),
              ...(row.hasOptionalColumns?.alias
                ? { alias: row.alias ?? null }
                : {}),
              ...(row.hasOptionalColumns?.validFrom
                ? { validFrom: row.validFrom ?? null }
                : {}),
              ...(row.hasOptionalColumns?.validTo
                ? { validTo: row.validTo ?? null }
                : {}),
              ...(row.hasOptionalColumns?.budgetControlMode
                ? { budgetControlMode: row.budgetControlMode ?? null }
                : {}),
              ...(row.hasOptionalColumns?.sortOrder
                ? { sortOrder: row.sortOrder ?? 0 }
                : {}),
              ...(row.hasOptionalColumns?.notes
                ? { notes: row.notes ?? null }
                : {}),
            },
            customClient,
          );
          updated++;
        } else {
          const createdRow = await createCostCentre(
            scope,
            {
              categoryId,
              parentId,
              code: row.code,
              name: row.name,
              alias: row.alias ?? null,
              defaultProfitCentreId: row.defaultProfitCentreId ?? null,
              type: row.type,
              status: row.status,
              validFrom: row.validFrom ?? null,
              validTo: row.validTo ?? null,
              budgetControlMode: row.budgetControlMode ?? null,
              sortOrder: row.sortOrder ?? 0,
              notes: row.notes ?? null,
            },
            customClient,
          );
          idByCode.set(createdRow.code.toLowerCase(), createdRow.id);
          created++;
        }
      }
      if (next.length === remaining.length) {
        return {
          created,
          updated,
          errors: next.map((r) => ({
            rowNumber: r.rowNumber,
            code: r.code,
            name: r.name,
            error: `Parent code "${r.parentCode}" was not found.`,
          })),
        };
      }
      remaining = next;
    }
  } else {
    const existing = await listProfitCentres(scope, undefined, customClient);
    const idByCode = new Map(existing.map((p) => [p.code.toLowerCase(), p.id]));
    let remaining = [...dry.preview];
    for (let pass = 0; pass < 7 && remaining.length > 0; pass++) {
      const next: typeof remaining = [];
      for (const row of remaining) {
        const parentId = row.parentCode
          ? (idByCode.get(row.parentCode.toLowerCase()) ?? null)
          : null;
        if (row.parentCode && !parentId) {
          next.push(row);
          continue;
        }
        const existingId = idByCode.get(row.code.toLowerCase());
        if (existingId) {
          await updateProfitCentre(
            scope,
            existingId,
            { name: row.name, parentId, status: row.status },
            customClient,
          );
          updated++;
        } else {
          const createdRow = await createProfitCentre(
            scope,
            { code: row.code, name: row.name, parentId, status: row.status },
            customClient,
          );
          idByCode.set(createdRow.code.toLowerCase(), createdRow.id);
          created++;
        }
      }
      if (next.length === remaining.length) {
        return {
          created,
          updated,
          errors: next.map((r) => ({
            rowNumber: r.rowNumber,
            code: r.code,
            name: r.name,
            error: `Parent code "${r.parentCode}" was not found.`,
          })),
        };
      }
      remaining = next;
    }
  }

  return { created, updated, errors: [] };
}

export async function exportCpcMastersCsv(
  scope: ReportScope,
  kind: "cost_centre" | "profit_centre",
  customClient?: Sql,
): Promise<string> {
  if (kind === "cost_centre") {
    const rows = await listCostCentres(scope, undefined, customClient);
    const codeById = new Map(rows.map((r) => [r.id, r.code]));
    return buildCsvDocument(
      [
        "code",
        "name",
        "alias",
        "category",
        "parent_code",
        "profit_centre",
        "type",
        "status",
        "valid_from",
        "valid_to",
        "budget_control_mode",
        "sort_order",
        "notes",
      ],
      rows.map((r) => [
        r.code,
        r.name,
        r.alias ?? "",
        r.categoryName,
        r.parentId ? (codeById.get(r.parentId) ?? "") : "",
        r.defaultProfitCentreName ?? "",
        r.type,
        r.status,
        r.validFrom ?? "",
        r.validTo ?? "",
        r.budgetControlMode ?? "",
        String(r.sortOrder ?? 0),
        r.notes ?? "",
      ]),
    );
  }
  const rows = await listProfitCentres(scope, undefined, customClient);
  const codeById = new Map(rows.map((r) => [r.id, r.code]));
  return buildCsvDocument(
    [
      "code",
      "name",
      "parent_code",
      "gstin",
      "status",
      "valid_from",
      "valid_to",
      "notes",
    ],
    rows
      .filter((r) => !r.isSystem)
      .map((r) => [
        r.code,
        r.name,
        r.parentId ? (codeById.get(r.parentId) ?? "") : "",
        r.gstin ?? "",
        r.status,
        r.validFrom ?? "",
        r.validTo ?? "",
        r.notes ?? "",
      ]),
  );
}

// ── Tally XML Cost Category + Nested Cost Centre Importer/Exporter ────────

function extractXmlBlocks(xml: string, tag: string): string[] {
  const regex = new RegExp(`<${tag}\\b([^>]*)>([\\s\\S]*?)</${tag}>`, "gi");
  const matches: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = regex.exec(xml)) !== null) {
    matches.push(`${m[1] ?? ""}>${m[2] ?? ""}`);
  }
  return matches;
}

function readTagOrAttr(block: string, ...names: string[]): string | null {
  const headerPart = block.split(">")[0] ?? "";
  for (const name of names) {
    const attrMatch = headerPart.match(new RegExp(`${name}="([^"]*)"`, "i"));
    if (attrMatch?.[1]) return attrMatch[1].trim();
    const elemMatch = block.match(
      new RegExp(`<${name}[^>]*>([^<]*)</${name}>`, "i"),
    );
    if (elemMatch?.[1]?.trim()) return elemMatch[1].trim();
  }
  return null;
}

export async function importTallyCostCentresXml(
  scope: ReportScope,
  xmlContent: string,
  customClient?: Sql,
): Promise<{ categoriesCreated: number; costCentresCreated: number }> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    await assertCpcPermission(tx, scope, "cc.manage");
    const catBlocks = extractXmlBlocks(xmlContent, "COSTCATEGORY");
    const ccBlocks = extractXmlBlocks(xmlContent, "COSTCENTRE");

    const categories = await listCostCategoriesInTx(tx, scope);
    const catMap = new Map(categories.map((c) => [c.name.toLowerCase(), c.id]));
    const primaryCat = categories.find((c) => c.isPrimary) ?? categories[0]!;
    let categoriesCreated = 0;

    for (const block of catBlocks) {
      const name = readTagOrAttr(block, "NAME", "LANGUAGENAME\\.LIST");
      if (!name || catMap.has(name.toLowerCase())) continue;
      const created = await createCostCategoryInTx(tx, scope, {
        code: name
          .toUpperCase()
          .replace(/[^A-Z0-9]+/g, "_")
          .slice(0, 24),
        name,
      });
      catMap.set(created.name.toLowerCase(), created.id);
      categoriesCreated++;
    }

    const parsedCcs = ccBlocks
      .map((block) => ({
        name: readTagOrAttr(block, "NAME"),
        parentName: readTagOrAttr(block, "PARENT"),
        categoryName: readTagOrAttr(block, "CATEGORY", "COSTCATEGORY"),
        guid: readTagOrAttr(block, "GUID"),
      }))
      .filter(
        (
          x,
        ): x is {
          name: string;
          parentName: string | null;
          categoryName: string | null;
          guid: string | null;
        } => Boolean(x.name),
      );

    const existing = await listCostCentresInTx(tx, scope);
    const idByKey = new Map(
      existing.map((c) => [`${c.categoryId}|${c.name.toLowerCase()}`, c.id]),
    );

    let costCentresCreated = 0;
    let remaining = [...parsedCcs];
    for (let pass = 0; pass < 7 && remaining.length > 0; pass++) {
      const next: typeof remaining = [];
      for (const item of remaining) {
        let catId = primaryCat.id;
        if (item.categoryName) {
          const existingCatId = catMap.get(item.categoryName.toLowerCase());
          if (existingCatId) {
            catId = existingCatId;
          } else {
            const newCat = await createCostCategoryInTx(tx, scope, {
              code: item.categoryName
                .toUpperCase()
                .replace(/[^A-Z0-9]+/g, "_")
                .slice(0, 24),
              name: item.categoryName,
            });
            catMap.set(newCat.name.toLowerCase(), newCat.id);
            catId = newCat.id;
            categoriesCreated++;
          }
        }

        const isPrimaryParent =
          !item.parentName ||
          item.parentName.toLowerCase() === "primary" ||
          item.parentName === "\u0004 Primary";

        const parentId = isPrimaryParent
          ? null
          : (idByKey.get(`${catId}|${item.parentName!.toLowerCase()}`) ?? null);

        if (!isPrimaryParent && !parentId) {
          next.push(item);
          continue;
        }

        const key = `${catId}|${item.name.toLowerCase()}`;
        if (!idByKey.has(key)) {
          const created = await createCostCentreInTx(tx, scope, {
            categoryId: catId,
            parentId,
            name: item.name,
          });
          if (item.guid) {
            await tx.execute(sql`
              UPDATE cost_centre SET tally_guid = ${item.guid} WHERE id = ${created.id}::uuid
            `);
          }
          idByKey.set(key, created.id);
          costCentresCreated++;
        }
      }
      if (next.length === remaining.length) break;
      remaining = next;
    }

    await writeCpcAudit(tx, scope, {
      action: "tally_import",
      entityType: "cost_centre",
      entityId: scope.companyId,
      changes: { categoriesCreated, costCentresCreated },
    });

    return { categoriesCreated, costCentresCreated };
  });
}

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

async function loadCompanyMemberEmailMap(
  scope: ReportScope,
  customClient?: Sql,
): Promise<Map<string, string>> {
  const client = customClient ?? pgClient;
  const memberRows = await withTenantTx(
    client,
    scope.companyId,
    scope.userId,
    async (tx) =>
      tx.execute<{ user_id: string; email: string }>(sql`
        SELECT m.user_id, lower(btrim(u.email)) AS email
        FROM membership m
        JOIN "user" u ON u.id = m.user_id
        WHERE m.company_id = ${scope.companyId}::uuid
          AND m.is_active = true
          AND u.email IS NOT NULL
      `),
  );
  return new Map(
    memberRows
      .filter((m) => m.email)
      .map((m) => [m.email.trim().toLowerCase(), m.user_id]),
  );
}

export async function validateUniversalCostCentreRows(
  scope: ReportScope,
  rows: ReadonlyArray<{ rowNumber: number; values: Record<string, string> }>,
  customClient?: Sql,
): Promise<{
  errorsByRow: Map<number, string[]>;
  warningsByRow: Map<number, string[]>;
}> {
  const errorsByRow = new Map<number, string[]>();
  const warningsByRow = new Map<number, string[]>();
  if (rows.length === 0) {
    return { errorsByRow, warningsByRow };
  }

  const [profitCentres, costCentres, memberByEmail] = await Promise.all([
    listProfitCentres(scope, undefined, customClient).catch(() => []),
    listCostCentres(scope, undefined, customClient).catch(() => []),
    loadCompanyMemberEmailMap(scope, customClient),
  ]);

  const pcLookup = buildProfitCentreLookup(profitCentres);
  const existingNames = new Set(
    costCentres.map((c) => c.name.trim().toLowerCase()),
  );
  const existingCodes = new Set(
    costCentres
      .map((c) => c.code.trim().toUpperCase())
      .filter((c) => c.length > 0),
  );
  const batchNames = new Set(
    rows
      .map((r) => (r.values["name"] ?? "").trim().toLowerCase())
      .filter((n) => n.length > 0),
  );
  const seenCodes = new Map<string, number>();

  for (const r of rows) {
    const errs: string[] = [];
    const name = (r.values["name"] ?? "").trim();
    const pcRaw = (r.values["profitCentreName"] ?? "").trim();
    if (pcRaw) {
      const pcRes = resolveProfitCentreRef(pcLookup, pcRaw);
      if (!pcRes.ok) {
        errs.push(`Row ${r.rowNumber}: ${pcRes.error}`);
      }
    }

    const ownerEmail = (r.values["ownerEmail"] ?? "").trim().toLowerCase();
    if (ownerEmail && !memberByEmail.has(ownerEmail)) {
      errs.push(
        `Row ${r.rowNumber}: Owner email "${ownerEmail}" is not a member of this company.`,
      );
    }

    const parentName = (r.values["parentName"] ?? "").trim();
    const isPrimary =
      !parentName ||
      parentName.toLowerCase() === "primary" ||
      parentName === "\u0004 Primary";
    if (!isPrimary) {
      if (name && parentName.toLowerCase() === name.toLowerCase()) {
        errs.push(
          `Row ${r.rowNumber}: Cost centre "${name}" cannot be its own parent.`,
        );
      } else if (
        !existingNames.has(parentName.toLowerCase()) &&
        !existingCodes.has(parentName.toUpperCase()) &&
        !batchNames.has(parentName.toLowerCase())
      ) {
        errs.push(
          `Row ${r.rowNumber}: Parent cost centre "${parentName}" was not found in existing centres or this file.`,
        );
      }
    }

    const code = (r.values["code"] ?? "").trim().toUpperCase();
    if (code) {
      const firstRow = seenCodes.get(code);
      if (firstRow !== undefined && firstRow !== r.rowNumber) {
        errs.push(
          `Row ${r.rowNumber}: Duplicate code "${code}" already used on row ${firstRow}.`,
        );
      } else {
        seenCodes.set(code, r.rowNumber);
      }
    }

    if (errs.length > 0) {
      errorsByRow.set(r.rowNumber, errs);
    }
  }

  return { errorsByRow, warningsByRow };
}

export interface UniversalCostCentreCommitRowInput {
  rowNumber: number;
  values: Record<string, string>;
  action?: "create" | "update" | "skip";
  targetId?: string | null;
}

export interface UniversalCostCentreCommitResult {
  created: number;
  updated: number;
  skipped: number;
  warnings: string[];
  errorRows: Array<{ rowNumber: number; values: string[]; errors: string[] }>;
}

export async function commitUniversalCostCentreRows(
  scope: ReportScope,
  params: {
    orderedRows: ReadonlyArray<UniversalCostCentreCommitRowInput>;
    duplicateMode?: "skip" | "update" | "create";
    rawRowsByNumber?: Map<number, string[]>;
  },
  customClient?: Sql,
): Promise<UniversalCostCentreCommitResult> {
  const { orderedRows, duplicateMode = "skip", rawRowsByNumber } = params;
  const [categories, existingCcs, profitCentres, memberByEmail] =
    await Promise.all([
      listCostCategories(scope, customClient),
      listCostCentres(scope, undefined, customClient),
      listProfitCentres(scope, undefined, customClient),
      loadCompanyMemberEmailMap(scope, customClient),
    ]);

  const catByName = new Map(
    categories.map((c) => [c.name.trim().toLowerCase(), c.id]),
  );
  const ccByName = new Map(
    existingCcs.map((c) => [c.name.trim().toLowerCase(), c]),
  );
  const ccByCode = new Map(
    existingCcs
      .filter((c) => c.code.trim().length > 0)
      .map((c) => [c.code.trim().toLowerCase(), c]),
  );
  const pcLookup = buildProfitCentreLookup(profitCentres);

  let created = 0;
  let updated = 0;
  let skipped = 0;
  const warnings: string[] = [];
  const errorRows: Array<{
    rowNumber: number;
    values: string[];
    errors: string[];
  }> = [];

  for (const row of orderedRows) {
    const name = (row.values["name"] ?? "").trim();
    if (!name) {
      skipped += 1;
      continue;
    }
    const rawValues = rawRowsByNumber?.get(row.rowNumber) ?? [name];
    const codeRaw = (row.values["code"] ?? "").trim().toUpperCase();
    const existingByNameOrCode =
      ccByName.get(name.toLowerCase()) ??
      (codeRaw ? ccByCode.get(codeRaw.toLowerCase()) : undefined);

    let action = row.action;
    const targetId = row.targetId ?? existingByNameOrCode?.id ?? null;
    if (!action) {
      if (targetId) {
        action = duplicateMode === "update" ? "update" : "skip";
      } else {
        action = "create";
      }
    } else if (action === "update" && !targetId) {
      action = "skip";
    }

    if (action === "skip") {
      skipped += 1;
      continue;
    }

    const pcRes = resolveProfitCentreRef(
      pcLookup,
      row.values["profitCentreName"],
    );
    if (!pcRes.ok) {
      skipped += 1;
      errorRows.push({
        rowNumber: row.rowNumber,
        values: rawValues,
        errors: [pcRes.error],
      });
      warnings.push(`Row ${row.rowNumber}: ${pcRes.error}`);
      continue;
    }

    const ownerEmailRaw = (row.values["ownerEmail"] ?? "").trim().toLowerCase();
    let ownerUserId: string | null | undefined = undefined;
    if ("ownerEmail" in row.values) {
      if (!ownerEmailRaw) {
        ownerUserId = null;
      } else {
        const matchedUid = memberByEmail.get(ownerEmailRaw);
        if (!matchedUid) {
          const msg = `Owner email "${ownerEmailRaw}" is not a member of this company.`;
          skipped += 1;
          errorRows.push({
            rowNumber: row.rowNumber,
            values: rawValues,
            errors: [msg],
          });
          warnings.push(`Row ${row.rowNumber}: ${msg}`);
          continue;
        }
        ownerUserId = matchedUid;
      }
    }

    try {
      const catName = (row.values["categoryName"] ?? "").trim();
      let categoryId: string | undefined;
      if (catName) {
        categoryId = catByName.get(catName.toLowerCase());
        if (!categoryId) {
          const createdCat = await createCostCategory(
            scope,
            {
              code: catName
                .toUpperCase()
                .replace(/[^A-Z0-9]+/g, "_")
                .slice(0, 20),
              name: catName,
            },
            customClient,
          );
          categoryId = createdCat.id;
          catByName.set(catName.toLowerCase(), categoryId);
        }
      }

      const parentNameRaw = (row.values["parentName"] ?? "").trim();
      let parentId: string | null | undefined = undefined;
      if ("parentName" in row.values) {
        const isPrimary =
          !parentNameRaw ||
          parentNameRaw.toLowerCase() === "primary" ||
          parentNameRaw === "\u0004 Primary";
        if (isPrimary) {
          parentId = null;
        } else {
          const matchedParent =
            ccByName.get(parentNameRaw.toLowerCase()) ??
            ccByCode.get(parentNameRaw.toLowerCase());
          if (!matchedParent) {
            throw new CpcValidationError(
              `Parent cost centre "${parentNameRaw}" was not found.`,
            );
          }
          parentId = matchedParent.id;
        }
      }

      const typeVal = (row.values["type"]?.trim() || "other") as CostCentreType;
      const statusVal = (row.values["status"]?.trim() ||
        "active") as CentreStatus;
      const budgetControlVal = row.values["budgetControlMode"]?.trim()
        ? (row.values["budgetControlMode"].trim() as BudgetControlMode)
        : null;
      const sortOrderVal =
        row.values["sortOrder"]?.trim() !== undefined &&
        row.values["sortOrder"]?.trim() !== ""
          ? Number.parseInt(row.values["sortOrder"].trim(), 10)
          : undefined;

      if (action === "update" && targetId) {
        const updatedCc = await updateCostCentre(
          scope,
          targetId,
          {
            name,
            ...(parentId !== undefined ? { parentId } : {}),
            ...(codeRaw ? { code: codeRaw } : {}),
            ...("alias" in row.values
              ? { alias: row.values["alias"]?.trim() || null }
              : {}),
            ...("profitCentreName" in row.values
              ? { defaultProfitCentreId: pcRes.id }
              : {}),
            ...("type" in row.values ? { type: typeVal } : {}),
            ...("status" in row.values || "isActive" in row.values
              ? { status: statusVal }
              : {}),
            ...("validFrom" in row.values
              ? { validFrom: row.values["validFrom"]?.trim() || null }
              : {}),
            ...("validTo" in row.values
              ? { validTo: row.values["validTo"]?.trim() || null }
              : {}),
            ...("budgetControlMode" in row.values
              ? { budgetControlMode: budgetControlVal }
              : {}),
            ...(sortOrderVal !== undefined ? { sortOrder: sortOrderVal } : {}),
            ...(ownerUserId !== undefined ? { ownerUserId } : {}),
            ...("notes" in row.values
              ? { notes: row.values["notes"]?.trim() || null }
              : {}),
          },
          customClient,
        );
        ccByName.set(updatedCc.name.trim().toLowerCase(), updatedCc);
        if (updatedCc.code.trim()) {
          ccByCode.set(updatedCc.code.trim().toLowerCase(), updatedCc);
        }
        updated += 1;
      } else {
        const createdCc = await createCostCentre(
          scope,
          {
            name,
            categoryId: categoryId ?? null,
            parentId: parentId ?? null,
            code: codeRaw || null,
            alias: row.values["alias"]?.trim() || null,
            defaultProfitCentreId: pcRes.id,
            type: typeVal,
            status: statusVal,
            validFrom: row.values["validFrom"]?.trim() || null,
            validTo: row.values["validTo"]?.trim() || null,
            budgetControlMode: budgetControlVal,
            sortOrder: sortOrderVal ?? 0,
            ownerUserId: ownerUserId ?? null,
            notes: row.values["notes"]?.trim() || null,
          },
          customClient,
        );
        ccByName.set(createdCc.name.trim().toLowerCase(), createdCc);
        if (createdCc.code.trim()) {
          ccByCode.set(createdCc.code.trim().toLowerCase(), createdCc);
        }
        created += 1;
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to save cost centre.";
      skipped += 1;
      errorRows.push({
        rowNumber: row.rowNumber,
        values: rawValues,
        errors: [msg],
      });
      warnings.push(`Row ${row.rowNumber}: ${msg}`);
    }
  }

  return {
    created,
    updated,
    skipped,
    warnings,
    errorRows,
  };
}

export async function exportTallyCostCentresXml(
  scope: ReportScope,
  customClient?: Sql,
): Promise<string> {
  const categories = await listCostCategories(scope, customClient);
  const centres = await listCostCentres(scope, undefined, customClient);
  const byId = new Map(centres.map((c) => [c.id, c]));

  const catXml = categories
    .map(
      (cat) => `      <TALLYMESSAGE xmlns:UDF="TallyUDF">
        <COSTCATEGORY NAME="${escapeXml(cat.name)}" ACTION="Create">
          <NAME>${escapeXml(cat.name)}</NAME>
        </COSTCATEGORY>
      </TALLYMESSAGE>`,
    )
    .join("\n");

  const ccXml = centres
    .sort((a, b) => a.depth - b.depth)
    .map((cc) => {
      const parentName = cc.parentId
        ? (byId.get(cc.parentId)?.name ?? "Primary")
        : "Primary";
      return `      <TALLYMESSAGE xmlns:UDF="TallyUDF">
        <COSTCENTRE NAME="${escapeXml(cc.name)}" ACTION="Create">
          <NAME>${escapeXml(cc.name)}</NAME>
          <CATEGORY>${escapeXml(cc.categoryName)}</CATEGORY>
          <PARENT>${escapeXml(parentName)}</PARENT>
        </COSTCENTRE>
      </TALLYMESSAGE>`;
    })
    .join("\n");

  return `<ENVELOPE>\n  <HEADER><TALLYREQUEST>Import Data</TALLYREQUEST></HEADER>\n  <BODY>\n    <IMPORTDATA>\n      <REQUESTDATA>\n${catXml}\n${ccXml}\n      </REQUESTDATA>\n    </IMPORTDATA>\n  </BODY>\n</ENVELOPE>`;
}
