"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Decimal from "decimal.js";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { DateText } from "@coridawn/ui/components/ui/date-text";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@coridawn/ui/components/ui/dialog";
import {
  Frame,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from "@coridawn/ui/components/ui/frame";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";
import { Money } from "@coridawn/ui/components/ui/money";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@coridawn/ui/components/ui/table";
import { toastManager } from "@coridawn/ui/components/ui/toast";
import { PrinterIcon } from "@coridawn/ui/components/ui/icons";
import { SalesOrderPrint } from "@/components/print/sales-order-print";
import { SceneHeader } from "@/components/shell/scene-header";
import {
  actOnSalesOrderApprovalAction,
  cancelSalesOrderAction,
  createDeliveryNoteAction,
  createInvoiceFromSoAction,
  receiveOrderAdvanceAction,
  submitSalesOrderAction,
} from "@/app/(shell)/sales/orders/actions";
import { useCompanyHref } from "@/lib/company-urls";

export interface SalesOrderDetailProps {
  order: {
    id: string;
    orderNumber: string;
    orderDate: string;
    expectedDeliveryDate: string | null;
    status: string;
    totalAmount: string;
    notes: string | null;
    cancellationReason: string | null;
  };
  customer: { id: string; name: string };
  lines: Array<{
    id: string;
    lineNo: number;
    description: string;
    orderedQty: string;
    deliveredQty: string;
    invoicedQty: string;
    reservedQty: string;
    unitSymbol?: string | null;
    conversionFactor?: string | null;
    baseQty?: string | null;
    baseUnit?: string | null;
    rate: string;
    lineTotal: string;
  }>;
  approvals: Array<{
    id: string;
    stepNo: number;
    status: string;
    comment: string | null;
  }>;
  links: Array<{
    id: string;
    targetType: string;
    targetId: string;
  }>;
  salesAccountId: string | null;
  cashOrBankAccountId: string | null;
  canEdit: boolean;
}

function statusVariant(
  status: string,
):
  | "success-light"
  | "warning-light"
  | "destructive-light"
  | "info-light"
  | "secondary" {
  switch (status) {
    case "confirmed":
    case "invoiced":
    case "closed":
    case "approved":
      return "success-light";
    case "pending_approval":
    case "partially_delivered":
    case "partially_invoiced":
      return "warning-light";
    case "cancelled":
    case "rejected":
      return "destructive-light";
    default:
      return "info-light";
  }
}

export function SalesOrderDetail({
  order,
  customer,
  lines,
  approvals,
  links,
  salesAccountId,
  cashOrBankAccountId,
  canEdit,
}: SalesOrderDetailProps) {
  const router = useRouter();
  const hrefFor = useCompanyHref();
  const [busy, setBusy] = React.useState(false);

  const [deliveryOpen, setDeliveryOpen] = React.useState(false);
  const [deliveryQtys, setDeliveryQtys] = React.useState<
    Record<string, string>
  >(() =>
    Object.fromEntries(
      lines.map((l) => [
        l.id,
        Math.max(0, Number(l.orderedQty) - Number(l.deliveredQty)).toString(),
      ]),
    ),
  );

  const [invoiceOpen, setInvoiceOpen] = React.useState(false);
  const [invoiceQtys, setInvoiceQtys] = React.useState<Record<string, string>>(
    () =>
      Object.fromEntries(
        lines.map((l) => [
          l.id,
          Math.max(0, Number(l.orderedQty) - Number(l.invoicedQty)).toString(),
        ]),
      ),
  );

  const [advanceOpen, setAdvanceOpen] = React.useState(false);
  const [advanceAmount, setAdvanceAmount] = React.useState("1000.00");

  const [cancelOpen, setCancelOpen] = React.useState(false);
  const [cancelReason, setCancelReason] = React.useState("");

  const today = new Date().toISOString().slice(0, 10);

  const handleSubmit = async () => {
    setBusy(true);
    const res = await submitSalesOrderAction(order.id);
    setBusy(false);
    if (!res.ok) {
      toastManager.add({ title: res.error, type: "error" });
      return;
    }
    toastManager.add({
      title: `Order status updated to ${res.data.order.status}`,
      type: "success",
    });
    router.refresh();
  };

  const handleApproval = async (decision: "approve" | "reject") => {
    setBusy(true);
    const res = await actOnSalesOrderApprovalAction({
      orderId: order.id,
      decision,
    });
    setBusy(false);
    if (!res.ok) {
      toastManager.add({ title: res.error, type: "error" });
      return;
    }
    toastManager.add({
      title: decision === "approve" ? "Order approved" : "Order rejected",
      type: "success",
    });
    router.refresh();
  };

  const handleDelivery = async () => {
    const selected = lines
      .map((l) => ({
        salesOrderId: order.id,
        salesOrderLineId: l.id,
        quantity: deliveryQtys[l.id] ?? "0",
      }))
      .filter((l) => Number(l.quantity) > 0);
    if (selected.length === 0) {
      toastManager.add({
        title: "Enter a quantity greater than 0 to deliver.",
        type: "error",
      });
      return;
    }
    setBusy(true);
    const res = await createDeliveryNoteAction({
      customerAccountId: customer.id,
      deliveryDate: today,
      lines: selected,
    });
    setBusy(false);
    if (!res.ok) {
      toastManager.add({ title: res.error, type: "error" });
      return;
    }
    toastManager.add({
      title: `Delivery note ${res.data.deliveryNumber} posted`,
      type: "success",
    });
    setDeliveryOpen(false);
    router.refresh();
  };

  const handleInvoice = async () => {
    if (!salesAccountId) {
      toastManager.add({
        title: "No sales ledger account configured.",
        type: "error",
      });
      return;
    }
    const selected = lines
      .map((l) => ({
        salesOrderId: order.id,
        salesOrderLineId: l.id,
        quantity: invoiceQtys[l.id] ?? "0",
      }))
      .filter((l) => Number(l.quantity) > 0);
    if (selected.length === 0) {
      toastManager.add({
        title: "Enter a quantity greater than 0 to invoice.",
        type: "error",
      });
      return;
    }
    setBusy(true);
    const res = await createInvoiceFromSoAction({
      customerAccountId: customer.id,
      invoiceDate: today,
      salesAccountId,
      lines: selected,
    });
    setBusy(false);
    if (!res.ok) {
      toastManager.add({ title: res.error, type: "error" });
      return;
    }
    toastManager.add({
      title: `Sales invoice ${res.data.voucherNumber} posted`,
      type: "success",
    });
    setInvoiceOpen(false);
    router.refresh();
  };

  const handleAdvance = async () => {
    if (!cashOrBankAccountId) {
      toastManager.add({
        title: "No cash or bank account configured.",
        type: "error",
      });
      return;
    }
    const paise = Math.round(Number(advanceAmount) * 100);
    if (!Number.isFinite(paise) || paise <= 0) {
      toastManager.add({
        title: "Enter a valid positive amount.",
        type: "error",
      });
      return;
    }
    setBusy(true);
    const res = await receiveOrderAdvanceAction({
      orderId: order.id,
      cashOrBankAccountId,
      amountPaise: paise,
      date: today,
    });
    setBusy(false);
    if (!res.ok) {
      toastManager.add({ title: res.error, type: "error" });
      return;
    }
    toastManager.add({ title: "Advance receipt recorded", type: "success" });
    setAdvanceOpen(false);
    router.refresh();
  };

  const handleCancel = async () => {
    if (!cancelReason.trim()) {
      toastManager.add({
        title: "Cancellation reason is required.",
        type: "error",
      });
      return;
    }
    setBusy(true);
    const res = await cancelSalesOrderAction({
      orderId: order.id,
      reason: cancelReason.trim(),
    });
    setBusy(false);
    if (!res.ok) {
      toastManager.add({ title: res.error, type: "error" });
      return;
    }
    toastManager.add({ title: "Sales order cancelled", type: "success" });
    setCancelOpen(false);
    router.refresh();
  };

  const canFulfill = [
    "confirmed",
    "partially_delivered",
    "delivered",
    "partially_invoiced",
  ].includes(order.status);

  return (
    <div className="flex flex-col gap-6">
      <SceneHeader
        variant="detail"
        parentHref={hrefFor("/sales/orders")}
        parentLabel="Sales orders"
        title={order.orderNumber}
        badge={
          <Badge variant={statusVariant(order.status)}>
            {order.status.replace(/_/g, " ")}
          </Badge>
        }
        description={
          <>
            {customer.name} · Order date <DateText value={order.orderDate} /> ·{" "}
            <Money value={order.totalAmount} />
          </>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => window.print()}
            >
              <PrinterIcon aria-hidden="true" className="mr-1.5 size-4" />
              Print
            </Button>
            {canEdit ? (
              <>
                {order.status === "draft" ? (
                  <Button size="sm" onClick={handleSubmit} disabled={busy}>
                    Submit order
                  </Button>
                ) : null}
                {order.status === "pending_approval" ? (
                  <>
                    <Button
                      size="sm"
                      onClick={() => handleApproval("approve")}
                      disabled={busy}
                    >
                      Approve
                    </Button>
                    <Button
                      size="sm"
                      variant="primary"
                      tone="critical"
                      onClick={() => handleApproval("reject")}
                      disabled={busy}
                    >
                      Reject
                    </Button>
                  </>
                ) : null}
                {canFulfill ? (
                  <>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setDeliveryOpen(true)}
                      disabled={busy}
                    >
                      Create delivery
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => setInvoiceOpen(true)}
                      disabled={busy}
                    >
                      Create invoice
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setAdvanceOpen(true)}
                      disabled={busy}
                    >
                      Receive advance
                    </Button>
                  </>
                ) : null}
                {!["cancelled", "closed", "invoiced"].includes(order.status) ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    tone="critical"
                    onClick={() => setCancelOpen(true)}
                    disabled={busy}
                  >
                    Cancel order
                  </Button>
                ) : null}
              </>
            ) : null}
          </div>
        }
        prevNext={{
          previousHref: hrefFor("/sales/orders"),
          nextHref: hrefFor("/sales/orders"),
          previousLabel: "Previous order",
          nextLabel: "Next order",
        }}
      />

      {order.cancellationReason ? (
        <Frame>
          <FramePanel>
            <p className="text-sm text-destructive">
              Cancelled: {order.cancellationReason}
            </p>
          </FramePanel>
        </Frame>
      ) : null}

      <Frame>
        <FrameHeader>
          <FrameTitle>Order lines & fulfilment</FrameTitle>
        </FrameHeader>
        <FramePanel className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-11 text-left text-xs text-muted-foreground/75 tabular-nums">
                  #
                </TableHead>
                <TableHead>Description</TableHead>
                <TableHead className="text-right">Ordered</TableHead>
                <TableHead className="text-right">Reserved</TableHead>
                <TableHead className="text-right">Delivered</TableHead>
                <TableHead className="text-right">Invoiced</TableHead>
                <TableHead className="text-right">Rate</TableHead>
                <TableHead className="text-right">Total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {lines.map((line, rowIdx) => {
                let ordDec = new Decimal(0);
                let factorDec = new Decimal(1);
                let resDec = new Decimal(0);
                let delDec = new Decimal(0);
                let invDec = new Decimal(0);
                try {
                  ordDec = new Decimal(line.orderedQty || "0");
                  factorDec = new Decimal(line.conversionFactor || "1");
                  resDec = new Decimal(line.reservedQty || "0");
                  delDec = new Decimal(line.deliveredQty || "0");
                  invDec = new Decimal(line.invoicedQty || "0");
                } catch {
                  // preserve zero defaults
                }
                const sym = line.unitSymbol?.trim() || "";
                const showBase =
                  factorDec.gt(1) &&
                  Boolean(sym) &&
                  (line.baseUnit?.trim() || "Nos").toLowerCase() !==
                    sym.toLowerCase();
                const baseTotal = line.baseQty
                  ? new Decimal(line.baseQty).toDecimalPlaces(4).toString()
                  : ordDec.times(factorDec).toDecimalPlaces(4).toString();
                return (
                  <TableRow key={line.id}>
                    <TableCell className="w-11 text-left text-xs text-muted-foreground/80 tabular-nums">
                      {rowIdx + 1}
                    </TableCell>
                    <TableCell className="text-sm font-medium">
                      {line.description}
                    </TableCell>
                    <TableCell className="text-right text-sm tabular-nums">
                      <div>
                        {ordDec.toDecimalPlaces(4).toString()}
                        {sym ? ` ${sym}` : ""}
                      </div>
                      {showBase ? (
                        <div className="text-xs text-muted-foreground">
                          {baseTotal} {line.baseUnit || "Nos"}
                        </div>
                      ) : null}
                    </TableCell>
                    <TableCell className="text-right text-sm tabular-nums">
                      {resDec.toDecimalPlaces(4).toString()}
                      {sym ? ` ${sym}` : ""}
                    </TableCell>
                    <TableCell className="text-right text-sm tabular-nums">
                      {delDec.toDecimalPlaces(4).toString()}
                      {sym ? ` ${sym}` : ""}
                    </TableCell>
                    <TableCell className="text-right text-sm tabular-nums">
                      {invDec.toDecimalPlaces(4).toString()}
                      {sym ? ` ${sym}` : ""}
                    </TableCell>
                    <TableCell className="text-right text-sm tabular-nums">
                      <Money value={line.rate} />
                      {sym ? (
                        <span className="text-xs text-muted-foreground">
                          {" "}
                          / {sym}
                        </span>
                      ) : null}
                    </TableCell>
                    <TableCell className="text-right text-sm tabular-nums">
                      <Money value={line.lineTotal} />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </FramePanel>
      </Frame>

      {approvals.length > 0 ? (
        <Frame>
          <FrameHeader>
            <FrameTitle>Approval workflow</FrameTitle>
          </FrameHeader>
          <FramePanel className="flex flex-col gap-2">
            {approvals.map((app) => (
              <div
                key={app.id}
                className="flex items-center justify-between text-sm"
              >
                <span>Approval step {app.stepNo}</span>
                <Badge variant={statusVariant(app.status)}>{app.status}</Badge>
              </div>
            ))}
          </FramePanel>
        </Frame>
      ) : null}

      {links.length > 0 ? (
        <Frame>
          <FrameHeader>
            <FrameTitle>Document flow</FrameTitle>
          </FrameHeader>
          <FramePanel className="flex flex-wrap gap-2">
            {links.map((l) =>
              l.targetType === "invoice" || l.targetType === "receipt" ? (
                <Button
                  key={l.id}
                  variant="secondary"
                  size="sm"
                  render={<Link href={hrefFor(`/vouchers/${l.targetId}`)} />}
                >
                  View {l.targetType}
                </Button>
              ) : (
                <Badge key={l.id} variant="secondary">
                  {l.targetType.replace(/_/g, " ")} linked
                </Badge>
              ),
            )}
          </FramePanel>
        </Frame>
      ) : null}

      <Dialog open={deliveryOpen} onOpenChange={setDeliveryOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create delivery note</DialogTitle>
            <DialogDescription>
              Specify quantities to dispatch for {order.orderNumber}.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3 py-2">
            {lines.map((l) => (
              <div
                key={l.id}
                className="flex items-center justify-between gap-3"
              >
                <Label className="text-sm">{l.description}</Label>
                <Input
                  type="number"
                  className="w-28 text-right tabular-nums"
                  value={deliveryQtys[l.id] ?? "0"}
                  onChange={(e) =>
                    setDeliveryQtys((prev) => ({
                      ...prev,
                      [l.id]: e.target.value,
                    }))
                  }
                />
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setDeliveryOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleDelivery} disabled={busy}>
              Post delivery note
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={invoiceOpen} onOpenChange={setInvoiceOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create sales invoice</DialogTitle>
            <DialogDescription>
              Specify quantities to bill from {order.orderNumber}.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3 py-2">
            {lines.map((l) => (
              <div
                key={l.id}
                className="flex items-center justify-between gap-3"
              >
                <Label className="text-sm">{l.description}</Label>
                <Input
                  type="number"
                  className="w-28 text-right tabular-nums"
                  value={invoiceQtys[l.id] ?? "0"}
                  onChange={(e) =>
                    setInvoiceQtys((prev) => ({
                      ...prev,
                      [l.id]: e.target.value,
                    }))
                  }
                />
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setInvoiceOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleInvoice} disabled={busy}>
              Post sales invoice
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={advanceOpen} onOpenChange={setAdvanceOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Receive order advance</DialogTitle>
            <DialogDescription>
              Record a customer advance receipt against {order.orderNumber}.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2 py-2">
            <Label htmlFor="so-advance-amt">Amount (INR)</Label>
            <Input
              id="so-advance-amt"
              type="number"
              step="0.01"
              value={advanceAmount}
              onChange={(e) => setAdvanceAmount(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setAdvanceOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleAdvance} disabled={busy}>
              Record advance
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cancel sales order</DialogTitle>
            <DialogDescription>
              This releases any active stock reservations on {order.orderNumber}
              .
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2 py-2">
            <Label htmlFor="so-cancel-reason">Cancellation reason</Label>
            <Input
              id="so-cancel-reason"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Customer cancelled PO"
            />
          </div>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setCancelOpen(false)}>
              Back
            </Button>
            <Button
              variant="primary"
              tone="critical"
              onClick={handleCancel}
              disabled={busy}
            >
              Confirm cancellation
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <SalesOrderPrint
        orderNumber={order.orderNumber}
        orderDate={order.orderDate}
        expectedDeliveryDate={order.expectedDeliveryDate}
        customerName={customer.name}
        notes={order.notes}
        lines={lines.map((l) => ({
          id: l.id,
          description: l.description,
          orderedQty: l.orderedQty,
          unitSymbol: l.unitSymbol ?? null,
          conversionFactor: l.conversionFactor ?? null,
          baseQty: l.baseQty ?? null,
          baseUnit: l.baseUnit ?? null,
          rate: l.rate,
          taxRate: "0",
          lineTotal: l.lineTotal,
        }))}
        subtotal={order.totalAmount}
        taxTotal="0.00"
        grandTotal={order.totalAmount}
      />
    </div>
  );
}
