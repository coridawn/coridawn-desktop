"use client";

import React, { useState, useEffect, useCallback, useTransition } from "react";
import { useRouter } from "next/navigation";
import Decimal from "decimal.js";
import { invalidateGridResource } from "@coridawn/ui/components/data-grid";
import {
  type VoucherType,
  type CreateVoucherInput,
  type VoucherLineInput,
  type VoucherStockLineInput,
  type VoucherPreviewResult,
} from "@coridawn/kernel";
import {
  VOUCHER_TYPES,
  fromSingleEntry,
  type BillAllocationInput,
} from "@coridawn/kernel/client";
import { Button } from "@coridawn/ui/components/ui/button";
import { Input } from "@coridawn/ui/components/ui/input";
import { DateField } from "@coridawn/ui/components/patterns/date-field";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectPopup,
  SelectItem,
} from "@coridawn/ui/components/ui/select";
import { Badge } from "@coridawn/ui/components/reui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@coridawn/ui/components/ui/table";
import {
  CheckIcon,
  PlusIcon,
  XIcon,
  ClockIcon,
  AlertTriangleIcon,
} from "@coridawn/ui/components/ui/icons";
import {
  FormWell,
  ProgressiveChip,
} from "@coridawn/ui/components/ui/progressive-well";
import { useOptionalShell } from "@/components/shell/shell-context";
import { BillAllocationModal } from "./bill-allocation-modal";
import { InventoryLinesTable } from "./inventory-lines-table";
import { VoucherPreviewModal } from "./voucher-preview-modal";
import { EntryStudio } from "@/modules/transactions/components/entry-flow/v3/EntryStudio";
import {
  previewVoucherEffectsAction,
  createDraftVoucherAction,
  updateDraftVoucherAction,
  postVoucherAction,
  amendVoucherAction,
  type VoucherDetail,
  type InventoryMasters,
} from "@/app/(shell)/vouchers/actions";

interface AccountOption {
  id: string;
  name: string;
  isParty: boolean;
  partyType: string | null;
  balance: string;
  balanceType: string;
}

interface VoucherEntryFormProps {
  initialVoucher?: VoucherDetail;
  amendingVoucherId?: string;
  accounts: AccountOption[];
  stockItems?: InventoryMasters["stockItems"];
  godowns?: InventoryMasters["godowns"];
}

const INVENTORY_VOUCHER_TYPES = new Set<VoucherType>([
  "sales",
  "purchase",
  "credit_note",
  "debit_note",
  "delivery_note",
  "receipt_note",
  "stock_journal",
]);

/**
 * The database stores voucher_type and bill_type as plain text, so a stored
 * voucher has to be re-checked before it can drive typed form state.
 */
const ALL_VOUCHER_TYPES: readonly string[] = VOUCHER_TYPES;
const BILL_TYPES: readonly string[] = [
  "new_ref",
  "against_ref",
  "advance",
  "on_account",
];

function asVoucherType(value: string | null | undefined): VoucherType {
  return value && ALL_VOUCHER_TYPES.includes(value)
    ? (value as VoucherType)
    : "sales";
}

function asBillAllocations(
  rows: VoucherDetail["billAllocations"],
): BillAllocationInput[] {
  return rows
    .filter((b) => b.billType !== null && BILL_TYPES.includes(b.billType))
    .map((b) => ({
      id: b.id,
      billType: b.billType as BillAllocationInput["billType"],
      billName: b.billName,
      amount: b.amount,
      dueDate: b.dueDate,
      creditPeriodDays: b.creditPeriodDays,
    }));
}

