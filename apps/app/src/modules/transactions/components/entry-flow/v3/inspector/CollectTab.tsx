"use client";

import * as React from "react";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Switch } from "@indisoftpro/ui/components/ui/switch";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import {
  CreditCardIcon,
  LinkIcon,
  CheckIcon,
  CopyIcon,
  ShareIcon,
  LoaderIcon,
  CheckCircle2Icon,
  ReceiptIcon,
  SlidersIcon,
} from "@indisoftpro/ui/components/ui/icons";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@indisoftpro/ui/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import { cn } from "@indisoftpro/ui/lib/utils";
import { SettingRow } from "../rail/RailCard";
import type { LateFeeConfig, OnlinePaymentConfig } from "../../types";
import {
  createVoucherPaymentLinkAction,
  recordManualPaymentAction,
} from "@/app/(shell)/vouchers/flow-actions";

export interface CollectTabProps {
  onlinePayment: OnlinePaymentConfig;
  onOnlinePaymentChange: (cfg: OnlinePaymentConfig) => void;
  showBankDetails?: boolean;
  onShowBankDetailsChange?: (val: boolean) => void;
  showUpiQr?: boolean;
  onShowUpiQrChange?: (val: boolean) => void;
  hasBankConfigured?: boolean;
  hasUpiConfigured?: boolean;
  lateFee: LateFeeConfig;
  onLateFeeChange: (cfg: LateFeeConfig) => void;
  onOpenPaymentsSheet?: () => void;
  onGeneratePaymentLink?: () => void;
  paymentLinkUrl?: string | null;
  totalAmount?: string;
  voucherId?: string | null;
  voucherNumber?: string;
  partyAccountId?: string | null;
  className?: string;
}

