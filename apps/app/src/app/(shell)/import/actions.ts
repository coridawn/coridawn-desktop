"use server";

import { and, desc, eq, gte, inArray, lte } from "drizzle-orm";
import { createSql, schema, withTenantTx, withUserTx } from "@indisoftpro/db";
import {
  ExcelCsvImporter,
  exportVouchersToTallyXml,
  getImportTemplateCsv,
  type ImportTemplateKind,
  type NormalizedCsvRow,
} from "@indisoftpro/importers";
import { readGate } from "@/lib/tenant-gate";

const dbSql = createSql();

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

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
      error: err instanceof Error ? err.message : "Could not load recent imports.",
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
      error: err instanceof Error ? err.message : "Could not parse spreadsheet CSV.",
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

        const companyName = co?.tradeName || co?.legalName || "Indisoftpro Company";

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
      error: err instanceof Error ? err.message : "Could not export Tally DayBook XML.",
    };
  }
}
