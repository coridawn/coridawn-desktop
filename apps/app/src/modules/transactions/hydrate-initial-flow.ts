import Decimal from "decimal.js";
import {
  D,
  ensureMoneyDecimalConfig,
  formatFixed,
  formatMoney,
  largestRemainderAllocate,
  roundTo,
} from "@coridawn/contracts/money";
import type { FlowAccount } from "@coridawn/services/transactions";
import {
  emptyLine,
  type EntryFlow,
  type FlowLine,
} from "@coridawn/services/transactions/flows";
import type {
  InventoryMasters,
  VoucherDetail,
} from "@/app/(shell)/vouchers/actions";
import type { LineExtraMeta } from "./components/entry-flow/sections/items-section";
import type {
  SupplyCategory,
  TaxRateOption,
} from "./components/entry-flow/types";

ensureMoneyDecimalConfig();

const CASH_GROUP_KEYS = ["cash_in_hand", "bank_accounts"];
const STANDARD_GST_SLABS = [0, 0.25, 3, 5, 12, 18, 28];

export interface HydratedFlowState {
  partyAccountId: string;
  cashAccountId: string;
  toAccountId: string;
  date: string;
  reference: string;
  narration: string;
  amount: string;
  voucherNumber: string | null;
  isCustomVoucherNumber: boolean;
  dueDateOverride: string | null;
  paymentTermsDays: number;
  placeOfSupplyStateCode: string;
  supplyCategory: SupplyCategory;
  defaultCostCentreId?: string | null;
  defaultProfitCentreId?: string | null;
  salesOrderId?: string | null;
  deliveryNoteId?: string | null;
  salesperson?: string | null;
  internalOrderId?: string | null;
  originalVoucherId?: string | null;
  selectedGodownId: string | null;
  overallDiscount: string;
  items: FlowLine[];
  lineMeta: Record<string, LineExtraMeta>;
  journal: Array<{
    accountId: string;
    debit: string;
    credit: string;
    profitCentreId?: string | null;
    costCentreAllocations?: FlowLine["costCentreAllocations"];
    internalOrderId?: string | null;
  }>;
  allocated: Record<string, string>;
  settleMode: "invoices" | "on_account" | "advance";
  settlementMode: "on_credit" | "paid_full" | "partly_paid";
  noteReasonCode?: string | null;
  originalInvoiceLinks?: Array<{
    invoiceNumber: string;
    invoiceDate: string;
    invoiceValue: string;
  }>;
}

/**
 * Proportionally rescales a line's Cost Centre split allocations when quantity/amount changes
 * (e.g. partial Credit/Debit Note, partial PO/GRN pickup, or cloned line edit) so
 * SUM(allocation.amountPaise) === nextLineAmountPaise exactly with zero paise drift.
 */
export function rescaleFlowLineAllocations(
  allocations: FlowLine["costCentreAllocations"],
  nextLineAmountPaise: number,
): NonNullable<FlowLine["costCentreAllocations"]> {
  if (!allocations || allocations.length === 0) return [];
  const targetPaise = Math.max(0, nextLineAmountPaise);
  const totalDecimal = D(targetPaise).div(100);
  const weights = allocations.map((a) => {
    if (a.percent !== null && a.percent !== undefined && D(a.percent).gt(0)) {
      return D(a.percent);
    }
    if (typeof a.amountPaise === "number" && a.amountPaise > 0) {
      return D(a.amountPaise);
    }
    if (a.amount && D(a.amount).gt(0)) {
      return D(a.amount).times(100);
    }
    return D(1);
  });
  const totalWeight = weights.reduce((sum, w) => sum.plus(w), D(0));
  const safeWeights = totalWeight.gt(0)
    ? weights
    : allocations.map(() => D(1));
  const allocated = largestRemainderAllocate(totalDecimal, safeWeights, 2);

  return allocations.map((a, idx) => {
    const shareDec = allocated[idx] ?? D(0);
    const sharePaise = parseInt(
      roundTo(shareDec.times(100), 0).toString(),
      10,
    );
    const pct =
      totalDecimal.gt(0)
        ? formatFixed(shareDec.div(totalDecimal).times(100), 4)
        : a.percent !== null && a.percent !== undefined
          ? String(a.percent)
          : formatFixed(D(100).div(allocations.length), 4);
    return {
      ...a,
      amount: formatMoney(shareDec),
      amountPaise: sharePaise,
      percent: pct,
    };
  });
}

