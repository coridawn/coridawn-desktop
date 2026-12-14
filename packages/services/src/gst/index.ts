import Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import {
  D,
  ensureMoneyDecimalConfig,
  formatMoney,
} from "@coridawn/contracts/money";
import {
  createSql,
  recordAuditLogInTx,
  withTenantTx,
  ensureCompanyMasters,
} from "@coridawn/db";
import type { ReportScope } from "@coridawn/contracts";
import type { TaxRateRow } from "@coridawn/tax";
import { loadTaxRates } from "./rates";
import {
  generateGstr1PortalJson,
  generateGstr3bPortalJson,
} from "./portal-json";
import { isGstinApiConfigured } from "./gstinapi-client";
import { encryptTenantSecret } from "./statutory-verification";

ensureMoneyDecimalConfig();

export * from "./einvoice";
export * from "./eway";
export * from "./einvoice-schema";
export * from "./gsp-adapter";
export * from "./portal-json";
export * from "./public-lookups";
export * from "./gstinapi-client";
export * from "./statutory-verification";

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
  irpUsername?: string | null;
  irpPasswordSet?: boolean;
  irpGstin?: string | null;
  ewayUsername?: string | null;
  ewayPasswordSet?: boolean;
  sandboxMode?: "auto" | "sandbox" | "mock";
  sandboxPlatformConfigured?: boolean;
  tdsDeductorTan?: string | null;
  tcsCollectorPan?: string | null;
  rcmItcRecognition?: "on_payment" | "on_posting";
  aatoBand?: "below_5cr" | "5cr_to_10cr" | "10cr_and_above";
  gstr9FilingDate?: string | null;
};

