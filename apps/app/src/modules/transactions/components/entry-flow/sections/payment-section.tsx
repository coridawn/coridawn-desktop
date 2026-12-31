"use client";

import { useMemo } from "react";
import Decimal from "decimal.js";
import type { FlowAccount, OpenBill } from "@coridawn/services/transactions";
import type { EntryFlow } from "@coridawn/services/transactions/flows";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  LandmarkIcon,
  QrCodeIcon,
  TriangleAlertIcon,
  WalletIcon,
} from "@coridawn/ui/components/ui/icons";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";
import {
  Combobox,
  ComboboxButton,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxPopup,
  ComboboxSearch,
} from "@coridawn/ui/components/ui/combobox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import { Switch } from "@coridawn/ui/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@coridawn/ui/components/ui/table";
import { formatInr, formatIsoToDdMmYyyy } from "../indian-states";
import type { CompanyInvoiceProfile, InvoiceStyleConfig } from "../types";

export type SettleMode = "invoices" | "on_account" | "advance";

interface CashAccountPickerProps {
  id: string;
  accounts: FlowAccount[];
  value: string;
  placeholder: string;
  onValueChange: (id: string) => void;
}

function CashAccountPicker({
  id,
  accounts,
  value,
  placeholder,
  onValueChange,
}: CashAccountPickerProps) {
  const selectedAccount =
    accounts.find((account) => account.id === value) ?? null;

  return (
    <Combobox
      items={accounts}
      value={selectedAccount}
      onValueChange={(account) => {
        if (account) onValueChange(account.id);
      }}
      itemToStringValue={(account) => account.id}
      itemToStringLabel={(account) => account.name}
    >
      <ComboboxButton
        id={id}
        size="default"
        variant="outline"
        className="w-full"
      >
        {selectedAccount?.name ?? placeholder}
      </ComboboxButton>
      <ComboboxPopup className="w-72">
        <ComboboxSearch aria-label="Search cash and bank accounts" />
        <ComboboxEmpty>No matching accounts found.</ComboboxEmpty>
        <ComboboxList>
          {(account) => (
            <ComboboxItem
              key={account.id}
              value={account}
              description={`Balance: ${formatInr(account.balance)} ${account.balanceType}`}
            >
              {account.name}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxPopup>
    </Combobox>
  );
}

/**
 * Pure FIFO open-bill auto-allocation helper (oldest bills first) using Decimal.js.
 */
export function allocateOldestFirst(
  openBills: OpenBill[],
  targetAmount: string,
): Record<string, string> {
  let remaining: Decimal;
  try {
    remaining = new Decimal(targetAmount || "0");
    if (remaining.isNegative()) remaining = new Decimal(0);
  } catch {
    remaining = new Decimal(0);
  }

  const sorted = [...openBills].sort((a, b) =>
    a.voucherDate.localeCompare(b.voucherDate),
  );
  const result: Record<string, string> = {};

  for (const bill of sorted) {
    const out = new Decimal(bill.outstanding || "0");
    if (remaining.lte(0) || out.lte(0)) {
      result[bill.billName] = "0.00";
      continue;
    }
    const alloc = Decimal.min(remaining, out);
    result[bill.billName] = alloc.toFixed(2);
    remaining = remaining.minus(alloc);
  }

  return result;
}

export interface PaymentSectionProps {
  flow: EntryFlow;
  cashAccounts: FlowAccount[];
  cashAccountId: string;
  onCashAccountChange: (id: string) => void;
  toAccountId: string;
  onToAccountChange: (id: string) => void;
  amount: string;
  onAmountChange: (amt: string) => void;
  settleMode: SettleMode;
  onSettleModeChange: (mode: SettleMode) => void;
  openBills: OpenBill[];
  allocated: Record<string, string>;
  onAllocatedChange: (next: Record<string, string>) => void;
  invoiceTotal: string;
  paidNowEnabled: boolean;
  onPaidNowEnabledChange: (enabled: boolean) => void;
  amountPaidNow: string;
  onAmountPaidNowChange: (amt: string) => void;
  paymentModeLabel: string;
  onPaymentModeLabelChange: (mode: string) => void;
  companyProfile: CompanyInvoiceProfile;
  styleConfig: InvoiceStyleConfig;
  voucherNumber: string;
}

export function PaymentSection({
  flow,
  cashAccounts,
  cashAccountId,
  onCashAccountChange,
  toAccountId,
  onToAccountChange,
  amount,
  onAmountChange,
  settleMode,
  onSettleModeChange,
  openBills,
  allocated,
  onAllocatedChange,
  invoiceTotal,
  paidNowEnabled,
  onPaidNowEnabledChange,
  amountPaidNow,
  onAmountPaidNowChange,
  paymentModeLabel,
  onPaymentModeLabelChange,
  companyProfile,
  styleConfig,
  voucherNumber,
}: PaymentSectionProps) {
  const allocatedSum = useMemo(() => {
    let sum = new Decimal(0);
    for (const val of Object.values(allocated)) {
      try {
        sum = sum.plus(new Decimal(val || "0"));
      } catch {
        // ignore partial typing
      }
    }
    return sum;
  }, [allocated]);

  const entryAmountDec = useMemo(() => {
    try {
      return new Decimal(amount || "0");
    } catch {
      return new Decimal(0);
    }
  }, [amount]);

  const unallocatedDiff = useMemo(
    () => entryAmountDec.minus(allocatedSum),
    [allocatedSum, entryAmountDec],
  );

  // 1. Contra Transfer Flow (`transfer`)
  if (flow.id === "transfer") {
    const sameAccountError =
      Boolean(cashAccountId) && cashAccountId === toAccountId;

    return (
      <div className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="flex flex-col gap-1">
            <Label htmlFor="transfer-from-account" className="text-xs">
              Transfer From (Source Cash / Bank)
            </Label>
            <CashAccountPicker
              id="transfer-from-account"
              accounts={cashAccounts}
              value={cashAccountId}
              onValueChange={onCashAccountChange}
              placeholder="Select source account"
            />
          </div>

          <div className="flex flex-col gap-1">
            <Label htmlFor="transfer-to-account" className="text-xs">
              Transfer To (Destination Cash / Bank)
            </Label>
            <CashAccountPicker
              id="transfer-to-account"
              accounts={cashAccounts}
              value={toAccountId}
              onValueChange={onToAccountChange}
              placeholder="Select destination account"
            />
          </div>

          <div className="flex flex-col gap-1">
            <Label htmlFor="transfer-amount-input" className="text-xs">
              Transfer Amount (₹)
            </Label>
            <Input
              id="transfer-amount-input"
              value={amount}
              onChange={(e) => onAmountChange(e.target.value)}
              className="tabular-nums text-sm tabular-nums text-right"
            />
          </div>
        </div>

        {sameAccountError && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-sm border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
          >
            <TriangleAlertIcon className="size-4 shrink-0" aria-hidden="true" />
            <span>
              Source and destination accounts must be different for a contra
              transfer.
            </span>
          </div>
        )}
      </div>
    );
  }

  // 2. Receipt (`money-in`) and Payment (`money-out`) Settlement Flows
  if (flow.settlesBills) {
    return (
      <div className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="flex flex-col gap-1">
            <Label htmlFor="settle-cash-account" className="text-xs">
              {flow.cash === "in" ? "Deposit Into" : "Paid From"} (Cash / Bank)
            </Label>
            <CashAccountPicker
              id="settle-cash-account"
              accounts={cashAccounts}
              value={cashAccountId}
              onValueChange={onCashAccountChange}
              placeholder="Select account"
            />
          </div>

          <div className="flex flex-col gap-1">
            <Label htmlFor="settle-mode-select" className="text-xs">
              Settlement Type
            </Label>
            <Select
              items={[
                { value: "invoices", label: "Against Open Invoices / Bills" },
                { value: "on_account", label: "Leave On Account" },
                { value: "advance", label: "Advance Receipt / Payment" },
              ]}
              value={settleMode}
              onValueChange={(val) => {
                if (
                  val === "invoices" ||
                  val === "on_account" ||
                  val === "advance"
                ) {
                  onSettleModeChange(val);
                }
              }}
            >
              <SelectTrigger id="settle-mode-select">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="invoices">
                  Against Open Invoices / Bills
                </SelectItem>
                <SelectItem value="on_account">Leave On Account</SelectItem>
                <SelectItem value="advance">
                  Advance Receipt / Payment
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-col gap-1">
            <Label htmlFor="settle-total-amount" className="text-xs">
              {flow.cash === "in" ? "Amount Received (₹)" : "Amount Paid (₹)"}
            </Label>
            <Input
              id="settle-total-amount"
              value={amount}
              onChange={(e) => onAmountChange(e.target.value)}
              className="tabular-nums text-sm tabular-nums text-right"
            />
          </div>
        </div>

        {settleMode === "invoices" && (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs">
                <span className="font-semibold text-foreground">
                  Open Bills ({openBills.length})
                </span>
                <Badge
                  data-testid="payment-unallocated-badge"
                  variant={
                    unallocatedDiff.isZero()
                      ? "success-light"
                      : unallocatedDiff.isNegative()
                        ? "destructive-light"
                        : "warning-light"
                  }
                >
                  {unallocatedDiff.gt(0)
                    ? `${formatInr(unallocatedDiff.toFixed(2))} will be kept on account`
                    : `Allocated: ${formatInr(allocatedSum.toFixed(2))} ✓`}
                </Badge>
              </div>

              <div className="voucher-no-print flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  data-testid="payment-match-by-amount"
                  onClick={() => {
                    const target = new Decimal(amount || "0");
                    const exact = openBills.find((b) =>
                      new Decimal(b.outstanding).eq(target),
                    );
                    if (exact) {
                      onAllocatedChange({
                        [exact.billName]: exact.outstanding,
                      });
                    } else {
                      onAllocatedChange(allocateOldestFirst(openBills, amount));
                    }
                  }}
                >
                  Match by amount
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    const next = allocateOldestFirst(openBills, amount);
                    onAllocatedChange(next);
                  }}
                >
                  Auto-allocate oldest first
                </Button>
                <Button
                  type="button"
                  variant="tertiary"
                  size="sm"
                  onClick={() => {
                    onAmountChange(allocatedSum.toFixed(2));
                  }}
                >
                  Match amount to allocated
                </Button>
              </div>
            </div>

            {openBills.length === 0 ? (
              <div className="rounded-sm border border-solid border-border bg-muted p-4 text-center text-xs text-muted-foreground">
                No open bills found for this party. Switch to{" "}
                <strong>On Account</strong> or <strong>Advance</strong> above if
                recording a standalone payment.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-sm border border-border">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted text-xs">
                      <TableHead className="w-10 text-left text-xs text-muted-foreground/75 tabular-nums">
                        #
                      </TableHead>
                      <TableHead>Bill #</TableHead>
                      <TableHead>Bill Date</TableHead>
                      <TableHead>Due Date</TableHead>
                      <TableHead className="text-right">Billed (₹)</TableHead>
                      <TableHead className="text-right">
                        Outstanding (₹)
                      </TableHead>
                      <TableHead className="w-40 text-right">
                        Allocate Now (₹)
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {openBills.map((bill, rowIdx) => {
                      const currentAlloc = allocated[bill.billName] ?? "0.00";
                      return (
                        <TableRow
                          key={bill.billName}
                          className="text-xs tabular-nums"
                        >
                          <TableCell className="w-10 text-left text-xs text-muted-foreground/80 tabular-nums">
                            {rowIdx + 1}
                          </TableCell>
                          <TableCell className="tabular-nums font-medium">
                            {bill.billName}
                          </TableCell>
                          <TableCell>
                            {formatIsoToDdMmYyyy(bill.voucherDate)}
                          </TableCell>
                          <TableCell>
                            {bill.dueDate
                              ? formatIsoToDdMmYyyy(bill.dueDate)
                              : "—"}
                          </TableCell>
                          <TableCell className="text-right tabular-nums">
                            {formatInr(bill.billed)}
                          </TableCell>
                          <TableCell className="text-right tabular-nums">
                            {formatInr(bill.outstanding)}
                          </TableCell>
                          <TableCell className="text-right">
                            <Input
                              value={currentAlloc}
                              onChange={(e) =>
                                onAllocatedChange({
                                  ...allocated,
                                  [bill.billName]: e.target.value,
                                })
                              }
                              className="text-right tabular-nums text-xs tabular-nums"
                            />
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  // 3. Invoice Flows (`sale`, `purchase`): "Receive / Pay Now" + Bank / UPI QR Block
  const upiUri = companyProfile.upiId
    ? `upi://pay?pa=${encodeURIComponent(companyProfile.upiId)}&pn=${encodeURIComponent(companyProfile.legalName || "Merchant")}&am=${encodeURIComponent(invoiceTotal || "0.00")}&cu=INR&tn=${encodeURIComponent(voucherNumber || "Invoice")}`
    : null;

  return (
    <div className="flex flex-col gap-4">
      <div className="voucher-no-print flex flex-wrap items-center justify-between gap-3 rounded-sm border border-border bg-muted/70 px-3.5 py-2.5">
        <div className="flex items-center gap-2.5">
          <WalletIcon
            className="size-4 text-muted-foreground"
            aria-hidden="true"
          />
          <div className="flex flex-col">
            <Label
              htmlFor="paid-now-toggle"
              className="text-xs font-semibold text-foreground cursor-pointer"
            >
              {flow.party === "supplier"
                ? "Record immediate payment against this purchase"
                : "Record immediate payment received on this invoice"}
            </Label>
            <span className="text-xs text-muted-foreground">
              Updates the Amount Due on the printed sheet immediately.
            </span>
          </div>
        </div>
        <Switch
          id="paid-now-toggle"
          checked={paidNowEnabled}
          onCheckedChange={(c) => {
            const enabled = Boolean(c);
            onPaidNowEnabledChange(enabled);
            if (enabled && Number(amountPaidNow) === 0) {
              onAmountPaidNowChange(invoiceTotal);
            } else if (!enabled) {
              onAmountPaidNowChange("0.00");
            }
          }}
        />
      </div>

      {paidNowEnabled && (
        <div className="voucher-no-print grid gap-3 rounded-sm border border-border p-3 sm:grid-cols-3">
          <div className="flex flex-col gap-1">
            <Label htmlFor="invoice-paid-account" className="text-xs">
              {flow.party === "supplier" ? "Paid From" : "Deposit Into"}
            </Label>
            <CashAccountPicker
              id="invoice-paid-account"
              accounts={cashAccounts}
              value={cashAccountId}
              onValueChange={onCashAccountChange}
              placeholder="Choose Cash / Bank"
            />
          </div>

          <div className="flex flex-col gap-1">
            <Label htmlFor="invoice-payment-mode" className="text-xs">
              Payment Mode
            </Label>
            <Select
              items={[
                { value: "UPI", label: "UPI (GPay / PhonePe)" },
                { value: "NEFT/IMPS", label: "Bank Transfer (NEFT / IMPS)" },
                { value: "Cash", label: "Cash" },
                { value: "Card", label: "Card" },
                { value: "Cheque", label: "Cheque" },
              ]}
              value={paymentModeLabel}
              onValueChange={(val) => {
                if (val) onPaymentModeLabelChange(val);
              }}
            >
              <SelectTrigger id="invoice-payment-mode">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="UPI">UPI (GPay / PhonePe)</SelectItem>
                <SelectItem value="NEFT/IMPS">
                  Bank Transfer (NEFT / IMPS)
                </SelectItem>
                <SelectItem value="Cash">Cash</SelectItem>
                <SelectItem value="Card">Card</SelectItem>
                <SelectItem value="Cheque">Cheque</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between">
              <Label htmlFor="invoice-paid-now-amount" className="text-xs">
                Amount {flow.party === "supplier" ? "Paid" : "Received"} (₹)
              </Label>
              <Button
                type="button"
                variant="tertiary"
                size="sm"
                onClick={() => onAmountPaidNowChange(invoiceTotal)}
              >
                Full {formatInr(invoiceTotal)}
              </Button>
            </div>
            <Input
              id="invoice-paid-now-amount"
              value={amountPaidNow}
              onChange={(e) => onAmountPaidNowChange(e.target.value)}
              className="tabular-nums text-xs tabular-nums text-right"
            />
          </div>
        </div>
      )}

      {/* Bank Details & UPI Payment Footer on Sheet */}
      {(styleConfig.showBankDetails || styleConfig.showUpiQr) && (
        <div className="grid gap-4 rounded-sm border border-border bg-muted/50 p-3.5 sm:grid-cols-2">
          {styleConfig.showBankDetails && (
            <div className="flex items-start gap-2.5 text-xs">
              <LandmarkIcon
                className="size-4 shrink-0 text-muted-foreground mt-0.5"
                aria-hidden="true"
              />
              <div className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="font-semibold text-foreground">
                  Bank &amp; NEFT / RTGS Details
                </span>
                <span>
                  Beneficiary: {companyProfile.legalName || "Your Business"}
                </span>
                <span>
                  Bank:{" "}
                  {companyProfile.bankName || "Primary Business Current A/c"}
                </span>
                {companyProfile.bankAccountNumber && (
                  <span className="tabular-nums">
                    A/c No: {companyProfile.bankAccountNumber} · IFSC:{" "}
                    {companyProfile.bankIfsc || "—"}
                  </span>
                )}
              </div>
            </div>
          )}

          {styleConfig.showUpiQr && (
            <div className="flex items-start gap-2.5 text-xs">
              <QrCodeIcon
                className="size-4 shrink-0 text-muted-foreground mt-0.5"
                aria-hidden="true"
              />
              <div className="flex flex-col gap-0.5 text-muted-foreground">
                <span className="font-semibold text-foreground">
                  Instant UPI Payment
                </span>
                {upiUri ? (
                  <span className="tabular-nums text-foreground">
                    UPI ID: {companyProfile.upiId}
                  </span>
                ) : (
                  <span className="text-muted-foreground">
                    Accept UPI QR &amp; Cashfree payment links by enabling
                    Online Payments in the right-hand Settings rail.
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
