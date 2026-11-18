"use client";

import React, { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Decimal from "decimal.js";
import type { IsoDate } from "@indisoftpro/contracts";
import type {
  PurchaseOrderDetail,
  PoStatus,
} from "@indisoftpro/services/procurement";
import type { StockItemOption } from "@/app/(shell)/vouchers/actions";
import {
  approvePurchaseOrderAction,
  closeOrCancelPurchaseOrderAction,
  savePurchaseOrderAction,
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
import { Quantity } from "@indisoftpro/ui/components/ui/quantity";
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
  CheckIcon,
  PlusIcon,
  PrinterIcon,
  TrashIcon,
} from "@indisoftpro/ui/components/ui/icons";

type LineState = {
  key: string;
  stockItemId: string;
  itemName: string;
  hsnSac: string;
  unitSymbol: string;
  orderedQty: string;
  rate: string;
  discount: string;
  gstRate: string;
  godownId: string;
};

const PO_BADGE_MAP: Record<PoStatus, "success-light" | "warning-light" | "info-light" | "destructive-light" | "secondary"> = {
  draft: "secondary",
  pending_approval: "warning-light",
  approved: "info-light",
  partially_received: "warning-light",
  fully_received: "success-light",
  closed: "secondary",
  cancelled: "destructive-light",
};

function todayIso(): IsoDate {
  return new Date().toISOString().slice(0, 10) as IsoDate;
}

export function PurchaseOrderEditor({
  masters,
  initialPo = null,
}: {
  masters: ProcurementMastersBundle;
  initialPo?: PurchaseOrderDetail | null;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [itemsList, setItemsList] = useState(masters.stockItems);

  const [supplierAccountId, setSupplierAccountId] = useState(
    initialPo?.supplierAccountId ?? masters.suppliers[0]?.id ?? "",
  );
  const [poDate, setPoDate] = useState<string>(initialPo?.poDate ?? todayIso());
  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState<string>(
    initialPo?.expectedDeliveryDate ?? "",
  );
  const [deliveryGodownId, setDeliveryGodownId] = useState<string>(
    initialPo?.deliveryGodownId ?? masters.godowns[0]?.id ?? "",
  );
  const [referenceNo, setReferenceNo] = useState(initialPo?.referenceNo ?? "");
  const [paymentTerms, setPaymentTerms] = useState(initialPo?.paymentTerms ?? "Net 30 days");
  const [notes, setNotes] = useState(initialPo?.notes ?? "");
  const [lines, setLines] = useState<LineState[]>(
    initialPo?.lines.length
      ? initialPo.lines.map((l) => ({
          key: l.id,
          stockItemId: l.stockItemId ?? "",
          itemName: l.itemName,
          hsnSac: l.hsnSac ?? "",
          unitSymbol: l.unitSymbol ?? "Nos",
          orderedQty: l.orderedQty,
          rate: l.rate,
          discount: l.discount,
          gstRate: l.gstRate,
          godownId: l.godownId ?? "",
        }))
      : [
          {
            key: `po-line-1`,
            stockItemId: "",
            itemName: "",
            hsnSac: "",
            unitSymbol: "Nos",
            orderedQty: "1",
            rate: "0.00",
            discount: "0.00",
            gstRate: "18.00",
            godownId: masters.godowns[0]?.id ?? "",
          },
        ],
  );

  const [error, setError] = useState<string | null>(null);
  const [quickItemOpen, setQuickItemOpen] = useState(false);
  const [quickItemLineIndex, setQuickItemLineIndex] = useState<number | null>(null);
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelMode, setCancelMode] = useState<"cancel" | "close">("cancel");

  const isLockedForEdit =
    initialPo !== null &&
    ["partially_received", "fully_received", "closed", "cancelled"].includes(initialPo.status);

  const totals = useMemo(() => {
    let subtotal = new Decimal(0);
    let taxTotal = new Decimal(0);
    for (const l of lines) {
      const qty = new Decimal(l.orderedQty || "0");
      const rate = new Decimal(l.rate || "0");
      const disc = new Decimal(l.discount || "0");
      const taxable = Decimal.max(0, qty.times(rate).minus(disc));
      const gst = taxable.times(new Decimal(l.gstRate || "0")).div(100);
      subtotal = subtotal.plus(taxable);
      taxTotal = taxTotal.plus(gst);
    }
    return {
      subtotal: subtotal.toFixed(2),
      taxTotal: taxTotal.toFixed(2),
      grandTotal: subtotal.plus(taxTotal).toFixed(2),
    };
  }, [lines]);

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
              hsnSac: found.hsnSac ?? "",
              unitSymbol: found.unitSymbol ?? "Nos",
              rate: found.buyingPrice ?? l.rate,
              gstRate: found.gstRate ?? "18.00",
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
                hsnSac: mapped.hsnSac ?? "",
                unitSymbol: mapped.unitSymbol ?? "Nos",
                rate: mapped.buyingPrice ?? l.rate,
                gstRate: mapped.gstRate ?? "18.00",
              }
            : l,
        ),
      );
    }
    setQuickItemLineIndex(null);
  };

  const submitPo = (submitForApproval: boolean) => {
    setError(null);
    if (!supplierAccountId) {
      setError("Choose a supplier before saving this purchase order.");
      return;
    }
    const validLines = lines.filter((l) => l.itemName.trim().length > 0);
    if (!validLines.length) {
      setError("Add at least one item line to the purchase order.");
      return;
    }
    startTransition(async () => {
      const res = await savePurchaseOrderAction(
        {
          poDate: poDate as IsoDate,
          expectedDeliveryDate: expectedDeliveryDate ? (expectedDeliveryDate as IsoDate) : null,
          supplierAccountId,
          deliveryGodownId: deliveryGodownId || null,
          referenceNo: referenceNo || null,
          paymentTerms: paymentTerms || null,
          notes: notes || null,
          submitForApproval,
          lines: validLines.map((l) => ({
            stockItemId: l.stockItemId || null,
            itemName: l.itemName,
            hsnSac: l.hsnSac || null,
            unitSymbol: l.unitSymbol || null,
            orderedQty: l.orderedQty,
            rate: l.rate,
            discount: l.discount,
            gstRate: l.gstRate,
            godownId: l.godownId || deliveryGodownId || null,
          })),
        },
        initialPo?.id,
      );
      if (!res.ok) {
        setError(res.error);
        return;
      }
      router.push(`/purchases/orders/${res.data.id}`);
      router.refresh();
    });
  };

  const handleApprove = () => {
    if (!initialPo) return;
    setError(null);
    startTransition(async () => {
      const res = await approvePurchaseOrderAction(initialPo.id);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      router.refresh();
    });
  };

  const handleConfirmCloseOrCancel = () => {
    if (!initialPo) return;
    setError(null);
    startTransition(async () => {
      const res = await closeOrCancelPurchaseOrderAction(
        initialPo.id,
        cancelMode,
        cancelReason || undefined,
      );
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
          <Button size="sm" variant="ghost" render={<Link href="/purchases/orders" />}>
            <ArrowLeftIcon className="size-4" aria-hidden="true" />
            All POs
          </Button>
          {initialPo && (
            <div className="flex items-center gap-2">
              <span className="text-base font-semibold tracking-tight text-foreground">
                {initialPo.poNumber}
              </span>
              <Badge variant={PO_BADGE_MAP[initialPo.status]}>
                {initialPo.status.replace(/_/g, " ")}
              </Badge>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
          {initialPo && (
            <Button size="sm" variant="outline" onClick={() => window.print()}>
              <PrinterIcon className="size-4" aria-hidden="true" />
              Print
            </Button>
          )}
          {initialPo &&
            (initialPo.status === "draft" || initialPo.status === "pending_approval") && (
              <Button size="sm" onClick={handleApprove} disabled={isPending}>
                <CheckIcon className="size-4" aria-hidden="true" />
                Approve PO
              </Button>
            )}
          {initialPo &&
            (initialPo.status === "approved" || initialPo.status === "partially_received") && (
              <Button
                size="sm"
                data-primary-cta=""
                render={<Link href={`/purchases/grn/new?poId=${initialPo.id}`} />}
              >
                Receive GRN
              </Button>
            )}
          {initialPo &&
            ["approved", "partially_received", "fully_received"].includes(initialPo.status) && (
              <Button
                size="sm"
                variant="outline"
                render={<Link href={`/vouchers/new?flow=purchase&poId=${initialPo.id}`} />}
              >
                Create Purchase Bill
              </Button>
            )}
          {initialPo && initialPo.status !== "cancelled" && initialPo.status !== "closed" && (
            <>
              {initialPo.status === "partially_received" && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setCancelMode("close");
                    setCancelDialogOpen(true);
                  }}
                >
                  Close PO
                </Button>
              )}
              {(initialPo.status === "draft" ||
                initialPo.status === "pending_approval" ||
                initialPo.status === "approved") && (
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={() => {
                    setCancelMode("cancel");
                    setCancelDialogOpen(true);
                  }}
                >
                  Cancel PO
                </Button>
              )}
            </>
          )}
        </div>
      </div>

      {error && (
        <Alert variant="error">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {masters.settings.poApprovalEnabled && (
        <Alert variant="info">
          <AlertDescription>
            Approval rule active: POs of <Money value={masters.settings.poApprovalThreshold} tabular /> or more require manager/accountant sign-off before GRN receipt.
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-semibold">Supplier & order terms</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="po-supplier" className="text-xs font-medium">
              Supplier
            </Label>
            <Select
              items={masters.suppliers.map((s) => ({ value: s.id, label: s.name }))}
              value={supplierAccountId}
              onValueChange={(v) => setSupplierAccountId(v ?? "")}
              disabled={isLockedForEdit}
            >
              <SelectTrigger id="po-supplier" size="sm">
                <SelectValue placeholder="Choose supplier" />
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
            <Label htmlFor="po-date" className="text-xs font-medium">
              PO Date
            </Label>
            <DateField
              id="po-date"
              value={poDate}
              onChange={(val) => setPoDate(val as IsoDate)}
              disabled={isLockedForEdit}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="po-expected-date" className="text-xs font-medium">
              Expected delivery date
            </Label>
            <DateField
              id="po-expected-date"
              value={expectedDeliveryDate}
              onChange={(val) => setExpectedDeliveryDate(val as IsoDate)}
              disabled={isLockedForEdit}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="po-godown" className="text-xs font-medium">
              Delivery godown
            </Label>
            <Select
              items={masters.godowns.map((g) => ({ value: g.id, label: g.name }))}
              value={deliveryGodownId}
              onValueChange={(v) => setDeliveryGodownId(v ?? "")}
              disabled={isLockedForEdit}
            >
              <SelectTrigger id="po-godown" size="sm">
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
            <Label htmlFor="po-ref" className="text-xs font-medium">
              Quotation / reference #
            </Label>
            <Input
              id="po-ref"
              size="sm"
              value={referenceNo}
              onChange={(e) => setReferenceNo(e.target.value)}
              placeholder="e.g. QTN-8821"
              disabled={isLockedForEdit}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="po-terms" className="text-xs font-medium">
              Payment terms
            </Label>
            <Input
              id="po-terms"
              size="sm"
              value={paymentTerms}
              onChange={(e) => setPaymentTerms(e.target.value)}
              placeholder="e.g. Net 30 days"
              disabled={isLockedForEdit}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle className="text-sm font-semibold">Order line items</CardTitle>
          {!isLockedForEdit && (
            <Button
              size="xs"
              variant="outline"
              onClick={() =>
                setLines((prev) => [
                  ...prev,
                  {
                    key: `po-line-${crypto.randomUUID()}`,
                    stockItemId: "",
                    itemName: "",
                    hsnSac: "",
                    unitSymbol: "Nos",
                    orderedQty: "1",
                    rate: "0.00",
                    discount: "0.00",
                    gstRate: "18.00",
                    godownId: deliveryGodownId,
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
                  <th className="py-2 text-left font-medium">HSN</th>
                  <th className="py-2 text-right font-medium">Qty</th>
                  <th className="py-2 text-right font-medium">Rate</th>
                  <th className="py-2 text-right font-medium">GST %</th>
                  <th className="py-2 text-right font-medium">Line total</th>
                  {!isLockedForEdit && <th className="py-2 text-right font-medium"></th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {lines.map((line, idx) => {
                  const qty = new Decimal(line.orderedQty || "0");
                  const rate = new Decimal(line.rate || "0");
                  const disc = new Decimal(line.discount || "0");
                  const taxable = Decimal.max(0, qty.times(rate).minus(disc));
                  const total = taxable.plus(
                    taxable.times(new Decimal(line.gstRate || "0")).div(100),
                  );
                  return (
                    <tr key={line.key} className="align-top">
                      <td className="py-2 pr-2 min-w-56">
                        <div className="flex items-center gap-1.5">
                          <Select
                            items={itemsList.map((it) => ({ value: it.id, label: it.name }))}
                            value={line.stockItemId}
                            onValueChange={(val) => val && handleSelectItem(idx, val)}
                            disabled={isLockedForEdit}
                          >
                            <SelectTrigger size="sm">
                              <SelectValue placeholder={line.itemName || "Pick item"} />
                            </SelectTrigger>
                            <SelectContent>
                              {itemsList.map((it) => (
                                <SelectItem key={it.id} value={it.id}>
                                  {it.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          {!isLockedForEdit && (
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
                          value={line.hsnSac}
                          onChange={(e) =>
                            setLines((p) =>
                              p.map((x, i) => (i === idx ? { ...x, hsnSac: e.target.value } : x)),
                            )
                          }
                          disabled={isLockedForEdit}
                        />
                      </td>
                      <td className="py-2 pr-2 w-24">
                        <Input
                          size="sm"
                          className="text-right tabular-nums"
                          value={line.orderedQty}
                          onChange={(e) =>
                            setLines((p) =>
                              p.map((x, i) =>
                                i === idx ? { ...x, orderedQty: e.target.value } : x,
                              ),
                            )
                          }
                          disabled={isLockedForEdit}
                        />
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
                          disabled={isLockedForEdit}
                        />
                      </td>
                      <td className="py-2 pr-2 w-20">
                        <Input
                          size="sm"
                          className="text-right tabular-nums"
                          value={line.gstRate}
                          onChange={(e) =>
                            setLines((p) =>
                              p.map((x, i) => (i === idx ? { ...x, gstRate: e.target.value } : x)),
                            )
                          }
                          disabled={isLockedForEdit}
                        />
                      </td>
                      <td className="py-2 pr-2 text-right font-medium tabular-nums">
                        <Money value={total.toFixed(2)} tabular />
                      </td>
                      {!isLockedForEdit && (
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
                  );
                })}
              </tbody>
            </Table>

          <div className="flex flex-col items-end gap-1 border-t border-border pt-3 text-sm">
            <div className="flex w-64 justify-between text-xs text-muted-foreground">
              <span>Taxable subtotal</span>
              <Money value={totals.subtotal} tabular />
            </div>
            <div className="flex w-64 justify-between text-xs text-muted-foreground">
              <span>Estimated GST</span>
              <Money value={totals.taxTotal} tabular />
            </div>
            <div className="flex w-64 justify-between font-semibold text-foreground">
              <span>Order total</span>
              <Money value={totals.grandTotal} tabular />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="po-notes" className="text-xs font-medium">
              Notes / delivery instructions
            </Label>
            <Textarea
              id="po-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              disabled={isLockedForEdit}
            />
          </div>

          {!isLockedForEdit && (
            <div className="flex items-center justify-end gap-2 print:hidden">
              <Button
                size="sm"
                variant="outline"
                onClick={() => submitPo(false)}
                disabled={isPending}
              >
                Save draft
              </Button>
              <Button
                size="sm"
                data-primary-cta=""
                onClick={() => submitPo(true)}
                disabled={isPending}
              >
                {initialPo ? "Update & submit PO" : "Submit purchase order"}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {initialPo && (initialPo.linkedGrns.length > 0 || initialPo.linkedBills.length > 0) && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm font-semibold">
                Linked Goods Receipt Notes ({initialPo.linkedGrns.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
              {initialPo.linkedGrns.map((g) => (
                <div
                  key={g.id}
                  className="flex items-center justify-between border-b border-border/50 pb-2 text-xs last:border-0"
                >
                  <div className="flex flex-col">
                    <Link
                      href={`/purchases/grn/${g.id}`}
                      className="font-medium text-primary hover:underline"
                    >
                      {g.grnNumber}
                    </Link>
                    <span className="text-muted-foreground">
                      <DateText value={g.grnDate} /> · Accepted{" "}
                      <Quantity decimals={2} value={g.acceptedQtyTotal} />
                    </span>
                  </div>
                  <Badge variant="outline">{g.status.replace(/_/g, " ")}</Badge>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-sm font-semibold">
                Linked Purchase Bills ({initialPo.linkedBills.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
              {initialPo.linkedBills.map((b) => (
                <div
                  key={b.voucherId}
                  className="flex items-center justify-between border-b border-border/50 pb-2 text-xs last:border-0"
                >
                  <Link
                    href={`/vouchers/${b.voucherId}`}
                    className="font-medium text-primary hover:underline"
                  >
                    {b.voucherNumber}
                  </Link>
                  <Money value={b.totalAmount} tabular />
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}

      <QuickCreateItemDialog
        open={quickItemOpen}
        onOpenChange={setQuickItemOpen}
        onItemCreated={handleQuickItemCreated}
      />

      <Dialog open={cancelDialogOpen} onOpenChange={setCancelDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {cancelMode === "cancel" ? "Cancel purchase order" : "Close purchase order"}
            </DialogTitle>
            <DialogDescription>
              {cancelMode === "cancel"
                ? "Cancelled orders remain in your audit trail but cannot receive goods or bills."
                : "Closing marks any remaining unreceived quantities complete."}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="po-cancel-reason" className="text-xs font-medium">
              Reason
            </Label>
            <Textarea
              id="po-cancel-reason"
              rows={2}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Explain why this PO is being closed or cancelled..."
            />
          </div>
          <DialogFooter>
            <Button size="sm" variant="outline" onClick={() => setCancelDialogOpen(false)}>
              Back
            </Button>
            <Button
              size="sm"
              variant={cancelMode === "cancel" ? "destructive" : "default"}
              onClick={handleConfirmCloseOrCancel}
              disabled={isPending}
            >
              Confirm {cancelMode}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