export type SaveGstSettingsInput = GstSettings & {
  irpPassword?: string | null;
  ewayPassword?: string | null;
  clearIrpPassword?: boolean;
  clearEwayPassword?: boolean;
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
  irp_username: string | null;
  irp_password_enc: string | null;
  irp_gstin: string | null;
  eway_username: string | null;
  eway_password_enc: string | null;
  sandbox_mode: string | null;
  tds_deductor_tan?: string | null;
  tcs_collector_pan?: string | null;
  rcm_itc_recognition?: string | null;
  aato_band?: string | null;
  gstr9_filing_date?: string | null;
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
                  ${formatMoney(rate)}, ${formatMoney(cess)}, ${input.effectiveFrom}::date,
                  ${input.sourceUrl}, false, false)
          RETURNING id`)) as { id: string }[];
        return { id: rows[0]!.id };
      });
    },

    async updateRate(
      scope: ReportScope,
      id: string,
      input: {
        label?: string;
        hsnSac?: string | null;
        rate?: string;
        cess?: string;
        effectiveFrom?: string;
        sourceUrl?: string | null;
        isReverseCharge?: boolean;
        isActive?: boolean;
      },
    ): Promise<void> {
      const nextRate =
        input.rate !== undefined ? new Decimal(input.rate) : null;
      const nextCess =
        input.cess !== undefined ? new Decimal(input.cess || "0") : null;
      if (nextRate && (nextRate.isNegative() || nextRate.greaterThan(100))) {
        throw new Error("A tax rate must be between 0 and 100.");
      }
      if (nextCess && (nextCess.isNegative() || nextCess.greaterThan(100))) {
        throw new Error("Cess rate must be between 0 and 100.");
      }
      await withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
        const [locked] = (await tx.execute<{ id: string }>(sql`
          SELECT id::text FROM tax_rate
          WHERE id = ${id}::uuid AND company_id = ${scope.companyId}::uuid
          FOR UPDATE
        `)) as { id: string }[];
        if (!locked) throw new Error("GST tax rate not found.");

        await tx.execute(sql`
          UPDATE tax_rate
          SET
            label = ${input.label !== undefined ? input.label.trim().slice(0, 80) : sql`label`},
            hsn_sac = ${input.hsnSac !== undefined ? input.hsnSac?.trim() || null : sql`hsn_sac`},
            rate = ${nextRate ? sql`${formatMoney(nextRate)}::numeric` : sql`rate`},
            cess = ${nextCess ? sql`${formatMoney(nextCess)}::numeric` : sql`cess`},
            effective_from = ${input.effectiveFrom ? sql`${input.effectiveFrom}::date` : sql`effective_from`},
            source_url = ${input.sourceUrl !== undefined ? input.sourceUrl?.trim() || null : sql`source_url`},
            is_reverse_charge = ${input.isReverseCharge !== undefined ? input.isReverseCharge : sql`is_reverse_charge`},
            is_active = ${input.isActive !== undefined ? input.isActive : sql`is_active`},
            updated_at = NOW()
          WHERE id = ${id}::uuid AND company_id = ${scope.companyId}::uuid
        `);
      });
    },

    async deleteRate(
      scope: ReportScope,
      id: string,
    ): Promise<{ blocked: true; reason: string } | { blocked: false }> {
      return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
        const [locked] = (await tx.execute<{
          id: string;
          label: string;
          rate: string;
          cess: string;
          hsn_sac: string | null;
        }>(sql`
          SELECT id::text, label, rate::text, cess::text, hsn_sac
          FROM tax_rate
          WHERE id = ${id}::uuid AND company_id = ${scope.companyId}::uuid
          FOR UPDATE
        `)) as Array<{
          id: string;
          label: string;
          rate: string;
          cess: string;
          hsn_sac: string | null;
        }>;
        if (!locked) return { blocked: false };

        const [sibling] = (await tx.execute<{ has_other: boolean }>(sql`
          SELECT EXISTS (
            SELECT 1 FROM tax_rate
            WHERE company_id = ${scope.companyId}::uuid
              AND id <> ${id}::uuid
              AND rate = ${locked.rate}::numeric
              AND COALESCE(cess, 0) = COALESCE(${locked.cess}::numeric, 0)
              AND is_active = true
          ) AS has_other
        `)) as { has_other: boolean }[];

        const [usage] = (await tx.execute<{ is_used: boolean }>(sql`
          SELECT (
            ${
              locked.hsn_sac
                ? sql`EXISTS (
                    SELECT 1 FROM gst_document_line
                    WHERE company_id = ${scope.companyId}::uuid
                      AND rate = ${locked.rate}::numeric
                      AND hsn_sac = ${locked.hsn_sac}
                  ) OR EXISTS (
                    SELECT 1 FROM stock_item
                    WHERE company_id = ${scope.companyId}::uuid
                      AND gst_rate = ${locked.rate}::numeric
                      AND hsn_sac = ${locked.hsn_sac}
                  )`
                : sql`false`
            }
            OR (
              NOT ${Boolean(sibling?.has_other)}
              AND (
                EXISTS (
                  SELECT 1 FROM gst_document_line
                  WHERE company_id = ${scope.companyId}::uuid
                    AND rate = ${locked.rate}::numeric
                )
                OR EXISTS (
                  SELECT 1 FROM voucher_tax_line
                  WHERE company_id = ${scope.companyId}::uuid
                    AND rate = ${locked.rate}::numeric
                )
                OR EXISTS (
                  SELECT 1 FROM voucher_stock_line
                  WHERE company_id = ${scope.companyId}::uuid
                    AND gst_rate = ${locked.rate}::numeric
                )
                OR EXISTS (
                  SELECT 1 FROM stock_item
                  WHERE company_id = ${scope.companyId}::uuid
                    AND gst_rate = ${locked.rate}::numeric
                )
              )
            )
          ) AS is_used
        `)) as { is_used: boolean }[];

        if (usage?.is_used) {
          return {
            blocked: true,
            reason:
              "GST documents, vouchers, or stock items still use this tax rate.",
          };
        }

        await tx.execute(sql`
          DELETE FROM tax_rate
          WHERE id = ${id}::uuid AND company_id = ${scope.companyId}::uuid
        `);
        await recordAuditLogInTx(tx, {
          companyId: scope.companyId,
          userId: scope.userId,
          action: "delete",
          entityType: "tax_rate",
          entityId: id,
          changes: { before: { label: locked.label, rate: locked.rate } },
        });
        return { blocked: false };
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
                 eway_threshold::text, threshold_source,
                 tds_deductor_tan, tcs_collector_pan,
                 COALESCE(rcm_itc_recognition, 'on_payment') AS rcm_itc_recognition,
                 COALESCE(aato_band, 'below_5cr') AS aato_band,
                 gstr9_filing_date::text AS gstr9_filing_date
          FROM gst_settings WHERE company_id = ${scope.companyId}::uuid`)) as SettingsRow[],
      );
      const row = rows[0];
      return {
        einvoiceApplicable: row?.einvoice_applicable ?? false,
        einvoiceThreshold: row?.einvoice_threshold ?? null,
        ewayApplicable: row?.eway_applicable ?? false,
        ewayThreshold: row?.eway_threshold ?? null,
        thresholdSource: row?.threshold_source ?? null,
        tdsDeductorTan: row?.tds_deductor_tan ?? null,
        tcsCollectorPan: row?.tcs_collector_pan ?? null,
        rcmItcRecognition:
          row?.rcm_itc_recognition === "on_posting"
            ? "on_posting"
            : "on_payment",
        aatoBand:
          row?.aato_band === "10cr_and_above" ||
          row?.aato_band === "5cr_to_10cr"
            ? row.aato_band
            : "below_5cr",
        gstr9FilingDate: row?.gstr9_filing_date ?? null,
      };
    },

    async getSettingsWithGsp(scope: ReportScope): Promise<GstSettings> {
      const rows = await withTenantTx(
        client,
        scope.companyId,
        scope.userId,
        async (tx) =>
          (await tx.execute<SettingsRow>(sql`
          SELECT einvoice_applicable, einvoice_threshold::text, eway_applicable,
                 eway_threshold::text, threshold_source,
                 irp_username, irp_password_enc, irp_gstin,
                 eway_username, eway_password_enc, sandbox_mode,
                 tds_deductor_tan, tcs_collector_pan,
                 COALESCE(rcm_itc_recognition, 'on_payment') AS rcm_itc_recognition,
                 COALESCE(aato_band, 'below_5cr') AS aato_band,
                 gstr9_filing_date::text AS gstr9_filing_date
          FROM gst_settings WHERE company_id = ${scope.companyId}::uuid`)) as SettingsRow[],
      );
      const row = rows[0];
      const modeRaw = (row?.sandbox_mode ?? "auto").toLowerCase();
      const sandboxMode: "auto" | "sandbox" | "mock" =
        modeRaw === "sandbox" || modeRaw === "mock" ? modeRaw : "auto";
      return {
        einvoiceApplicable: row?.einvoice_applicable ?? false,
        einvoiceThreshold: row?.einvoice_threshold ?? null,
        ewayApplicable: row?.eway_applicable ?? false,
        ewayThreshold: row?.eway_threshold ?? null,
        thresholdSource: row?.threshold_source ?? null,
        irpUsername: row?.irp_username ?? null,
        irpPasswordSet: Boolean(row?.irp_password_enc),
        irpGstin: row?.irp_gstin ?? null,
        ewayUsername: row?.eway_username ?? null,
        ewayPasswordSet: Boolean(row?.eway_password_enc),
        sandboxMode,
        sandboxPlatformConfigured: isGstinApiConfigured(),
        tdsDeductorTan: row?.tds_deductor_tan ?? null,
        tcsCollectorPan: row?.tcs_collector_pan ?? null,
        rcmItcRecognition:
          row?.rcm_itc_recognition === "on_posting"
            ? "on_posting"
            : "on_payment",
        aatoBand:
          row?.aato_band === "10cr_and_above" ||
          row?.aato_band === "5cr_to_10cr"
            ? row.aato_band
            : "below_5cr",
        gstr9FilingDate: row?.gstr9_filing_date ?? null,
      };
    },

    async saveSettings(
      scope: ReportScope,
      input: SaveGstSettingsInput,
    ): Promise<void> {
      const irpEnc = input.irpPassword?.trim()
        ? encryptTenantSecret(input.irpPassword.trim())
        : null;
      const ewayEnc = input.ewayPassword?.trim()
        ? encryptTenantSecret(input.ewayPassword.trim())
        : null;
      const sandboxMode =
        input.sandboxMode === "sandbox" || input.sandboxMode === "mock"
          ? input.sandboxMode
          : "auto";
      const irpGstin = input.irpGstin?.trim()
        ? input.irpGstin.trim().toUpperCase()
        : null;
      const irpUsername = input.irpUsername?.trim() || null;
      const ewayUsername = input.ewayUsername?.trim() || null;

      const tdsDeductorTan =
        input.tdsDeductorTan !== undefined
          ? input.tdsDeductorTan?.trim().toUpperCase() || null
          : undefined;
      if (tdsDeductorTan && !/^[A-Z]{4}[0-9]{5}[A-Z]$/.test(tdsDeductorTan)) {
        throw new Error(
          "TDS Deductor TAN must follow the 10-character AAAA99999A format.",
        );
      }

      const tcsCollectorPan =
        input.tcsCollectorPan !== undefined
          ? input.tcsCollectorPan?.trim().toUpperCase() || null
          : undefined;
      if (tcsCollectorPan && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(tcsCollectorPan)) {
        throw new Error(
          "TCS Collector PAN must follow the 10-character AAAAA9999A format.",
        );
      }

      const rcmItcRecognition =
        input.rcmItcRecognition === "on_posting" ? "on_posting" : "on_payment";
      const aatoBand =
        input.aatoBand === "10cr_and_above" || input.aatoBand === "5cr_to_10cr"
          ? input.aatoBand
          : input.aatoBand === "below_5cr"
            ? "below_5cr"
            : undefined;
      const gstr9FilingDate =
        input.gstr9FilingDate !== undefined
          ? input.gstr9FilingDate?.trim() || null
          : undefined;

      await withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
        await tx.execute(sql`
          INSERT INTO gst_settings (
            company_id, einvoice_applicable, einvoice_threshold,
            eway_applicable, eway_threshold, threshold_source,
            irp_username, irp_password_enc, irp_gstin,
            eway_username, eway_password_enc, sandbox_mode,
            tds_deductor_tan, tcs_collector_pan,
            rcm_itc_recognition, aato_band, gstr9_filing_date
          )
          VALUES (
            ${scope.companyId}::uuid, ${input.einvoiceApplicable},
            ${input.einvoiceThreshold}, ${input.ewayApplicable},
            ${input.ewayThreshold}, ${input.thresholdSource},
            ${irpUsername}, ${irpEnc}, ${irpGstin},
            ${ewayUsername}, ${ewayEnc}, ${sandboxMode},
            ${tdsDeductorTan ?? null}, ${tcsCollectorPan ?? null},
            ${input.rcmItcRecognition !== undefined ? rcmItcRecognition : "on_payment"},
            ${aatoBand ?? "below_5cr"},
            ${gstr9FilingDate ? sql`${gstr9FilingDate}::date` : sql`NULL`}
          )
          ON CONFLICT ("company_id") DO UPDATE SET
            einvoice_applicable = EXCLUDED.einvoice_applicable,
            einvoice_threshold = EXCLUDED.einvoice_threshold,
            eway_applicable = EXCLUDED.eway_applicable,
            eway_threshold = EXCLUDED.eway_threshold,
            threshold_source = EXCLUDED.threshold_source,
            irp_username = COALESCE(${irpUsername}, gst_settings.irp_username),
            irp_gstin = COALESCE(${irpGstin}, gst_settings.irp_gstin),
            eway_username = COALESCE(${ewayUsername}, gst_settings.eway_username),
            sandbox_mode = ${sandboxMode},
            rcm_itc_recognition = ${
              input.rcmItcRecognition !== undefined
                ? sql`${rcmItcRecognition}`
                : sql`gst_settings.rcm_itc_recognition`
            },
            aato_band = ${
              aatoBand !== undefined
                ? sql`${aatoBand}`
                : sql`gst_settings.aato_band`
            },
            gstr9_filing_date = ${
              gstr9FilingDate !== undefined
                ? gstr9FilingDate
                  ? sql`${gstr9FilingDate}::date`
                  : sql`NULL`
                : sql`gst_settings.gstr9_filing_date`
            },
            tds_deductor_tan = ${
              tdsDeductorTan !== undefined
                ? sql`${tdsDeductorTan}`
                : sql`gst_settings.tds_deductor_tan`
            },
            tcs_collector_pan = ${
              tcsCollectorPan !== undefined
                ? sql`${tcsCollectorPan}`
                : sql`gst_settings.tcs_collector_pan`
            },
            irp_password_enc = CASE
              WHEN ${Boolean(input.clearIrpPassword)} THEN NULL
              WHEN ${irpEnc !== null} THEN ${irpEnc}
              ELSE gst_settings.irp_password_enc
            END,
            eway_password_enc = CASE
              WHEN ${Boolean(input.clearEwayPassword)} THEN NULL
              WHEN ${ewayEnc !== null} THEN ${ewayEnc}
              ELSE gst_settings.eway_password_enc
            END,
            updated_at = NOW()`);

        await recordAuditLogInTx(tx, {
          companyId: scope.companyId,
          userId: scope.userId,
          action: "gst_settings.update",
          entityType: "gst_settings",
          entityId: scope.companyId,
          changes: {
            einvoiceApplicable: input.einvoiceApplicable,
            ewayApplicable: input.ewayApplicable,
            sandboxMode,
            irpUsernameUpdated: Boolean(irpUsername),
            irpPasswordUpdated: Boolean(irpEnc || input.clearIrpPassword),
            ewayPasswordUpdated: Boolean(ewayEnc || input.clearEwayPassword),
          },
        });
      });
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
          JOIN voucher v ON v.id = d.voucher_id AND v.company_id = d.company_id
          LEFT JOIN e_invoice e
            ON e.company_id = d.company_id AND e.voucher_id = d.voucher_id
          WHERE d.company_id = ${scope.companyId}::uuid
            AND d.status = 'active'
            AND d.document_type = 'sales'
            AND d.document_date BETWEEN ${from}::date AND ${to}::date
            AND v.status = 'posted'
            AND v.is_cancelled = false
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
            JOIN gst_document d ON d.id = l.document_id AND d.company_id = l.company_id
            JOIN voucher v ON v.id = d.voucher_id AND v.company_id = d.company_id
            WHERE d.company_id = ${scope.companyId}::uuid
              AND d.status = 'active'
              AND d.document_date BETWEEN ${from}::date AND ${to}::date
              AND v.status = 'posted'
              AND v.is_cancelled = false
              AND COALESCE(v.is_optional, false) = false
              AND COALESCE(v.is_post_dated, false) = false
              AND COALESCE(d.gst_treatment, 'gst_adjusted') <> 'commercial_only'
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
                 COALESCE(SUM(CASE WHEN d.document_type = 'credit_note' THEN -l.taxable_value ELSE l.taxable_value END), 0)::text AS taxable,
                 COALESCE(SUM(CASE WHEN d.document_type = 'credit_note' THEN -l.cgst ELSE l.cgst END), 0)::text AS cgst,
                 COALESCE(SUM(CASE WHEN d.document_type = 'credit_note' THEN -l.sgst ELSE l.sgst END), 0)::text AS sgst,
                 COALESCE(SUM(CASE WHEN d.document_type = 'credit_note' THEN -l.igst ELSE l.igst END), 0)::text AS igst,
                 COALESCE(SUM(CASE WHEN d.document_type = 'credit_note' THEN -l.cess ELSE l.cess END), 0)::text AS cess
          FROM gst_document_line l
          JOIN gst_document d ON d.id = l.document_id AND d.company_id = l.company_id
          JOIN voucher v ON v.id = d.voucher_id AND v.company_id = d.company_id
          WHERE d.company_id = ${scope.companyId}::uuid
            AND d.status = 'active'
            AND d.document_date BETWEEN ${from}::date AND ${to}::date
            AND v.status = 'posted'
            AND v.is_cancelled = false
            AND COALESCE(v.is_optional, false) = false
            AND COALESCE(v.is_post_dated, false) = false
            AND COALESCE(d.gst_treatment, 'gst_adjusted') <> 'commercial_only'
            AND (
              d.document_type IN ('sales', 'credit_note')
              OR (
                d.document_type = 'debit_note'
                AND EXISTS (
                  SELECT 1 FROM voucher_line vl JOIN account a ON a.id = vl.account_id
                  WHERE vl.voucher_id = v.id AND vl.is_party = true AND a.party_type = 'debtor'
                )
              )
            )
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
          SELECT d.is_b2b, COUNT(*)::text AS count,
                 COALESCE(SUM(d.taxable_value), 0)::text AS taxable,
                 COALESCE(SUM(d.cgst + d.sgst + d.igst + d.cess), 0)::text AS tax,
                 BOOL_OR(d.has_unverified_rates) AS unverified
          FROM gst_document d
          JOIN voucher v ON v.id = d.voucher_id AND v.company_id = d.company_id
          WHERE d.company_id = ${scope.companyId}::uuid
            AND d.status = 'active'
            AND d.document_date BETWEEN ${from}::date AND ${to}::date
            AND d.document_type = 'sales'
            AND v.status = 'posted'
            AND v.is_cancelled = false
            AND COALESCE(v.is_optional, false) = false
            AND COALESCE(v.is_post_dated, false) = false
            AND COALESCE(d.gst_treatment, 'gst_adjusted') <> 'commercial_only'
          GROUP BY d.is_b2b`)) as {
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
            count: parseInt(b2b?.count ?? "0", 10) || 0,
            taxable: formatMoney(D(b2b?.taxable ?? 0)),
            tax: formatMoney(D(b2b?.tax ?? 0)),
          },
          b2c: {
            count: parseInt(b2c?.count ?? "0", 10) || 0,
            taxable: formatMoney(D(b2c?.taxable ?? 0)),
            tax: formatMoney(D(b2c?.tax ?? 0)),
          },
          net: {
            cgst: formatMoney(netCgst),
            sgst: formatMoney(netSgst),
            igst: formatMoney(netIgst),
            cess: formatMoney(netCess),
            payable: formatMoney(payable),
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

    async exportGstr1Json(scope: ReportScope, from: string, to: string) {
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

    async exportGstr3bJson(scope: ReportScope, from: string, to: string) {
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
