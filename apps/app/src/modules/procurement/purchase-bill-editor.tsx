"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCompanyHref } from "@/lib/company-urls";
import Decimal from "decimal.js";
import {
  computeLineDiscount,
  isStockTrackedItem,
  type DiscountType,
  type IsoDate,
} from "@coridawn/contracts";

type ItcEligibilityKind =
  "eligible" | "ineligible_17_5" | "capital_goods" | "input_services";
import type {
  FlowAccount,
  FlowPreview,
  FlowSubmission,
} from "@coridawn/services/transactions";
import {
  ENTRY_FLOWS,
  isImportPurchaseLedger,
  resolveDefaultFlowLedger,
  type FlowCostCentreAllocationInput,
} from "@coridawn/services/transactions/flows";
import type { PurchaseBillProcurementLink } from "@coridawn/services/procurement";
import type { ProcurementMastersBundle } from "@/app/(shell)/purchases/actions";
import {
  amendFlowAction,
  postFlowAction,
  previewFlowAction,
  saveFlowDraftAction,
} from "@/app/(shell)/vouchers/flow-actions";
import {
  PartyPicker,
  type PartyOption,
} from "@/components/patterns/party-picker";
import {
  ItemPicker,
  type PickerStockItem,
} from "@/components/patterns/item-picker";
import { GodownPicker } from "@/components/patterns/godown-picker";
import { useCpcEntryContext } from "@/components/patterns/allocation-editor-popover";
import {
  CostCentrePicker,
  ProfitCentrePicker,
} from "@/components/patterns/centre-picker";
import {
  autofillItemLine,
  autofillSupplierTerms,
} from "@/lib/procurement/autofill";
import { suggestCpcForContext } from "@/lib/ai/smart-autofill";
import {
  ItemUnitSelect,
  LineMultiUnitHint,
} from "@/components/stock/item-unit-select";
import {
  PurchaseBillMatchPanel,
  type ImportedProcurementPayload,
} from "./purchase-bill-match-panel";
import {
  parseCalendarDate,
  toIsoDateLocal,
} from "@coridawn/ui/components/patterns/date-field";
import { Alert, AlertDescription } from "@coridawn/ui/components/ui/alert";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@coridawn/ui/components/patterns";
import { CurrencyInput } from "@coridawn/ui/components/ui/currency-input";
import { DateField } from "@coridawn/ui/components/ui/date-field";
import { DiscountField } from "@coridawn/ui/components/ui/discount-field";
import { FormField } from "@coridawn/ui/components/ui/field";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";
import { Money } from "@coridawn/ui/components/ui/money";
import { PercentageInput } from "@coridawn/ui/components/ui/percent-text";
import { QuantityInput } from "@coridawn/ui/components/ui/quantity";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@coridawn/ui/components/ui/sheet";
import { Switch } from "@coridawn/ui/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@coridawn/ui/components/ui/table";
import {
  Tabs,
  TabsList,
  TabsPanel,
  TabsTab,
} from "@coridawn/ui/components/ui/tabs";
import { Textarea } from "@coridawn/ui/components/ui/textarea";
import { VoucherStickyCommitBar } from "@/modules/transactions/components/entry-flow/v3/bar/VoucherStickyCommitBar";
import {
  ArrowLeftIcon,
  BookOpenIcon,
  CopyIcon,
  PlusIcon,
  TrashIcon,
} from "@coridawn/ui/components/ui/icons";

const PURCHASE_FLOW = ENTRY_FLOWS.find((f) => f.id === "purchase")!;

const PAYMENT_TERM_PRESETS = [
  { label: "Due on receipt", days: 0 },
  { label: "Net 15", days: 15 },
  { label: "Net 30", days: 30 },
  { label: "Net 45", days: 45 },
  { label: "Net 60", days: 60 },
] as const;

const ITC_OPTIONS: ReadonlyArray<{ value: ItcEligibilityKind; label: string }> =
  [
    { value: "eligible", label: "Eligible ITC" },
    { value: "ineligible_17_5", label: "Ineligible — Sec 17(5)" },
    { value: "capital_goods", label: "Capital goods" },
    { value: "input_services", label: "Input services" },
  ];

const TDS_SECTIONS = [
  { code: "", label: "None", rate: "0" },
  { code: "194C", label: "194C — Contractor (1%)", rate: "1" },
  { code: "194C_2", label: "194C — Contractor Co. (2%)", rate: "2" },
  { code: "194J_TECH", label: "194J — Technical (2%)", rate: "2" },
  { code: "194J_PRO", label: "194J — Professional (10%)", rate: "10" },
  { code: "194I", label: "194I — Rent (10%)", rate: "10" },
  { code: "194Q", label: "194Q — Purchase of goods (0.1%)", rate: "0.1" },
] as const;

type BillLineDraft = {
  key: string;
  stockItemId: string;
  accountId: string;
  itemName: string;
  hsnSac: string;
  unitSymbol: string;
  enteredUnitId?: string | null;
  conversionFactor?: string | null;
  quantity: string;
  rate: string;
  discountType: DiscountType;
  discountValue: string;
  discount: string;
  freeQty: string;
  gstRate: string;
  itcEligibility: ItcEligibilityKind;
  godownId: string;
  batchName: string | null;
  manufacturingDate: string | null;
  expiryDate: string | null;
  costCentreId: string | null;
  profitCentreId: string | null;
  allocationsJson?: FlowCostCentreAllocationInput[] | null;
  profitCentreManual?: boolean;
  costCentreManual?: boolean;
  internalOrderId: string | null;
  sourceOrderLineId: string | null;
  sourceGrnLineId: string | null;
};

export interface PurchaseBillEditorProps {
  masters: ProcurementMastersBundle;
  accounts: FlowAccount[];
  taxRates: Array<{ id: string; rate: string; name?: string | null }>;
  initialBillNumber?: string;
  initialPoId?: string | null;
  initialGrnId?: string | null;
  initialPartyId?: string | null;
  mode?: "create" | "edit" | "amend";
  draftVoucherId?: string;
  originalVoucherId?: string;
  initialData?: {
    billNumber?: string;
    supplierAccountId?: string;
    supplierInvoiceNumber?: string;
    supplierInvoiceDate?: IsoDate;
    billDate?: IsoDate;
    dueDate?: IsoDate | null;
    narration?: string;
    isReverseCharge?: boolean;
    taxInclusive?: boolean;
    lines?: BillLineDraft[];
  };
}

function todayIso(): IsoDate {
  return toIsoDateLocal(new Date()) as IsoDate;
}

function addDaysIso(baseIso: string, days: number): IsoDate {
  const base = parseCalendarDate(baseIso) ?? new Date();
  const next = new Date(
    base.getFullYear(),
    base.getMonth(),
    base.getDate() + Math.max(0, days),
    12,
    0,
    0,
  );
  return toIsoDateLocal(next) as IsoDate;
}

