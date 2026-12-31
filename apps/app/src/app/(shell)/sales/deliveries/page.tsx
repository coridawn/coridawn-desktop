import { accountsUrl } from "@coridawn/config/urls";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { sql } from "drizzle-orm";
import { createSql, withTenantTx } from "@coridawn/db";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { DateText } from "@coridawn/ui/components/ui/date-text";
import {
  Frame,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from "@coridawn/ui/components/ui/frame";
import { TruckIcon } from "@coridawn/ui/components/ui/icons";
import { EmptyState } from "@coridawn/ui/components/patterns/states";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@coridawn/ui/components/ui/table";
import { SceneHeader } from "@/components/shell/scene-header";
import { resolveTenant } from "@/lib/tenant-context";

export const metadata: Metadata = {
  title: "Delivery Notes — Coridawn",
};

const ACCOUNTS_URL = accountsUrl("", process.env);

export default async function DeliveryNotesPage() {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    if (resolved.block === "signed-out") redirect(`${ACCOUNTS_URL}/sign-in`);
    redirect("/onboarding");
  }

  const sqlClient = createSql();
  const rows = await withTenantTx(
    sqlClient,
    resolved.tenant.companyId,
    resolved.tenant.userId,
    async (tx) =>
      tx.execute<{
        id: string;
        dn_number: string;
        delivery_date: string;
        status: string;
        customer_name: string;
        order_id: string | null;
        order_number: string | null;
      }>(sql`
        SELECT
          dn.id::text AS id,
          dn.delivery_number AS dn_number,
          dn.delivery_date::text AS delivery_date,
          dn.status,
          a.name AS customer_name,
          MIN(so.id::text) AS order_id,
          MIN(so.order_number) AS order_number
        FROM delivery_note dn
        JOIN account a ON a.id = dn.customer_account_id
        LEFT JOIN delivery_note_line dnl ON dnl.delivery_note_id = dn.id
        LEFT JOIN sales_order so ON so.id = dnl.sales_order_id
        WHERE dn.company_id = ${resolved.tenant.companyId}::uuid
        GROUP BY dn.id, dn.delivery_number, dn.delivery_date, dn.status, a.name, dn.created_at
        ORDER BY dn.delivery_date DESC, dn.created_at DESC
        LIMIT 100
      `),
  );

  const prefix = `/c/${resolved.tenant.handle}`;

  return (
    <main className="flex flex-col gap-6 px-4 py-4 @3xl/main:px-6">
      <SceneHeader
        icon={<TruckIcon className="size-5 text-chart-1" aria-hidden="true" />}
        title="Delivery notes"
        description="Dispatched shipments and challans linked to sales orders and invoices."
      />
      <Frame>
        <FrameHeader>
          <FrameTitle>Dispatched delivery notes ({rows.length})</FrameTitle>
        </FrameHeader>
        <FramePanel className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-11 text-left text-xs text-muted-foreground/75 tabular-nums">
                  #
                </TableHead>
                <TableHead>Delivery Note #</TableHead>
                <TableHead>Customer</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Sales Order</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.length === 0 ? (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={6} className="p-4 whitespace-normal">
                    <EmptyState
                      illustration="sales-deliveries-empty"
                      icon={TruckIcon}
                      title="No delivery notes posted yet"
                      description="Open a confirmed sales order to dispatch a delivery note."
                    />
                  </TableCell>
                </TableRow>
              ) : (
                rows.map((r, rowIdx) => (
                  <TableRow key={r.id}>
                    <TableCell className="w-11 text-left text-xs text-muted-foreground/80 tabular-nums">
                      {rowIdx + 1}
                    </TableCell>
                    <TableCell className="text-sm font-medium tabular-nums">
                      {r.dn_number}
                    </TableCell>
                    <TableCell className="text-sm">{r.customer_name}</TableCell>
                    <TableCell className="text-sm tabular-nums">
                      <DateText value={r.delivery_date} />
                    </TableCell>
                    <TableCell className="text-sm">
                      {r.order_id && r.order_number ? (
                        <Button
                          variant="tertiary"
                          size="sm"
                          className="h-auto p-0 tabular-nums"
                          render={
                            <Link
                              href={`${prefix}/sales/orders/${r.order_id}`}
                            />
                          }
                        >
                          {r.order_number}
                        </Button>
                      ) : (
                        "—"
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge variant="success-light">{r.status}</Badge>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </FramePanel>
      </Frame>
    </main>
  );
}
