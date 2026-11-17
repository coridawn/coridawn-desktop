import { sql, type SQL } from "drizzle-orm";
import type { TaxResult } from "@indisoftpro/contracts";
import type { ReportScope } from "@indisoftpro/contracts";

export type Queryable = { execute: (query: SQL) => Promise<unknown> };

export type GstDocumentInput = {
  voucherId: string;
  documentType: "sales" | "purchase" | "credit_note" | "debit_note";
  date: string;
  partyAccountId: string | null;
  isTaxInclusive: boolean;
  items: Array<{
    key: string;
    stockItemId: string | null;
    quantity: string;
    hsnSac?: string | null;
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
  const party = partyRows[0] ?? null;

  const itemIds = input.items
    .map((item) => item.stockItemId)
    .filter((id): id is string => Boolean(id));
  const hsnByItem = new Map<string, string | null>();
  if (itemIds.length > 0) {
    const rows = (await db.execute(sql`
      SELECT id, hsn_sac FROM stock_item
      WHERE company_id = ${scope.companyId}::uuid AND id IN (${sql.join(
        itemIds.map((id) => sql`${id}::uuid`),
        sql`, `,
      )})`)) as {
      id: string;
      hsn_sac: string | null;
    }[];
    for (const row of rows) hsnByItem.set(row.id, row.hsn_sac);
  }

  const interState = Number(input.tax.igst) !== 0;
  const created = (await db.execute(sql`
    INSERT INTO gst_document (
      company_id, voucher_id, document_type, document_date, party_name, party_gstin,
      party_state_code, place_of_supply, is_b2b, taxable_value, cgst, sgst, igst,
      cess, grand_total, has_unverified_rates
    ) VALUES (
      ${scope.companyId}::uuid, ${input.voucherId}::uuid, ${input.documentType},
      ${input.date}::date, ${party?.name ?? null}, ${party?.gstin ?? null},
      ${party?.state_code ?? null}, ${interState ? "inter_state" : "intra_state"},
      ${Boolean(party?.gstin)}, ${input.tax.taxableValue}, ${input.tax.cgst},
      ${input.tax.sgst}, ${input.tax.igst}, ${input.tax.cess}, ${input.tax.grandTotal},
      ${input.tax.hasUnverifiedRates}
    )
    ON CONFLICT ("company_id", "voucher_id") DO UPDATE SET
      document_type = EXCLUDED.document_type,
      document_date = EXCLUDED.document_date,
      party_name = EXCLUDED.party_name,
      party_gstin = EXCLUDED.party_gstin,
      party_state_code = EXCLUDED.party_state_code,
      place_of_supply = EXCLUDED.place_of_supply,
      is_b2b = EXCLUDED.is_b2b,
      taxable_value = EXCLUDED.taxable_value,
      cgst = EXCLUDED.cgst,
      sgst = EXCLUDED.sgst,
      igst = EXCLUDED.igst,
      cess = EXCLUDED.cess,
      grand_total = EXCLUDED.grand_total,
      has_unverified_rates = EXCLUDED.has_unverified_rates
    RETURNING id`)) as { id: string }[];
  const documentId = created[0]?.id;
  if (!documentId) return;

  await db.execute(sql`
    DELETE FROM gst_document_line
    WHERE company_id = ${scope.companyId}::uuid AND document_id = ${documentId}::uuid`);

  for (const [position, line] of input.tax.lines.entries()) {
    const item = input.items.find((entry) => entry.key === line.lineId);
    const hsn = item?.stockItemId
      ? (hsnByItem.get(item.stockItemId) ?? item?.hsnSac ?? null)
      : (item?.hsnSac ?? null);
    await db.execute(sql`
      INSERT INTO gst_document_line (
        company_id, document_id, position, hsn_sac, rate, quantity,
        taxable_value, cgst, sgst, igst, cess
      ) VALUES (
        ${scope.companyId}::uuid, ${documentId}::uuid, ${position}, ${hsn},
        ${line.ratePercent}, ${item?.quantity ?? null}, ${line.taxableValue},
        ${line.cgst}, ${line.sgst}, ${line.igst}, ${line.cess}
      )`);
  }
}
