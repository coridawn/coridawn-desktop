import { NextRequest, NextResponse } from "next/server";
import {
  createSql,
  listEntityAuditTimeline,
  verifyAuditEventChain,
  withTenantTx,
} from "@coridawn/db";
import { resolveTenant } from "@/lib/tenant-context";

const pgSql = createSql();

const ALLOWED_TIMELINE_ENTITIES = new Set([
  "voucher",
  "voucher_line",
  "bill_allocation",
  "gst_document",
  "stock_movement",
  "account",
  "stock_item",
  "godown",
  "company",
  "fiscal_year",
]);

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ entity: string; id: string }> },
) {
  const resolution = await resolveTenant();
  if (!resolution.ok) {
    const status = resolution.block === "signed-out" ? 401 : 403;
    return NextResponse.json(
      { error: "Unauthorized", code: resolution.block.toUpperCase() },
      { status },
    );
  }

  const { entity, id } = await context.params;
  const entityType = entity.trim().toLowerCase();
  if (!ALLOWED_TIMELINE_ENTITIES.has(entityType)) {
    return NextResponse.json(
      { error: `Unsupported timeline entity "${entity}".` },
      { status: 400 },
    );
  }
  if (!id || !id.trim()) {
    return NextResponse.json(
      { error: "Entity id is required." },
      { status: 400 },
    );
  }

  const result = await withTenantTx(
    pgSql,
    resolution.tenant.companyId,
    resolution.tenant.userId,
    async (tx) => {
      const [events, chain] = await Promise.all([
        listEntityAuditTimeline(
          tx,
          resolution.tenant.companyId,
          entityType,
          id.trim(),
        ),
        verifyAuditEventChain(tx, resolution.tenant.companyId),
      ]);
      return { events, chain };
    },
  );

  return NextResponse.json({
    entityType,
    entityId: id.trim(),
    events: result.events,
    chainVerified: result.chain.ok,
    checkedRows: result.chain.checkedRows,
    firstBrokenId: result.chain.firstBrokenId,
  });
}
