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
import type { IsoDate } from "@coridawn/contracts";
import type {
  BillableProcurementSource,
  GrnDetail,
  ProcurementAllocationEntry,
  PurchaseOrderDetail,
  PurchaseOrderSummary,
} from "@coridawn/services/procurement";
import {
  cancelGrnAction,
  createGrnAction,
  listReceivablePurchaseOrderSourcesAction,
  type ProcurementMastersBundle,
} from "@/app/(shell)/purchases/actions";
import { RecommendedFieldsNudge } from "@/components/patterns/recommended-fields-nudge";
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
  buildGrnLinesFromPo,
  buildGrnLinesFromSources,
} from "@/lib/procurement/autofill";
import {
  ItemUnitSelect,
  LineMultiUnitHint,
} from "@/components/stock/item-unit-select";
import {
  suggestCpcForContext,
  suggestGodownForContext,
} from "@/lib/ai/smart-autofill";
import {
  isExpiryBeforeMfg,
  suggestExpiryFromMfg,
} from "@coridawn/services/stock/batch-utils";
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
import { Money } from "@coridawn/ui/components/ui/money";
import { DateField } from "@coridawn/ui/components/ui/date-field";
import { DateText } from "@coridawn/ui/components/ui/date-text";
import { Textarea } from "@coridawn/ui/components/ui/textarea";
import {
  ArrowLeftIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  FileTextIcon,
  PlusIcon,
  PrinterIcon,
  TrashIcon,
  XIcon,
} from "@coridawn/ui/components/ui/icons";
import { GrnPrint } from "@/components/print/grn-print";
import { ProcurementSourcePickerDialog } from "./procurement-source-picker-dialog";

type GrnLineState = {
  key: string;
  purchaseOrderId: string;
  poNumber: string;
  purchaseOrderLineId: string;
  stockItemId: string;
  itemName: string;
  unitSymbol: string;
  enteredUnitId: string | null;
  conversionFactor: string;
  orderedQty: string;
  pendingQty: string;
  receivedQty: string;
  acceptedQty: string;
  rejectedQty: string;
  rejectionReason: string;
  rate: string;
  batchName: string;
  serialNumber: string;
  manufacturingDate: string;
  expiryDate: string;
  godownId: string;
  poGodownId: string;
  poGodownName: string;
  isBatchWise: boolean;
  isSerialWise: boolean;
  trackExpiry?: boolean;
  shelfLifeDays?: number | null;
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
  showTrackingOverride?: boolean;
};

const DRAFT_STORAGE_KEY = "indisoftpro:grn:draft:v1";

function todayIso(): IsoDate {
  return toIsoDateLocal(new Date()) as IsoDate;
}

function safeDecimal(v: string | undefined): Decimal {
  try {
    return new Decimal((v ?? "").trim() || "0");
  } catch {
    return new Decimal(0);
  }
}

function emptyGrnLine(
  godownId: string,
  profitCentreId: string | null = null,
): GrnLineState {
  return {
    key: `grn-line-${crypto.randomUUID()}`,
    purchaseOrderId: "",
    poNumber: "",
    purchaseOrderLineId: "",
    stockItemId: "",
    itemName: "",
    unitSymbol: "Nos",
    enteredUnitId: null,
    conversionFactor: "1.000000",
    orderedQty: "",
    pendingQty: "",
    receivedQty: "1",
    acceptedQty: "1",
    rejectedQty: "0",
    rejectionReason: "",
    rate: "0.00",
    batchName: "",
    serialNumber: "",
    manufacturingDate: "",
    expiryDate: "",
    godownId,
    poGodownId: "",
    poGodownName: "",
    costCentreId: null,
    profitCentreId,
    allocationsJson: null,
    costCentreOverride: false,
    profitCentreAiFilled: false,
    costCentreAiFilled: false,
    isBatchWise: false,
    isSerialWise: false,
    trackExpiry: false,
    shelfLifeDays: null,
  };
}

