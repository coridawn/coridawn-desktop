"use client";

import { useEffect, useState, useTransition } from "react";
import Image from "next/image";
import Link from "next/link";
import QRCode from "qrcode";
import { formatDate } from "@indisoftpro/i18n";
import type { EInvoiceRecord, EwayRecord } from "@indisoftpro/services/gst";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "@indisoftpro/ui/components/ui/dialog";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { Textarea } from "@indisoftpro/ui/components/ui/textarea";
import {
  AlertTriangleIcon,
  CheckCircle2Icon,
  RefreshCwIcon,
} from "@indisoftpro/ui/components/ui/icons";
import {
  cancelEInvoiceAction,
  cancelEwayAction,
  generateEInvoiceAction,
  generateEwayAction,
} from "@/app/(shell)/gst/actions";

type Chip = {
  label: string;
  variant: "success" | "warning" | "destructive" | "secondary" | "outline";
};

function chipOf(record: EInvoiceRecord | null, applicable: boolean): Chip {
  if (!applicable) return { label: "Not required", variant: "secondary" };
  switch (record?.status) {
    case "generated":
      return { label: "Generated", variant: "success" };
    case "cancelled":
      return { label: "Cancelled", variant: "destructive" };
    case "failed":
      return { label: "Failed", variant: "destructive" };
    default:
      return { label: "Ready", variant: "warning" };
  }
}

export type TaxDocumentsInitial = {
  record: EInvoiceRecord | null;
  eway: EwayRecord | null;
  einvoiceApplicable: boolean;
  ewayApplicable: boolean;
  gspConnected?: boolean;
  irpConfigured?: boolean;
  sandboxMode?: "auto" | "sandbox" | "mock";
};