function matchTaxRateOption(
  taxRates: TaxRateOption[],
  rateNum: number | null,
): TaxRateOption | undefined {
  if (taxRates.length === 0) return undefined;
  if (rateNum !== null && Number.isFinite(rateNum)) {
    const exact = taxRates.find(
      (t) => Math.abs(Number(t.rate) - rateNum) < 0.001,
    );
    if (exact) return exact;
  }
  return taxRates.find((t) => Number(t.rate) === 18) ?? taxRates[0];
}

function inferTaxPercentFromLines(
  lines: VoucherDetail["lines"],
  taxableValue: Decimal,
): number | null {
  if (taxableValue.lte(0)) return null;
  let taxSum = new Decimal(0);
  for (const line of lines) {
    const name = (line.ledgerName ?? "").toLowerCase();
    if (
      name.includes("cgst") ||
      name.includes("sgst") ||
      name.includes("utgst") ||
      name.includes("igst")
    ) {
      taxSum = taxSum.plus(line.debit || "0").plus(line.credit || "0");
    }
  }
  if (taxSum.lte(0)) return 0;
  const approxPct = taxSum.div(taxableValue).times(100).toNumber();
  let best = STANDARD_GST_SLABS[0]!;
  let bestDiff = Infinity;
  for (const slab of STANDARD_GST_SLABS) {
    const diff = Math.abs(approxPct - slab);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = slab;
    }
  }
  return bestDiff <= 1.0 ? best : Number(approxPct.toFixed(2));
}

function isTaxOrAuxiliaryLine(line: VoucherDetail["lines"][number]): boolean {
  if (line.isParty) return true;
  const name = (line.ledgerName ?? "").toLowerCase();
  return (
    name.includes("cgst") ||
    name.includes("sgst") ||
    name.includes("utgst") ||
    name.includes("igst") ||
    name.includes("cess") ||
    name.includes("round off") ||
    name.includes("discount allowed") ||
    name.includes("discount received")
  );
}

/**
 * Maps a persisted `VoucherDetail` (header, ledger lines, stock lines, and bill allocations)
 * into initial `EntryFlowForm` state so Draft Editing and Posted Amendment open inside the
 * exact same Voucher Studio experience used for `/vouchers/new`.
 */
