"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@indisoftpro/ui/components/ui/dialog";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  CheckCircle2Icon,
  CopyIcon,
  CheckIcon,
  PrinterIcon,
  PlusIcon,
  BookOpenIcon,
  MessageSquareIcon,
  MailIcon,
  CreditCardIcon,
  FileTextIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { VOUCHER_TYPE_LABELS, formatEnumLabel } from "@indisoftpro/contracts";
import {
  getWhatsAppShareUrl,
  formatWhatsAppReminderText,
} from "@indisoftpro/services/reminders/format";

export interface PostSuccessModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  voucherId: string;
  voucherNumber: string;
  voucherType: string;
  totalAmount: string;
  partyName?: string | null;
  partyPhone?: string | null;
  partyAccountId?: string | null;
  paymentUrl?: string | null;
  companyName?: string;
  onCreateAnother: () => void;
  onViewLedger?: () => void;
  onSendEmail?: () => void;
  onRecordPayment?: () => void;
}

export function PostSuccessModal({
  open,
  onOpenChange,
  voucherId,
  voucherNumber,
  voucherType,
  totalAmount,
  partyName,
  partyPhone,
  paymentUrl,
  companyName = "Indisoftpro",
  onCreateAnother,
  onViewLedger,
  onSendEmail,
  onRecordPayment,
}: PostSuccessModalProps) {
  const router = useRouter();
  const [copied, setCopied] = React.useState(false);

  const voucherTypeLabel =
    VOUCHER_TYPE_LABELS[voucherType] ?? formatEnumLabel(voucherType);

  const formattedAmount = Number(totalAmount).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  const effectiveLink =
    paymentUrl ||
    (typeof window !== "undefined"
      ? `${window.location.origin}/vouchers/${voucherId}/print`
      : "");

  const handleCopyLink = () => {
    const target =
      effectiveLink ||
      (typeof window !== "undefined" ? window.location.href : "");
    if (!target) return;
    navigator.clipboard.writeText(target).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  const whatsAppUrl = React.useMemo(() => {
    const msg = formatWhatsAppReminderText({
      customerName: partyName,
      companyName,
      voucherNumber,
      amountDue: formattedAmount,
      paymentUrl: effectiveLink,
    });
    if (partyPhone) {
      return getWhatsAppShareUrl(partyPhone, msg);
    }
    return `https://wa.me/?text=${encodeURIComponent(
      msg ||
        `Invoice ${voucherNumber} for ₹${formattedAmount} from ${companyName}`,
    )}`;
  }, [
    partyPhone,
    partyName,
    companyName,
    voucherNumber,
    formattedAmount,
    effectiveLink,
  ]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader className="flex flex-col items-center text-center pb-2">
          <div className="mb-3 flex size-14 items-center justify-center rounded-2xl bg-badge-success text-badge-success-foreground">
            <CheckCircle2Icon weight="fill" className="size-8" />
          </div>
          <DialogTitle className="text-lg font-bold text-foreground">
            Voucher Posted Successfully!
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            {voucherTypeLabel} • {voucherNumber} • ₹{formattedAmount}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3 px-6 py-2">
          {/* Quick WhatsApp Share Action */}
          <a
            href={whatsAppUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full"
          >
            <Button
              type="button"
              variant="primary"
              size="md"
              className="w-full"
            >
              <MessageSquareIcon className="size-4" />
              <span>Share via WhatsApp</span>
            </Button>
          </a>

          {/* Copy Online Payment Link / Document Link */}
          <Button
            type="button"
            variant="secondary"
            size="md"
            className="w-full"
            onClick={handleCopyLink}
          >
            {copied ? (
              <>
                <CheckIcon className="size-4 text-success-foreground" />
                <span>Link Copied!</span>
              </>
            ) : (
              <>
                <CopyIcon className="size-4" />
                <span>Copy Link</span>
              </>
            )}
          </Button>

          {/* Send via Email Action */}
          {onSendEmail && (
            <Button
              type="button"
              variant="secondary"
              size="md"
              className="w-full"
              onClick={onSendEmail}
            >
              <MailIcon className="size-4" />
              <span>Send Invoice via Email</span>
            </Button>
          )}

          {/* Print PDF Action */}
          <Button
            type="button"
            variant="secondary"
            size="md"
            className="w-full"
            onClick={() => {
              window.open(`/vouchers/${voucherId}/print`, "_blank");
            }}
          >
            <PrinterIcon className="size-4" />
            <span>Download or Print PDF</span>
          </Button>

          {/* Print Thermal 80mm Action */}
          <Button
            type="button"
            variant="secondary"
            size="md"
            className="w-full"
            onClick={() => {
              window.open(
                `/vouchers/${voucherId}/print?format=thermal`,
                "_blank",
              );
            }}
          >
            <PrinterIcon className="size-4" />
            <span>Print Thermal 80mm</span>
          </Button>

          {/* View Entry Details Action */}
          <Button
            type="button"
            variant="secondary"
            size="md"
            className="w-full"
            onClick={() => {
              onOpenChange(false);
              router.push(`/vouchers/${voucherId}`);
            }}
          >
            <FileTextIcon className="size-4" />
            <span>View Entry Details</span>
          </Button>

          {/* Record Payment Action */}
          {onRecordPayment && (
            <Button
              type="button"
              variant="secondary"
              size="md"
              className="w-full"
              onClick={onRecordPayment}
            >
              <CreditCardIcon className="size-4" />
              <span>Record Payment Received</span>
            </Button>
          )}

          {/* View Ledger Action */}
          {onViewLedger && (
            <Button
              type="button"
              variant="secondary"
              size="md"
              className="w-full"
              onClick={onViewLedger}
            >
              <BookOpenIcon className="size-4" />
              <span>View Customer Ledger</span>
            </Button>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="primary" onClick={onCreateAnother}>
            <PlusIcon className="size-3.5" />
            <span>Create Another</span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
