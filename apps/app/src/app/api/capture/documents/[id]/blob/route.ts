import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { createSql, withTenantTx } from "@indisoftpro/db";
import { readGate } from "@/lib/tenant-gate";

export const dynamic = "force-dynamic";

const dbSql = createSql();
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

  const blobRow = await withTenantTx(
    dbSql,
    gate.scope.companyId,
    gate.scope.userId,
    async (tx) => {
      const rows = await tx.execute<{
        mime: string;
        data: Buffer | Uint8Array;
        file_name: string | null;
      }>(sql`
        SELECT cb.mime, cb.data, d.file_name
        FROM public.capture_document_blobs cdb
        JOIN public.capture_blobs cb ON cb.id = cdb.blob_id
        JOIN public.capture_documents d ON d.id = cdb.document_id
        WHERE cdb.document_id = ${id}::uuid
          AND cdb.company_id = ${gate.scope.companyId}::uuid
        ORDER BY cdb.page_index ASC
        LIMIT 1
      `);
      return rows[0] ?? null;
    },
  );

  if (!blobRow) {
    return NextResponse.json(
      { error: "Source attachment not found." },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }

  const rawBytes = Buffer.isBuffer(blobRow.data)
    ? blobRow.data
    : Buffer.from(blobRow.data);
  const safeName = (blobRow.file_name ?? `capture-${id}.bin`).replace(
    /[^A-Za-z0-9._-]/g,
    "_",
  );

  return new Response(new Uint8Array(rawBytes), {
    status: 200,
    headers: {
      "Content-Type": blobRow.mime,
      "Content-Disposition": `inline; filename="${safeName}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
    },
  });
}
