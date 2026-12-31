"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Decimal from "decimal.js";
import type {
  BillableSalesLine,
  BillableSalesSource,
} from "@coridawn/services/cpc";
import { listBillableSalesSourcesAction } from "@/app/(shell)/sales/orders/actions";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Alert, AlertDescription } from "@coridawn/ui/components/ui/alert";
import { Button } from "@coridawn/ui/components/ui/button";
import { Checkbox } from "@coridawn/ui/components/ui/checkbox";
import { DateText } from "@coridawn/ui/components/ui/date-text";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogTitle,
} from "@coridawn/ui/components/ui/dialog";
import { FileTextIcon } from "@coridawn/ui/components/ui/icons";
import { Quantity } from "@coridawn/ui/components/ui/quantity";
import { Skeleton } from "@coridawn/ui/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@coridawn/ui/components/ui/table";
import { EmptyState } from "@coridawn/ui/components/patterns/states";

export interface ImportedSalesSourcePayload {
  customerAccountId: string;
  salesOrderId: string | null;
  deliveryNoteId: string | null;
  sourceLabel: string;
  salesperson: string | null;
  creditDays: number | null;
  placeOfSupply: string | null;
  costCentreId: string | null;
  profitCentreId: string | null;
  internalOrderId: string | null;
  lines: BillableSalesLine[];
}

