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
  COST_CENTRE_TYPES,
  type CentreStatus,
  type CostCentreType,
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
        "category",
        "parent_code",
        "type",
        "status",
        "valid_from",
        "valid_to",
        "notes",
      ],
      [
        [
          "PROD",
          "Production",
          "Primary Cost Category",
          "",
          "production",
          "active",
          "2026-04-01",
          "",
          "Main shop floor",
        ],
        [
          "PROD-MACH",
          "Machining",
          "Primary Cost Category",
          "PROD",
          "production",
          "active",
          "2026-04-01",
          "",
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
    parentCode: string | null;
    categoryName: string | null;
    type: CostCentreType;
    status: CentreStatus;
    action: "create" | "update";
  }>;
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
  if (kind === "cost_centre") {
    const existing = await listCostCentres(scope, undefined, customClient);
    for (const c of existing) existingCodes.add(c.code.toLowerCase());
  } else {
    const existing = await listProfitCentres(scope, undefined, customClient);
    for (const p of existing) existingCodes.add(p.code.toLowerCase());
  }

  const fileCodes = new Map<string, string | null>();
  const errors: DryRunImportRowError[] = [];
  const preview: MastersDryRunResult["preview"] = [];

  for (let i = 0; i < parsed.rows.length; i++) {
    const row = parsed.rows[i]!;
    const rowNumber = parsed.rowNumbers?.[i] ?? i + 2;
    const code = cell(row, "code", "centrecode").toUpperCase();
    const name = cell(row, "name", "centrename");
    const parentCode = cell(row, "parentcode", "parent") || null;
    const categoryName = cell(row, "category", "costcategory") || null;
    const typeRaw = (cell(row, "type") || "other").toLowerCase();
    const statusRaw = (cell(row, "status") || "active").toLowerCase();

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

    fileCodes.set(
      code.toLowerCase(),
      parentCode ? parentCode.toLowerCase() : null,
    );
    preview.push({
      rowNumber,
      code,
      name,
      parentCode,
      categoryName,
      type: typeRaw as CostCentreType,
      status: statusRaw as CentreStatus,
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
              type: row.type,
              status: row.status,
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
        "category",
        "parent_code",
        "type",
        "status",
        "valid_from",
        "valid_to",
        "notes",
      ],
      rows.map((r) => [
        r.code,
        r.name,
        r.categoryName,
        r.parentId ? (codeById.get(r.parentId) ?? "") : "",
        r.type,
        r.status,
        r.validFrom ?? "",
        r.validTo ?? "",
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