function makeEmptyLine(
  defaultPurchaseAccountId: string,
  defaultGodownId: string,
): BillLineDraft {
  return {
    key: `pb-line-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    stockItemId: "",
    accountId: defaultPurchaseAccountId,
    itemName: "",
    hsnSac: "",
    unitSymbol: "Nos",
    enteredUnitId: null,
    conversionFactor: "1.000000",
    quantity: "1",
    rate: "0.00",
    discountType: "percent",
    discountValue: "",
    discount: "0.00",
    freeQty: "0",
    gstRate: "18.00",
    itcEligibility: "eligible",
    godownId: defaultGodownId,
    batchName: null,
    manufacturingDate: null,
    expiryDate: null,
    costCentreId: null,
    profitCentreId: null,
    internalOrderId: null,
    sourceOrderLineId: null,
    sourceGrnLineId: null,
  };
}

function safeDec(v: string | null | undefined): Decimal {
  try {
    const d = new Decimal((v ?? "").trim() || "0");
    return d.isFinite() ? d : new Decimal(0);
  } catch {
    return new Decimal(0);
  }
}

export function PurchaseBillEditor({
  masters,
  accounts,
  taxRates,
  initialBillNumber,
  initialPoId,
  initialGrnId,
  initialPartyId,
  mode = "create",
  draftVoucherId,
  originalVoucherId,
  initialData,
}: PurchaseBillEditorProps) {
  const router = useRouter();
  const hrefFor = useCompanyHref();
  const [isPending, startTransition] = useTransition();
  const submittingRef = useRef(false);

  const defaultPurchaseAccountId = useMemo(
    () =>
      resolveDefaultFlowLedger(accounts, "purchase", {
        isImport: false,
      }),
    [accounts],
  );

  const directGodowns = useMemo(
    () => masters.godowns.filter((g) => g.isActive && g.allowDirectStock),
    [masters.godowns],
  );
  const defaultGodownId = useMemo(
    () =>
      directGodowns.find((g) => g.isDefault)?.id ?? directGodowns[0]?.id ?? "",
    [directGodowns],
  );

  const [itemsList, setItemsList] = useState<PickerStockItem[]>(
    () => masters.stockItems,
  );
  const [activeTab, setActiveTab] = useState("bill");
  const [error, setError] = useState<string | null>(null);
  const [journalSheetOpen, setJournalSheetOpen] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewData, setPreviewData] = useState<FlowPreview | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);

  // Header state
  const [supplierAccountId, setSupplierAccountId] = useState(
    initialData?.supplierAccountId ?? initialPartyId ?? "",
  );
  const [supplierInvoiceNumber, setSupplierInvoiceNumber] = useState(
    initialData?.supplierInvoiceNumber ?? "",
  );
  const [supplierInvoiceDate, setSupplierInvoiceDate] = useState<IsoDate>(
    initialData?.supplierInvoiceDate ?? todayIso(),
  );
  const [billDate, setBillDate] = useState<IsoDate>(
    initialData?.billDate ?? todayIso(),
  );
  const [creditPeriodDays, setCreditPeriodDays] = useState<number>(30);
  const [dueDate, setDueDate] = useState<IsoDate>(
    initialData?.dueDate ?? addDaysIso(initialData?.billDate ?? todayIso(), 30),
  );
  const [deliveryGodownId, setDeliveryGodownId] = useState(defaultGodownId);
  const [headerCostCentreId, setHeaderCostCentreId] = useState<string | null>(
    null,
  );
  const [headerProfitCentreId, setHeaderProfitCentreId] = useState<
    string | null
  >(null);
  const userTouchedHeaderCcRef = useRef(false);
  const userTouchedHeaderPcRef = useRef(false);

  // Compliance tab state
  const [defaultItc, setDefaultItc] = useState<ItcEligibilityKind>("eligible");
  const [isReverseCharge, setIsReverseCharge] = useState(
    initialData?.isReverseCharge ?? false,
  );
  const [taxInclusive, setTaxInclusive] = useState(
    initialData?.taxInclusive ?? false,
  );
  const [tdsSection, setTdsSection] = useState("");
  const [tdsRate, setTdsRate] = useState("0");
  const [ewayBillRef, setEwayBillRef] = useState("");
  const [paymentTerms, setPaymentTerms] = useState("Net 30 days");
  const [notes, setNotes] = useState(initialData?.narration ?? "");

  // Procurement 3-way match state
  const [procurementLink, setProcurementLink] =
    useState<PurchaseBillProcurementLink | null>(null);
  const [overrideReason, setOverrideReason] = useState("");
  const [requiresOverride, setRequiresOverride] = useState(false);

  // Line items
  const [lines, setLines] = useState<BillLineDraft[]>(() =>
    initialData?.lines && initialData.lines.length > 0
      ? initialData.lines
      : [makeEmptyLine(defaultPurchaseAccountId, defaultGodownId)],
  );

  const cpcContext = useCpcEntryContext(billDate);

  const supplierOptions = useMemo<PartyOption[]>(
    () =>
      masters.suppliers.map((s) => ({
        id: s.id,
        name: s.name,
        gstin: s.gstin,
        stateCode: s.stateCode,
        creditPeriodDays: s.creditPeriodDays,
      })),
    [masters.suppliers],
  );

  const selectedSupplier = useMemo(
    () => masters.suppliers.find((s) => s.id === supplierAccountId) ?? null,
    [masters.suppliers, supplierAccountId],
  );

  const taxTerms = useMemo(
    () =>
      autofillSupplierTerms(
        selectedSupplier,
        masters.companyStateCode,
        billDate,
      ),
    [selectedSupplier, masters.companyStateCode, billDate],
  );
  const isInterstate = taxTerms.isInterstate;

  const findTaxRateId = useCallback(
    (gstPct: string) => {
      const target = safeDec(gstPct);
      const hit = taxRates.find((r) => safeDec(r.rate).eq(target));
      return hit?.id ?? null;
    },
    [taxRates],
  );

  const totals = useMemo(() => {
    let grossTotal = new Decimal(0);
    let discountTotal = new Decimal(0);
    let taxableTotal = new Decimal(0);
    let taxTotal = new Decimal(0);
    for (const l of lines) {
      const discRes = computeLineDiscount({
        qty: l.quantity,
        rate: l.rate,
        discountType: l.discountType,
        discountValue: l.discountValue || l.discount,
        freeQty: l.freeQty,
      });
      const gross = safeDec(discRes.grossAmount);
      const disc = safeDec(discRes.discountAmount);
      const taxable = safeDec(discRes.taxableBase);
      const gst = safeDec(l.gstRate);
      const tax = taxable
        .times(gst)
        .div(100)
        .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      grossTotal = grossTotal.plus(gross);
      discountTotal = discountTotal.plus(disc);
      taxableTotal = taxableTotal.plus(taxable);
      taxTotal = taxTotal.plus(tax);
    }
    const tdsAmt =
      tdsSection && safeDec(tdsRate).gt(0)
        ? taxableTotal
            .times(safeDec(tdsRate))
            .div(100)
            .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
        : new Decimal(0);
    const cgst = isInterstate
      ? new Decimal(0)
      : taxTotal.div(2).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    const sgst = isInterstate ? new Decimal(0) : taxTotal.minus(cgst);
    const igst = isInterstate ? taxTotal : new Decimal(0);
    const preRound = isReverseCharge
      ? taxableTotal.minus(tdsAmt)
      : taxableTotal.plus(taxTotal).minus(tdsAmt);
    const rounded = preRound.toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
    const roundOff = rounded.minus(preRound);

    return {
      grossTotal: grossTotal.toFixed(2),
      discountTotal: discountTotal.toFixed(2),
      taxableTotal: taxableTotal.toFixed(2),
      cgst: cgst.toFixed(2),
      sgst: sgst.toFixed(2),
      igst: igst.toFixed(2),
      taxTotal: taxTotal.toFixed(2),
      tdsAmount: tdsAmt.toFixed(2),
      roundOff: roundOff.toFixed(2),
      netPayable: rounded.toFixed(2),
    };
  }, [lines, isInterstate, isReverseCharge, tdsSection, tdsRate]);

  const addLine = useCallback(() => {
    setLines((prev) => [
      ...prev,
      {
        ...makeEmptyLine(defaultPurchaseAccountId, deliveryGodownId),
        itcEligibility: defaultItc,
      },
    ]);
  }, [defaultPurchaseAccountId, deliveryGodownId, defaultItc]);

  // Ctrl+Enter quick add line
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        addLine();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [addLine]);

  const handleSelectSupplier = (id: string, party: PartyOption | null) => {
    setSupplierAccountId(id);
    if (party?.creditPeriodDays && party.creditPeriodDays > 0) {
      setCreditPeriodDays(party.creditPeriodDays);
      setDueDate(addDaysIso(billDate, party.creditPeriodDays));
      setPaymentTerms(`Net ${party.creditPeriodDays} days`);
    }
    if (!cpcContext?.enabled || !party) return;
    const fullSupplier = masters.suppliers.find((s) => s.id === id) ?? null;
    const supplierPcDefault =
      fullSupplier?.defaultProfitCentreId ??
      fullSupplier?.groupDefaultProfitCentreId ??
      null;
    const supplierCcDefault =
      fullSupplier?.defaultCostCentreId ??
      fullSupplier?.groupDefaultCostCentreId ??
      null;
    if (supplierPcDefault && !userTouchedHeaderPcRef.current) {
      setHeaderProfitCentreId(supplierPcDefault);
    }
    if (supplierCcDefault && !userTouchedHeaderCcRef.current) {
      setHeaderCostCentreId(supplierCcDefault);
    }
    setLines((prev) =>
      prev.map((l) => {
        const fullItem = l.stockItemId
          ? (masters.stockItems.find((x) => x.id === l.stockItemId) ?? null)
          : null;
        const isStock = !fullItem || isStockTrackedItem(fullItem.itemType);
        const lineGodown =
          masters.godowns.find(
            (g) => g.id === (l.godownId || deliveryGodownId),
          ) ?? null;
        const lineLedger =
          accounts.find(
            (a) => a.id === (l.accountId || defaultPurchaseAccountId),
          ) ?? null;
        const sug = suggestCpcForContext({
          flowType: "purchase",
          postingDate: billDate,
          costCentres: cpcContext.costCentres,
          profitCentres: cpcContext.profitCentres,
          party: fullSupplier ?? party,
          godown: lineGodown,
          stockItem: fullItem,
          ledger: lineLedger,
          lineDescription: l.itemName,
          documentDefaultProfitCentreId:
            supplierPcDefault ?? headerProfitCentreId,
          documentDefaultCostCentreId: supplierCcDefault ?? headerCostCentreId,
          companyDefaultProfitCentreId:
            cpcContext.settings?.defaultProfitCentreId ?? null,
        });
        const nextPc =
          !l.profitCentreManual && sug.profitCentre?.id
            ? sug.profitCentre.id
            : l.profitCentreId;
        const nextCc = isStock
          ? null
          : !l.costCentreManual && sug.costCentre?.id
            ? sug.costCentre.id
            : l.costCentreId;
        return {
          ...l,
          profitCentreId: nextPc,
          costCentreId: nextCc,
        };
      }),
    );
  };

  const handleSelectItem = (
    idx: number,
    itemId: string,
    item: PickerStockItem | null,
  ) => {
    setLines((prev) =>
      prev.map((l, i) => {
        if (i !== idx) return l;
        if (!item) return { ...l, stockItemId: itemId };
        const filled = autofillItemLine(item, "purchase");
        const fullItem =
          masters.stockItems.find((x) => x.id === item.id) ?? item;
        const isStock = isStockTrackedItem(fullItem.itemType);
        const lineGodownId = isStock
          ? fullItem.defaultGodownId || l.godownId || deliveryGodownId
          : "";
        const lineGodown =
          masters.godowns.find((g) => g.id === lineGodownId) ?? null;
        const rawExpenseAccount = fullItem.expenseAccountId
          ? accounts.find((a) => a.id === fullItem.expenseAccountId)
          : undefined;
        const safeExpenseAccountId =
          rawExpenseAccount && !isImportPurchaseLedger(rawExpenseAccount)
            ? rawExpenseAccount.id
            : null;
        const lineLedger =
          accounts.find(
            (a) =>
              a.id ===
              (safeExpenseAccountId || l.accountId || defaultPurchaseAccountId),
          ) ?? null;
        const lineCpc = cpcContext?.enabled
          ? suggestCpcForContext({
              flowType: "purchase",
              postingDate: billDate,
              costCentres: cpcContext.costCentres,
              profitCentres: cpcContext.profitCentres,
              selectedCostCentreId: l.costCentreId ?? null,
              party: selectedSupplier,
              godown: lineGodown,
              stockItem: fullItem,
              ledger: lineLedger,
              lineDescription: filled.itemName,
              documentDefaultProfitCentreId: headerProfitCentreId,
              documentDefaultCostCentreId: headerCostCentreId,
              companyDefaultProfitCentreId:
                cpcContext.settings?.defaultProfitCentreId ?? null,
            })
          : null;
        const discRes = computeLineDiscount({
          qty: l.quantity,
          rate: filled.rate || l.rate,
          discountType: l.discountType,
          discountValue: l.discountValue,
          freeQty: l.freeQty,
        });
        return {
          ...l,
          stockItemId: itemId,
          accountId:
            fullItem.itemType === "service" && safeExpenseAccountId
              ? safeExpenseAccountId
              : l.accountId || defaultPurchaseAccountId,
          itemName: filled.itemName,
          hsnSac: filled.hsnSac,
          unitSymbol: filled.unitSymbol || l.unitSymbol,
          enteredUnitId: filled.unitId ?? null,
          conversionFactor: filled.conversionFactor ?? "1.000000",
          rate: filled.rate || l.rate,
          gstRate: filled.gstRate || l.gstRate,
          discount: discRes.discountAmount,
          godownId: lineGodownId,
          profitCentreId: l.profitCentreManual
            ? l.profitCentreId
            : (lineCpc?.profitCentre?.id ?? l.profitCentreId ?? null),
          costCentreId: isStock
            ? null
            : l.costCentreManual
              ? l.costCentreId
              : (lineCpc?.costCentre?.id ?? l.costCentreId ?? null),
        };
      }),
    );
  };

  const handleApplyImported = useCallback(
    (payload: ImportedProcurementPayload) => {
      if (payload.supplierAccountId) {
        setSupplierAccountId(payload.supplierAccountId);
      }
      setProcurementLink({
        purchaseOrderId: payload.purchaseOrderId,
        grnIds: payload.grnIds,
        overrideReason: overrideReason.trim() || null,
        lines: payload.lines.map((l) => ({
          purchaseOrderLineId: l.purchaseOrderLineId,
          grnLineId: l.grnLineId,
          stockItemId: l.stockItemId,
          itemName: l.itemName,
          billedQty: l.quantity,
          billedRate: l.rate,
        })),
      });
      setLines(
        payload.lines.map((l) => {
          const importedAcct = l.expenseAccountId
            ? accounts.find((a) => a.id === l.expenseAccountId)
            : undefined;
          const safeImportedAcctId =
            importedAcct && !isImportPurchaseLedger(importedAcct)
              ? importedAcct.id
              : defaultPurchaseAccountId;
          const rawAllocs = Array.isArray(l.allocationsJson)
            ? (
                l.allocationsJson as Array<{
                  costCategoryId?: string | null;
                  costCentreId?: string | null;
                  amountPaise?: number | null;
                  amount?: string | null;
                  percent?: string | number | null;
                  shareBasis?: "amount" | "percent" | "equal" | "derived";
                }>
              )
                .filter((a) => a?.costCentreId)
                .map((a) => ({
                  costCategoryId: a.costCategoryId ?? null,
                  costCentreId: a.costCentreId!,
                  amountPaise: a.amountPaise ?? null,
                  amount: a.amount ?? null,
                  percent: a.percent ?? null,
                  shareBasis: a.shareBasis ?? "percent",
                  source: "rule" as const,
                }))
            : null;
          return {
            key: `pb-imp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            stockItemId: l.stockItemId ?? "",
            accountId: safeImportedAcctId,
            itemName: l.itemName,
            hsnSac: l.hsnSac ?? "",
            unitSymbol: l.enteredUnitSymbol ?? l.unitSymbol ?? "Nos",
            enteredUnitId: l.enteredUnitId ?? null,
            conversionFactor: l.conversionFactor ?? "1.000000",
            quantity: l.quantity,
            rate: l.ratePerEnteredUnit ?? l.rate,
            discountType: "flat",
            discountValue: l.discount || "0",
            discount: l.discount || "0.00",
            freeQty: "0",
            gstRate: l.gstRate || "0.00",
            itcEligibility: defaultItc,
            godownId: l.godownId || deliveryGodownId,
            batchName: l.batchName ?? null,
            manufacturingDate: l.manufacturingDate ?? null,
            expiryDate: l.expiryDate ?? null,
            costCentreId: l.costCentreId ?? null,
            profitCentreId: l.profitCentreId ?? null,
            allocationsJson:
              rawAllocs && rawAllocs.length > 0 ? rawAllocs : null,
            profitCentreManual: Boolean(l.profitCentreId),
            costCentreManual: Boolean(
              l.costCentreId || (rawAllocs && rawAllocs.length > 0),
            ),
            internalOrderId: l.internalOrderId ?? null,
            sourceOrderLineId: l.purchaseOrderLineId,
            sourceGrnLineId: l.grnLineId,
          };
        }),
      );
    },
    [
      accounts,
      defaultPurchaseAccountId,
      defaultItc,
      deliveryGodownId,
      overrideReason,
    ],
  );

  const buildSubmission = useCallback((): FlowSubmission => {
    const validLines = lines.filter(
      (l) => l.stockItemId || l.itemName.trim() !== "",
    );
    return {
      flow: PURCHASE_FLOW,
      partyAccountId: supplierAccountId,
      cashAccountId: "",
      toAccountId: "",
      amount: totals.netPayable,
      date: billDate,
      dueDate,
      creditPeriodDays,
      reference:
        supplierInvoiceNumber.trim() ||
        initialBillNumber ||
        initialData?.billNumber ||
        "BILL",
      supplierInvoiceNumber: supplierInvoiceNumber.trim() || null,
      supplierInvoiceDate,
      narration:
        [
          notes.trim(),
          ewayBillRef.trim() ? `E-Way/Vehicle: ${ewayBillRef.trim()}` : "",
          paymentTerms.trim() ? `Terms: ${paymentTerms.trim()}` : "",
        ]
          .filter(Boolean)
          .join(" · ") || null,
      isReverseCharge,
      taxInclusive,
      enforceCapabilityRules: true,
      placeOfSupplyStateCode:
        selectedSupplier?.stateCode ?? masters.companyStateCode ?? null,
      roundOff: totals.roundOff,
      tds:
        tdsSection && safeDec(tdsRate).gt(0)
          ? {
              sectionCode: tdsSection
                .replace("_2", "")
                .replace("_TECH", "")
                .replace("_PRO", ""),
              rate: tdsRate,
              baseAmount: totals.taxableTotal,
            }
          : null,
      procurement: procurementLink
        ? {
            ...procurementLink,
            overrideReason: overrideReason.trim() || null,
          }
        : null,
      items: validLines.map((l) => {
        const stockMeta = itemsList.find((i) => i.id === l.stockItemId);
        const isStock = !stockMeta || isStockTrackedItem(stockMeta.itemType);
        return {
          key: l.key,
          accountId: l.accountId || defaultPurchaseAccountId,
          description: l.itemName || stockMeta?.name || "Purchase item",
          quantity: l.quantity || "0",
          rate: l.rate || "0.00",
          discount: l.discount || "0.00",
          discountType: l.discountType,
          discountValue: l.discountValue || "0",
          freeQty: isStock && l.discountType === "free_qty" ? l.freeQty : "0",
          stockItemId: l.stockItemId || null,
          taxRateId: findTaxRateId(l.gstRate),
          hsnSac: l.hsnSac || null,
          gstRate: l.gstRate,
          uomId: l.enteredUnitId ?? null,
          unitSymbol: l.unitSymbol || null,
          conversionFactor: l.conversionFactor ?? undefined,
          itcEligibility: l.itcEligibility,
          godownId: isStock ? l.godownId || deliveryGodownId || null : null,
          batchName: isStock ? l.batchName : null,
          manufacturingDate: isStock ? l.manufacturingDate : null,
          expiryDate: isStock ? l.expiryDate : null,
          profitCentreId: l.profitCentreId ?? headerProfitCentreId,
          costCentreId: isStock ? null : (l.costCentreId ?? headerCostCentreId),
          costCentreAllocations:
            !isStock && l.allocationsJson && l.allocationsJson.length > 0
              ? l.allocationsJson
              : undefined,
          internalOrderId: l.internalOrderId,
          sourceOrderLineId: l.sourceOrderLineId,
          sourceGrnLineId: l.sourceGrnLineId,
          isServiceLine: stockMeta?.itemType === "service",
        };
      }),
      journal: [],
      stock: validLines
        .map((l) => {
          const stockMeta = itemsList.find((i) => i.id === l.stockItemId);
          const isStock =
            Boolean(l.stockItemId) &&
            (!stockMeta || isStockTrackedItem(stockMeta.itemType));
          if (!isStock || !l.stockItemId) return null;
          const discRes = computeLineDiscount({
            qty: l.quantity,
            rate: l.rate,
            discountType: l.discountType,
            discountValue: l.discountValue || l.discount,
            freeQty: l.freeQty,
          });
          const gdId = l.godownId || deliveryGodownId || null;
          const gdName = gdId
            ? (masters.godowns.find((g) => g.id === gdId)?.name ?? null)
            : null;
          const qtyClean = safeDec(l.quantity).toFixed(4);
          const rateClean = safeDec(l.rate).toFixed(2);
          return {
            stockItemId: l.stockItemId,
            stockItemName: l.itemName || stockMeta?.name || "Purchase item",
            godownId: gdId,
            godownName: gdName,
            quantity: qtyClean,
            unitSymbol: l.unitSymbol || null,
            enteredQty: qtyClean,
            enteredUnitId: l.enteredUnitId ?? null,
            enteredUnitSymbol: l.unitSymbol || null,
            conversionFactor: l.conversionFactor ?? undefined,
            ratePerEnteredUnit: rateClean,
            rate: rateClean,
            amount: discRes.taxableBase,
            direction: "in" as const,
            batchName: l.batchName ?? null,
            manufacturingDate: l.manufacturingDate ?? null,
            expiryDate: l.expiryDate ?? null,
            accountId: l.accountId || defaultPurchaseAccountId,
            profitCentreId: l.profitCentreId ?? null,
            costCentreId: l.costCentreId ?? null,
            internalOrderId: l.internalOrderId ?? null,
            itcEligibility: l.itcEligibility ?? null,
            sourceOrderLineId: l.sourceOrderLineId ?? null,
            sourceGrnLineId: l.sourceGrnLineId ?? null,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null),
      allocations: [],
    };
  }, [
    lines,
    supplierAccountId,
    billDate,
    dueDate,
    creditPeriodDays,
    supplierInvoiceNumber,
    supplierInvoiceDate,
    initialBillNumber,
    initialData?.billNumber,
    notes,
    ewayBillRef,
    paymentTerms,
    isReverseCharge,
    taxInclusive,
    selectedSupplier?.stateCode,
    masters.companyStateCode,
    masters.godowns,
    totals.netPayable,
    totals.roundOff,
    totals.taxableTotal,
    tdsSection,
    tdsRate,
    procurementLink,
    overrideReason,
    itemsList,
    defaultPurchaseAccountId,
    findTaxRateId,
    deliveryGodownId,
    headerProfitCentreId,
    headerCostCentreId,
  ]);

  const handleOpenJournalPreview = async () => {
    setJournalSheetOpen(true);
    if (!supplierAccountId) {
      setPreviewError("Select a supplier to preview journal entries.");
      setPreviewData(null);
      return;
    }
    setPreviewLoading(true);
    setPreviewError(null);
    const res = await previewFlowAction("purchase", buildSubmission());
    setPreviewLoading(false);
    if (!res.ok) {
      setPreviewError(res.error);
      setPreviewData(null);
      return;
    }
    setPreviewData(res.data);
  };

  const handleSaveOrPost = (action: "draft" | "post") => {
    if (submittingRef.current || isPending) return;
    if (!supplierAccountId) {
      setError("Please select a supplier before saving this purchase bill.");
      return;
    }
    const validLines = lines.filter(
      (l) => l.stockItemId || l.itemName.trim() !== "",
    );
    if (validLines.length === 0) {
      setError("Add at least one item or service line.");
      return;
    }
    if (action === "post" && requiresOverride && !overrideReason.trim()) {
      setError(
        "Three-way match variance detected. Enter an override reason in the PO/GRN match panel.",
      );
      return;
    }

    setError(null);
    submittingRef.current = true;
    startTransition(async () => {
      try {
        const sub = buildSubmission();
        if (action === "draft") {
          const res = await saveFlowDraftAction(
            "purchase",
            sub,
            draftVoucherId,
          );
          if (!res.ok) {
            setError(res.error);
            return;
          }
          router.push(hrefFor(`/purchases/bills/${res.data.voucherId}`));
          router.refresh();
          return;
        }
        if (mode === "amend" && originalVoucherId) {
          const res = await amendFlowAction("purchase", originalVoucherId, sub);
          if (!res.ok) {
            setError(res.error);
            return;
          }
          router.push(hrefFor(`/purchases/bills/${res.data.voucherId}`));
          router.refresh();
          return;
        }
        const res = await postFlowAction("purchase", sub, {
          draftVoucherId,
        });
        if (!res.ok) {
          setError(res.error);
          return;
        }
        router.push(hrefFor(`/purchases/bills/${res.data.voucherId}`));
        router.refresh();
      } finally {
        submittingRef.current = false;
      }
    });
  };

  const showGodownColumn =
    Boolean(masters.multiGodownEnabled) || directGodowns.length > 1;
  const showPcPicker = Boolean(
    cpcContext?.enabled && cpcContext.profitCentres.length > 0,
  );
  const showCcPicker = Boolean(
    cpcContext?.enabled && cpcContext.costCentres.length > 0,
  );

  const validLineCount = useMemo(
    () => lines.filter((l) => l.stockItemId || l.itemName.trim() !== "").length,
    [lines],
  );

  return (
    <div className="flex flex-col gap-4">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            shape="control"
            render={<Link href={hrefFor("/purchases/bills")} />}
          >
            <ArrowLeftIcon className="size-4" aria-hidden="true" />
            Bills
          </Button>
          <h1 className="text-sm font-semibold tabular-nums text-foreground">
            {initialData?.billNumber ||
              initialBillNumber ||
              "New purchase bill"}
          </h1>
          <Badge variant="secondary">
            {mode === "amend" ? "Amending" : "Draft"}
          </Badge>
          {selectedSupplier && (
            <Badge variant={isInterstate ? "info-light" : "success-light"}>
              {isInterstate ? "Interstate · IGST" : "Intra-state · CGST+SGST"}
            </Badge>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            shape="control"
            onClick={handleOpenJournalPreview}
          >
            <BookOpenIcon className="size-4" aria-hidden="true" />
            Books &amp; Journal
          </Button>
        </div>
      </div>

      {error && (
        <Alert variant="error">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {/* Main 2-Tab Structured Layout */}
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList
          variant="underline"
          className="w-full justify-start border-b border-border"
        >
          <TabsTab value="bill">
            Bill &amp; items
            <span className="ml-1.5 rounded-full bg-surface-secondary px-1.5 py-0.5 text-xs tabular-nums text-muted-foreground">
              {lines.filter((l) => l.stockItemId || l.itemName.trim()).length}
            </span>
          </TabsTab>
          <TabsTab value="compliance">Tax, TDS, ITC &amp; notes</TabsTab>
        </TabsList>

        <TabsPanel value="bill" className="mt-4 flex flex-col gap-4">
          {/* 2-Row Structured Header Card */}
          <Card>
            <CardContent className="grid gap-4 p-4 sm:grid-cols-12">
              <div className="sm:col-span-5">
                <FormField label="Supplier" required>
                  <PartyPicker
                    id="pb-supplier"
                    kind="supplier"
                    parties={supplierOptions}
                    value={supplierAccountId}
                    companyStateCode={masters.companyStateCode}
                    onValueChange={handleSelectSupplier}
                    placeholder="Select or add supplier..."
                  />
                </FormField>
                {selectedSupplier && (
                  <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                    {selectedSupplier.gstin
                      ? `GSTIN: ${selectedSupplier.gstin}`
                      : "Unregistered supplier"}
                    {selectedSupplier.stateCode
                      ? ` · PoS: ${selectedSupplier.stateCode}`
                      : ""}
                  </p>
                )}
              </div>

              <div className="sm:col-span-4">
                <FormField
                  id="pb-supplier-inv-no"
                  label="Supplier invoice no."
                  hint="Used for GSTR-2B matching"
                >
                  <Input
                    id="pb-supplier-inv-no"
                    aria-label="Supplier invoice number"
                    placeholder="e.g. INV/2026-27/041"
                    value={supplierInvoiceNumber}
                    onChange={(e) => setSupplierInvoiceNumber(e.target.value)}
                  />
                </FormField>
              </div>

              <div className="sm:col-span-3">
                <FormField
                  id="pb-supplier-inv-date"
                  label="Supplier invoice date"
                >
                  <DateField
                    id="pb-supplier-inv-date"
                    ariaLabel="Supplier invoice date"
                    value={supplierInvoiceDate}
                    onChange={(v) => v && setSupplierInvoiceDate(v as IsoDate)}
                  />
                </FormField>
              </div>

              <div className="sm:col-span-3">
                <FormField
                  id="pb-bill-date"
                  label="Posting / bill date"
                  required
                >
                  <DateField
                    id="pb-bill-date"
                    ariaLabel="Posting or bill date"
                    value={billDate}
                    onChange={(v) => {
                      if (!v) return;
                      const next = v as IsoDate;
                      setBillDate(next);
                      setDueDate(addDaysIso(next, creditPeriodDays));
                    }}
                  />
                </FormField>
              </div>

              <div className="sm:col-span-3">
                <FormField id="pb-due-date" label="Due date">
                  <DateField
                    id="pb-due-date"
                    ariaLabel="Due date"
                    value={dueDate}
                    onChange={(v) => v && setDueDate(v as IsoDate)}
                  />
                </FormField>
              </div>

              <div className="sm:col-span-6">
                <FormField
                  label="Default receiving godown"
                  hint="Applied to physical stock items only (ignored for services & non-stock)"
                >
                  <GodownPicker
                    id="pb-default-godown"
                    godowns={masters.godowns}
                    value={deliveryGodownId}
                    onValueChange={setDeliveryGodownId}
                    placeholder="Select receiving godown"
                  />
                </FormField>
              </div>

              {/* Integrated PO / GRN Import & 3-Way Match sub-bar */}
              <div className="border-t border-border-subdued pt-3 sm:col-span-12">
                <PurchaseBillMatchPanel
                  supplierAccountId={supplierAccountId}
                  initialPoId={initialPoId}
                  initialGrnId={initialGrnId}
                  currentLines={lines.map((l) => ({
                    stockItemId: l.stockItemId || null,
                    description: l.itemName,
                    quantity: l.quantity,
                    rate: l.rate,
                  }))}
                  procurementLink={procurementLink}
                  overrideReason={overrideReason}
                  onOverrideReasonChange={setOverrideReason}
                  onApplyImported={handleApplyImported}
                  onClearLink={() => setProcurementLink(null)}
                  onRequiresOverrideChange={setRequiresOverride}
                />
              </div>
            </CardContent>
          </Card>

          {/* Horizontal-Scrollable Line Items Table */}
          <Card className="overflow-hidden">
            <CardHeader className="flex flex-row items-center justify-between gap-2 border-b border-grid-border px-4 py-3">
              <div className="flex flex-col gap-0.5">
                <CardTitle>Items &amp; services</CardTitle>
                <span className="text-xs text-muted-foreground">
                  Scroll horizontally for HSN/SAC, Discount modes, GST presets,
                  ITC eligibility, and Godown.
                </span>
              </div>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                shape="control"
                onClick={addLine}
              >
                <PlusIcon className="size-3.5" aria-hidden="true" />
                Add line
              </Button>
            </CardHeader>

            <CardContent className="p-0">
              <Table borderless borderedCells density="comfortable">
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="w-10 text-center">#</TableHead>
                    <TableHead dataType="stock" className="min-w-64">
                      Item / service
                    </TableHead>
                    <TableHead dataType="text" className="min-w-28">
                      HSN / SAC
                    </TableHead>
                    <TableHead
                      dataType="number"
                      className="min-w-44 text-right"
                    >
                      Qty / Unit
                    </TableHead>
                    <TableHead
                      dataType="currency"
                      className="min-w-36 text-right"
                    >
                      Rate
                    </TableHead>
                    <TableHead
                      dataType="currency"
                      className="min-w-44 text-right"
                    >
                      Discount
                    </TableHead>
                    <TableHead
                      dataType="currency"
                      className="min-w-28 text-right"
                    >
                      Taxable (₹)
                    </TableHead>
                    <TableHead
                      dataType="percent"
                      className="min-w-36 text-right"
                    >
                      GST %
                    </TableHead>
                    <TableHead
                      dataType="currency"
                      className="min-w-24 text-right"
                    >
                      Tax (₹)
                    </TableHead>
                    <TableHead dataType="enum" className="min-w-40">
                      ITC eligibility
                    </TableHead>
                    {showGodownColumn && (
                      <TableHead dataType="reference" className="min-w-44">
                        Godown
                      </TableHead>
                    )}
                    {showPcPicker && (
                      <TableHead dataType="reference" className="min-w-40">
                        Profit centre
                      </TableHead>
                    )}
                    {showCcPicker && (
                      <TableHead dataType="reference" className="min-w-40">
                        Cost centre
                      </TableHead>
                    )}
                    <TableHead
                      dataType="currency"
                      className="sticky right-[92px] z-30 min-w-[124px] w-[124px] border-e-0 bg-grid-header-bg pr-3 text-right cd-grid-pinned-right-edge"
                    >
                      Line total (₹)
                    </TableHead>
                    <TableHead className="sticky right-0 z-30 min-w-[92px] w-[92px] bg-grid-header-bg text-right">
                      Actions
                    </TableHead>
                  </TableRow>
                </TableHeader>

                <TableBody>
                  {lines.map((line, idx) => {
                    const discRes = computeLineDiscount({
                      qty: line.quantity,
                      rate: line.rate,
                      discountType: line.discountType,
                      discountValue: line.discountValue || line.discount,
                      freeQty: line.freeQty,
                    });
                    const taxable = safeDec(discRes.taxableBase);
                    const taxAmt = taxable
                      .times(safeDec(line.gstRate))
                      .div(100)
                      .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
                    const lineTotal = taxable.plus(taxAmt);
                    const itemMeta = itemsList.find(
                      (i) => i.id === line.stockItemId,
                    );
                    const isStock =
                      !itemMeta || isStockTrackedItem(itemMeta.itemType);

                    return (
                      <TableRow
                        key={line.key}
                        data-pb-line-row=""
                        className="group"
                      >
                        <TableCell className="text-center text-xs tabular-nums text-muted-foreground">
                          {idx + 1}
                        </TableCell>
                        <TableCell className="overflow-visible px-2 py-2">
                          <ItemPicker
                            id={`pb-item-${idx}`}
                            context="purchase"
                            items={itemsList}
                            value={line.stockItemId}
                            onValueChange={(id, item) =>
                              handleSelectItem(idx, id, item)
                            }
                            onItemCreated={(created) =>
                              setItemsList((prev) =>
                                prev.some((i) => i.id === created.id)
                                  ? prev
                                  : [created, ...prev],
                              )
                            }
                            placeholder={line.itemName || "Select or add item…"}
                          />
                        </TableCell>
                        <TableCell className="px-2 py-2">
                          <Input
                            size="sm"
                            aria-label={`Row ${idx + 1} HSN/SAC`}
                            placeholder={
                              itemMeta?.itemType === "service" ? "SAC" : "HSN"
                            }
                            className="tabular-nums"
                            value={line.hsnSac}
                            onChange={(e) =>
                              setLines((p) =>
                                p.map((x, i) =>
                                  i === idx
                                    ? { ...x, hsnSac: e.target.value }
                                    : x,
                                ),
                              )
                            }
                          />
                        </TableCell>
                        <TableCell className="px-2 py-2">
                          <div className="flex flex-col gap-1">
                            <div className="flex items-center gap-1.5">
                              <QuantityInput
                                aria-label={`Row ${idx + 1} quantity`}
                                size="sm"
                                className="min-w-0 flex-1"
                                value={line.quantity}
                                onChange={(nextQty) =>
                                  setLines((p) =>
                                    p.map((x, i) => {
                                      if (i !== idx) return x;
                                      const r = computeLineDiscount({
                                        qty: nextQty,
                                        rate: x.rate,
                                        discountType: x.discountType,
                                        discountValue: x.discountValue,
                                        freeQty: x.freeQty,
                                      });
                                      return {
                                        ...x,
                                        quantity: nextQty,
                                        discount: r.discountAmount,
                                      };
                                    }),
                                  )
                                }
                              />
                              <ItemUnitSelect
                                item={itemMeta}
                                transactionKind="purchase"
                                valueUnitId={line.enteredUnitId}
                                valueUnitSymbol={line.unitSymbol}
                                ariaLabel={`Row ${idx + 1} unit`}
                                onUnitChange={(sel) =>
                                  setLines((p) =>
                                    p.map((x, i) => {
                                      if (i !== idx) return x;
                                      const nextRate =
                                        sel.resolvedRate || x.rate;
                                      const r = computeLineDiscount({
                                        qty: x.quantity,
                                        rate: nextRate,
                                        discountType: x.discountType,
                                        discountValue: x.discountValue,
                                        freeQty: x.freeQty,
                                      });
                                      return {
                                        ...x,
                                        enteredUnitId: sel.unitId,
                                        unitSymbol: sel.unitSymbol,
                                        conversionFactor:
                                          sel.conversionFactorToBase,
                                        rate: nextRate,
                                        discount: r.discountAmount,
                                      };
                                    }),
                                  )
                                }
                              />
                            </div>
                            {itemMeta && (
                              <LineMultiUnitHint
                                item={itemMeta}
                                enteredQty={line.quantity}
                                enteredUnitId={line.enteredUnitId}
                                enteredUnitSymbol={line.unitSymbol}
                                conversionFactor={line.conversionFactor}
                                showStock
                              />
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="px-2 py-2">
                          <CurrencyInput
                            aria-label={`Row ${idx + 1} rate`}
                            size="sm"
                            value={line.rate}
                            onChange={(nextRate) =>
                              setLines((p) =>
                                p.map((x, i) => {
                                  if (i !== idx) return x;
                                  const r = computeLineDiscount({
                                    qty: x.quantity,
                                    rate: nextRate,
                                    discountType: x.discountType,
                                    discountValue: x.discountValue,
                                    freeQty: x.freeQty,
                                  });
                                  return {
                                    ...x,
                                    rate: nextRate,
                                    discount: r.discountAmount,
                                  };
                                }),
                              )
                            }
                          />
                        </TableCell>
                        <TableCell className="px-2 py-2">
                          <DiscountField
                            aria-label={`Row ${idx + 1} discount`}
                            size="sm"
                            mode={line.discountType}
                            value={line.discountValue}
                            computedDeduction={line.discount}
                            onChange={({ mode: m, value: v }) =>
                              setLines((p) =>
                                p.map((x, i) => {
                                  if (i !== idx) return x;
                                  const r = computeLineDiscount({
                                    qty: x.quantity,
                                    rate: x.rate,
                                    discountType: m,
                                    discountValue: v,
                                    freeQty: m === "free_qty" ? v : "0",
                                  });
                                  return {
                                    ...x,
                                    discountType: m,
                                    discountValue: v,
                                    freeQty: m === "free_qty" ? v : "0",
                                    discount: r.discountAmount,
                                  };
                                }),
                              )
                            }
                          />
                        </TableCell>
                        <TableCell className="px-3 py-2 text-right tabular-nums text-muted-foreground">
                          <Money value={taxable.toFixed(2)} tabular />
                        </TableCell>
                        <TableCell className="px-2 py-2">
                          <PercentageInput
                            aria-label={`Row ${idx + 1} GST percent`}
                            size="sm"
                            value={line.gstRate}
                            presets={["0", "5", "12", "18", "28"]}
                            onChange={(nextGst) =>
                              setLines((p) =>
                                p.map((x, i) =>
                                  i === idx ? { ...x, gstRate: nextGst } : x,
                                ),
                              )
                            }
                          />
                        </TableCell>
                        <TableCell className="px-3 py-2 text-right tabular-nums text-muted-foreground">
                          <Money value={taxAmt.toFixed(2)} tabular />
                        </TableCell>
                        <TableCell className="px-2 py-2">
                          <Select
                            value={line.itcEligibility}
                            onValueChange={(val) => {
                              if (val) {
                                setLines((p) =>
                                  p.map((x, i) =>
                                    i === idx
                                      ? {
                                          ...x,
                                          itcEligibility:
                                            val as ItcEligibilityKind,
                                        }
                                      : x,
                                  ),
                                );
                              }
                            }}
                          >
                            <SelectTrigger
                              aria-label={`Row ${idx + 1} ITC eligibility: ${ITC_OPTIONS.find((o) => o.value === line.itcEligibility)?.label ?? line.itcEligibility}`}
                              className="h-8 text-xs"
                            >
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {ITC_OPTIONS.map((opt) => (
                                <SelectItem key={opt.value} value={opt.value}>
                                  {opt.label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </TableCell>
                        {showGodownColumn && (
                          <TableCell className="overflow-visible px-2 py-2">
                            {isStock ? (
                              <GodownPicker
                                godowns={masters.godowns}
                                value={line.godownId || deliveryGodownId}
                                onValueChange={(nextG) =>
                                  setLines((p) =>
                                    p.map((x, i) =>
                                      i === idx ? { ...x, godownId: nextG } : x,
                                    ),
                                  )
                                }
                                placeholder="Godown"
                              />
                            ) : (
                              <span className="inline-flex h-8 items-center px-2 text-xs text-muted-foreground">
                                —
                              </span>
                            )}
                          </TableCell>
                        )}
                        {showPcPicker && cpcContext && (
                          <TableCell className="overflow-visible px-2 py-2">
                            <ProfitCentrePicker
                              size="sm"
                              profitCentres={cpcContext.profitCentres}
                              value={line.profitCentreId}
                              onChange={(pcId) =>
                                setLines((p) =>
                                  p.map((x, i) =>
                                    i === idx
                                      ? {
                                          ...x,
                                          profitCentreId: pcId,
                                          profitCentreManual: Boolean(pcId),
                                        }
                                      : x,
                                  ),
                                )
                              }
                              postingDate={billDate}
                              allowClear
                              placeholder="Auto"
                              ariaLabel={`Row ${idx + 1} profit centre`}
                            />
                          </TableCell>
                        )}
                        {showCcPicker && cpcContext && (
                          <TableCell className="overflow-visible px-2 py-2">
                            <CostCentrePicker
                              size="sm"
                              costCentres={cpcContext.costCentres}
                              value={line.costCentreId}
                              onChange={(ccId) =>
                                setLines((p) =>
                                  p.map((x, i) =>
                                    i === idx
                                      ? {
                                          ...x,
                                          costCentreId: ccId,
                                          costCentreManual: Boolean(ccId),
                                          allocationsJson: ccId
                                            ? [
                                                {
                                                  costCentreId: ccId,
                                                  shareBasis:
                                                    "percent" as const,
                                                  percent: "100.00",
                                                  source: "user" as const,
                                                },
                                              ]
                                            : null,
                                        }
                                      : x,
                                  ),
                                )
                              }
                              postingDate={billDate}
                              allowClear
                              placeholder="Optional"
                              ariaLabel={`Row ${idx + 1} cost centre`}
                            />
                          </TableCell>
                        )}
                        <TableCell
                          data-pb-line-total=""
                          className="sticky right-[92px] z-20 min-w-[124px] w-[124px] border-e-0 bg-card px-3 py-2 text-right font-semibold tabular-nums group-hover:bg-grid-row-hover cd-grid-pinned-right-edge"
                        >
                          <Money value={lineTotal.toFixed(2)} tabular />
                        </TableCell>
                        <TableCell className="sticky right-0 z-20 min-w-[92px] w-[92px] bg-card px-2 py-2 group-hover:bg-grid-row-hover">
                          <div
                            data-pb-line-actions=""
                            className="flex items-center justify-end gap-0.5"
                          >
                            <Button
                              type="button"
                              variant="tertiary"
                              size="icon"
                              aria-label="Duplicate row"
                              onClick={() =>
                                setLines((p) => [
                                  ...p.slice(0, idx + 1),
                                  {
                                    ...line,
                                    key: `pb-dup-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                                  },
                                  ...p.slice(idx + 1),
                                ])
                              }
                            >
                              <CopyIcon
                                className="size-3.5"
                                aria-hidden="true"
                              />
                            </Button>
                            <Button
                              type="button"
                              variant="tertiary"
                              size="icon"
                              aria-label="Remove row"
                              disabled={lines.length <= 1}
                              onClick={() =>
                                setLines((p) => p.filter((_, i) => i !== idx))
                              }
                            >
                              <TrashIcon
                                className="size-3.5"
                                aria-hidden="true"
                              />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>

              <div className="flex items-center justify-between border-t border-grid-border px-4 py-2.5">
                <Button
                  type="button"
                  size="sm"
                  variant="tertiary"
                  onClick={addLine}
                >
                  <PlusIcon className="size-3.5" aria-hidden="true" />
                  Add line
                </Button>
                <span className="text-xs text-muted-foreground">
                  Shortcut: Ctrl+Enter to add line
                </span>
              </div>
            </CardContent>
          </Card>

          {/* Totals Summary Card */}
          <div className="grid gap-4 lg:grid-cols-12">
            <Card className="lg:col-span-7">
              <CardContent className="flex flex-col gap-3 p-4">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-foreground">
                    Accounting &amp; compliance summary
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="tertiary"
                    onClick={() => setActiveTab("compliance")}
                  >
                    Edit tax / TDS / ITC
                  </Button>
                </div>
                <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
                  <Badge variant="info-light">
                    ITC:{" "}
                    {ITC_OPTIONS.find((o) => o.value === defaultItc)?.label}
                  </Badge>
                  {isReverseCharge && (
                    <Badge variant="warning-light">Reverse Charge (RCM)</Badge>
                  )}
                  {tdsSection && (
                    <Badge variant="secondary">
                      TDS {tdsSection.split("_")[0]} @ {tdsRate}%
                    </Badge>
                  )}
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  shape="control"
                  className="self-start"
                  onClick={handleOpenJournalPreview}
                >
                  <BookOpenIcon className="size-3.5" aria-hidden="true" />
                  Preview double-entry journal
                </Button>
              </CardContent>
            </Card>

            <Card className="lg:col-span-5">
              <CardContent className="flex flex-col gap-2 p-4 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Subtotal</span>
                  <Money value={totals.grossTotal} tabular />
                </div>
                {safeDec(totals.discountTotal).gt(0) && (
                  <div className="flex justify-between text-success">
                    <span>Discounts</span>
                    <span>
                      −<Money value={totals.discountTotal} tabular />
                    </span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Taxable value</span>
                  <Money value={totals.taxableTotal} tabular />
                </div>
                {isInterstate ? (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">IGST</span>
                    <Money value={totals.igst} tabular />
                  </div>
                ) : (
                  <>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">CGST</span>
                      <Money value={totals.cgst} tabular />
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">SGST</span>
                      <Money value={totals.sgst} tabular />
                    </div>
                  </>
                )}
                {safeDec(totals.tdsAmount).gt(0) && (
                  <div className="flex justify-between text-destructive">
                    <span>Less: TDS</span>
                    <span>
                      −<Money value={totals.tdsAmount} tabular />
                    </span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Round off</span>
                  <Money value={totals.roundOff} tabular />
                </div>
                <div className="flex justify-between border-t border-grid-border pt-2 text-base font-semibold">
                  <span>Net payable</span>
                  <Money value={totals.netPayable} tabular />
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsPanel>

        <TabsPanel value="compliance" className="mt-4 flex flex-col gap-4">
          <Card>
            <CardHeader>
              <CardTitle>Tax, TDS, ITC &amp; document compliance</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 p-4 sm:grid-cols-2">
              <FormField label="Default GST ITC eligibility">
                <Select
                  value={defaultItc}
                  onValueChange={(val) => {
                    if (!val) return;
                    const next = val as ItcEligibilityKind;
                    setDefaultItc(next);
                    setLines((p) =>
                      p.map((l) => ({ ...l, itcEligibility: next })),
                    );
                  }}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ITC_OPTIONS.map((o) => (
                      <SelectItem key={o.value} value={o.value}>
                        {o.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>

              <FormField label="TDS section">
                <Select
                  value={tdsSection}
                  onValueChange={(val) => {
                    const code = val ?? "";
                    setTdsSection(code);
                    const hit = TDS_SECTIONS.find((s) => s.code === code);
                    setTdsRate(hit?.rate ?? "0");
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="None" />
                  </SelectTrigger>
                  <SelectContent>
                    {TDS_SECTIONS.map((s) => (
                      <SelectItem key={s.code || "none"} value={s.code}>
                        {s.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>

              <div className="flex items-center justify-between rounded-lg bg-surface-secondary px-3 py-2.5">
                <div className="flex flex-col">
                  <Label htmlFor="pb-rcm">Reverse Charge (RCM)</Label>
                  <span className="text-xs text-muted-foreground">
                    Recipient pays GST directly to the government
                  </span>
                </div>
                <Switch
                  id="pb-rcm"
                  checked={isReverseCharge}
                  onCheckedChange={setIsReverseCharge}
                />
              </div>

              <div className="flex items-center justify-between rounded-lg bg-surface-secondary px-3 py-2.5">
                <div className="flex flex-col">
                  <Label htmlFor="pb-tax-incl">Tax-inclusive rates</Label>
                  <span className="text-xs text-muted-foreground">
                    Line item rates already include GST
                  </span>
                </div>
                <Switch
                  id="pb-tax-incl"
                  checked={taxInclusive}
                  onCheckedChange={setTaxInclusive}
                />
              </div>

              <FormField label="E-Way Bill / Vehicle ref.">
                <Input
                  placeholder="Optional E-Way Bill or vehicle number"
                  value={ewayBillRef}
                  onChange={(e) => setEwayBillRef(e.target.value)}
                />
              </FormField>

              <FormField label="Payment terms">
                <div className="flex flex-col gap-2">
                  <Input
                    value={paymentTerms}
                    onChange={(e) => setPaymentTerms(e.target.value)}
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {PAYMENT_TERM_PRESETS.map((preset) => (
                      <Button
                        key={preset.label}
                        type="button"
                        size="sm"
                        variant="secondary"
                        shape="control"
                        onClick={() => {
                          setPaymentTerms(preset.label);
                          setCreditPeriodDays(preset.days);
                          setDueDate(addDaysIso(billDate, preset.days));
                        }}
                      >
                        {preset.label}
                      </Button>
                    ))}
                  </div>
                </div>
              </FormField>

              <div className="sm:col-span-2">
                <FormField label="Internal notes / narration">
                  <Textarea
                    rows={3}
                    placeholder="Notes visible on the voucher ledger and audit trail..."
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                  />
                </FormField>
              </div>
            </CardContent>
          </Card>
        </TabsPanel>
      </Tabs>

      {/* Books & Journal Preview Sheet */}
      <Sheet open={journalSheetOpen} onOpenChange={setJournalSheetOpen}>
        <SheetContent side="right" className="w-full sm:max-w-lg">
          <SheetHeader>
            <SheetTitle>Books &amp; Journal Preview</SheetTitle>
            <SheetDescription>
              Double-entry ledger impact computed through the Coridawn posting
              engine.
            </SheetDescription>
          </SheetHeader>
          <div className="mt-4 flex flex-col gap-3">
            {previewLoading && (
              <p className="text-sm text-muted-foreground">
                Computing preview…
              </p>
            )}
            {previewError && (
              <Alert variant="error">
                <AlertDescription>{previewError}</AlertDescription>
              </Alert>
            )}
            {previewData &&
              (() => {
                const totalDr = previewData.lines.reduce(
                  (acc, jl) => acc.plus(safeDec(jl.debit)),
                  new Decimal(0),
                );
                const totalCr = previewData.lines.reduce(
                  (acc, jl) => acc.plus(safeDec(jl.credit)),
                  new Decimal(0),
                );
                const isBalanced = totalDr.eq(totalCr);
                return (
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>
                        Debit: <Money value={totalDr.toFixed(2)} tabular />
                      </span>
                      <span>
                        Credit: <Money value={totalCr.toFixed(2)} tabular />
                      </span>
                      <Badge
                        variant={isBalanced ? "success-light" : "warning-light"}
                      >
                        {isBalanced ? "Balanced" : "Unbalanced"}
                      </Badge>
                    </div>
                    <Table borderless density="compact">
                      <TableHeader>
                        <TableRow>
                          <TableHead className="w-10 text-left text-xs text-muted-foreground/75 tabular-nums">
                            #
                          </TableHead>
                          <TableHead>Ledger</TableHead>
                          <TableHead className="text-right">Debit</TableHead>
                          <TableHead className="text-right">Credit</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {previewData.lines.map((jl, i) => {
                          const accName =
                            accounts.find((a) => a.id === jl.accountId)?.name ??
                            jl.accountId;
                          return (
                            <TableRow key={`${jl.accountId}-${i}`}>
                              <TableCell className="w-10 text-left text-xs text-muted-foreground/80 tabular-nums">
                                {i + 1}
                              </TableCell>
                              <TableCell className="text-xs">
                                {accName}
                              </TableCell>
                              <TableCell className="text-right text-xs tabular-nums">
                                {safeDec(jl.debit).gt(0) ? (
                                  <Money value={jl.debit} tabular />
                                ) : (
                                  "—"
                                )}
                              </TableCell>
                              <TableCell className="text-right text-xs tabular-nums">
                                {safeDec(jl.credit).gt(0) ? (
                                  <Money value={jl.credit} tabular />
                                ) : (
                                  "—"
                                )}
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </div>
                );
              })()}
          </div>
        </SheetContent>
      </Sheet>

      <div className="-mx-4 mt-2 sm:-mx-6 print:hidden">
        <VoucherStickyCommitBar
          itemCount={validLineCount}
          taxableAmount={totals.taxableTotal}
          taxAmount={totals.taxTotal}
          grandTotal={totals.netPayable}
          isSavingDraft={isPending}
          isPosting={isPending}
          showPostOptions={false}
          canPost={!isPending}
          primaryActionLabel={mode === "amend" ? "Post amendment" : "Post bill"}
          postTooltip="Post purchase bill to books"
          onSaveDraft={() => handleSaveOrPost("draft")}
          onPost={() => handleSaveOrPost("post")}
        />
      </div>
    </div>
  );
}
