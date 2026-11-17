import Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import { createSql, withTenantTx, ensureCompanyMasters } from "@indisoftpro/db";
import type { ReportScope } from "@indisoftpro/contracts";
import type { TaxRateRow } from "@indisoftpro/tax";
import { loadTaxRates } from "./rates";
import {
  generateGstr1PortalJson,
  generateGstr3bPortalJson,
} from "./portal-json";

export * from "./einvoice";
export * from "./eway";
export * from "./einvoice-schema";
export * from "./gsp-adapter";
export * from "./portal-json";

const client = createSql();

export type TaxRateRecord = TaxRateRow & {
  effectiveFrom: string;
  sourceUrl: string | null;
};

export type GstSettings = {
  einvoiceApplicable: boolean;
  einvoiceThreshold: string | null;
  ewayApplicable: boolean;
  ewayThreshold: string | null;
  thresholdSource: string | null;
};

export type RateRow = {
  rate: string;
  taxable: string;
  cgst: string;
  sgst: string;
  igst: string;
  cess: string;
};

export type HsnRow = {
  hsnSac: string;
  rate: string;
  taxable: string;
  cgst: string;
  sgst: string;
  igst: string;
  cess: string;
};

export type InvoiceRow = {
  voucherId: string;
  voucherNumber: string;
  date: string;
  partyName: string | null;
  grandTotal: string;
  status:
    "not_required" | "ready" | "generated" | "cancelled" | "failed" | null;
  irn: string | null;
  provider: "mock" | "nic" | null;
};

export type GstSummary = {
  from: string;
  to: string;
  outward: RateRow[];
  inward: RateRow[];
  creditNotes: RateRow[];
  debitNotes: RateRow[];
  hsn: HsnRow[];
  b2b: { count: number; taxable: string; tax: string };
  b2c: { count: number; taxable: string; tax: string };
  net: {
    cgst: string;
    sgst: string;
    igst: string;
    cess: string;
    payable: string;
  };
  hasUnverifiedRates: boolean;
  unresolved: string[];
};

type SettingsRow = {
  einvoice_applicable: boolean;
  einvoice_threshold: string | null;
  eway_applicable: boolean;
  eway_threshold: string | null;
  threshold_source: string | null;
};

