import { NextResponse } from "next/server";
import { z } from "zod";
import {
  authenticateBridgeRequest,
  completeBridgeSyncJob,
  evaluateAndMaybeAutoApproveBatch,
} from "@indisoftpro/services/bridge";
import { bridgeDisabledResponse, isBridgeV2Enabled } from "../../../_shared";

export const dynamic = "force-dynamic";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const completeSchema = z
  .object({
    cursorAfter: z.number().int().nonnegative().nullable().optional(),
  })
  .optional();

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
    pathname: `/api/bridge/v2/jobs/${jobId}/complete`,
    rawBody,
    headers: req.headers,
  });

  if (!authResult.ok) {
    return NextResponse.json(
      { error: authResult.error, code: authResult.code },
      { status: authResult.status, headers: { "Cache-Control": "no-store" } },
    );
  }

  let bodyJson: unknown = {};
  if (rawBody.trim()) {
    try {
      bodyJson = JSON.parse(rawBody);
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON body" },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }
  }

  const parsed = completeSchema.safeParse(bodyJson);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid completion payload." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const staged = await completeBridgeSyncJob({
    companyId: authResult.device.companyId,
    userId: authResult.device.userId,
    jobId,
    cursorAfter: parsed.data?.cursorAfter ?? null,
  });

  const autoEval = await evaluateAndMaybeAutoApproveBatch({
    companyId: authResult.device.companyId,
    userId: authResult.device.userId,
    batchId: staged.batchId,
  });

  return NextResponse.json(
    {
      ...staged,
      autoApproved: autoEval.autoApproved,
      autoDecision: autoEval.decision,
    },
    {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    },
  );
}
