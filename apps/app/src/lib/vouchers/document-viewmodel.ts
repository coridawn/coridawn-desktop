import Decimal from "decimal.js";
import QRCode from "qrcode";
import { and, eq, sql } from "drizzle-orm";
import { createSql, schema, withTenantTx } from "@indisoftpro/db";
import {
  buildVoucherDocumentViewModel,
  renderVoucherPdfBuffer,
  type VoucherDocumentViewModel,
} from "@indisoftpro/services/transactions/document-viewmodel";

const dbSql = createSql();

export type LoadedVoucherDocument = VoucherDocumentViewModel & {
  upiQrDataUrl: string | null;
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
  forceSettled?: boolean;
}): Promise<LoadedVoucherDocument | null> {
  const { companyId, userId, voucherId, forceSettled = false } = params;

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

    const [lines, stockLines, accounts, stockItems, [comp], [eInv], allocations, paidLinks] =
      await Promise.all([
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
            baseUnit: schema.stockItem.baseUnit,
            gstRate: schema.stockItem.gstRate,
          })
          .from(schema.stockItem)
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
        tx.execute<{
          status: string | null;
          irn: string | null;
          ackNo: string | null;
          ackDate: string | null;
          qrPayload: string | null;
        }>(sql`
          SELECT status, irn, ack_no AS "ackNo", ack_date::text AS "ackDate", qr_payload AS "qrPayload"
          FROM e_invoice
          WHERE company_id = ${companyId}::uuid AND voucher_id = ${voucherId}::uuid
          LIMIT 1
        `).then((rows) => rows),
        tx
          .select({
            voucherId: schema.billAllocation.voucherId,
            billName: schema.billAllocation.billName,
            billType: schema.billAllocation.billType,
            amount: schema.billAllocation.amount,
          })
          .from(schema.billAllocation)
          .where(
            and(
              eq(schema.billAllocation.companyId, companyId),
              eq(schema.billAllocation.billName, voucher.voucherNumber),
            ),
          ),
        tx
          .select({
            status: schema.voucherPaymentLink.status,
            amount: schema.voucherPaymentLink.amount,
          })
          .from(schema.voucherPaymentLink)
          .where(
            and(
              eq(schema.voucherPaymentLink.companyId, companyId),
              eq(schema.voucherPaymentLink.voucherId, voucherId),
            ),
          ),
      ]);

    const againstPaid = allocations
      .filter((a) => a.voucherId !== voucherId && (a.billType === "against" || a.billType === "Agst Ref"))
      .reduce((acc, a) => acc.plus(a.amount || "0"), new Decimal(0));
    const linkPaid = paidLinks
      .filter((l) => l.status === "paid")
      .reduce((acc, l) => acc.plus(l.amount || "0"), new Decimal(0));

    const settledAmount = forceSettled
      ? voucher.totalAmount || "0.00"
      : Decimal.max(againstPaid, linkPaid).toFixed(2);

    if (!comp) return null;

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

    if (!partyAcc) return vm;

    return buildVoucherDocumentViewModel({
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
