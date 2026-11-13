"use client";

import * as React from "react";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Switch } from "@indisoftpro/ui/components/ui/switch";
import { Input } from "@indisoftpro/ui/components/ui/input";
import {
  CreditCardIcon,
  LinkIcon,
  CheckIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";
import { SettingRow } from "../rail/RailCard";
import type { LateFeeConfig, OnlinePaymentConfig } from "../../types";

export interface CollectTabProps {
  onlinePayment: OnlinePaymentConfig;
  onOnlinePaymentChange: (cfg: OnlinePaymentConfig) => void;
  showBankDetails?: boolean;
  onShowBankDetailsChange?: (val: boolean) => void;
  showUpiQr?: boolean;
  onShowUpiQrChange?: (val: boolean) => void;
  lateFee: LateFeeConfig;
  onLateFeeChange: (cfg: LateFeeConfig) => void;
  onOpenPaymentsSheet?: () => void;
  onGeneratePaymentLink?: () => void;
  paymentLinkUrl?: string;
  totalAmount?: string;
  className?: string;
}

export function CollectTab({
  onlinePayment,
  onOnlinePaymentChange,
  showBankDetails = true,
  onShowBankDetailsChange,
  showUpiQr = true,
  onShowUpiQrChange,
  lateFee,
  onLateFeeChange,
  onOpenPaymentsSheet,
  onGeneratePaymentLink,
  paymentLinkUrl,
  totalAmount = "0.00",
  className,
}: CollectTabProps) {
  const [copiedLink, setCopiedLink] = React.useState(false);

  const handleCopyLink = () => {
    const linkToCopy =
      paymentLinkUrl ||
      (typeof window !== "undefined"
        ? `${window.location.origin}/pay/current`
        : "");
    if (linkToCopy && typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(linkToCopy);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    }
  };

  const isConfigured = Boolean(onlinePayment.cashfreeConfigured);
  const isActive = isConfigured && onlinePayment.enabled;

  return (
    <div className={cn("flex flex-col gap-4 text-xs", className)}>
      {/* 1. Cashfree PG Online Collection Card */}
      <section
        aria-label="Payment Gateway"
        className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900/90"
      >
        <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-zinc-800/80">
          <div className="flex items-center gap-2 min-w-0">
            <CreditCardIcon className="size-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
              Cashfree Payment Gateway
            </h3>
          </div>
          <Badge variant={isActive ? "success-light" : isConfigured ? "secondary" : "warning"} className="shrink-0">
            {!isConfigured ? "Not Connected" : isActive ? "Active" : "Disabled"}
          </Badge>
        </div>

        <div className="pt-2">
          {!isConfigured ? (
            <div className="rounded-lg bg-amber-50/70 p-3 text-[11px] text-amber-900 dark:bg-amber-950/30 dark:text-amber-300">
              <p className="font-medium">No Payment Keys Configured</p>
              <p className="mt-1 text-amber-700 dark:text-amber-400">
                Configure your Cashfree API keys to collect customer payments via UPI, debit/credit cards, and Netbanking.
              </p>
              {onOpenPaymentsSheet && (
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={onOpenPaymentsSheet}
                  className="mt-2.5 h-7 w-full border-amber-300 bg-white text-xs font-medium text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-zinc-900 dark:text-amber-200"
                >
                  Configure Gateway &amp; Keys...
                </Button>
              )}
            </div>
          ) : (
            <div className="flex flex-col">
              <SettingRow
                label="Accept online payments"
                description="Instant UPI QR & Netbanking collection"
                control={
                  <Switch
                    checked={onlinePayment.enabled}
                    onCheckedChange={(c) =>
                      onOnlinePaymentChange({
                        ...onlinePayment,
                        enabled: Boolean(c),
                      })
                    }
                  />
                }
              />
              {onOpenPaymentsSheet && (
                <div className="pt-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    onClick={onOpenPaymentsSheet}
                    className="h-7 text-[11px] text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
                  >
                    Manage Gateway Settings →
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* 2. Document Presentation Card */}
      <section
        aria-label="Document payment options"
        className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900/90"
      >
        <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 pb-2">
          Print on Document
        </h3>

        <SettingRow
          label="Show bank details"
          description="Print Account No. & IFSC on invoice"
          control={
            <Switch
              checked={showBankDetails}
              onCheckedChange={(c) => onShowBankDetailsChange?.(Boolean(c))}
            />
          }
        />

        <SettingRow
          label="Show UPI QR code"
          description="Print dynamic scan-to-pay QR"
          control={
            <Switch
              checked={showUpiQr}
              onCheckedChange={(c) => onShowUpiQrChange?.(Boolean(c))}
            />
          }
        />
      </section>

      {/* 3. Late Fees & Interest Card */}
      <section
        aria-label="Late fee settings"
        className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900/90"
      >
        <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 pb-2">
          Late Fees &amp; Interest
        </h3>

        <SettingRow
          label="Charge late fee"
          description="Apply interest on overdue balances"
          control={
            <Switch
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
          <div className="mt-2 grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 dark:border-zinc-800/80">
            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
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
              <label className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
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

      {/* 4. Instant Payment Link Card */}
      {Number(totalAmount) > 0 && (
        <section
          aria-label="Instant Payment Link"
          className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900/90"
        >
          <div className="flex items-center gap-2 pb-2">
            <LinkIcon className="size-3.5 text-zinc-500" />
            <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
              Instant Payment Link
            </h3>
          </div>
          <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
            Send a direct payment link to your customer to collect ₹{totalAmount}.
          </p>
          <div className="mt-2 flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={handleCopyLink}
              className="h-7 flex-1 text-xs gap-1"
            >
              {copiedLink ? (
                <>
                  <CheckIcon className="size-3 text-emerald-600" />
                  <span>Copied!</span>
                </>
              ) : (
                <>
                  <LinkIcon className="size-3" />
                  <span>Copy Link</span>
                </>
              )}
            </Button>
            {onGeneratePaymentLink && (
              <Button
                type="button"
                variant="secondary"
                size="xs"
                onClick={onGeneratePaymentLink}
                className="h-7 text-xs"
              >
                Regenerate
              </Button>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
