import { NextResponse, type NextRequest } from "next/server";
import { createSql } from "@indisoftpro/db";
import {
  loadVoucherDocumentViewModel,
  renderVoucherPdfBuffer,
} from "@/lib/vouchers/document-viewmodel";

const dbSql = createSql();

export async function GET(request: NextRequest): Promise<NextResponse> {
  const token = new URL(request.url).searchParams.get("token")?.trim();
  if (!token) {
    return NextResponse.json(
      { error: "Missing receipt token" },
      { status: 400 },
    );
  }

  const links = await dbSql<
    Array<{
      companyId: string;
      createdBy: string;
      voucherId: string | null;
      voucherNumber: string;
      status: string;
    }>
  >`
    SELECT
      l.company_id::text AS "companyId",
      l.created_by AS "createdBy",
      COALESCE(
        l.voucher_id::text,
        (
          SELECT v.id::text FROM voucher v
          WHERE v.company_id = l.company_id
            AND v.voucher_number = l.voucher_number
          LIMIT 1
        )
      ) AS "voucherId",
      l.voucher_number AS "voucherNumber",
      l.status
    FROM voucher_payment_link l
    WHERE l.external_link_id = ${token}
       OR l.id::text = ${token}
    LIMIT 1
  `;

  const link = links[0];
  if (!link?.voucherId) {
    return NextResponse.json({ error: "Receipt not found" }, { status: 404 });
  }

  const vm = await loadVoucherDocumentViewModel({
    companyId: link.companyId,
    userId: link.createdBy,
    voucherId: link.voucherId,
    forceSettled: link.status === "paid",
  });

  if (!vm) {
    return NextResponse.json({ error: "Document not found" }, { status: 404 });
  }

  const pdfBuffer = renderVoucherPdfBuffer(vm);
  const safeFilename = (link.voucherNumber || "receipt").replace(
    /[^A-Za-z0-9_-]/g,
    "_",
  );

  return new NextResponse(new Uint8Array(pdfBuffer), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="Receipt_${safeFilename}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
