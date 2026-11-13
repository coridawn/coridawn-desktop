"use client";

import * as React from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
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
} from "@indisoftpro/ui/components/ui/icons";
import { getWhatsAppShareUrl, formatWhatsAppReminderText } from "@indisoftpro/services/reminders/format";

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
  const [copied, setCopied] = React.useState(false);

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
    const target = effectiveLink || (typeof window !== "undefined" ? window.location.href : "");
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
      msg || `Invoice ${voucherNumber} for ₹${formattedAmount} from ${companyName}`,
    )}`;
  }, [partyPhone, partyName, companyName, voucherNumber, formattedAmount, effectiveLink]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader className="flex flex-col items-center text-center pb-2">
          <div className="mb-3 flex size-14 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400">
            <CheckCircle2Icon className="size-8" />
          </div>
          <DialogTitle className="text-lg font-bold text-zinc-900 dark:text-zinc-100">
            Voucher Posted Successfully!
          </DialogTitle>
          <DialogDescription className="text-xs text-zinc-500">
            {voucherType.toUpperCase()} • {voucherNumber} • ₹{formattedAmount}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3 py-2">
          {/* Quick WhatsApp Share Action */}
          <a
            href={whatsAppUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full"
          >
            <Button
              type="button"
              className="w-full h-10 gap-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              <MessageSquareIcon className="size-4" />
              <span>Share via WhatsApp</span>
            </Button>
          </a>

          {/* Copy Online Payment Link / Document Link */}
          <Button
            type="button"
            variant="outline"
            onClick={handleCopyLink}
            className="w-full h-10 gap-2 text-xs font-medium"
          >
            {copied ? (
              <>
                <CheckIcon className="size-4 text-emerald-600" />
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
              variant="outline"
              onClick={onSendEmail}
              className="w-full h-10 gap-2 text-xs font-medium"
            >
              <MailIcon className="size-4 text-blue-600 dark:text-blue-400" />
              <span>Send Invoice via Email</span>
            </Button>
          )}

          {/* Print PDF Action */}
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              window.open(`/vouchers/${voucherId}/print`, "_blank");
            }}
            className="w-full h-10 gap-2 text-xs font-medium"
          >
            <PrinterIcon className="size-4" />
            <span>Download or Print PDF</span>
          </Button>

          {/* Record Payment Action */}
          {onRecordPayment && (
            <Button
              type="button"
              variant="outline"
              onClick={onRecordPayment}
              className="w-full h-10 gap-2 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/20"
            >
              <CreditCardIcon className="size-4" />
              <span>Record Payment Received</span>
            </Button>
          )}

          {/* View Ledger Action */}
          {onViewLedger && (
            <Button
              type="button"
              variant="outline"
              onClick={onViewLedger}
              className="w-full h-10 gap-2 text-xs font-medium"
            >
              <BookOpenIcon className="size-4" />
              <span>View Customer Ledger</span>
            </Button>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-slate-100 pt-3 dark:border-zinc-800">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onOpenChange(false)}
            className="text-xs text-zinc-500"
          >
            Close
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={onCreateAnother}
            className="gap-1.5 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white"
          >
            <PlusIcon className="size-3.5" />
            <span>Create Another</span>
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
