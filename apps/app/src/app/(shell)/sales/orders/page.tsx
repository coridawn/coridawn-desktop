import { accountsUrl } from "@indisoftpro/config/urls";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { systemClock } from "@indisoftpro/contracts";
import { resolvePeriod } from "@indisoftpro/services";
import { listSalesOrders } from "@indisoftpro/services/sales-order";
import { ShoppingCartIcon } from "@indisoftpro/ui/components/ui/icons";
import { SalesOrdersView } from "@/components/sales-order/sales-orders-view";
import { SceneHeader } from "@/components/shell/scene-header";
import { reportScope, resolveTenant } from "@/lib/tenant-context";
import { loadSalesOrderFormLookups } from "./_lib";

export const metadata: Metadata = {
  title: "Sales Orders — Indisoftpro",
};

const ACCOUNTS_URL = accountsUrl("", process.env);

export default async function SalesOrdersPage() {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    if (resolved.block === "signed-out") redirect(`${ACCOUNTS_URL}/sign-in`);
    redirect("/onboarding");
  }

  const scope = reportScope(
    resolved.tenant,
    resolvePeriod(systemClock, "this_fy"),
  );

  const [orders, lookups] = await Promise.all([
    listSalesOrders(scope),
    loadSalesOrderFormLookups(scope),
  ]);

  return (
    <main className="flex flex-col gap-6 px-4 py-4 @3xl/main:px-6">
      <SceneHeader
        icon={
          <ShoppingCartIcon
            className="size-5 text-chart-1"
            aria-hidden="true"
          />
        }
        title="Sales orders"
        description="Confirm customer orders, reserve inventory, dispatch delivery notes, and bill partial or full shipments."
      />
      <SalesOrdersView
        mode="orders"
        rows={orders.map((o) => ({
          id: o.id,
          number: o.order_number,
          customerName: o.customer_name,
          date: o.order_date,
          secondaryDate: o.expected_delivery_date,
          status: o.status,
          totalAmount: o.total_amount,
        }))}
        customers={lookups.customers}
        items={lookups.items}
        godowns={lookups.godowns}
        canEdit={resolved.tenant.role !== "viewer"}
      />
    </main>
  );
}
