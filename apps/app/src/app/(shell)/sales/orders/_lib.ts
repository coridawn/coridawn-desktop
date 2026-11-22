import { asc, eq } from "drizzle-orm";
import { createSql, schema, withTenantTx } from "@indisoftpro/db";
import type { ReportScope } from "@indisoftpro/contracts";
import { createPartyService } from "@indisoftpro/services/parties";

const { godown, stockItem } = schema;

export async function loadSalesOrderFormLookups(scope: ReportScope) {
  const partySvc = createPartyService();
  const customers = await partySvc.listParties(scope, { side: "debtor" });

  const sqlClient = createSql();
  const { items, godowns } = await withTenantTx(
    sqlClient,
    scope.companyId,
    scope.userId,
    async (tx) => {
      const itemsRows = await tx
        .select({
          id: stockItem.id,
          name: stockItem.name,
          rate: stockItem.standardSellingPrice,
        })
        .from(stockItem)
        .where(eq(stockItem.companyId, scope.companyId))
        .orderBy(asc(stockItem.name))
        .limit(100);

      const godownRows = await tx
        .select({
          id: godown.id,
          name: godown.name,
        })
        .from(godown)
        .where(eq(godown.companyId, scope.companyId))
        .orderBy(asc(godown.name))
        .limit(50);

      return { items: itemsRows, godowns: godownRows };
    },
  );

  return {
    customers: customers.map((c) => ({ id: c.accountId, name: c.name })),
    items: items.map((i) => ({
      id: i.id,
      name: i.name,
      rate: i.rate ?? "1000.00",
    })),
    godowns,
  };
}
