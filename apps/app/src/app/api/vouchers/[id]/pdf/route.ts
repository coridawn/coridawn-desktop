import { NextResponse, type NextRequest } from "next/server";
import { resolveTenant } from "@/lib/tenant-context";
import {
  loadVoucherDocumentViewModel,
  renderVoucherPdfBuffer,
} from "@/lib/vouchers/document-viewmodel";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const tenantRes = await resolveTenant();
  if (!tenantRes.ok) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: "Invalid voucher ID" }, { status: 400 });
  }

  const rawFormat = request.nextUrl.searchParams.get("format");
  const format =
    rawFormat === "thermal-80" ||
    rawFormat === "thermal-58" ||
    rawFormat === "a4-landscape" ||
    rawFormat === "a5" ||
    rawFormat === "a5-landscape" ||
    rawFormat === "letter"
      ? rawFormat
      : "a4";

  const vm = await loadVoucherDocumentViewModel({
    companyId: tenantRes.tenant.companyId,
    userId: tenantRes.tenant.userId,
    voucherId: id,
  });

  if (!vm) {
    return NextResponse.json({ error: "Voucher not found" }, { status: 404 });
  }

  const pdfBuffer = renderVoucherPdfBuffer(vm, { format });
  const safeFilename = vm.voucherNumber.replace(/[^A-Za-z0-9_-]/g, "_");

  return new NextResponse(new Uint8Array(pdfBuffer), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${safeFilename || "voucher"}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
