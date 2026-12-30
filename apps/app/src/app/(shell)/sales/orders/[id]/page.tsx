import { accountsUrl } from "@coridawn/config/urls";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { sql } from "drizzle-orm";
import { systemClock } from "@coridawn/contracts";
import { createSql, withTenantTx } from "@coridawn/db";
import { resolvePeriod } from "@coridawn/services";
import { getSalesOrderDetails } from "@coridawn/services/sales-order";
import { EmptyState } from "@coridawn/ui/components/patterns/states";
import { FileTextIcon } from "@coridawn/ui/components/ui/icons";
import { SalesOrderDetail } from "@/components/sales-order/sales-order-detail";
import { reportScope, resolveTenant } from "@/lib/tenant-context";

export const metadata: Metadata = {
  title: "Sales Order — Coridawn",
};

const ACCOUNTS_URL = accountsUrl("", process.env);

export default async function SalesOrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    if (resolved.block === "signed-out") redirect(`${ACCOUNTS_URL}/sign-in`);
    redirect("/onboarding");
  }

  const { id } = await params;
  const scope = reportScope(
    resolved.tenant,
    resolvePeriod(systemClock, "this_fy"),
  );

  let detail;
  try {
    detail = await getSalesOrderDetails(scope, id);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load sales order.";
    const isNotFound =
      /not found/i.test(message) ||
      /invalid input syntax for type uuid/i.test(message);
    if (isNotFound) {
      notFound();
    }
    return (
      <main className="flex flex-col gap-6 px-4 py-4 @3xl/main:px-6">
        <EmptyState
          icon={FileTextIcon}
          title="Could not load sales order"
          description={message}
        />
      </main>
    );
  }

  const sqlClient = createSql();
  const defaults = await withTenantTx(
    sqlClient,
    scope.companyId,
    scope.userId,
    async (tx) => {
      const salesAcc = await tx.execute<{ id: string }>(sql`
        SELECT a.id::text AS id
        FROM account a
        JOIN account_group g ON g.id = a.account_group_id
        WHERE a.company_id = ${scope.companyId}::uuid
          AND g.reserved_key = 'sales_accounts'
        LIMIT 1
      `);
      const cashAcc = await tx.execute<{ id: string }>(sql`
        SELECT a.id::text AS id
        FROM account a
        JOIN account_group g ON g.id = a.account_group_id
        WHERE a.company_id = ${scope.companyId}::uuid
          AND g.reserved_key IN ('bank_accounts', 'cash_in_hand')
        LIMIT 1
      `);
      return {
        salesAccountId: salesAcc[0]?.id ?? null,
        cashOrBankAccountId: cashAcc[0]?.id ?? null,
      };
    },
  );

  return (
    <main className="flex flex-col gap-6 px-4 py-4 @3xl/main:px-6">
      <SalesOrderDetail
        order={{
          id: detail.order.id,
          orderNumber: detail.order.orderNumber,
          orderDate: detail.order.orderDate,
          expectedDeliveryDate: detail.order.expectedDeliveryDate,
          status: detail.order.status,
          totalAmount: detail.order.totalAmount,
          notes: detail.order.notes,
          cancellationReason: detail.order.cancelReason ?? null,
        }}
        customer={detail.customer}
        lines={detail.lines.map((l) => ({
          id: l.id,
          lineNo: l.lineNo,
          description: l.description ?? "Item",
          orderedQty: l.orderedQty,
          deliveredQty: l.deliveredQty,
          invoicedQty: l.invoicedQty,
          reservedQty: l.reservedQty,
          unitSymbol: l.enteredUnitSymbol ?? l.unitName ?? null,
          conversionFactor: l.conversionFactor ?? null,
          baseQty: l.baseQty ?? null,
          baseUnit: l.baseUnit ?? null,
          rate: l.rate,
          lineTotal: l.lineTotal,
        }))}
        approvals={detail.approvals.map((a) => ({
          id: a.id,
          stepNo: a.stepNo,
          status: a.status,
          comment: a.remarks,
        }))}
        links={detail.links}
        salesAccountId={defaults.salesAccountId}
        cashOrBankAccountId={defaults.cashOrBankAccountId}
        canEdit={resolved.tenant.role !== "viewer"}
      />
    </main>
  );
}
