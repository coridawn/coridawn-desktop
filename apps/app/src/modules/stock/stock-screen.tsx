"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Decimal from "decimal.js";
import type { IsoDate } from "@indisoftpro/contracts";
import type { NegativeStockPolicy } from "@indisoftpro/services/stock";
import { Badge } from "@indisoftpro/ui/components/ui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { DateText } from "@indisoftpro/ui/components/ui/date-text";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "@indisoftpro/ui/components/ui/dialog";
import {
  AlertTriangleIcon,
  CheckCircle2Icon,
} from "@indisoftpro/ui/components/ui/icons";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { Money } from "@indisoftpro/ui/components/ui/money";
import { Quantity } from "@indisoftpro/ui/components/ui/quantity";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@indisoftpro/ui/components/ui/table";
import {
  countStockAction,
  setNegativeStockAction,
  transferStockAction,
  type StockView,
} from "@/app/(shell)/stock/actions";

const POLICIES: { value: NegativeStockPolicy; label: string }[] = [
  { value: "warn", label: "Warn me" },
  { value: "block", label: "Never allow" },
  { value: "allow", label: "Always allow" },
];

export function StockScreen({
  view,
  canWrite,
  splitByGodown,
}: {
  view: StockView;
  canWrite: boolean;
  splitByGodown: boolean;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [countOpen, setCountOpen] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);

  const totalValue = view.levels.reduce(
    (sum, level) => sum.plus(level.value),
    new Decimal(0),
  );

  const stockItems = view.items.filter((item) => item.isActive);

  function savePolicy(policy: NegativeStockPolicy) {
    startTransition(async () => {
      const result = await setNegativeStockAction(policy);
      if (!result.ok) setError(result.error);
      else router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <Button
          size="sm"
          variant="outline"
          render={<Link href={`/stock?split=${splitByGodown ? "0" : "1"}`} />}
        >
          {splitByGodown ? "Fold godowns" : "Split by godown"}
        </Button>
        <span className="text-xs text-muted-foreground">
          As at <DateText value={view.asOf} />
        </span>
        {canWrite && (
          <div className="ms-auto flex items-center gap-2">
            <Button
              disabled={stockItems.length === 0}
              size="sm"
              variant="outline"
              onClick={() => setCountOpen(true)}
            >
              Count stock
            </Button>
            <Button
              disabled={stockItems.length === 0}
              size="sm"
              onClick={() => setTransferOpen(true)}
            >
              Transfer
            </Button>
          </div>
        )}
      </div>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      <div
        className={`flex items-start gap-3 rounded-lg border p-4 ${
          view.reconcile.isBalanced ? "bg-card" : "border-warning bg-warning/8"
        }`}
      >
        {view.reconcile.isBalanced ? (
          <CheckCircle2Icon
            aria-hidden="true"
            className="size-5 text-success"
          />
        ) : (
          <AlertTriangleIcon
            aria-hidden="true"
            className="size-5 text-warning-foreground"
          />
        )}
        <div className="flex flex-col gap-1">
          <span className="text-sm font-medium">
            Stock value and your books{" "}
            {view.reconcile.isBalanced ? "match" : "do not match"}
          </span>
          <span className="text-xs text-muted-foreground">
            Stock worth <Money value={totalValue.toFixed(2)} tabular /> across{" "}
            {view.levels.length} {view.levels.length === 1 ? "line" : "lines"}.
            Books balance <Money value={view.reconcile.ledgerBalance} tabular />
            {view.reconcile.isBalanced
              ? "."
              : `, difference ${view.reconcile.difference}.`}
          </span>
        </div>
      </div>

      {view.lowStock.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-sm font-medium">
            Below reorder level ({view.lowStock.length})
          </h2>
          <div className="flex flex-wrap gap-2">
            {view.lowStock.map((row) => (
              <Badge key={row.stockItemId} variant="warning">
                <Link
                  className="hover:underline"
                  href={`/items/${row.stockItemId}`}
                >
                  {row.stockItemName}
                </Link>
              </Badge>
            ))}
          </div>
        </section>
      )}

      <Table variant="card">
        <TableHeader>
          <TableRow>
            <TableHead>Item</TableHead>
            {splitByGodown && <TableHead>Godown</TableHead>}
            <TableHead className="text-end">Quantity</TableHead>
            <TableHead className="text-end">Average rate</TableHead>
            <TableHead className="text-end">Value</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {view.levels.map((level) => (
            <TableRow
              key={`${level.stockItemId}:${level.godownId ?? "primary"}`}
            >
              <TableCell>
                <Link
                  className="hover:underline"
                  href={`/items/${level.stockItemId}`}
                >
                  {level.stockItemName}
                </Link>
              </TableCell>
              {splitByGodown && (
                <TableCell className="text-muted-foreground">
                  {level.godownName ?? "Primary"}
                </TableCell>
              )}
              <TableCell className="text-end">
                <Quantity
                  decimals={4}
                  showUnit
                  unit={level.unitSymbol ?? undefined}
                  value={level.quantity}
                />
              </TableCell>
              <TableCell className="text-end">
                <Money value={level.valuationRate} tabular />
              </TableCell>
              <TableCell className="text-end">
                <Money value={level.value} tabular />
              </TableCell>
            </TableRow>
          ))}
          {view.levels.length === 0 && (
            <TableRow>
              <TableCell className="text-muted-foreground" colSpan={5}>
                Nothing in stock. Record a purchase or set opening stock on an
                item to see levels here.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>

      {canWrite && (
        <div className="flex items-center gap-2">
          <Label
            className="text-xs text-muted-foreground"
            htmlFor="negative-stock"
          >
            Negative stock
          </Label>
          <Select
            items={POLICIES}
            value={view.config.negativeStock}
            onValueChange={(value) =>
              value && savePolicy(value as NegativeStockPolicy)
            }
          >
            <SelectTrigger className="w-auto" id="negative-stock">
              <SelectValue />
            </SelectTrigger>
            <SelectPopup>
              {POLICIES.map((policy) => (
                <SelectItem key={policy.value} value={policy.value}>
                  {policy.label}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        </div>
      )}

      <MovementDialog
        godowns={view.godowns}
        isPending={isPending}
        items={stockItems}
        open={countOpen}
        onError={setError}
        onOpenChange={setCountOpen}
        startTransition={startTransition}
        title="Count stock"
        description="Enter what you physically counted. The difference is posted against the stock difference account."
        askCount
      />
      <MovementDialog
        godowns={view.godowns}
        isPending={isPending}
        items={stockItems}
        open={transferOpen}
        onError={setError}
        onOpenChange={setTransferOpen}
        startTransition={startTransition}
        title="Transfer stock"
        description="Stock moves at the source godown’s average rate, so the total value does not change."
      />
    </div>
  );
}

/** One dialog for both stock operations: item, godown(s), quantity, date. */
function MovementDialog({
  askCount = false,
  description,
  godowns,
  isPending,
  items,
  onOpenChange,
  onError,
  open,
  startTransition,
  title,
}: {
  askCount?: boolean;
  description: string;
  godowns: { id: string; name: string }[];
  isPending: boolean;
  items: { id: string; name: string }[];
  onOpenChange: (open: boolean) => void;
  onError: (message: string | null) => void;
  open: boolean;
  startTransition: (fn: () => void) => void;
  title: string;
}) {
  const router = useRouter();
  const [itemId, setItemId] = useState(items[0]?.id ?? "");
  const [fromGodown, setFromGodown] = useState("");
  const [toGodown, setToGodown] = useState("");
  const [quantity, setQuantity] = useState("");
  const [date, setDate] = useState("");

  const ready =
    Boolean(itemId) && /^\d+(\.\d+)?$/.test(quantity) && Boolean(date);

  function submit() {
    if (!ready) {
      onError("Pick the item, enter the quantity you counted and the date.");
      return;
    }
    startTransition(async () => {
      const result = askCount
        ? await countStockAction({
            countedQuantity: quantity,
            date: date as IsoDate,
            godownId: fromGodown || null,
            stockItemId: itemId,
          })
        : await transferStockAction({
            date: date as IsoDate,
            fromGodownId: fromGodown,
            quantity,
            stockItemId: itemId,
            toGodownId: toGodown,
          });
      if (!result.ok) {
        onError(result.error);
        return;
      }
      onOpenChange(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4 p-6 pt-2">
          <div className="flex flex-col gap-1.5">
            <Label
              className="text-xs text-muted-foreground"
              htmlFor={`${askCount ? "count" : "transfer"}-item`}
            >
              Item
            </Label>
            <Select
              items={items.map((item) => ({
                value: item.id,
                label: item.name,
              }))}
              value={itemId}
              onValueChange={(value) => setItemId(value ?? "")}
            >
              <SelectTrigger
                className="w-full"
                id={`${askCount ? "count" : "transfer"}-item`}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectPopup>
                {items.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.name}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label
                className="text-xs text-muted-foreground"
                htmlFor={`${askCount ? "count" : "transfer"}-from-godown`}
              >
                {askCount ? "Godown" : "From godown"}
              </Label>
              <Select
                items={godowns.map((g) => ({ value: g.id, label: g.name }))}
                value={fromGodown}
                onValueChange={(value) => setFromGodown(value ?? "")}
              >
                <SelectTrigger
                  className="w-full"
                  id={`${askCount ? "count" : "transfer"}-from-godown`}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectPopup>
                  {godowns.map((g) => (
                    <SelectItem key={g.id} value={g.id}>
                      {g.name}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            </div>
            {!askCount && (
              <div className="flex flex-col gap-1.5">
                <Label
                  className="text-xs text-muted-foreground"
                  htmlFor="transfer-to-godown"
                >
                  To godown
                </Label>
                <Select
                  items={godowns.map((g) => ({ value: g.id, label: g.name }))}
                  value={toGodown}
                  onValueChange={(value) => setToGodown(value ?? "")}
                >
                  <SelectTrigger className="w-full" id="transfer-to-godown">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectPopup>
                    {godowns.map((g) => (
                      <SelectItem key={g.id} value={g.id}>
                        {g.name}
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
              </div>
            )}
            <div className="flex flex-col gap-1.5">
              <Label
                className="text-xs text-muted-foreground"
                htmlFor={`${askCount ? "count" : "transfer"}-quantity`}
              >
                {askCount ? "Counted quantity" : "Quantity"}
              </Label>
              <Input
                id={`${askCount ? "count" : "transfer"}-quantity`}
                inputMode="decimal"
                value={quantity}
                onChange={(event) => setQuantity(event.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label
                className="text-xs text-muted-foreground"
                htmlFor={`${askCount ? "count" : "transfer"}-date`}
              >
                Date
              </Label>
              <Input
                id={`${askCount ? "count" : "transfer"}-date`}
                placeholder="dd/mm/yyyy"
                type="date"
                value={date}
                onChange={(event) => setDate(event.target.value)}
              />
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button
            size="sm"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button disabled={isPending} size="sm" onClick={submit}>
            {askCount ? "Post count" : "Transfer"}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
