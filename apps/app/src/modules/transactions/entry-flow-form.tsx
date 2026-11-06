"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import { useRouter } from "next/navigation";
import Decimal from "decimal.js";
import { formatINR } from "@indisoftpro/i18n";
import {
  dueDateFrom,
  emptyLine,
  lineAmount,
  type EntryFlow,
  type FlowLine,
} from "@indisoftpro/services/transactions/flows";
import type {
  FlowAccount,
  FlowPreview,
  FlowSubmission,
  NewParty,
  OpenBill,
} from "@indisoftpro/services/transactions";
import {
  postVoucherAction,
  type InventoryMasters,
} from "@/app/(shell)/vouchers/actions";
import {
  createPartyAction,
  getOpenBillsAction,
  postFlowAction,
  previewFlowAction,
  saveFlowDraftAction,
} from "@/app/(shell)/vouchers/flow-actions";
import { EntryLayout } from "@indisoftpro/ui/components/patterns/entry-layout";
import { DateField } from "@indisoftpro/ui/components/patterns/date-field";
import { PartyPicker, type PartyOption } from "@indisoftpro/ui/components/patterns/pickers";
import { PillSelect, type PillSelectOption } from "@indisoftpro/ui/components/ui/pill-select";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { Switch } from "@indisoftpro/ui/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@indisoftpro/ui/components/ui/table";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "@indisoftpro/ui/components/ui/dialog";
import {
  AlertTriangleIcon,
  PlusIcon,
  XIcon,
} from "@indisoftpro/ui/components/ui/icons";

/** Reserved keys of the groups a cash or bank ledger can live in. */
const CASH_GROUP_KEYS = ["cash_in_hand", "bank_accounts"];

type SettleMode = "invoices" | "on_account" | "advance";

export interface TaxRateOption {
  id: string;
  label: string;
  rate: string;
  cess: string;
  verified: boolean;
  devPlaceholder: boolean;
}

export interface EntryFlowFormProps {
  flow: EntryFlow;
  accounts: FlowAccount[];
  stockItems: InventoryMasters["stockItems"];
  taxRates: TaxRateOption[];
}