export function SalesInvoiceMatchPanel({
  customerAccountId,
  initialSoId,
  initialDeliveryNoteId,
  linkedLabel,
  onApplyImported,
  onClearLink,
}: {
  customerAccountId: string;
  initialSoId?: string | null;
  initialDeliveryNoteId?: string | null;
  linkedLabel: string | null;
  onApplyImported: (payload: ImportedSalesSourcePayload) => void;
  onClearLink: () => void;
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [sources, setSources] = useState<BillableSalesSource[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isFetching, setIsFetching] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [didAutoLoad, setDidAutoLoad] = useState(false);

  const loadSources = useCallback(async () => {
    setIsFetching(true);
    setFetchError(null);
    try {
      const res = await listBillableSalesSourcesAction(
        customerAccountId || undefined,
      );
      if (res.ok) {
        setSources(res.data);
      } else {
        setFetchError(
          res.error || "Could not load open sales orders or delivery notes.",
        );
      }
    } catch (err) {
      setFetchError(
        err instanceof Error
          ? err.message
          : "Could not load open sales orders or delivery notes.",
      );
    } finally {
      setIsFetching(false);
    }
  }, [customerAccountId]);

  const applySelection = useCallback(
    (chosenSources: BillableSalesSource[]) => {
      if (chosenSources.length === 0) return;
      const firstCustomerId = chosenSources[0]!.customerAccountId;
      const sameCustomer = chosenSources.filter(
        (s) => s.customerAccountId === firstCustomerId,
      );
      const allLines = sameCustomer.flatMap((s) => s.lines);
      const firstDn = sameCustomer.find(
        (s) => s.sourceType === "delivery_note",
      );
      const firstSo = sameCustomer.find((s) => s.salesOrderId);
      onApplyImported({
        customerAccountId: firstCustomerId,
        salesOrderId: firstSo?.salesOrderId ?? null,
        deliveryNoteId: firstDn?.id ?? null,
        sourceLabel: sameCustomer.map((s) => s.number).join(", "),
        salesperson:
          sameCustomer.find((s) => s.salesperson)?.salesperson ?? null,
        creditDays:
          sameCustomer.find((s) => s.creditDays !== null)?.creditDays ?? null,
        placeOfSupply:
          sameCustomer.find((s) => s.placeOfSupply)?.placeOfSupply ?? null,
        costCentreId:
          allLines.find((l) => l.costCentreId)?.costCentreId ??
          sameCustomer[0]?.costCentreId ??
          null,
        profitCentreId:
          allLines.find((l) => l.profitCentreId)?.profitCentreId ??
          sameCustomer[0]?.profitCentreId ??
          null,
        internalOrderId:
          allLines.find((l) => l.internalOrderId)?.internalOrderId ??
          sameCustomer[0]?.internalOrderId ??
          null,
        lines: allLines,
      });
      setModalOpen(false);
      setSelectedIds([]);
    },
    [onApplyImported],
  );

  useEffect(() => {
    if (didAutoLoad || (!initialSoId && !initialDeliveryNoteId)) return;
    setDidAutoLoad(true);
    void (async () => {
      const res = await listBillableSalesSourcesAction();
      if (!res.ok) return;
      const target = res.data.find(
        (s) =>
          (initialDeliveryNoteId &&
            s.sourceType === "delivery_note" &&
            s.id === initialDeliveryNoteId) ||
          (initialSoId && s.salesOrderId === initialSoId),
      );
      if (target) applySelection([target]);
    })();
  }, [applySelection, didAutoLoad, initialDeliveryNoteId, initialSoId]);

  const chosenSources = useMemo(
    () => sources.filter((s) => selectedIds.includes(s.id)),
    [selectedIds, sources],
  );

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface/60 px-4 py-2 sm:px-6 voucher-no-print">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <Button
          type="button"
          size="sm"
          variant="secondary"
          onClick={() => {
            void loadSources();
            setModalOpen(true);
          }}
        >
          <FileTextIcon className="size-3.5" aria-hidden="true" />
          <span className="truncate">Import from SO / Challan</span>
        </Button>
        {!customerAccountId && !linkedLabel && (
          <span className="text-muted-foreground">
            Pick an open Sales Order or Delivery Challan to carry lines, splits
            &amp; salesperson
          </span>
        )}
        {linkedLabel && (
          <>
            <Badge variant="info-light">Carried from {linkedLabel}</Badge>
            <Button
              type="button"
              size="sm"
              variant="tertiary"
              onClick={onClearLink}
            >
              Unlink
            </Button>
          </>
        )}
      </div>

      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>
              Import from Sales Order or Delivery Challan
            </DialogTitle>
            <DialogDescription>
              Selected documents carry remaining open quantities, Profit
              Centres, Cost Centre split ratios, Warehouses, and Salesperson
              automatically.
            </DialogDescription>
          </DialogHeader>
          <DialogPanel>
            {fetchError ? (
              <Alert variant="error">
                <AlertDescription>{fetchError}</AlertDescription>
              </Alert>
            ) : isFetching ? (
              <div className="flex flex-col gap-2 py-4">
                <Skeleton className="h-9 w-full" />
                <Skeleton className="h-9 w-full" />
                <Skeleton className="h-9 w-full" />
              </div>
            ) : sources.length === 0 ? (
              <EmptyState
                illustration="sales-orders-empty"
                illustrationSize="sm"
                icon={FileTextIcon}
                title="No open sales orders or delivery notes"
                description="Create a confirmed Sales Order or Delivery Challan first, or add line items manually."
              />
            ) : (
              <Table className="w-full text-xs">
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-8" />
                    <TableHead className="w-10 text-left text-xs text-muted-foreground/75 tabular-nums">
                      #
                    </TableHead>
                    <TableHead>Document</TableHead>
                    <TableHead>Customer</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead className="text-right">Open Qty</TableHead>
                    <TableHead>Lines</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sources.map((src, rowIdx) => {
                    const checked = selectedIds.includes(src.id);
                    const totalQty = src.lines
                      .reduce(
                        (sum, l) =>
                          sum.plus(new Decimal(l.remainingBillableQty || "0")),
                        new Decimal(0),
                      )
                      .toString();
                    return (
                      <TableRow key={src.id}>
                        <TableCell>
                          <Checkbox
                            checked={checked}
                            aria-label={`Select ${src.number}`}
                            onCheckedChange={(val) => {
                              setSelectedIds((prev) =>
                                val === true
                                  ? [...prev, src.id]
                                  : prev.filter((id) => id !== src.id),
                              );
                            }}
                          />
                        </TableCell>
                        <TableCell className="w-10 text-left text-xs text-muted-foreground/80 tabular-nums">
                          {rowIdx + 1}
                        </TableCell>
                        <TableCell className="font-medium text-foreground">
                          <div className="flex items-center gap-2">
                            <span>{src.number}</span>
                            <Badge variant="outline">
                              {src.sourceType === "delivery_note"
                                ? "Challan"
                                : "Sales Order"}
                            </Badge>
                          </div>
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {src.customerName}
                        </TableCell>
                        <TableCell className="tabular-nums text-muted-foreground">
                          <DateText value={src.date} />
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          <Quantity decimals={2} value={totalQty} />
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {src.lines.length} line(s)
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </DialogPanel>
          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={chosenSources.length === 0}
              onClick={() => applySelection(chosenSources)}
            >
              Import{" "}
              {chosenSources.length > 0 ? `(${chosenSources.length})` : ""}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
