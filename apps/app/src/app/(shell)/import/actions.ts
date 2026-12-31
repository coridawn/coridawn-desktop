"use server";

import crypto from "node:crypto";
import Decimal from "decimal.js";
import { and, desc, eq, gte, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { createSql, schema, withTenantTx, withUserTx } from "@coridawn/db";
import {
  assignQuarantinedRowGroup,
  createDraftVoucher,
  postVoucher,
  reverseVoucher,
} from "@coridawn/kernel";
import {
  ExcelCsvImporter,
  FieldMappingEngine,
  UniversalFileReader,
  exportVouchersToTallyXml,
  fetchGoogleSheetCsv,
  generateCatalogWorkbookXlsx,
  generateImportErrorReportXlsx,
  generateRichExcelTemplateXlsx,
  getImportTemplateCsv,
  isCatalogWorkbookXlsx,
  verifyAndParseCatalogWorkbook,
  type AutoMappingResult,
  type CatalogWorkbookMode,
  type ImportTemplateKind,
  type MappableEntityType,
  type NormalizedCsvRow,
  type TemplateDepth,
  type TemplatePopulationMode,
  type TransformRowsResult,
} from "@coridawn/importers";
import type {
  OpeningReconciliationResult,
  WorkbookOpeningAllocationRow,
  WorkbookUnitConversionRow,
} from "@coridawn/contracts";
import {
  buildCatalogWorkbookContextForCompany,
  buildPrefilledRowsForMaster,
  commitExtendedMasterRows,
  loadCompanyTemplateLookups,
  loadExistingNamesAndValidateHierarchy,
  resolveImportRowPolicy,
  validateItemsForImport,
} from "./universal-master-commits";
import { normaliseHeader } from "@coridawn/services";
import {
  DuplicateGuardError,
  reviewImportDataset,
  revalidateImportRow,
  type ImportReviewInputRow,
  type ImportReviewResult,
  type ImportReviewRowItem,
  type ImportRowResolutionChoice,
} from "@coridawn/services/duplicates";
import {
  createLedger,
  listAccountMasters,
  setLedgerOpeningBalance,
} from "@coridawn/services/accounts";
import { createPartyService } from "@coridawn/services/parties";
import { authorize } from "@coridawn/services/security";
import { readGate, writeGate } from "@/lib/tenant-gate";

const dbSql = createSql();

export type ActionResult<T> =
  { ok: true; data: T } | { ok: false; error: string };

export interface ImportHubJobSummary {
  id: string;
  sourceType: string;
  sourceCompany: string | null;
  status: string;
  stage: string;
  totalMasters: string;
  totalVouchers: string;
  createdAt: string;
}

export async function listRecentImportJobsAction(): Promise<
  ActionResult<ImportHubJobSummary[]>
> {
  const gate = await readGate();
  if (!gate.ok) return { ok: false, error: gate.error };

  try {
    const rows = await withUserTx(dbSql, gate.scope.userId, (tx) =>
      tx
        .select({
          id: schema.importJob.id,
          sourceType: schema.importJob.sourceType,
          sourceCompany: schema.importJob.sourceCompany,
          status: schema.importJob.status,
          stage: schema.importJob.stage,
          totalMasters: schema.importJob.totalMasters,
          totalVouchers: schema.importJob.totalVouchers,
          createdAt: schema.importJob.createdAt,
        })
        .from(schema.importJob)
        .where(
          or(
            eq(schema.importJob.companyId, gate.scope.companyId),
            and(
              isNull(schema.importJob.companyId),
              eq(schema.importJob.userId, gate.scope.userId),
            ),
          ),
        )
        .orderBy(desc(schema.importJob.createdAt))
        .limit(15),
    );

    return {
      ok: true,
      data: rows.map((row) => ({
        ...row,
        createdAt: row.createdAt.toISOString(),
      })),
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Could not load recent imports.",
    };
  }
}

export async function downloadImportTemplateAction(
  kind: ImportTemplateKind | "cost_centres",
): Promise<ActionResult<{ filename: string; csv: string }>> {
  const gate = await readGate();
  if (!gate.ok) return { ok: false, error: gate.error };
  return { ok: true, data: getImportTemplateCsv(kind) };
}

export async function previewSpreadsheetImportAction(input: {
  content: string;
  filename: string;
  templateKind?: ImportTemplateKind;
}): Promise<
  ActionResult<{
    rows: NormalizedCsvRow[];
    warnings: string[];
    counts: Record<string, number>;
  }>
> {
  const gate = await readGate();
  if (!gate.ok) return { ok: false, error: gate.error };

  try {
    const parsed = new ExcelCsvImporter().parse(input);
    return {
      ok: true,
      data: {
        rows: parsed.entities,
        warnings: parsed.warnings,
        counts: parsed.counts,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Could not parse spreadsheet CSV.",
    };
  }
}

export async function exportTallyDayBookAction(): Promise<
  ActionResult<{ filename: string; xml: string; voucherCount: number }>
> {
  const gate = await readGate();
  if (!gate.ok) return { ok: false, error: gate.error };

  try {
    const result = await withTenantTx(
      dbSql,
      gate.scope.companyId,
      gate.scope.userId,
      async (tx) => {
        const [co] = await tx
          .select({
            legalName: schema.company.legalName,
            tradeName: schema.company.tradeName,
          })
          .from(schema.company)
          .where(eq(schema.company.id, gate.scope.companyId))
          .limit(1);

        const companyName =
          co?.tradeName || co?.legalName || "Coridawn Company";

        const vouchers = await tx
          .select({
            id: schema.voucher.id,
            voucherNumber: schema.voucher.voucherNumber,
            voucherType: schema.voucher.voucherType,
            date: schema.voucher.date,
            narration: schema.voucher.narration,
            partyName: schema.voucher.partyName,
            partyGstin: schema.voucher.partyGstin,
            placeOfSupply: schema.voucher.placeOfSupply,
          })
          .from(schema.voucher)
          .where(
            and(
              eq(schema.voucher.companyId, gate.scope.companyId),
              eq(schema.voucher.status, "posted"),
              gte(schema.voucher.date, gate.scope.period.from),
              lte(schema.voucher.date, gate.scope.period.to),
            ),
          )
          .orderBy(schema.voucher.date, schema.voucher.voucherNumber)
          .limit(500);

        if (vouchers.length === 0) {
          return {
            filename: "tally-daybook.xml",
            xml: exportVouchersToTallyXml({ companyName, vouchers: [] }),
            voucherCount: 0,
          };
        }

        const voucherIds = vouchers.map((v) => v.id);
        const lineRows = await tx
          .select({
            voucherId: schema.voucherLine.voucherId,
            accountName: schema.account.name,
            debit: schema.voucherLine.debit,
            credit: schema.voucherLine.credit,
          })
          .from(schema.voucherLine)
          .innerJoin(
            schema.account,
            eq(schema.voucherLine.accountId, schema.account.id),
          )
          .where(inArray(schema.voucherLine.voucherId, voucherIds));

        const linesByVoucher = new Map<
          string,
          Array<{ accountName: string; debit: string; credit: string }>
        >();
        for (const row of lineRows) {
          const list = linesByVoucher.get(row.voucherId) ?? [];
          list.push({
            accountName: row.accountName,
            debit: row.debit,
            credit: row.credit,
          });
          linesByVoucher.set(row.voucherId, list);
        }

        const xml = exportVouchersToTallyXml({
          companyName,
          vouchers: vouchers.map((v) => ({
            voucherNumber: v.voucherNumber,
            voucherType: v.voucherType,
            date: v.date,
            narration: v.narration,
            partyName: v.partyName,
            partyGstin: v.partyGstin,
            placeOfSupply: v.placeOfSupply,
            lines: linesByVoucher.get(v.id) ?? [],
          })),
        });

        const safeSlug = companyName
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "");

        return {
          filename: `${safeSlug || "company"}-tally-daybook.xml`,
          xml,
          voucherCount: vouchers.length,
        };
      },
    );

    return { ok: true, data: result };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Could not export Tally DayBook XML.",
    };
  }
}