export function GrnEditor({
  masters,
  eligiblePos,
  initialPo = null,
  initialGrn = null,
}: {
  masters: ProcurementMastersBundle;
  eligiblePos: PurchaseOrderSummary[];
  initialPo?: PurchaseOrderDetail | null;
  initialGrn?: GrnDetail | null;
}) {
  const router = useRouter();
  const hrefFor = useCompanyHref();
  const [isPending, startTransition] = useTransition();
  const submittingRef = useRef(false);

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

  const itemsById = useMemo(
    () => new Map(itemsList.map((i) => [i.id, i])),
    [itemsList],
  );

  const isMultiGodown =
    masters.multiGodownEnabled ?? masters.godowns.length > 1;
  const singleGodownId = isMultiGodown ? "" : (masters.godowns[0]?.id ?? "");
  const godownNameById = useMemo(
    () => new Map(masters.godowns.map((g) => [g.id, g.name])),
    [masters.godowns],
  );
  const idempotencyKeyRef = useRef<string>(crypto.randomUUID());

  const [linkedPoIds, setLinkedPoIds] = useState<string[]>(() => {
    if (initialGrn?.purchaseOrderId) return [initialGrn.purchaseOrderId];
    if (initialPo?.id) return [initialPo.id];
    return [];
  });
  const [purchaseOrderId, setPurchaseOrderId] = useState(
    initialGrn?.purchaseOrderId ?? initialPo?.id ?? "",
  );
  const [supplierAccountId, setSupplierAccountId] = useState(
    initialGrn?.supplierAccountId ?? initialPo?.supplierAccountId ?? "",
  );
  const [grnDate, setGrnDate] = useState<string>(
    initialGrn?.grnDate ?? todayIso(),
  );
  const [godownId, setGodownId] = useState(
    initialGrn?.godownId ?? initialPo?.deliveryGodownId ?? singleGodownId,
  );
  const [supplierChallanNo, setSupplierChallanNo] = useState(
    initialGrn?.supplierChallanNo ?? "",
  );
  const [supplierChallanDate, setSupplierChallanDate] = useState(
    initialGrn?.supplierChallanDate ?? "",
  );
  const [ewayBillNo, setEwayBillNo] = useState(initialGrn?.ewayBillNo ?? "");
  const [vehicleNo, setVehicleNo] = useState(initialGrn?.vehicleNo ?? "");
  const [transporterName, setTransporterName] = useState(
    initialGrn?.transporterName ?? "",
  );
  const [notes, setNotes] = useState(initialGrn?.notes ?? "");
  const cpcContext = useCpcEntryContext(grnDate);
  const [costCentreId, setCostCentreId] = useState<string | null>(
    initialGrn?.costCentreId ?? initialPo?.costCentreId ?? null,
  );
  const [profitCentreId, setProfitCentreId] = useState<string | null>(
    initialGrn?.profitCentreId ?? initialPo?.profitCentreId ?? null,
  );
  const userTouchedCcRef = useRef(
    Boolean(initialGrn?.costCentreId ?? initialPo?.costCentreId),
  );
  const userTouchedPcRef = useRef(
    Boolean(initialGrn?.profitCentreId ?? initialPo?.profitCentreId),
  );
  const userTouchedGodownRef = useRef(
    Boolean(initialGrn?.godownId ?? initialPo?.deliveryGodownId),
  );
  const [aiCcFilled, setAiCcFilled] = useState(false);
  const [aiPcFilled, setAiPcFilled] = useState(false);
  const [aiGodownFilled, setAiGodownFilled] = useState(false);
  const [transportOpen, setTransportOpen] = useState(() =>
    Boolean(
      initialGrn?.supplierChallanNo ||
      initialGrn?.supplierChallanDate ||
      initialGrn?.ewayBillNo ||
      initialGrn?.vehicleNo ||
      initialGrn?.transporterName,
    ),
  );
  const [defaultsOpen, setDefaultsOpen] = useState(() =>
    Boolean(
      initialGrn?.costCentreId ??
      initialPo?.costCentreId ??
      initialGrn?.profitCentreId ??
      initialPo?.profitCentreId,
    ),
  );

  const [lines, setLines] = useState<GrnLineState[]>(() => {
    if (initialGrn) {
      return initialGrn.lines.map((l) => {
        const master = l.stockItemId ? itemsById.get(l.stockItemId) : undefined;
        return {
          key: l.id,
          purchaseOrderId: initialGrn.purchaseOrderId ?? "",
          poNumber: initialGrn.poNumber ?? "",
          purchaseOrderLineId: l.purchaseOrderLineId ?? "",
          stockItemId: l.stockItemId ?? "",
          itemName: l.itemName,
          unitSymbol: l.enteredUnitSymbol ?? l.unitSymbol ?? "Nos",
          enteredUnitId: l.enteredUnitId ?? null,
          conversionFactor: l.conversionFactor ?? "1.000000",
          orderedQty: "",
          pendingQty: "",
          receivedQty: l.receivedQty,
          acceptedQty: l.acceptedQty,
          rejectedQty: l.rejectedQty,
          rejectionReason: l.rejectionReason ?? "",
          rate: l.ratePerEnteredUnit ?? l.rate,
          batchName: l.batchName ?? "",
          serialNumber: l.serialNumber ?? "",
          manufacturingDate: l.manufacturingDate ?? "",
          expiryDate: l.expiryDate ?? "",
          godownId: l.godownId ?? initialGrn.godownId ?? "",
          poGodownId: "",
          poGodownName: "",
          costCentreId: l.costCentreId ?? null,
          profitCentreId: l.profitCentreId ?? null,
          allocationsJson: l.allocationsJson ?? null,
          costCentreOverride: Boolean(l.costCentreId),
          profitCentreAiFilled: false,
          costCentreAiFilled: false,
          isBatchWise: Boolean(
            master?.isBatchWise ||
            master?.trackExpiry ||
            l.batchName ||
            l.manufacturingDate ||
            l.expiryDate,
          ),
          isSerialWise: Boolean(master?.isSerialWise || l.serialNumber),
          trackExpiry: Boolean(master?.trackExpiry),
          shelfLifeDays: master?.shelfLifeDays ?? null,
        };
      });
    }
    if (initialPo) {
      const prefilled = buildGrnLinesFromPo(
        initialPo,
        itemsById,
        singleGodownId,
        godownNameById,
      );
      if (prefilled.length > 0) return prefilled;
    }
    return [emptyGrnLine(singleGodownId)];
  });

  const [isDirty, setIsDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [poPickerOpen, setPoPickerOpen] = useState(false);
  const [poSources, setPoSources] = useState<BillableProcurementSource[]>([]);
  const [poFetching, setPoFetching] = useState(false);
  const [poFetchError, setPoFetchError] = useState<string | null>(null);
  const [linkedPoNumbers, setLinkedPoNumbers] = useState<
    Record<string, string>
  >(() => {
    const init: Record<string, string> = {};
    if (initialPo) init[initialPo.id] = initialPo.poNumber;
    if (initialGrn?.linkedPos) {
      for (const lp of initialGrn.linkedPos) {
        init[lp.id] = lp.poNumber;
      }
    } else if (initialGrn?.purchaseOrderId && initialGrn.poNumber) {
      init[initialGrn.purchaseOrderId] = initialGrn.poNumber;
    }
    return init;
  });

  const isReadOnly = initialGrn !== null;

  const selectedSupplier = useMemo(
    () => masters.suppliers.find((s) => s.id === supplierAccountId) ?? null,
    [masters.suppliers, supplierAccountId],
  );

  const selectedGodownObj = useMemo(
    () => masters.godowns.find((g) => g.id === godownId) ?? null,
    [masters.godowns, godownId],
  );

  const primaryGrnStockItem = useMemo(() => {
    const firstWithItem = lines.find((l) => Boolean(l.stockItemId));
    return firstWithItem?.stockItemId
      ? (masters.stockItems.find((i) => i.id === firstWithItem.stockItemId) ??
          null)
      : null;
  }, [lines, masters.stockItems]);

  const grnGodownSuggestion = useMemo(
    () =>
      suggestGodownForContext({
        godowns: masters.godowns,
        stockItem: primaryGrnStockItem,
        party: selectedSupplier,
      }),
    [masters.godowns, primaryGrnStockItem, selectedSupplier],
  );

  const grnCpcSuggestion = useMemo(() => {
    if (!cpcContext?.enabled) {
      return { costCentre: null, profitCentre: null };
    }
    return suggestCpcForContext({
      flowType: "grn",
      postingDate: grnDate,
      costCentres: cpcContext.costCentres,
      profitCentres: cpcContext.profitCentres,
      selectedCostCentreId: costCentreId,
      party: selectedSupplier,
      godown: selectedGodownObj,
      stockItem: primaryGrnStockItem,
      companyDefaultProfitCentreId:
        cpcContext.settings?.defaultProfitCentreId ?? null,
    });
  }, [
    cpcContext,
    grnDate,
    costCentreId,
    selectedSupplier,
    selectedGodownObj,
    primaryGrnStockItem,
  ]);

  useEffect(() => {
    if (isReadOnly) return;
    if (
      !userTouchedGodownRef.current &&
      grnGodownSuggestion &&
      grnGodownSuggestion.id !== godownId &&
      (!godownId || aiGodownFilled)
    ) {
      setGodownId(grnGodownSuggestion.id);
      setAiGodownFilled(true);
    }
  }, [isReadOnly, grnGodownSuggestion, godownId, aiGodownFilled]);

  // Keep document header Default CC/PC unselected until user sets them explicitly
  // so item/stock-group controlling masters are never overridden by stale defaults.

  // Restore draft for new standalone GRN
  useEffect(() => {
    if (initialGrn || initialPo || typeof window === "undefined") return;
    try {
      const raw = window.sessionStorage.getItem(DRAFT_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<{
        supplierAccountId: string;
        linkedPoIds: string[];
        purchaseOrderId: string;
        linkedPoNumbers: Record<string, string>;
        grnDate: string;
        godownId: string;
        supplierChallanNo: string;
        supplierChallanDate: string;
        ewayBillNo: string;
        vehicleNo: string;
        transporterName: string;
        notes: string;
        lines: GrnLineState[];
      }>;
      if (parsed.supplierAccountId)
        setSupplierAccountId(parsed.supplierAccountId);
      if (Array.isArray(parsed.linkedPoIds) && parsed.linkedPoIds.length > 0) {
        setLinkedPoIds(parsed.linkedPoIds);
      }
      if (parsed.purchaseOrderId) setPurchaseOrderId(parsed.purchaseOrderId);
      if (parsed.linkedPoNumbers) setLinkedPoNumbers(parsed.linkedPoNumbers);
      if (parsed.grnDate) setGrnDate(parsed.grnDate);
      if (parsed.godownId) setGodownId(parsed.godownId);
      if (parsed.supplierChallanNo)
        setSupplierChallanNo(parsed.supplierChallanNo);
      if (parsed.supplierChallanDate)
        setSupplierChallanDate(parsed.supplierChallanDate);
      if (parsed.ewayBillNo) setEwayBillNo(parsed.ewayBillNo);
      if (parsed.vehicleNo) setVehicleNo(parsed.vehicleNo);
      if (parsed.transporterName) setTransporterName(parsed.transporterName);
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
  }, [initialGrn, initialPo]);

  // Autosave draft when dirty
  useEffect(() => {
    if (isReadOnly || !isDirty || typeof window === "undefined") return;
    const timer = window.setTimeout(() => {
      try {
        window.sessionStorage.setItem(
          DRAFT_STORAGE_KEY,
          JSON.stringify({
            supplierAccountId,
            linkedPoIds,
            purchaseOrderId,
            linkedPoNumbers,
            grnDate,
            godownId,
            supplierChallanNo,
            supplierChallanDate,
            ewayBillNo,
            vehicleNo,
            transporterName,
            notes,
            lines,
          }),
        );
      } catch {
        // Ignore quota errors
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [
    isReadOnly,
    isDirty,
    supplierAccountId,
    linkedPoIds,
    purchaseOrderId,
    linkedPoNumbers,
    grnDate,
    godownId,
    supplierChallanNo,
    supplierChallanDate,
    ewayBillNo,
    vehicleNo,
    transporterName,
    notes,
    lines,
  ]);

  // Unsaved-changes guard
  useEffect(() => {
    if (!isDirty || isReadOnly) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isDirty, isReadOnly]);

  const addLine = useCallback(() => {
    setIsDirty(true);
    setLines((prev) => [
      ...prev,
      emptyGrnLine(
        godownId,
        userTouchedPcRef.current ? profitCentreId || null : null,
      ),
    ]);
  }, [godownId, profitCentreId]);

  const loadPoSources = useCallback(async () => {
    setPoFetching(true);
    setPoFetchError(null);
    try {
      const res = await listReceivablePurchaseOrderSourcesAction(
        supplierAccountId || undefined,
      );
      if (res.ok) {
        setPoSources(res.data);
      } else {
        setPoFetchError(res.error || "Could not load open Purchase Orders.");
      }
    } catch (err) {
      setPoFetchError(
        err instanceof Error
          ? err.message
          : "Could not load open Purchase Orders.",
      );
    } finally {
      setPoFetching(false);
    }
  }, [supplierAccountId]);

  const handleSelectSupplier = (nextId: string) => {
    setIsDirty(true);
    setSupplierAccountId(nextId);
    if (linkedPoIds.length > 0) {
      const stillValid = linkedPoIds.filter((pid) => {
        const linkedPo =
          eligiblePos.find((po) => po.id === pid) ??
          poSources.find((po) => po.id === pid);
        return linkedPo && linkedPo.supplierAccountId === nextId;
      });
      if (stillValid.length !== linkedPoIds.length) {
        setLinkedPoIds(stillValid);
        setPurchaseOrderId(stillValid[0] ?? "");
        const validSet = new Set(stillValid);
        setLines((prev) =>
          prev.map((l) =>
            l.purchaseOrderId && !validSet.has(l.purchaseOrderId)
              ? {
                  ...l,
                  purchaseOrderId: "",
                  poNumber: "",
                  purchaseOrderLineId: "",
                  orderedQty: "",
                  pendingQty: "",
                  poGodownId: "",
                  poGodownName: "",
                }
              : l,
          ),
        );
      }
    }
    if (!cpcContext?.enabled || !nextId) return;
    const fullSupplier = masters.suppliers.find((s) => s.id === nextId) ?? null;
    if (!fullSupplier) return;
    const supplierPcDefault =
      fullSupplier.defaultProfitCentreId ??
      fullSupplier.groupDefaultProfitCentreId ??
      null;
    const supplierCcDefault =
      fullSupplier.defaultCostCentreId ??
      fullSupplier.groupDefaultCostCentreId ??
      null;
    if (supplierPcDefault && !userTouchedPcRef.current) {
      setProfitCentreId(supplierPcDefault);
      setAiPcFilled(false);
    }
    if (supplierCcDefault && !userTouchedCcRef.current) {
      setCostCentreId(supplierCcDefault);
      setAiCcFilled(false);
    }
    setLines((prev) =>
      prev.map((l) => {
        const fullItem = l.stockItemId
          ? (masters.stockItems.find((x) => x.id === l.stockItemId) ?? null)
          : null;
        const isStock =
          !fullItem || !fullItem.itemType || fullItem.itemType === "stock";
        const lineGodown =
          masters.godowns.find((g) => g.id === (l.godownId || godownId)) ??
          null;
        const sug = suggestCpcForContext({
          flowType: "grn",
          postingDate: grnDate,
          costCentres: cpcContext.costCentres,
          profitCentres: cpcContext.profitCentres,
          party: fullSupplier,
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

  const handleApplyPoSources = (chosenSources: BillableProcurementSource[]) => {
    if (chosenSources.length === 0) return;
    setError(null);
    const firstSupplierId = chosenSources[0]!.supplierAccountId;
    const sameSupplier = chosenSources.filter(
      (s) => s.supplierAccountId === firstSupplierId,
    );
    if (supplierAccountId && firstSupplierId !== supplierAccountId) {
      setError(
        `PO ${sameSupplier[0]!.number} belongs to ${sameSupplier[0]!.supplierName}. All POs on a single GRN must belong to the same supplier.`,
      );
      return;
    }

    const newSources = sameSupplier.filter((s) => !linkedPoIds.includes(s.id));
    if (newSources.length === 0) {
      setPoPickerOpen(false);
      return;
    }

    const poLines = buildGrnLinesFromSources(
      newSources,
      itemsById,
      godownId || singleGodownId,
      godownNameById,
    );
    if (poLines.length === 0) {
      setError(
        "Selected Purchase Order(s) have no pending quantities to receive.",
      );
      return;
    }

    setIsDirty(true);
    setSupplierAccountId(firstSupplierId);
    setSuppliersList((prev) =>
      prev.some((p) => p.id === firstSupplierId)
        ? prev
        : [
            {
              id: firstSupplierId,
              name: sameSupplier[0]!.supplierName,
              partyType: "creditor",
              gstin: null,
              stateCode: null,
              creditPeriodDays: null,
            },
            ...prev,
          ],
    );
    setLinkedPoIds((prev) => {
      const next = [...prev];
      for (const s of newSources) {
        if (!next.includes(s.id)) next.push(s.id);
      }
      return next;
    });
    setLinkedPoNumbers((prev) => {
      const next = { ...prev };
      for (const s of newSources) {
        next[s.id] = s.number;
      }
      return next;
    });
    setPurchaseOrderId((prev) => prev || newSources[0]!.id);

    const firstLine = poLines[0];
    if (!isMultiGodown && firstLine?.poGodownId) {
      setGodownId(firstLine.poGodownId);
    } else if (!godownId && firstLine?.poGodownId) {
      setGodownId(firstLine.poGodownId);
    }
    if (!costCentreId && firstLine?.costCentreId) {
      setCostCentreId(firstLine.costCentreId);
    }
    if (!profitCentreId && firstLine?.profitCentreId) {
      setProfitCentreId(firstLine.profitCentreId);
    }

    setLines((prev) => {
      const nonBlank = prev.filter((l) => l.itemName.trim().length > 0);
      return nonBlank.length > 0 ? [...nonBlank, ...poLines] : poLines;
    });
    setPoPickerOpen(false);
  };

  const handleRemovePo = (poId: string) => {
    setIsDirty(true);
    const nextIds = linkedPoIds.filter((id) => id !== poId);
    setLinkedPoIds(nextIds);
    setPurchaseOrderId(nextIds[0] ?? "");
    setLines((prev) => {
      const remaining = prev.filter((l) => l.purchaseOrderId !== poId);
      return remaining.length > 0 ? remaining : [emptyGrnLine(singleGodownId)];
    });
  };

  const applyHeaderGodownToAllLines = () => {
    if (!godownId) return;
    setIsDirty(true);
    setLines((prev) => prev.map((l) => ({ ...l, godownId })));
  };

  const handleSelectItem = (
    idx: number,
    _itemId: string,
    item: PickerStockItem | null,
  ) => {
    if (!item) return;
    setIsDirty(true);
    const currentLine = lines[idx];
    const filled = autofillItemLine(item, "grn", currentLine?.rate ?? "0.00");
    const fullItem = masters.stockItems.find((i) => i.id === item.id) ?? item;
    const lineGodown =
      masters.godowns.find(
        (g) => g.id === (currentLine?.godownId || godownId),
      ) ?? selectedGodownObj;
    const explicitHeaderCcId = userTouchedCcRef.current ? costCentreId : null;
    const explicitHeaderPcId = userTouchedPcRef.current ? profitCentreId : null;
    const lineSug = cpcContext?.enabled
      ? suggestCpcForContext({
          flowType: "grn",
          postingDate: grnDate,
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

        const isService = fullItem.itemType === "service";
        let nextCostCentreId = l.costCentreId;
        let nextAllocs = l.allocationsJson;
        let nextCcAiFilled = l.costCentreAiFilled;
        let nextOverride = l.costCentreOverride;

        if (isService && !l.costCentreManual) {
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
        } else if (!isService && !l.costCentreOverride) {
          nextCostCentreId = null;
          nextAllocs = null;
          nextCcAiFilled = false;
          nextOverride = false;
        }

        return {
          ...l,
          stockItemId: filled.stockItemId,
          itemName: filled.itemName,
          unitSymbol: filled.unitSymbol,
          enteredUnitId: filled.unitId,
          conversionFactor: filled.conversionFactor,
          rate: filled.rate,
          isBatchWise: filled.isBatchWise,
          isSerialWise: filled.isSerialWise,
          trackExpiry: filled.trackExpiry,
          shelfLifeDays: filled.shelfLifeDays,
          profitCentreId: nextProfitCentreId,
          profitCentreAiFilled: nextPcAiFilled,
          profitCentreSourceLabel: nextPcSourceLabel,
          pendingItemProfitCentreId: nextPendingPcId,
          costCentreId: nextCostCentreId,
          allocationsJson: nextAllocs,
          costCentreAiFilled: nextCcAiFilled,
          costCentreOverride: nextOverride,
        };
      }),
    );
  };

  const updateReceived = (idx: number, nextReceived: string) => {
    setIsDirty(true);
    setLines((prev) =>
      prev.map((l, i) => {
        if (i !== idx) return l;
        const rec = safeDecimal(nextReceived);
        const rej = safeDecimal(l.rejectedQty);
        const acc = Decimal.max(0, rec.minus(rej));
        return { ...l, receivedQty: nextReceived, acceptedQty: acc.toString() };
      }),
    );
  };

  const updateRejected = (idx: number, nextRejected: string) => {
    setIsDirty(true);
    setLines((prev) =>
      prev.map((l, i) => {
        if (i !== idx) return l;
        const rec = safeDecimal(l.receivedQty);
        const rej = safeDecimal(nextRejected);
        const acc = Decimal.max(0, rec.minus(rej));
        return { ...l, rejectedQty: nextRejected, acceptedQty: acc.toString() };
      }),
    );
  };

  const updateAccepted = (idx: number, nextAccepted: string) => {
    setIsDirty(true);
    setLines((prev) =>
      prev.map((l, i) => (i === idx ? { ...l, acceptedQty: nextAccepted } : l)),
    );
  };

  // Per-row reconciliation & summary metrics
  const rowDiagnostics = useMemo(
    () =>
      lines.map((l) => {
        const rec = safeDecimal(l.receivedQty);
        const acc = safeDecimal(l.acceptedQty);
        const rej = safeDecimal(l.rejectedQty);
        const sumMismatch = !acc.plus(rej).equals(rec);
        const missingRejectionReason = rej.gt(0) && !l.rejectionReason.trim();
        const overReceipt =
          Boolean(l.pendingQty) && rec.gt(safeDecimal(l.pendingQty));
        const acceptedValue = acc.times(safeDecimal(l.rate));
        return {
          rec,
          acc,
          rej,
          sumMismatch,
          missingRejectionReason,
          overReceipt,
          acceptedValue,
        };
      }),
    [lines],
  );

  const summary = useMemo(() => {
    let acceptedValuation = new Decimal(0);
    let totalReceived = new Decimal(0);
    let totalAccepted = new Decimal(0);
    let totalRejected = new Decimal(0);
    for (const d of rowDiagnostics) {
      acceptedValuation = acceptedValuation.plus(d.acceptedValue);
      totalReceived = totalReceived.plus(d.rec);
      totalAccepted = totalAccepted.plus(d.acc);
      totalRejected = totalRejected.plus(d.rej);
    }
    return {
      acceptedValuation: acceptedValuation.toFixed(2),
      totalReceived: totalReceived.toString(),
      totalAccepted: totalAccepted.toString(),
      totalRejected: totalRejected.toString(),
    };
  }, [rowDiagnostics]);

  const validLines = useMemo(
    () => lines.filter((l) => l.itemName.trim().length > 0),
    [lines],
  );

  const disabledSubmitReason = useMemo(() => {
    if (!supplierAccountId) return "Choose a supplier to post this GRN.";
    if (!grnDate) return "Enter a valid receipt date.";
    if (supplierChallanDate && supplierChallanDate > grnDate) {
      return "Challan date cannot be after receipt date.";
    }
    if (validLines.length === 0) return "Add at least one received item line.";
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i]!;
      if (!l.itemName.trim()) continue;
      if (isMultiGodown && !l.godownId) {
        return `Row ${i + 1} (${l.itemName}): Select a godown before posting.`;
      }
      const diag = rowDiagnostics[i]!;
      if (diag.rec.lte(0)) return `Received qty must be > 0 for ${l.itemName}.`;
      if (diag.sumMismatch) {
        return `Row ${i + 1} (${l.itemName}): Accepted + Rejected must equal Received.`;
      }
      if (diag.missingRejectionReason) {
        return `Row ${i + 1} (${l.itemName}): Enter a rejection reason when rejected > 0.`;
      }
      if (isExpiryBeforeMfg(l.manufacturingDate, l.expiryDate)) {
        return `Row ${i + 1} (${l.itemName}): Expiry date cannot be earlier than manufacturing date.`;
      }
    }
    return null;
  }, [
    supplierAccountId,
    grnDate,
    supplierChallanDate,
    validLines,
    lines,
    rowDiagnostics,
    isMultiGodown,
  ]);

  const submitGrn = () => {
    if (submittingRef.current || isPending) return;
    setError(null);
    if (disabledSubmitReason) {
      setError(disabledSubmitReason);
      return;
    }
    submittingRef.current = true;
    startTransition(async () => {
      try {
        const res = await createGrnAction({
          grnDate: grnDate as IsoDate,
          purchaseOrderId: linkedPoIds[0] || purchaseOrderId || null,
          purchaseOrderIds: linkedPoIds.length > 0 ? linkedPoIds : undefined,
          idempotencyKey: idempotencyKeyRef.current,
          supplierAccountId,
          godownId: godownId || null,
          supplierChallanNo: supplierChallanNo.trim() || null,
          supplierChallanDate: supplierChallanDate
            ? (supplierChallanDate as IsoDate)
            : null,
          ewayBillNo: ewayBillNo.trim() || null,
          vehicleNo: vehicleNo.trim() || null,
          transporterName: transporterName.trim() || null,
          notes: notes.trim() || null,
          costCentreId: costCentreId || null,
          profitCentreId: profitCentreId || null,
          lines: validLines.map((l) => ({
            purchaseOrderId: l.purchaseOrderId || null,
            purchaseOrderLineId: l.purchaseOrderLineId || null,
            stockItemId: l.stockItemId || null,
            itemName: l.itemName,
            unitSymbol: l.unitSymbol || null,
            enteredQty: l.acceptedQty,
            enteredUnitId: l.enteredUnitId,
            enteredUnitSymbol: l.unitSymbol || null,
            conversionFactor: l.conversionFactor,
            ratePerEnteredUnit: l.rate,
            godownId: l.godownId || (!isMultiGodown ? godownId || null : null),
            receivedQty: l.receivedQty,
            acceptedQty: l.acceptedQty,
            rejectedQty: l.rejectedQty || "0",
            rejectionReason: l.rejectionReason.trim() || null,
            rate: l.rate,
            batchName: l.batchName.trim() || null,
            serialNumber: l.serialNumber.trim() || null,
            manufacturingDate: l.manufacturingDate
              ? (l.manufacturingDate as IsoDate)
              : null,
            expiryDate: l.expiryDate ? (l.expiryDate as IsoDate) : null,
            costCentreId: l.costCentreId ?? null,
            profitCentreId: l.profitCentreId ?? null,
            allocationsJson: l.allocationsJson ?? null,
          })),
        });
        if (!res.ok) {
          setError(res.error);
          return;
        }
        setIsDirty(false);
        if (typeof window !== "undefined") {
          window.sessionStorage.removeItem(DRAFT_STORAGE_KEY);
        }
        router.push(hrefFor(`/purchases/grn/${res.data.id}`));
        router.refresh();
      } finally {
        submittingRef.current = false;
      }
    });
  };

  const handleCancelGrn = () => {
    if (!initialGrn || isPending) return;
    setError(null);
    startTransition(async () => {
      const res = await cancelGrnAction(
        initialGrn.id,
        cancelReason || "Cancelled",
      );
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setCancelDialogOpen(false);
      router.refresh();
    });
  };

  return (
    <div
      className="flex flex-col gap-6 cd-scroll-pb"
      onKeyDown={(e) => {
        if (!isReadOnly && (e.ctrlKey || e.metaKey) && e.key === "Enter") {
          e.preventDefault();
          addLine();
        }
      }}
    >
      {/* Top action bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button
            size="sm"
            variant="tertiary"
            render={<Link href={hrefFor("/purchases/grn")} />}
          >
            <ArrowLeftIcon aria-hidden="true" />
            All GRNs
          </Button>
          {initialGrn && (
            <div className="flex items-center gap-2">
              <span className="text-base font-semibold tracking-tight text-foreground">
                {initialGrn.grnNumber}
              </span>
              <Badge
                variant={
                  initialGrn.status === "cancelled"
                    ? "destructive-light"
                    : initialGrn.status === "fully_billed"
                      ? "success-light"
                      : "info-light"
                }
              >
                {initialGrn.status.replace(/_/g, " ")}
              </Badge>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 print:hidden">
          {initialGrn && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => window.print()}
            >
              <PrinterIcon aria-hidden="true" />
              Print
            </Button>
          )}
          {initialGrn &&
            (initialGrn.status === "posted" ||
              initialGrn.status === "partially_billed") && (
              <Button
                size="sm"
                data-primary-cta=""
                render={
                  <Link
                    href={hrefFor(
                      `/purchases/bills/new?grnId=${initialGrn.id}`,
                    )}
                  />
                }
              >
                Create Purchase Bill
              </Button>
            )}
          {initialGrn && initialGrn.status === "posted" && (
            <Button
              size="sm"
              variant="primary"
              tone="critical"
              onClick={() => setCancelDialogOpen(true)}
            >
              Cancel GRN
            </Button>
          )}
        </div>
      </div>

      {error && (
        <Alert variant="error">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {!isReadOnly && (
        <RecommendedFieldsNudge
          entityType="grn"
          values={{
            supplierChallanNo,
            notes,
          }}
          onApplyPatch={(patch) => {
            if (typeof patch.supplierChallanNo === "string") {
              setSupplierChallanNo(patch.supplierChallanNo);
            }
            if (typeof patch.notes === "string") {
              setNotes(patch.notes);
            }
          }}
        />
      )}

      {masters.settings.grnAccrualEnabled ? (
        <Alert variant="info">
          <AlertDescription>
            GRN Accrual mode is active: posting this GRN books physical stock
            and credits GRN Accrual (unbilled liability), cleanly cleared when
            the supplier bill posts.
          </AlertDescription>
        </Alert>
      ) : (
        <Alert variant="info">
          <AlertDescription>
            Stock inward is recorded immediately when this GRN posts without
            creating premature GST or supplier liability entries.
          </AlertDescription>
        </Alert>
      )}

      {/* Receipt Header — aligned 12-column grid */}
      <Card>
        <CardHeader>
          <CardTitle>Receipt details</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {!isReadOnly && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-control bg-surface-subdued px-3 py-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  id="grn-po"
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    void loadPoSources();
                    setPoPickerOpen(true);
                  }}
                >
                  <FileTextIcon className="size-3.5" aria-hidden="true" />
                  <span>
                    {linkedPoIds.length > 0
                      ? "Add another PO…"
                      : "Import from Purchase Order(s)"}
                  </span>
                </Button>
                {linkedPoIds.length === 0 && eligiblePos.length > 0 && (
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {
                      (supplierAccountId
                        ? eligiblePos.filter(
                            (p) => p.supplierAccountId === supplierAccountId,
                          )
                        : eligiblePos
                      ).length
                    }{" "}
                    open POs ready to receive
                  </span>
                )}
              </div>
              {linkedPoIds.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {linkedPoIds.map((pid) => {
                    const poMeta = eligiblePos.find((p) => p.id === pid);
                    const label =
                      linkedPoNumbers[pid] ??
                      poMeta?.poNumber ??
                      (initialPo?.id === pid
                        ? initialPo.poNumber
                        : "Purchase Order");
                    return (
                      <Badge
                        key={pid}
                        variant="info-light"
                        size="xs"
                        className="gap-1"
                      >
                        <span>{label}</span>
                        <Button
                          type="button"
                          variant="tertiary"
                          size="sm"
                          className="h-auto px-0.5 py-0 text-xs"
                          aria-label={`Remove ${label}`}
                          onClick={() => handleRemovePo(pid)}
                        >
                          <XIcon className="size-3" aria-hidden="true" />
                        </Button>
                      </Badge>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
            <div className="flex flex-col gap-1.5 md:col-span-6">
              <Label htmlFor="grn-supplier" className="text-xs font-medium">
                Supplier *
              </Label>
              <PartyPicker
                id="grn-supplier"
                kind="supplier"
                parties={suppliersList}
                value={supplierAccountId}
                companyStateCode={masters.companyStateCode}
                onValueChange={(nextId) => handleSelectSupplier(nextId)}
                onPartyCreated={(created) =>
                  setSuppliersList((prev) =>
                    prev.some((p) => p.id === created.id)
                      ? prev
                      : [created, ...prev],
                  )
                }
                placeholder="Select or add supplier…"
                disabled={isReadOnly}
              />
            </div>

            <div className="flex flex-col gap-1.5 md:col-span-3">
              <Label htmlFor="grn-date" className="text-xs font-medium">
                Receipt date *
              </Label>
              <DateField
                id="grn-date"
                required
                value={grnDate}
                onChange={(val) => {
                  setIsDirty(true);
                  setGrnDate(val);
                }}
                disabled={isReadOnly}
              />
            </div>

            <div className="flex flex-col gap-1.5 md:col-span-3">
              <Label htmlFor="grn-godown" className="text-xs font-medium">
                {isMultiGodown ? "Bulk godown helper" : "Receiving godown"}
              </Label>
              <GodownPicker
                id="grn-godown"
                godowns={masters.godowns}
                value={godownId}
                aiSuggested={aiGodownFilled}
                suggested={
                  grnGodownSuggestion
                    ? {
                        id: grnGodownSuggestion.id,
                        confidenceLabel: grnGodownSuggestion.confidenceLabel,
                        reason: grnGodownSuggestion.reason,
                      }
                    : null
                }
                onValueChange={(id) => {
                  userTouchedGodownRef.current = true;
                  setAiGodownFilled(false);
                  setIsDirty(true);
                  setGodownId(id);
                }}
                placeholder="Select godown"
                allowClear
                disabled={isReadOnly}
              />
              {!isReadOnly && isMultiGodown && godownId && (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={applyHeaderGodownToAllLines}
                >
                  Set godown for all lines
                </Button>
              )}
            </div>

            {cpcContext?.enabled && (
              <div className="border-t border-border pt-3 md:col-span-12">
                <Button
                  type="button"
                  size="sm"
                  variant="tertiary"
                  onClick={() => setDefaultsOpen((v) => !v)}
                  className="text-muted-foreground"
                >
                  {defaultsOpen ? (
                    <ChevronDownIcon className="size-4" aria-hidden="true" />
                  ) : (
                    <ChevronRightIcon className="size-4" aria-hidden="true" />
                  )}
                  <span>Document default cost &amp; profit centres</span>
                  {(costCentreId || profitCentreId) && (
                    <Badge variant="info-light" size="xs">
                      Set
                    </Badge>
                  )}
                </Button>
                {defaultsOpen && (
                  <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-12">
                    <div className="flex flex-col gap-1.5 md:col-span-6">
                      <Label className="text-xs font-medium">
                        Default Cost Centre
                      </Label>
                      <CostCentrePicker
                        costCentres={cpcContext.costCentres}
                        value={costCentreId}
                        aiSuggested={aiCcFilled}
                        suggested={
                          grnCpcSuggestion.costCentre
                            ? {
                                id: grnCpcSuggestion.costCentre.id,
                                confidenceLabel:
                                  grnCpcSuggestion.costCentre.confidenceLabel,
                                reason: grnCpcSuggestion.costCentre.reason,
                              }
                            : null
                        }
                        onChange={(id) => {
                          userTouchedCcRef.current = Boolean(id);
                          setAiCcFilled(false);
                          setIsDirty(true);
                          setCostCentreId(id);
                        }}
                        postingDate={grnDate}
                        allowClear
                        disabled={isReadOnly}
                        onCreated={cpcContext.onCreateCostCentre}
                      />
                      <p className="text-caption text-muted-foreground">
                        Fallback for new service rows when item has no default.
                      </p>
                    </div>
                    <div className="flex flex-col gap-1.5 md:col-span-6">
                      <Label className="text-xs font-medium">
                        Default Profit Centre
                      </Label>
                      <ProfitCentrePicker
                        profitCentres={cpcContext.profitCentres}
                        value={profitCentreId}
                        aiSuggested={aiPcFilled}
                        suggested={
                          grnCpcSuggestion.profitCentre
                            ? {
                                id: grnCpcSuggestion.profitCentre.id,
                                confidenceLabel:
                                  grnCpcSuggestion.profitCentre.confidenceLabel,
                                reason: grnCpcSuggestion.profitCentre.reason,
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
                        postingDate={grnDate}
                        allowClear
                        disabled={isReadOnly}
                        onCreated={cpcContext.onCreateProfitCentre}
                      />
                      <p className="text-caption text-muted-foreground">
                        Used only when selected item &amp; group have no Profit
                        Centre.
                      </p>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Collapsible Transport & Challan Details */}
          <div className="border-t border-border pt-3">
            <Button
              type="button"
              variant="tertiary"
              size="sm"
              onClick={() => setTransportOpen((v) => !v)}
              className="gap-1.5 px-1 text-xs font-medium text-muted-foreground hover:text-foreground"
            >
              {transportOpen ? (
                <ChevronDownIcon className="size-3.5" aria-hidden="true" />
              ) : (
                <ChevronRightIcon className="size-3.5" aria-hidden="true" />
              )}
              Challan, e-Way bill &amp; transport details (optional)
            </Button>

            {transportOpen && (
              <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-12">
                <div className="flex flex-col gap-1.5 md:col-span-3">
                  <Label htmlFor="grn-challan" className="text-xs font-medium">
                    Supplier challan / DC #
                  </Label>
                  <Input
                    id="grn-challan"
                    size="sm"
                    value={supplierChallanNo}
                    onChange={(e) => {
                      setIsDirty(true);
                      setSupplierChallanNo(e.target.value);
                    }}
                    placeholder="e.g. DC-2026-44"
                    disabled={isReadOnly}
                  />
                </div>

                <div className="flex flex-col gap-1.5 md:col-span-3">
                  <Label
                    htmlFor="grn-challan-date"
                    className="text-xs font-medium"
                  >
                    Challan date
                  </Label>
                  <DateField
                    id="grn-challan-date"
                    value={supplierChallanDate}
                    max={grnDate}
                    invalid={Boolean(
                      supplierChallanDate && supplierChallanDate > grnDate,
                    )}
                    onChange={(val) => {
                      setIsDirty(true);
                      setSupplierChallanDate(val);
                    }}
                    disabled={isReadOnly}
                  />
                </div>

                <div className="flex flex-col gap-1.5 md:col-span-2">
                  <Label htmlFor="grn-eway" className="text-xs font-medium">
                    e-Way bill #
                  </Label>
                  <Input
                    id="grn-eway"
                    size="sm"
                    value={ewayBillNo}
                    onChange={(e) => {
                      setIsDirty(true);
                      setEwayBillNo(e.target.value);
                    }}
                    placeholder="12-digit EWB"
                    disabled={isReadOnly}
                  />
                </div>

                <div className="flex flex-col gap-1.5 md:col-span-2">
                  <Label htmlFor="grn-vehicle" className="text-xs font-medium">
                    Vehicle #
                  </Label>
                  <Input
                    id="grn-vehicle"
                    size="sm"
                    value={vehicleNo}
                    onChange={(e) => {
                      setIsDirty(true);
                      setVehicleNo(e.target.value);
                    }}
                    placeholder="MH12AB1234"
                    disabled={isReadOnly}
                  />
                </div>

                <div className="flex flex-col gap-1.5 md:col-span-2">
                  <Label
                    htmlFor="grn-transporter"
                    className="text-xs font-medium"
                  >
                    Transporter
                  </Label>
                  <Input
                    id="grn-transporter"
                    size="sm"
                    value={transporterName}
                    onChange={(e) => {
                      setIsDirty(true);
                      setTransporterName(e.target.value);
                    }}
                    placeholder="Carrier name"
                    disabled={isReadOnly}
                  />
                </div>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Received Quantities & Inspection Grid */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CardTitle>Received quantities &amp; inspection</CardTitle>
            <span className="text-xs text-muted-foreground">
              Received = Accepted + Rejected
            </span>
          </div>
          {!isReadOnly && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={addLine}
            >
              <PlusIcon className="size-3.5" aria-hidden="true" />
              Add line
            </Button>
          )}
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {/* Spacious 2-tier Shopify + QuickBooks GRN Line Rows (zero horizontal clipping) */}
          <div data-grn-line-list="" className="flex flex-col">
            <div className="hidden items-center gap-3 border-b border-border pb-2 text-xs font-medium text-muted-foreground md:flex">
              <div className="min-w-0 flex-1">Item</div>
              <div className="w-24 shrink-0">Unit</div>
              <div className="w-20 shrink-0 text-right">Received</div>
              <div className="w-20 shrink-0 text-right">Accepted</div>
              <div className="w-20 shrink-0 text-right">Rejected</div>
              <div className="w-28 shrink-0 text-right">Rate (₹)</div>
              <div className="w-28 shrink-0 text-right">Accepted value</div>
              {!isReadOnly && (
                <div className="w-10 shrink-0" aria-hidden="true" />
              )}
            </div>

            <div className="divide-y divide-border/60">
              {lines.map((line, idx) => {
                const diag = rowDiagnostics[idx]!;
                const showTracking =
                  line.isBatchWise ||
                  line.trackExpiry ||
                  line.isSerialWise ||
                  line.showTrackingOverride ||
                  Boolean(
                    line.batchName ||
                    line.serialNumber ||
                    line.manufacturingDate ||
                    line.expiryDate,
                  );

                const lineStockItem = line.stockItemId
                  ? (masters.stockItems.find(
                      (i) => i.id === line.stockItemId,
                    ) ??
                    itemsList.find((i) => i.id === line.stockItemId) ??
                    null)
                  : null;
                const lineGodown =
                  masters.godowns.find(
                    (g) => g.id === (line.godownId || godownId),
                  ) ?? selectedGodownObj;
                const lineCpcSug = cpcContext?.enabled
                  ? suggestCpcForContext({
                      flowType: "grn",
                      postingDate: grnDate,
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
                      documentDefaultProfitCentreId: userTouchedPcRef.current
                        ? profitCentreId
                        : null,
                      companyDefaultProfitCentreId:
                        cpcContext.settings?.defaultProfitCentreId ?? null,
                    })
                  : null;

                const pcSuggestions: CentrePickerSuggestion[] = [];
                if (lineCpcSug?.profitCentre) {
                  pcSuggestions.push({
                    id: lineCpcSug.profitCentre.id,
                    confidenceLabel: lineCpcSug.profitCentre.confidenceLabel,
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
                  lineStockItem && lineStockItem.itemType !== "service",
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
                        onAllowOverride: !isReadOnly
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

                const showPcPicker =
                  Boolean(cpcContext?.enabled) &&
                  cpcContext?.settings?.trackProfitCentres !== false;
                const showCcPicker =
                  Boolean(cpcContext?.enabled) &&
                  cpcContext?.settings?.trackCostCentres !== false;
                const hasMetaBadges = Boolean(
                  line.pendingQty || line.unitSymbol || line.poNumber,
                );
                const pendingPcName = line.pendingItemProfitCentreId
                  ? (cpcContext?.profitCentres.find(
                      (p) => p.id === line.pendingItemProfitCentreId,
                    )?.name ?? null)
                  : null;

                return (
                  <div
                    key={line.key}
                    data-grn-line-row=""
                    className="flex flex-col gap-2.5 py-3 first:pt-2 last:pb-1"
                  >
                    {/* Tier 1: Primary Item, Qty Inspection, Rate & Accepted Value */}
                    <div className="flex flex-col gap-2 md:flex-row md:items-center md:gap-3">
                      <div className="min-w-0 flex-1">
                        <ItemPicker
                          id={`grn-item-${idx}`}
                          context="grn"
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
                          disabled={isReadOnly}
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap md:shrink-0 md:gap-3">
                        <div className="w-24 shrink-0">
                          <ItemUnitSelect
                            item={lineStockItem}
                            transactionKind="purchase"
                            valueUnitId={line.enteredUnitId}
                            valueUnitSymbol={line.unitSymbol}
                            ariaLabel={`Row ${idx + 1} unit`}
                            disabled={isReadOnly}
                            onUnitChange={(sel) => {
                              setIsDirty(true);
                              setLines((p) =>
                                p.map((x, i) =>
                                  i === idx
                                    ? {
                                        ...x,
                                        enteredUnitId: sel.unitId,
                                        unitSymbol: sel.unitSymbol,
                                        conversionFactor:
                                          sel.conversionFactorToBase,
                                        rate: sel.resolvedRate || x.rate,
                                      }
                                    : x,
                                ),
                              );
                            }}
                          />
                        </div>
                        <div className="w-20 shrink-0">
                          <Input
                            aria-label={`Row ${idx + 1} received quantity`}
                            size="sm"
                            inputMode="decimal"
                            className="text-right tabular-nums"
                            value={line.receivedQty}
                            onChange={(e) =>
                              updateReceived(idx, e.target.value)
                            }
                            disabled={isReadOnly}
                          />
                        </div>

                        <div className="w-20 shrink-0">
                          <Input
                            aria-label={`Row ${idx + 1} accepted quantity`}
                            size="sm"
                            inputMode="decimal"
                            aria-invalid={diag.sumMismatch || undefined}
                            className="text-right tabular-nums"
                            value={line.acceptedQty}
                            onChange={(e) =>
                              updateAccepted(idx, e.target.value)
                            }
                            disabled={isReadOnly}
                          />
                        </div>

                        <div className="w-20 shrink-0">
                          <Input
                            aria-label={`Row ${idx + 1} rejected quantity`}
                            size="sm"
                            inputMode="decimal"
                            aria-invalid={diag.sumMismatch || undefined}
                            className="text-right tabular-nums"
                            value={line.rejectedQty}
                            onChange={(e) =>
                              updateRejected(idx, e.target.value)
                            }
                            disabled={isReadOnly}
                          />
                        </div>

                        <div className="w-28 shrink-0">
                          <Input
                            aria-label={`Row ${idx + 1} rate`}
                            size="sm"
                            inputMode="decimal"
                            className="text-right tabular-nums"
                            value={line.rate}
                            onChange={(e) => {
                              setIsDirty(true);
                              setLines((p) =>
                                p.map((x, i) =>
                                  i === idx
                                    ? { ...x, rate: e.target.value }
                                    : x,
                                ),
                              );
                            }}
                            disabled={isReadOnly}
                          />
                        </div>

                        <div
                          data-grn-line-total=""
                          className="w-28 shrink-0 whitespace-nowrap text-right text-sm font-semibold tabular-nums text-foreground"
                        >
                          <Money
                            value={diag.acceptedValue.toFixed(2)}
                            tabular
                          />
                        </div>

                        {!isReadOnly && (
                          <div
                            data-grn-line-actions=""
                            className="flex w-10 shrink-0 items-center justify-end"
                          >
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
                                  className="size-3.5"
                                  aria-hidden="true"
                                />
                              </Button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Inline qty / tracking diagnostics */}
                    {(diag.sumMismatch ||
                      diag.overReceipt ||
                      diag.rej.gt(0) ||
                      showTracking) && (
                      <div className="flex flex-col gap-2 rounded-control bg-surface-subdued/60 px-3 py-2 text-xs">
                        {diag.sumMismatch && (
                          <p role="alert" className="text-destructive">
                            Accepted + Rejected (
                            {diag.acc.plus(diag.rej).toString()}) must equal
                            Received ({diag.rec.toString()}).
                          </p>
                        )}
                        {diag.overReceipt && (
                          <p className="text-muted-foreground">
                            Exceeds PO pending qty ({line.pendingQty}).
                          </p>
                        )}
                        {diag.rej.gt(0) && (
                          <div className="max-w-md">
                            <Input
                              aria-label={`Row ${idx + 1} rejection reason`}
                              size="sm"
                              aria-invalid={
                                diag.missingRejectionReason || undefined
                              }
                              placeholder="Rejection reason (required)"
                              value={line.rejectionReason}
                              onChange={(e) => {
                                setIsDirty(true);
                                setLines((p) =>
                                  p.map((x, i) =>
                                    i === idx
                                      ? {
                                          ...x,
                                          rejectionReason: e.target.value,
                                        }
                                      : x,
                                  ),
                                );
                              }}
                              disabled={isReadOnly}
                            />
                          </div>
                        )}
                        {showTracking && (
                          <div className="flex flex-col gap-1.5">
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                              <Input
                                aria-label={`Row ${idx + 1} batch number`}
                                size="sm"
                                placeholder="Batch #"
                                value={line.batchName}
                                onChange={(e) => {
                                  setIsDirty(true);
                                  setLines((p) =>
                                    p.map((x, i) =>
                                      i === idx
                                        ? { ...x, batchName: e.target.value }
                                        : x,
                                    ),
                                  );
                                }}
                                disabled={isReadOnly}
                              />
                              <Input
                                aria-label={`Row ${idx + 1} serial number`}
                                size="sm"
                                placeholder="Serial #"
                                value={line.serialNumber}
                                onChange={(e) => {
                                  setIsDirty(true);
                                  setLines((p) =>
                                    p.map((x, i) =>
                                      i === idx
                                        ? { ...x, serialNumber: e.target.value }
                                        : x,
                                    ),
                                  );
                                }}
                                disabled={isReadOnly}
                              />
                              <DateField
                                ariaLabel={`Row ${idx + 1} manufacturing date`}
                                placeholder="Mfg date"
                                value={line.manufacturingDate}
                                onChange={(val) => {
                                  setIsDirty(true);
                                  setLines((p) =>
                                    p.map((x, i) => {
                                      if (i !== idx) return x;
                                      const nextMfg = val ?? "";
                                      const suggestedExp =
                                        !x.expiryDate && x.shelfLifeDays
                                          ? (suggestExpiryFromMfg(
                                              nextMfg,
                                              x.shelfLifeDays,
                                            ) ?? "")
                                          : x.expiryDate;
                                      return {
                                        ...x,
                                        manufacturingDate: nextMfg,
                                        expiryDate: suggestedExp,
                                      };
                                    }),
                                  );
                                }}
                                disabled={isReadOnly}
                              />
                              <DateField
                                ariaLabel={`Row ${idx + 1} expiry date`}
                                placeholder="Expiry date"
                                value={line.expiryDate}
                                onChange={(val) => {
                                  setIsDirty(true);
                                  setLines((p) =>
                                    p.map((x, i) =>
                                      i === idx
                                        ? { ...x, expiryDate: val ?? "" }
                                        : x,
                                    ),
                                  );
                                }}
                                disabled={isReadOnly}
                              />
                            </div>
                            {isExpiryBeforeMfg(
                              line.manufacturingDate,
                              line.expiryDate,
                            ) && (
                              <p role="alert" className="text-destructive">
                                Expiry date cannot be earlier than manufacturing
                                date.
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Tier 2: Godown, Controlling Centres, Tracking toggle & PO tags */}
                    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-control bg-surface-subdued px-3 py-2 text-xs">
                      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-2">
                        {isMultiGodown && (
                          <div className="flex min-w-0 items-center gap-1.5">
                            <span className="shrink-0 text-muted-foreground">
                              Godown *
                            </span>
                            <div className="w-40 min-w-0">
                              <GodownPicker
                                id={`grn-line-godown-${idx}`}
                                godowns={masters.godowns}
                                value={line.godownId}
                                onValueChange={(nextGodownId) => {
                                  setIsDirty(true);
                                  setLines((prev) =>
                                    prev.map((row, rowIdx) =>
                                      rowIdx === idx
                                        ? { ...row, godownId: nextGodownId }
                                        : row,
                                    ),
                                  );
                                }}
                                placeholder="Select godown"
                                allowClear={false}
                                disabled={isReadOnly}
                              />
                            </div>
                            {line.poGodownId &&
                              line.godownId &&
                              line.godownId !== line.poGodownId && (
                                <Badge variant="warning-light" size="xs">
                                  Differs from PO (
                                  {line.poGodownName ||
                                    godownNameById.get(line.poGodownId) ||
                                    "PO"}
                                  )
                                </Badge>
                              )}
                          </div>
                        )}

                        {showPcPicker && cpcContext && (
                          <div className="flex min-w-0 max-w-xs items-center gap-1.5">
                            <span className="shrink-0 text-muted-foreground">
                              Profit centre
                            </span>
                            <div className="min-w-0 flex-1">
                              <ProfitCentrePicker
                                size="xs"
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
                                            profitCentreManual:
                                              Boolean(nextPcId),
                                            profitCentreSourceLabel: nextPcId
                                              ? "Manual"
                                              : null,
                                            pendingItemProfitCentreId: null,
                                          }
                                        : x,
                                    ),
                                  );
                                }}
                                postingDate={grnDate}
                                allowClear
                                disabled={isReadOnly}
                                placeholder="Profit centre…"
                                ariaLabel={`Row ${idx + 1} profit centre`}
                                onCreated={cpcContext.onCreateProfitCentre}
                              />
                            </div>
                            {line.profitCentreId &&
                              line.profitCentreSourceLabel && (
                                <span className="shrink-0 text-2xs text-muted-foreground">
                                  {line.profitCentreSourceLabel}
                                </span>
                              )}
                            {line.pendingItemProfitCentreId &&
                              pendingPcName && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="tertiary"
                                  className="h-auto shrink-0 px-1.5 py-0.5 text-2xs text-ai"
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
                                              pendingItemProfitCentreId: null,
                                            }
                                          : x,
                                      ),
                                    );
                                  }}
                                >
                                  Update to {pendingPcName}
                                </Button>
                              )}
                          </div>
                        )}

                        {showCcPicker && cpcContext && (
                          <div className="flex min-w-0 max-w-xs items-center gap-1.5">
                            <span className="shrink-0 text-muted-foreground">
                              Cost centre
                            </span>
                            <div className="min-w-0 flex-1">
                              <CostCentrePicker
                                size="xs"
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
                                postingDate={grnDate}
                                allowClear
                                disabled={isReadOnly}
                                placeholder="Cost centre…"
                                ariaLabel={`Row ${idx + 1} cost centre`}
                                onCreated={cpcContext.onCreateCostCentre}
                              />
                            </div>
                          </div>
                        )}

                        {!showTracking && !isReadOnly && (
                          <Button
                            type="button"
                            size="sm"
                            variant="tertiary"
                            onClick={() =>
                              setLines((p) =>
                                p.map((x, i) =>
                                  i === idx
                                    ? { ...x, showTrackingOverride: true }
                                    : x,
                                ),
                              )
                            }
                            className="h-auto px-1.5 py-0.5 text-xs text-muted-foreground"
                          >
                            + Batch / Serial
                          </Button>
                        )}
                      </div>

                      {lineStockItem && (
                        <LineMultiUnitHint
                          item={lineStockItem}
                          enteredQty={line.acceptedQty}
                          enteredUnitId={line.enteredUnitId}
                          enteredUnitSymbol={line.unitSymbol}
                          conversionFactor={line.conversionFactor}
                        />
                      )}

                      {hasMetaBadges && (
                        <div className="ms-auto flex shrink-0 flex-wrap items-center gap-1.5 text-muted-foreground">
                          {line.poNumber && (
                            <Badge variant="info-light" size="xs">
                              {line.poNumber}
                            </Badge>
                          )}
                          {line.unitSymbol && (
                            <span>Unit: {line.unitSymbol}</span>
                          )}
                          {line.pendingQty && (
                            <Badge
                              variant={
                                diag.overReceipt ? "warning-light" : "neutral"
                              }
                              size="xs"
                            >
                              PO pending: {line.pendingQty}
                            </Badge>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 border-t border-border pt-4 md:grid-cols-12">
            <div className="flex flex-col gap-1.5 md:col-span-7">
              <Label htmlFor="grn-notes" className="text-xs font-medium">
                Inspection notes
              </Label>
              <Textarea
                id="grn-notes"
                rows={2}
                value={notes}
                onChange={(e) => {
                  setIsDirty(true);
                  setNotes(e.target.value);
                }}
                placeholder="Quality remarks, damaged packaging notes, or warehouse instructions…"
                disabled={isReadOnly}
              />
            </div>

            <div className="flex flex-col gap-1.5 rounded-md bg-muted/40 p-4 text-sm md:col-span-5">
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>Total received / accepted / rejected</span>
                <span className="tabular-nums font-medium text-foreground">
                  {summary.totalReceived} / {summary.totalAccepted} /{" "}
                  {summary.totalRejected}
                </span>
              </div>
              <div className="mt-1 flex justify-between border-t border-border pt-2 text-sm font-semibold text-foreground">
                <span>Accepted goods valuation</span>
                <Money value={summary.acceptedValuation} tabular />
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {initialGrn && initialGrn.linkedBills.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>
              Linked Purchase Bills ({initialGrn.linkedBills.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {initialGrn.linkedBills.map((b) => (
              <div
                key={b.voucherId}
                className="flex items-center justify-between border-b border-border/50 pb-2 text-xs last:border-0"
              >
                <div className="flex items-center gap-2">
                  <Link
                    href={hrefFor(`/vouchers/${b.voucherId}`)}
                    className="font-medium text-primary hover:underline"
                  >
                    {b.voucherNumber}
                  </Link>
                  <DateText value={b.date} />
                </div>
                <Money value={b.totalAmount} tabular />
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Grounded totals & action bar (clears Notes/Totals and floating Scout dock) */}
      {!isReadOnly && (
        <div
          data-form-footer=""
          className="flex flex-wrap items-center justify-between gap-3 rounded-frame bg-card px-card-pad py-3.5 shadow-container print:hidden"
        >
          <div className="flex flex-col gap-0.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <span>Accepted valuation:</span>
              <Money value={summary.acceptedValuation} tabular />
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

          <Button
            type="button"
            size="sm"
            data-primary-cta=""
            onClick={submitGrn}
            disabled={isPending || Boolean(disabledSubmitReason)}
            loading={isPending}
          >
            Post Goods Receipt Note
          </Button>
        </div>
      )}

      <Dialog open={cancelDialogOpen} onOpenChange={setCancelDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cancel Goods Receipt Note</DialogTitle>
            <DialogDescription>
              Reverses stock inward movements and restores pending quantities on
              any linked Purchase Order.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="grn-cancel-reason" className="text-xs font-medium">
              Cancellation reason
            </Label>
            <Textarea
              id="grn-cancel-reason"
              rows={2}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="e.g. Wrong consignment logged"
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
              tone="critical"
              onClick={handleCancelGrn}
              disabled={isPending}
            >
              Confirm cancel
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <GrnPrint
        grnNumber={initialGrn?.grnNumber ?? "DRAFT"}
        grnDate={grnDate}
        supplierName={
          suppliersList.find((s) => s.id === supplierAccountId)?.name ??
          initialGrn?.supplierName ??
          "Supplier"
        }
        poNumber={
          initialGrn?.poNumbers?.join(", ") ||
          initialGrn?.poNumber ||
          (linkedPoIds.length > 0
            ? linkedPoIds
                .map((id) => linkedPoNumbers[id] ?? "Purchase Order")
                .join(", ")
            : null) ||
          initialPo?.poNumber ||
          null
        }
        godownName={godownNameById.get(godownId) ?? null}
        challanNumber={initialGrn?.supplierChallanNo ?? null}
        vehicleNumber={initialGrn?.vehicleNo ?? null}
        notes={initialGrn?.notes ?? null}
        lines={lines
          .filter((l) => l.itemName.trim().length > 0)
          .map((l) => ({
            key: l.key,
            itemName: l.itemName,
            unitSymbol: l.unitSymbol || null,
            conversionFactor: l.conversionFactor,
            baseUnit:
              (l.stockItemId
                ? itemsList.find((i) => i.id === l.stockItemId)?.unitSymbol
                : null) ?? null,
            receivedQty: l.receivedQty,
            acceptedQty: l.acceptedQty,
            rejectedQty: l.rejectedQty,
            batchNo: l.batchName || null,
          }))}
      />

      {!isReadOnly && (
        <ProcurementSourcePickerDialog
          open={poPickerOpen}
          onOpenChange={setPoPickerOpen}
          allowedSourceTypes={["po"]}
          mode="receive"
          supplierAccountId={supplierAccountId}
          excludedKeys={linkedPoIds.map((id) => `po:${id}`)}
          sources={poSources}
          isFetching={poFetching}
          fetchError={poFetchError}
          onRetry={() => void loadPoSources()}
          onApply={handleApplyPoSources}
        />
      )}
    </div>
  );
}