export function EntryFlowForm({
  flow,
  accounts,
  stockItems,
  taxRates,
}: EntryFlowFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const parties = useMemo(
    () =>
      accounts.filter(
        (a) =>
          a.isParty &&
          a.partyType === (flow.party === "supplier" ? "creditor" : "debtor"),
      ),
    [accounts, flow.party],
  );
  const cashAccounts = useMemo(
    () =>
      accounts.filter(
        (a) =>
          a.reservedKey !== null && CASH_GROUP_KEYS.includes(a.reservedKey),
      ),
    [accounts],
  );
  /** Where the net value of a line lands: income for sales, expense for purchases. */
  const valueLedgers = useMemo(() => {
    const wantIncome = flow.party === "customer";
    return accounts.filter(
      (a) =>
        !a.isParty &&
        (wantIncome ? a.nature === "income" : a.nature === "expense"),
    );
  }, [accounts, flow.party]);

  const defaultLedger = valueLedgers[0]?.id ?? "";

  const [partyAccountId, setPartyAccountId] = useState("");
  const [cashAccountId, setCashAccountId] = useState(cashAccounts[0]?.id ?? "");
  const [toAccountId, setToAccountId] = useState(cashAccounts[1]?.id ?? "");
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [reference, setReference] = useState("");
  const [narration, setNarration] = useState("");
  const [amount, setAmount] = useState("0.00");
  const [taxInclusive, setTaxInclusive] = useState(false);
  const [items, setItems] = useState<FlowLine[]>(() =>
    flow.hasItems ? [emptyLine(defaultLedger, "line-1")] : [],
  );
  const [journal, setJournal] = useState<
    Array<{ accountId: string; debit: string; credit: string }>
  >(() =>
    flow.id === "adjustment"
      ? [
          { accountId: accounts[0]?.id ?? "", debit: "0.00", credit: "0.00" },
          { accountId: accounts[1]?.id ?? "", debit: "0.00", credit: "0.00" },
        ]
      : [],
  );
  const [settleMode, setSettleMode] = useState<SettleMode>("invoices");
  const [openBills, setOpenBills] = useState<OpenBill[]>([]);
  const [allocated, setAllocated] = useState<Record<string, string>>({});
  /** The party these rows were fetched for; anything else is stale. */
  const [billsFor, setBillsFor] = useState("");
  const [preview, setPreview] = useState<FlowPreview | null>(null);
  const [showAccounting, setShowAccounting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedVoucherId, setSavedVoucherId] = useState<string | undefined>(
    undefined,
  );
  const [newPartyOpen, setNewPartyOpen] = useState(false);
  /** A party created from this form is not in the list the server sent. */
  const [createdParties, setCreatedParties] = useState<FlowAccount[]>([]);
  const [supplyCategory, setSupplyCategory] = useState("B2B Regular");
  const [supplyCategories, setSupplyCategories] = useState<PillSelectOption[]>([
    { value: "B2B Regular", label: "B2B Regular" },
    { value: "B2C Retail", label: "B2C Retail" },
    { value: "Export / LUT", label: "Export / LUT" },
    { value: "SEZ Supply", label: "SEZ Supply" },
  ]);
  const [channelType, setChannelType] = useState("Counter & GST");
  const [channelOptions, setChannelOptions] = useState<PillSelectOption[]>([
    { value: "Counter & GST", label: "Counter & GST" },
    { value: "Wholesale Credit", label: "Wholesale Credit" },
    { value: "Online Order", label: "Online Order" },
  ]);
  const [showPoField, setShowPoField] = useState(false);
  const [poNumber, setPoNumber] = useState("");

  const allParties = useMemo(
    () => [...parties, ...createdParties],
    [createdParties, parties],
  );
  const party = allParties.find((a) => a.id === partyAccountId) ?? null;
  const dueDate = dueDateFrom(date, party?.creditPeriodDays ?? null);

  useEffect(() => {
    if (!flow.settlesBills || !partyAccountId) return;
    let cancelled = false;
    getOpenBillsAction(partyAccountId).then((res) => {
      if (cancelled) return;
      if (res.ok) {
        setOpenBills(res.data);
        setAllocated(
          Object.fromEntries(res.data.map((b) => [b.billName, b.outstanding])),
        );
        setBillsFor(partyAccountId);
      } else {
        setError(res.error);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [flow.settlesBills, partyAccountId]);

  const showSettlement = flow.settlesBills && billsFor === partyAccountId;

  const allocationRows = useMemo(() => {
    if (!showSettlement || settleMode !== "invoices") return [];
    return Object.entries(allocated)
      .filter(([, value]) => !new Decimal(value || "0").isZero())
      .map(([billName, value]) => ({
        billType: "against_ref" as const,
        billName,
        amount: new Decimal(value || "0").toFixed(2),
      }));
  }, [allocated, settleMode, showSettlement]);

  const submission = useMemo((): FlowSubmission => {
    const direction: "in" | "out" =
      flow.id === "purchase" || flow.id === "sale-return" ? "in" : "out";
    const stock = items
      .filter((line) => line.stockItemId !== null)
      .map((line) => {
        const item = stockItems.find((s) => s.id === line.stockItemId);
        return {
          stockItemId: line.stockItemId as string,
          stockItemName: item?.name ?? line.description,
          godownId: null,
          godownName: null,
          quantity: new Decimal(line.quantity || "0").toFixed(4),
          unitSymbol: item?.baseUnit ?? null,
          rate: new Decimal(line.rate || "0").toFixed(2),
          amount: lineAmount(line).toFixed(2),
          direction,
        };
      });
    return {
      flow,
      partyAccountId,
      cashAccountId,
      toAccountId,
      date,
      narration: narration || null,
      reference,
      dueDate,
      creditPeriodDays: party?.creditPeriodDays ?? null,
      taxInclusive,
      items,
      journal,
      amount: new Decimal(amount || "0").toFixed(2),
      allocations:
        settleMode === "invoices"
          ? allocationRows
          : [
              {
                billType: settleMode === "advance" ? "advance" : "on_account",
                billName:
                  reference ||
                  (settleMode === "advance" ? "ADVANCE" : "ON ACCOUNT"),
                amount: new Decimal(amount || "0").toFixed(2),
              },
            ],
      stock,
    };
  }, [
    allocationRows,
    amount,
    cashAccountId,
    date,
    dueDate,
    flow,
    items,
    journal,
    narration,
    party,
    partyAccountId,
    reference,
    settleMode,
    stockItems,
    taxInclusive,
    toAccountId,
  ]);

  const previewKey = JSON.stringify(submission);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  /**
   * Debounced live effect. Same code path the post uses, so the preview is never
   * a guess — and it writes nothing.
   */
  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      previewFlowAction(flow.id, submission).then((res) => {
        if (res.ok) setPreview(res.data);
      });
    }, 400);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewKey, flow.id]);

  const totals = useMemo(() => {
    const taxable = items.reduce(
      (sum, line) => sum.plus(lineAmount(line)),
      new Decimal(0),
    );
    const tax = preview
      ? new Decimal(preview.tax.cgst)
          .plus(preview.tax.sgst)
          .plus(preview.tax.igst)
          .plus(preview.tax.cess)
          .plus(preview.tax.roundOff)
      : new Decimal(0);
    const journalDebit = journal.reduce(
      (sum, r) => sum.plus(r.debit || "0"),
      new Decimal(0),
    );
    const journalCredit = journal.reduce(
      (sum, r) => sum.plus(r.credit || "0"),
      new Decimal(0),
    );
    return {
      taxable:
        flow.hasItems && preview
          ? preview.tax.taxableValue
          : taxable.toFixed(2),
      tax: tax.toFixed(2),
      grand: (flow.hasItems
        ? preview
          ? new Decimal(preview.tax.grandTotal)
          : taxable.plus(tax)
        : new Decimal(amount || "0")
      ).toFixed(2),
      allocated: allocationRows
        .reduce((sum, a) => sum.plus(a.amount), new Decimal(0))
        .toFixed(2),
      journalDebit: journalDebit.toFixed(2),
      journalCredit: journalCredit.toFixed(2),
      balanced: journalDebit.equals(journalCredit) && !journalDebit.isZero(),
    };
  }, [allocationRows, amount, flow.hasItems, items, journal, preview]);

  const disabledReason = useMemo((): string | null => {
    if (flow.party !== "none" && !partyAccountId) {
      return `Select a ${flow.party === "supplier" ? "supplier" : "customer"} to post this entry.`;
    }
    if (flow.id === "transfer") {
      if (!cashAccountId || !toAccountId) {
        return "Select both source and destination accounts.";
      }
      if (!new Decimal(amount || "0").gt(0)) {
        return "Enter a transfer amount greater than ₹0.00.";
      }
      return null;
    }
    if (flow.settlesBills) {
      if (!new Decimal(amount || "0").gt(0)) {
        return "Enter an amount greater than ₹0.00.";
      }
      return null;
    }
    if (flow.id === "adjustment") {
      if (!totals.balanced) {
        return "Total debits must equal total credits and be greater than ₹0.00.";
      }
      return null;
    }
    if (!new Decimal(totals.grand).gt(0)) {
      return "Enter a line item rate and quantity greater than ₹0.00.";
    }
    return null;
  }, [
    amount,
    cashAccountId,
    flow,
    partyAccountId,
    toAccountId,
    totals.balanced,
    totals.grand,
  ]);

  const readyToPost = disabledReason === null;

  const addLine = useCallback(() => {
    setItems((rows) => [
      ...rows,
      emptyLine(
        rows[rows.length - 1]?.accountId ?? defaultLedger,
        `line-${Date.now()}-${rows.length + 1}`,
      ),
    ]);
  }, [defaultLedger]);

  const handleLineInputKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        if (readyToPost && !isPending) {
          e.preventDefault();
          submit(true);
        }
        return;
      }
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        addLine();
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [readyToPost, isPending, addLine],
  );

  const updateLine = useCallback((key: string, patch: Partial<FlowLine>) => {
    setItems((rows) =>
      rows.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    );
  }, []);

  function submit(post: boolean) {
    setError(null);
    startTransition(async () => {
      // A draft already saved from this form is updated and posted in place,
      // so posting never leaves a second copy behind.
      if (post && savedVoucherId) {
        const saved = await saveFlowDraftAction(
          flow.id,
          submission,
          savedVoucherId,
        );
        if (!saved.ok) {
          setError(saved.error);
          return;
        }
        const res = await postVoucherAction(savedVoucherId);
        if (!res.ok) {
          setError(res.error);
          return;
        }
        router.push(`/vouchers/${savedVoucherId}`);
        return;
      }
      const res = post
        ? await postFlowAction(flow.id, submission)
        : await saveFlowDraftAction(flow.id, submission, savedVoucherId);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      if (post) {
        router.push(`/vouchers/${res.data.voucherId}`);
        return;
      }
      setSavedVoucherId(res.data.voucherId);
      router.refresh();
    });
  }

  function onPartyCreated(created: { id: string; name: string }) {
    setCreatedParties((current) => [
      ...current,
      {
        id: created.id,
        name: created.name,
        isParty: true,
        partyType: flow.party === "supplier" ? "creditor" : "debtor",
        reservedKey: null,
        nature: flow.party === "supplier" ? "expense" : "income",
        balance: "0.00",
        balanceType: flow.party === "supplier" ? "Cr" : "Dr",
        creditPeriodDays: null,
        stateCode: null,
        gstin: null,
      },
    ]);
    setPartyAccountId(created.id);
    setNewPartyOpen(false);
  }

  return (
    <main className="flex flex-col gap-5 p-6 max-w-6xl mx-auto w-full">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-title font-semibold tracking-tight text-foreground">
            {flow.label}
          </h1>
          <p className="text-meta text-muted-foreground mt-1">{flow.hint}</p>
        </div>
        {savedVoucherId && (
          <Badge variant="outline" className="text-xs">
            Draft saved
          </Badge>
        )}
      </header>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-destructive/20 bg-destructive/10 px-4 py-3 text-xs text-destructive"
        >
          {error}
        </div>
      )}

      <EntryLayout
        rail={
          <div className="space-y-4">
            {flow.hasItems && (
              <div className="rounded-lg border border-border bg-card p-4 divide-y divide-border space-y-3.5">
                <div className="space-y-2 pb-3.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-xs font-medium text-foreground">
                      <span className="size-2 rounded-full bg-success" />
                      <span>{savedVoucherId ? "Draft saved" : "Active draft"}</span>
                    </div>
                    <span className="text-xs text-text-secondary">GST Ready</span>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-xs font-medium text-foreground">Category</span>
                    <PillSelect
                      label="Category"
                      placeholder="Select"
                      searchPlaceholder="Search supply categories"
                      searchable
                      allowCreate
                      value={supplyCategory}
                      onChange={setSupplyCategory}
                      onCreateOption={(newVal) => {
                        setSupplyCategories((prev) => [
                          ...prev,
                          { value: newVal, label: newVal },
                        ]);
                        setSupplyCategory(newVal);
                      }}
                      options={supplyCategories}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-foreground">Type</span>
                    <PillSelect
                      label="Type"
                      placeholder="None"
                      searchPlaceholder="Search channel types"
                      searchable
                      allowCreate
                      value={channelType}
                      onChange={setChannelType}
                      onCreateOption={(newVal) => {
                        setChannelOptions((prev) => [
                          ...prev,
                          { value: newVal, label: newVal },
                        ]);
                        setChannelType(newVal);
                      }}
                      options={channelOptions}
                    />
                  </div>
                </div>

                <div className="space-y-3 pt-1">
                  <div className="space-y-1.5">
                    <Label htmlFor="date" className="text-xs font-medium">Invoice date</Label>
                    <DateField
                      value={date}
                      onChange={(val) => setDate(val)}
                      className="w-full"
                    />
                  </div>

                  {dueDate && (
                    <div className="space-y-1">
                      <Label className="text-xs font-medium">Payment due date</Label>
                      <p className="text-xs tabular-nums text-text-secondary pt-0.5">
                        {dueDate}
                      </p>
                    </div>
                  )}

                  {flow.createsBill && (
                    <div className="space-y-1.5">
                      <Label htmlFor="reference" className="text-xs font-medium">
                        {flow.party === "supplier" ? "Supplier bill no." : "Invoice no."}
                      </Label>
                      <Input
                        id="reference"
                        value={reference}
                        onChange={(e) => setReference(e.target.value)}
                        placeholder="e.g. INV-101"
                        className="tabular-nums text-xs"
                      />
                    </div>
                  )}

                  {flow.cash !== "none" && (
                    <div className="space-y-1.5">
                      <Label htmlFor="cash" className="text-xs font-medium">
                        {flow.cash === "in" ? "Receive into" : "Pay from"}
                      </Label>
                      <Select
                        value={cashAccountId}
                        onValueChange={(value) => setCashAccountId(value ?? "")}
                        items={cashAccounts.map((a) => ({ value: a.id, label: a.name }))}
                      >
                        <SelectTrigger id="cash" className="w-full text-xs">
                          <SelectValue placeholder="Cash or bank" />
                        </SelectTrigger>
                        <SelectPopup>
                          {cashAccounts.map((a) => (
                            <SelectItem key={a.id} value={a.id}>
                              {a.name}
                            </SelectItem>
                          ))}
                        </SelectPopup>
                      </Select>
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="rounded-lg border border-border bg-card p-4 space-y-4">
              <h2 className="text-sm font-semibold text-foreground">Summary</h2>
              <div className="space-y-2 border-b border-border pb-3 text-xs">
                <div className="flex justify-between text-text-secondary">
                  <span>Taxable value</span>
                  <span className="tabular-nums font-medium text-foreground">
                    {formatINR(totals.taxable)}
                  </span>
                </div>
                {new Decimal(totals.tax).gt(0) && (
                  <div className="flex justify-between text-text-secondary">
                    <span>GST Total</span>
                    <span className="tabular-nums font-medium text-foreground">
                      {formatINR(totals.tax)}
                    </span>
                  </div>
                )}
                {preview?.tax.roundOff &&
                  !new Decimal(preview.tax.roundOff).isZero() && (
                    <div className="flex justify-between text-text-secondary">
                      <span>Round off</span>
                      <span className="tabular-nums font-medium text-foreground">
                        {formatINR(preview.tax.roundOff)}
                      </span>
                    </div>
                  )}
              </div>

              <div className="flex items-baseline justify-between pt-0.5">
                <span className="text-xs font-semibold text-foreground">
                  Total amount
                </span>
                <span className="text-base font-semibold text-foreground tabular-nums">
                  {formatINR(totals.grand)}
                </span>
              </div>

              <div className="space-y-2 pt-2">
                <div title={disabledReason ?? "Ctrl+Enter to save and post"}>
                  <Button
                    primaryCta
                    size="default"
                    className="w-full rounded-full"
                    disabled={isPending || !readyToPost}
                    onClick={() => submit(true)}
                  >
                    {isPending ? "Posting…" : "Save and post"}
                  </Button>
                </div>
                {disabledReason && (
                  <p
                    data-testid="disabled-post-reason"
                    className="text-xs text-muted-foreground text-center"
                  >
                    {disabledReason}
                  </p>
                )}
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full rounded-full"
                  disabled={isPending}
                  onClick={() => submit(false)}
                >
                  Save draft
                </Button>
              </div>
            </div>
          </div>
        }
      >
        {flow.hasItems ? (
          <>
            {flow.party !== "none" && (
              <section className="rounded-lg border border-border bg-card p-4 space-y-3">
                <h2 className="text-sm font-semibold text-foreground">
                  {flow.party === "supplier"
                    ? "Supplier details"
                    : "Customer details"}
                </h2>
                <div className="space-y-1.5">
                  <Label htmlFor="party">{flow.prompt}</Label>
                  <div className="flex gap-2">
                    <Select
                      value={partyAccountId}
                      onValueChange={(value) => setPartyAccountId(value ?? "")}
                      items={allParties.map((p) => ({
                        value: p.id,
                        label: p.name,
                      }))}
                    >
                      <SelectTrigger id="party" className="w-full">
                        <SelectValue placeholder="Choose from your accounts" />
                      </SelectTrigger>
                      <SelectPopup>
                        {allParties.map((p) => (
                          <SelectItem key={p.id} value={p.id}>
                            {p.name}
                          </SelectItem>
                        ))}
                      </SelectPopup>
                    </Select>
                    <Button
                      variant="outline"
                      size="icon"
                      aria-label="Create new party"
                      onClick={() => setNewPartyOpen(true)}
                    >
                      <PlusIcon className="size-4" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
                {showPoField && (
                  <div className="space-y-1 pt-1 max-w-xs">
                    <Label htmlFor="po-number" className="text-xs font-medium text-text-secondary">
                      PO / Buyer reference
                    </Label>
                    <Input
                      id="po-number"
                      value={poNumber}
                      onChange={(e) => setPoNumber(e.target.value)}
                      placeholder="e.g. PO-2026-084"
                      className="h-9 text-xs"
                    />
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <Button
                    type="button"
                    variant="secondary"
                    size="xs"
                    onClick={() => setShowPoField((prev) => !prev)}
                    className="h-7 rounded-full border-0 bg-surface-secondary px-3 text-xs font-medium text-foreground hover:bg-border"
                  >
                    <PlusIcon className="size-3 text-text-secondary" />
                    <span>PO reference</span>
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="xs"
                    onClick={() => setNewPartyOpen(true)}
                    className="h-7 rounded-full border-0 bg-surface-secondary px-3 text-xs font-medium text-foreground hover:bg-border"
                  >
                    <PlusIcon className="size-3 text-text-secondary" />
                    <span>New {flow.party === "supplier" ? "supplier" : "customer"}</span>
                  </Button>
                </div>
              </section>
            )}
          </>
        ) : (
          <section className="rounded-xl border border-border bg-card p-4 grid gap-4 sm:grid-cols-3 shadow-(--p-shadow-container)">
            {flow.party !== "none" && (
              <div className="grid gap-1.5 sm:col-span-2">
                <Label htmlFor="party">{flow.prompt}</Label>
                <PartyPicker
                  parties={allParties.map((party): PartyOption => ({
                    id: party.id,
                    name: party.name,
                    type:
                      party.partyType === "creditor" ? "supplier" : "customer",
                    balance: party.balance ?? undefined,
                    gstin: party.gstin ?? undefined,
                    state: party.stateCode ?? undefined,
                  }))}
                  value={partyAccountId}
                  onValueChange={setPartyAccountId}
                  onNewPartyClick={() => setNewPartyOpen(true)}
                  placeholder="Choose from your accounts"
                />
              </div>
            )}

            <div className="grid gap-1.5">
              <Label htmlFor="date">Date</Label>
              <DateField
                id="date"
                value={date}
                onChange={(val) => setDate(val)}
                className="w-full"
              />
            </div>

            {flow.cash !== "none" && (
              <div className="grid gap-1.5">
                <Label htmlFor="cash">
                  {flow.id === "transfer"
                    ? "From account"
                    : flow.cash === "in"
                      ? "Money in to"
                      : "Money out of"}
                </Label>
                <Select
                  value={cashAccountId}
                  onValueChange={(value) => setCashAccountId(value ?? "")}
                  items={cashAccounts.map((a) => ({
                    value: a.id,
                    label: a.name,
                  }))}
                >
                  <SelectTrigger id="cash" className="w-full">
                    <SelectValue placeholder="Cash or bank" />
                  </SelectTrigger>
                  <SelectPopup>
                    {cashAccounts.map((a) => (
                      <SelectItem key={a.id} value={a.id}>
                        {a.name}
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
              </div>
            )}

            {flow.id === "transfer" && (
              <div className="grid gap-1.5">
                <Label htmlFor="to">To account</Label>
                <Select
                  value={toAccountId}
                  onValueChange={(value) => setToAccountId(value ?? "")}
                  items={cashAccounts.map((a) => ({
                    value: a.id,
                    label: a.name,
                  }))}
                >
                  <SelectTrigger id="to" className="w-full">
                    <SelectValue placeholder="Where to" />
                  </SelectTrigger>
                  <SelectPopup>
                    {cashAccounts.map((a) => (
                      <SelectItem key={a.id} value={a.id}>
                        {a.name}
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
              </div>
            )}

            {flow.createsBill && (
              <div className="grid gap-1.5">
                <Label htmlFor="reference">
                  {flow.party === "supplier"
                    ? "Supplier bill no."
                    : "Invoice no."}
                </Label>
                <Input
                  id="reference"
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                  placeholder="e.g. INV-101"
                  className="tabular-nums text-xs"
                />
              </div>
            )}

            {dueDate && (
              <div className="grid gap-1.5">
                <Label>Due date</Label>
                <p className="text-xs tabular-nums text-muted-foreground pt-2">
                  {dueDate}
                </p>
              </div>
            )}

            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor="narration">Note</Label>
              <Input
                id="narration"
                value={narration}
                onChange={(e) => setNarration(e.target.value)}
                placeholder="Anything you want to remember about this entry"
              />
            </div>
          </section>
        )}

        {flow.hasItems && (
          <section className="rounded-xl border border-border bg-card overflow-hidden shadow-(--p-shadow-container)">
            <div className="flex items-center justify-between px-4 py-3 border-b border-border">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
                {flow.party === "supplier"
                  ? "What you bought"
                  : "What you sold"}
              </h2>
              <div className="flex items-center gap-3">
                <Label className="flex items-center gap-2 text-xs font-normal text-muted-foreground">
                  Prices include GST
                  <Switch
                    checked={taxInclusive}
                    onCheckedChange={setTaxInclusive}
                  />
                </Label>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setItems((rows) => [
                      ...rows,
                      emptyLine(
                        rows[rows.length - 1]?.accountId ?? defaultLedger,
                        `line-${rows.length + 1}`,
                      ),
                    ])
                  }
                >
                  <PlusIcon className="size-3.5" aria-hidden="true" />
                  Add line
                </Button>
              </div>
            </div>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Description</TableHead>
                  <TableHead className="w-40">Item</TableHead>
                  <TableHead className="w-20 text-right">Qty</TableHead>
                  <TableHead className="w-28 text-right">Rate</TableHead>
                  <TableHead className="w-28 text-right">Discount</TableHead>
                  <TableHead className="w-44">Tax</TableHead>
                  <TableHead className="w-28 text-right">Amount</TableHead>
                  <TableHead className="w-40">Account</TableHead>
                  <TableHead className="w-10" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((line) => (
                  <TableRow key={line.key}>
                    <TableCell>
                      <Input
                        value={line.description}
                        onChange={(e) =>
                          updateLine(line.key, { description: e.target.value })
                        }
                        onKeyDown={handleLineInputKeyDown}
                        placeholder="Description"
                        className="h-8 text-xs"
                      />
                    </TableCell>
                    <TableCell>
                      <Select
                        value={line.stockItemId ?? ""}
                        onValueChange={(id) => {
                          const item =
                            stockItems.find((s) => s.id === id) ?? null;
                          updateLine(line.key, {
                            stockItemId: id,
                            description: line.description || item?.name || "",
                          });
                        }}
                        items={stockItems.map((s) => ({
                          value: s.id,
                          label: s.name,
                        }))}
                      >
                        <SelectTrigger className="h-8 text-xs w-full">
                          <SelectValue placeholder="No item" />
                        </SelectTrigger>
                        <SelectPopup>
                          {stockItems.map((s) => (
                            <SelectItem key={s.id} value={s.id}>
                              {s.name}
                            </SelectItem>
                          ))}
                        </SelectPopup>
                      </Select>
                    </TableCell>
                    <TableCell>
                      <Input
                        inputMode="decimal"
                        value={line.quantity}
                        onChange={(e) =>
                          updateLine(line.key, { quantity: e.target.value })
                        }
                        onKeyDown={handleLineInputKeyDown}
                        className="h-8 text-xs text-right tabular-nums"
                      />
                    </TableCell>
                    <TableCell>
                      <Input
                        inputMode="decimal"
                        value={line.rate}
                        onChange={(e) =>
                          updateLine(line.key, { rate: e.target.value })
                        }
                        onKeyDown={handleLineInputKeyDown}
                        className="h-8 text-xs text-right tabular-nums"
                      />
                    </TableCell>
                    <TableCell>
                      <Input
                        inputMode="decimal"
                        value={line.discount}
                        onChange={(e) =>
                          updateLine(line.key, { discount: e.target.value })
                        }
                        onKeyDown={handleLineInputKeyDown}
                        className="h-8 text-xs text-right tabular-nums"
                      />
                    </TableCell>
                    <TableCell>
                      <Select
                        value={line.taxRateId ?? "none"}
                        onValueChange={(id) =>
                          updateLine(line.key, {
                            taxRateId: id === "none" ? null : id,
                          })
                        }
                        items={[
                          { value: "none", label: "No tax" },
                          ...taxRates.map((rate) => ({
                            value: rate.id,
                            label: `${rate.label}${
                              rate.verified && !rate.devPlaceholder
                                ? ""
                                : " (not verified)"
                            }`,
                          })),
                        ]}
                      >
                        <SelectTrigger className="h-8 text-xs w-full">
                          <SelectValue placeholder="No tax" />
                        </SelectTrigger>
                        <SelectPopup>
                          <SelectItem value="none">No tax</SelectItem>
                          {taxRates.map((rate) => (
                            <SelectItem key={rate.id} value={rate.id}>
                              {rate.label}
                              {rate.verified && !rate.devPlaceholder
                                ? ""
                                : " (not verified)"}
                            </SelectItem>
                          ))}
                        </SelectPopup>
                      </Select>
                    </TableCell>
                    <TableCell className="text-right tabular-nums text-xs tabular-nums">
                      {formatINR(lineAmount(line).toFixed(2), {
                        symbol: false,
                      })}
                    </TableCell>
                    <TableCell>
                      <Select
                        value={line.accountId}
                        onValueChange={(id) =>
                          updateLine(line.key, { accountId: id ?? "" })
                        }
                        items={valueLedgers.map((a) => ({
                          value: a.id,
                          label: a.name,
                        }))}
                      >
                        <SelectTrigger className="h-8 text-xs w-full">
                          <SelectValue placeholder="Account" />
                        </SelectTrigger>
                        <SelectPopup>
                          {valueLedgers.map((a) => (
                            <SelectItem key={a.id} value={a.id}>
                              {a.name}
                            </SelectItem>
                          ))}
                        </SelectPopup>
                      </Select>
                    </TableCell>
                    <TableCell>
                      {items.length > 1 && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-7"
                          aria-label="Remove line"
                          onClick={() =>
                            setItems((rows) =>
                              rows.filter((row) => row.key !== line.key),
                            )
                          }
                        >
                          <XIcon className="size-3.5" aria-hidden="true" />
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <dl className="flex flex-wrap gap-x-8 gap-y-1 px-4 py-3 border-t text-xs">
              <div className="flex gap-2">
                <dt className="text-muted-foreground">Taxable value</dt>
                <dd className="tabular-nums">{formatINR(totals.taxable)}</dd>
              </div>
              <div className="flex gap-2">
                <dt className="text-muted-foreground">Tax</dt>
                <dd className="tabular-nums">{formatINR(totals.tax)}</dd>
              </div>
              <div className="flex gap-2">
                <dt className="font-medium">Total</dt>
                <dd className="tabular-nums font-bold">
                  {formatINR(totals.grand)}
                </dd>
              </div>
            </dl>
          </section>
        )}

        {flow.hasItems && (
          <section className="rounded-xl border border-border bg-card p-4 space-y-1.5 shadow-(--p-shadow-container)">
            <Label
              htmlFor="narration"
              className="text-xs font-medium text-foreground"
            >
              Notes / Terms
            </Label>
            <Input
              id="narration"
              value={narration}
              onChange={(e) => setNarration(e.target.value)}
              placeholder="Add internal notes or terms for this invoice..."
              className="text-xs"
            />
          </section>
        )}

        {flow.id === "adjustment" && (
          <section className="rounded-xl border border-border bg-card overflow-hidden shadow-(--p-shadow-container)">
            <div className="flex items-center justify-between px-4 py-3 border-b border-border">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
                Debit and credit lines
              </h2>
              <Button
                variant="secondary"
                size="xs"
                className="h-7 rounded-full border-0 bg-surface-secondary px-3 text-xs font-medium text-foreground hover:bg-border"
                onClick={() =>
                  setJournal((rows) => [
                    ...rows,
                    {
                      accountId: accounts[0]?.id ?? "",
                      debit: "0.00",
                      credit: "0.00",
                    },
                  ])
                }
              >
                <PlusIcon className="size-3 text-text-secondary" aria-hidden="true" />
                Add line
              </Button>
            </div>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Account</TableHead>
                  <TableHead className="w-40 text-right">Debit</TableHead>
                  <TableHead className="w-40 text-right">Credit</TableHead>
                  <TableHead className="w-10" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {journal.map((row, index) => (
                  <TableRow key={`journal-${index}`}>
                    <TableCell>
                      <Select
                        value={row.accountId}
                        onValueChange={(id) =>

                          setJournal((rows) =>
                            rows.map((r, i) =>
                              i === index ? { ...r, accountId: id ?? "" } : r,
                            ),
                          )
                        }
                        items={accounts.map((a) => ({
                          value: a.id,
                          label: a.name,
                        }))}
                      >
                        <SelectTrigger className="h-8 text-xs w-full">
                          <SelectValue placeholder="Account" />
                        </SelectTrigger>
                        <SelectPopup>
                          {accounts.map((a) => (
                            <SelectItem key={a.id} value={a.id}>
                              {a.name}
                            </SelectItem>
                          ))}
                        </SelectPopup>
                      </Select>
                    </TableCell>
                    <TableCell>
                      <Input
                        inputMode="decimal"
                        value={row.debit}
                        onChange={(e) =>
                          setJournal((rows) =>
                            rows.map((r, i) =>
                              i === index ? { ...r, debit: e.target.value } : r,
                            ),
                          )
                        }
                        className="h-8 text-xs text-right tabular-nums"
                      />
                    </TableCell>
                    <TableCell>
                      <Input
                        inputMode="decimal"
                        value={row.credit}
                        onChange={(e) =>
                          setJournal((rows) =>
                            rows.map((r, i) =>
                              i === index
                                ? { ...r, credit: e.target.value }
                                : r,
                            ),
                          )
                        }
                        className="h-8 text-xs text-right tabular-nums"
                      />
                    </TableCell>
                    <TableCell>
                      {journal.length > 2 && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-7"
                          aria-label="Remove line"
                          onClick={() =>
                            setJournal((rows) =>
                              rows.filter((_, i) => i !== index),
                            )
                          }
                        >
                          <XIcon className="size-3.5" aria-hidden="true" />
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>

                ))}
              </TableBody>
            </Table>
            <div className="flex items-center justify-between px-4 py-3 border-t text-xs">
              <span className="tabular-nums text-muted-foreground">
                Dr {formatINR(totals.journalDebit)} / Cr{" "}
                {formatINR(totals.journalCredit)}
              </span>
              <Badge variant={totals.balanced ? "outline" : "destructive"}>
                {totals.balanced ? "Balanced" : "Must balance before posting"}
              </Badge>
            </div>
          </section>
        )}

        {(flow.cash !== "none" || flow.settlesBills) && !flow.hasItems && (
          <section className="rounded-lg border bg-card p-4 grid gap-4">
            <div className="grid gap-1.5 sm:max-w-xs">
              <Label htmlFor="amount">
                {flow.id === "transfer" ? "Amount to move" : "Amount"}
              </Label>
              <Input
                id="amount"
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="tabular-nums text-sm"
              />
            </div>

            {flow.settlesBills && (
              <div className="grid gap-3">
                <div className="flex flex-wrap gap-2">
                  {(["invoices", "on_account", "advance"] as SettleMode[]).map(
                    (mode) => (
                      <Button
                        key={mode}
                        variant={settleMode === mode ? "default" : "outline"}
                        size="sm"
                        onClick={() => setSettleMode(mode)}
                      >
                        {mode === "invoices"
                          ? "Against open bills"
                          : mode === "on_account"
                            ? "On account"
                            : "Advance"}
                      </Button>
                    ),
                  )}
                </div>

                {settleMode === "invoices" &&
                  (!showSettlement ? (
                    <p className="text-xs text-muted-foreground">
                      Loading this party&apos;s open bills…
                    </p>
                  ) : openBills.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      This party has nothing open. Take it on account or as an
                      advance.
                    </p>
                  ) : (
                    <>
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Bill</TableHead>
                            <TableHead className="w-32">Date</TableHead>
                            <TableHead className="w-32 text-right">
                              Outstanding
                            </TableHead>
                            <TableHead className="w-36 text-right">
                              Settle now
                            </TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {openBills.map((bill) => (
                            <TableRow key={bill.billName}>
                              <TableCell className="tabular-nums text-xs">
                                {bill.billName}
                              </TableCell>
                              <TableCell className="tabular-nums text-xs text-muted-foreground">
                                {bill.voucherDate}
                              </TableCell>
                              <TableCell className="text-right tabular-nums text-xs">
                                {formatINR(bill.outstanding)}
                              </TableCell>
                              <TableCell>
                                <Input
                                  inputMode="decimal"
                                  value={allocated[bill.billName] ?? "0.00"}
                                  onChange={(e) =>
                                    setAllocated((rows) => ({
                                      ...rows,
                                      [bill.billName]: e.target.value,
                                    }))
                                  }
                                  className="h-8 text-xs text-right tabular-nums"
                                />
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                      <p className="text-xs text-muted-foreground">
                        Allocated {formatINR(totals.allocated)} of{" "}
                        {formatINR(amount)}. Anything left over stays on this
                        party&apos;s account.
                      </p>
                    </>
                  ))}
              </div>
            )}
          </section>
        )}

        <BooksEffect
          preview={preview}
          showAccounting={showAccounting}
          onToggle={setShowAccounting}
        />
      </EntryLayout>

      <CreatePartyDialog
        open={newPartyOpen}
        onOpenChange={setNewPartyOpen}
        partyType={flow.party === "supplier" ? "creditor" : "debtor"}
        onCreated={onPartyCreated}
      />
    </main>
  );
}

/**
 * Plain words by default; the toggle swaps to the same numbers as debits and
 * credits, so a CA can audit what the app just claimed in English.
 */
function BooksEffect({
  preview,
  showAccounting,
  onToggle,
}: {
  preview: FlowPreview | null;
  showAccounting: boolean;
  onToggle: (value: boolean) => void;
}) {
  const effects = preview?.effects ?? [];
  return (
    <section
      className="rounded-xl border border-border bg-card overflow-hidden shadow-(--p-shadow-container)"
      aria-live="polite"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-border">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
          What this does to your books
        </h2>
        <Label className="flex items-center gap-2 text-xs font-normal text-muted-foreground">
          Accounting view
          <Switch checked={showAccounting} onCheckedChange={onToggle} />
        </Label>
      </div>
      {effects.length === 0 ? (
        <p className="px-4 py-6 text-xs text-muted-foreground">
          Fill in the entry and the effect appears here before you post.
        </p>
      ) : showAccounting ? (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Account</TableHead>
              <TableHead className="w-40 text-right">Debit</TableHead>
              <TableHead className="w-40 text-right">Credit</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {effects.map((effect) => (
              <TableRow key={`${effect.ledgerName}-${effect.side}`}>
                <TableCell className="text-xs">{effect.ledgerName}</TableCell>
                <TableCell className="text-right tabular-nums text-xs">
                  {effect.side === "debit" ? formatINR(effect.amount) : "—"}
                </TableCell>
                <TableCell className="text-right tabular-nums text-xs">
                  {effect.side === "credit" ? formatINR(effect.amount) : "—"}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        <ul className="divide-y">
          {effects.map((effect) => (
            <li
              key={`${effect.ledgerName}-${effect.side}`}
              className="px-4 py-2.5 text-xs"
            >
              <span className="font-medium">{effect.ledgerName}</span>{" "}
              <span className="text-muted-foreground">{effect.meaning}</span>{" "}
              <span className="tabular-nums">{formatINR(effect.amount)}</span>
            </li>
          ))}
        </ul>
      )}
      {preview?.tax.hasUnverifiedRates && (
        <p className="flex items-center gap-1.5 px-4 py-2 text-xs border-t text-warning-foreground">
          <AlertTriangleIcon className="size-3.5" aria-hidden="true" />
          Rates not verified
        </p>
      )}
      {preview && preview.tax.unresolved.length > 0 && (
        <ul className="px-4 py-2 text-xs text-muted-foreground border-t space-y-1">
          {preview.tax.unresolved.map((question) => (
            <li key={question}>{question}</li>
          ))}
        </ul>
      )}
    </section>
  );
}

function CreatePartyDialog({
  open,
  onOpenChange,
  partyType,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  partyType: "debtor" | "creditor";
  onCreated: (party: { id: string; name: string }) => void;
}) {
  const [name, setName] = useState("");
  const [gstin, setGstin] = useState("");
  const [stateCode, setStateCode] = useState("");
  const [creditPeriodDays, setCreditPeriodDays] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function save() {
    const party: NewParty = {
      name,
      partyType,
      gstin: gstin || null,
      stateCode: stateCode || null,
      creditPeriodDays: creditPeriodDays ? Number(creditPeriodDays) : null,
    };
    setError(null);
    startTransition(async () => {
      const res = await createPartyAction(party);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      onCreated(res.data);
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-lg">
        <DialogHeader>
          <DialogTitle>
            New {partyType === "debtor" ? "customer" : "supplier"}
          </DialogTitle>
          <DialogDescription>
            Saved into your accounts and selected for this entry.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 p-4">
          <div className="grid gap-1.5">
            <Label htmlFor="new-party-name">Name</Label>
            <Input
              id="new-party-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="As you would say it"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="grid gap-1.5">
              <Label htmlFor="new-party-gstin">GSTIN</Label>
              <Input
                id="new-party-gstin"
                value={gstin}
                onChange={(e) => setGstin(e.target.value.toUpperCase())}
                placeholder="Optional"
                className="tabular-nums text-xs"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="new-party-state">State code</Label>
              <Input
                id="new-party-state"
                value={stateCode}
                onChange={(e) => setStateCode(e.target.value)}
                placeholder="e.g. 27"
                className="tabular-nums text-xs"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="new-party-days">Days to pay</Label>
              <Input
                id="new-party-days"
                inputMode="numeric"
                value={creditPeriodDays}
                onChange={(e) => setCreditPeriodDays(e.target.value)}
                placeholder="e.g. 30"
                className="tabular-nums text-xs"
              />
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            The state code decides whether a sale is intra-state (CGST + SGST)
            or inter-state (IGST). Leave it blank and no tax is applied until
            you set it.
          </p>
          {error && <p className="text-xs text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            onClick={save}
            disabled={isPending || name.trim().length === 0}
          >
            {isPending ? "Saving…" : "Create"}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
