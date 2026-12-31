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
import Decimal from "decimal.js";
import {
  computeLineDiscount,
  isStockTrackedItem,
  type DiscountType,
  type IsoDate,
} from "@coridawn/contracts";
import type {
  ProcurementAllocationEntry,
  PurchaseOrderDetail,
  PoStatus,
} from "@coridawn/services/procurement";
import {
  approvePurchaseOrderAction,
  closeOrCancelPurchaseOrderAction,
  savePurchaseOrderAction,
  type ProcurementMastersBundle,
} from "@/app/(shell)/purchases/actions";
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
  type CentrePickerNaState,
  type CentrePickerSuggestion,
} from "@/components/patterns/centre-picker";
import {
  autofillItemLine,
  autofillSupplierTerms,
  computePurchaseOrderTotals,
} from "@/lib/procurement/autofill";
import {
  suggestCpcForContext,
  suggestGodownForContext,
} from "@/lib/ai/smart-autofill";
import { useCompanyHref } from "@/lib/company-urls";
import { toIsoDateLocal } from "@coridawn/ui/components/patterns/date-field";
import { Alert, AlertDescription } from "@coridawn/ui/components/ui/alert";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@coridawn/ui/components/patterns";
import { FormField } from "@coridawn/ui/components/ui/field";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@coridawn/ui/components/ui/dialog";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";
import { CurrencyInput } from "@coridawn/ui/components/ui/currency-input";
import { DiscountField } from "@coridawn/ui/components/ui/discount-field";
import { Money } from "@coridawn/ui/components/ui/money";
import { PercentageInput } from "@coridawn/ui/components/ui/percent-text";
import { Quantity, QuantityInput } from "@coridawn/ui/components/ui/quantity";
import { DateField } from "@coridawn/ui/components/ui/date-field";
import { DateText } from "@coridawn/ui/components/ui/date-text";
import { Textarea } from "@coridawn/ui/components/ui/textarea";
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
import { EmptyState } from "@coridawn/ui/components/patterns/states";
import {
  ArrowLeftIcon,
  CheckIcon,
  CopyIcon,
  FileTextIcon,
  InfoIcon,
  PlusIcon,
  PrinterIcon,
  RefreshCwIcon,
  TrashIcon,
} from "@coridawn/ui/components/ui/icons";
import {
  ItemUnitSelect,
  LineMultiUnitHint,
} from "@/components/stock/item-unit-select";
import { PurchaseOrderPrint } from "@/components/print/purchase-order-print";

type LineState = {
  key: string;
  stockItemId: string;
  itemName: string;
  hsnSac: string;
  enteredUnitId?: string | null;
  unitSymbol: string;
  conversionFactor?: string;
  orderedQty: string;
  rate: string;
  discount: string;
  discountType?: DiscountType;
  discountValue?: string;
  freeQty?: string;
  gstRate: string;
  godownId: string;
  costCentreId: string | null;
  profitCentreId: string | null;
  allocationsJson: ProcurementAllocationEntry[] | null;
  costCentreOverride?: boolean;
  profitCentreAiFilled?: boolean;
  costCentreAiFilled?: boolean;
  profitCentreManual?: boolean;
  costCentreManual?: boolean;
  profitCentreSourceLabel?: string | null;
  pendingItemProfitCentreId?: string | null;
  autofilledFromMaster: boolean;
};

const PO_BADGE_MAP: Record<
  PoStatus,
  | "success-light"
  | "warning-light"
  | "info-light"
  | "destructive-light"
  | "secondary"
> = {
  draft: "secondary",
  pending_approval: "warning-light",
  approved: "info-light",
  partially_received: "warning-light",
  fully_received: "success-light",
  closed: "secondary",
  cancelled: "destructive-light",
};

const PAYMENT_TERM_PRESETS = [
  "Due on receipt",
  "Net 15 days",
  "Net 30 days",
  "Net 45 days",
  "50% Advance",
] as const;

const DRAFT_STORAGE_KEY = "indisoftpro:po:draft:v1";

function todayIso(): IsoDate {
  return toIsoDateLocal(new Date()) as IsoDate;
}

function emptyLine(
  godownId: string,
  profitCentreId: string | null = null,
): LineState {
  return {
    key: `po-line-${crypto.randomUUID()}`,
    stockItemId: "",
    itemName: "",
    hsnSac: "",
    unitSymbol: "Nos",
    orderedQty: "1",
    rate: "0.00",
    discount: "0.00",
    gstRate: "18.00",
    godownId,
    costCentreId: null,
    profitCentreId,
    allocationsJson: null,
    costCentreOverride: false,
    profitCentreAiFilled: false,
    costCentreAiFilled: false,
    autofilledFromMaster: false,
  };
}

