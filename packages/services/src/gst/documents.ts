import { sql, type SQL } from "drizzle-orm";
import {
  D,
  ensureMoneyDecimalConfig,
  formatMoney,
} from "@coridawn/contracts/money";
import type {
  GstSupplyType,
  OriginalInvoiceLink,
  ReportScope,
  TaxResult,
} from "@coridawn/contracts";

export type Queryable = { execute: (query: SQL) => Promise<unknown> };

ensureMoneyDecimalConfig();

export type GstDocumentInput = {
  voucherId: string;
  documentType: "sales" | "purchase" | "credit_note" | "debit_note";
  date: string;
  partyAccountId: string | null;
  isTaxInclusive: boolean;
  isInterState?: boolean;
  supplyType?: GstSupplyType;
  placeOfSupplyStateCode?: string | null;
  isReverseCharge?: boolean;
  gstTreatment?: "gst_adjusted" | "commercial_only";
  noteReasonCode?: string | null;
  originalInvoiceLinks?: readonly OriginalInvoiceLink[];
  recipientMustReverseItc?: boolean;
  partyNameOverride?: string | null;
  partyGstinOverride?: string | null;
  partyStateCodeOverride?: string | null;
  items: Array<{
    key: string;
    stockItemId: string | null;
    quantity: string;
    hsnSac?: string | null;
    itcEligibility?: string | null;
  }>;
  tax: TaxResult;
};

/**
 * Writes the GST view of a posted voucher. The amounts are copied from the
 * TaxResult the kernel posted, never recomputed here, so the summary and the
 * ledger cannot disagree.
 */