function asStockLines(
  rows: VoucherDetail["stockLines"],
): VoucherStockLineInput[] {
  return rows.map((s) => ({
    id: s.id,
    stockItemId: s.stockItemId,
    stockItemName: s.stockItemName,
    godownId: s.godownId,
    godownName: s.godownName,
    batchName: s.batchName,
    serialNumber: s.serialNumber,
    quantity: s.enteredQty ?? s.quantity,
    billedQuantity: s.billedQuantity,
    unitSymbol: s.enteredUnitSymbol ?? s.unitSymbol,
    enteredQty: s.enteredQty ?? s.quantity,
    enteredUnitId: s.enteredUnitId ?? null,
    enteredUnitSymbol: s.enteredUnitSymbol ?? s.unitSymbol ?? null,
    conversionFactor: s.conversionFactor ?? null,
    baseQty: s.baseQty ?? null,
    ratePerEnteredUnit: s.ratePerEnteredUnit ?? s.rate,
    rate: s.ratePerEnteredUnit ?? s.rate,
    amount: s.amount,
    discount: s.discount,
    hsnSac: s.hsnSac,
    gstRate: s.gstRate,
    isDeemedPositive: s.isDeemedPositive ?? undefined,
    narration: s.narration,
  }));
}

export function VoucherEntryForm({
  initialVoucher,
  amendingVoucherId,
  accounts,
  stockItems = [],
  godowns = [],
}: VoucherEntryFormProps) {
  const router = useRouter();
  const shell = useOptionalShell();
  const isCaPro = shell?.workspaceMode === "ca_pro";
  const [isPending, startTransition] = useTransition();
  const [pendingAction, setPendingAction] = useState<
    "preview" | "draft" | "post" | null
  >(null);

  // Core state
  const [voucherType, setVoucherType] = useState<VoucherType>(() =>
    asVoucherType(initialVoucher?.voucher?.voucherType),
  );
  const [date, setDate] = useState<string>(
    initialVoucher?.voucher?.date || new Date().toISOString().slice(0, 10),
  );
  const [narration, setNarration] = useState<string>(
    initialVoucher?.voucher?.narration || "",
  );
  const [referenceNo, setReferenceNo] = useState<string>(
    initialVoucher?.voucher?.referenceNo || "",
  );
  const [isOptional] = useState<boolean>(
    initialVoucher?.voucher?.isOptional || false,
  );
  const [isPostDated] = useState<boolean>(
    initialVoucher?.voucher?.isPostDated || false,
  );
  const [effectiveDate, setEffectiveDate] = useState<string>(
    initialVoucher?.voucher?.effectiveDate || "",
  );
  const [showRefFields, setShowRefFields] = useState<boolean>(() =>
    Boolean(
      initialVoucher?.voucher?.referenceNo ||
      initialVoucher?.voucher?.effectiveDate ||
      initialVoucher?.voucher?.isPostDated,
    ),
  );
  const [showNarration, setShowNarration] = useState<boolean>(() =>
    Boolean(initialVoucher?.voucher?.narration?.trim()),
  );
  const refFieldsVisible = isCaPro || showRefFields || isPostDated;
  const narrationVisible = isCaPro || showNarration;

  // Single-entry mode toggle
  const [isSingleEntry] = useState<boolean>(false);
  const [sourceAccountId, setSourceAccountId] = useState<string>(
    accounts[0]?.id || "",
  );

  // Double-entry lines
  const [lines, setLines] = useState<VoucherLineInput[]>(
    (): VoucherLineInput[] => {
      if (initialVoucher?.lines && initialVoucher.lines.length > 0) {
        return initialVoucher.lines.map((l) => ({
          accountId: l.accountId,
          debit: l.debit || "0.00",
          credit: l.credit || "0.00",
          narration: l.narration || "",
          ledgerName: l.ledgerName || "",
          billAllocations: asBillAllocations(
            initialVoucher.billAllocations?.filter(
              (b) => b.voucherLineId === l.id,
            ) ?? [],
          ),
        }));
      }
      return [
        {
          accountId: accounts[0]?.id || "",
          debit: "0.00",
          credit: "0.00",
          ledgerName: accounts[0]?.name || "",
        },
        {
          accountId: accounts[1]?.id || "",
          debit: "0.00",
          credit: "0.00",
          ledgerName: accounts[1]?.name || "",
        },
      ];
    },
  );

  // Stock lines
  const [stockLines, setStockLines] = useState<VoucherStockLineInput[]>(() =>
    asStockLines(initialVoucher?.stockLines ?? []),
  );

  // Bill allocation modal state
  const [activeBillLineIdx, setActiveBillLineIdx] = useState<number | null>(
    null,
  );

  // Preview modal state
  const [previewData, setPreviewData] = useState<VoucherPreviewResult | null>(
    null,
  );
  const [previewOpen, setPreviewOpen] = useState<boolean>(false);

  // Feedback & Draft persistence
  const [feedback, setFeedback] = useState<{
    type: "success" | "error" | "info";
    msg: string;
  } | null>(null);
  const [lastAutosave, setLastAutosave] = useState<string | null>(null);
  const [draftId, setDraftId] = useState<string | null>(
    initialVoucher?.voucher?.status === "draft"
      ? initialVoucher.voucher.id
      : null,
  );

  // Compute live balancing totals
  let totalDebit = new Decimal(0);
  let totalCredit = new Decimal(0);
  for (const l of lines) {
    try {
      totalDebit = totalDebit.plus(new Decimal(l.debit || 0));
      totalCredit = totalCredit.plus(new Decimal(l.credit || 0));
    } catch {
      // ignore parse errors
    }
  }
  const difference = totalDebit.minus(totalCredit).abs();
  const isBalanced =
    voucherType === "memorandum" ||
    voucherType === "stock_journal" ||
    (totalDebit.greaterThan(0) && totalDebit.equals(totalCredit));

  // Build current payload
  const buildPayload = useCallback((): Omit<
    CreateVoucherInput,
    "companyId" | "userId"
  > => {
    let finalLines = lines;
    if (isSingleEntry) {
      // Transform single-entry lines to balanced double-entry lines
      const seLines = lines.map((l) => ({
        accountId: l.accountId,
        amount: Number(l.debit) > 0 ? l.debit : l.credit,
        narration: l.narration,
        billAllocations: l.billAllocations,
      }));
      finalLines = fromSingleEntry(sourceAccountId, voucherType, seLines);
    }

    return {
      voucherType,
      date,
      narration: narration.trim() || undefined,
      referenceNo: referenceNo.trim() || undefined,
      isOptional,
      isPostDated,
      effectiveDate: isPostDated ? effectiveDate || date : undefined,
      lines: finalLines,
      stockLines: INVENTORY_VOUCHER_TYPES.has(voucherType)
        ? stockLines
        : undefined,
    };
  }, [
    lines,
    isSingleEntry,
    sourceAccountId,
    voucherType,
    date,
    narration,
    referenceNo,
    isOptional,
    isPostDated,
    effectiveDate,
    stockLines,
  ]);

  // Autosave to LocalStorage
  useEffect(() => {
    if (amendingVoucherId) return;
    const timer = setTimeout(() => {
      try {
        const payload = buildPayload();
        localStorage.setItem(
          `draft:voucher:${voucherType}`,
          JSON.stringify(payload),
        );
        setLastAutosave(new Date().toLocaleTimeString());
      } catch {
        // quota exceeded or SSR
      }
    }, 1500);
    return () => clearTimeout(timer);
  }, [amendingVoucherId, buildPayload, voucherType]);

  // Action: Add line
  const addLine = () => {
    setLines([
      ...lines,
      {
        accountId: accounts[0]?.id || "",
        debit: "0.00",
        credit: "0.00",
        ledgerName: accounts[0]?.name || "",
      },
    ]);
  };

  // Action: Remove line
  const removeLine = (index: number) => {
    if (lines.length <= 2) return;
    setLines(lines.filter((_, i) => i !== index));
  };

  // Action: Update line
  const updateLine = (
    index: number,
    field: keyof VoucherLineInput,
    value: VoucherLineInput[keyof VoucherLineInput],
  ) => {
    const updated = [...lines];
    const current = updated[index];
    if (!current) return;
    const line = { ...current, [field]: value };

    if (field === "accountId") {
      const acc = accounts.find((a) => a.id === value);
      if (acc) {
        line.ledgerName = acc.name;
        line.isParty = acc.isParty;
      }
    }

    updated[index] = line;
    setLines(updated);
  };

  // Action: Trigger preview
  const handleTriggerPreview = async () => {
    setFeedback(null);
    const payload = buildPayload();

    setPendingAction("preview");
    startTransition(async () => {
      try {
        const res = await previewVoucherEffectsAction(payload);
        if (!res.ok) {
          setFeedback({ type: "error", msg: res.error });
          return;
        }
        setPreviewData(res.data);
        setPreviewOpen(true);
      } finally {
        setPendingAction(null);
      }
    });
  };

  // Action: Save Draft
  const handleSaveDraft = async () => {
    setFeedback(null);
    const payload = buildPayload();

    setPendingAction("draft");
    startTransition(async () => {
      try {
        if (draftId) {
          const res = await updateDraftVoucherAction(draftId, payload);
          if (!res.ok) {
            setFeedback({ type: "error", msg: res.error });
            return;
          }
          setFeedback({ type: "success", msg: "Draft updated successfully." });
          invalidateGridResource("vouchers");
        } else {
          const res = await createDraftVoucherAction(payload);
          if (!res.ok) {
            setFeedback({ type: "error", msg: res.error });
            return;
          }
          setDraftId(res.data.voucher.id);
          setFeedback({ type: "success", msg: "Saved as Draft voucher." });
          invalidateGridResource("vouchers");
        }
      } finally {
        setPendingAction(null);
      }
    });
  };

  // Action: Confirm & Post Voucher
  const handleConfirmPost = async () => {
    const payload = buildPayload();

    setPendingAction("post");
    startTransition(async () => {
      try {
        if (amendingVoucherId) {
          const amendRes = await amendVoucherAction(amendingVoucherId, payload);
          if (!amendRes.ok) {
            setFeedback({ type: "error", msg: amendRes.error });
            setPreviewOpen(false);
            return;
          }

          invalidateGridResource("vouchers");
          setPreviewOpen(false);
          router.push(`/vouchers/${amendRes.data.id}`);
          return;
        }

        let vId = draftId;
        if (!vId) {
          const createRes = await createDraftVoucherAction(payload);
          if (!createRes.ok) {
            setFeedback({ type: "error", msg: createRes.error });
            setPreviewOpen(false);
            return;
          }
          vId = createRes.data.voucher.id;
        } else {
          const updateRes = await updateDraftVoucherAction(vId, payload);
          if (!updateRes.ok) {
            setFeedback({ type: "error", msg: updateRes.error });
            setPreviewOpen(false);
            return;
          }
        }

        const postRes = await postVoucherAction(vId!);
        if (!postRes.ok) {
          setFeedback({ type: "error", msg: postRes.error });
          setPreviewOpen(false);
          return;
        }

        invalidateGridResource("vouchers");
        localStorage.removeItem(`draft:voucher:${voucherType}`);
        setPreviewOpen(false);
        router.push(`/vouchers/${vId}`);
        router.refresh();
      } finally {
        setPendingAction(null);
      }
    });
  };

  const voucherTypeLabel = voucherType
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
  const reviewIssues = isBalanced
    ? []
    : [
        {
          id: "accounting-lines-balance",
          type: "blocking" as const,
          title: "Entry is out of balance",
          description: `Debit and credit differ by ₹${difference.toFixed(2)}.`,
          targetId: "accounting-lines",
        },
      ];
  const formViewContent = (
    <div className="flex h-full w-full flex-col overflow-hidden bg-muted">
      {/* Top Banner / Type Selector */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border bg-surface p-4">
        <div className="flex items-center gap-3">
          <span className="text-xs font-boldr text-muted-foreground">
            Voucher details
          </span>
          <Select
            items={[
              { value: "sales", label: "Sales (F8)" },
              { value: "purchase", label: "Purchase (F9)" },
              { value: "payment", label: "Payment (F5)" },
              { value: "receipt", label: "Receipt (F6)" },
              { value: "contra", label: "Contra (F4)" },
              { value: "journal", label: "Journal (F7)" },
              { value: "credit_note", label: "Credit Note" },
              { value: "debit_note", label: "Debit Note" },
              { value: "delivery_note", label: "Delivery Note" },
              { value: "receipt_note", label: "Receipt Note" },
              { value: "stock_journal", label: "Stock Journal" },
              { value: "memorandum", label: "Memorandum" },
            ]}
            value={voucherType}
            onValueChange={(val) => val && setVoucherType(val as VoucherType)}
          >
            <SelectTrigger className="h-9 px-3 text-sm font-semibold">
              <SelectValue placeholder="Select type">
                {(
                  {
                    sales: "Sales (F8)",
                    purchase: "Purchase (F9)",
                    payment: "Payment (F5)",
                    receipt: "Receipt (F6)",
                    contra: "Contra (F4)",
                    journal: "Journal (F7)",
                    credit_note: "Credit Note",
                    debit_note: "Debit Note",
                    delivery_note: "Delivery Note",
                    receipt_note: "Receipt Note",
                    purchase_order: "Purchase Order",
                    stock_journal: "Stock Journal",
                    memorandum: "Memorandum",
                  } satisfies Record<VoucherType, string>
                )[voucherType] ?? "Select type"}
              </SelectValue>
            </SelectTrigger>
            <SelectPopup>
              <SelectItem value="sales">Sales (F8)</SelectItem>
              <SelectItem value="purchase">Purchase (F9)</SelectItem>
              <SelectItem value="payment">Payment (F5)</SelectItem>
              <SelectItem value="receipt">Receipt (F6)</SelectItem>
              <SelectItem value="contra">Contra (F4)</SelectItem>
              <SelectItem value="journal">Journal (F7)</SelectItem>
              <SelectItem value="credit_note">Credit Note</SelectItem>
              <SelectItem value="debit_note">Debit Note</SelectItem>
              <SelectItem value="delivery_note">Delivery Note</SelectItem>
              <SelectItem value="receipt_note">Receipt Note</SelectItem>
              <SelectItem value="stock_journal">Stock Journal</SelectItem>
              <SelectItem value="memorandum">Memorandum</SelectItem>
            </SelectPopup>
          </Select>

          {isOptional && (
            <Badge variant="warning-light">Optional Voucher</Badge>
          )}

          {isPostDated && <Badge variant="info-light">Post-Dated</Badge>}
        </div>

        <div className="flex items-center gap-3">
          {lastAutosave && (
            <span className="text-xs text-muted-foreground flex items-center gap-1">
              <ClockIcon className="size-3.5" /> Autosaved {lastAutosave}
            </span>
          )}
        </div>
      </div>

      {feedback && (
        <div
          role={feedback.type === "error" ? "alert" : "status"}
          className={`p-3 text-xs border-b flex items-center gap-2 ${
            feedback.type === "error"
              ? "bg-destructive/10 text-destructive border-destructive/20"
              : "bg-success/10 text-success-foreground border-success/20"
          }`}
        >
          {feedback.type === "error" ? (
            <AlertTriangleIcon className="size-4 shrink-0" />
          ) : (
            <CheckIcon className="size-4 shrink-0" />
          )}
          <span>{feedback.msg}</span>
        </div>
      )}

      {/* Main Form Fields */}
      <div className="min-h-0 min-w-0 flex-1 overflow-y-auto p-4 sm:p-6 mx-auto w-full max-w-4xl flex flex-col gap-5">
        <FormWell title="Document details" cardClassName="gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-muted-foreground">
                Date (dd/mm/yyyy)
              </label>
              <DateField
                value={date}
                onChange={(val) => setDate(val)}
                className="w-full"
              />
            </div>

            {refFieldsVisible && (
              <div className="flex flex-col gap-1.5 animate-in fade-in-0 duration-200 motion-reduce:animate-none">
                <label className="text-xs font-medium text-muted-foreground">
                  Ref / Supplier Invoice No.
                </label>
                <Input
                  value={referenceNo}
                  onChange={(e) => setReferenceNo(e.target.value)}
                  placeholder="e.g. INV-908"
                  className="text-xs"
                />
              </div>
            )}

            {isSingleEntry && (
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">
                  Account (Bank / Cash)
                </label>
                <Select
                  items={accounts.map((acc) => ({
                    value: acc.id,
                    label: `${acc.name} (₹${acc.balance} ${acc.balanceType})`,
                  }))}
                  value={sourceAccountId}
                  onValueChange={(val) => val && setSourceAccountId(val)}
                >
                  <SelectTrigger className="w-full text-xs font-medium">
                    <SelectValue placeholder="Choose account" />
                  </SelectTrigger>
                  <SelectPopup>
                    {accounts.map((acc) => (
                      <SelectItem key={acc.id} value={acc.id}>
                        {acc.name} (₹{acc.balance} {acc.balanceType})
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
              </div>
            )}

            {isPostDated && (
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">
                  Effective Date
                </label>
                <DateField
                  value={effectiveDate}
                  onChange={(val) => setEffectiveDate(val)}
                  className="w-full"
                />
              </div>
            )}
          </div>

          {!isCaPro && (!refFieldsVisible || !narrationVisible) && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {!refFieldsVisible && (
                <ProgressiveChip
                  label="Reference / Invoice No."
                  onClick={() => setShowRefFields(true)}
                />
              )}
              {!narrationVisible && (
                <ProgressiveChip
                  label="Voucher narration"
                  onClick={() => setShowNarration(true)}
                />
              )}
            </div>
          )}
        </FormWell>

        {/* Double-Entry Ledger Lines Grid */}
        <FormWell
          id="accounting-lines"
          title="Accounting particulars"
          description="Press Tab or Enter to navigate rows."
          cardClassName="p-0 overflow-hidden"
        >
          <Table className="w-full min-w-max text-xs border-collapse">
            <TableHeader>
              <TableRow className="border-b text-muted-foreground bg-muted/20 text-left">
                <TableHead className="py-2.5 px-3 font-medium w-10 tabular-nums">
                  #
                </TableHead>
                <TableHead className="py-2.5 px-3 font-medium w-20">
                  Dr / Cr
                </TableHead>
                <TableHead className="py-2.5 px-3 font-medium">
                  Particulars (Account)
                </TableHead>
                <TableHead className="py-2.5 px-3 font-medium w-36 text-right">
                  Debit (₹)
                </TableHead>
                <TableHead className="py-2.5 px-3 font-medium w-36 text-right">
                  Credit (₹)
                </TableHead>
                <TableHead className="py-2.5 px-3 font-medium w-48">
                  Line Note / Bill Allocation
                </TableHead>
                <TableHead className="py-2.5 px-2 w-8"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className="divide-y">
              {lines.map((line, idx) => {
                const hasBills =
                  line.billAllocations && line.billAllocations.length > 0;
                return (
                  <TableRow
                    key={idx}
                    className="hover:bg-muted/30 transition-colors"
                  >
                    <TableCell className="py-2 px-3 text-xs text-muted-foreground/80 tabular-nums">
                      {idx + 1}
                    </TableCell>
                    <TableCell className="py-2 px-3">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          if (Number(line.debit) > 0) {
                            updateLine(idx, "credit", line.debit);
                            updateLine(idx, "debit", "0.00");
                          } else {
                            updateLine(idx, "debit", line.credit || "0.00");
                            updateLine(idx, "credit", "0.00");
                          }
                        }}
                        className="h-6 px-2 tabular-nums text-xs font-bold"
                      >
                        {Number(line.debit) > 0 ? "Dr" : "Cr"}
                      </Button>
                    </TableCell>

                    <TableCell className="py-2 px-3">
                      <Select
                        items={accounts.map((acc) => ({
                          value: acc.id,
                          label: `${acc.name} — (Balance: ₹${acc.balance} ${acc.balanceType})`,
                        }))}
                        value={line.accountId}
                        onValueChange={(val) =>
                          val && updateLine(idx, "accountId", val)
                        }
                      >
                        <SelectTrigger className="w-full h-7 text-xs font-medium">
                          <SelectValue placeholder="Select account" />
                        </SelectTrigger>
                        <SelectPopup>
                          {accounts.map((acc) => (
                            <SelectItem key={acc.id} value={acc.id}>
                              {acc.name} — (Balance: ₹{acc.balance}{" "}
                              {acc.balanceType})
                            </SelectItem>
                          ))}
                        </SelectPopup>
                      </Select>
                    </TableCell>

                    <TableCell className="py-2 px-3">
                      <Input
                        type="number"
                        step="0.01"
                        value={line.debit}
                        onChange={(e) =>
                          updateLine(idx, "debit", e.target.value)
                        }
                        placeholder="0.00"
                        className="h-7 text-xs text-right tabular-nums"
                      />
                    </TableCell>

                    <TableCell className="py-2 px-3">
                      <Input
                        type="number"
                        step="0.01"
                        value={line.credit}
                        onChange={(e) =>
                          updateLine(idx, "credit", e.target.value)
                        }
                        placeholder="0.00"
                        className="h-7 text-xs text-right tabular-nums"
                      />
                    </TableCell>

                    <TableCell className="py-2 px-3 flex items-center gap-2">
                      <Input
                        value={line.narration || ""}
                        onChange={(e) =>
                          updateLine(idx, "narration", e.target.value)
                        }
                        placeholder="Note"
                        className="h-7 text-xs flex-1"
                      />
                      <Button
                        type="button"
                        variant={hasBills ? "primary" : "secondary"}
                        size="sm"
                        onClick={() => setActiveBillLineIdx(idx)}
                        className="h-7 text-xs px-2 shrink-0"
                      >
                        {hasBills
                          ? `Bills (${line.billAllocations?.length})`
                          : "Bills"}
                      </Button>
                    </TableCell>

                    <TableCell className="py-2 px-2 text-center">
                      {lines.length > 2 && (
                        <Button
                          type="button"
                          variant="tertiary"
                          size="icon"
                          onClick={() => removeLine(idx)}
                          className="size-7 text-muted-foreground hover:text-destructive"
                        >
                          <XIcon className="size-3.5" />
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
            <TableFooter className="bg-muted/40 border-t font-semibold">
              <TableRow>
                <TableCell colSpan={3} className="py-2.5 px-3">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={addLine}
                    className="h-7 text-xs gap-1"
                  >
                    <PlusIcon className="size-3.5" />
                    <span>Add Line</span>
                  </Button>
                </TableCell>
                <TableCell className="py-2.5 px-3 text-right tabular-nums text-success-foreground">
                  ₹{totalDebit.toFixed(2)}
                </TableCell>
                <TableCell className="py-2.5 px-3 text-right tabular-nums text-info-foreground">
                  ₹{totalCredit.toFixed(2)}
                </TableCell>
                <TableCell colSpan={2} className="py-2.5 px-3 text-right">
                  {isBalanced ? (
                    <span className="inline-flex items-center gap-1 text-success-foreground font-medium">
                      <CheckIcon className="size-3.5" /> Balanced
                    </span>
                  ) : (
                    <span className="text-destructive font-medium">
                      Difference: ₹{difference.toFixed(2)}
                    </span>
                  )}
                </TableCell>
              </TableRow>
            </TableFooter>
          </Table>
        </FormWell>

        {/* Inventory Lines Table (if applicable) */}
        {INVENTORY_VOUCHER_TYPES.has(voucherType) && (
          <InventoryLinesTable
            lines={stockLines}
            onChange={setStockLines}
            stockItems={stockItems}
            godowns={godowns}
          />
        )}

        {/* Overall Narration Field */}
        {narrationVisible && (
          <FormWell title="Voucher narration" cardClassName="gap-2">
            <Input
              value={narration}
              onChange={(e) => setNarration(e.target.value)}
              placeholder="Detailed description of the transaction..."
              className="text-xs"
            />
          </FormWell>
        )}
      </div>

      {/* Bill Allocation Modal */}
      {activeBillLineIdx !== null && (
        <BillAllocationModal
          open={activeBillLineIdx !== null}
          onOpenChange={(open) => !open && setActiveBillLineIdx(null)}
          ledgerName={lines[activeBillLineIdx]?.ledgerName || "Party Account"}
          expectedAmount={
            Number(lines[activeBillLineIdx]?.debit) > 0
              ? lines[activeBillLineIdx]?.debit || "0.00"
              : lines[activeBillLineIdx]?.credit || "0.00"
          }
          allocations={lines[activeBillLineIdx]?.billAllocations || []}
          onSave={(allocs) => {
            if (activeBillLineIdx !== null) {
              updateLine(activeBillLineIdx, "billAllocations", allocs);
            }
          }}
        />
      )}

      {/* Ledger Preview Modal */}
      <VoucherPreviewModal
        open={previewOpen}
        onOpenChange={setPreviewOpen}
        preview={previewData}
        voucherType={voucherType}
        voucherDate={date}
        onConfirmPost={handleConfirmPost}
        isPosting={isPending}
      />
    </div>
  );

  return (
    <EntryStudio
      title={
        amendingVoucherId
          ? `Amend ${voucherTypeLabel}`
          : `Edit ${voucherTypeLabel} voucher`
      }
      status="draft"
      saveStatus={
        pendingAction === "draft"
          ? "saving"
          : amendingVoucherId
            ? "dirty"
            : "clean"
      }
      lastSavedAt={null}
      reviewIssues={reviewIssues}
      isPosting={isPending}
      isSavingDraft={pendingAction === "draft"}
      canPost={isBalanced}
      onSaveDraft={handleSaveDraft}
      onPost={() => void handleTriggerPreview()}
      showSaveDraft={!amendingVoucherId}
      disableSaveDraft={isPending}
      showPostOptions={false}
      primaryActionLabel="Preview & Post"
      primaryPendingLabel={
        pendingAction === "preview" ? "Previewing..." : "Posting..."
      }
      postTooltip={
        amendingVoucherId
          ? "Preview the amendment before replacing the posted voucher."
          : "Review ledger impact before posting."
      }
      customCanvas={formViewContent}
      railContent={
        <div className="flex flex-col gap-4 p-4">
          <div className="flex flex-col gap-1">
            <h2 className="text-sm font-semibold text-foreground">
              Ledger summary
            </h2>
            <p className="text-xs text-muted-foreground">
              {amendingVoucherId
                ? `Replacing ${initialVoucher?.voucher?.voucherNumber ?? "the posted voucher"} after confirmation.`
                : "Review debit and credit totals before posting."}
            </p>
          </div>
          <dl className="flex flex-col gap-2 text-sm">
            <div className="flex items-center justify-between gap-3">
              <dt className="text-muted-foreground">Debit</dt>
              <dd className="tabular-nums text-foreground">
                ₹{totalDebit.toFixed(2)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-muted-foreground">Credit</dt>
              <dd className="tabular-nums text-foreground">
                ₹{totalCredit.toFixed(2)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 border-t border-border pt-2">
              <dt className="font-medium text-foreground">Difference</dt>
              <dd className="tabular-nums font-medium text-foreground">
                ₹{difference.toFixed(2)}
              </dd>
            </div>
          </dl>
          <p className="text-xs text-muted-foreground">
            {amendingVoucherId
              ? "The original remains posted until the amended entry is confirmed."
              : "The preview shows the ledger effects before they are committed."}
          </p>
        </div>
      }
    >
      {null}
    </EntryStudio>
  );
}
