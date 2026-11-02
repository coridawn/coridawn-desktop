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
import { Badge } from "@indisoftpro/ui/components/ui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { EmptyScene } from "@/components/patterns/empty-scene";
import { TenantBlocked } from "@/components/patterns/tenant-blocked";
import { SceneHeader } from "@/components/shell/scene-header";
import { resolveTenant } from "@/lib/tenant-context";
import { getItemViewAction } from "../actions";

export const metadata: Metadata = { title: "Item — Indisoftpro" };

const KIND_LABEL: Record<string, string> = {
  document: "Entry",
  opening: "Opening stock",
  transfer: "Transfer",
  count: "Stock count",
};

export default async function ItemPage({
  params,
}: {
  params: Promise<{ itemId: string }>;
}) {
  const { itemId } = await params;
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
        <EmptyScene
          description={result.error}
          icon={PackageIcon}
          title="This item could not be read"
        />
      </main>
    );
  }
  const item = result.data.item;
  if (!item) notFound();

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

  return (
    <main className="flex flex-col gap-6 p-6">
      <SceneHeader
        description={item.description ?? item.stockGroupName ?? undefined}
        icon={
          <PackageIcon aria-hidden="true" className="size-5 text-chart-1" />
        }
        title={item.name}
        actions={
          <Button size="sm" variant="outline" render={<Link href="/items" />}>
            All items
          </Button>
        }
      />

      <div className="flex flex-wrap gap-6 rounded-lg border bg-card p-4">
        <Stat
          label="In hand"
          value={
            <Quantity
              value={quantity}
              decimals={4}
              unit={item.unitSymbol ?? undefined}
            />
          }
        />
        <Stat label="Stock value" value={<Money value={value} tabular />} />
        <Stat label="Average rate" value={<Money value={average} tabular />} />
        {item.hsnSac && <Stat label="HSN / SAC" value={item.hsnSac} />}
        {item.reorderLevel && (
          <Stat label="Reorder level" value={item.reorderLevel} />
        )}
        {!item.isActive && (
          <Stat
            label="Status"
            value={<Badge variant="secondary">Inactive</Badge>}
          />
        )}
      </div>

      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-medium">Stock by godown</h2>
        <Table variant="card">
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
                  <Quantity value={level.quantity} decimals={4} showUnit />
                </TableCell>
                <TableCell className="text-end">
                  <Money value={level.valuationRate} tabular />
                </TableCell>
                <TableCell className="text-end">
                  <Money value={level.value} tabular />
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
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-medium">Movement history</h2>
        <Table variant="card">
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
                      className="inline-flex items-center gap-1 hover:underline"
                      href={`/vouchers/${row.voucherId}`}
                    >
                      {KIND_LABEL[row.kind] ?? row.kind}
                      <ArrowRightIcon aria-hidden="true" className="size-3.5" />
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
                    <Quantity value={row.quantity} decimals={4} />
                  ) : (
                    "—"
                  )}
                </TableCell>
                <TableCell className="text-end">
                  {row.direction === "out" ? (
                    <Quantity value={row.quantity} decimals={4} />
                  ) : (
                    "—"
                  )}
                </TableCell>
                <TableCell className="text-end">
                  <Money value={row.rate} decimals={4} tabular />
                </TableCell>
                <TableCell className="text-end">
                  <Quantity value={row.runningQuantity} decimals={4} />
                </TableCell>
                <TableCell className="text-end">
                  <Money value={row.runningValue} tabular />
                </TableCell>
              </TableRow>
            ))}
            {movements.length === 0 && (
              <TableRow>
                <TableCell className="text-muted-foreground" colSpan={8}>
                  No movements yet. Stock appears here once an entry, a count or
                  a transfer touches this item.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </section>
    </main>
  );
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-sm font-medium tabular-nums">{value}</span>
    </div>
  );
}
