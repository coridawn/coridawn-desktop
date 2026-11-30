import { accountsUrl } from "@indisoftpro/config/urls";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { systemClock } from "@indisoftpro/contracts";
import { resolvePeriod } from "@indisoftpro/services";
import { listSalesQuotations } from "@indisoftpro/services/sales-order";
import { FileTextIcon } from "@indisoftpro/ui/components/ui/icons";
import { SalesOrdersView } from "@/components/sales-order/sales-orders-view";
import { SceneHeader } from "@/components/shell/scene-header";
import { reportScope, resolveTenant } from "@/lib/tenant-context";
import { loadSalesOrderFormLookups } from "../orders/_lib";

export const metadata: Metadata = {
  title: "Sales Quotations — Indisoftpro",
};

const ACCOUNTS_URL = accountsUrl("", process.env);

export default async function SalesQuotationsPage() {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    if (resolved.block === "signed-out") redirect(`${ACCOUNTS_URL}/sign-in`);
    redirect("/onboarding");
  }

  const scope = reportScope(
    resolved.tenant,
    resolvePeriod(systemClock, "this_fy"),
  );

  const [quotations, lookups] = await Promise.all([
    listSalesQuotations(scope),
    loadSalesOrderFormLookups(scope),
  ]);

  return (
    <main className="flex flex-col gap-6 px-4 py-4 @3xl/main:px-6">
      <SceneHeader
        icon={
          <FileTextIcon className="size-5 text-chart-1" aria-hidden="true" />
        }
        title="Sales quotations"
        description="Draft and send price quotes, then convert accepted quotations into sales orders."
      />
      <SalesOrdersView
        mode="quotations"
        rows={quotations.map((q) => ({
          id: q.id,
          number: q.quotation_number,
          customerName: q.customer_name,
          date: q.quote_date,
          secondaryDate: q.valid_until,
          status: q.status,
          totalAmount: q.total_amount,
          convertedOrderId: q.converted_order_id,
        }))}
        customers={lookups.customers}
        items={lookups.items}
        godowns={lookups.godowns}
        canEdit={resolved.tenant.role !== "viewer"}
      />
    </main>
  );
}
