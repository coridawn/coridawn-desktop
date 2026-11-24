import { NextResponse } from "next/server";
import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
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
    return NextResponse.json({
      vouchers: [],
      accounts: [],
      parties: [],
      items: [],
    });
  }

  const pattern = `%${q.replace(/[%_]/g, "\\$&")}%`;
  const numericQuery = q.replace(/[₹,\s]/g, "");
  const isNumericQuery = /^\d+(\.\d{1,2})?$/.test(numericQuery);

  try {
    const results = await withTenantTx(
      dbSql,
      gate.scope.companyId,
      gate.scope.userId,
      async (tx) => {
        const voucherFilters = [
          ilike(schema.voucher.voucherNumber, pattern),
          ilike(schema.voucher.partyName, pattern),
          ilike(schema.voucher.narration, pattern),
        ];
        if (isNumericQuery) {
          voucherFilters.push(
            ilike(
              sql`CAST(${schema.voucher.totalAmount} AS TEXT)`,
              `%${numericQuery}%`,
            ),
          );
        }

        const [vouchers, accounts, parties, items] = await Promise.all([
          tx
            .select({
              id: schema.voucher.id,
              voucherNumber: schema.voucher.voucherNumber,
              voucherType: schema.voucher.voucherType,
              date: schema.voucher.date,
              partyName: schema.voucher.partyName,
              totalAmount: schema.voucher.totalAmount,
              status: schema.voucher.status,
            })
            .from(schema.voucher)
            .where(
              and(
                eq(schema.voucher.companyId, gate.scope.companyId),
                or(...voucherFilters),
              ),
            )
            .orderBy(desc(schema.voucher.date))
            .limit(6),
          tx
            .select({
              id: schema.account.id,
              name: schema.account.name,
              code: schema.account.code,
              gstin: schema.account.gstin,
            })
            .from(schema.account)
            .where(
              and(
                eq(schema.account.companyId, gate.scope.companyId),
                eq(schema.account.isParty, false),
                or(
                  ilike(schema.account.name, pattern),
                  ilike(schema.account.code, pattern),
                  ilike(schema.account.alias, pattern),
                  ilike(schema.account.gstin, pattern),
                  ilike(schema.account.pan, pattern),
                ),
              ),
            )
            .orderBy(schema.account.name)
            .limit(6),
          tx
            .select({
              id: schema.account.id,
              name: schema.account.name,
              gstin: schema.account.gstin,
              partyType: schema.account.partyType,
              phone: schema.account.phone,
              stateCode: schema.account.stateCode,
            })
            .from(schema.account)
            .where(
              and(
                eq(schema.account.companyId, gate.scope.companyId),
                eq(schema.account.isParty, true),
                or(
                  ilike(schema.account.name, pattern),
                  ilike(schema.account.code, pattern),
                  ilike(schema.account.alias, pattern),
                  ilike(schema.account.gstin, pattern),
                  ilike(schema.account.pan, pattern),
                  ilike(schema.account.phone, pattern),
                ),
              ),
            )
            .orderBy(schema.account.name)
            .limit(6),
          tx
            .select({
              id: schema.stockItem.id,
              name: schema.stockItem.name,
              hsnSac: schema.stockItem.hsnSac,
              gstRate: schema.stockItem.gstRate,
              baseUnit: schema.stockItem.baseUnit,
              standardSellingPrice: schema.stockItem.standardSellingPrice,
            })
            .from(schema.stockItem)
            .where(
              and(
                eq(schema.stockItem.companyId, gate.scope.companyId),
                or(
                  ilike(schema.stockItem.name, pattern),
                  ilike(schema.stockItem.alias, pattern),
                  ilike(schema.stockItem.description, pattern),
                  ilike(schema.stockItem.hsnSac, pattern),
                  ilike(schema.stockItem.barcode, pattern),
                  ilike(schema.stockItem.mpn, pattern),
                ),
              ),
            )
            .orderBy(schema.stockItem.name)
            .limit(6),
        ]);

        return { vouchers, accounts, parties, items };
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
