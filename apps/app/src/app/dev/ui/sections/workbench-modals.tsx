"use client";

import * as React from "react";
import { formatINR } from "@indisoftpro/i18n";
import { useTable, type ColumnDef } from "@tanstack/react-table";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import {
  DataGrid,
  DataGridContainer,
  dataGridFeatures,
  type DataGridFeatures,
} from "@indisoftpro/ui/components/reui/data-grid/data-grid";
import { DataGridScrollArea } from "@indisoftpro/ui/components/reui/data-grid/data-grid-scroll-area";
import { DataGridTable } from "@indisoftpro/ui/components/reui/data-grid/data-grid-table";
import { NumericInput } from "@indisoftpro/ui/components/patterns";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@indisoftpro/ui/components/ui/alert-dialog";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  DialogTrigger,
} from "@indisoftpro/ui/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@indisoftpro/ui/components/ui/field";
import {
  Frame,
  FrameDescription,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from "@indisoftpro/ui/components/ui/frame";
import {
  Sheet,
  SheetClose,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetPanel,
  SheetPopup,
  SheetTitle,
  SheetTrigger,
} from "@indisoftpro/ui/components/ui/sheet";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import {
  CheckCircle2Icon,
  EyeIcon,
  PackageIcon,
  TrashIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { STOCK_WORKBENCH_ROWS, type StockWorkbenchRow } from "./workbench-data";

export function WorkbenchModalsSection() {
  const [reorderOpen, setReorderOpen] = React.useState(false);
  const [reorderQty, setReorderQty] = React.useState<string | null>("50");
  const [godown, setGodown] = React.useState("bhiwandi");
  const [savedNotice, setSavedNotice] = React.useState(false);

  const ledgerColumns = React.useMemo<
    ColumnDef<DataGridFeatures, StockWorkbenchRow, unknown>[]
  >(
    () => [
      {
        accessorKey: "sku",
        header: "SKU",
        cell: ({ row }) => (
          <span className="text-xs font-medium tabular-nums">
            {row.original.sku}
          </span>
        ),
      },
      {
        accessorKey: "name",
        header: "Item",
      },
      {
        accessorKey: "qtyOnHand",
        header: "On Hand",
        cell: ({ row }) => (
          <span className="tabular-nums">
            {row.original.qtyOnHand} {row.original.unit}
          </span>
        ),
      },
      {
        accessorKey: "stockValueInr",
        header: "Value",
        cell: ({ row }) => (
          <span className="tabular-nums font-medium">
            {formatINR(String(row.original.stockValueInr))}
          </span>
        ),
      },
    ],
    [],
  );

  const ledgerTable = useTable({
    features: dataGridFeatures,
    data: STOCK_WORKBENCH_ROWS.slice(0, 3),
    columns: ledgerColumns,
    getRowId: (row) => row.id,
  });

  return (
    <Frame>
      <FrameHeader>
        <FrameTitle>Modals, Dialogs & Peek Sheets</FrameTitle>
        <FrameDescription>
          Real Base UI Dialog, Sheet, and AlertDialog primitives wired with
          DataGrid drill-down, Reorder adjustment, Work Hub peek, and destructive confirm.
        </FrameDescription>
      </FrameHeader>
      <FramePanel className="flex flex-wrap items-center gap-3">
        <Dialog>
          <DialogTrigger render={<Button variant="secondary" />}>
            <PackageIcon className="size-4" />
            <span>Open DataGrid Drill-down Dialog</span>
          </DialogTrigger>
          <DialogPopup className="max-w-2xl">
            <DialogHeader>
              <DialogTitle>Godown Stock Summary — Bhiwandi Hub</DialogTitle>
              <DialogDescription>
                Live DataGrid mounted inside DialogPanel with horizontal scroll safety.
              </DialogDescription>
            </DialogHeader>
            <DialogPanel>
              <DataGrid table={ledgerTable} recordCount={3}>
                <DataGridContainer>
                  <DataGridScrollArea>
                    <DataGridTable />
                  </DataGridScrollArea>
                </DataGridContainer>
              </DataGrid>
            </DialogPanel>
            <DialogFooter variant="divided">
              <DialogClose render={<Button variant="secondary" />}>
                Close
              </DialogClose>
            </DialogFooter>
          </DialogPopup>
        </Dialog>

        <Dialog open={reorderOpen} onOpenChange={setReorderOpen}>
          <DialogTrigger render={<Button variant="primary" />}>
            <span>Reorder Quick-Adjust Dialog</span>
          </DialogTrigger>
          <DialogPopup>
            <DialogHeader>
              <DialogTitle>Adjust Reorder Level</DialogTitle>
              <DialogDescription>
                Terracotta Chai Kulhad (120 ml) · Currently 18 CTN on hand.
              </DialogDescription>
            </DialogHeader>
            <DialogPanel className="flex flex-col gap-4">
              <Field>
                <FieldLabel>Target Godown</FieldLabel>
                <Select value={godown} onValueChange={(v) => v && setGodown(v)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectPopup>
                    <SelectItem value="bhiwandi">Bhiwandi Hub</SelectItem>
                    <SelectItem value="pune">Pune Depot</SelectItem>
                    <SelectItem value="jaipur">Jaipur Godown</SelectItem>
                  </SelectPopup>
                </Select>
              </Field>
              <Field>
                <FieldLabel>Minimum Reorder Qty (CTN)</FieldLabel>
                <NumericInput
                  value={reorderQty}
                  onChange={setReorderQty}
                  maxDecimals={0}
                />
                <FieldDescription>
                  Triggers Work Hub low-stock task when closing balance drops below{" "}
                  {reorderQty ?? "0"} CTN.
                </FieldDescription>
              </Field>
            </DialogPanel>
            <DialogFooter variant="divided">
              <DialogClose render={<Button variant="secondary" />}>
                Cancel
              </DialogClose>
              <Button
                variant="primary"
                onClick={() => {
                  setSavedNotice(true);
                  setReorderOpen(false);
                }}
              >
                Save Reorder Rule
              </Button>
            </DialogFooter>
          </DialogPopup>
        </Dialog>

        <Sheet>
          <SheetTrigger render={<Button variant="secondary" />}>
            <EyeIcon className="size-4" />
            <span>Open Task / Item Peek Sheet</span>
          </SheetTrigger>
          <SheetPopup side="right" className="w-full sm:max-w-md">
            <SheetHeader>
              <div className="flex items-center gap-2">
                <Badge variant="warning-light">Low stock</Badge>
                <span className="text-xs text-muted-foreground tabular-nums">
                  SKU-AR-204
                </span>
              </div>
              <SheetTitle>Terracotta Chai Kulhad (120 ml)</SheetTitle>
              <SheetDescription>
                Assigned to Purchase Ops · Pune Depot
              </SheetDescription>
            </SheetHeader>
            <SheetPanel className="flex flex-col gap-4 text-sm">
              <div className="rounded-lg border border-border bg-surface-secondary p-3">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">On hand</span>
                  <span className="font-medium tabular-nums">18 CTN</span>
                </div>
                <div className="mt-1 flex justify-between">
                  <span className="text-muted-foreground">Reorder level</span>
                  <span className="font-medium tabular-nums">30 CTN</span>
                </div>
                <div className="mt-1 flex justify-between">
                  <span className="text-muted-foreground">Suggested PO</span>
                  <span className="font-medium tabular-nums">
                    24 CTN ({formatINR("26880")})
                  </span>
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                Use this side sheet pattern for Work Hub task details, voucher previews,
                and quick stock inspections without leaving the register.
              </p>
            </SheetPanel>
            <SheetFooter>
              <SheetClose render={<Button variant="secondary" />}>
                Close
              </SheetClose>
              <SheetClose render={<Button variant="primary" />}>
                Create Purchase Order
              </SheetClose>
            </SheetFooter>
          </SheetPopup>
        </Sheet>

        <AlertDialog>
          <AlertDialogTrigger
            render={<Button variant="secondary" tone="critical" />}
          >
            <TrashIcon className="size-4" />
            <span>Destructive Confirm</span>
          </AlertDialogTrigger>
          <AlertDialogPopup>
            <AlertDialogHeader>
              <AlertDialogTitle>Archive stock item?</AlertDialogTitle>
              <AlertDialogDescription>
                SKU-AR-415 (Cold-Pressed Mustard Oil) has 0 closing balance. Posted
                vouchers remain intact in the ledger.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogClose render={<Button variant="secondary" />}>
                Cancel
              </AlertDialogClose>
              <AlertDialogClose
                render={<Button variant="primary" tone="critical" />}
              >
                Archive Item
              </AlertDialogClose>
            </AlertDialogFooter>
          </AlertDialogPopup>
        </AlertDialog>

        {savedNotice ? (
          <Badge variant="success-light" className="gap-1">
            <CheckCircle2Icon className="size-3" />
            <span>Reorder updated to {reorderQty} CTN</span>
          </Badge>
        ) : null}
      </FramePanel>
    </Frame>
  );
}