export function hydrateFlowStateFromVoucher(params: {
  detail: VoucherDetail;
  flow: EntryFlow;
  mode: "edit-draft" | "amend" | "clone" | "credit-note-ref" | "debit-note-ref";
  accounts: FlowAccount[];
  stockItems: InventoryMasters["stockItems"];
  taxRates: TaxRateOption[];
  defaultLedger: string;
  companyStateCode: string;
  targetDate?: string;
}): HydratedFlowState {
  const {
    detail,
    flow,
    mode,
    accounts,
    stockItems,
    taxRates,
    defaultLedger,
    companyStateCode,
    targetDate,
  } = params;
  const {
    voucher,
    lines,
    stockLines,
    billAllocations,
    costCentreAllocations = [],
  } = detail;
  const extVoucher = voucher as typeof voucher & {
    salesOrderId?: string | null;
    deliveryNoteId?: string | null;
    salesperson?: string | null;
    internalOrderId?: string | null;
  };
  const isNewCopyMode =
    mode === "clone" || mode === "credit-note-ref" || mode === "debit-note-ref";
  const isNoteRefMode = mode === "credit-note-ref" || mode === "debit-note-ref";
  const sourceExpectsCreditItemSide =
    voucher.voucherType === "sales" || voucher.voucherType === "debit_note";

  const allocsByLineId = new Map<
    string,
    NonNullable<FlowLine["costCentreAllocations"]>
  >();
  for (const a of costCentreAllocations) {
    if (!a.costCentreId) continue;
    const list = allocsByLineId.get(a.voucherLineId) ?? [];
    list.push({
      costCategoryId: a.costCategoryId,
      costCentreId: a.costCentreId,
      amountPaise: a.amountPaise,
      amount: a.amount,
      percent: a.sharePercent,
      shareBasis:
        a.shareBasis === "amount" ||
        a.shareBasis === "percent" ||
        a.shareBasis === "equal" ||
        a.shareBasis === "derived"
          ? a.shareBasis
          : "derived",
    });
    allocsByLineId.set(a.voucherLineId, list);
  }

  const cashAccounts = accounts.filter(
    (a) => a.reservedKey !== null && CASH_GROUP_KEYS.includes(a.reservedKey),
  );
  const cashAccountIds = new Set(cashAccounts.map((c) => c.id));

  const partyLine =
    lines.find((l) => l.isParty) ??
    lines.find((l) => accounts.find((a) => a.id === l.accountId)?.isParty);

  const partyAccountId =
    partyLine?.accountId ??
    billAllocations.find((b) => b.accountId)?.accountId ??
    accounts.find(
      (a) =>
        a.isParty &&
        voucher.partyName &&
        a.name.toLowerCase() === voucher.partyName.toLowerCase(),
    )?.id ??
    "";

  const selectedParty = accounts.find((a) => a.id === partyAccountId);

  const cashLine = lines.find((l) => cashAccountIds.has(l.accountId));
  let cashAccountId = cashLine?.accountId ?? cashAccounts[0]?.id ?? "";
  let toAccountId = cashAccounts[1]?.id ?? cashAccounts[0]?.id ?? "";

  if (flow.id === "transfer") {
    const outLine = lines.find((l) => new Decimal(l.credit || "0").gt(0));
    const inLine = lines.find((l) => new Decimal(l.debit || "0").gt(0));
    cashAccountId = outLine?.accountId ?? cashAccountId;
    toAccountId = inLine?.accountId ?? toAccountId;
  }

  const placeOfSupplyStateCode =
    voucher.placeOfSupply && /^\d{2}$/.test(voucher.placeOfSupply.trim())
      ? voucher.placeOfSupply.trim()
      : (selectedParty?.stateCode ??
        selectedParty?.gstin?.slice(0, 2) ??
        companyStateCode);

  const supplyCategory: SupplyCategory = selectedParty?.gstin ? "B2B" : "B2CS";

  const firstBill = billAllocations[0];
  const dueDateOverride = firstBill?.dueDate ?? null;
  const paymentTermsDays =
    firstBill?.creditPeriodDays ?? selectedParty?.creditPeriodDays ?? 30;

  // External reference: on customer bills, auto-populated referenceNo === voucherNumber is skipped
  // so post-time GST numbering allocates cleanly unless the user supplied an external reference.
  const rawRef = (voucher.referenceNo ?? "").trim();
  const reference = isNewCopyMode
    ? ""
    : flow.party === "customer" && rawRef === voucher.voucherNumber
      ? ""
      : rawRef;

  const isCustomDraftNum =
    mode === "edit-draft" &&
    Boolean(voucher.voucherNumber) &&
    voucher.voucherNumber !== "DRAFT";

  const accountsById = new Map(accounts.map((a) => [a.id, a]));
  const isResaleStockLedger = (accountId: string, itemType?: string | null) => {
    if (flow.id !== "purchase" && flow.id !== "purchase-return") return false;
    const acct = accountsById.get(accountId);
    if (
      acct?.ccApplicability === "not_applicable" ||
      acct?.ccApplicability === "excluded"
    ) {
      return true;
    }
    if (
      acct?.reservedKey === "purchase_accounts" &&
      itemType !== "service"
    ) {
      return true;
    }
    return false;
  };

  // Document-level discount extraction from Discount Allowed / Discount Received ledger lines
  const discountLine = lines.find((l) => {
    const n = (l.ledgerName ?? "").toLowerCase();
    return n.includes("discount allowed") || n.includes("discount received");
  });
  const docDiscountDec = discountLine
    ? new Decimal(discountLine.debit || "0").plus(discountLine.credit || "0")
    : new Decimal(0);

  let items: FlowLine[] = [];
  const lineMeta: Record<string, LineExtraMeta> = {};
  let selectedGodownId: string | null = null;

  if (flow.hasItems) {
    if (stockLines.length > 0) {
      const grossTaxable = stockLines.reduce(
        (sum, s) => sum.plus(s.amount || "0"),
        new Decimal(0),
      );
      const inferredPct = inferTaxPercentFromLines(
        lines,
        grossTaxable.minus(docDiscountDec),
      );

      const itemLedgerLines = lines.filter((l) => {
        if (
          cashAccountIds.has(l.accountId) ||
          isTaxOrAuxiliaryLine(l) ||
          l.isParty
        ) {
          return false;
        }
        const amt = sourceExpectsCreditItemSide
          ? new Decimal(l.credit || "0")
          : new Decimal(l.debit || "0");
        return amt.gt(0);
      });

      const firstGodownId =
        stockLines.find((s) => s.godownId)?.godownId ?? null;
      selectedGodownId = firstGodownId;
      const consumedLedgerLineIds = new Set<string>();

      items = stockLines.map((s, idx) => {
        const key = `init-line-${idx + 1}`;
        const matchedItem =
          (s.stockItemId
            ? stockItems.find((si) => si.id === s.stockItemId)
            : undefined) ??
          stockItems.find(
            (si) =>
              si.name.toLowerCase() === s.stockItemName.trim().toLowerCase(),
          );
        const explicitRate =
          s.gstRate !== null
            ? Number(s.gstRate)
            : matchedItem?.gstRate !== null &&
                matchedItem?.gstRate !== undefined
              ? Number(matchedItem.gstRate)
              : inferredPct;
        const taxOpt = matchTaxRateOption(
          taxRates,
          explicitRate !== null && Number.isFinite(explicitRate)
            ? explicitRate
            : null,
        );
        const ledgerAccountId =
          flow.party === "customer"
            ? matchedItem?.incomeAccountId || defaultLedger
            : matchedItem?.expenseAccountId || defaultLedger;

        lineMeta[key] = {
          hsnSac: s.hsnSac || matchedItem?.hsnSac || "",
          unit:
            s.unitSymbol ||
            matchedItem?.baseUnit ||
            (matchedItem?.itemType === "service" ? "Hrs" : "Nos"),
          discountMode: "amount",
          discountPercent: "0",
        };

        const stockAmtDec = new Decimal(s.amount || "0");
        let matchedVl: (typeof itemLedgerLines)[number] | undefined;
        if (stockAmtDec.gt(0)) {
          matchedVl =
            itemLedgerLines.find(
              (vl) =>
                !consumedLedgerLineIds.has(vl.id) &&
                vl.accountId === ledgerAccountId &&
                new Decimal(vl.debit || "0")
                  .plus(vl.credit || "0")
                  .minus(stockAmtDec)
                  .abs()
                  .lte("0.05"),
            ) ??
            itemLedgerLines.find(
              (vl) =>
                !consumedLedgerLineIds.has(vl.id) &&
                vl.accountId === ledgerAccountId,
            ) ??
            itemLedgerLines.find((vl) => !consumedLedgerLineIds.has(vl.id));
          if (matchedVl) {
            consumedLedgerLineIds.add(matchedVl.id);
          }
        }

        const rawAllocs = matchedVl
          ? allocsByLineId.get(matchedVl.id)
          : undefined;
        const hideResaleCc =
          isNewCopyMode &&
          isResaleStockLedger(ledgerAccountId, matchedItem?.itemType);

        return {
          key,
          accountId: ledgerAccountId,
          description: s.stockItemName || matchedItem?.name || "",
          quantity: new Decimal(s.quantity || "1").toString(),
          rate: formatMoney(D(s.rate || "0")),
          discount: formatMoney(D(s.discount || "0")),
          stockItemId: matchedItem?.id ?? s.stockItemId ?? null,
          taxRateId: taxOpt?.id ?? null,
          batchName: mode === "clone" ? null : (s.batchName ?? null),
          manufacturingDate:
            mode === "clone"
              ? null
              : ((s as { manufacturingDate?: string | null }).manufacturingDate ??
                null),
          expiryDate: mode === "clone" ? null : (s.expiryDate ?? null),
          godownId: s.godownId ?? null,
          godownOverridden: Boolean(
            s.godownId && firstGodownId && s.godownId !== firstGodownId,
          ),
          profitCentreId: matchedVl?.profitCentreId ?? null,
          costCentreAllocations: hideResaleCc ? undefined : rawAllocs,
          internalOrderId:
            (matchedVl as typeof matchedVl & { internalOrderId?: string | null })
              ?.internalOrderId ??
            extVoucher.internalOrderId ??
            null,
        };
      });
    } else {
      const valueLines = lines.filter((l) => {
        if (cashAccountIds.has(l.accountId) || isTaxOrAuxiliaryLine(l)) {
          return false;
        }
        const amt = sourceExpectsCreditItemSide
          ? new Decimal(l.credit || "0")
          : new Decimal(l.debit || "0");
        return amt.gt(0);
      });

      const valueSum = valueLines.reduce(
        (sum, l) => sum.plus(l.credit || "0").plus(l.debit || "0"),
        new Decimal(0),
      );
      const inferredPct = inferTaxPercentFromLines(
        lines,
        valueSum.minus(docDiscountDec),
      );

      if (valueLines.length > 0) {
        items = valueLines.map((l, idx) => {
          const key = `init-line-${idx + 1}`;
          const amt = sourceExpectsCreditItemSide
            ? new Decimal(l.credit || "0")
            : new Decimal(l.debit || "0");
          const matchedItem = stockItems.find(
            (si) =>
              l.narration &&
              si.name.toLowerCase() === l.narration.trim().toLowerCase(),
          );
          const rateNum =
            l.gstRate !== null
              ? Number(l.gstRate)
              : matchedItem?.gstRate !== null &&
                  matchedItem?.gstRate !== undefined
                ? Number(matchedItem.gstRate)
                : inferredPct;
          const taxOpt = matchTaxRateOption(
            taxRates,
            rateNum !== null && Number.isFinite(rateNum) ? rateNum : null,
          );
          lineMeta[key] = {
            hsnSac: matchedItem?.hsnSac || "",
            unit: matchedItem?.baseUnit || "Nos",
            discountMode: "amount",
            discountPercent: "0",
          };
          const lineLedgerId = l.accountId || defaultLedger;
          const hideResaleCc =
            isNewCopyMode &&
            isResaleStockLedger(lineLedgerId, matchedItem?.itemType);
          return {
            key,
            accountId: lineLedgerId,
            description:
              matchedItem?.name || l.narration || l.ledgerName || "Item",
            quantity: "1",
            rate: formatMoney(amt),
            discount: "0.00",
            stockItemId: matchedItem?.id ?? null,
            taxRateId: taxOpt?.id ?? null,
            profitCentreId: l.profitCentreId ?? null,
            costCentreAllocations: hideResaleCc
              ? undefined
              : allocsByLineId.get(l.id),
            internalOrderId:
              (l as typeof l & { internalOrderId?: string | null })
                .internalOrderId ??
              extVoucher.internalOrderId ??
              null,
          };
        });
      } else {
        items = [emptyLine(defaultLedger, "line-1")];
      }
    }
  }

  const journal =
    flow.id === "adjustment" && lines.length > 0
      ? lines.map((l) => ({
          accountId: l.accountId,
          debit: new Decimal(l.debit || "0").toFixed(2),
          credit: new Decimal(l.credit || "0").toFixed(2),
          profitCentreId: l.profitCentreId ?? null,
          costCentreAllocations: allocsByLineId.get(l.id),
        }))
      : flow.id === "adjustment"
        ? [
            { accountId: accounts[0]?.id ?? "", debit: "0.00", credit: "0.00" },
            { accountId: accounts[1]?.id ?? "", debit: "0.00", credit: "0.00" },
          ]
        : [];

  const againstRefs = billAllocations.filter(
    (b) => b.billType === "against_ref",
  );
  const noteTargetBillName =
    billAllocations.find((b) => b.billType === "new_ref")?.billName ||
    (voucher.voucherType === "purchase"
      ? voucher.referenceNo?.trim()
      : null) ||
    voucher.voucherNumber;
  const allocated = isNoteRefMode
    ? noteTargetBillName
      ? { [noteTargetBillName]: formatMoney(D(voucher.totalAmount || "0")) }
      : {}
    : mode === "clone"
      ? {}
      : Object.fromEntries(
          againstRefs.map((b) => [
            b.billName,
            formatMoney(D(b.amount || "0")),
          ]),
        );
  const hasAdvance = billAllocations.some((b) => b.billType === "advance");
  const hasOnAccount = billAllocations.some((b) => b.billType === "on_account");
  const settleMode: "invoices" | "on_account" | "advance" = isNoteRefMode
    ? "invoices"
    : againstRefs.length > 0
      ? "invoices"
      : hasAdvance
        ? "advance"
        : hasOnAccount
          ? "on_account"
          : "invoices";

  const isWalkInParty =
    selectedParty?.name === "Walk-in / Cash Customer" ||
    selectedParty?.name === "Walk-in Customer";

  return {
    partyAccountId,
    cashAccountId,
    toAccountId,
    date: isNewCopyMode && targetDate ? targetDate : voucher.date,
    reference,
    narration: isNoteRefMode
      ? `${flow.id === "sale-return" ? "Sales return" : "Purchase return"} against ${voucher.voucherNumber}`
      : (voucher.narration ?? ""),
    amount: formatMoney(D(voucher.totalAmount || "0")),
    voucherNumber: isCustomDraftNum ? voucher.voucherNumber : null,
    isCustomVoucherNumber: isCustomDraftNum,
    dueDateOverride: isNewCopyMode ? null : dueDateOverride,
    paymentTermsDays,
    placeOfSupplyStateCode,
    supplyCategory,
    defaultCostCentreId:
      isNewCopyMode &&
      flow.id === "purchase" &&
      items.every((it) => isResaleStockLedger(it.accountId))
        ? null
        : (voucher.defaultCostCentreId ?? null),
    defaultProfitCentreId: voucher.defaultProfitCentreId ?? null,
    salesOrderId: extVoucher.salesOrderId ?? null,
    deliveryNoteId: extVoucher.deliveryNoteId ?? null,
    salesperson: extVoucher.salesperson ?? null,
    internalOrderId: extVoucher.internalOrderId ?? null,
    originalVoucherId: isNoteRefMode ? voucher.id : null,
    selectedGodownId,
    overallDiscount: formatMoney(docDiscountDec),
    items,
    lineMeta,
    journal,
    allocated,
    settleMode,
    settlementMode:
      flow.id === "sale" && isWalkInParty ? "paid_full" : "on_credit",
    noteReasonCode: isNoteRefMode
      ? "sales_return"
      : (voucher.noteReasonCode ?? null),
    originalInvoiceLinks: isNoteRefMode
      ? [
          {
            invoiceNumber: voucher.voucherNumber,
            invoiceDate: voucher.date,
            invoiceValue: formatMoney(D(voucher.totalAmount || "0")),
          },
        ]
      : Array.isArray(voucher.originalInvoiceLinks)
        ? voucher.originalInvoiceLinks.map((l) => ({
            invoiceNumber: l.invoiceNumber ?? "",
            invoiceDate: l.invoiceDate ?? "",
            invoiceValue: l.invoiceValue ?? "",
          }))
        : [],
  };
}
