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
      company_id::text AS "companyId",
      created_by AS "createdBy",
      voucher_id::text AS "voucherId",
      voucher_number AS "voucherNumber",
      status
    FROM resolve_payment_link_by_token(${token}::text)
  `;

  const link = links[0];
  if (!link?.voucherId) {
    return NextResponse.json({ error: "Receipt not found" }, { status: 404 });
  }
  if (link.status !== "paid") {
    return NextResponse.json(
      { error: "Receipt is only available after full payment settlement." },
      { status: 403 },
    );
  }

  const vm = await loadVoucherDocumentViewModel({
    companyId: link.companyId,
    userId: link.createdBy,
    voucherId: link.voucherId,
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