export async function exportImportQuarantineCsvAction(
  jobId: string,
): Promise<ActionResult<{ filename: string; csv: string; count: number }>> {
  const gate = await readGate();
  if (!gate.ok) return { ok: false, error: gate.error };

  try {
    const rows = await withTenantTx(
      dbSql,
      gate.scope.companyId,
      gate.scope.userId,
      (tx) =>
        tx
          .select({
            entity: schema.importStaging.entity,
            sourceKey: schema.importStaging.sourceKey,
            sourceName: schema.importStaging.sourceName,
            reasonCode: schema.importStaging.reasonCode,
            reasonDetail: schema.importStaging.reasonDetail,
          })
          .from(schema.importStaging)
          .where(
            and(
              eq(schema.importStaging.jobId, jobId),
              eq(schema.importStaging.companyId, gate.scope.companyId),
              eq(schema.importStaging.status, "quarantined"),
            ),
          )
          .limit(5000),
    );

    const esc = (v: string | null | undefined) =>
      `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = ["Entity,Source Key,Record Name,Reason Code,Reason Detail"];
    for (const r of rows) {
      lines.push(
        [
          esc(r.entity),
          esc(r.sourceKey),
          esc(r.sourceName),
          esc(r.reasonCode),
          esc(r.reasonDetail),
        ].join(","),
      );
    }

    return {
      ok: true,
      data: {
        filename: `import-${jobId.slice(0, 8)}-errors.csv`,
        csv: `\uFEFF${lines.join("\r\n")}\r\n`,
        count: rows.length,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Could not export quarantine CSV.",
    };
  }
}

export async function rollbackImportJobAction(jobId: string): Promise<
  ActionResult<{
    reversedVouchers: number;
    deletedDrafts: number;
    removedAccounts: number;
    removedItems: number;
  }>
> {
  const gate = await writeGate("master:write");
  if (!gate.ok) return { ok: false, error: gate.error };

  try {
    const result = await withTenantTx(
      dbSql,
      gate.scope.companyId,
      gate.scope.userId,
      async (tx) => {
        const [job] = await tx
          .select({
            id: schema.importJob.id,
            status: schema.importJob.status,
            companyId: schema.importJob.companyId,
          })
          .from(schema.importJob)
          .where(eq(schema.importJob.id, jobId))
          .limit(1);

        if (!job) throw new Error("Import job not found.");
        if (job.companyId && job.companyId !== gate.scope.companyId) {
          throw new Error("Import job belongs to another company.");
        }
        if (job.status === "rolled_back") {
          throw new Error("This import batch has already been rolled back.");
        }

        const jobVouchers = await tx
          .select({
            id: schema.voucher.id,
            status: schema.voucher.status,
            voucherNumber: schema.voucher.voucherNumber,
          })
          .from(schema.voucher)
          .where(
            and(
              eq(schema.voucher.companyId, gate.scope.companyId),
              eq(schema.voucher.importJobId, jobId),
            ),
          );

        let reversedVouchers = 0;
        let deletedDrafts = 0;
        for (const v of jobVouchers) {
          if (v.status === "posted") {
            await reverseVoucher(
              tx,
              gate.scope.companyId,
              gate.scope.userId,
              v.id,
              `Rollback import batch ${jobId.slice(0, 8)} (${v.voucherNumber})`,
            );
            reversedVouchers += 1;
          } else if (v.status === "draft") {
            await tx
              .delete(schema.voucherLine)
              .where(eq(schema.voucherLine.voucherId, v.id));
            await tx.delete(schema.voucher).where(eq(schema.voucher.id, v.id));
            deletedDrafts += 1;
          }
        }

        const removedItemsRes = await tx.execute<{ id: string }>(sql`
          DELETE FROM stock_item si
          WHERE si.company_id = ${gate.scope.companyId}::uuid
            AND si.import_job_id = ${jobId}::uuid
            AND NOT EXISTS (
              SELECT 1 FROM voucher_stock_line vsl WHERE vsl.stock_item_id = si.id
            )
            AND NOT EXISTS (
              SELECT 1 FROM stock_movement sm WHERE sm.stock_item_id = si.id
            )
          RETURNING id
        `);

        const [jobMetaRow] = await tx
          .select({ tallyMeta: schema.importJob.tallyMeta })
          .from(schema.importJob)
          .where(eq(schema.importJob.id, jobId))
          .limit(1);

        const metaObj = (jobMetaRow?.tallyMeta ?? {}) as {
          createdAccountIds?: string[];
          createdItemIds?: string[];
          restoredOpeningBalances?: Array<{
            accountId: string;
            amount: string;
            type: "Dr" | "Cr";
          }>;
        };

        if (
          Array.isArray(metaObj.createdItemIds) &&
          metaObj.createdItemIds.length > 0
        ) {
          const itemIdsList = sql.join(
            metaObj.createdItemIds.map((id) => sql`${id}::uuid`),
            sql`, `,
          );
          await tx.execute(sql`
            DELETE FROM stock_item si
            WHERE si.company_id = ${gate.scope.companyId}::uuid
              AND si.id IN (${itemIdsList})
              AND NOT EXISTS (
                SELECT 1 FROM voucher_stock_line vsl WHERE vsl.stock_item_id = si.id
              )
              AND NOT EXISTS (
                SELECT 1 FROM stock_movement sm WHERE sm.stock_item_id = si.id
              )
          `);
        }

        const removedAccountsRes = await tx.execute<{ id: string }>(sql`
          DELETE FROM account a
          WHERE a.company_id = ${gate.scope.companyId}::uuid
            AND a.import_job_id = ${jobId}::uuid
            AND a.is_system = false
            AND a.is_predefined = false
            AND NOT EXISTS (
              SELECT 1 FROM voucher_line vl WHERE vl.account_id = a.id
            )
          RETURNING id
        `);

        let extraRemovedAccounts = 0;
        if (
          Array.isArray(metaObj.createdAccountIds) &&
          metaObj.createdAccountIds.length > 0
        ) {
          const acctIdsList = sql.join(
            metaObj.createdAccountIds.map((id) => sql`${id}::uuid`),
            sql`, `,
          );
          const extraRes = await tx.execute<{ id: string }>(sql`
            DELETE FROM account a
            WHERE a.company_id = ${gate.scope.companyId}::uuid
              AND a.id IN (${acctIdsList})
              AND a.is_system = false
              AND a.is_predefined = false
              AND NOT EXISTS (
                SELECT 1 FROM voucher_line vl WHERE vl.account_id = a.id
              )
            RETURNING id
          `);
          extraRemovedAccounts = extraRes.length;
        }

        if (Array.isArray(metaObj.restoredOpeningBalances)) {
          for (const prev of metaObj.restoredOpeningBalances) {
            await tx.execute(sql`
              UPDATE account
              SET opening_balance = ${prev.amount}::numeric(18,2),
                  opening_balance_type = ${prev.type},
                  updated_at = NOW()
              WHERE id = ${prev.accountId}::uuid
                AND company_id = ${gate.scope.companyId}::uuid
            `);
          }
        }

        await tx
          .update(schema.importStaging)
          .set({ status: "staged", canonicalId: null, updatedAt: new Date() })
          .where(
            and(
              eq(schema.importStaging.jobId, jobId),
              eq(schema.importStaging.companyId, gate.scope.companyId),
            ),
          );

        await tx
          .update(schema.importJob)
          .set({
            status: "rolled_back",
            rolledBackAt: new Date(),
            rolledBackBy: gate.scope.userId,
            updatedAt: new Date(),
          })
          .where(eq(schema.importJob.id, jobId));

        await tx.insert(schema.auditLog).values({
          companyId: gate.scope.companyId,
          userId: gate.scope.userId,
          action: "IMPORT_JOB_ROLLED_BACK",
          entityType: "import_job",
          entityId: jobId,
          changes: {
            reversedVouchers,
            deletedDrafts,
            removedAccounts: removedAccountsRes.length + extraRemovedAccounts,
            removedItems: removedItemsRes.length,
          },
        });

        return {
          reversedVouchers,
          deletedDrafts,
          removedAccounts: removedAccountsRes.length + extraRemovedAccounts,
          removedItems: removedItemsRes.length,
        };
      },
    );

    return { ok: true, data: result };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Could not roll back import batch.",
    };
  }
}

export async function assignQuarantinedRowGroupAction(input: {
  jobId: string;
  stagingId: string;
  groupId: string;
}): Promise<ActionResult<{ entity: string; groupName: string }>> {
  const gate = await writeGate("master:write");
  if (!gate.ok) return { ok: false, error: gate.error };

  try {
    const result = await withTenantTx(
      dbSql,
      gate.scope.companyId,
      gate.scope.userId,
      (tx) =>
        assignQuarantinedRowGroup(tx, {
          companyId: gate.scope.companyId,
          jobId: input.jobId,
          stagingId: input.stagingId,
          groupId: input.groupId,
        }),
    );
    return { ok: true, data: result };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Could not assign group to quarantined record.",
    };
  }
}

export interface UniversalImportPresetRow {
  id: string;
  presetName: string;
  columnMap: Record<string, string>;
}

export interface UniversalImportPreviewData {
  format: string;
  sheets: string[];
  selectedSheet: string;
  headers: string[];
  rows: string[][];
  sampleRows: string[][];
  totalRows: number;
  mapping: AutoMappingResult;
  validation: TransformRowsResult;
  existingNames: string[];
  presets: UniversalImportPresetRow[];
  workbookUnitConversions?: WorkbookUnitConversionRow[];
  workbookOpeningAllocations?: WorkbookOpeningAllocationRow[];
  availableGodownNames?: string[];
  availableUnitSymbols?: string[];
  availableProfitCentres?: Array<{
    id: string;
    name: string;
    code: string;
    status: string;
  }>;
}

export async function downloadCatalogWorkbookAction(input: {
  mode: CatalogWorkbookMode;
  populated?: boolean;
}): Promise<
  ActionResult<{
    filename: string;
    base64: string;
    catalogHash: string;
    cacheHit: boolean;
  }>
> {
  const gate = await readGate();
  if (!gate.ok) return { ok: false, error: gate.error };

  try {
    const companyName =
      gate.tenant.tradeName || gate.tenant.legalName || "Your Company";
    const ctx = await buildCatalogWorkbookContextForCompany(
      gate.scope,
      companyName,
      {
        mode: input.mode,
        populated: Boolean(input.populated),
      },
    );
    const out = await generateCatalogWorkbookXlsx(ctx);
    return {
      ok: true,
      data: {
        filename: out.filename,
        base64: out.buffer.toString("base64"),
        catalogHash: out.catalogHash,
        cacheHit: out.cacheHit,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Could not generate dynamic catalog workbook.",
    };
  }
}

export async function downloadSmartXlsxTemplateAction(
  entityType: MappableEntityType,
  mode: TemplatePopulationMode = "blank",
  templateDepth: TemplateDepth = "basic",
  includeSampleRows = true,
): Promise<ActionResult<{ filename: string; base64: string }>> {
  const gate = await readGate();
  if (!gate.ok) return { ok: false, error: gate.error };

  try {
    const lookups = await loadCompanyTemplateLookups(gate.scope);
    const existingRows =
      mode === "prefilled"
        ? await buildPrefilledRowsForMaster(
            gate.scope,
            entityType,
            templateDepth,
          )
        : undefined;

    const companyName =
      gate.tenant.tradeName || gate.tenant.legalName || "Your Company";
    const { filename, buffer } = await generateRichExcelTemplateXlsx(
      entityType,
      {
        companyName,
        mode,
        templateDepth,
        includeSampleRows,
        existingRows,
        ...lookups.context,
      },
    );

    return {
      ok: true,
      data: {
        filename,
        base64: buffer.toString("base64"),
      },
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Could not generate Smart Excel template.",
    };
  }
}

export async function downloadImportErrorReportAction(input: {
  entityType: MappableEntityType;
  headers: string[];
  invalidRows: Array<{
    rowNumber: number;
    values: string[];
    errors: string[];
    warnings?: string[];
  }>;
}): Promise<ActionResult<{ filename: string; base64: string }>> {
  const gate = await readGate();
  if (!gate.ok) return { ok: false, error: gate.error };

  try {
    const { filename, buffer } = await generateImportErrorReportXlsx(input);
    return {
      ok: true,
      data: {
        filename,
        base64: buffer.toString("base64"),
      },
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Could not generate Excel error report.",
    };
  }
}

export async function validateImportRowsAction(input: {
  entityType: MappableEntityType;
  rows: string[][];
  columnMap: Record<string, number>;
  unitConversions?: WorkbookUnitConversionRow[];
  openingAllocations?: WorkbookOpeningAllocationRow[];
}): Promise<ActionResult<TransformRowsResult>> {
  const gate = await readGate();
  if (!gate.ok) return { ok: false, error: gate.error };

  try {
    const transformed = FieldMappingEngine.transformRows({
      entityType: input.entityType,
      rows: input.rows,
      columnMap: input.columnMap,
    });
    const validationRes = await validateItemsForImport(
      gate.scope,
      input.entityType,
      transformed.validRows,
      {
        unitConversions: input.unitConversions,
        openingAllocations: input.openingAllocations,
      },
    );
    const warnings = [...transformed.warnings];
    if (validationRes.orphanAllocations.length > 0) {
      warnings.push(
        `${validationRes.orphanAllocations.length} Opening Stock row(s) do not match any item in Items sheet (${validationRes.orphanAllocations
          .slice(0, 3)
          .map((o) => o.itemKey)
          .join(", ")}).`,
      );
    }
    if (
      validationRes.errorsByRow.size > 0 ||
      validationRes.warningsByRow.size > 0
    ) {
      const keptValid = [];
      const movedInvalid = [...transformed.invalidRows];
      for (const r of transformed.validRows) {
        const errs = validationRes.errorsByRow.get(r.rowNumber);
        const warns = validationRes.warningsByRow.get(r.rowNumber);
        const updatedRow =
          warns && warns.length > 0
            ? { ...r, warnings: [...r.warnings, ...warns] }
            : r;
        if (errs && errs.length > 0) {
          movedInvalid.push({
            ...updatedRow,
            errors: [...updatedRow.errors, ...errs],
          });
        } else {
          keptValid.push(updatedRow);
        }
      }
      return {
        ok: true,
        data: {
          ...transformed,
          validRows: keptValid,
          invalidRows: movedInvalid,
          warnings,
        },
      };
    }
    return { ok: true, data: { ...transformed, warnings } };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Could not validate import rows.",
    };
  }
}

export async function reviewUniversalImportAction(input: {
  entityType: MappableEntityType;
  rows: string[][];
  columnMap: Record<string, number>;
  unitConversions?: WorkbookUnitConversionRow[];
  openingAllocations?: WorkbookOpeningAllocationRow[];
}): Promise<
  ActionResult<{
    importJobId: string;
    review: ImportReviewResult;
    canOverrideDuplicates: boolean;
    reconciliationsByRow: Record<number, OpeningReconciliationResult>;
    orphanAllocations: WorkbookOpeningAllocationRow[];
  }>
> {
  const gate = await readGate();
  if (!gate.ok) return { ok: false, error: gate.error };

  try {
    const capped = input.rows.slice(0, 25_000);
    const transformed = FieldMappingEngine.transformRows({
      entityType: input.entityType,
      rows: capped,
      columnMap: input.columnMap,
    });

    const validByRowNum = new Map(
      transformed.validRows.map((r) => [r.rowNumber, r]),
    );
    const invalidByRowNum = new Map(
      transformed.invalidRows.map((r) => [r.rowNumber, r]),
    );

    const reviewRows: ImportReviewInputRow[] = [];
    for (let idx = 0; idx < capped.length; idx += 1) {
      const rowNumber = idx + 2;
      const vRow = validByRowNum.get(rowNumber);
      const iRow = invalidByRowNum.get(rowNumber);
      const values: Record<string, string> = vRow ? { ...vRow.values } : {};
      if (!vRow) {
        for (const [key, colIdx] of Object.entries(input.columnMap)) {
          if (colIdx >= 0) {
            values[key] = (capped[idx]?.[colIdx] ?? "").trim();
          }
        }
      }
      reviewRows.push({
        rowIndex: idx,
        rowNumber,
        values,
        rawCells: capped[idx] ?? [],
        errors: iRow?.errors ?? [],
        warnings: vRow?.warnings ?? [],
      });
    }

    const validationRes = await validateItemsForImport(
      gate.scope,
      input.entityType,
      reviewRows,
      {
        unitConversions: input.unitConversions,
        openingAllocations: input.openingAllocations,
      },
    );
    for (const r of reviewRows) {
      const errs = validationRes.errorsByRow.get(r.rowNumber);
      if (errs && errs.length > 0) {
        r.errors = Array.from(new Set([...r.errors, ...errs]));
      }
      const warns = validationRes.warningsByRow.get(r.rowNumber);
      if (warns && warns.length > 0) {
        r.warnings = Array.from(new Set([...(r.warnings ?? []), ...warns]));
      }
    }

    const review = await reviewImportDataset(gate.scope, {
      entityType: input.entityType,
      rows: reviewRows,
      companyHandle: gate.tenant.handle,
    });

    return {
      ok: true,
      data: {
        importJobId: crypto.randomUUID(),
        review,
        canOverrideDuplicates: authorize(
          gate.tenant.role,
          "imports.override_duplicates",
        ).allowed,
        reconciliationsByRow: validationRes.reconciliationsByRow,
        orphanAllocations: validationRes.orphanAllocations,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Could not run dry-run import review.",
    };
  }
}

export async function revalidateImportRowAction(input: {
  entityType: MappableEntityType;
  rowIndex: number;
  rowNumber: number;
  rawCells: string[];
  columnMap: Record<string, number>;
  peerRows: Array<{ rowNumber: number; values: Record<string, string> }>;
  unitConversions?: WorkbookUnitConversionRow[];
  openingAllocations?: WorkbookOpeningAllocationRow[];
}): Promise<
  ActionResult<{
    row: ImportReviewRowItem;
    reconciliation?: OpeningReconciliationResult;
  }>
> {
  const gate = await readGate();
  if (!gate.ok) return { ok: false, error: gate.error };

  try {
    const single = FieldMappingEngine.transformRows({
      entityType: input.entityType,
      rows: [input.rawCells],
      columnMap: input.columnMap,
    });
    const vRow = single.validRows[0];
    const iRow = single.invalidRows[0];
    const values: Record<string, string> = vRow ? { ...vRow.values } : {};
    if (!vRow) {
      for (const [key, colIdx] of Object.entries(input.columnMap)) {
        if (colIdx >= 0) {
          values[key] = (input.rawCells[colIdx] ?? "").trim();
        }
      }
    }
    const rowErrors = [...(iRow?.errors ?? [])];
    const validationRes = await validateItemsForImport(
      gate.scope,
      input.entityType,
      [{ rowNumber: input.rowNumber, values }, ...input.peerRows],
      {
        unitConversions: input.unitConversions,
        openingAllocations: input.openingAllocations,
        checkOrphans: false,
      },
    );
    const singleRowErrors = validationRes.errorsByRow.get(input.rowNumber);
    if (singleRowErrors && singleRowErrors.length > 0) {
      rowErrors.push(...singleRowErrors);
    }
    const singleRowWarnings = validationRes.warningsByRow.get(input.rowNumber);

    const item = await revalidateImportRow(gate.scope, {
      entityType: input.entityType,
      row: {
        rowIndex: input.rowIndex,
        rowNumber: input.rowNumber,
        values,
        rawCells: input.rawCells,
        errors: Array.from(new Set(rowErrors)),
        warnings: Array.from(
          new Set([...(vRow?.warnings ?? []), ...(singleRowWarnings ?? [])]),
        ),
      },
      peerRows: input.peerRows,
      companyHandle: gate.tenant.handle,
    });
    return {
      ok: true,
      data: {
        row: item,
        reconciliation: validationRes.reconciliationsByRow[input.rowNumber],
      },
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Could not re-validate edited row.",
    };
  }
}

export async function downloadImportIssuesXlsxAction(input: {
  entityType: MappableEntityType;
  headers: string[];
  rows: Array<{
    rowNumber: number;
    values: string[];
    bucket: string;
    reasons: string[];
    matchedExisting?: string | null;
  }>;
}): Promise<ActionResult<{ filename: string; base64: string }>> {
  const gate = await readGate();
  if (!gate.ok) return { ok: false, error: gate.error };

  try {
    const { filename, buffer } = await generateImportErrorReportXlsx({
      entityType: input.entityType,
      headers: input.headers,
      invalidRows: input.rows.map((r) => ({
        rowNumber: r.rowNumber,
        values: r.values,
        errors: r.reasons,
        status: r.bucket,
        matchedExisting: r.matchedExisting ?? null,
      })),
    });
    return {
      ok: true,
      data: {
        filename,
        base64: buffer.toString("base64"),
      },
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Could not export issue rows.",
    };
  }
}

function decodeImportPayload(input: {
  filename?: string;
  text?: string;
  base64?: string;
}): Buffer {
  if (typeof input.base64 === "string" && input.base64.length > 0) {
    return Buffer.from(input.base64, "base64");
  }
  if (typeof input.text === "string") {
    return Buffer.from(input.text, "utf8");
  }
  throw new Error("No import file content provided.");
}

export async function previewUniversalImportAction(input: {
  entityType: MappableEntityType;
  filename?: string;
  text?: string;
  base64?: string;
  googleSheetUrl?: string;
  selectedSheet?: string;
  presetId?: string;
}): Promise<ActionResult<UniversalImportPreviewData>> {
  const gate = await readGate();
  if (!gate.ok) return { ok: false, error: gate.error };

  try {
    let rawBuffer: Buffer;
    let effectiveFilename = input.filename ?? "import.csv";

    if (input.googleSheetUrl && input.googleSheetUrl.trim()) {
      const sheetRes = await fetchGoogleSheetCsv(input.googleSheetUrl);
      rawBuffer = Buffer.from(sheetRes.csvText, "utf8");
      effectiveFilename = `google-sheet-${sheetRes.spreadsheetId}.csv`;
    } else {
      rawBuffer = decodeImportPayload(input);
    }

    const readResult = UniversalFileReader.read(rawBuffer, {
      filename: effectiveFilename,
      selectedSheet: input.selectedSheet,
      sampleLimit: 20,
    });

    // If this is a M3 Dynamic Catalog workbook (_meta present OR README + Items sheets), verify signature/company hash strictly
    const catalogWarnings: string[] = [];
    let workbookUnitConversions: WorkbookUnitConversionRow[] = [];
    let workbookOpeningAllocations: WorkbookOpeningAllocationRow[] = [];
    if (
      effectiveFilename.toLowerCase().endsWith(".xlsx") &&
      (await isCatalogWorkbookXlsx(rawBuffer))
    ) {
      const parsedCat = await verifyAndParseCatalogWorkbook(rawBuffer, {
        expectedCompanyId: gate.scope.companyId,
      });
      workbookUnitConversions = parsedCat.unitConversions;
      workbookOpeningAllocations = parsedCat.openingAllocations.map(
        (alloc, idx) => ({
          ...alloc,
          id: `os-${alloc.rowNumber ?? idx}-${idx}`,
        }),
      );
      if (parsedCat.missingGroupPaths.length > 0) {
        catalogWarnings.push(
          `Will auto-create ${parsedCat.missingGroupPaths.length} typed stock group path(s) (${parsedCat.missingGroupPaths.slice(0, 3).join(", ")}).`,
        );
      }
      if (parsedCat.missingCategoryPaths.length > 0) {
        catalogWarnings.push(
          `Will auto-create ${parsedCat.missingCategoryPaths.length} typed category path(s) (${parsedCat.missingCategoryPaths.slice(0, 3).join(", ")}).`,
        );
      }
      if (workbookOpeningAllocations.length > 0) {
        catalogWarnings.push(
          `Detected ${workbookOpeningAllocations.length} godown/batch allocation row(s) on the 'Opening Stock' sheet.`,
        );
      }
    }

    const presets = await withTenantTx(
      dbSql,
      gate.scope.companyId,
      gate.scope.userId,
      async (tx) => {
        const rows = await tx
          .select({
            id: schema.importMappingPreset.id,
            presetName: schema.importMappingPreset.presetName,
            columnMap: schema.importMappingPreset.columnMap,
          })
          .from(schema.importMappingPreset)
          .where(
            and(
              eq(schema.importMappingPreset.companyId, gate.scope.companyId),
              eq(schema.importMappingPreset.entityType, input.entityType),
            ),
          )
          .orderBy(desc(schema.importMappingPreset.createdAt));
        return rows.map((r) => ({
          id: r.id,
          presetName: r.presetName,
          columnMap: (r.columnMap ?? {}) as Record<string, string>,
        }));
      },
    );

    const activePreset = input.presetId
      ? presets.find((p) => p.id === input.presetId)
      : presets[0];

    const mapping = FieldMappingEngine.autoMapColumns({
      entityType: input.entityType,
      headers: readResult.headers,
      sampleRows: readResult.sampleRows,
      presetMap: activePreset?.columnMap,
    });

    const cappedRows = readResult.rows.slice(0, 25_000);
    const validation = FieldMappingEngine.transformRows({
      entityType: input.entityType,
      rows: cappedRows,
      columnMap: mapping.columnMap,
    });

    const { existingNames, validation: enrichedValidation } =
      await loadExistingNamesAndValidateHierarchy(
        gate.scope,
        input.entityType,
        validation,
      );
    const companyLookups =
      input.entityType === "items" ||
      input.entityType === "goods" ||
      input.entityType === "services" ||
      input.entityType === "cost_centres"
        ? await loadCompanyTemplateLookups(gate.scope)
        : null;
    if (catalogWarnings.length > 0) {
      enrichedValidation.warnings = [
        ...catalogWarnings,
        ...enrichedValidation.warnings,
      ];
    }

    return {
      ok: true,
      data: {
        format: readResult.format,
        sheets: readResult.sheets,
        selectedSheet: readResult.selectedSheet,
        headers: readResult.headers,
        rows: cappedRows,
        sampleRows: readResult.sampleRows,
        totalRows: readResult.totalRows,
        mapping,
        validation: enrichedValidation,
        existingNames,
        presets,
        workbookUnitConversions,
        workbookOpeningAllocations,
        availableGodownNames: companyLookups?.context.godowns,
        availableUnitSymbols: companyLookups?.context.units,
        availableProfitCentres: companyLookups?.profitCentresList
          .filter((p) => p.status !== "closed")
          .map((p) => ({
            id: p.id,
            name: p.name,
            code: p.code,
            status: p.status,
          })),
      },
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Could not read or map import file.",
    };
  }
}

export async function commitUniversalImportAction(input: {
  entityType: MappableEntityType;
  filename?: string;
  text?: string;
  base64?: string;
  googleSheetUrl?: string;
  selectedSheet?: string;
  headers?: string[];
  rows?: string[][];
  columnMap: Record<string, number>;
  duplicateMode?: "skip" | "update" | "create";
  rowResolutions?: Record<number, ImportRowResolutionChoice>;
  importJobId?: string;
  savePresetName?: string;
  batchKey?: string;
  existingJobId?: string;
  finalizeJob?: boolean;
  unitConversions?: WorkbookUnitConversionRow[];
  openingAllocations?: WorkbookOpeningAllocationRow[];
  knownItemKeys?: string[];
}): Promise<
  ActionResult<{
    jobId: string;
    created: number;
    updated: number;
    skipped: number;
    warnings: string[];
    errorRows: Array<{ rowNumber: number; values: string[]; errors: string[] }>;
  }>
> {
  const gate = await writeGate("master:write");
  if (!gate.ok) return { ok: false, error: gate.error };

  const duplicateModeCheck = input.duplicateMode ?? "skip";
  const hasCreateAnywayResolution = Object.values(
    input.rowResolutions ?? {},
  ).some((r) => r.action === "create_anyway");
  if (hasCreateAnywayResolution || duplicateModeCheck === "create") {
    const authz = authorize(gate.tenant.role, "imports.override_duplicates");
    if (!authz.allowed) {
      return {
        ok: false,
        error:
          "You don't have permission to override duplicate alerts. Ask a workspace admin or choose Skip / Update existing.",
      };
    }
  }

  try {
    let rawHeaders: string[] = input.headers ?? [];
    let rawRows: string[][] = input.rows ?? [];
    let effectiveFilename = input.filename ?? "import.csv";

    if (rawRows.length === 0) {
      let rawBuffer: Buffer;
      if (input.googleSheetUrl && input.googleSheetUrl.trim()) {
        const sheetRes = await fetchGoogleSheetCsv(input.googleSheetUrl);
        rawBuffer = Buffer.from(sheetRes.csvText, "utf8");
        effectiveFilename = `google-sheet-${sheetRes.spreadsheetId}.csv`;
      } else {
        rawBuffer = decodeImportPayload(input);
      }

      const readResult = UniversalFileReader.read(rawBuffer, {
        filename: effectiveFilename,
        selectedSheet: input.selectedSheet,
      });
      rawHeaders = readResult.headers;
      rawRows = readResult.rows;
    }

    const transformed = FieldMappingEngine.transformRows({
      entityType: input.entityType,
      rows: rawRows,
      columnMap: input.columnMap,
    });

    if (transformed.validRows.length === 0 && !input.rowResolutions) {
      throw new Error(
        transformed.invalidRows[0]?.errors[0] ??
          "No valid rows found after applying column mapping.",
      );
    }

    const idempotencyToken = input.importJobId || input.batchKey;
    const sourceHash = idempotencyToken
      ? crypto.createHash("sha256").update(idempotencyToken).digest("hex")
      : undefined;

    // Idempotent batch key check on initial chunk
    if (sourceHash && !input.existingJobId) {
      const existingDone = await withTenantTx(
        dbSql,
        gate.scope.companyId,
        gate.scope.userId,
        (tx) =>
          tx
            .select({
              id: schema.importJob.id,
              status: schema.importJob.status,
              tallyMeta: schema.importJob.tallyMeta,
            })
            .from(schema.importJob)
            .where(
              and(
                eq(schema.importJob.companyId, gate.scope.companyId),
                eq(schema.importJob.sourceHash, sourceHash),
                eq(schema.importJob.status, "done"),
              ),
            )
            .limit(1),
      );
      if (existingDone[0]) {
        const meta = (existingDone[0].tallyMeta ?? {}) as {
          summary?: { created?: number; updated?: number; skipped?: number };
        };
        return {
          ok: true,
          data: {
            jobId: existingDone[0].id,
            created: meta.summary?.created ?? 0,
            updated: meta.summary?.updated ?? 0,
            skipped: meta.summary?.skipped ?? 0,
            warnings: [
              "Idempotent replay: returned previously committed batch.",
            ],
            errorRows: [],
          },
        };
      }
    }

    const duplicateMode = input.duplicateMode ?? "skip";
    const rowResolutions = input.rowResolutions;
    const rawRowsByNumber = new Map<number, string[]>(
      rawRows.map((cells, idx) => [idx + 2, cells]),
    );
    let created = 0;
    let updated = 0;
    let skipped = 0;
    const warnings = [...transformed.warnings];
    const commitErrorRows: Array<{
      rowNumber: number;
      values: string[];
      errors: string[];
    }> = [];
    const createdAccountIds: string[] = [];
    const createdItemIds: string[] = [];
    const createdVoucherIds: string[] = [];
    const restoredOpeningBalances: Array<{
      accountId: string;
      amount: string;
      type: "Dr" | "Cr";
    }> = [];

    // Ensure / create import_job batch record for audit & undo tracking
    const sourceType = effectiveFilename.toLowerCase().endsWith(".xlsx")
      ? "excel"
      : input.googleSheetUrl
        ? "gsheet"
        : "csv";

    const jobId =
      input.existingJobId ||
      (await withTenantTx(
        dbSql,
        gate.scope.companyId,
        gate.scope.userId,
        async (tx) => {
          const [inserted] = await tx
            .insert(schema.importJob)
            .values({
              userId: gate.scope.userId,
              companyId: gate.scope.companyId,
              sourceType,
              sourceCompany: `${input.entityType} (${effectiveFilename})`,
              sourceHash: sourceHash ?? null,
              status: "running",
              stage: "committing",
              totalMasters:
                input.entityType === "vouchers" ? "0" : String(rawRows.length),
              totalVouchers:
                input.entityType === "vouchers" ? String(rawRows.length) : "0",
              expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
              startedAt: new Date(),
              tallyMeta: { entityType: input.entityType },
            })
            .returning({ id: schema.importJob.id });
          return inserted!.id;
        },
      ));

    if (input.savePresetName && input.savePresetName.trim()) {
      const presetMap: Record<string, string> = {};
      for (const [targetKey, colIdx] of Object.entries(input.columnMap)) {
        const rawHeader = rawHeaders[colIdx];
        if (rawHeader) {
          presetMap[normaliseHeader(rawHeader)] = targetKey;
        }
      }
      await withTenantTx(
        dbSql,
        gate.scope.companyId,
        gate.scope.userId,
        async (tx) => {
          await tx
            .insert(schema.importMappingPreset)
            .values({
              companyId: gate.scope.companyId,
              entityType: input.entityType,
              presetName: input.savePresetName!.trim(),
              columnMap: presetMap,
            })
            .onConflictDoUpdate({
              target: [
                schema.importMappingPreset.companyId,
                schema.importMappingPreset.entityType,
                schema.importMappingPreset.presetName,
              ],
              set: {
                columnMap: presetMap,
              },
            });
        },
      );
    }

    if (input.entityType === "parties") {
      const partyService = createPartyService();
      const existingParties = await partyService.listParties(gate.scope);
      const byName = new Map(
        existingParties.map((p) => [p.name.trim().toLowerCase(), p]),
      );

      for (const row of transformed.validRows) {
        const name = (row.values["name"] ?? "").trim();
        if (!name) continue;
        const groupLower = (row.values["group"] ?? "").toLowerCase();
        const side =
          groupLower.includes("creditor") ||
          groupLower.includes("payable") ||
          groupLower.includes("supplier") ||
          groupLower.includes("vendor") ||
          (!groupLower && row.values["drCr"] === "Cr")
            ? ("creditor" as const)
            : ("debtor" as const);

        const existing = byName.get(name.toLowerCase());
        const policy = resolveImportRowPolicy({
          resolution: rowResolutions?.[row.rowNumber],
          existingId: existing?.accountId,
          duplicateMode,
        });
        if (policy.action === "skip") {
          skipped += 1;
          continue;
        }
        try {
          if (policy.action === "update" && policy.targetId) {
            await partyService.updateParty(gate.scope, policy.targetId, {
              name,
              gstin: row.values["gstin"] || null,
              pan: row.values["pan"] || null,
              phone: row.values["phone"] || null,
              email: row.values["email"] || null,
              address: row.values["address"] || null,
              stateCode: existing?.stateCode ?? null,
              openingBalance: row.values["openingBalance"] || "0.00",
              openingBalanceType: (row.values["drCr"] as "Dr" | "Cr") || "Dr",
              enforceSoftAck: policy.enforceSoftAck,
              acknowledgeSimilar: policy.acknowledgeSimilar,
              acknowledgedMatchIds: policy.acknowledgedMatchIds,
              overrideReason: policy.overrideReason,
              userRole: gate.tenant.role,
              importBatchId: jobId,
            });
            updated += 1;
            continue;
          }

          const uniqueName = policy.autoRename
            ? `${name} (${row.rowNumber})`
            : name;
          const createdParty = await partyService.createParty(
            gate.scope,
            side,
            {
              name: uniqueName,
              gstin: row.values["gstin"] || null,
              pan: row.values["pan"] || null,
              phone: row.values["phone"] || null,
              email: row.values["email"] || null,
              address: row.values["address"] || null,
              openingBalance: row.values["openingBalance"] || "0.00",
              openingBalanceType: (row.values["drCr"] as "Dr" | "Cr") || "Dr",
              enforceSoftAck: policy.enforceSoftAck,
              acknowledgeSimilar: policy.acknowledgeSimilar,
              acknowledgedMatchIds: policy.acknowledgedMatchIds,
              overrideReason: policy.overrideReason,
              userRole: gate.tenant.role,
              importBatchId: jobId,
            },
          );
          createdAccountIds.push(createdParty.accountId);
          byName.set(createdParty.name.trim().toLowerCase(), createdParty);
          created += 1;
        } catch (err) {
          if (err instanceof DuplicateGuardError) {
            skipped += 1;
            commitErrorRows.push({
              rowNumber: row.rowNumber,
              values: rawRowsByNumber.get(row.rowNumber) ?? [name],
              errors: [err.message],
            });
            warnings.push(`Row ${row.rowNumber}: ${err.message}`);
            continue;
          }
          throw err;
        }
      }
    } else if (input.entityType === "opening_balances") {
      const groups = await listAccountMasters(gate.scope);
      const ledgerByName = new Map<
        string,
        {
          id: string;
          groupId: string;
          openingBalance: string;
          openingBalanceType: "Dr" | "Cr";
        }
      >();
      const groupByName = new Map<string, string>();
      for (const g of groups) {
        groupByName.set(g.name.trim().toLowerCase(), g.id);
        for (const l of g.ledgers) {
          ledgerByName.set(l.name.trim().toLowerCase(), {
            id: l.id,
            groupId: g.id,
            openingBalance: l.openingBalance ?? "0.00",
            openingBalanceType: (l.openingBalanceType as "Dr" | "Cr") || "Dr",
          });
        }
      }
      const fallbackGroupId =
        groupByName.get("sundry debtors") ??
        groupByName.get("current assets") ??
        groups[0]?.id;

      for (const row of transformed.validRows) {
        const accountName = (row.values["accountName"] ?? "").trim();
        if (!accountName) continue;
        const amount = row.values["amount"] || "0.00";
        const type = (row.values["drCr"] as "Dr" | "Cr") || "Dr";
        const existing = ledgerByName.get(accountName.toLowerCase());

        if (existing) {
          if (duplicateMode === "skip") {
            skipped += 1;
            continue;
          }
          restoredOpeningBalances.push({
            accountId: existing.id,
            amount: existing.openingBalance,
            type: existing.openingBalanceType,
          });
          await setLedgerOpeningBalance(gate.scope, {
            accountId: existing.id,
            amount,
            type,
          });
          updated += 1;
        } else {
          const targetGroupName = (row.values["group"] ?? "")
            .trim()
            .toLowerCase();
          const groupId = groupByName.get(targetGroupName) ?? fallbackGroupId;
          if (!groupId) continue;
          const createdLedger = await createLedger(gate.scope, {
            name: accountName,
            groupId,
            openingBalance: amount,
            openingBalanceType: type,
          });
          createdAccountIds.push(createdLedger.id);
          ledgerByName.set(accountName.toLowerCase(), {
            id: createdLedger.id,
            groupId,
            openingBalance: amount,
            openingBalanceType: type,
          });
          created += 1;
        }
      }
    } else if (input.entityType === "vouchers") {
      await withTenantTx(
        dbSql,
        gate.scope.companyId,
        gate.scope.userId,
        async (tx) => {
          const accounts = await tx
            .select({
              id: schema.account.id,
              name: schema.account.name,
            })
            .from(schema.account)
            .where(eq(schema.account.companyId, gate.scope.companyId));
          const accountByName = new Map(
            accounts.map((a) => [a.name.trim().toLowerCase(), a.id]),
          );
          const salesAccId =
            accountByName.get("sales") ??
            accountByName.get("sales accounts") ??
            accounts[0]?.id;
          const purchaseAccId =
            accountByName.get("purchases") ??
            accountByName.get("purchase accounts") ??
            accounts[0]?.id;

          for (const row of transformed.validRows) {
            const partyName = (row.values["partyName"] ?? "").trim();
            const amountDec = new Decimal(row.values["amount"] || "0");
            if (!partyName || amountDec.lte(0)) {
              skipped += 1;
              continue;
            }
            const partyAccId =
              accountByName.get(partyName.toLowerCase()) ?? accounts[0]?.id;
            const vType = (row.values["voucherType"] || "sales").toLowerCase();
            const counterName = (row.values["counterAccountName"] ?? "")
              .trim()
              .toLowerCase();
            const counterAccId =
              (counterName ? accountByName.get(counterName) : undefined) ??
              (vType === "purchase" || vType === "payment"
                ? purchaseAccId
                : salesAccId);

            if (!partyAccId || !counterAccId || partyAccId === counterAccId) {
              skipped += 1;
              warnings.push(
                `Row ${row.rowNumber}: Could not resolve distinct ledger accounts for "${partyName}".`,
              );
              continue;
            }

            const isDebitParty =
              vType === "sales" ||
              vType === "payment" ||
              vType === "debit_note";
            const amtStr = amountDec.toFixed(2);
            const rawDate = (
              row.values["date"] || gate.scope.period.from
            ).trim();
            const isoDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
              ? rawDate
              : gate.scope.period.from;

            const draft = await createDraftVoucher(tx, {
              companyId: gate.scope.companyId,
              userId: gate.scope.userId,
              voucherType:
                vType === "purchase" ||
                vType === "receipt" ||
                vType === "payment" ||
                vType === "journal" ||
                vType === "contra"
                  ? vType
                  : "sales",
              voucherNumber: row.values["voucherNumber"] || undefined,
              date: isoDate,
              partyName,
              narration:
                row.values["narration"] ||
                `Imported via Universal Importer (${effectiveFilename})`,
              lines: [
                {
                  accountId: partyAccId,
                  debit: isDebitParty ? amtStr : "0.00",
                  credit: isDebitParty ? "0.00" : amtStr,
                },
                {
                  accountId: counterAccId,
                  debit: isDebitParty ? "0.00" : amtStr,
                  credit: isDebitParty ? amtStr : "0.00",
                },
              ],
            });
            await postVoucher(
              tx,
              gate.scope.companyId,
              gate.scope.userId,
              draft.voucher.id,
            );
            createdVoucherIds.push(draft.voucher.id);
            created += 1;
          }
        },
      );
    } else {
      const extResult = await commitExtendedMasterRows({
        scope: gate.scope,
        entityType: input.entityType,
        validRows: transformed.validRows,
        duplicateMode,
        jobId,
        userRole: gate.tenant.role,
        rowResolutions,
        rawRowsByNumber,
        unitConversions: input.unitConversions,
        openingAllocations: input.openingAllocations,
        knownItemKeys: input.knownItemKeys,
      });
      created += extResult.created;
      updated += extResult.updated;
      skipped += extResult.skipped;
      warnings.push(...extResult.warnings);
      createdItemIds.push(...extResult.createdItemIds);
      createdAccountIds.push(...extResult.createdAccountIds);
      commitErrorRows.push(...extResult.errorRows);
    }

    // Stamp importJobId & merge tallyMeta for Undo batch traceability + finalize job
    const finalize = input.finalizeJob !== false;
    await withTenantTx(
      dbSql,
      gate.scope.companyId,
      gate.scope.userId,
      async (tx) => {
        if (createdAccountIds.length > 0) {
          const acctIdsList = sql.join(
            createdAccountIds.map((id) => sql`${id}::uuid`),
            sql`, `,
          );
          await tx.execute(sql`
            UPDATE account SET import_job_id = ${jobId}::uuid
            WHERE company_id = ${gate.scope.companyId}::uuid
              AND id IN (${acctIdsList})
          `);
        }
        if (createdItemIds.length > 0) {
          const itemIdsList = sql.join(
            createdItemIds.map((id) => sql`${id}::uuid`),
            sql`, `,
          );
          await tx.execute(sql`
            UPDATE stock_item SET import_job_id = ${jobId}::uuid
            WHERE company_id = ${gate.scope.companyId}::uuid
              AND id IN (${itemIdsList})
          `);
        }
        if (createdVoucherIds.length > 0) {
          const voucherIdsList = sql.join(
            createdVoucherIds.map((id) => sql`${id}::uuid`),
            sql`, `,
          );
          await tx.execute(sql`
            UPDATE voucher SET import_job_id = ${jobId}::uuid
            WHERE company_id = ${gate.scope.companyId}::uuid
              AND id IN (${voucherIdsList})
          `);
        }

        const [prevRow] = await tx
          .select({ tallyMeta: schema.importJob.tallyMeta })
          .from(schema.importJob)
          .where(eq(schema.importJob.id, jobId))
          .limit(1);

        const prevMeta = (prevRow?.tallyMeta ?? {}) as {
          createdAccountIds?: string[];
          createdItemIds?: string[];
          createdVoucherIds?: string[];
          restoredOpeningBalances?: Array<{
            accountId: string;
            amount: string;
            type: "Dr" | "Cr";
          }>;
          summary?: { created: number; updated: number; skipped: number };
        };

        const mergedCreatedAccounts = [
          ...(prevMeta.createdAccountIds ?? []),
          ...createdAccountIds,
        ];
        const mergedCreatedItems = [
          ...(prevMeta.createdItemIds ?? []),
          ...createdItemIds,
        ];
        const mergedCreatedVouchers = [
          ...(prevMeta.createdVoucherIds ?? []),
          ...createdVoucherIds,
        ];
        const mergedRestoredObs = [
          ...(prevMeta.restoredOpeningBalances ?? []),
          ...restoredOpeningBalances,
        ];
        const mergedSummary = {
          created: (prevMeta.summary?.created ?? 0) + created,
          updated: (prevMeta.summary?.updated ?? 0) + updated,
          skipped: (prevMeta.summary?.skipped ?? 0) + skipped,
        };

        await tx
          .update(schema.importJob)
          .set({
            status: finalize ? "done" : "running",
            stage: finalize ? "completed" : "committing",
            finishedAt: finalize ? new Date() : null,
            importedMasters:
              input.entityType === "vouchers"
                ? "0"
                : String(mergedSummary.created + mergedSummary.updated),
            importedVouchers:
              input.entityType === "vouchers"
                ? String(mergedSummary.created)
                : "0",
            tallyMeta: {
              entityType: input.entityType,
              createdAccountIds: mergedCreatedAccounts,
              createdItemIds: mergedCreatedItems,
              createdVoucherIds: mergedCreatedVouchers,
              restoredOpeningBalances: mergedRestoredObs,
              summary: mergedSummary,
            },
            updatedAt: new Date(),
          })
          .where(eq(schema.importJob.id, jobId));

        if (finalize) {
          await tx.insert(schema.auditLog).values({
            companyId: gate.scope.companyId,
            userId: gate.scope.userId,
            action: "IMPORT_BATCH_COMMITTED",
            entityType: "import_job",
            entityId: jobId,
            changes: {
              entityType: input.entityType,
              filename: effectiveFilename,
              ...mergedSummary,
            },
          });
        }
      },
    );

    return {
      ok: true,
      data: {
        jobId,
        created,
        updated,
        skipped,
        warnings,
        errorRows: [
          ...transformed.invalidRows.map((inv) => ({
            rowNumber: inv.rowNumber,
            values: rawRows[inv.rowNumber - 2] ?? [],
            errors: inv.errors,
          })),
          ...commitErrorRows,
        ],
      },
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Could not commit imported rows.",
    };
  }
}

export async function commitSpreadsheetImportAction(input: {
  content: string;
  filename: string;
  templateKind: ImportTemplateKind;
}): Promise<
  ActionResult<{
    jobId: string;
    created: number;
    updated: number;
    skipped: number;
    warnings: string[];
    errorRows: Array<{ rowNumber: number; values: string[]; errors: string[] }>;
  }>
> {
  const readRes = UniversalFileReader.read(input.content, {
    filename: input.filename,
  });
  const mapped = FieldMappingEngine.autoMapColumns({
    entityType: input.templateKind,
    headers: readRes.headers,
    sampleRows: readRes.sampleRows,
  });
  return commitUniversalImportAction({
    entityType: input.templateKind,
    filename: input.filename,
    text: input.content,
    columnMap: mapped.columnMap,
    duplicateMode: "update",
  });
}
