import { NextResponse } from "next/server";
import { and, asc, desc, eq, ne, sql as drizzleSql } from "drizzle-orm";
import { createSql, schema, withTenantTx } from "@indisoftpro/db";
import { resolveTenant } from "@/lib/tenant-context";
import { bridgeDisabledResponse, isBridgeV2Enabled } from "../_shared";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!isBridgeV2Enabled()) return bridgeDisabledResponse();

  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const { tenant } = resolution;
  const sql = createSql();
  const batches = await withTenantTx(
    sql,
    tenant.companyId,
    tenant.userId,
    async (tx) => {
      const rows = await tx
        .select()
        .from(schema.bridgeSyncBatch)
        .where(
          and(
            eq(schema.bridgeSyncBatch.companyId, tenant.companyId),
            ne(schema.bridgeSyncBatch.status, "rejected"),
          ),
        )
        .orderBy(desc(schema.bridgeSyncBatch.createdAt))
        .limit(25);

      const flaggedFirstOrder = drizzleSql`
        CASE
          WHEN ${schema.bridgeSyncItem.validationStatus} IN ('invalid', 'conflict') THEN 0
          WHEN ${schema.bridgeSyncItem.validationStatus} = 'valid' THEN 1
          ELSE 2
        END ASC
      `;
      const results = [];
      for (const b of rows) {
        const fetchLimit = Math.max(
          200,
          Math.min(1000, b.quarantinedItems + b.conflictItems + 200),
        );
        const items = await tx
          .select({
            id: schema.bridgeSyncItem.id,
            entityType: schema.bridgeSyncItem.entityType,
            tallyGuid: schema.bridgeSyncItem.tallyGuid,
            sourceName: schema.bridgeSyncItem.sourceName,
            operation: schema.bridgeSyncItem.operation,
            validationStatus: schema.bridgeSyncItem.validationStatus,
            reasonCode: schema.bridgeSyncItem.reasonCode,
            reasonDetail: schema.bridgeSyncItem.reasonDetail,
            resolution: schema.bridgeSyncItem.resolution,
            amount: schema.bridgeSyncItem.amount,
          })
          .from(schema.bridgeSyncItem)
          .where(eq(schema.bridgeSyncItem.batchId, b.id))
          .orderBy(
            flaggedFirstOrder,
            asc(schema.bridgeSyncItem.createdAt),
            asc(schema.bridgeSyncItem.id),
          )
          .limit(fetchLimit);
        results.push({ ...b, items });
      }
      return results;
    },
  );

  return NextResponse.json(
    { batches },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}
