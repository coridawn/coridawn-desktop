"use client";

import * as React from "react";
import { getMessagingCapabilitiesAction } from "@/app/(shell)/vouchers/flow-actions";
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
import {
  MailIcon,
  PrinterIcon,
  ShareIcon,
  DownloadIcon,
  CopyIcon,
  CheckCircle2Icon,
} from "@indisoftpro/ui/components/ui/icons";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { Textarea } from "@indisoftpro/ui/components/ui/textarea";
import { formatInr } from "./indian-states";
import type { CompanyInvoiceProfile } from "./types";

export interface SendVoucherDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  voucherNumber: string;
  voucherId: string | null;
  partyName: string | null;
  grandTotal: string;
  companyProfile: CompanyInvoiceProfile;
  paymentLinkUrl: string | null;
}

export function SendVoucherDialog({
  open,
  onOpenChange,
  voucherNumber,
  voucherId,
  partyName,
  grandTotal,
  companyProfile,
  paymentLinkUrl,
}: SendVoucherDialogProps) {
  const [activeTab, setActiveTab] = React.useState<
    "email" | "whatsapp" | "copy"
  >("email");
  const [copied, setCopied] = React.useState(false);
  const [recipientEmail, setRecipientEmail] = React.useState("");
  const [recipientPhone, setRecipientPhone] = React.useState("");
  const [customSubject, setCustomSubject] = React.useState<string | null>(null);
  const [customBody, setCustomBody] = React.useState<string | null>(null);
  const [capabilities, setCapabilities] = React.useState<{
    emailConfigured: boolean;
    whatsappConfigured: boolean;
    cashfreeConfigured: boolean;
  }>({
    emailConfigured: false,
    whatsappConfigured: false,
    cashfreeConfigured: false,
  });

  React.useEffect(() => {
    if (!open) return;
    let cancelled = false;
    getMessagingCapabilitiesAction().then((res) => {
      if (cancelled) return;
      if (res.ok) {
        setCapabilities(res.data);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [open]);

  const defaultSubject = React.useMemo(() => {
    const vNum = voucherNumber || "Invoice";
    const biz =
      companyProfile.tradeName || companyProfile.legalName || "Our Business";
    return `Tax Invoice ${vNum} from ${biz}`;
  }, [companyProfile.legalName, companyProfile.tradeName, voucherNumber]);

  const defaultBody = React.useMemo(() => {
    const vNum = voucherNumber || "Invoice";
    const biz =
      companyProfile.tradeName || companyProfile.legalName || "Our Business";
    return `Dear ${partyName || "Customer"},\n\nPlease find attached tax invoice ${vNum} for ${formatInr(grandTotal)}.\n\n${
      paymentLinkUrl ? `Pay online via UPI or Card: ${paymentLinkUrl}\n\n` : ""
    }Thank you for your business.\n\nWarm regards,\n${biz}`;
  }, [
    companyProfile.legalName,
    companyProfile.tradeName,
    grandTotal,
    partyName,
    paymentLinkUrl,
    voucherNumber,
  ]);

  const emailSubject = customSubject ?? defaultSubject;
  const emailBody = customBody ?? defaultBody;

  const summaryText = React.useMemo(() => {
    const biz =
      companyProfile.tradeName || companyProfile.legalName || "Our Business";
    return `Invoice #${voucherNumber || "DRAFT"}\nFrom: ${biz} (GSTIN: ${companyProfile.gstin || "N/A"})\nTo: ${partyName || "Valued Client"}\nAmount Due: ${formatInr(grandTotal)}${
      paymentLinkUrl ? `\nPay Online: ${paymentLinkUrl}` : ""
    }`;
  }, [companyProfile, grandTotal, partyName, paymentLinkUrl, voucherNumber]);

  const handleCopySummary = async () => {
    try {
      await navigator.clipboard.writeText(summaryText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard error
    }
  };

  const handleOpenWhatsApp = async () => {
    const cleanPhone = recipientPhone.replace(/[^0-9]/g, "");
    const invoiceMsg = `Hello ${partyName || ""},\n\nPlease find tax invoice *${voucherNumber || "INV"}* for *${formatInr(grandTotal)}* from ${
      companyProfile.tradeName || companyProfile.legalName
    }.${paymentLinkUrl ? `\n\nPay online: ${paymentLinkUrl}` : ""}\n\nThank you!`;

    // Support native Web Share API on mobile devices where available
    if (typeof navigator !== "undefined" && navigator.share && !cleanPhone) {
      try {
        await navigator.share({
          title: `Invoice ${voucherNumber || "Document"}`,
          text: invoiceMsg,
          url: paymentLinkUrl || window.location.href,
        });
        return;
      } catch {
        // User cancelled or share failed, fallback to wa.me
      }
    }

    const text = encodeURIComponent(invoiceMsg);
    const url = cleanPhone
      ? `https://wa.me/${cleanPhone}?text=${text}`
      : `https://wa.me/?text=${text}`;
    window.open(url, "_blank", "noopener,noreferrer");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-lg">
        <DialogHeader>
          <div className="flex items-center justify-between pr-4">
            <DialogTitle>Send or Share Voucher</DialogTitle>
            <Badge variant="outline">{formatInr(grandTotal)}</Badge>
          </div>
          <DialogDescription>
            Dispatch invoice {voucherNumber || "Draft"} to your customer or
            download it.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4 p-4">
          <div className="flex items-center gap-1 border-b border-border/70 pb-2">
            <Button
              type="button"
              variant={activeTab === "email" ? "secondary" : "tertiary"}
              size="sm"
              onClick={() => setActiveTab("email")}
            >
              <MailIcon className="size-3.5" aria-hidden="true" />
              <span>Email PDF</span>
            </Button>
            <Button
              type="button"
              variant={activeTab === "whatsapp" ? "secondary" : "tertiary"}
              size="sm"
              onClick={() => setActiveTab("whatsapp")}
            >
              <ShareIcon className="size-3.5" aria-hidden="true" />
              <span>WhatsApp</span>
            </Button>
            <Button
              type="button"
              variant={activeTab === "copy" ? "secondary" : "tertiary"}
              size="sm"
              onClick={() => setActiveTab("copy")}
            >
              <CopyIcon className="size-3.5" aria-hidden="true" />
              <span>Copy Details</span>
            </Button>
          </div>

          {activeTab === "email" && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-muted-foreground">
                  Send directly to recipient with PDF invoice attached
                </span>
                <Badge
                  variant={
                    capabilities.emailConfigured ? "success-light" : "secondary"
                  }
                >
                  {capabilities.emailConfigured
                    ? "Email Ready"
                    : "Not connected"}
                </Badge>
              </div>

              <div className="grid gap-1">
                <Label htmlFor="send-email-to" className="text-xs">
                  Recipient Email *
                </Label>
                <Input
                  id="send-email-to"
                  type="email"
                  value={recipientEmail}
                  onChange={(e) => setRecipientEmail(e.target.value)}
                  placeholder="accounts@customer.com"
                  className="text-xs"
                />
              </div>

              <div className="grid gap-1">
                <Label htmlFor="send-email-subj" className="text-xs">
                  Subject Line
                </Label>
                <Input
                  id="send-email-subj"
                  value={emailSubject}
                  onChange={(e) => setCustomSubject(e.target.value)}
                  className="text-xs"
                />
              </div>

              <div className="grid gap-1">
                <Label htmlFor="send-email-body" className="text-xs">
                  Message Body
                </Label>
                <Textarea
                  id="send-email-body"
                  rows={4}
                  value={emailBody}
                  onChange={(e) => setCustomBody(e.target.value)}
                  className="text-xs font-sans"
                />
              </div>

              <div className="flex justify-end pt-1">
                <Button
                  type="button"
                  size="sm"
                  disabled={
                    !capabilities.emailConfigured || !recipientEmail.trim()
                  }
                  onClick={() => onOpenChange(false)}
                >
                  <MailIcon className="size-3.5" aria-hidden="true" />
                  <span>
                    {capabilities.emailConfigured
                      ? "Send Email"
                      : "Email Provider Unconfigured"}
                  </span>
                </Button>
              </div>
            </div>
          )}

          {activeTab === "whatsapp" && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-muted-foreground">
                  Open WhatsApp chat with prefilled invoice message
                </span>
                <Badge variant="info-light">WhatsApp Web / App</Badge>
              </div>

              <div className="grid gap-1">
                <Label htmlFor="send-wa-phone" className="text-xs">
                  Recipient WhatsApp Number (with country code)
                </Label>
                <Input
                  id="send-wa-phone"
                  value={recipientPhone}
                  onChange={(e) => setRecipientPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                  className="text-xs tabular-nums"
                />
              </div>

              <div className="rounded-md border border-border/70 bg-muted/15 p-3 text-xs text-muted-foreground whitespace-pre-wrap">
                {`Hello ${partyName || ""},\n\nPlease find tax invoice *${voucherNumber || "INV"}* for *${formatInr(grandTotal)}* from ${
                  companyProfile.tradeName || companyProfile.legalName
                }.${paymentLinkUrl ? `\n\nPay online: ${paymentLinkUrl}` : ""}\n\nThank you!`}
              </div>

              <div className="flex justify-end pt-1">
                <Button type="button" size="sm" onClick={handleOpenWhatsApp}>
                  <ShareIcon className="size-3.5" aria-hidden="true" />
                  <span>Open WhatsApp</span>
                </Button>
              </div>
            </div>
          )}

          {activeTab === "copy" && (
            <div className="flex flex-col gap-3">
              <span className="text-xs text-muted-foreground">
                Copy text summary to paste into an email or messaging app
              </span>
              <pre className="rounded-md border border-border/70 bg-muted/20 p-3 tabular-nums text-xs whitespace-pre-wrap text-foreground">
                {summaryText}
              </pre>
              <div className="flex justify-end pt-1">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={handleCopySummary}
                >
                  {copied ? (
                    <>
                      <CheckCircle2Icon
                        className="size-3.5 text-success-foreground"
                        aria-hidden="true"
                      />
                      <span>Copied!</span>
                    </>
                  ) : (
                    <>
                      <CopyIcon className="size-3.5" aria-hidden="true" />
                      <span>Copy to clipboard</span>
                    </>
                  )}
                </Button>
              </div>
            </div>
          )}

          {/* Quick Download & Print Toolbar */}
          <div className="flex items-center justify-between border-t border-border/70 pt-3">
            <span className="text-xs text-muted-foreground">
              Direct actions:
            </span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  window.print();
                  onOpenChange(false);
                }}
              >
                <PrinterIcon className="size-3.5" aria-hidden="true" />
                <span>Print</span>
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  if (voucherId) {
                    window.open(
                      `/vouchers/${voucherId}/print?format=tax-invoice`,
                      "_blank",
                    );
                  } else {
                    window.print();
                  }
                  onOpenChange(false);
                }}
              >
                <DownloadIcon className="size-3.5" aria-hidden="true" />
                <span>PDF Download</span>
              </Button>
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="tertiary"
            size="sm"
            onClick={() => onOpenChange(false)}
          >
            Close
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
