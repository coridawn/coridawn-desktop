import { NextResponse } from "next/server";
import { readGate } from "@/lib/tenant-gate";
import { getCaptureDocumentPrimaryBlob } from "@indisoftpro/services/capture";

export const dynamic = "force-dynamic";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const gate = await readGate();
  if (!gate.ok) {
    return NextResponse.json(
      { error: gate.error },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const { id } = await context.params;
  if (!UUID_REGEX.test(id)) {
    return NextResponse.json(
      { error: "Invalid document id." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const blobRow = await getCaptureDocumentPrimaryBlob(gate.scope, id);
  if (!blobRow) {
    return NextResponse.json(
      { error: "Source attachment not found." },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }

  const safeName = (blobRow.fileName ?? `capture-${id}.bin`).replace(
    /[^A-Za-z0-9._-]/g,
    "_",
  );

  return new Response(new Uint8Array(blobRow.data), {
    status: 200,
    headers: {
      "Content-Type": blobRow.mime,
      "Content-Disposition": `inline; filename="${safeName}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
    },
  });
}
