import { asc, eq } from "drizzle-orm";
import { createSql, schema, withTenantTx } from "@coridawn/db";
import type { ReportScope } from "@coridawn/contracts";
import { createPartyService } from "@coridawn/services/parties";
import { createStockMasters } from "@coridawn/services/stock";
import type { UnitConversionInputRow } from "@coridawn/services/inventory/unit-conversion";

const { godown } = schema;

export interface SalesOrderLookupItem {
  id: string;
  name: string;
  rate: string;
  unitId: string | null;
  unitSymbol: string | null;
  baseUnit: string | null;
  defaultSalesUnitId: string | null;
  defaultSalesUnit: string | null;
  buyingPrice: string | null;
  sellingPrice: string | null;
  currentStock: string | null;
  unitConversions: UnitConversionInputRow[];
}

export async function loadSalesOrderFormLookups(scope: ReportScope) {
  const partySvc = createPartyService();
  const stockMasters = createStockMasters();
  const sqlClient = createSql();

  const [customers, stockItems, godowns] = await Promise.all([
    partySvc.listParties(scope, { side: "debtor" }),
    stockMasters.listItems(scope),
    withTenantTx(sqlClient, scope.companyId, scope.userId, (tx) =>
      tx
        .select({
          id: godown.id,
          name: godown.name,
        })
        .from(godown)
        .where(eq(godown.companyId, scope.companyId))
        .orderBy(asc(godown.name))
        .limit(50),
    ),
  ]);

  return {
    customers: customers.map((c) => ({ id: c.accountId, name: c.name })),
    items: stockItems.map(
      (i): SalesOrderLookupItem => ({
        id: i.id,
        name: i.name,
        rate: i.sellingPrice ?? "0.00",
        unitId: i.unitId ?? null,
        unitSymbol: i.unitSymbol ?? i.baseUnit ?? "Nos",
        baseUnit: i.baseUnit ?? i.unitSymbol ?? "Nos",
        defaultSalesUnitId: i.defaultSalesUnitId ?? null,
        defaultSalesUnit: i.defaultSalesUnit ?? null,
        buyingPrice: i.buyingPrice ?? null,
        sellingPrice: i.sellingPrice ?? null,
        currentStock: i.currentStock ?? null,
        unitConversions: i.unitConversions ?? [],
      }),
    ),
    godowns,
  };
}