export function TaxDocumentsPanel({
  voucherId,
  initial,
}: {
  voucherId: string;
  initial: TaxDocumentsInitial;
}) {
  const [record, setRecord] = useState<EInvoiceRecord | null>(initial.record);
  const [ewayRecord, setEwayRecord] = useState<EwayRecord | null>(initial.eway);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [transporter, setTransporter] = useState("");
  const [vehicle, setVehicle] = useState("");
  const [qr, setQr] = useState<string | null>(null);
  const { einvoiceApplicable, ewayApplicable } = initial;

  useEffect(() => {
    const payload = record?.qrPayload;
    if (!payload) return;
    let live = true;
    QRCode.toDataURL(payload, { margin: 1, width: 160 }).then((url) => {
      if (live) setQr(url);
    });
    return () => {
      live = false;
    };
  }, [record?.qrPayload]);

  function generate() {
    setError(null);
    startTransition(async () => {
      const result = await generateEInvoiceAction(voucherId);
      if (result.ok) setRecord(result.data);
      else setError(result.error);
    });
  }

  function cancelInvoice() {
    setError(null);
    startTransition(async () => {
      const result = await cancelEInvoiceAction(voucherId, reason);
      if (result.ok) {
        setRecord((current) =>
          current
            ? { ...current, status: "cancelled", cancelReason: reason }
            : current,
        );
        setCancelOpen(false);
        setReason("");
      } else {
        setError(result.error);
      }
    });
  }

  function generateBill() {
    setError(null);
    startTransition(async () => {
      const result = await generateEwayAction(voucherId, transporter, vehicle);
      if (result.ok) setEwayRecord(result.data);
      else setError(result.error);
    });
  }

  function cancelBill() {
    setError(null);
    startTransition(async () => {
      const result = await cancelEwayAction(voucherId);
      if (result.ok) {
        setEwayRecord((current) =>
          current ? { ...current, status: "cancelled" } : current,
        );
      } else {
        setError(result.error);
      }
    });
  }

  const chip = chipOf(record, einvoiceApplicable);
  const generated = record?.status === "generated";
  const cancelled = record?.status === "cancelled";

  return (
    <section className="rounded-xl bg-card overflow-hidden shadow-(--p-shadow-100) print:shadow-none">
      <div className="flex flex-wrap items-center justify-between gap-2 p-4 bg-muted/40 border-b">
        <div className="flex items-center gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider">
            Tax documents
          </h2>
          <Badge variant={chip.variant}>{chip.label}</Badge>
          {(generated || cancelled) && (
            <Badge
              variant={record?.provider === "nic" ? "success-light" : "outline"}
            >
              {record?.provider === "nic" ? "LIVE NIC IRP" : "MOCK"}
            </Badge>
          )}
        </div>
        {einvoiceApplicable && !generated && !cancelled && (
          <Button
            disabled={pending}
            onClick={generate}
            size="sm"
            variant="secondary"
          >
            <RefreshCwIcon aria-hidden="true" className="size-3.5" />
            {record?.status === "failed"
              ? "Retry e-invoice"
              : "Generate e-invoice"}
          </Button>
        )}
        {generated && (
          <Button
            disabled={pending}
            onClick={() => setCancelOpen(true)}
            size="sm"
            variant="secondary"
          >
            Cancel e-invoice
          </Button>
        )}
      </div>

      <div className="flex flex-col gap-4 p-4">
        <>
          {!einvoiceApplicable && (
            <p className="text-xs text-muted-foreground">
              E-invoices are switched off for this company.
            </p>
          )}
          {einvoiceApplicable &&
            initial.gspConnected &&
            initial.sandboxMode !== "mock" &&
            !initial.irpConfigured &&
            !generated && (
              <p className="text-xs text-muted-foreground">
                Sandbox.co.in GSP is connected. Add NIC IRP credentials in{" "}
                <Link className="font-medium underline" href="/gst/settings">
                  Tax settings
                </Link>{" "}
                to issue live IRNs.
              </p>
            )}

          {record?.error && (
            <p className="flex items-start gap-2 text-xs text-destructive">
              <AlertTriangleIcon
                aria-hidden="true"
                className="size-4 shrink-0"
              />
              {record.error}
            </p>
          )}

          {generated && record && (
            <div className="flex flex-wrap items-start gap-6">
              <div className="grid gap-1 text-xs">
                <span className="text-muted-foreground">IRN</span>
                <span className="max-w-md break-all tabular-nums">
                  {record.irn}
                </span>
                <span className="text-muted-foreground mt-2">
                  Acknowledgement
                </span>
                <span className="tabular-nums">
                  {record.ackNo}
                  {record.ackDate ? ` on ${formatDate(record.ackDate)}` : ""}
                </span>
                <span className="text-muted-foreground mt-2">Provider</span>
                <span className="flex items-center gap-1.5">
                  <Badge variant="outline">MOCK</Badge>
                  <span>Sandbox. Not filed with the government.</span>
                </span>
              </div>
              {qr && (
                <figure className="grid gap-1">
                  <Image
                    alt="Mock e-invoice QR"
                    height={160}
                    src={qr}
                    unoptimized
                    width={160}
                  />
                  <figcaption className="text-xs text-muted-foreground">
                    Mock QR
                  </figcaption>
                </figure>
              )}
            </div>
          )}

          {cancelled && record?.cancelReason && (
            <p className="text-xs text-muted-foreground">
              Cancelled: {record.cancelReason}
            </p>
          )}

          {ewayApplicable && (
            <div className="border-t pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider">
                  E-way bill
                </h3>
                <div className="flex items-center gap-2">
                  {ewayRecord && (
                    <Badge variant="outline">
                      {ewayRecord.provider === "mock" ? "MOCK" : "NIC"}
                    </Badge>
                  )}
                  <span className="text-xs text-muted-foreground">
                    {ewayRecord?.status === "generated"
                      ? `EWB ${ewayRecord.ewbNo} valid until ${
                          ewayRecord.validUntil
                            ? formatDate(ewayRecord.validUntil)
                            : "—"
                        }`
                      : ewayRecord?.status === "cancelled"
                        ? "Cancelled"
                        : "Not generated"}
                  </span>
                </div>
              </div>
              {ewayRecord?.status === "generated" ? (
                <div className="mt-3 flex items-center gap-2">
                  <Button
                    disabled={pending}
                    onClick={cancelBill}
                    size="sm"
                    variant="secondary"
                  >
                    Cancel e-way bill
                  </Button>
                </div>
              ) : ewayRecord?.status === "cancelled" ? null : (
                <div className="mt-3 flex flex-wrap items-end gap-3">
                  <div className="grid gap-1.5">
                    <Label htmlFor="transporter">Transporter</Label>
                    <Input
                      id="transporter"
                      onChange={(event) => setTransporter(event.target.value)}
                      placeholder="Blue Dart"
                      value={transporter}
                    />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="vehicle">Vehicle number</Label>
                    <Input
                      id="vehicle"
                      onChange={(event) => setVehicle(event.target.value)}
                      placeholder="MH12AB1234"
                      value={vehicle}
                    />
                  </div>
                  <Button
                    disabled={
                      pending ||
                      transporter.trim() === "" ||
                      vehicle.trim() === ""
                    }
                    onClick={generateBill}
                    size="sm"
                    variant="secondary"
                  >
                    Generate e-way bill
                  </Button>
                </div>
              )}
              {ewayRecord?.error && (
                <p className="mt-2 text-xs text-destructive">
                  {ewayRecord.error}
                </p>
              )}
            </div>
          )}

          {error && (
            <p
              className="flex items-start gap-2 text-xs text-destructive"
              role="alert"
            >
              <AlertTriangleIcon
                aria-hidden="true"
                className="size-4 shrink-0"
              />
              {error}
            </p>
          )}

          {record?.status === "failed" && (
            <p className="flex items-center gap-2 text-xs text-muted-foreground">
              <CheckCircle2Icon aria-hidden="true" className="size-4" />
              Retrying reuses the same invoice, so a repeat cannot create a
              second IRN.
            </p>
          )}
        </>
      </div>

      <Dialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <DialogPopup className="max-w-md">
          <DialogHeader>
            <DialogTitle>Cancel this e-invoice?</DialogTitle>
            <DialogDescription>
              Give the reason the customer or the bill requires. The mock
              cancels locally; a real provider would file the cancellation.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-1.5">
            <Label htmlFor="cancel-reason">Reason</Label>
            <Textarea
              id="cancel-reason"
              onChange={(event) => setReason(event.target.value)}
              placeholder="Why is this invoice being cancelled?"
              value={reason}
            />
          </div>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setCancelOpen(false)}>
              Keep it
            </Button>
            <Button
              disabled={pending || reason.trim() === ""}
              onClick={cancelInvoice}
            >
              Cancel e-invoice
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>
    </section>
  );
}