export function CollectTab({
  onlinePayment,
  onOnlinePaymentChange,
  showBankDetails = true,
  onShowBankDetailsChange,
  showUpiQr = true,
  onShowUpiQrChange,
  hasBankConfigured = true,
  hasUpiConfigured = true,
  lateFee,
  onLateFeeChange,
  onOpenPaymentsSheet,
  onGeneratePaymentLink,
  paymentLinkUrl,
  totalAmount = "0.00",
  voucherId,
  voucherNumber = "Draft",
  partyAccountId,
  className,
}: CollectTabProps) {
  const [copiedLink, setCopiedLink] = React.useState(false);
  const [isGenerating, setIsGenerating] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  // Manual payment recording modal state
  const [manualPayOpen, setManualPayOpen] = React.useState(false);
  const [payMode, setPayMode] = React.useState<
    "upi" | "bank" | "cash" | "cheque"
  >("upi");
  const [payDate, setPayDate] = React.useState(
    new Date().toISOString().slice(0, 10),
  );
  const [payAmount, setPayAmount] = React.useState(totalAmount || "0.00");
  const [payReference, setPayReference] = React.useState("");
  const [tdsDeducted, setTdsDeducted] = React.useState(false);
  const [tdsRate, setTdsRate] = React.useState("2");
  const [isRecording, setIsRecording] = React.useState(false);

  const activeLink = paymentLinkUrl || onlinePayment.paymentLinkUrl;
  const isPaid = onlinePayment.paymentStatus === "paid";
  const isConfigured = Boolean(onlinePayment.cashfreeConfigured);

  const handleCopyLink = () => {
    if (!activeLink) return;
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(activeLink);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    }
  };

  const handleShareWhatsApp = () => {
    if (!activeLink) return;
    const msg = `Hi, here is the payment link for Invoice ${voucherNumber} (Amount: ₹${totalAmount}): ${activeLink}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, "_blank");
  };

  const handleCreatePaymentLink = async () => {
    if (onGeneratePaymentLink) {
      onGeneratePaymentLink();
      return;
    }

    setIsGenerating(true);
    setErrorMessage(null);
    try {
      const res = await createVoucherPaymentLinkAction({
        voucherId: voucherId || null,
        voucherNumber,
        partyAccountId: partyAccountId || null,
        amount: totalAmount || "0.00",
        allowUpi: onlinePayment.allowUpi,
        allowCards: onlinePayment.allowCards,
        allowNetbanking: onlinePayment.allowNetbanking,
        appId: onlinePayment.cashfreeAppId || null,
        environment: onlinePayment.environment || "sandbox",
      });

      if (res.ok) {
        onOnlinePaymentChange({
          ...onlinePayment,
          paymentLinkUrl: res.data.paymentUrl,
          paymentLinkId: res.data.linkId,
          paymentStatus: res.data.status,
          enabled: true,
        });
      } else {
        setErrorMessage(res.error);
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Failed to generate payment link.",
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleRecordManualPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsRecording(true);
    try {
      const res = await recordManualPaymentAction({
        voucherId: voucherId || null,
        voucherNumber,
        amount: payAmount,
        mode: payMode,
        date: payDate,
        reference: payReference || undefined,
        tdsDeducted: tdsDeducted ? tdsRate : undefined,
      });

      if (res.ok) {
        onOnlinePaymentChange({
          ...onlinePayment,
          paymentStatus: "paid",
        });
        setManualPayOpen(false);
      } else {
        setErrorMessage(res.error);
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Failed to record payment.",
      );
    } finally {
      setIsRecording(false);
    }
  };

  return (
    <div className={cn("flex flex-col gap-4 text-xs", className)}>
      {/* 1. Payment Status Card */}
      <section
        aria-label="Payment Gateway"
        className="rounded-xl bg-surface p-4 shadow-2xs"
      >
        <div className="flex items-center justify-between pb-2 border-b border-border">
          <div className="flex items-center gap-2 min-w-0">
            <CreditCardIcon className="size-4 text-info-foreground shrink-0" />
            <h3 className="text-xs font-semibold text-foreground truncate">
              Payment Collection
            </h3>
          </div>
          <Badge
            variant={
              isPaid ? "success-light" : isConfigured ? "secondary" : "outline"
            }
            className="shrink-0 text-caption"
          >
            {isPaid ? "PAID ✓" : isConfigured ? "GATEWAY READY" : "UPI ONLY"}
          </Badge>
        </div>

        <div className="pt-3 space-y-3">
          {isPaid ? (
            <div className="flex items-center gap-2 rounded-lg bg-success/10 p-3 text-success-foreground border border-success/20">
              <CheckCircle2Icon className="size-4 text-success-foreground shrink-0" />
              <div className="text-caption">
                <p className="font-semibold">Invoice Paid &amp; Settled</p>
                <p className="text-success-foreground">
                  Payment has been reconciled against this document.
                </p>
              </div>
            </div>
          ) : (
            <>
              {/* Payment Link Section */}
              {activeLink ? (
                <div className="rounded-lg border border-border bg-muted/60 p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-caption font-semibold text-foreground">
                      Payment Link Active
                    </span>
                    <Badge
                      variant="outline"
                      className="text-caption text-info-foreground"
                    >
                      ₹{totalAmount}
                    </Badge>
                  </div>
                  <div className="rounded bg-surface px-2 py-1.5 text-caption text-muted-foreground border border-border truncate select-all">
                    {activeLink}
                  </div>
                  <div className="flex items-center gap-2 pt-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      onClick={handleCopyLink}
                      className="h-7 flex-1 text-caption gap-1"
                    >
                      {copiedLink ? (
                        <>
                          <CheckIcon className="size-3 text-success-foreground" />
                          <span>Copied!</span>
                        </>
                      ) : (
                        <>
                          <CopyIcon className="size-3" />
                          <span>Copy Link</span>
                        </>
                      )}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      onClick={handleShareWhatsApp}
                      className="h-7 flex-1 text-caption gap-1 text-success-foreground hover:text-success"
                    >
                      <ShareIcon className="size-3 text-success-foreground" />
                      <span>WhatsApp</span>
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <p className="text-caption text-muted-foreground">
                    Generate an instant payment link for your customer with UPI
                    QR, Netbanking, and Cards.
                  </p>
                  <Button
                    type="button"
                    variant="default"
                    size="xs"
                    onClick={handleCreatePaymentLink}
                    disabled={isGenerating || Number(totalAmount) <= 0}
                    className="h-8 w-full gap-1.5 text-xs font-medium"
                  >
                    {isGenerating ? (
                      <>
                        <LoaderIcon className="size-3 animate-spin" />
                        <span>Generating Link...</span>
                      </>
                    ) : (
                      <>
                        <LinkIcon className="size-3.5" />
                        <span>Create Payment Link (₹{totalAmount})</span>
                      </>
                    )}
                  </Button>
                </div>
              )}

              {/* Action: Mark as Paid Manually */}
              <div className="pt-1 flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={() => {
                    setPayAmount(totalAmount || "0.00");
                    setManualPayOpen(true);
                  }}
                  className="h-7 flex-1 text-caption gap-1 font-medium"
                >
                  <ReceiptIcon className="size-3 text-muted-foreground" />
                  <span>Mark as Paid...</span>
                </Button>

                {onOpenPaymentsSheet && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    onClick={onOpenPaymentsSheet}
                    className="h-7 text-caption gap-1 text-muted-foreground hover:text-foreground"
                  >
                    <SlidersIcon className="size-3" />
                    <span>Keys</span>
                  </Button>
                )}
              </div>
            </>
          )}

          {errorMessage && (
            <p className="text-caption text-destructive font-medium">
              {errorMessage}
            </p>
          )}
        </div>
      </section>

      {/* 2. Document Presentation Settings Card */}
      <section
        aria-label="Document payment options"
        className="rounded-xl bg-surface p-4 shadow-2xs"
      >
        <h3 className="text-xs font-semibold text-foreground pb-2">
          Print on Document
        </h3>

        <SettingRow
          label="Show bank details"
          description={
            hasBankConfigured
              ? "Print Account No. & IFSC on invoice"
              : "Add bank details in profile first"
          }
          control={
            <Switch
              data-testid="toggle-bank"
              aria-label="Show bank details"
              checked={Boolean(showBankDetails && hasBankConfigured)}
              disabled={!hasBankConfigured}
              onCheckedChange={(c) => onShowBankDetailsChange?.(Boolean(c))}
            />
          }
        />

        <SettingRow
          label="Show UPI QR code"
          description={
            hasUpiConfigured
              ? "Print dynamic or UPI scan-to-pay QR"
              : "Add UPI ID in profile first"
          }
          control={
            <Switch
              data-testid="toggle-upi"
              aria-label="Show UPI QR code"
              checked={Boolean(showUpiQr && hasUpiConfigured)}
              disabled={!hasUpiConfigured}
              onCheckedChange={(c) => onShowUpiQrChange?.(Boolean(c))}
            />
          }
        />
      </section>

      {/* 3. Late Fees & Interest Card */}
      <section
        aria-label="Late fee settings"
        className="rounded-xl bg-surface p-4 shadow-2xs"
      >
        <h3 className="text-xs font-semibold text-foreground pb-2">
          Late Fees &amp; Interest
        </h3>

        <SettingRow
          label="Charge late fee"
          description="Apply interest on overdue balances"
          control={
            <Switch
              aria-label="Charge late fee"
              checked={lateFee.enabled}
              onCheckedChange={(c) =>
                onLateFeeChange({
                  ...lateFee,
                  enabled: Boolean(c),
                })
              }
            />
          }
        />

        {lateFee.enabled && (
          <div className="mt-2 grid grid-cols-2 gap-2 pt-2 border-t border-border">
            <div className="flex flex-col gap-1">
              <label className="text-caption font-medium text-muted-foreground">
                Rate (% per month)
              </label>
              <Input
                type="number"
                min="0"
                step="0.25"
                value={lateFee.value}
                onChange={(e) =>
                  onLateFeeChange({
                    ...lateFee,
                    value: e.target.value,
                  })
                }
                className="h-8 text-xs tabular-nums"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-caption font-medium text-muted-foreground">
                Grace period (days)
              </label>
              <Input
                type="number"
                min="0"
                step="1"
                value={lateFee.graceDays}
                onChange={(e) =>
                  onLateFeeChange({
                    ...lateFee,
                    graceDays: parseInt(e.target.value, 10) || 0,
                  })
                }
                className="h-8 text-xs tabular-nums"
              />
            </div>
          </div>
        )}
      </section>

      {/* Manual Payment Recording Dialog */}
      <Dialog open={manualPayOpen} onOpenChange={setManualPayOpen}>
        <DialogContent className="max-w-md p-6">
          <form onSubmit={handleRecordManualPayment}>
            <DialogHeader>
              <DialogTitle className="text-base font-semibold">
                Record Payment Received
              </DialogTitle>
              <p className="text-xs text-muted-foreground">
                Record offline or customer direct settlement for Invoice{" "}
                {voucherNumber}.
              </p>
            </DialogHeader>

            <div className="space-y-3 py-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label className="text-xs font-medium">Payment Mode</Label>
                  <Select
                    items={[
                      { value: "upi", label: "UPI (GPay / PhonePe / Paytm)" },
                      {
                        value: "bank",
                        label: "Bank Transfer (NEFT / RTGS / IMPS)",
                      },
                      { value: "cash", label: "Cash in hand" },
                      { value: "cheque", label: "Cheque" },
                    ]}
                    value={payMode}
                    onValueChange={(val) => setPayMode(val as typeof payMode)}
                  >
                    <SelectTrigger className="h-8.5 text-xs">
                      <SelectValue placeholder="Mode" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="upi">
                        UPI (GPay / PhonePe / Paytm)
                      </SelectItem>
                      <SelectItem value="bank">
                        Bank Transfer (NEFT / RTGS / IMPS)
                      </SelectItem>
                      <SelectItem value="cash">Cash in hand</SelectItem>
                      <SelectItem value="cheque">Cheque</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-medium">Payment Date</Label>
                  <Input
                    type="text"
                    placeholder="YYYY-MM-DD"
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                    className="h-8.5 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label className="text-xs font-medium">
                    Amount Received (₹)
                  </Label>
                  <Input
                    type="text"
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    placeholder="0.00"
                    className="h-8.5 text-xs tabular-nums"
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-medium">
                    Ref / UTR / Cheque No.
                  </Label>
                  <Input
                    type="text"
                    value={payReference}
                    onChange={(e) => setPayReference(e.target.value)}
                    placeholder="e.g. UTR12345678"
                    className="h-8.5 text-xs tabular-nums"
                  />
                </div>
              </div>

              {/* TDS Deduction by Customer */}
              <div className="rounded-lg border border-border bg-muted/70 p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="font-medium text-xs text-foreground">
                      TDS Deducted by Customer
                    </span>
                    <p className="text-caption text-muted-foreground">
                      Client withheld income tax (Section 194C / 194J)
                    </p>
                  </div>
                  <Switch
                    checked={tdsDeducted}
                    onCheckedChange={setTdsDeducted}
                  />
                </div>

                {tdsDeducted && (
                  <div className="pt-2 border-t border-border flex items-center gap-2">
                    <span className="text-caption text-muted-foreground shrink-0">
                      TDS Rate:
                    </span>
                    <div className="flex items-center gap-1">
                      {["0.1", "1", "2", "10"].map((rate) => (
                        <Button
                          key={rate}
                          type="button"
                          variant={tdsRate === rate ? "default" : "outline"}
                          size="xs"
                          onClick={() => setTdsRate(rate)}
                          className="h-6 text-caption px-2"
                        >
                          {rate}%
                        </Button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <DialogFooter className="gap-2 sm:gap-0 pt-2 border-t border-border/80">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setManualPayOpen(false)}
                disabled={isRecording}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={isRecording || Number(payAmount) <= 0}
                className="gap-1.5"
              >
                {isRecording ? (
                  <LoaderIcon className="size-3.5 animate-spin" />
                ) : (
                  <CheckIcon className="size-3.5" />
                )}
                <span>Record Payment</span>
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