export async function recordGstDocument(
  db: Queryable,
  scope: ReportScope,
  input: GstDocumentInput,
): Promise<void> {
  const partyRows = input.partyAccountId
    ? ((await db.execute(sql`
        SELECT name, gstin, state_code FROM account
        WHERE company_id = ${scope.companyId}::uuid AND id = ${input.partyAccountId}::uuid
        LIMIT 1`)) as {
        name: string;
        gstin: string | null;
        state_code: string | null;
      }[])
    : [];
  const party =
    partyRows[0] ??
    (input.partyNameOverride ||
    input.partyGstinOverride ||
    input.partyStateCodeOverride
      ? {
          name: input.partyNameOverride ?? "Branch Transfer",
          gstin: input.partyGstinOverride ?? null,
          state_code: input.partyStateCodeOverride ?? null,
        }
      : null);

  const itemIds = input.items
    .map((item) => item.stockItemId)
    .filter((id): id is string => Boolean(id));
  const itemMetaById = new Map<
    string,
    {
      hsnSac: string | null;
      itcEligibility: string | null;
      baseUnit: string | null;
    }
  >();
  if (itemIds.length > 0) {
    const rows = (await db.execute(sql`
      SELECT id, hsn_sac, itc_eligibility, base_unit FROM stock_item
      WHERE company_id = ${scope.companyId}::uuid AND id IN (${sql.join(
        itemIds.map((id) => sql`${id}::uuid`),
        sql`, `,
      )})`)) as {
      id: string;
      hsn_sac: string | null;
      itc_eligibility: string | null;
      base_unit: string | null;
    }[];
    for (const row of rows) {
      itemMetaById.set(row.id, {
        hsnSac: row.hsn_sac,
        itcEligibility: row.itc_eligibility,
        baseUnit: row.base_unit,
      });
    }
  }

  const supplyType: GstSupplyType =
    input.supplyType ?? input.tax.supplyType ?? "regular";
  const interState =
    input.isInterState ??
    input.tax.isInterState ??
    (supplyType === "export_wp" ||
      supplyType === "export_wop" ||
      supplyType === "sez_wp" ||
      supplyType === "sez_wop" ||
      !D(input.tax.igst || "0").isZero());
  const posStateCode =
    input.placeOfSupplyStateCode ??
    party?.state_code ??
    (party?.gstin && party.gstin.length >= 2 ? party.gstin.slice(0, 2) : null);
  const isReverseCharge = Boolean(
    input.isReverseCharge ?? input.tax.isReverseCharge,
  );
  const isInward =
    input.documentType === "purchase" || input.documentType === "debit_note";

  let blockedCgst = D(0);
  let blockedSgst = D(0);
  let blockedIgst = D(0);
  let blockedCess = D(0);

  const lineRows = input.tax.lines.map((line, position) => {
    const item = input.items.find((entry) => entry.key === line.lineId);
    const meta = item?.stockItemId ? itemMetaById.get(item.stockItemId) : null;
    const hsn = meta?.hsnSac ?? item?.hsnSac ?? null;
    const rawItc = item?.itcEligibility ?? meta?.itcEligibility ?? "eligible";
    const itcEligibility = isInward
      ? rawItc === "ineligible" || rawItc === "blocked" || rawItc === "none"
        ? "ineligible"
        : rawItc
      : "eligible";
    if (
      isInward &&
      (itcEligibility === "ineligible" || itcEligibility === "ineligible_17_5")
    ) {
      blockedCgst = blockedCgst.plus(line.cgst || "0");
      blockedSgst = blockedSgst.plus(line.sgst || "0");
      blockedIgst = blockedIgst.plus(line.igst || "0");
      blockedCess = blockedCess.plus(line.cess || "0");
    }
    return {
      position,
      hsn,
      ratePercent: line.ratePercent,
      quantity: item?.quantity ?? null,
      taxableValue: line.taxableValue,
      cgst: line.cgst,
      sgst: line.sgst,
      igst: line.igst,
      cess: line.cess,
      itcEligibility,
      unitSymbol: meta?.baseUnit ?? null,
    };
  });

  const gstTreatment = input.gstTreatment ?? "gst_adjusted";
  const zeroOutTaxForCommercialOnly =
    input.documentType === "credit_note" && gstTreatment === "commercial_only";

  const created = (await db.execute(sql`
    INSERT INTO gst_document (
      company_id, voucher_id, document_type, document_date, party_name, party_gstin,
      party_state_code, place_of_supply, is_b2b, is_reverse_charge,
      supply_type, place_of_supply_state_code,
      gst_treatment, note_reason_code, original_invoice_links, recipient_must_reverse_itc,
      taxable_value, cgst, sgst, igst, cess,
      blocked_itc_cgst, blocked_itc_sgst, blocked_itc_igst, blocked_itc_cess,
      grand_total, has_unverified_rates
    ) VALUES (
      ${scope.companyId}::uuid, ${input.voucherId}::uuid, ${input.documentType},
      ${input.date}::date, ${party?.name ?? null}, ${party?.gstin ?? null},
      ${party?.state_code ?? null}, ${interState ? "inter_state" : "intra_state"},
      ${Boolean(party?.gstin)}, ${isReverseCharge},
      ${supplyType}, ${posStateCode},
      ${gstTreatment},
      ${input.noteReasonCode ?? null},
      ${JSON.stringify(input.originalInvoiceLinks ?? [])}::jsonb,
      ${Boolean(input.recipientMustReverseItc)},
      ${input.tax.taxableValue},
      ${zeroOutTaxForCommercialOnly ? "0.00" : input.tax.cgst},
      ${zeroOutTaxForCommercialOnly ? "0.00" : input.tax.sgst},
      ${zeroOutTaxForCommercialOnly ? "0.00" : input.tax.igst},
      ${zeroOutTaxForCommercialOnly ? "0.00" : input.tax.cess},
      ${formatMoney(blockedCgst)}, ${formatMoney(blockedSgst)},
      ${formatMoney(blockedIgst)}, ${formatMoney(blockedCess)},
      ${input.tax.grandTotal}, ${input.tax.hasUnverifiedRates}
    )
    ON CONFLICT ("company_id", "voucher_id") DO UPDATE SET
      document_type = EXCLUDED.document_type,
      document_date = EXCLUDED.document_date,
      party_name = EXCLUDED.party_name,
      party_gstin = EXCLUDED.party_gstin,
      party_state_code = EXCLUDED.party_state_code,
      place_of_supply = EXCLUDED.place_of_supply,
      is_b2b = EXCLUDED.is_b2b,
      is_reverse_charge = EXCLUDED.is_reverse_charge,
      supply_type = EXCLUDED.supply_type,
      place_of_supply_state_code = EXCLUDED.place_of_supply_state_code,
      gst_treatment = EXCLUDED.gst_treatment,
      note_reason_code = EXCLUDED.note_reason_code,
      original_invoice_links = EXCLUDED.original_invoice_links,
      recipient_must_reverse_itc = EXCLUDED.recipient_must_reverse_itc,
      taxable_value = EXCLUDED.taxable_value,
      cgst = EXCLUDED.cgst,
      sgst = EXCLUDED.sgst,
      igst = EXCLUDED.igst,
      cess = EXCLUDED.cess,
      blocked_itc_cgst = EXCLUDED.blocked_itc_cgst,
      blocked_itc_sgst = EXCLUDED.blocked_itc_sgst,
      blocked_itc_igst = EXCLUDED.blocked_itc_igst,
      blocked_itc_cess = EXCLUDED.blocked_itc_cess,
      grand_total = EXCLUDED.grand_total,
      has_unverified_rates = EXCLUDED.has_unverified_rates,
      status = 'active',
      cancelled_at = NULL,
      cancelled_by = NULL
    RETURNING id`)) as { id: string }[];
  const documentId = created[0]?.id;
  if (!documentId) return;

  await db.execute(sql`
    DELETE FROM gst_document_line
    WHERE company_id = ${scope.companyId}::uuid AND document_id = ${documentId}::uuid`);

  if (lineRows.length > 0) {
    await db.execute(sql`
      INSERT INTO gst_document_line (
        company_id, document_id, position, hsn_sac, rate, quantity,
        taxable_value, cgst, sgst, igst, cess, itc_eligibility, unit_symbol
      ) VALUES ${sql.join(
        lineRows.map(
          (l) => sql`(
            ${scope.companyId}::uuid, ${documentId}::uuid, ${l.position}, ${l.hsn},
            ${l.ratePercent}, ${l.quantity}, ${l.taxableValue},
            ${l.cgst}, ${l.sgst}, ${l.igst}, ${l.cess}, ${l.itcEligibility}, ${l.unitSymbol}
          )`,
        ),
        sql`, `,
      )}`);
  }
}
