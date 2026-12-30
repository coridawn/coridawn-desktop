import Decimal from "decimal.js";
import QRCode from "qrcode";
import { and, eq, sql } from "drizzle-orm";
import { createSql, schema, withTenantTx } from "@coridawn/db";
import {
  buildVoucherDocumentViewModel,
  renderVoucherPdfBuffer,
  type VoucherDocumentViewModel,
} from "@coridawn/services/transactions/document-viewmodel";

import type { CustomVoucherPayload } from "@coridawn/services/custom-document-types";

const dbSql = createSql();

export type LoadedVoucherDocument = VoucherDocumentViewModel & {
  upiQrDataUrl: string | null;
  referenceNo?: string | null;
  voucherTypeName?: string | null;
  customFields?: CustomVoucherPayload | null;
  ledgerLines: Array<{
    id: string;
    accountName: string;
    debit: string;
    credit: string;
    narration: string | null;
  }>;
};

export { renderVoucherPdfBuffer };

/**
 * Single server-side source of truth for loading a voucher's document representation
 * across Print (A4 / Thermal 80mm / Challan), PDF download, email attachments, and public share links.
 */
export async function loadVoucherDocumentViewModel(params: {
  companyId: string;
  userId: string;
  voucherId: string;
}): Promise<LoadedVoucherDocument | null> {
  const { companyId, userId, voucherId } = params;

  const data = await withTenantTx(dbSql, companyId, userId, async (tx) => {
    const [voucher] = await tx
      .select()
      .from(schema.voucher)
      .where(
        and(
          eq(schema.voucher.companyId, companyId),
          eq(schema.voucher.id, voucherId),
        ),
      )
      .limit(1);

    if (!voucher) return null;

    const [
      lines,
      stockLines,
      accounts,
      stockItems,
      [comp],
      [eInv],
      settledRows,
    ] = await Promise.all([
      tx
        .select()
        .from(schema.voucherLine)
        .where(eq(schema.voucherLine.voucherId, voucherId)),
      tx
        .select()
        .from(schema.voucherStockLine)
        .where(eq(schema.voucherStockLine.voucherId, voucherId)),
      tx
        .select({
          id: schema.account.id,
          name: schema.account.name,
          isParty: schema.account.isParty,
          partyType: schema.account.partyType,
          gstin: schema.account.gstin,
          stateCode: schema.account.stateCode,
          address: schema.account.address,
          email: schema.account.email,
          phone: schema.account.phone,
        })
        .from(schema.account)
        .where(eq(schema.account.companyId, companyId)),
      tx
        .select({
          id: schema.stockItem.id,
          name: schema.stockItem.name,
          hsnSac: schema.stockItem.hsnSac,
          baseUnit: sql<
            string | null
          >`COALESCE(${schema.unit.symbol}, ${schema.stockItem.baseUnit})`,
          gstRate: schema.stockItem.gstRate,
        })
        .from(schema.stockItem)
        .leftJoin(
          schema.unit,
          and(
            eq(schema.unit.id, schema.stockItem.unitId),
            eq(schema.unit.companyId, companyId),
          ),
        )
        .where(eq(schema.stockItem.companyId, companyId)),
      tx
        .select({
          legalName: schema.company.legalName,
          tradeName: schema.company.tradeName,
          gstin: schema.company.gstin,
          stateCode: schema.company.stateCode,
          address: schema.company.address,
          city: schema.company.city,
          pincode: schema.company.pincode,
          email: schema.company.email,
          phone: schema.company.phone,
          upiId: schema.company.upiId,
          bankName: schema.company.bankName,
          bankAccountNumber: schema.company.bankAccountNumber,
          bankIfsc: schema.company.bankIfsc,
          logoUrl: schema.company.logoUrl,
          signatoryName: schema.company.signatoryName,
          signatoryImageUrl: schema.company.signatoryImageUrl,
          defaultTerms: schema.company.defaultTerms,
          defaultNotes: schema.company.defaultNotes,
        })
        .from(schema.company)
        .where(eq(schema.company.id, companyId))
        .limit(1),
      tx
        .execute<{
          status: string | null;
          irn: string | null;
          ackNo: string | null;
          ackDate: string | null;
          qrPayload: string | null;
        }>(
          sql`
          SELECT status, irn, ack_no AS "ackNo", ack_date::text AS "ackDate", qr_payload AS "qrPayload"
          FROM e_invoice
          WHERE company_id = ${companyId}::uuid AND voucher_id = ${voucherId}::uuid
          LIMIT 1
        `,
        )
        .then((rows) => rows),
      tx.execute<{ settled_amount: string }>(sql`
        SELECT COALESCE(SUM(ba.amount), 0)::text AS settled_amount
        FROM bill_allocation ba
        JOIN voucher v
          ON v.id = ba.voucher_id
         AND v.company_id = ba.company_id
        LEFT JOIN bill_references br
          ON br.id = ba.bill_ref_id
         AND br.company_id = ba.company_id
        WHERE ba.company_id = ${companyId}::uuid
          AND ba.voucher_id <> ${voucherId}::uuid
          AND v.status = 'posted'
          AND v.is_cancelled = false
          AND ba.bill_type IN ('against_ref', 'against', 'Agst Ref')
          AND (
            br.source_voucher_id = ${voucherId}::uuid
            OR (
              ba.bill_ref_id IS NULL
              AND (
                ba.bill_name = ${voucher.voucherNumber}
                OR (
                  ${voucher.referenceNo ?? null}::text IS NOT NULL
                  AND ba.bill_name = ${voucher.referenceNo ?? ""}
                )
              )
            )
          )
      `),
    ]);

    const settledAmount = new Decimal(
      settledRows[0]?.settled_amount || "0",
    ).toFixed(2);

    if (!comp) return null;

    const accountNameById = new Map(accounts.map((a) => [a.id, a.name]));
    const ledgerLines = lines.map((l) => ({
      id: l.id,
      accountName: accountNameById.get(l.accountId) ?? l.narration ?? "Ledger",
      debit: new Decimal(l.debit || "0").toFixed(2),
      credit: new Decimal(l.credit || "0").toFixed(2),
      narration: l.narration ?? null,
    }));

    const vm = buildVoucherDocumentViewModel({
      voucher,
      lines,
      stockLines,
      accounts,
      stockItems,
      company: comp,
      partyDetail: null,
      eInvoice: eInv ?? null,
      settledAmount,
    });

    const partyAcc = vm.party.accountId
      ? accounts.find((a) => a.id === vm.party.accountId)
      : undefined;

    if (!partyAcc) {
      return {
        ...vm,
        referenceNo: voucher.referenceNo ?? null,
        voucherTypeName: voucher.voucherTypeName ?? null,
        customFields:
          (voucher.customFieldsJson as CustomVoucherPayload | null) ?? null,
        ledgerLines,
      };
    }

    const detailed = buildVoucherDocumentViewModel({
      voucher,
      lines,
      stockLines,
      accounts,
      stockItems,
      company: comp,
      partyDetail: {
        gstin: partyAcc.gstin,
        stateCode: partyAcc.stateCode,
        address: partyAcc.address,
        email: partyAcc.email,
        phone: partyAcc.phone,
      },
      eInvoice: eInv ?? null,
      settledAmount,
    });
    return {
      ...detailed,
      referenceNo: voucher.referenceNo ?? null,
      voucherTypeName: voucher.voucherTypeName ?? null,
      customFields:
        (voucher.customFieldsJson as CustomVoucherPayload | null) ?? null,
      ledgerLines,
    };
  });

  if (!data) return null;

  let upiQrDataUrl: string | null = null;
  if (data.showUpiQr && data.upiUri) {
    try {
      upiQrDataUrl = await QRCode.toDataURL(data.upiUri, {
        errorCorrectionLevel: "M",
        margin: 1,
        width: 180,
      });
    } catch {
      upiQrDataUrl = null;
    }
  }

  return {
    ...data,
    upiQrDataUrl,
  };
}
