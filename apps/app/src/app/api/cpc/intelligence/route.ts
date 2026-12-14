import { NextResponse } from "next/server";
import { getAiProviderRouter } from "@coridawn/ai";
import type { IsoDate } from "@coridawn/contracts";
import { createSql, withTenantTx } from "@coridawn/db";
import {
  auditCpcIntegrity,
  getAiDailyQuotaStatusInTx,
  inferCpcIntelligenceInputSchema,
  inferLineCpcIntelligence,
  suggestBundleForLines,
  suggestBundleLinesInputSchema,
  suggestStockItemDefaults,
  suggestStockItemDefaultsInputSchema,
} from "@coridawn/services/cpc";
import { readGate } from "@/lib/tenant-gate";

export const dynamic = "force-dynamic";

const pgClient = createSql();

export async function POST(request: Request) {
  const gate = await readGate();
  if (!gate.ok) {
    return NextResponse.json({ ok: false, error: gate.error }, { status: 401 });
  }

  try {
    const raw = (await request.json()) as Record<string, unknown> | null;

    if (raw && Array.isArray(raw.lines)) {
      const parsedBatch = suggestBundleLinesInputSchema.safeParse(raw);
      if (!parsedBatch.success) {
        return NextResponse.json(
          {
            ok: false,
            error:
              parsedBatch.error.issues[0]?.message ??
              "Invalid batch suggestion request body",
          },
          { status: 400 },
        );
      }
      const batchResult = await suggestBundleForLines(
        gate.scope,
        parsedBatch.data,
      );
      return NextResponse.json({ ok: true, data: batchResult });
    }

    if (
      raw &&
      (raw.mode === "stock_item_defaults" || typeof raw.itemName === "string")
    ) {
      const parsedItem = suggestStockItemDefaultsInputSchema.safeParse(raw);
      if (!parsedItem.success) {
        return NextResponse.json(
          {
            ok: false,
            error:
              parsedItem.error.issues[0]?.message ??
              "Invalid stock item defaults request body",
          },
          { status: 400 },
        );
      }
      const itemDefaults = await suggestStockItemDefaults(
        gate.scope,
        parsedItem.data,
      );
      return NextResponse.json({ ok: true, data: itemDefaults });
    }

    const parsed = inferCpcIntelligenceInputSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error: parsed.error.issues[0]?.message ?? "Invalid request body",
        },
        { status: 400 },
      );
    }
    const result = await inferLineCpcIntelligence(gate.scope, parsed.data);
    return NextResponse.json({ ok: true, data: result });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Failed to infer Cost & Profit Centre intelligence",
      },
      { status: 500 },
    );
  }
}

export async function GET(request: Request) {
  const gate = await readGate();
  if (!gate.ok) {
    return NextResponse.json({ ok: false, error: gate.error }, { status: 401 });
  }

  try {
    const url = new URL(request.url);
    const from = url.searchParams.get("from");
    const to = url.searchParams.get("to");
    const isoRe = /^\d{4}-\d{2}-\d{2}$/;
    const fromDate = from && isoRe.test(from) ? (from as IsoDate) : undefined;
    const toDate = to && isoRe.test(to) ? (to as IsoDate) : undefined;
    const [result, dailyQuota] = await Promise.all([
      auditCpcIntegrity(gate.scope, { fromDate, toDate }),
      withTenantTx(pgClient, gate.scope.companyId, gate.scope.userId, (tx) =>
        getAiDailyQuotaStatusInTx(tx, gate.scope.companyId),
      ),
    ]);
    const aiConfigured = Boolean(
      getAiProviderRouter().getActiveModelMeta().isCloud,
    );
    return NextResponse.json({
      ok: true,
      data: {
        ...result,
        aiConfigured,
        dailyQuota,
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Failed to audit Cost & Profit Centre integrity",
      },
      { status: 500 },
    );
  }
}
