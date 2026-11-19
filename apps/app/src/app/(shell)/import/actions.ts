"use server";

import { and, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { createSql, schema, withTenantTx, withUserTx } from "@indisoftpro/db";
import { assignQuarantinedRowGroup, reverseVoucher } from "@indisoftpro/kernel";
import {
  ExcelCsvImporter,
  exportVouchersToTallyXml,
  getImportTemplateCsv,
  type ImportTemplateKind,
  type NormalizedCsvRow,
} from "@indisoftpro/importers";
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
        .where(eq(schema.importJob.userId, gate.scope.userId))
        .orderBy(desc(schema.importJob.createdAt))
        .limit(10),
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
  kind: ImportTemplateKind,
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
          co?.tradeName || co?.legalName || "Indisoftpro Company";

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
            removedAccounts: removedAccountsRes.length,
            removedItems: removedItemsRes.length,
          },
        });

        return {
          reversedVouchers,
          deletedDrafts,
          removedAccounts: removedAccountsRes.length,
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
