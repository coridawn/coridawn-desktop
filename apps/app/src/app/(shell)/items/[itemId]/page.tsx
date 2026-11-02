import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import Decimal from "decimal.js";
import { DateText } from "@indisoftpro/ui/components/ui/date-text";
import {
  ArrowRightIcon,
  PackageIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Money } from "@indisoftpro/ui/components/ui/money";
import { Quantity } from "@indisoftpro/ui/components/ui/quantity";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@indisoftpro/ui/components/ui/table";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  StatStrip,
  type StatItem,
} from "@indisoftpro/ui/components/patterns/stat-strip";
import { EmptyState } from "@indisoftpro/ui/components/patterns/states";
import { TenantBlocked } from "@/components/patterns/tenant-blocked";
import { SceneHeader } from "@/components/shell/scene-header";
import { resolveTenant } from "@/lib/tenant-context";
import { getItemViewAction, getMastersAction } from "../actions";
import { ItemFormClient } from "../item-form-client";

export const metadata: Metadata = { title: "Item — Indisoftpro" };

const KIND_LABEL: Record<string, string> = {
  document: "Entry",
  opening: "Opening stock",
  transfer: "Transfer",
  count: "Stock count",
};

export default async function ItemPage({
  params,
  searchParams,
}: {
  params: Promise<{ itemId: string }>;
  searchParams?: Promise<{ edit?: string }>;
}) {
  const { itemId } = await params;
  const sParams = searchParams ? await searchParams : {};
  const resolution = await resolveTenant();
  const header = (
    <SceneHeader
      description="Every movement that changed this item, with its running value."
      icon={<PackageIcon aria-hidden="true" className="size-5 text-chart-1" />}
      title="Item"
    />
  );

  if (!resolution.ok) {
    return (
      <main className="flex flex-col gap-6 p-6">
        {header}
        <TenantBlocked block={resolution.block} />
      </main>
    );
  }

  const result = await getItemViewAction(itemId);
  if (!result.ok) {
    return (
      <main className="flex flex-col gap-6 p-6">
        {header}
        <EmptyState
          description={result.error}
          icon={PackageIcon}
          title="This item could not be read"
        />
      </main>
    );
  }
  const item = result.data.item;
  if (!item) notFound();

  if (sParams.edit === "true") {
    const mastersRes = await getMastersAction();
    if (mastersRes.ok) {
      return (
        <ItemFormClient bundle={mastersRes.data} item={item} isNew={false} />
      );
    }
  }

  const { levels, movements } = result.data;
  const quantity = levels
    .reduce((sum, level) => sum.plus(level.quantity), new Decimal(0))
    .toFixed(4);
  const value = levels
    .reduce((sum, level) => sum.plus(level.value), new Decimal(0))
    .toFixed(2);
  const average =
    quantity === "0.0000"
      ? "0.00"
      : new Decimal(value).div(quantity).toFixed(2);

  const stats: StatItem[] = [
    {
      id: "quantity",
      label: "In hand",
      value: (
        <Quantity
          decimals={4}
          unit={item.unitSymbol ?? undefined}
          value={quantity}
        />
      ),
    },
    {
      id: "value",
      label: "Stock value",
      value: <Money tabular value={value} />,
    },
    {
      id: "average",
      label: "Average rate",
      value: <Money tabular value={average} />,
    },
    {
      id: "status",
      label: "Status",
      value: item.isActive ? "Active" : "Inactive",
    },
  ];

  return (
    <main className="flex flex-col gap-6 p-6">
      <SceneHeader
        actions={
          <div className="flex items-center gap-2">
            <Button
              render={<Link href={`/items/${itemId}?edit=true`} />}
              size="sm"
              variant="outline"
            >
              Edit product
            </Button>
            <Button render={<Link href="/items" />} size="sm" variant="outline">
              All items
            </Button>
            <Button
              primaryCta
              render={<Link href="/vouchers/new?type=sales" />}
              size="default"
            >
              Record sale
            </Button>
          </div>
        }
        description={item.description ?? item.stockGroupName ?? undefined}
        icon={
          <PackageIcon aria-hidden="true" className="size-5 text-chart-1" />
        }
        title={item.name}
      />

      <StatStrip items={stats} />

      <section className="flex flex-col gap-2">
        <div className="rounded-md border border-border bg-card overflow-hidden">
          <div className="p-4 border-b border-border">
            <h2 className="text-section font-semibold text-foreground">
              Stock by godown
            </h2>
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Godown</TableHead>
                <TableHead className="text-end">Quantity</TableHead>
                <TableHead className="text-end">Average rate</TableHead>
                <TableHead className="text-end">Value</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {levels.map((level) => (
                <TableRow key={level.godownId ?? "primary"}>
                  <TableCell>{level.godownName ?? "Primary"}</TableCell>
                  <TableCell className="text-end">
                    <Quantity decimals={4} showUnit value={level.quantity} />
                  </TableCell>
                  <TableCell className="text-end">
                    <Money tabular value={level.valuationRate} />
                  </TableCell>
                  <TableCell className="text-end">
                    <Money tabular value={level.value} />
                  </TableCell>
                </TableRow>
              ))}
              {levels.length === 0 && (
                <TableRow>
                  <TableCell className="text-muted-foreground" colSpan={4}>
                    Nothing in stock for this item.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <div className="rounded-md border border-border bg-card overflow-hidden">
          <div className="p-4 border-b border-border">
            <h2 className="text-section font-semibold text-foreground">
              Movement history
            </h2>
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Source</TableHead>
                <TableHead>Godown</TableHead>
                <TableHead className="text-end">In</TableHead>
                <TableHead className="text-end">Out</TableHead>
                <TableHead className="text-end">Rate</TableHead>
                <TableHead className="text-end">Balance</TableHead>
                <TableHead className="text-end">Value</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {movements.map((row) => (
                <TableRow key={row.id}>
                  <TableCell>
                    <DateText value={row.occurredOn} />
                  </TableCell>
                  <TableCell>
                    {row.voucherId ? (
                      <Link
                        className="inline-flex items-center gap-1 hover:underline text-primary font-medium"
                        href={`/vouchers/${row.voucherId}`}
                      >
                        {KIND_LABEL[row.kind] ?? row.kind}
                        <ArrowRightIcon
                          aria-hidden="true"
                          className="size-3.5"
                        />
                      </Link>
                    ) : (
                      (KIND_LABEL[row.kind] ?? row.kind)
                    )}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {row.godownName ?? "Primary"}
                  </TableCell>
                  <TableCell className="text-end">
                    {row.direction === "in" ? (
                      <Quantity decimals={4} value={row.quantity} />
                    ) : (
                      "—"
                    )}
                  </TableCell>
                  <TableCell className="text-end">
                    {row.direction === "out" ? (
                      <Quantity decimals={4} value={row.quantity} />
                    ) : (
                      "—"
                    )}
                  </TableCell>
                  <TableCell className="text-end">
                    <Money decimals={4} tabular value={row.rate} />
                  </TableCell>
                  <TableCell className="text-end">
                    <Quantity decimals={4} value={row.runningQuantity} />
                  </TableCell>
                  <TableCell className="text-end">
                    <Money tabular value={row.runningValue} />
                  </TableCell>
                </TableRow>
              ))}
              {movements.length === 0 && (
                <TableRow>
                  <TableCell className="text-muted-foreground" colSpan={8}>
                    No movements yet. Stock appears here once an entry, a count
                    or a transfer touches this item.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </section>
    </main>
  );
}
