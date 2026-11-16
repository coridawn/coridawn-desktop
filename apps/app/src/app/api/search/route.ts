import { NextResponse } from "next/server";
import { and, desc, eq, ilike, or } from "drizzle-orm";
import { createSql, schema, withTenantTx } from "@indisoftpro/db";
import { readGate } from "@/lib/tenant-gate";

export const dynamic = "force-dynamic";

const dbSql = createSql();

export async function GET(request: Request) {
  const gate = await readGate();
  if (!gate.ok) {
    return NextResponse.json({ error: gate.error }, { status: 401 });
  }

  const url = new URL(request.url);
  const q = (url.searchParams.get("q") ?? "").trim();
  if (q.length < 2) {
    return NextResponse.json({ vouchers: [], accounts: [], items: [] });
  }

  const pattern = `%${q.replace(/[%_]/g, "\\$&")}%`;

  try {
    const results = await withTenantTx(
      dbSql,
      gate.scope.companyId,
      gate.scope.userId,
      async (tx) => {
        const [vouchers, accounts, items] = await Promise.all([
          tx
            .select({
              id: schema.voucher.id,
              voucherNumber: schema.voucher.voucherNumber,
              voucherType: schema.voucher.voucherType,
              date: schema.voucher.date,
              partyName: schema.voucher.partyName,
              status: schema.voucher.status,
            })
            .from(schema.voucher)
            .where(
              and(
                eq(schema.voucher.companyId, gate.scope.companyId),
                or(
                  ilike(schema.voucher.voucherNumber, pattern),
                  ilike(schema.voucher.partyName, pattern),
                  ilike(schema.voucher.narration, pattern),
                ),
              ),
            )
            .orderBy(desc(schema.voucher.date))
            .limit(5),
          tx
            .select({
              id: schema.account.id,
              name: schema.account.name,
              gstin: schema.account.gstin,
              isParty: schema.account.isParty,
            })
            .from(schema.account)
            .where(
              and(
                eq(schema.account.companyId, gate.scope.companyId),
                or(
                  ilike(schema.account.name, pattern),
                  ilike(schema.account.gstin, pattern),
                ),
              ),
            )
            .orderBy(schema.account.name)
            .limit(5),
          tx
            .select({
              id: schema.stockItem.id,
              name: schema.stockItem.name,
              hsnSac: schema.stockItem.hsnSac,
              gstRate: schema.stockItem.gstRate,
            })
            .from(schema.stockItem)
            .where(
              and(
                eq(schema.stockItem.companyId, gate.scope.companyId),
                or(
                  ilike(schema.stockItem.name, pattern),
                  ilike(schema.stockItem.hsnSac, pattern),
                ),
              ),
            )
            .orderBy(schema.stockItem.name)
            .limit(5),
        ]);

        return { vouchers, accounts, items };
      },
    );

    return NextResponse.json(results);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Search failed." },
      { status: 500 },
    );
  }
}
