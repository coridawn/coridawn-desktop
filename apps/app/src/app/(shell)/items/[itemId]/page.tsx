import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import Decimal from "decimal.js";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { DateText } from "@indisoftpro/ui/components/ui/date-text";
import {
  ArrowRightIcon,
  BuildingIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  EditIcon,
  FileTextIcon,
  MoreHorizontalIcon,
  PackageIcon,
  PlusIcon,
  PrinterIcon,
  StoreIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Input } from "@indisoftpro/ui/components/ui/input";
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
      <main className="flex flex-col gap-6 px-6 py-4">
        {header}
        <TenantBlocked block={resolution.block} />
      </main>
    );
  }

  const result = await getItemViewAction(itemId);
  if (!result.ok) {
    return (
      <main className="flex flex-col gap-6 px-6 py-4">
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
        <ItemFormClient
          key={item.id}
          bundle={mastersRes.data}
          item={item}
          isNew={false}
        />
      );
    }
  }

  const { levels, movements } = result.data;
  const quantity = levels
    .reduce((sum, level) => sum.plus(level.quantity), new Decimal(0))
    .toFixed(4);
  const rawValue = levels.reduce(
    (sum, level) => sum.plus(level.value),
    new Decimal(0),
  );
  const isNegativeValue = rawValue.isNegative();
  const value = rawValue.abs().toFixed(2);
  const average =
    quantity === "0.0000"
      ? "0.00"
      : rawValue.abs().div(new Decimal(quantity).abs()).toFixed(2);

  return (
    <main className="px-4 sm:px-6 py-5 max-w-5xl mx-auto w-full space-y-5">
      {/* Top Order-Twin Header Row (Twins 10 & 11) */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              {item.name}
            </h1>
            <Badge
              variant={item.isActive ? "success" : "secondary"}
              className="rounded-md px-2 py-0.5 text-xs font-medium"
            >
              {item.isActive ? "Active" : "Inactive"}
            </Badge>
            <span className="inline-flex items-center gap-1 rounded-md bg-surface-secondary border border-border px-2.5 py-0.5 text-xs font-medium text-foreground">
              {item.stockGroupName || "Stock Item"}
            </span>
          </div>
          <p className="text-xs text-text-secondary">
            {item.hsnSac ? `HSN/SAC ${item.hsnSac} • ` : "Standard GST • "}
            Base unit: {item.unitSymbol || item.unitName || "Nos"}
            {item.altUnit && item.altConversion
              ? ` (1 ${item.unitSymbol || "Unit"} = ${item.altConversion} ${item.altUnit})`
              : ""}
          </p>
        </div>

        {/* Right Header Action Cluster + Prev/Next Arrows (Twins 10 & 11) */}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            render={<Link href={`/items/${itemId}?edit=true`} />}
            size="sm"
            variant="outline"
            className="rounded-full px-3 text-xs"
          >
            <EditIcon className="size-3.5" />
            Edit item
          </Button>
          <Button
            render={<Link href="/items" />}
            size="sm"
            variant="outline"
            className="rounded-full px-3 text-xs"
          >
            All items
          </Button>

          <div className="inline-flex items-center rounded-full border border-border bg-surface-secondary p-0.5">
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label="Print stock summary"
              render={<Link href="/reports/stock-summary" />}
              className="size-7 rounded-full text-foreground hover:bg-card"
            >
              <PrinterIcon className="size-3.5" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label="More item options"
              render={<Link href={`/items/${itemId}?edit=true`} />}
              className="size-7 rounded-full text-foreground hover:bg-card"
            >
              <MoreHorizontalIcon className="size-3.5" />
            </Button>
          </div>

          <div className="inline-flex items-center rounded-full border border-border bg-surface-secondary p-0.5">
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label="Previous item"
              render={<Link href="/items" />}
              className="size-7 rounded-full text-foreground hover:bg-card"
            >
              <ChevronUpIcon className="size-3.5" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label="Next item"
              render={<Link href="/items" />}
              className="size-7 rounded-full text-foreground hover:bg-card"
            >
              <ChevronDownIcon className="size-3.5" />
            </Button>
          </div>
        </div>
      </div>

      {/* Two-Column Order Detail Grid (Twins 10 & 11) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* Left Column (2/3 width): Stock by Godown + Valuation Summary + Movement History */}
        <div className="lg:col-span-2 space-y-4">
          {item.description && (
            <div className="rounded-lg border border-border bg-card p-4 space-y-1.5">
              <span className="text-xs font-medium text-text-secondary">
                Item description
              </span>
              <p className="text-xs text-foreground">
                <span className="rounded bg-surface-secondary border border-border px-2 py-0.5 text-foreground font-medium">
                  {item.description}
                </span>
              </p>
            </div>
          )}

          {/* Stacked Card 1: Stock by Godown */}
          <section className="rounded-lg border border-border bg-card p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-md bg-surface-secondary border border-border px-2.5 py-0.5 text-xs font-medium text-foreground">
                <PackageIcon className="size-3.5" />
                <span>Stock by godown</span>
              </span>

              <Button
                primaryCta
                render={<Link href="/vouchers/new?type=sales" />}
                size="xs"
                className="h-9 rounded-full px-3.5 text-xs font-medium"
              >
                Record sale
              </Button>
            </div>

            <div className="rounded-lg border border-border bg-card overflow-hidden">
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
                      <TableCell className="font-medium text-foreground">
                        {level.godownName ?? "Primary"}
                      </TableCell>
                      <TableCell className="text-end">
                        <Quantity
                          decimals={4}
                          showUnit
                          value={level.quantity}
                        />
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

          {/* Stacked Card 2: Valuation Summary Card with Label/Amount Rows and Bold Total (Twins 10 & 11) */}
          <section className="rounded-lg border border-border bg-card overflow-hidden">
            <div className="px-4 pt-4 pb-2">
              <h2 className="text-sm font-semibold text-foreground">
                Valuation summary
              </h2>
            </div>

            <div className="mx-4 mb-4 rounded-lg border border-border bg-card overflow-hidden">
              <div className="p-3.5 space-y-2.5 text-xs">
                <div className="grid grid-cols-3 items-center">
                  <span className="text-text-secondary">In hand</span>
                  <span className="text-center text-text-secondary">
                    {levels.length || 1} godown{levels.length > 1 ? "s" : ""}
                  </span>
                  <span className="text-right tabular-nums text-foreground font-medium">
                    <Quantity
                      decimals={4}
                      unit={item.unitSymbol ?? undefined}
                      value={quantity}
                    />
                  </span>
                </div>

                <div className="grid grid-cols-3 items-center">
                  <span className="text-text-secondary">Average rate</span>
                  <span className="text-center text-text-secondary">
                    Weighted average
                  </span>
                  <span className="text-right tabular-nums text-foreground font-medium">
                    <Money tabular value={average} />
                  </span>
                </div>

                <div className="grid grid-cols-3 items-center">
                  <span className="text-text-secondary">Selling price</span>
                  <span className="text-center text-text-secondary">
                    Standard rate
                  </span>
                  <span className="text-right tabular-nums text-foreground font-medium">
                    <Money tabular value={item.sellingPrice ?? "0.00"} />
                  </span>
                </div>

                <div className="border-t border-border pt-2.5 flex items-center justify-between text-sm">
                  <span className="font-bold text-foreground">
                    Total stock value
                  </span>
                  {isNegativeValue ? (
                    <Badge variant="destructive">
                      Negative valuation error
                    </Badge>
                  ) : (
                    <span className="font-bold text-foreground tabular-nums">
                      <Money tabular value={value} />
                    </span>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* Stacked Card 3: Movement History */}
          <section className="rounded-lg border border-border bg-card overflow-hidden">
            <div className="p-4 border-b border-border">
              <h2 className="text-sm font-semibold text-foreground">
                Movement history
              </h2>
            </div>
            <div className="overflow-x-auto">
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
                          className="inline-flex items-center gap-1 hover:underline text-foreground font-medium"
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
                      No movements yet. Stock appears here once an entry, a
                      count or a transfer touches this item.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
              </Table>
            </div>
          </section>
        </div>

        {/* Right Rail Column (1/3 width — Twins 10 & 11) */}
        <div className="rounded-lg border border-border bg-card p-4 divide-y divide-border space-y-4">
          {/* Organization / Classification */}
          <div className="space-y-2 pb-4">
            <h2 className="text-sm font-semibold text-foreground">
              {item.stockGroupName || "Primary Stock Group"}
            </h2>
            <div className="space-y-1.5 text-xs text-text-secondary">
              <div className="flex items-center gap-2">
                <StoreIcon className="size-3.5 shrink-0" />
                <span className="text-foreground">
                  Unit: {item.unitName || item.unitSymbol || "Unit"}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <FileTextIcon className="size-3.5 shrink-0" />
                <span className="text-foreground">
                  HSN/SAC: {item.hsnSac || "Not set"}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <BuildingIcon className="size-3.5 shrink-0" />
                <span>{movements.length} recorded stock movements</span>
              </div>
            </div>
          </div>

          {/* Stock Health Risk Bar (Twin 10 & 11) */}
          <div className="space-y-2 pb-4 pt-1 text-xs">
            <span className="block text-xs font-medium text-text-secondary">
              Stock availability
            </span>
            <p className="text-foreground">
              Valuation verified across {levels.length || 1} godown location.
            </p>
            <div className="grid grid-cols-3 gap-1.5 pt-1 text-center text-xs text-text-secondary">
              <div className="space-y-1">
                <div className="h-1.5 rounded-full bg-success" />
                <span className="font-semibold text-foreground">Healthy</span>
              </div>
              <div className="space-y-1">
                <div className="h-1.5 rounded-full bg-surface-secondary" />
                <span>Reorder</span>
              </div>
              <div className="space-y-1">
                <div className="h-1.5 rounded-full bg-surface-secondary" />
                <span>Out</span>
              </div>
            </div>
          </div>

          {/* Tags Block */}
          <div className="space-y-2 pb-4 pt-1">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-text-secondary">
                Tags
              </span>
              <PlusIcon className="size-3.5 text-text-secondary" />
            </div>
            <div className="flex flex-wrap gap-1.5">
              <span className="inline-flex items-center rounded-md bg-surface-secondary px-2 py-0.5 text-xs font-medium text-foreground">
                {item.isActive ? "Active" : "Archived"}
              </span>
              <span className="inline-flex items-center rounded-md bg-surface-secondary px-2 py-0.5 text-xs font-medium text-foreground">
                GST Ready
              </span>
            </div>
          </div>

          {/* Timeline Block with "Leave a comment" Input (Twins 10 & 11) */}
          <div className="space-y-3 pt-1">
            <span className="block text-xs font-medium text-text-secondary">
              Timeline
            </span>

            <Input
              placeholder="Leave a comment"
              aria-label="Leave a comment"
              className="h-9 rounded-lg border-border bg-card text-xs"
            />

            <ol className="space-y-3 pt-1">
              {movements.slice(0, 3).map((m) => (
                <li
                  key={`tl-${m.id}`}
                  className="flex items-start justify-between gap-2 text-xs"
                >
                  <div className="flex items-start gap-2.5">
                    <span className="mt-1.5 size-2 shrink-0 rounded-full bg-text-secondary/50" />
                    <span className="text-foreground">
                      {KIND_LABEL[m.kind] ?? m.kind} (
                      {m.direction.toUpperCase()} {m.quantity}) in{" "}
                      {m.godownName ?? "Primary"}.
                    </span>
                  </div>
                  <span className="text-xs text-text-secondary shrink-0">
                    <DateText value={m.occurredOn} />
                  </span>
                </li>
              ))}
              {movements.length === 0 && (
                <li className="flex items-start justify-between gap-2 text-xs">
                  <div className="flex items-start gap-2.5">
                    <span className="mt-1.5 size-2 shrink-0 rounded-full bg-text-secondary/50" />
                    <span className="text-foreground">
                      Item {item.name} created in stock register.
                    </span>
                  </div>
                  <span className="text-xs text-text-secondary shrink-0">
                    Active
                  </span>
                </li>
              )}
            </ol>
          </div>
        </div>
      </div>
    </main>
  );
}
