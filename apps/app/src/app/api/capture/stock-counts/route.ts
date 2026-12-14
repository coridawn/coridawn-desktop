import { NextResponse } from "next/server";
import { z } from "zod";
import { isTrustedAppOrigin } from "@/lib/request-security";
import { readGate, writeGate } from "@/lib/tenant-gate";
import {
  createStockCountSession,
  getStockCountSession,
  recordStockCountScan,
} from "@coridawn/services/capture";

export const dynamic = "force-dynamic";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const stockCountActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create"),
    godownId: z.string().uuid().nullable().optional(),
    notes: z.string().max(400).nullable().optional(),
  }),
  z.object({
    action: z.literal("scan"),
    sessionId: z.string().uuid(),
    stockItemId: z.string().uuid(),
    batchNumber: z.string().max(64).nullable().optional(),
    deltaQty: z
      .string()
      .regex(/^-?\d+(\.\d{1,4})?$/)
      .optional(),
    absoluteCountedQty: z
      .string()
      .regex(/^\d+(\.\d{1,4})?$/)
      .optional(),
    asOfDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
  }),
]);

export async function GET(req: Request) {
  const gate = await readGate();
  if (!gate.ok) {
    return NextResponse.json(
      { error: gate.error },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const sessionId = new URL(req.url).searchParams.get("sessionId") ?? "";
  if (!UUID_REGEX.test(sessionId)) {
    return NextResponse.json(
      { error: "Valid sessionId query param is required." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const session = await getStockCountSession(gate.scope, sessionId);
    return NextResponse.json(session, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Stock count session not found.",
      },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }
}

export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  if (origin && !isTrustedAppOrigin(req)) {
    return NextResponse.json(
      { error: "Invalid request origin" },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  const gate = await writeGate();
  if (!gate.ok) {
    return NextResponse.json(
      { error: gate.error },
      {
        status: gate.code === "ROLE_FORBIDDEN" ? 403 : 401,
        headers: { "Cache-Control": "no-store" },
      },
    );
  }

  const rawBody = await req.json().catch(() => ({}));
  const parsed = stockCountActionSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid stock count payload." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    if (parsed.data.action === "create") {
      const session = await createStockCountSession(gate.scope, {
        godownId: parsed.data.godownId ?? null,
        notes: parsed.data.notes ?? null,
      });
      return NextResponse.json(session, {
        status: 201,
        headers: { "Cache-Control": "no-store" },
      });
    }

    const session = await recordStockCountScan(
      gate.scope,
      parsed.data.sessionId,
      {
        stockItemId: parsed.data.stockItemId,
        batchNumber: parsed.data.batchNumber ?? null,
        deltaQty: parsed.data.deltaQty,
        absoluteCountedQty: parsed.data.absoluteCountedQty,
        asOfDate: parsed.data.asOfDate as
          `${number}-${number}-${number}` | undefined,
      },
    );
    return NextResponse.json(session, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Stock count operation failed.",
      },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }
}
