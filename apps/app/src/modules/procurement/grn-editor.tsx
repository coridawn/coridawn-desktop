"use client";

import React, { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Decimal from "decimal.js";
import type { IsoDate } from "@indisoftpro/contracts";
import type {
  GrnDetail,
  PurchaseOrderDetail,
  PurchaseOrderSummary,
} from "@indisoftpro/services/procurement";
import type { StockItemOption } from "@/app/(shell)/vouchers/actions";
import {
  cancelGrnAction,
  createGrnAction,
  getPurchaseOrderAction,
  type ProcurementMastersBundle,
} from "@/app/(shell)/purchases/actions";
import { QuickCreateItemDialog } from "@/modules/transactions/components/entry-flow/v3/dialogs/QuickCreateItemDialog";
import { Alert, AlertDescription } from "@indisoftpro/ui/components/ui/alert";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@indisoftpro/ui/components/patterns";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@indisoftpro/ui/components/ui/dialog";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { Money } from "@indisoftpro/ui/components/ui/money";
import { DateField } from "@indisoftpro/ui/components/ui/date-field";
import { DateText } from "@indisoftpro/ui/components/ui/date-text";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import { Table } from "@indisoftpro/ui/components/ui/table";
import { Textarea } from "@indisoftpro/ui/components/ui/textarea";
import {
  ArrowLeftIcon,
  PlusIcon,
  PrinterIcon,
  TrashIcon,
} from "@indisoftpro/ui/components/ui/icons";

type GrnLineState = {
  key: string;
  purchaseOrderLineId: string;
  stockItemId: string;
  itemName: string;
  unitSymbol: string;
  receivedQty: string;
  acceptedQty: string;
  rejectedQty: string;
  rejectionReason: string;
  rate: string;
  batchName: string;
  serialNumber: string;
  expiryDate: string;
  godownId: string;
};

function todayIso(): IsoDate {
  return new Date().toISOString().slice(0, 10) as IsoDate;
}

export function GrnEditor({
  masters,
  eligiblePos,
  initialPo = null,
  initialGrn = null,
}: {
  masters: ProcurementMastersBundle;
  eligiblePos: PurchaseOrderSummary[];
  initialPo?: PurchaseOrderDetail | null;
  initialGrn?: GrnDetail | null;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [itemsList, setItemsList] = useState(masters.stockItems);

  const [purchaseOrderId, setPurchaseOrderId] = useState(
    initialGrn?.purchaseOrderId ?? initialPo?.id ?? "",
  );
  const [supplierAccountId, setSupplierAccountId] = useState(
    initialGrn?.supplierAccountId ??
      initialPo?.supplierAccountId ??
      masters.suppliers[0]?.id ??
      "",
  );
  const [grnDate, setGrnDate] = useState<string>(initialGrn?.grnDate ?? todayIso());
  const [godownId, setGodownId] = useState(
    initialGrn?.godownId ??
      initialPo?.deliveryGodownId ??
      masters.godowns[0]?.id ??
      "",
  );
  const [supplierChallanNo, setSupplierChallanNo] = useState(
    initialGrn?.supplierChallanNo ?? "",
  );
  const [supplierChallanDate, setSupplierChallanDate] = useState(
    initialGrn?.supplierChallanDate ?? "",
  );
  const [ewayBillNo, setEwayBillNo] = useState(initialGrn?.ewayBillNo ?? "");
  const [vehicleNo, setVehicleNo] = useState(initialGrn?.vehicleNo ?? "");
  const [transporterName, setTransporterName] = useState(
    initialGrn?.transporterName ?? "",
  );
  const [notes, setNotes] = useState(initialGrn?.notes ?? "");

  const buildLinesFromPo = (po: PurchaseOrderDetail): GrnLineState[] =>
    po.lines
      .filter((l) => new Decimal(l.pendingReceiveQty).gt(0))
      .map((l) => ({
        key: l.id,
        purchaseOrderLineId: l.id,
        stockItemId: l.stockItemId ?? "",
        itemName: l.itemName,
        unitSymbol: l.unitSymbol ?? "Nos",
        receivedQty: l.pendingReceiveQty,
        acceptedQty: l.pendingReceiveQty,
        rejectedQty: "0.0000",
        rejectionReason: "",
        rate: l.rate,
        batchName: "",
        serialNumber: "",
        expiryDate: "",
        godownId: l.godownId ?? po.deliveryGodownId ?? godownId,
      }));

  const [lines, setLines] = useState<GrnLineState[]>(() => {
    if (initialGrn) {
      return initialGrn.lines.map((l) => ({
        key: l.id,
        purchaseOrderLineId: l.purchaseOrderLineId ?? "",
        stockItemId: l.stockItemId ?? "",
        itemName: l.itemName,
        unitSymbol: l.unitSymbol ?? "Nos",
        receivedQty: l.receivedQty,
        acceptedQty: l.acceptedQty,
        rejectedQty: l.rejectedQty,
        rejectionReason: l.rejectionReason ?? "",
        rate: l.rate,
        batchName: l.batchName ?? "",
        serialNumber: l.serialNumber ?? "",
        expiryDate: l.expiryDate ?? "",
        godownId: l.godownId ?? initialGrn.godownId ?? "",
      }));
    }
    if (initialPo) {
      const prefilled = buildLinesFromPo(initialPo);
      if (prefilled.length > 0) return prefilled;
    }
    return [
      {
        key: "grn-line-1",
        purchaseOrderLineId: "",
        stockItemId: "",
        itemName: "",
        unitSymbol: "Nos",
        receivedQty: "1",
        acceptedQty: "1",
        rejectedQty: "0",
        rejectionReason: "",
        rate: "0.00",
        batchName: "",
        serialNumber: "",
        expiryDate: "",
        godownId: masters.godowns[0]?.id ?? "",
      },
    ];
  });

  const [error, setError] = useState<string | null>(null);
  const [quickItemOpen, setQuickItemOpen] = useState(false);
  const [quickItemLineIndex, setQuickItemLineIndex] = useState<number | null>(null);
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");

  const isReadOnly = initialGrn !== null;

  const subtotal = useMemo(
    () =>
      lines
        .reduce(
          (sum, l) =>
            sum.plus(
              new Decimal(l.acceptedQty || "0").times(new Decimal(l.rate || "0")),
            ),
          new Decimal(0),
        )
        .toFixed(2),
    [lines],
  );

  const handleSelectPo = (poId: string) => {
    setPurchaseOrderId(poId);
    if (!poId) return;
    startTransition(async () => {
      const res = await getPurchaseOrderAction(poId);
      if (!res.ok || !res.data) return;
      setSupplierAccountId(res.data.supplierAccountId);
      if (res.data.deliveryGodownId) setGodownId(res.data.deliveryGodownId);
      const poLines = buildLinesFromPo(res.data);
      if (poLines.length > 0) setLines(poLines);
    });
  };

  const handleSelectItem = (idx: number, stockItemId: string) => {
    const found = itemsList.find((i) => i.id === stockItemId);
    if (!found) return;
    setLines((prev) =>
      prev.map((l, i) =>
        i === idx
          ? {
              ...l,
              stockItemId: found.id,
              itemName: found.name,
              unitSymbol: found.unitSymbol ?? "Nos",
              rate: found.buyingPrice ?? l.rate,
            }
          : l,
      ),
    );
  };

  const handleQuickItemCreated = (created: StockItemOption) => {
    const mapped = {
      id: created.id,
      name: created.name,
      unitSymbol: created.baseUnit,
      hsnSac: created.hsnSac,
      gstRate: created.gstRate ?? "18.00",
      buyingPrice: created.standardCost,
      itemType: created.itemType,
      isBatchWise: false,
      isSerialWise: false,
    };
    setItemsList((prev) => [mapped, ...prev]);
    if (quickItemLineIndex !== null) {
      setLines((prev) =>
        prev.map((l, i) =>
          i === quickItemLineIndex
            ? {
                ...l,
                stockItemId: mapped.id,
                itemName: mapped.name,
                unitSymbol: mapped.unitSymbol ?? "Nos",
                rate: mapped.buyingPrice ?? l.rate,
              }
            : l,
        ),
      );
    }
    setQuickItemLineIndex(null);
  };

  const updateReceived = (idx: number, nextReceived: string) => {
    setLines((prev) =>
      prev.map((l, i) => {
        if (i !== idx) return l;
        const rec = new Decimal(nextReceived || "0");
        const rej = new Decimal(l.rejectedQty || "0");
        const acc = Decimal.max(0, rec.minus(rej));
        return { ...l, receivedQty: nextReceived, acceptedQty: acc.toFixed(4) };
      }),
    );
  };

  const updateRejected = (idx: number, nextRejected: string) => {
    setLines((prev) =>
      prev.map((l, i) => {
        if (i !== idx) return l;
        const rec = new Decimal(l.receivedQty || "0");
        const rej = new Decimal(nextRejected || "0");
        const acc = Decimal.max(0, rec.minus(rej));
        return { ...l, rejectedQty: nextRejected, acceptedQty: acc.toFixed(4) };
      }),
    );
  };

  const submitGrn = () => {
    setError(null);
    if (!supplierAccountId) {
      setError("Choose a supplier before posting this GRN.");
      return;
    }
    const valid = lines.filter((l) => l.itemName.trim().length > 0);
    if (!valid.length) {
      setError("Add at least one received item line.");
      return;
    }
    startTransition(async () => {
      const res = await createGrnAction({
        grnDate: grnDate as IsoDate,
        purchaseOrderId: purchaseOrderId || null,
        supplierAccountId,
        godownId: godownId || null,
        supplierChallanNo: supplierChallanNo || null,
        supplierChallanDate: supplierChallanDate
          ? (supplierChallanDate as IsoDate)
          : null,
        ewayBillNo: ewayBillNo || null,
        vehicleNo: vehicleNo || null,
        transporterName: transporterName || null,
        notes: notes || null,
        lines: valid.map((l) => ({
          purchaseOrderLineId: l.purchaseOrderLineId || null,
          stockItemId: l.stockItemId || null,
          itemName: l.itemName,
          unitSymbol: l.unitSymbol || null,
          godownId: l.godownId || godownId || null,
          receivedQty: l.receivedQty,
          acceptedQty: l.acceptedQty,
          rejectedQty: l.rejectedQty || "0",
          rejectionReason: l.rejectionReason || null,
          rate: l.rate,
          batchName: l.batchName || null,
          serialNumber: l.serialNumber || null,
          expiryDate: l.expiryDate ? (l.expiryDate as IsoDate) : null,
        })),
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      router.push(`/purchases/grn/${res.data.id}`);
      router.refresh();
    });
  };

  const handleCancelGrn = () => {
    if (!initialGrn) return;
    setError(null);
    startTransition(async () => {
      const res = await cancelGrnAction(initialGrn.id, cancelReason || "Cancelled");
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setCancelDialogOpen(false);
      router.refresh();
    });
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button size="sm" variant="ghost" render={<Link href="/purchases/grn" />}>
            <ArrowLeftIcon className="size-4" aria-hidden="true" />
            All GRNs
          </Button>
          {initialGrn && (
            <div className="flex items-center gap-2">
              <span className="text-base font-semibold tracking-tight text-foreground">
                {initialGrn.grnNumber}
              </span>
              <Badge
                variant={
                  initialGrn.status === "cancelled"
                    ? "destructive-light"
                    : initialGrn.status === "fully_billed"
                      ? "success-light"
                      : "info-light"
                }
              >
                {initialGrn.status.replace(/_/g, " ")}
              </Badge>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 print:hidden">
          {initialGrn && (
            <Button size="sm" variant="outline" onClick={() => window.print()}>
              <PrinterIcon className="size-4" aria-hidden="true" />
              Print
            </Button>
          )}
          {initialGrn &&
            (initialGrn.status === "posted" || initialGrn.status === "partially_billed") && (
              <Button
                size="sm"
                data-primary-cta=""
                render={<Link href={`/vouchers/new?flow=purchase&grnId=${initialGrn.id}`} />}
              >
                Create Purchase Bill
              </Button>
            )}
          {initialGrn && initialGrn.status === "posted" && (
            <Button
              size="sm"
              variant="destructive"
              onClick={() => setCancelDialogOpen(true)}
            >
              Cancel GRN
            </Button>
          )}
        </div>
      </div>

      {error && (
        <Alert variant="error">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {masters.settings.grnAccrualEnabled ? (
        <Alert variant="info">
          <AlertDescription>
            GRN Accrual mode is active: posting this GRN books physical stock and credits GRN Accrual (unbilled liability), cleanly cleared when the supplier bill posts.
          </AlertDescription>
        </Alert>
      ) : (
        <Alert variant="info">
          <AlertDescription>
            Stock inward is recorded immediately when this GRN posts without creating premature GST or supplier liability entries.
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-semibold">Receipt & transport details</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {!isReadOnly && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="grn-po" className="text-xs font-medium">
                Link Purchase Order (optional)
              </Label>
              <Select
                items={[
                  { value: "", label: "Standalone GRN" },
                  ...eligiblePos.map((po) => ({
                    value: po.id,
                    label: `${po.poNumber} · ${po.supplierName}`,
                  })),
                ]}
                value={purchaseOrderId}
                onValueChange={(v) => handleSelectPo(v ?? "")}
              >
                <SelectTrigger id="grn-po" size="sm">
                  <SelectValue placeholder="Standalone / Select PO" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">Standalone GRN</SelectItem>
                  {eligiblePos.map((po) => (
                    <SelectItem key={po.id} value={po.id}>
                      {po.poNumber} · {po.supplierName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="grn-supplier" className="text-xs font-medium">
              Supplier
            </Label>
            <Select
              items={masters.suppliers.map((s) => ({ value: s.id, label: s.name }))}
              value={supplierAccountId}
              onValueChange={(v) => setSupplierAccountId(v ?? "")}
              disabled={isReadOnly}
            >
              <SelectTrigger id="grn-supplier" size="sm">
                <SelectValue placeholder="Select supplier" />
              </SelectTrigger>
              <SelectContent>
                {masters.suppliers.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="grn-date" className="text-xs font-medium">
              Receipt date
            </Label>
            <DateField
              id="grn-date"
              value={grnDate}
              onChange={(val) => setGrnDate(val as IsoDate)}
              disabled={isReadOnly}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="grn-godown" className="text-xs font-medium">
              Receiving godown
            </Label>
            <Select
              items={masters.godowns.map((g) => ({ value: g.id, label: g.name }))}
              value={godownId}
              onValueChange={(v) => setGodownId(v ?? "")}
              disabled={isReadOnly}
            >
              <SelectTrigger id="grn-godown" size="sm">
                <SelectValue placeholder="Select godown" />
              </SelectTrigger>
              <SelectContent>
                {masters.godowns.map((g) => (
                  <SelectItem key={g.id} value={g.id}>
                    {g.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="grn-challan" className="text-xs font-medium">
              Supplier challan / DC #
            </Label>
            <Input
              id="grn-challan"
              size="sm"
              value={supplierChallanNo}
              onChange={(e) => setSupplierChallanNo(e.target.value)}
              placeholder="e.g. DC-2026-44"
              disabled={isReadOnly}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="grn-challan-date" className="text-xs font-medium">
              Challan date
            </Label>
            <DateField
              id="grn-challan-date"
              value={supplierChallanDate}
              onChange={(val) => setSupplierChallanDate(val as IsoDate)}
              disabled={isReadOnly}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="grn-eway" className="text-xs font-medium">
              e-Way bill #
            </Label>
            <Input
              id="grn-eway"
              size="sm"
              value={ewayBillNo}
              onChange={(e) => setEwayBillNo(e.target.value)}
              placeholder="12-digit EWB"
              disabled={isReadOnly}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="grn-vehicle" className="text-xs font-medium">
              Vehicle #
            </Label>
            <Input
              id="grn-vehicle"
              size="sm"
              value={vehicleNo}
              onChange={(e) => setVehicleNo(e.target.value)}
              placeholder="e.g. MH12AB1234"
              disabled={isReadOnly}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="grn-transporter" className="text-xs font-medium">
              Transporter
            </Label>
            <Input
              id="grn-transporter"
              size="sm"
              value={transporterName}
              onChange={(e) => setTransporterName(e.target.value)}
              disabled={isReadOnly}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle className="text-sm font-semibold">Received quantities & inspection</CardTitle>
          {!isReadOnly && (
            <Button
              size="xs"
              variant="outline"
              onClick={() =>
                setLines((prev) => [
                  ...prev,
                  {
                    key: `grn-line-${crypto.randomUUID()}`,
                    purchaseOrderLineId: "",
                    stockItemId: "",
                    itemName: "",
                    unitSymbol: "Nos",
                    receivedQty: "1",
                    acceptedQty: "1",
                    rejectedQty: "0",
                    rejectionReason: "",
                    rate: "0.00",
                    batchName: "",
                    serialNumber: "",
                    expiryDate: "",
                    godownId,
                  },
                ])
              }
            >
              <PlusIcon className="size-3.5" aria-hidden="true" />
              Add line
            </Button>
          )}
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <Table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-xs text-muted-foreground">
                  <th className="py-2 text-left font-medium">Item</th>
                  <th className="py-2 text-right font-medium">Received</th>
                  <th className="py-2 text-right font-medium">Accepted</th>
                  <th className="py-2 text-right font-medium">Rejected</th>
                  <th className="py-2 text-left font-medium">Rejection reason / Batch</th>
                  <th className="py-2 text-right font-medium">Rate</th>
                  {!isReadOnly && <th className="py-2 text-right font-medium"></th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {lines.map((line, idx) => (
                  <tr key={line.key} className="align-top">
                    <td className="py-2 pr-2 min-w-52">
                      <div className="flex items-center gap-1.5">
                        <Select
                          items={itemsList.map((it) => ({ value: it.id, label: it.name }))}
                          value={line.stockItemId}
                          onValueChange={(v) => v && handleSelectItem(idx, v)}
                          disabled={isReadOnly}
                        >
                          <SelectTrigger size="sm">
                            <SelectValue placeholder={line.itemName || "Select item"} />
                          </SelectTrigger>
                          <SelectContent>
                            {itemsList.map((it) => (
                              <SelectItem key={it.id} value={it.id}>
                                {it.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        {!isReadOnly && (
                          <Button
                            size="xs"
                            variant="ghost"
                            title="Quick-create item"
                            onClick={() => {
                              setQuickItemLineIndex(idx);
                              setQuickItemOpen(true);
                            }}
                          >
                            <PlusIcon className="size-3.5" aria-hidden="true" />
                          </Button>
                        )}
                      </div>
                    </td>
                    <td className="py-2 pr-2 w-24">
                      <Input
                        size="sm"
                        className="text-right tabular-nums"
                        value={line.receivedQty}
                        onChange={(e) => updateReceived(idx, e.target.value)}
                        disabled={isReadOnly}
                      />
                    </td>
                    <td className="py-2 pr-2 w-24">
                      <Input
                        size="sm"
                        className="text-right tabular-nums"
                        value={line.acceptedQty}
                        onChange={(e) =>
                          setLines((p) =>
                            p.map((x, i) => (i === idx ? { ...x, acceptedQty: e.target.value } : x)),
                          )
                        }
                        disabled={isReadOnly}
                      />
                    </td>
                    <td className="py-2 pr-2 w-24">
                      <Input
                        size="sm"
                        className="text-right tabular-nums"
                        value={line.rejectedQty}
                        onChange={(e) => updateRejected(idx, e.target.value)}
                        disabled={isReadOnly}
                      />
                    </td>
                    <td className="py-2 pr-2 min-w-44">
                      <div className="flex flex-col gap-1">
                        {new Decimal(line.rejectedQty || "0").gt(0) && (
                          <Input
                            size="sm"
                            placeholder="Rejection reason (required)"
                            value={line.rejectionReason}
                            onChange={(e) =>
                              setLines((p) =>
                                p.map((x, i) =>
                                  i === idx ? { ...x, rejectionReason: e.target.value } : x,
                                ),
                              )
                            }
                            disabled={isReadOnly}
                          />
                        )}
                        <div className="grid grid-cols-2 gap-1">
                          <Input
                            size="sm"
                            placeholder="Batch #"
                            value={line.batchName}
                            onChange={(e) =>
                              setLines((p) =>
                                p.map((x, i) =>
                                  i === idx ? { ...x, batchName: e.target.value } : x,
                                ),
                              )
                            }
                            disabled={isReadOnly}
                          />
                          <Input
                            size="sm"
                            placeholder="Serial #"
                            value={line.serialNumber}
                            onChange={(e) =>
                              setLines((p) =>
                                p.map((x, i) =>
                                  i === idx ? { ...x, serialNumber: e.target.value } : x,
                                ),
                              )
                            }
                            disabled={isReadOnly}
                          />
                        </div>
                      </div>
                    </td>
                    <td className="py-2 pr-2 w-28">
                      <Input
                        size="sm"
                        className="text-right tabular-nums"
                        value={line.rate}
                        onChange={(e) =>
                          setLines((p) =>
                            p.map((x, i) => (i === idx ? { ...x, rate: e.target.value } : x)),
                          )
                        }
                        disabled={isReadOnly}
                      />
                    </td>
                    {!isReadOnly && (
                      <td className="py-2 text-right">
                        {lines.length > 1 && (
                          <Button
                            size="xs"
                            variant="ghost"
                            onClick={() => setLines((p) => p.filter((_, i) => i !== idx))}
                          >
                            <TrashIcon className="size-3.5" aria-hidden="true" />
                          </Button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </Table>

          <div className="flex items-center justify-between border-t border-border pt-3 text-sm">
            <span className="text-xs text-muted-foreground">Accepted goods valuation</span>
            <Money value={subtotal} tabular />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="grn-notes" className="text-xs font-medium">
              Inspection notes
            </Label>
            <Textarea
              id="grn-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              disabled={isReadOnly}
            />
          </div>

          {!isReadOnly && (
            <div className="flex justify-end gap-2 print:hidden">
              <Button
                size="sm"
                data-primary-cta=""
                onClick={submitGrn}
                disabled={isPending}
              >
                Post Goods Receipt Note
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {initialGrn && initialGrn.linkedBills.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-semibold">
              Linked Purchase Bills ({initialGrn.linkedBills.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {initialGrn.linkedBills.map((b) => (
              <div
                key={b.voucherId}
                className="flex items-center justify-between border-b border-border/50 pb-2 text-xs last:border-0"
              >
                <div className="flex items-center gap-2">
                  <Link
                    href={`/vouchers/${b.voucherId}`}
                    className="font-medium text-primary hover:underline"
                  >
                    {b.voucherNumber}
                  </Link>
                  <DateText value={b.date} />
                </div>
                <Money value={b.totalAmount} tabular />
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <QuickCreateItemDialog
        open={quickItemOpen}
        onOpenChange={setQuickItemOpen}
        onItemCreated={handleQuickItemCreated}
      />

      <Dialog open={cancelDialogOpen} onOpenChange={setCancelDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cancel Goods Receipt Note</DialogTitle>
            <DialogDescription>
              Reverses stock inward movements and restores pending quantities on any linked Purchase Order.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="grn-cancel-reason" className="text-xs font-medium">
              Cancellation reason
            </Label>
            <Textarea
              id="grn-cancel-reason"
              rows={2}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="e.g. Wrong consignment logged"
            />
          </div>
          <DialogFooter>
            <Button size="sm" variant="outline" onClick={() => setCancelDialogOpen(false)}>
              Back
            </Button>
            <Button
              size="sm"
              variant="destructive"
              onClick={handleCancelGrn}
              disabled={isPending}
            >
              Confirm cancel
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
