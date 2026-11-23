import { NextResponse } from "next/server";
import { gunzipSync } from "node:zlib";
import { z } from "zod";
import { ImportXmlError, stageTallyXml } from "@indisoftpro/kernel";
import { createSql, withUserTx } from "@indisoftpro/db";

/** Largest single XML chunk accepted from the bridge (25 MB uncompressed). */
const MAX_CHUNK_BYTES = 25 * 1024 * 1024;

const querySchema = z.object({
  entity: z.string().min(1).max(80).optional(),
  sequence: z.coerce.number().int().min(0).max(1_000_000).optional(),
});

interface RouteParams {
  params: Promise<{ jobId: string }>;
}

async function resolveJobByToken(jobId: string, token: string) {
  const sql = createSql();
  const [row] = await sql<
    { id: string; user_id: string; company_id: string | null }[]
  >`
    SELECT id, user_id, company_id FROM get_import_job_by_token(${jobId}::uuid, ${token})
  `;
  return row ?? null;
}

/**
 * POST /api/onboarding/bridge/[jobId]/data?entity=List%20of%20Ledgers&sequence=0
 *
 * The bridge uploads one raw Tally XML collection per request (gzip optional).
 * The same TypeScript parser that reads an exported XML file reads these bytes,
 * so the bridge path and the file path cannot drift.
 *
 * Idempotent: re-sending the same bytes is a no-op (content hash + source key).
 */
export async function POST(req: Request, { params }: RouteParams) {
  const { jobId } = await params;

  const authHeader = req.headers.get("authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return NextResponse.json(
      { error: "Missing authorization" },
      { status: 401 },
    );
  }

  const job = await resolveJobByToken(jobId, authHeader.slice(7));
  if (!job) {
    return NextResponse.json(
      { error: "Job not found or invalid token" },
      { status: 403 },
    );
  }

  const query = querySchema.safeParse({
    entity: new URL(req.url).searchParams.get("entity") ?? undefined,
    sequence: new URL(req.url).searchParams.get("sequence") ?? undefined,
  });
  if (!query.success) {
    return NextResponse.json(
      { error: "Invalid entity or sequence" },
      { status: 400 },
    );
  }

  const raw = Buffer.from(await req.arrayBuffer());
  if (raw.byteLength === 0) {
    return NextResponse.json({ error: "Empty request body" }, { status: 400 });
  }

  let payload = raw;
  const encoding = (req.headers.get("content-encoding") ?? "").toLowerCase();
  if (encoding === "gzip") {
    try {
      payload = gunzipSync(raw, { maxOutputLength: MAX_CHUNK_BYTES });
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === "ERR_BUFFER_TOO_LARGE") {
        return NextResponse.json(
          {
            error: "Chunk too large; send collections in smaller chunks",
            maxBytes: MAX_CHUNK_BYTES,
          },
          { status: 413 },
        );
      }
      return NextResponse.json(
        { error: "Body is not valid gzip" },
        { status: 400 },
      );
    }
  } else if (encoding && encoding !== "identity") {
    return NextResponse.json(
      { error: `Unsupported content-encoding: ${encoding}` },
      { status: 415 },
    );
  }

  if (payload.byteLength > MAX_CHUNK_BYTES) {
    return NextResponse.json(
      {
        error: "Chunk too large; send collections in smaller chunks",
        maxBytes: MAX_CHUNK_BYTES,
      },
      { status: 413 },
    );
  }

  const xml = payload.toString("utf8");

  try {
    const sql = createSql();
    const result = await withUserTx(sql, job.user_id, (tx) =>
      stageTallyXml(tx, {
        jobId,
        userId: job.user_id,
        companyId: job.company_id,
        entityHint: query.data.entity,
        sequence: query.data.sequence ?? 0,
        xml,
      }),
    );

    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    if (error instanceof ImportXmlError) {
      const [code, ...rest] = error.message.split(":");
      return NextResponse.json(
        { error: rest.join(":").trim() || error.message, code },
        { status: 422 },
      );
    }
    const message =
      error instanceof Error ? error.message : "Failed to stage Tally XML";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
