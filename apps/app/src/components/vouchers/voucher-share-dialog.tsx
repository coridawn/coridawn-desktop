"use client";

import { useState } from "react";
import { formatINR } from "@indisoftpro/i18n";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { Textarea } from "@indisoftpro/ui/components/ui/textarea";
import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "@indisoftpro/ui/components/ui/dialog";
import {
  CopyIcon,
  DownloadIcon,
  MailIcon,
  PrinterIcon,
  ShareIcon,
  Tick02Icon,
} from "@indisoftpro/ui/components/ui/icons";

interface VoucherShareDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  voucherId: string;
  voucherNumber: string;
  partyName: string;
  partyPhone?: string | null;
  partyEmail?: string | null;
  companyName?: string;
  totalAmount: string;
  voucherDate: string;
}

export function VoucherShareDialog({
  open,
  onOpenChange,
  voucherId,
  voucherNumber,
  partyName,
  partyPhone,
  partyEmail,
  companyName,
  totalAmount,
  voucherDate,
}: VoucherShareDialogProps) {
  const [tab, setTab] = useState<"whatsapp" | "email" | "link" | "pdf">(
    "whatsapp",
  );
  const [phone, setPhone] = useState(partyPhone ?? "");
  const [email, setEmail] = useState(partyEmail ?? "");
  const [copied, setCopied] = useState(false);

  const shareUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/vouchers/${voucherId}/print?format=tax-invoice`
      : `/vouchers/${voucherId}/print?format=tax-invoice`;

  const formattedTotal = formatINR(totalAmount);

  const whatsappMessage = `Namaste ${partyName}! Aapka bill #${voucherNumber} (${voucherDate}) tayyar hai. Kul rashi: ${formattedTotal}. Aap yahan se bill dekh sakte hain: ${shareUrl}`;

  function handleCopy() {
    navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  function handleOpenWhatsApp() {
    const cleanPhone = phone.replace(/[^\d]/g, "");
    const encoded = encodeURIComponent(whatsappMessage);
    window.open(`https://wa.me/${cleanPhone}?text=${encoded}`, "_blank");
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ShareIcon aria-hidden className="size-4 text-primary" />
            Share invoice {voucherNumber}
          </DialogTitle>
          <DialogDescription>
            Send this invoice directly to {partyName} via WhatsApp, email, or a
            link.
          </DialogDescription>
        </DialogHeader>

        {/* Tab switcher */}
        <div className="flex border-b border-border text-xs">
          <Button
            variant="ghost"
            size="sm"
            type="button"
            className={`border-b-2 px-3 py-2 font-medium transition-colors ${
              tab === "whatsapp"
                ? "border-primary text-foreground font-semibold"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
            onClick={() => setTab("whatsapp")}
          >
            WhatsApp
          </Button>
          <Button
            variant="ghost"
            size="sm"
            type="button"
            className={`border-b-2 px-3 py-2 font-medium transition-colors ${
              tab === "email"
                ? "border-primary text-foreground font-semibold"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
            onClick={() => setTab("email")}
          >
            Email
          </Button>
          <Button
            variant="ghost"
            size="sm"
            type="button"
            className={`border-b-2 px-3 py-2 font-medium transition-colors ${
              tab === "link"
                ? "border-primary text-foreground font-semibold"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
            onClick={() => setTab("link")}
          >
            Link
          </Button>
          <Button
            variant="ghost"
            size="sm"
            type="button"
            className={`border-b-2 px-3 py-2 font-medium transition-colors ${
              tab === "pdf"
                ? "border-primary text-foreground font-semibold"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
            onClick={() => setTab("pdf")}
          >
            PDF / Print
          </Button>
        </div>

        {/* TAB 1: WhatsApp */}
        {tab === "whatsapp" && (
          <div className="flex flex-col gap-3 py-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="wa-phone">WhatsApp phone number</Label>
              <Input
                id="wa-phone"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 00000 00000"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="wa-preview">Message preview (Hinglish)</Label>
              <Textarea
                id="wa-preview"
                readOnly
                rows={4}
                value={whatsappMessage}
                className="bg-muted/30 text-xs"
              />
            </div>
            <div className="flex justify-end pt-2">
              <Button
                className="h-9"
                data-primary-cta
                size="sm"
                onClick={handleOpenWhatsApp}
              >
                Send on WhatsApp
              </Button>
            </div>
          </div>
        )}

        {/* TAB 2: Email */}
        {tab === "email" && (
          <div className="flex flex-col gap-3 py-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="email-to">Recipient email</Label>
              <Input
                id="email-to"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="accounts@customer.com"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="email-subject">Subject</Label>
              <Input
                id="email-subject"
                readOnly
                defaultValue={`Tax Invoice ${voucherNumber}${companyName ? ` from ${companyName}` : ""}`}
                className="bg-muted/30 text-xs"
              />
            </div>
            <div className="flex items-center gap-2 rounded-md border p-2 text-xs text-muted-foreground">
              <MailIcon aria-hidden className="size-4" />
              <span>Includes PDF attachment: {voucherNumber}.pdf</span>
            </div>
            <div className="flex justify-end pt-2">
              <Button className="h-9" data-primary-cta size="sm">
                Send invoice email
              </Button>
            </div>
          </div>
        )}

        {/* TAB 3: Link */}
        {tab === "link" && (
          <div className="flex flex-col gap-3 py-3">
            <p className="text-xs text-muted-foreground">
              Anyone with this link can view and download the official invoice.
            </p>
            <div className="flex gap-2">
              <Input readOnly value={shareUrl} className="text-xs" />
              <Button size="icon" variant="outline" onClick={handleCopy}>
                {copied ? (
                  <Tick02Icon aria-hidden className="size-4 text-success-foreground" />
                ) : (
                  <CopyIcon aria-hidden className="size-4" />
                )}
              </Button>
            </div>
            <div className="flex justify-end pt-2">
              <Button
                className="h-9"
                data-primary-cta
                size="sm"
                onClick={handleCopy}
              >
                {copied ? "Copied!" : "Copy link"}
              </Button>
            </div>
          </div>
        )}

        {/* TAB 4: PDF */}
        {tab === "pdf" && (
          <div className="flex flex-col gap-3 py-3">
            <p className="text-xs text-muted-foreground">
              Open the print layout or download a high-resolution PDF document.
            </p>
            <div className="flex flex-col gap-2">
              <Button
                size="sm"
                variant="outline"
                className="justify-start gap-2"
                render={
                  <a
                    href={`/vouchers/${voucherId}/print?format=tax-invoice`}
                    target="_blank"
                    rel="noreferrer"
                  />
                }
              >
                <PrinterIcon aria-hidden className="size-4" />
                Open Tax Invoice (A4 Print Layout)
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="justify-start gap-2"
                render={
                  <a
                    href={`/vouchers/${voucherId}/print?format=thermal-80`}
                    target="_blank"
                    rel="noreferrer"
                  />
                }
              >
                <PrinterIcon aria-hidden className="size-4" />
                Open Thermal 80mm POS Receipt
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="justify-start gap-2"
                render={
                  <a
                    href={`/vouchers/${voucherId}/print?format=challan`}
                    target="_blank"
                    rel="noreferrer"
                  />
                }
              >
                <PrinterIcon aria-hidden className="size-4" />
                Open Delivery Challan
              </Button>
            </div>
            <div className="flex justify-end pt-2">
              <Button
                className="h-9"
                data-primary-cta
                size="sm"
                render={
                  <a
                    href={`/vouchers/${voucherId}/print?format=tax-invoice`}
                    target="_blank"
                    rel="noreferrer"
                  />
                }
              >
                <DownloadIcon aria-hidden className="mr-1.5 size-4" />
                Download PDF
              </Button>
            </div>
          </div>
        )}
      </DialogPopup>
    </Dialog>
  );
}