export function createGstService() {
  async function ensureRates(scope: ReportScope): Promise<void> {
    try {
      await ensureCompanyMasters(scope.companyId, { userId: scope.userId });
    } catch (err) {
      console.error("[ensureRates] ensureCompanyMasters failed:", err);
    }
  }

  return {
    ensureRates,

    async listRates(scope: ReportScope): Promise<TaxRateRecord[]> {
      await ensureRates(scope);
      return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
        const rows = (await tx.execute<{
          id: string;
          label: string;
          rate: string;
          cess: string;
          hsn_sac: string | null;
          verified: boolean;
          dev_placeholder: boolean;
          is_reverse_charge: boolean;
          is_active: boolean;
          effective_from: string;
          source_url: string | null;
        }>(sql`
          SELECT id, label, rate::text, cess::text, hsn_sac, verified,
                 dev_placeholder, is_reverse_charge, is_active,
                 effective_from::text, source_url
          FROM tax_rate
          WHERE company_id = ${scope.companyId}::uuid
          ORDER BY rate, label`)) as Array<{
          id: string;
          label: string;
          rate: string;
          cess: string;
          hsn_sac: string | null;
          verified: boolean;
          dev_placeholder: boolean;
          is_reverse_charge: boolean;
          is_active: boolean;
          effective_from: string;
          source_url: string | null;
        }>;
        return rows.map((row) => ({
          id: row.id,
          label: row.label,
          rate: row.rate,
          cess: row.cess,
          hsnSac: row.hsn_sac,
          verified: row.verified,
          devPlaceholder: row.dev_placeholder,
          isReverseCharge: row.is_reverse_charge,
          isActive: row.is_active,
          effectiveFrom: row.effective_from,
          sourceUrl: row.source_url,
        }));
      });
    },

    async markVerified(
      scope: ReportScope,
      id: string,
      verified: boolean,
    ): Promise<void> {
      await withTenantTx(client, scope.companyId, scope.userId, (tx) =>
        tx.execute(sql`
          UPDATE tax_rate SET verified = ${verified}, dev_placeholder = false,
                              updated_at = NOW()
          WHERE id = ${id}::uuid AND company_id = ${scope.companyId}::uuid`),
      );
    },

    async addRate(
      scope: ReportScope,
      input: {
        label: string;
        rate: string;
        cess: string;
        hsnSac: string | null;
        sourceUrl: string | null;
        effectiveFrom: string;
      },
    ): Promise<{ id: string }> {
      const rate = new Decimal(input.rate);
      const cess = new Decimal(input.cess || "0");
      if (
        rate.isNegative() ||
        rate.greaterThan(100) ||
        cess.isNegative() ||
        cess.greaterThan(100)
      ) {
        throw new Error("A tax rate must be between 0 and 100.");
      }
      return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
        const rows = (await tx.execute<{ id: string }>(sql`
          INSERT INTO tax_rate (company_id, label, hsn_sac, rate, cess, effective_from,
                                source_url, verified, dev_placeholder)
          VALUES (${scope.companyId}::uuid, ${input.label.slice(0, 80)}, ${input.hsnSac},
                  ${rate.toFixed(2)}, ${cess.toFixed(2)}, ${input.effectiveFrom}::date,
                  ${input.sourceUrl}, false, false)
          RETURNING id`)) as { id: string }[];
        return { id: rows[0]!.id };
      });
    },

    async getSettings(scope: ReportScope): Promise<GstSettings> {
      const rows = await withTenantTx(
        client,
        scope.companyId,
        scope.userId,
        async (tx) =>
          (await tx.execute<SettingsRow>(sql`
          SELECT einvoice_applicable, einvoice_threshold::text, eway_applicable,
                 eway_threshold::text, threshold_source
          FROM gst_settings WHERE company_id = ${scope.companyId}::uuid`)) as SettingsRow[],
      );
      const row = rows[0];
      return {
        einvoiceApplicable: row?.einvoice_applicable ?? false,
        einvoiceThreshold: row?.einvoice_threshold ?? null,
        ewayApplicable: row?.eway_applicable ?? false,
        ewayThreshold: row?.eway_threshold ?? null,
        thresholdSource: row?.threshold_source ?? null,
      };
    },

    async saveSettings(scope: ReportScope, input: GstSettings): Promise<void> {
      await withTenantTx(client, scope.companyId, scope.userId, (tx) =>
        tx.execute(sql`
          INSERT INTO gst_settings (company_id, einvoice_applicable, einvoice_threshold,
                                    eway_applicable, eway_threshold, threshold_source)
          VALUES (${scope.companyId}::uuid, ${input.einvoiceApplicable},
                  ${input.einvoiceThreshold}, ${input.ewayApplicable},
                  ${input.ewayThreshold}, ${input.thresholdSource})
          ON CONFLICT ("company_id") DO UPDATE SET
            einvoice_applicable = EXCLUDED.einvoice_applicable,
            einvoice_threshold = EXCLUDED.einvoice_threshold,
            eway_applicable = EXCLUDED.eway_applicable,
            eway_threshold = EXCLUDED.eway_threshold,
            threshold_source = EXCLUDED.threshold_source,
            updated_at = NOW()`),
      );
    },

    /** Sales invoices with whatever e-invoice state exists, for the queue. */
    async listInvoices(
      scope: ReportScope,
      from: string,
      to: string,
    ): Promise<InvoiceRow[]> {
      return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
        const rows = (await tx.execute<{
          voucher_id: string;
          voucher_number: string;
          date: string;
          party_name: string | null;
          grand_total: string;
          status: InvoiceRow["status"];
          irn: string | null;
          provider: "mock" | "nic" | null;
        }>(sql`
          SELECT d.voucher_id, v.voucher_number, d.document_date::text AS date,
                 d.party_name, d.grand_total::text, e.status, e.irn, e.provider
          FROM gst_document d
          JOIN voucher v ON v.id = d.voucher_id
          LEFT JOIN e_invoice e
            ON e.company_id = d.company_id AND e.voucher_id = d.voucher_id
          WHERE d.company_id = ${scope.companyId}::uuid
            AND d.document_type = 'sales'
            AND d.document_date BETWEEN ${from}::date AND ${to}::date
          ORDER BY d.document_date DESC, v.voucher_number DESC
          LIMIT 200`)) as Array<{
          voucher_id: string;
          voucher_number: string;
          date: string;
          party_name: string | null;
          grand_total: string;
          status: InvoiceRow["status"];
          irn: string | null;
          provider: "mock" | "nic" | null;
        }>;
        return rows.map((row) => ({
          voucherId: row.voucher_id,
          voucherNumber: row.voucher_number,
          date: row.date,
          partyName: row.party_name,
          grandTotal: row.grand_total,
          status: row.status,
          irn: row.irn,
          provider: row.provider,
        }));
      });
    },

    async getSummary(
      scope: ReportScope,
      from: string,
      to: string,
    ): Promise<GstSummary> {
      return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
        const rateRows = async (types: string[]) =>
          (await tx.execute<{
            rate: string;
            taxable: string;
            cgst: string;
            sgst: string;
            igst: string;
            cess: string;
          }>(sql`
            SELECT l.rate::text AS rate,
                   COALESCE(SUM(l.taxable_value), 0)::text AS taxable,
                   COALESCE(SUM(l.cgst), 0)::text AS cgst,
                   COALESCE(SUM(l.sgst), 0)::text AS sgst,
                   COALESCE(SUM(l.igst), 0)::text AS igst,
                   COALESCE(SUM(l.cess), 0)::text AS cess
            FROM gst_document_line l
            JOIN gst_document d ON d.id = l.document_id
            WHERE d.company_id = ${scope.companyId}::uuid
              AND d.document_date BETWEEN ${from}::date AND ${to}::date
              AND d.document_type IN (${sql.join(
                types.map((type) => sql`${type}`),
                sql`, `,
              )})
            GROUP BY l.rate
            ORDER BY l.rate`)) as RateRow[];

        const outward = await rateRows(["sales"]);
        const inward = await rateRows(["purchase"]);
        const creditNotes = await rateRows(["credit_note"]);
        const debitNotes = await rateRows(["debit_note"]);

        const hsn = (await tx.execute<{
          hsn_sac: string | null;
          rate: string;
          taxable: string;
          cgst: string;
          sgst: string;
          igst: string;
          cess: string;
        }>(sql`
          SELECT COALESCE(l.hsn_sac, '—') AS hsn_sac, l.rate::text AS rate,
                 COALESCE(SUM(l.taxable_value), 0)::text AS taxable,
                 COALESCE(SUM(l.cgst), 0)::text AS cgst,
                 COALESCE(SUM(l.sgst), 0)::text AS sgst,
                 COALESCE(SUM(l.igst), 0)::text AS igst,
                 COALESCE(SUM(l.cess), 0)::text AS cess
          FROM gst_document_line l
          JOIN gst_document d ON d.id = l.document_id
          WHERE d.company_id = ${scope.companyId}::uuid
            AND d.document_date BETWEEN ${from}::date AND ${to}::date
            AND d.document_type LIKE '%sales%'
          GROUP BY l.hsn_sac, l.rate
          ORDER BY l.hsn_sac, l.rate`)) as Array<{
          hsn_sac: string | null;
          rate: string;
          taxable: string;
          cgst: string;
          sgst: string;
          igst: string;
          cess: string;
        }>;
        const hsnRows: HsnRow[] = hsn.map((row) => ({
          hsnSac: row.hsn_sac ?? "—",
          rate: row.rate,
          taxable: row.taxable,
          cgst: row.cgst,
          sgst: row.sgst,
          igst: row.igst,
          cess: row.cess,
        }));

        const sections = (await tx.execute<{
          is_b2b: boolean;
          count: string;
          taxable: string;
          tax: string;
          unverified: boolean;
        }>(sql`
          SELECT is_b2b, COUNT(*)::text AS count,
                 COALESCE(SUM(taxable_value), 0)::text AS taxable,
                 COALESCE(SUM(cgst + sgst + igst + cess), 0)::text AS tax,
                 BOOL_OR(has_unverified_rates) AS unverified
          FROM gst_document
          WHERE company_id = ${scope.companyId}::uuid
            AND document_date BETWEEN ${from}::date AND ${to}::date
            AND document_type = 'sales'
          GROUP BY is_b2b`)) as {
          is_b2b: boolean;
          count: string;
          taxable: string;
          tax: string;
          unverified: boolean;
        }[];

        const sumHead = (rows: RateRow[], key: keyof RateRow) =>
          rows.reduce((total, row) => total.plus(row[key]), new Decimal(0));
        const output = {
          cgst: sumHead(outward, "cgst"),
          sgst: sumHead(outward, "sgst"),
          igst: sumHead(outward, "igst"),
          cess: sumHead(outward, "cess"),
        };
        const outputCredit = {
          cgst: sumHead(creditNotes, "cgst"),
          sgst: sumHead(creditNotes, "sgst"),
          igst: sumHead(creditNotes, "igst"),
          cess: sumHead(creditNotes, "cess"),
        };
        const input = {
          cgst: sumHead(inward, "cgst"),
          sgst: sumHead(inward, "sgst"),
          igst: sumHead(inward, "igst"),
          cess: sumHead(inward, "cess"),
        };
        const inputDebit = {
          cgst: sumHead(debitNotes, "cgst"),
          sgst: sumHead(debitNotes, "sgst"),
          igst: sumHead(debitNotes, "igst"),
          cess: sumHead(debitNotes, "cess"),
        };
        const netCgst = output.cgst
          .minus(outputCredit.cgst)
          .minus(input.cgst)
          .plus(inputDebit.cgst);
        const netSgst = output.sgst
          .minus(outputCredit.sgst)
          .minus(input.sgst)
          .plus(inputDebit.sgst);
        const netIgst = output.igst
          .minus(outputCredit.igst)
          .minus(input.igst)
          .plus(inputDebit.igst);
        const netCess = output.cess
          .minus(outputCredit.cess)
          .minus(input.cess)
          .plus(inputDebit.cess);
        const payable = netCgst.plus(netSgst).plus(netIgst).plus(netCess);

        const b2b = sections.find((row) => row.is_b2b);
        const b2c = sections.find((row) => !row.is_b2b);
        return {
          from,
          to,
          outward,
          inward,
          creditNotes,
          debitNotes,
          hsn: hsnRows,
          b2b: {
            count: Number(b2b?.count ?? "0"),
            taxable: new Decimal(b2b?.taxable ?? 0).toFixed(2),
            tax: new Decimal(b2b?.tax ?? 0).toFixed(2),
          },
          b2c: {
            count: Number(b2c?.count ?? "0"),
            taxable: new Decimal(b2c?.taxable ?? 0).toFixed(2),
            tax: new Decimal(b2c?.tax ?? 0).toFixed(2),
          },
          net: {
            cgst: netCgst.toFixed(2),
            sgst: netSgst.toFixed(2),
            igst: netIgst.toFixed(2),
            cess: netCess.toFixed(2),
            payable: payable.toFixed(2),
          },
          hasUnverifiedRates: sections.some((row) => row.unverified),
          unresolved: sections.some((row) => row.unverified)
            ? [
                "Some rates on these documents are dev placeholders. Verify them before filing.",
              ]
            : [],
        };
      });
    },

    async exportGstr1Json(
      scope: ReportScope,
      from: string,
      to: string,
    ) {
      const summary = await this.getSummary(scope, from, to);
      return withTenantTx(client, scope.companyId, scope.userId, (tx) =>
        generateGstr1PortalJson(
          tx as unknown as Parameters<typeof generateGstr1PortalJson>[0],
          scope,
          from,
          to,
          summary,
        ),
      );
    },

    async exportGstr3bJson(
      scope: ReportScope,
      from: string,
      to: string,
    ) {
      const summary = await this.getSummary(scope, from, to);
      return withTenantTx(client, scope.companyId, scope.userId, (tx) =>
        generateGstr3bPortalJson(
          tx as unknown as Parameters<typeof generateGstr3bPortalJson>[0],
          scope,
          from,
          to,
          summary,
        ),
      );
    },

    loadRates: loadTaxRates,
  };
}

export * from "./gstin-lookup";
export * from "./india-compliance";