export function PurchaseOrderEditor({
  masters,
  initialPo = null,
}: {
  masters: ProcurementMastersBundle;
  initialPo?: PurchaseOrderDetail | null;
}) {
  const router = useRouter();
  const hrefFor = useCompanyHref();
  const [isPending, startTransition] = useTransition();
  const submittingRef = useRef(false);
  const [activeTab, setActiveTab] = useState<string>("order");

  const [suppliersList, setSuppliersList] = useState<PartyOption[]>(() =>
    masters.suppliers.map((s) => ({
      id: s.id,
      name: s.name,
      partyType: "creditor",
      gstin: s.gstin,
      stateCode: s.stateCode,
      creditPeriodDays: s.creditPeriodDays,
    })),
  );
  const [itemsList, setItemsList] = useState<PickerStockItem[]>(
    masters.stockItems,
  );

  const isMultiGodown =
    masters.multiGodownEnabled ?? masters.godowns.length > 1;
  const singleGodownId = isMultiGodown
    ? ""
    : (masters.godowns.find((g) => g.allowDirectStock && g.isActive)?.id ?? "");

  const [supplierAccountId, setSupplierAccountId] = useState(
    initialPo?.supplierAccountId ?? "",
  );
  const [poDate, setPoDate] = useState<string>(initialPo?.poDate ?? todayIso());
  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState<string>(
    initialPo?.expectedDeliveryDate ?? "",
  );
  const [deliveryGodownId, setDeliveryGodownId] = useState<string>(
    initialPo?.deliveryGodownId ?? singleGodownId,
  );
  const [referenceNo, setReferenceNo] = useState(initialPo?.referenceNo ?? "");
  const [paymentTerms, setPaymentTerms] = useState(
    initialPo?.paymentTerms ?? "Net 30 days",
  );
  const [notes, setNotes] = useState(initialPo?.notes ?? "");
  const cpcContext = useCpcEntryContext(poDate);
  const [costCentreId, setCostCentreId] = useState<string | null>(
    initialPo?.costCentreId ?? null,
  );
  const [profitCentreId, setProfitCentreId] = useState<string | null>(
    initialPo?.profitCentreId ?? null,
  );
  const userTouchedCcRef = useRef(Boolean(initialPo?.costCentreId));
  const userTouchedPcRef = useRef(Boolean(initialPo?.profitCentreId));
  const userTouchedGodownRef = useRef(Boolean(initialPo?.deliveryGodownId));
  const [aiCcFilled, setAiCcFilled] = useState(false);
  const [aiPcFilled, setAiPcFilled] = useState(false);
  const [aiGodownFilled, setAiGodownFilled] = useState(false);

  const [lines, setLines] = useState<LineState[]>(
    initialPo?.lines.length
      ? initialPo.lines.map((l) => ({
          key: l.id,
          stockItemId: l.stockItemId ?? "",
          itemName: l.itemName,
          hsnSac: l.hsnSac ?? "",
          enteredUnitId: l.enteredUnitId ?? null,
          unitSymbol: l.enteredUnitSymbol ?? l.unitSymbol ?? "Nos",
          conversionFactor: l.conversionFactor ?? "1.000000",
          orderedQty: l.enteredQty ?? l.orderedQty,
          rate: l.ratePerEnteredUnit ?? l.rate,
          discount: l.discount,
          discountType: l.discountType ?? "flat",
          discountValue: l.discountValue ?? l.discount ?? "0",
          freeQty: l.freeQty ?? "0",
          gstRate: l.gstRate,
          godownId: l.godownId ?? "",
          costCentreId: l.costCentreId ?? null,
          profitCentreId: l.profitCentreId ?? null,
          allocationsJson: l.allocationsJson ?? null,
          costCentreOverride: Boolean(l.costCentreId),
          profitCentreAiFilled: false,
          costCentreAiFilled: false,
          autofilledFromMaster: false,
        }))
      : [emptyLine(singleGodownId)],
  );

  const [isDirty, setIsDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelMode, setCancelMode] = useState<"cancel" | "close">("cancel");

  const isLockedForEdit =
    initialPo !== null &&
    ["partially_received", "fully_received", "closed", "cancelled"].includes(
      initialPo.status,
    );

  // Restore draft from sessionStorage for new POs
  useEffect(() => {
    if (initialPo || typeof window === "undefined") return;
    try {
      const raw = window.sessionStorage.getItem(DRAFT_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<{
        supplierAccountId: string;
        poDate: string;
        expectedDeliveryDate: string;
        deliveryGodownId: string;
        referenceNo: string;
        paymentTerms: string;
        notes: string;
        lines: LineState[];
      }>;
      if (parsed.supplierAccountId)
        setSupplierAccountId(parsed.supplierAccountId);
      if (parsed.poDate) setPoDate(parsed.poDate);
      if (parsed.expectedDeliveryDate)
        setExpectedDeliveryDate(parsed.expectedDeliveryDate);
      if (parsed.deliveryGodownId) setDeliveryGodownId(parsed.deliveryGodownId);
      if (parsed.referenceNo) setReferenceNo(parsed.referenceNo);
      if (parsed.paymentTerms) setPaymentTerms(parsed.paymentTerms);
      if (parsed.notes) setNotes(parsed.notes);
      if (Array.isArray(parsed.lines) && parsed.lines.length > 0) {
        setLines(
          parsed.lines.map((l) => ({
            ...l,
            costCentreId: l.costCentreId ?? null,
            profitCentreId: l.profitCentreId ?? null,
            allocationsJson: l.allocationsJson ?? null,
            costCentreOverride: Boolean(l.costCentreOverride),
          })),
        );
      }
    } catch {
      // Ignore malformed draft
    }
  }, [initialPo]);

  // Autosave draft for new POs when dirty
  useEffect(() => {
    if (initialPo || !isDirty || typeof window === "undefined") return;
    const timer = window.setTimeout(() => {
      try {
        window.sessionStorage.setItem(
          DRAFT_STORAGE_KEY,
          JSON.stringify({
            supplierAccountId,
            poDate,
            expectedDeliveryDate,
            deliveryGodownId,
            referenceNo,
            paymentTerms,
            notes,
            lines,
          }),
        );
      } catch {
        // Ignore storage quota errors
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [
    initialPo,
    isDirty,
    supplierAccountId,
    poDate,
    expectedDeliveryDate,
    deliveryGodownId,
    referenceNo,
    paymentTerms,
    notes,
    lines,
  ]);

  // Unsaved-changes guard
  useEffect(() => {
    if (!isDirty || isLockedForEdit) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isDirty, isLockedForEdit]);

  const selectedSupplier = useMemo(
    () => suppliersList.find((s) => s.id === supplierAccountId) ?? null,
    [suppliersList, supplierAccountId],
  );

  const selectedDeliveryGodown = useMemo(
    () => masters.godowns.find((g) => g.id === deliveryGodownId) ?? null,
    [masters.godowns, deliveryGodownId],
  );

  const primaryPoStockItem = useMemo(() => {
    const firstWithItem = lines.find((l) => Boolean(l.stockItemId));
    return firstWithItem?.stockItemId
      ? (masters.stockItems.find((i) => i.id === firstWithItem.stockItemId) ??
          null)
      : null;
  }, [lines, masters.stockItems]);

  const poGodownSuggestion = useMemo(
    () =>
      suggestGodownForContext({
        godowns: masters.godowns,
        stockItem: primaryPoStockItem,
        party: selectedSupplier,
      }),
    [masters.godowns, primaryPoStockItem, selectedSupplier],
  );

  const poCpcSuggestion = useMemo(() => {
    if (!cpcContext?.enabled) {
      return { costCentre: null, profitCentre: null };
    }
    return suggestCpcForContext({
      flowType: "purchase",
      postingDate: poDate,
      costCentres: cpcContext.costCentres,
      profitCentres: cpcContext.profitCentres,
      selectedCostCentreId: costCentreId,
      party: selectedSupplier,
      godown: selectedDeliveryGodown,
      stockItem: primaryPoStockItem,
      companyDefaultProfitCentreId:
        cpcContext.settings?.defaultProfitCentreId ?? null,
    });
  }, [
    cpcContext,
    poDate,
    costCentreId,
    selectedSupplier,
    selectedDeliveryGodown,
    primaryPoStockItem,
  ]);

  useEffect(() => {
    if (isLockedForEdit) return;
    if (
      !userTouchedGodownRef.current &&
      poGodownSuggestion &&
      poGodownSuggestion.id !== deliveryGodownId &&
      (!deliveryGodownId || aiGodownFilled)
    ) {
      setDeliveryGodownId(poGodownSuggestion.id);
      setAiGodownFilled(true);
    }
  }, [isLockedForEdit, poGodownSuggestion, deliveryGodownId, aiGodownFilled]);

  useEffect(() => {
    if (isLockedForEdit || !cpcContext?.enabled) return;
    if (
      !userTouchedPcRef.current &&
      poCpcSuggestion.profitCentre &&
      poCpcSuggestion.profitCentre.id !== profitCentreId &&
      (!profitCentreId || aiPcFilled)
    ) {
      setProfitCentreId(poCpcSuggestion.profitCentre.id);
      setAiPcFilled(true);
    }
    if (
      !userTouchedCcRef.current &&
      poCpcSuggestion.costCentre &&
      poCpcSuggestion.costCentre.id !== costCentreId &&
      (!costCentreId || aiCcFilled)
    ) {
      setCostCentreId(poCpcSuggestion.costCentre.id);
      setAiCcFilled(true);
    }
  }, [
    isLockedForEdit,
    cpcContext?.enabled,
    poCpcSuggestion,
    profitCentreId,
    costCentreId,
    aiPcFilled,
    aiCcFilled,
  ]);

  const supplierTaxInfo = useMemo(
    () =>
      autofillSupplierTerms(selectedSupplier, masters.companyStateCode, poDate),
    [selectedSupplier, masters.companyStateCode, poDate],
  );

  const totals = useMemo(
    () => computePurchaseOrderTotals(lines, supplierTaxInfo.isInterstate),
    [lines, supplierTaxInfo.isInterstate],
  );

  const requiresApproval = useMemo(() => {
    if (!masters.settings.poApprovalEnabled) return false;
    try {
      return new Decimal(totals.grandTotal || "0").gte(
        new Decimal(masters.settings.poApprovalThreshold || "0"),
      );
    } catch {
      return false;
    }
  }, [
    masters.settings.poApprovalEnabled,
    masters.settings.poApprovalThreshold,
    totals.grandTotal,
  ]);

  const addLine = useCallback(() => {
    setIsDirty(true);
    setLines((prev) => [
      ...prev,
      emptyLine(
        deliveryGodownId,
        userTouchedPcRef.current ? profitCentreId || null : null,
      ),
    ]);
  }, [deliveryGodownId, profitCentreId]);

  const duplicateLine = useCallback((idx: number) => {
    setIsDirty(true);
    setLines((prev) => {
      const src = prev[idx];
      if (!src) return prev;
      const copy: LineState = { ...src, key: `po-line-${crypto.randomUUID()}` };
      return [...prev.slice(0, idx + 1), copy, ...prev.slice(idx + 1)];
    });
  }, []);

  const handleSelectSupplier = (nextId: string, party: PartyOption | null) => {
    setIsDirty(true);
    setSupplierAccountId(nextId);
    if (!party) return;
    const auto = autofillSupplierTerms(party, masters.companyStateCode, poDate);
    if (auto.paymentTerms) {
      setPaymentTerms(auto.paymentTerms);
    }
    if (!expectedDeliveryDate && auto.suggestedExpectedDeliveryDate) {
      setExpectedDeliveryDate(auto.suggestedExpectedDeliveryDate);
    }
    if (!cpcContext?.enabled) return;
    const fullSupplier = masters.suppliers.find((s) => s.id === nextId) ?? null;
    const supplierPcDefault: string | null =
      fullSupplier?.defaultProfitCentreId ??
      fullSupplier?.groupDefaultProfitCentreId ??
      null;
    const supplierCcDefault: string | null =
      fullSupplier?.defaultCostCentreId ??
      fullSupplier?.groupDefaultCostCentreId ??
      null;
    if (supplierPcDefault && !userTouchedPcRef.current) {
      setProfitCentreId(supplierPcDefault);
      setAiPcFilled(false);
    }
    if (supplierCcDefault && !userTouchedCcRef.current) {
      setCostCentreId(supplierCcDefault);
      setAiCcFilled(false);
    }
    // Bidirectional item -> supplier CPC update for untouched lines
    setLines((prev) =>
      prev.map((l) => {
        const fullItem = l.stockItemId
          ? (masters.stockItems.find((x) => x.id === l.stockItemId) ?? null)
          : null;
        const isStock =
          !fullItem || !fullItem.itemType || fullItem.itemType === "stock";
        const lineGodown =
          masters.godowns.find(
            (g) => g.id === (l.godownId || deliveryGodownId),
          ) ?? null;
        const sug = suggestCpcForContext({
          flowType: "purchase-order",
          postingDate: poDate,
          costCentres: cpcContext.costCentres,
          profitCentres: cpcContext.profitCentres,
          party: fullSupplier ?? party,
          godown: lineGodown,
          stockItem: fullItem,
          lineDescription: l.itemName,
          documentDefaultProfitCentreId:
            supplierPcDefault ?? profitCentreId ?? null,
          documentDefaultCostCentreId:
            supplierCcDefault ?? costCentreId ?? null,
          companyDefaultProfitCentreId:
            cpcContext.settings?.defaultProfitCentreId ?? null,
        });
        return {
          ...l,
          ...(!l.profitCentreManual && sug.profitCentre?.id
            ? {
                profitCentreId: sug.profitCentre.id,
                profitCentreAiFilled:
                  sug.profitCentre.confidenceLabel !== "Rule",
                profitCentreSourceLabel: sug.profitCentre.reason ?? null,
              }
            : {}),
          ...(!isStock && !l.costCentreManual && sug.costCentre?.id
            ? {
                costCentreId: sug.costCentre.id,
                costCentreAiFilled: sug.costCentre.confidenceLabel !== "Rule",
              }
            : {}),
        };
      }),
    );
  };

  const handleSelectItem = (
    idx: number,
    _itemId: string,
    item: PickerStockItem | null,
  ) => {
    if (!item) return;
    setIsDirty(true);
    const currentLine = lines[idx];
    const filled = autofillItemLine(
      item,
      "purchase",
      currentLine?.rate ?? "0.00",
    );
    const fullItem = masters.stockItems.find((i) => i.id === item.id) ?? item;
    const lineGodown =
      masters.godowns.find(
        (g) => g.id === (currentLine?.godownId || deliveryGodownId),
      ) ?? selectedDeliveryGodown;
    const explicitHeaderCcId = userTouchedCcRef.current ? costCentreId : null;
    const explicitHeaderPcId = userTouchedPcRef.current ? profitCentreId : null;
    const lineSug = cpcContext?.enabled
      ? suggestCpcForContext({
          flowType: "purchase",
          postingDate: poDate,
          costCentres: cpcContext.costCentres,
          profitCentres: cpcContext.profitCentres,
          selectedCostCentreId: currentLine?.costCentreId ?? null,
          party: selectedSupplier,
          godown: lineGodown,
          stockItem: fullItem,
          lineDescription: filled.itemName,
          documentDefaultCostCentreId: explicitHeaderCcId,
          documentDefaultProfitCentreId: explicitHeaderPcId,
          companyDefaultProfitCentreId:
            cpcContext.settings?.defaultProfitCentreId ?? null,
        })
      : null;

    setLines((prev) =>
      prev.map((l, i) => {
        if (i !== idx) return l;
        const derivedPc = lineSug?.profitCentre ?? null;
        let nextProfitCentreId = l.profitCentreId;
        let nextPcAiFilled = Boolean(l.profitCentreAiFilled);
        let nextPcSourceLabel = l.profitCentreSourceLabel ?? null;
        let nextPendingPcId: string | null = null;

        if (!l.profitCentreManual) {
          nextProfitCentreId = derivedPc?.id ?? null;
          nextPcAiFilled = Boolean(
            derivedPc && derivedPc.confidenceLabel !== "Rule",
          );
          nextPcSourceLabel = derivedPc?.reason ?? null;
          nextPendingPcId = null;
        } else if (derivedPc?.id && derivedPc.id !== l.profitCentreId) {
          nextPendingPcId = derivedPc.id;
        }

        const isInventoryTracked =
          !fullItem.itemType || fullItem.itemType === "stock";
        let nextCostCentreId = l.costCentreId;
        let nextAllocs = l.allocationsJson;
        let nextCcAiFilled = l.costCentreAiFilled;
        let nextOverride = l.costCentreOverride;

        if (!isInventoryTracked && !l.costCentreManual) {
          if (lineSug?.costCentre) {
            nextCostCentreId = lineSug.costCentre.id;
            nextCcAiFilled = lineSug.costCentre.confidenceLabel !== "Rule";
            nextAllocs = [
              {
                costCentreId: lineSug.costCentre.id,
                costCentreName: lineSug.costCentre.name,
                percent: "100.00",
                shareBasis: "derived",
              },
            ];
          } else {
            nextCostCentreId = null;
            nextCcAiFilled = false;
            nextAllocs = null;
          }
        } else if (isInventoryTracked && !l.costCentreOverride) {
          nextCostCentreId = null;
          nextAllocs = null;
          nextCcAiFilled = false;
          nextOverride = false;
        }

        return {
          ...l,
          stockItemId: filled.stockItemId,
          itemName: filled.itemName,
          hsnSac: filled.hsnSac,
          enteredUnitId: filled.unitId,
          unitSymbol: filled.unitSymbol,
          conversionFactor: filled.conversionFactor,
          rate: filled.rate,
          gstRate: filled.gstRate,
          profitCentreId: nextProfitCentreId,
          profitCentreAiFilled: nextPcAiFilled,
          profitCentreSourceLabel: nextPcSourceLabel,
          pendingItemProfitCentreId: nextPendingPcId,
          costCentreId: nextCostCentreId,
          allocationsJson: nextAllocs,
          costCentreAiFilled: nextCcAiFilled,
          costCentreOverride: nextOverride,
          autofilledFromMaster: filled.autofilledFields.length > 0,
        };
      }),
    );
  };

  const handleResetLineToMaster = (idx: number) => {
    const line = lines[idx];
    if (!line?.stockItemId) return;
    const item = itemsList.find((it) => it.id === line.stockItemId);
    if (!item) return;
    handleSelectItem(idx, item.id, item);
  };

  const validLines = useMemo(
    () => lines.filter((l) => l.itemName.trim().length > 0),
    [lines],
  );

  const disabledSubmitReason = useMemo(() => {
    if (!supplierAccountId) return "Choose a supplier to continue.";
    if (!poDate) return "Enter a valid PO date.";
    if (expectedDeliveryDate && expectedDeliveryDate < poDate) {
      return "Expected delivery date cannot be before PO date.";
    }
    if (validLines.length === 0) return "Add at least one item line.";
    for (const l of validLines) {
      const lineItem = l.stockItemId
        ? itemsList.find((it) => it.id === l.stockItemId)
        : null;
      const requiresGodown = !lineItem || isStockTrackedItem(lineItem.itemType);
      if (
        isMultiGodown &&
        requiresGodown &&
        !(l.godownId || deliveryGodownId)
      ) {
        return `Select a delivery godown for ${l.itemName} to continue.`;
      }
      let qty: Decimal;
      try {
        qty = new Decimal(l.orderedQty || "0");
      } catch {
        return `Enter a valid quantity for ${l.itemName}.`;
      }
      if (qty.lte(0))
        return `Quantity must be greater than zero for ${l.itemName}.`;
    }
    return null;
  }, [
    supplierAccountId,
    poDate,
    expectedDeliveryDate,
    validLines,
    itemsList,
    isMultiGodown,
    deliveryGodownId,
  ]);

  const submitPo = (submitForApproval: boolean) => {
    if (submittingRef.current || isPending) return;
    setError(null);
    if (disabledSubmitReason) {
      setError(disabledSubmitReason);
      return;
    }
    submittingRef.current = true;
    startTransition(async () => {
      try {
        const res = await savePurchaseOrderAction(
          {
            poDate: poDate as IsoDate,
            expectedDeliveryDate: expectedDeliveryDate
              ? (expectedDeliveryDate as IsoDate)
              : null,
            supplierAccountId,
            deliveryGodownId: deliveryGodownId || null,
            referenceNo: referenceNo.trim() || null,
            paymentTerms: paymentTerms.trim() || null,
            notes: notes.trim() || null,
            costCentreId: costCentreId || null,
            profitCentreId: profitCentreId || null,
            submitForApproval,
            lines: validLines.map((l) => ({
              stockItemId: l.stockItemId || null,
              itemName: l.itemName,
              hsnSac: l.hsnSac || null,
              enteredUnitId: l.enteredUnitId ?? null,
              enteredUnitSymbol: l.unitSymbol || null,
              conversionFactor: l.conversionFactor ?? null,
              unitSymbol: l.unitSymbol || null,
              orderedQty: l.orderedQty,
              rate: l.rate,
              discount: l.discount || "0.00",
              discountType: l.discountType ?? "flat",
              discountValue: l.discountValue ?? l.discount ?? "0",
              freeQty: l.freeQty ?? "0",
              gstRate: l.gstRate,
              godownId: l.godownId || deliveryGodownId || null,
              costCentreId: l.costCentreId ?? null,
              profitCentreId: l.profitCentreId ?? null,
              allocationsJson: l.allocationsJson ?? null,
            })),
          },
          initialPo?.id,
        );
        if (!res.ok) {
          setError(res.error);
          return;
        }
        setIsDirty(false);
        if (typeof window !== "undefined") {
          window.sessionStorage.removeItem(DRAFT_STORAGE_KEY);
        }
        router.push(hrefFor(`/purchases/orders/${res.data.id}`));
        router.refresh();
      } finally {
        submittingRef.current = false;
      }
    });
  };

  const handleApprove = () => {
    if (!initialPo || isPending) return;
    setError(null);
    startTransition(async () => {
      const res = await approvePurchaseOrderAction(initialPo.id);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      router.refresh();
    });
  };

  const handleConfirmCloseOrCancel = () => {
    if (!initialPo || isPending) return;
    setError(null);
    startTransition(async () => {
      const res = await closeOrCancelPurchaseOrderAction(
        initialPo.id,
        cancelMode,
        cancelReason || undefined,
      );
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setCancelDialogOpen(false);
      router.refresh();
    });
  };

  const showGodownColumn = isMultiGodown || masters.godowns.length > 1;
  const showPcPicker =
    Boolean(cpcContext?.enabled) &&
    cpcContext?.settings?.trackProfitCentres !== false;
  const showCcPicker =
    Boolean(cpcContext?.enabled) &&
    cpcContext?.settings?.trackCostCentres !== false;

  const linkedDocsCount = initialPo
    ? initialPo.linkedGrns.length + initialPo.linkedBills.length
    : 0;
  const hasTermsMeta = Boolean(
    referenceNo.trim() || notes.trim() || costCentreId || profitCentreId,
  );

  return (
    <div
      className="flex flex-col gap-4 pb-6"
      onKeyDown={(e) => {
        if (!isLockedForEdit && (e.ctrlKey || e.metaKey) && e.key === "Enter") {
          e.preventDefault();
          addLine();
        }
      }}
    >
      {/* Top action bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            size="sm"
            variant="tertiary"
            render={<Link href={hrefFor("/purchases/orders")} />}
          >
            <ArrowLeftIcon aria-hidden="true" />
            All POs
          </Button>
          {initialPo ? (
            <div className="flex items-center gap-2">
              <h1 className="text-base font-semibold tracking-tight text-foreground">
                {initialPo.poNumber}
              </h1>
              <Badge variant={PO_BADGE_MAP[initialPo.status]}>
                {initialPo.status.replace(/_/g, " ")}
              </Badge>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <h1 className="text-base font-semibold tracking-tight text-foreground">
                New purchase order
              </h1>
              <Badge variant="secondary">Draft</Badge>
            </div>
          )}
          {selectedSupplier && (
            <Badge
              variant={
                supplierTaxInfo.isInterstate ? "warning-light" : "info-light"
              }
            >
              {supplierTaxInfo.isInterstate
                ? "Interstate · IGST"
                : "Intrastate · CGST + SGST"}
            </Badge>
          )}
          {masters.settings.poApprovalEnabled && (
            <Badge variant={requiresApproval ? "warning-light" : "secondary"}>
              {requiresApproval ? "Needs approval" : "Below approval threshold"}
            </Badge>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
          {initialPo && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => window.print()}
            >
              <PrinterIcon aria-hidden="true" />
              Print
            </Button>
          )}
          {initialPo &&
            (initialPo.status === "draft" ||
              initialPo.status === "pending_approval") && (
              <Button size="sm" onClick={handleApprove} disabled={isPending}>
                <CheckIcon aria-hidden="true" />
                Approve PO
              </Button>
            )}
          {initialPo &&
            (initialPo.status === "approved" ||
              initialPo.status === "partially_received") && (
              <Button
                size="sm"
                data-primary-cta=""
                render={
                  <Link
                    href={hrefFor(`/purchases/grn/new?poId=${initialPo.id}`)}
                  />
                }
              >
                Receive GRN
              </Button>
            )}
          {initialPo &&
            ["approved", "partially_received", "fully_received"].includes(
              initialPo.status,
            ) && (
              <Button
                size="sm"
                variant="secondary"
                render={
                  <Link
                    href={hrefFor(`/purchases/bills/new?poId=${initialPo.id}`)}
                  />
                }
              >
                Create Purchase Bill
              </Button>
            )}
          {initialPo &&
            initialPo.status !== "cancelled" &&
            initialPo.status !== "closed" && (
              <>
                {initialPo.status === "partially_received" && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setCancelMode("close");
                      setCancelDialogOpen(true);
                    }}
                  >
                    Close PO
                  </Button>
                )}
                {(initialPo.status === "draft" ||
                  initialPo.status === "pending_approval" ||
                  initialPo.status === "approved") && (
                  <Button
                    size="sm"
                    variant="primary"
                    tone="critical"
                    onClick={() => {
                      setCancelMode("cancel");
                      setCancelDialogOpen(true);
                    }}
                  >
                    Cancel PO
                  </Button>
                )}
              </>
            )}
        </div>
      </div>

      {error && (
        <Alert variant="error">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {/* Clean Tabbed Workspace */}
      <Tabs
        value={activeTab}
        onValueChange={(next) => setActiveTab(String(next))}
        className="gap-4"
      >
        <div className="border-b border-border print:hidden">
          <TabsList variant="underline" className="gap-2 py-0">
            <TabsTab value="order">
              Order &amp; items ({validLines.length})
            </TabsTab>
            <TabsTab value="terms">
              Terms, notes &amp; defaults
              {hasTermsMeta ? " ·" : ""}
            </TabsTab>
            {initialPo && (
              <TabsTab value="linked">Linked docs ({linkedDocsCount})</TabsTab>
            )}
          </TabsList>
        </div>

        {/* ── TAB 1: Order & Line Items ── */}
        <TabsPanel value="order" className="flex flex-col gap-4">
          {/* Focused Supplier & Schedule Card */}
          <Card>
            <CardContent className="grid grid-cols-1 gap-4 pt-5 md:grid-cols-12">
              <div className="flex flex-col gap-1.5 md:col-span-5">
                <Label htmlFor="po-supplier" className="text-xs font-medium">
                  Supplier *
                </Label>
                <PartyPicker
                  id="po-supplier"
                  kind="supplier"
                  parties={suppliersList}
                  value={supplierAccountId}
                  companyStateCode={masters.companyStateCode}
                  onValueChange={handleSelectSupplier}
                  onPartyCreated={(created) =>
                    setSuppliersList((prev) =>
                      prev.some((p) => p.id === created.id)
                        ? prev
                        : [created, ...prev],
                    )
                  }
                  placeholder="Select or add supplier…"
                  disabled={isLockedForEdit}
                />
                <span className="text-xs text-muted-foreground">
                  {selectedSupplier?.gstin
                    ? `GSTIN ${selectedSupplier.gstin} · sets ${supplierTaxInfo.isInterstate ? "IGST" : "CGST + SGST"} automatically`
                    : "Determines GST tax type (IGST vs CGST + SGST) and default payment terms."}
                </span>
              </div>

              <div className="flex flex-col gap-1.5 md:col-span-2">
                <Label htmlFor="po-date" className="text-xs font-medium">
                  PO date *
                </Label>
                <DateField
                  id="po-date"
                  required
                  value={poDate}
                  onChange={(val) => {
                    setIsDirty(true);
                    setPoDate(val);
                  }}
                  disabled={isLockedForEdit}
                />
                <span className="text-xs text-muted-foreground">
                  Order issue date
                </span>
              </div>

              <div className="flex flex-col gap-1.5 md:col-span-2">
                <Label
                  htmlFor="po-expected-date"
                  className="text-xs font-medium"
                >
                  Expected delivery
                </Label>
                <DateField
                  id="po-expected-date"
                  value={expectedDeliveryDate}
                  min={poDate}
                  onChange={(val) => {
                    setIsDirty(true);
                    setExpectedDeliveryDate(val);
                  }}
                  invalid={Boolean(
                    expectedDeliveryDate && expectedDeliveryDate < poDate,
                  )}
                  disabled={isLockedForEdit}
                />
                <span className="text-xs text-muted-foreground">
                  Tracks overdue POs
                </span>
              </div>

              <div className="flex flex-col gap-1.5 md:col-span-3">
                <Label htmlFor="po-godown" className="text-xs font-medium">
                  Default receiving godown {isMultiGodown ? "*" : ""}
                </Label>
                <GodownPicker
                  id="po-godown"
                  godowns={masters.godowns}
                  value={deliveryGodownId}
                  aiSuggested={aiGodownFilled}
                  suggested={
                    poGodownSuggestion
                      ? {
                          id: poGodownSuggestion.id,
                          confidenceLabel: poGodownSuggestion.confidenceLabel,
                          reason: poGodownSuggestion.reason,
                        }
                      : null
                  }
                  onValueChange={(id) => {
                    userTouchedGodownRef.current = true;
                    setAiGodownFilled(false);
                    setIsDirty(true);
                    const prev = deliveryGodownId;
                    setDeliveryGodownId(id);
                    setLines((curr) =>
                      curr.map((l) =>
                        !l.godownId || l.godownId === prev
                          ? { ...l, godownId: id }
                          : l,
                      ),
                    );
                  }}
                  placeholder="Select godown"
                  allowClear={!isMultiGodown}
                  disabled={isLockedForEdit}
                />
                <span className="text-xs text-muted-foreground">
                  Pre-fills receiving warehouse on lines &amp; GRN
                </span>
              </div>
            </CardContent>
          </Card>

          {/* Horizontal-Scrollable Line Items Spreadsheet Table */}
          <Card className="overflow-hidden">
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-3">
              <div className="flex flex-col gap-0.5">
                <CardTitle>Order line items</CardTitle>
                <span className="text-xs text-muted-foreground">
                  Edit HSN/SAC, Qty/Unit, Discount, GST
                  {showGodownColumn ? ", Godown" : ""}
                  {showPcPicker || showCcPicker
                    ? " & Cost/Profit Centres"
                    : ""}{" "}
                  inline per row — scroll horizontally to see all columns.
                </span>
              </div>
              {!isLockedForEdit && (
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
              )}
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
                      className="min-w-36 text-right"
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
                      className="min-w-26 text-right"
                    >
                      Tax (₹)
                    </TableHead>
                    {showGodownColumn && (
                      <TableHead dataType="reference" className="min-w-44">
                        Godown
                      </TableHead>
                    )}
                    {showPcPicker && (
                      <TableHead dataType="reference" className="min-w-44">
                        Profit centre
                      </TableHead>
                    )}
                    {showCcPicker && (
                      <TableHead dataType="reference" className="min-w-44">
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
                    let qty = new Decimal(0);
                    let rate = new Decimal(0);
                    let disc = new Decimal(0);
                    let gst = new Decimal(0);
                    try {
                      qty = new Decimal(line.orderedQty || "0");
                      rate = new Decimal(line.rate || "0");
                      disc = new Decimal(line.discount || "0");
                      gst = new Decimal(line.gstRate || "0");
                    } catch {
                      // keep 0 on partial numeric typing
                    }
                    const taxable = Decimal.max(0, qty.times(rate).minus(disc));
                    const taxAmt = taxable.times(gst).div(100);
                    const total = taxable.plus(taxAmt);

                    const lineStockItem = line.stockItemId
                      ? (masters.stockItems.find(
                          (i) => i.id === line.stockItemId,
                        ) ??
                        itemsList.find((i) => i.id === line.stockItemId) ??
                        null)
                      : null;
                    const lineGodown =
                      masters.godowns.find(
                        (g) => g.id === (line.godownId || deliveryGodownId),
                      ) ?? selectedDeliveryGodown;
                    const lineCpcSug = cpcContext?.enabled
                      ? suggestCpcForContext({
                          flowType: "purchase",
                          postingDate: poDate,
                          costCentres: cpcContext.costCentres,
                          profitCentres: cpcContext.profitCentres,
                          selectedCostCentreId: line.costCentreId,
                          party: selectedSupplier,
                          godown: lineGodown,
                          stockItem: lineStockItem,
                          lineDescription: line.itemName || null,
                          documentDefaultCostCentreId: userTouchedCcRef.current
                            ? costCentreId
                            : null,
                          documentDefaultProfitCentreId:
                            userTouchedPcRef.current ? profitCentreId : null,
                          companyDefaultProfitCentreId:
                            cpcContext.settings?.defaultProfitCentreId ?? null,
                        })
                      : null;

                    const pcSuggestions: CentrePickerSuggestion[] = [];
                    if (lineCpcSug?.profitCentre) {
                      pcSuggestions.push({
                        id: lineCpcSug.profitCentre.id,
                        confidenceLabel:
                          lineCpcSug.profitCentre.confidenceLabel,
                        reason: lineCpcSug.profitCentre.reason,
                      });
                    }
                    if (
                      userTouchedPcRef.current &&
                      profitCentreId &&
                      !pcSuggestions.some((s) => s.id === profitCentreId)
                    ) {
                      pcSuggestions.push({
                        id: profitCentreId,
                        confidenceLabel: "Rule",
                        reason: "From header default",
                      });
                    }

                    const ccSuggestions: CentrePickerSuggestion[] = [];
                    if (lineCpcSug?.costCentre) {
                      ccSuggestions.push({
                        id: lineCpcSug.costCentre.id,
                        confidenceLabel: lineCpcSug.costCentre.confidenceLabel,
                        reason: lineCpcSug.costCentre.reason,
                      });
                    }
                    if (
                      userTouchedCcRef.current &&
                      costCentreId &&
                      lineStockItem?.itemType === "service" &&
                      !ccSuggestions.some((s) => s.id === costCentreId)
                    ) {
                      ccSuggestions.push({
                        id: costCentreId,
                        confidenceLabel: "Rule",
                        reason: "From header default",
                      });
                    }

                    const isInventoryLine = Boolean(
                      lineStockItem &&
                      (!lineStockItem.itemType ||
                        lineStockItem.itemType === "stock"),
                    );
                    const ccNaState: CentrePickerNaState | null =
                      !line.costCentreId &&
                      !line.costCentreOverride &&
                      isInventoryLine &&
                      lineCpcSug?.recommendedCostCentreNa
                        ? {
                            isNa: true,
                            label: "N/A (Resale Stock)",
                            reason:
                              lineCpcSug.naReason ??
                              "Inventory purchases for resale are excluded from Cost Centres by default",
                            onAllowOverride: !isLockedForEdit
                              ? () => {
                                  setIsDirty(true);
                                  setLines((p) =>
                                    p.map((x, i) =>
                                      i === idx
                                        ? { ...x, costCentreOverride: true }
                                        : x,
                                    ),
                                  );
                                }
                              : undefined,
                          }
                        : null;

                    const pendingPcName = line.pendingItemProfitCentreId
                      ? (cpcContext?.profitCentres.find(
                          (p) => p.id === line.pendingItemProfitCentreId,
                        )?.name ?? null)
                      : null;

                    return (
                      <TableRow
                        key={line.key}
                        data-po-line-row=""
                        className="group"
                      >
                        <TableCell className="text-center text-xs tabular-nums text-muted-foreground">
                          {idx + 1}
                        </TableCell>

                        <TableCell className="overflow-visible px-2 py-2">
                          <div className="flex flex-col gap-1">
                            <ItemPicker
                              id={`po-item-${idx}`}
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
                              placeholder={
                                line.itemName || "Select or add item…"
                              }
                              disabled={isLockedForEdit}
                            />
                            {(line.autofilledFromMaster ||
                              (line.pendingItemProfitCentreId &&
                                pendingPcName)) && (
                              <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                                {line.autofilledFromMaster && (
                                  <span>Autofilled from master</span>
                                )}
                                {line.pendingItemProfitCentreId &&
                                  pendingPcName && (
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="tertiary"
                                      className="h-auto px-1 py-0 text-xs text-ai"
                                      onClick={() => {
                                        setIsDirty(true);
                                        setLines((p) =>
                                          p.map((x, i) =>
                                            i === idx
                                              ? {
                                                  ...x,
                                                  profitCentreId:
                                                    x.pendingItemProfitCentreId ??
                                                    null,
                                                  profitCentreAiFilled: false,
                                                  profitCentreManual: false,
                                                  profitCentreSourceLabel:
                                                    "From item master",
                                                  pendingItemProfitCentreId:
                                                    null,
                                                }
                                              : x,
                                          ),
                                        );
                                      }}
                                    >
                                      Update PC → {pendingPcName}
                                    </Button>
                                  )}
                              </div>
                            )}
                            {(() => {
                              const lineItem = line.stockItemId
                                ? itemsList.find(
                                    (x) => x.id === line.stockItemId,
                                  )
                                : null;
                              return lineItem ? (
                                <LineMultiUnitHint
                                  item={lineItem}
                                  enteredQty={line.orderedQty}
                                  enteredUnitId={line.enteredUnitId}
                                  enteredUnitSymbol={line.unitSymbol}
                                  conversionFactor={line.conversionFactor}
                                  showStock
                                />
                              ) : null;
                            })()}
                          </div>
                        </TableCell>

                        <TableCell className="overflow-visible px-2 py-2">
                          <Input
                            aria-label={`Row ${idx + 1} HSN / SAC`}
                            size="sm"
                            placeholder="HSN / SAC"
                            className="tabular-nums"
                            value={line.hsnSac}
                            onChange={(e) => {
                              setIsDirty(true);
                              setLines((p) =>
                                p.map((x, i) =>
                                  i === idx
                                    ? {
                                        ...x,
                                        hsnSac: e.target.value,
                                        autofilledFromMaster: false,
                                      }
                                    : x,
                                ),
                              );
                            }}
                            disabled={isLockedForEdit}
                          />
                        </TableCell>

                        <TableCell className="overflow-visible px-2 py-2">
                          <div className="flex items-center gap-1">
                            <QuantityInput
                              aria-label={`Row ${idx + 1} quantity`}
                              size="sm"
                              value={line.orderedQty}
                              onChange={(nextQty) => {
                                setIsDirty(true);
                                setLines((p) =>
                                  p.map((x, i) => {
                                    if (i !== idx) return x;
                                    const dRes = computeLineDiscount({
                                      qty: nextQty,
                                      rate: x.rate,
                                      discountType: x.discountType ?? "flat",
                                      discountValue:
                                        x.discountValue ?? x.discount,
                                      freeQty: x.freeQty,
                                    });
                                    return {
                                      ...x,
                                      orderedQty: nextQty,
                                      discount: dRes.discountAmount,
                                    };
                                  }),
                                );
                              }}
                              disabled={isLockedForEdit}
                            />
                            <ItemUnitSelect
                              item={
                                line.stockItemId
                                  ? itemsList.find(
                                      (x) => x.id === line.stockItemId,
                                    )
                                  : null
                              }
                              transactionKind="purchase"
                              valueUnitId={line.enteredUnitId}
                              valueUnitSymbol={line.unitSymbol}
                              onUnitChange={(uSel) => {
                                setIsDirty(true);
                                setLines((p) =>
                                  p.map((x, i) => {
                                    if (i !== idx) return x;
                                    const dRes = computeLineDiscount({
                                      qty: x.orderedQty,
                                      rate: uSel.resolvedRate,
                                      discountType: x.discountType ?? "flat",
                                      discountValue:
                                        x.discountValue ?? x.discount,
                                      freeQty: x.freeQty,
                                    });
                                    return {
                                      ...x,
                                      enteredUnitId: uSel.unitId,
                                      unitSymbol: uSel.unitSymbol,
                                      conversionFactor:
                                        uSel.conversionFactorToBase,
                                      rate: uSel.resolvedRate,
                                      discount: dRes.discountAmount,
                                    };
                                  }),
                                );
                              }}
                              ariaLabel={`Row ${idx + 1} unit`}
                              disabled={isLockedForEdit}
                            />
                          </div>
                        </TableCell>

                        <TableCell className="overflow-visible px-2 py-2">
                          <CurrencyInput
                            aria-label={`Row ${idx + 1} rate`}
                            size="sm"
                            value={line.rate}
                            onChange={(nextRate) => {
                              setIsDirty(true);
                              setLines((p) =>
                                p.map((x, i) => {
                                  if (i !== idx) return x;
                                  const dRes = computeLineDiscount({
                                    qty: x.orderedQty,
                                    rate: nextRate,
                                    discountType: x.discountType ?? "flat",
                                    discountValue:
                                      x.discountValue ?? x.discount,
                                    freeQty: x.freeQty,
                                  });
                                  return {
                                    ...x,
                                    rate: nextRate,
                                    discount: dRes.discountAmount,
                                    autofilledFromMaster: false,
                                  };
                                }),
                              );
                            }}
                            disabled={isLockedForEdit}
                          />
                        </TableCell>

                        <TableCell className="overflow-visible px-2 py-2">
                          <DiscountField
                            aria-label={`Row ${idx + 1} discount`}
                            size="sm"
                            mode={line.discountType ?? "flat"}
                            value={line.discountValue ?? line.discount}
                            computedDeduction={line.discount}
                            onChange={({ mode: nextMode, value: nextVal }) => {
                              setIsDirty(true);
                              setLines((p) =>
                                p.map((x, i) => {
                                  if (i !== idx) return x;
                                  const dRes = computeLineDiscount({
                                    qty: x.orderedQty,
                                    rate: x.rate,
                                    discountType: nextMode,
                                    discountValue: nextVal,
                                    freeQty:
                                      nextMode === "free_qty" ? nextVal : "0",
                                  });
                                  return {
                                    ...x,
                                    discountType: nextMode,
                                    discountValue: nextVal,
                                    freeQty:
                                      nextMode === "free_qty" ? nextVal : "0",
                                    discount: dRes.discountAmount,
                                  };
                                }),
                              );
                            }}
                            disabled={isLockedForEdit}
                          />
                        </TableCell>

                        <TableCell className="px-3 py-2 text-right tabular-nums text-muted-foreground">
                          <Money value={taxable.toFixed(2)} tabular />
                        </TableCell>

                        <TableCell className="overflow-visible px-2 py-2">
                          <PercentageInput
                            aria-label={`Row ${idx + 1} GST percent`}
                            size="sm"
                            value={line.gstRate}
                            presets={["0", "5", "12", "18", "28"]}
                            onChange={(nextGst) => {
                              setIsDirty(true);
                              setLines((p) =>
                                p.map((x, i) =>
                                  i === idx
                                    ? {
                                        ...x,
                                        gstRate: nextGst,
                                        autofilledFromMaster: false,
                                      }
                                    : x,
                                ),
                              );
                            }}
                            disabled={isLockedForEdit}
                          />
                        </TableCell>

                        <TableCell className="px-3 py-2 text-right tabular-nums text-muted-foreground">
                          <Money value={taxAmt.toFixed(2)} tabular />
                        </TableCell>

                        {showGodownColumn && (
                          <TableCell className="overflow-visible px-2 py-2">
                            {!lineStockItem ||
                            isStockTrackedItem(lineStockItem.itemType) ? (
                              <GodownPicker
                                id={`po-line-godown-${idx}`}
                                godowns={masters.godowns}
                                value={line.godownId || deliveryGodownId}
                                onValueChange={(nextGodownId) => {
                                  setIsDirty(true);
                                  setLines((p) =>
                                    p.map((x, i) =>
                                      i === idx
                                        ? { ...x, godownId: nextGodownId }
                                        : x,
                                    ),
                                  );
                                }}
                                placeholder="Select godown"
                                allowClear={false}
                                disabled={isLockedForEdit}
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
                              aiSuggested={Boolean(line.profitCentreAiFilled)}
                              suggested={pcSuggestions[0] ?? null}
                              suggestions={pcSuggestions}
                              onChange={(nextPcId) => {
                                setIsDirty(true);
                                setLines((p) =>
                                  p.map((x, i) =>
                                    i === idx
                                      ? {
                                          ...x,
                                          profitCentreId: nextPcId,
                                          profitCentreAiFilled: false,
                                          profitCentreManual: Boolean(nextPcId),
                                          profitCentreSourceLabel: nextPcId
                                            ? "Manual"
                                            : null,
                                          pendingItemProfitCentreId: null,
                                        }
                                      : x,
                                  ),
                                );
                              }}
                              postingDate={poDate}
                              allowClear
                              disabled={isLockedForEdit}
                              placeholder="Auto (from item)"
                              ariaLabel={`Row ${idx + 1} profit centre`}
                              onCreated={cpcContext.onCreateProfitCentre}
                            />
                          </TableCell>
                        )}

                        {showCcPicker && cpcContext && (
                          <TableCell className="overflow-visible px-2 py-2">
                            <CostCentrePicker
                              size="sm"
                              costCentres={cpcContext.costCentres}
                              value={line.costCentreId}
                              aiSuggested={Boolean(line.costCentreAiFilled)}
                              suggested={ccSuggestions[0] ?? null}
                              suggestions={ccSuggestions}
                              naState={ccNaState}
                              onChange={(nextCcId, ccItem) => {
                                setIsDirty(true);
                                setLines((p) =>
                                  p.map((x, i) =>
                                    i === idx
                                      ? {
                                          ...x,
                                          costCentreId: nextCcId,
                                          costCentreAiFilled: false,
                                          costCentreManual: Boolean(nextCcId),
                                          costCentreOverride: nextCcId
                                            ? x.costCentreOverride
                                            : false,
                                          allocationsJson: nextCcId
                                            ? [
                                                {
                                                  costCentreId: nextCcId,
                                                  costCentreName:
                                                    ccItem?.name ?? null,
                                                  percent: "100.00",
                                                  shareBasis: "derived",
                                                },
                                              ]
                                            : null,
                                        }
                                      : x,
                                  ),
                                );
                              }}
                              postingDate={poDate}
                              allowClear
                              disabled={isLockedForEdit}
                              placeholder="Inherit / optional"
                              ariaLabel={`Row ${idx + 1} cost centre`}
                              onCreated={cpcContext.onCreateCostCentre}
                            />
                          </TableCell>
                        )}

                        <TableCell
                          data-po-line-total=""
                          className="sticky right-[92px] z-20 min-w-[124px] w-[124px] border-e-0 bg-card px-3 py-2 text-right font-semibold tabular-nums text-foreground group-hover:bg-grid-row-hover cd-grid-pinned-right-edge"
                        >
                          <Money value={total.toFixed(2)} tabular />
                        </TableCell>

                        <TableCell className="sticky right-0 z-20 min-w-[92px] w-[92px] overflow-visible bg-card px-2 py-2 group-hover:bg-grid-row-hover">
                          {!isLockedForEdit ? (
                            <div
                              data-po-line-actions=""
                              className="flex items-center justify-end gap-0.5"
                            >
                              {line.stockItemId && (
                                <Button
                                  type="button"
                                  size="icon"
                                  variant="tertiary"
                                  aria-label={`Reset row ${idx + 1} to master`}
                                  title="Reset rate, HSN, unit & GST from item master"
                                  onClick={() => handleResetLineToMaster(idx)}
                                >
                                  <RefreshCwIcon
                                    className="size-3.5 text-muted-foreground"
                                    aria-hidden="true"
                                  />
                                </Button>
                              )}
                              <Button
                                type="button"
                                size="icon"
                                variant="tertiary"
                                aria-label={`Duplicate row ${idx + 1}`}
                                onClick={() => duplicateLine(idx)}
                              >
                                <CopyIcon
                                  className="size-3.5"
                                  aria-hidden="true"
                                />
                              </Button>
                              {lines.length > 1 && (
                                <Button
                                  type="button"
                                  size="icon"
                                  variant="tertiary"
                                  aria-label={`Remove row ${idx + 1}`}
                                  onClick={() => {
                                    setIsDirty(true);
                                    setLines((p) =>
                                      p.filter((_, i) => i !== idx),
                                    );
                                  }}
                                >
                                  <TrashIcon
                                    className="size-3.5 text-muted-foreground hover:text-critical"
                                    aria-hidden="true"
                                  />
                                </Button>
                              )}
                            </div>
                          ) : null}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>

              {/* Inline bottom table rail */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-grid-border bg-grid-header-bg px-3 py-2">
                {!isLockedForEdit ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="tertiary"
                    shape="control"
                    onClick={addLine}
                  >
                    <PlusIcon className="size-3.5" aria-hidden="true" />
                    Add line
                  </Button>
                ) : (
                  <span className="text-xs text-muted-foreground">
                    {validLines.length}{" "}
                    {validLines.length === 1 ? "line item" : "line items"}
                  </span>
                )}
                <span className="text-xs text-muted-foreground">
                  Ctrl+Enter to add a line · scroll table sideways for all
                  columns
                </span>
              </div>
            </CardContent>
          </Card>

          {/* Focused Totals & Tax Summary Card */}
          <Card>
            <CardContent className="grid grid-cols-1 gap-6 pt-5 md:grid-cols-12">
              <div className="flex flex-col justify-between gap-3 md:col-span-7">
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center gap-1.5 text-sm font-medium text-foreground">
                    <InfoIcon
                      className="size-4 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <span>Tax &amp; workflow summary</span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {selectedSupplier
                      ? supplierTaxInfo.isInterstate
                        ? `Supplier state differs from your company state — IGST is applied across all taxable lines.`
                        : `Same-state supply — GST is split evenly between CGST and SGST on each line.`
                      : `Select a supplier above to calculate interstate IGST vs intrastate CGST + SGST accurately.`}
                  </p>
                  {masters.settings.poApprovalEnabled && (
                    <p className="text-xs text-muted-foreground">
                      Approval policy: orders of{" "}
                      <Money
                        value={masters.settings.poApprovalThreshold}
                        tabular
                      />{" "}
                      or more require sign-off before receiving a GRN.
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <span>Payment terms: {paymentTerms || "Not set"}</span>
                  {referenceNo && <span>· Ref: {referenceNo}</span>}
                  <Button
                    type="button"
                    size="sm"
                    variant="tertiary"
                    className="h-auto px-1.5 py-0.5 text-xs text-primary"
                    onClick={() => setActiveTab("terms")}
                  >
                    Edit terms, notes &amp; defaults
                  </Button>
                </div>
              </div>

              <div className="flex flex-col gap-1.5 text-sm md:col-span-5">
                <div className="flex justify-between text-xs text-muted-foreground">
                  <span>Taxable subtotal</span>
                  <Money value={totals.subtotal} tabular />
                </div>
                {new Decimal(totals.discountTotal).gt(0) && (
                  <div className="flex justify-between text-xs text-muted-foreground">
                    <span>Line discounts</span>
                    <Money value={totals.discountTotal} tabular />
                  </div>
                )}
                {supplierTaxInfo.isInterstate ? (
                  <div className="flex justify-between text-xs text-muted-foreground">
                    <span>IGST</span>
                    <Money value={totals.igstTotal} tabular />
                  </div>
                ) : (
                  <>
                    <div className="flex justify-between text-xs text-muted-foreground">
                      <span>CGST</span>
                      <Money value={totals.cgstTotal} tabular />
                    </div>
                    <div className="flex justify-between text-xs text-muted-foreground">
                      <span>SGST</span>
                      <Money value={totals.sgstTotal} tabular />
                    </div>
                  </>
                )}
                {!new Decimal(totals.roundOff).isZero() && (
                  <div className="flex justify-between text-xs text-muted-foreground">
                    <span>Round-off</span>
                    <Money value={totals.roundOff} tabular />
                  </div>
                )}
                <div className="mt-1 flex justify-between border-t border-border pt-2 text-sm font-semibold text-foreground">
                  <span>Order grand total</span>
                  <Money value={totals.grandTotal} tabular />
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsPanel>

        {/* ── TAB 2: Terms, Notes & Accounting Defaults ── */}
        <TabsPanel value="terms" className="flex flex-col gap-4">
          <Card>
            <CardHeader>
              <CardTitle>Commercial terms &amp; instructions</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-5 md:grid-cols-12">
              <div className="flex flex-col gap-2 md:col-span-6">
                <FormField
                  label="Payment terms"
                  info="Printed on the PO PDF and used to pre-fill the supplier bill due date."
                >
                  <Input
                    id="po-terms"
                    size="sm"
                    value={paymentTerms}
                    onChange={(e) => {
                      setIsDirty(true);
                      setPaymentTerms(e.target.value);
                    }}
                    placeholder="e.g. Net 30 days"
                    disabled={isLockedForEdit}
                  />
                </FormField>
                {!isLockedForEdit && (
                  <div className="flex flex-wrap gap-1.5">
                    {PAYMENT_TERM_PRESETS.map((preset) => (
                      <Button
                        key={preset}
                        type="button"
                        size="sm"
                        variant={
                          paymentTerms === preset ? "primary" : "secondary"
                        }
                        shape="pill"
                        onClick={() => {
                          setIsDirty(true);
                          setPaymentTerms(preset);
                        }}
                      >
                        {preset}
                      </Button>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex flex-col gap-1.5 md:col-span-6">
                <FormField
                  label="Quotation / reference #"
                  optional
                  info="Vendor quote, RFP, or tender reference linked to this purchase order."
                >
                  <Input
                    id="po-ref"
                    size="sm"
                    value={referenceNo}
                    onChange={(e) => {
                      setIsDirty(true);
                      setReferenceNo(e.target.value);
                    }}
                    placeholder="e.g. QTN-8821"
                    disabled={isLockedForEdit}
                  />
                </FormField>
              </div>

              <div className="flex flex-col gap-1.5 md:col-span-12">
                <FormField
                  label="Delivery instructions &amp; vendor notes"
                  optional
                  info="Shown on the printed purchase order PDF — include delivery window, dock contact, or packaging rules."
                >
                  <Textarea
                    id="po-notes"
                    rows={4}
                    value={notes}
                    onChange={(e) => {
                      setIsDirty(true);
                      setNotes(e.target.value);
                    }}
                    placeholder="Delivery window, packaging requirements, unloading contact, or quality inspection notes…"
                    disabled={isLockedForEdit}
                  />
                </FormField>
              </div>
            </CardContent>
          </Card>

          {cpcContext?.enabled && (
            <Card>
              <CardHeader>
                <CardTitle>
                  Document default cost &amp; profit centres
                </CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                <p className="text-xs text-muted-foreground">
                  Used strictly as a fallback when an item and its stock group
                  do not define their own centre. Resolution order:{" "}
                  <span className="font-medium text-foreground">
                    Item master → Stock group → Document default → Company
                    default
                  </span>
                  .
                </p>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <FormField
                    label="Default cost centre"
                    optional
                    info="Applied to newly added service lines that have no item-level cost centre."
                  >
                    <CostCentrePicker
                      costCentres={cpcContext.costCentres}
                      value={costCentreId}
                      aiSuggested={aiCcFilled}
                      suggested={
                        poCpcSuggestion.costCentre
                          ? {
                              id: poCpcSuggestion.costCentre.id,
                              confidenceLabel:
                                poCpcSuggestion.costCentre.confidenceLabel,
                              reason: poCpcSuggestion.costCentre.reason,
                            }
                          : null
                      }
                      onChange={(id) => {
                        userTouchedCcRef.current = Boolean(id);
                        setAiCcFilled(false);
                        setIsDirty(true);
                        setCostCentreId(id);
                      }}
                      postingDate={poDate}
                      allowClear
                      disabled={isLockedForEdit}
                      onCreated={cpcContext.onCreateCostCentre}
                    />
                  </FormField>

                  <FormField
                    label="Default profit centre"
                    optional
                    info="Applied to lines when neither the item nor stock group specifies a profit centre."
                  >
                    <ProfitCentrePicker
                      profitCentres={cpcContext.profitCentres}
                      value={profitCentreId}
                      aiSuggested={aiPcFilled}
                      suggested={
                        poCpcSuggestion.profitCentre
                          ? {
                              id: poCpcSuggestion.profitCentre.id,
                              confidenceLabel:
                                poCpcSuggestion.profitCentre.confidenceLabel,
                              reason: poCpcSuggestion.profitCentre.reason,
                            }
                          : null
                      }
                      onChange={(id) => {
                        userTouchedPcRef.current = Boolean(id);
                        setAiPcFilled(false);
                        setIsDirty(true);
                        const prev = profitCentreId;
                        setProfitCentreId(id);
                        setLines((curr) =>
                          curr.map((l) =>
                            !l.profitCentreManual &&
                            (!l.profitCentreId || l.profitCentreId === prev)
                              ? {
                                  ...l,
                                  profitCentreId: id,
                                  profitCentreAiFilled: false,
                                  profitCentreSourceLabel: id
                                    ? "From header default"
                                    : null,
                                }
                              : l,
                          ),
                        );
                      }}
                      postingDate={poDate}
                      allowClear
                      disabled={isLockedForEdit}
                      onCreated={cpcContext.onCreateProfitCentre}
                    />
                  </FormField>
                </div>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Approval policy</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-wrap items-center justify-between gap-3 text-sm">
              <div className="flex flex-col gap-0.5">
                <span className="font-medium text-foreground">
                  {masters.settings.poApprovalEnabled
                    ? "Sign-off required above threshold"
                    : "Direct approval enabled"}
                </span>
                <span className="text-xs text-muted-foreground">
                  {masters.settings.poApprovalEnabled ? (
                    <>
                      Purchase orders totaling{" "}
                      <Money
                        value={masters.settings.poApprovalThreshold}
                        tabular
                      />{" "}
                      or more wait for manager/accountant approval before GRN
                      receipt.
                    </>
                  ) : (
                    "Purchase orders can be approved and received into GRN without a threshold hold."
                  )}
                </span>
              </div>
              <Badge
                variant={requiresApproval ? "warning-light" : "success-light"}
              >
                {requiresApproval ? "Approval required" : "Auto-eligible"}
              </Badge>
            </CardContent>
          </Card>
        </TabsPanel>

        {/* ── TAB 3: Linked GRNs & Purchase Bills (existing POs) ── */}
        {initialPo && (
          <TabsPanel
            value="linked"
            className="grid grid-cols-1 gap-4 md:grid-cols-2"
          >
            <Card className="overflow-hidden">
              <CardHeader>
                <CardTitle>
                  Goods Receipt Notes ({initialPo.linkedGrns.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                {initialPo.linkedGrns.length > 0 ? (
                  <Table borderless density="compact">
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead className="w-10 text-left text-xs text-muted-foreground/75 tabular-nums">
                          #
                        </TableHead>
                        <TableHead dataType="reference">GRN #</TableHead>
                        <TableHead dataType="dateTime">Date</TableHead>
                        <TableHead dataType="number" className="text-right">
                          Accepted
                        </TableHead>
                        <TableHead dataType="status">Status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {initialPo.linkedGrns.map((g, rowIdx) => (
                        <TableRow key={g.id}>
                          <TableCell className="w-10 text-left text-xs text-muted-foreground/80 tabular-nums">
                            {rowIdx + 1}
                          </TableCell>
                          <TableCell>
                            <Link
                              href={hrefFor(`/purchases/grn/${g.id}`)}
                              className="font-medium text-primary hover:underline"
                            >
                              {g.grnNumber}
                            </Link>
                          </TableCell>
                          <TableCell className="text-muted-foreground">
                            <DateText value={g.grnDate} />
                          </TableCell>
                          <TableCell className="text-right tabular-nums">
                            <Quantity decimals={2} value={g.acceptedQtyTotal} />
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline">
                              {g.status.replace(/_/g, " ")}
                            </Badge>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                ) : (
                  <div className="p-4">
                    <EmptyState
                      illustration="purchases-grn-empty"
                      illustrationSize="sm"
                      icon={FileTextIcon}
                      title="No GRNs received yet"
                      description="Record a Goods Receipt Note once the supplier delivers stock."
                      primaryAction={
                        initialPo.status === "approved" ||
                        initialPo.status === "partially_received" ? (
                          <Button
                            size="sm"
                            data-primary-cta=""
                            render={
                              <Link
                                href={hrefFor(
                                  `/purchases/grn/new?poId=${initialPo.id}`,
                                )}
                              />
                            }
                          >
                            Receive GRN
                          </Button>
                        ) : undefined
                      }
                    />
                  </div>
                )}
              </CardContent>
            </Card>

            <Card className="overflow-hidden">
              <CardHeader>
                <CardTitle>
                  Purchase Bills ({initialPo.linkedBills.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                {initialPo.linkedBills.length > 0 ? (
                  <Table borderless density="compact">
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead className="w-10 text-left text-xs text-muted-foreground/75 tabular-nums">
                          #
                        </TableHead>
                        <TableHead dataType="reference">Voucher #</TableHead>
                        <TableHead dataType="currency" className="text-right">
                          Amount (₹)
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {initialPo.linkedBills.map((b, rowIdx) => (
                        <TableRow key={b.voucherId}>
                          <TableCell className="w-10 text-left text-xs text-muted-foreground/80 tabular-nums">
                            {rowIdx + 1}
                          </TableCell>
                          <TableCell>
                            <Link
                              href={hrefFor(`/vouchers/${b.voucherId}`)}
                              className="font-medium text-primary hover:underline"
                            >
                              {b.voucherNumber}
                            </Link>
                          </TableCell>
                          <TableCell className="text-right tabular-nums">
                            <Money value={b.totalAmount} tabular />
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                ) : (
                  <div className="p-4">
                    <EmptyState
                      illustration="purchases-bills-empty"
                      illustrationSize="sm"
                      icon={FileTextIcon}
                      title="No purchase bills linked"
                      description="Create a supplier bill against this PO for 3-way match tracking."
                      primaryAction={
                        [
                          "approved",
                          "partially_received",
                          "fully_received",
                        ].includes(initialPo.status) ? (
                          <Button
                            size="sm"
                            variant="secondary"
                            render={
                              <Link
                                href={hrefFor(
                                  `/purchases/bills/new?poId=${initialPo.id}`,
                                )}
                              />
                            }
                          >
                            Create Purchase Bill
                          </Button>
                        ) : undefined
                      }
                    />
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsPanel>
        )}
      </Tabs>

      {/* Grounded totals & action bar */}
      {!isLockedForEdit && (
        <div
          data-form-footer=""
          className="flex flex-wrap items-center justify-between gap-3 rounded-frame bg-card px-card-pad py-3.5 shadow-container print:hidden"
        >
          <div className="flex flex-col gap-0.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <span>Total:</span>
              <Money value={totals.grandTotal} tabular />
              <span className="text-xs font-normal text-muted-foreground">
                ({validLines.length}{" "}
                {validLines.length === 1 ? "line" : "lines"})
              </span>
            </div>
            {disabledSubmitReason && (
              <span className="text-xs text-muted-foreground">
                {disabledSubmitReason}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => submitPo(false)}
              disabled={isPending || Boolean(disabledSubmitReason)}
              loading={isPending}
            >
              Save draft
            </Button>
            <Button
              type="button"
              size="sm"
              data-primary-cta=""
              onClick={() => submitPo(true)}
              disabled={isPending || Boolean(disabledSubmitReason)}
            >
              {isPending
                ? "Submitting…"
                : initialPo
                  ? "Update & submit PO"
                  : "Submit purchase order"}
            </Button>
          </div>
        </div>
      )}

      <Dialog open={cancelDialogOpen} onOpenChange={setCancelDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {cancelMode === "cancel"
                ? "Cancel purchase order"
                : "Close purchase order"}
            </DialogTitle>
            <DialogDescription>
              {cancelMode === "cancel"
                ? "Cancelled orders remain in your audit trail but cannot receive goods or bills."
                : "Closing marks any remaining unreceived quantities complete."}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="po-cancel-reason" className="text-xs font-medium">
              Reason
            </Label>
            <Textarea
              id="po-cancel-reason"
              rows={2}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Explain why this PO is being closed or cancelled..."
            />
          </div>
          <DialogFooter>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setCancelDialogOpen(false)}
            >
              Back
            </Button>
            <Button
              size="sm"
              variant="primary"
              tone={cancelMode === "cancel" ? "critical" : "neutral"}
              onClick={handleConfirmCloseOrCancel}
              disabled={isPending}
            >
              Confirm {cancelMode}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <PurchaseOrderPrint
        poNumber={initialPo?.poNumber ?? "DRAFT"}
        poDate={poDate}
        expectedDeliveryDate={expectedDeliveryDate || null}
        supplierName={
          selectedSupplier?.name ?? initialPo?.supplierName ?? "Vendor"
        }
        supplierGstin={selectedSupplier?.gstin ?? null}
        deliveryGodownName={
          masters.godowns.find((g) => g.id === deliveryGodownId)?.name ?? null
        }
        referenceNo={referenceNo || null}
        paymentTerms={paymentTerms || null}
        notes={notes || null}
        lines={lines
          .filter((l) => l.itemName.trim().length > 0)
          .map((l) => ({
            key: l.key,
            itemName: l.itemName,
            hsnSac: l.hsnSac || null,
            orderedQty: l.orderedQty,
            unitSymbol: l.unitSymbol || null,
            conversionFactor: l.conversionFactor ?? null,
            baseUnit:
              (l.stockItemId
                ? itemsList.find((i) => i.id === l.stockItemId)?.unitSymbol
                : null) ?? null,
            rate: l.rate,
            gstRate: l.gstRate,
            amount: new Decimal(l.orderedQty || "0")
              .times(new Decimal(l.rate || "0"))
              .toFixed(2),
          }))}
        subtotal={totals.subtotal}
        taxTotal={totals.taxTotal}
        grandTotal={totals.grandTotal}
      />
    </div>
  );
}
