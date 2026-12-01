import { NextResponse } from "next/server";
import { z } from "zod";
import {
  authenticateBridgeRequest,
  uploadBridgeChunk,
} from "@indisoftpro/services/bridge";
import { bridgeDisabledResponse, isBridgeV2Enabled } from "../../../_shared";

export const dynamic = "force-dynamic";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const chunkSchema = z.object({
  entity: z.string().trim().min(1).max(64),
  chunkIndex: z.number().int().min(0).max(10000),
  rawXmlText: z.string().min(1),
  sha256Hex: z
    .string()
    .regex(/^[0-9a-f]{64}$/i)
    .optional(),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  if (!isBridgeV2Enabled()) return bridgeDisabledResponse();

  const { id: jobId } = await context.params;
  if (!UUID_RE.test(jobId)) {
    return NextResponse.json(
      { error: "Invalid job id" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const rawBody = await req.text();
  const authResult = await authenticateBridgeRequest({
    method: "POST",
    pathname: `/api/bridge/v2/jobs/${jobId}/chunks`,
    rawBody,
    headers: req.headers,
  });

  if (!authResult.ok) {
    return NextResponse.json(
      { error: authResult.error, code: authResult.code },
      { status: authResult.status, headers: { "Cache-Control": "no-store" } },
    );
  }

  let bodyJson: unknown;
  try {
    bodyJson = JSON.parse(rawBody);
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON body" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const parsed = chunkSchema.safeParse(bodyJson);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid chunk upload payload." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const uploaded = await uploadBridgeChunk({
    companyId: authResult.device.companyId,
    userId: authResult.device.userId,
    jobId,
    entity: parsed.data.entity,
    chunkIndex: parsed.data.chunkIndex,
    rawXmlText: parsed.data.rawXmlText,
    sha256Hex: parsed.data.sha256Hex,
  });

  if (!uploaded.ok) {
    return NextResponse.json(
      { error: uploaded.error, code: uploaded.code },
      { status: uploaded.status, headers: { "Cache-Control": "no-store" } },
    );
  }

  return NextResponse.json(uploaded, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}
