"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useReducer,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import {
  createDefaultItemFormData,
  findHsnEntry,
  formatZodItemErrors,
  itemFormSchema,
  suggestHsnMatches,
  PACKED_DIMENSIONS_CUSTOM_FIELD_KEY,
  customFieldRowSchema,
  packedDimensionsSchema,
  type FieldProvenance,
  type ItemFormData,
  type ItemTabId,
} from "@indisoftpro/contracts";
import type { HsnSuggestion, StockItemRow } from "@indisoftpro/services/stock";
import {
  useDuplicateCheck,
  type DuplicateCheckState,
} from "@/components/duplicates/use-duplicate-check";
import { useAssistantPageContext } from "@/components/shell/ai-panel-context";
import { useAiFormAutofill } from "@/hooks/use-ai-form-autofill";
import type { MissingMasterCandidate } from "@/lib/ai/form-autofill-engine";
import {
  clearDraftAction,
  saveDraftAction,
  saveItemAction,
  saveItemWithMissingMastersAction,
  suggestHsnAction,
} from "../../actions";
import { itemEditorReducer } from "../state/item-reducer";
import type {
  ItemEditorAction,
  ItemEditorBundle,
  ItemEditorState,
} from "../state/types";

interface ItemContextValue {
  state: ItemEditorState;
  dispatch: React.Dispatch<ItemEditorAction>;
  bundle: ItemEditorBundle;
  item: StockItemRow | null;
  isNew: boolean;
  missingMasters: MissingMasterCandidate[];
  skippedMissingKeys: Set<string>;
  toggleMissingMaster: (key: string) => void;
  aiAutofillLoading: boolean;
  saveForm: (options?: {
    stayOnPage?: boolean;
    addAnother?: boolean;
  }) => Promise<boolean>;
  resetForm: () => void;
  justSaved: boolean;
  discardDraft: () => Promise<void>;
  restoreDraft: () => void;
  autosaveStatus: "idle" | "saving" | "saved";
  lastSavedAt: string | null;
  duplicateCheck: DuplicateCheckState;
}

export function missingMasterKey(m: MissingMasterCandidate): string {
  return `${m.kind}:${m.name.toLowerCase()}`;
}

const ItemContext = createContext<ItemContextValue | null>(null);

function itemToFormData(
  item: StockItemRow,
  _bundle: ItemEditorBundle,
): ItemFormData {
  const customFieldsList: Array<{
    key: string;
    value: string;
    type: "text" | "number" | "boolean" | "date";
  }> = [];
  let packedDimensions: ItemFormData["packedDimensions"] = {
    length: "",
    width: "",
    height: "",
    unit: "cm",
  };
  if (item.customFields) {
    try {
      const parsed: unknown = JSON.parse(item.customFields);
      if (Array.isArray(parsed)) {
        for (const field of parsed) {
          const result = customFieldRowSchema.safeParse(field);
          if (!result.success) continue;

          if (result.data.key === PACKED_DIMENSIONS_CUSTOM_FIELD_KEY) {
            try {
              const dimensions = packedDimensionsSchema.safeParse(
                JSON.parse(result.data.value),
              );
              if (dimensions.success) packedDimensions = dimensions.data;
            } catch {
              // Ignore malformed legacy custom-field metadata.
            }
          } else {
            customFieldsList.push(result.data);
          }
        }
      }
    } catch {
      // ignore
    }
  }

  return {
    id: item.id,
    name: item.name || "",
    alias: item.alias || null,
    partNumber: item.mpn || null,
    description: item.description || null,
    stockGroupId: item.stockGroupId || null,
    stockCategoryId: item.stockCategoryId || null,
    unitId: item.unitId || null,
    hasAltUnit: Boolean(item.altUnit),
    altUnitId: null,
    altUnitName: item.altUnit || null,
    altUnit: item.altUnit || null,
    altConversion: item.altConversion || null,
    unitConversions: (item.unitConversions ?? []).map((conv, idx) => ({
      altUnitId: conv.altUnitId,
      factor: conv.factor,
      sortOrder: conv.sortOrder ?? idx,
    })),
    packedDimensions,
    hsnSac: item.hsnSac || null,
    sellingPrice: item.sellingPrice || null,
    buyingPrice: item.buyingPrice || null,
    mrp: item.mrp || null,
    reorderLevel: item.reorderLevel || null,
    reorderQuantity: null,
    safetyStock: null,
    minOrderQty: item.minimumOrderQty || null,
    minimumOrderQty: item.minimumOrderQty || null,
    openingQuantity: item.openingQuantity || "0",
    openingRate: item.openingRate || "0.00",
    openingValue: item.openingValue || "0.00",
    openingDate: "2026-04-01",
    godownId: null,
    openingPoId: item.openingPoId ?? null,
    openingGrnId: item.openingGrnId ?? null,
    gstRate: item.gstRate || null,
    gstSupplyType: (item.gstSupplyType as "goods" | "services") || "goods",
    taxInclusive: item.taxInclusive ?? false,
    taxability: item.taxability || "taxable",
    reverseCharge: item.reverseCharge ?? false,
    itcEligibility:
      (item.itcEligibility as "eligible" | "ineligible" | "blocked") ||
      "eligible",
    isManualTaxAcknowledged: false,
    cessRate: item.cessRate || "0.00",
    status: (item.status as "active" | "draft" | "archived") || "active",
    itemType: (item.itemType as "stock" | "service" | "non-stock") || "stock",
    preferredSupplierId: item.preferredSupplierId || null,
    supplierPartNumber: item.supplierPartNumber || null,
    salespersonId: item.salespersonId || null,
    salesGroupId: item.salesGroupId || null,
    purchasingGroupId: item.purchasingGroupId || null,
    version: item.version ?? 1,
    attachments: item.attachments || [],
    invoiceTemplate: item.invoiceTemplate || "standard",
    tags: item.tags || [],
    media: item.media || [],
    barcode: item.barcode || null,
    eanUpc: null,
    mpn: item.mpn || null,
    brand: item.brand || null,
    asin: null,
    countryOfOrigin: item.countryOfOrigin || "IN",
    customsTariffDuty: null,
    eInvoiceApplicable: true,
    eWayBillThresholdOverride: null,
    mrpBasedTax: false,
    abatementRate: "0.00",
    valuationMethod:
      item.valuationMethod === "fifo"
        ? "fifo"
        : item.valuationMethod === "standard"
          ? "standard"
          : "weighted_average",
    standardCost: item.buyingPrice || null,
    incomeAccountId: item.incomeAccountId || null,
    expenseAccountId: item.expenseAccountId || null,
    assetAccountId: item.assetAccountId || null,
    trackInventory: item.itemType !== "service",
    allowNegativeStock: item.allowNegativeStock ?? false,
    sellOutOfStock: item.sellOutOfStock ?? false,
    isBatchWise: item.isBatchWise ?? false,
    isSerialWise: item.isSerialWise ?? false,
    hasBatchTracking: item.isBatchWise ?? false,
    hasSerialTracking: item.isSerialWise ?? false,
    trackExpiry: false,
    shelfLifeDays: null,
    minSalesQty: item.minSalesQty || null,
    maxSalesQty: item.maxSalesQty || null,
    salesDescription: item.salesDescription || null,
    purchaseDescription: item.purchaseDescription || null,
    leadTimeDays: item.leadTimeDays ?? null,
    defaultSalesUnit: item.defaultSalesUnit || null,
    defaultPurchaseUnit: item.defaultPurchaseUnit || null,
    customFields: customFieldsList,
    notes: item.notes || null,
    variants: item.variants || [],
    isBomActive: Boolean(item.bomComponents && item.bomComponents.length > 0),
    productionUnit: "1 Unit",
    byProducts: null,
    bomComponents: item.bomComponents || [],
    suppliers: item.suppliers || [],
  };
}

export function ItemContextProvider({
  children,
  bundle,
  item = null,
  isNew,
  initialType = "stock",
  initialHsn,
  initialName,
}: {
  children: React.ReactNode;
  bundle: ItemEditorBundle;
  item?: StockItemRow | null;
  isNew: boolean;
  initialType?: string;
  initialHsn?: string;
  initialName?: string;
}) {
  const router = useRouter();
  const draftKey = `item-form-draft-${item?.id || "new"}`;

  const cleanInitialHsn = initialHsn?.trim() || "";
  const curatedHsn = cleanInitialHsn ? findHsnEntry(cleanInitialHsn) : null;
  const effectiveInitialType =
    curatedHsn?.isService || cleanInitialHsn.startsWith("99")
      ? "service"
      : initialType;

  const initialData: ItemFormData = item
    ? itemToFormData(item, bundle)
    : {
        ...createDefaultItemFormData({
          initialType:
            (effectiveInitialType as "stock" | "service" | "non-stock") ||
            "stock",
        }),
        ...(initialName?.trim() ? { name: initialName.trim() } : {}),
        ...(cleanInitialHsn
          ? {
              hsnSac: cleanInitialHsn,
              gstRate: curatedHsn?.gstRate ?? "18",
              gstSupplyType:
                curatedHsn?.isService || cleanInitialHsn.startsWith("99")
                  ? ("services" as const)
                  : ("goods" as const),
            }
          : {}),
      };

  const initialProvenance: Record<string, FieldProvenance> = {};
  for (const key of Object.keys(initialData)) {
    const val = initialData[key as keyof ItemFormData];
    const hasValue =
      val !== null &&
      val !== undefined &&
      (typeof val !== "string" || val.trim() !== "");
    initialProvenance[key] = { source: item && hasValue ? "user" : "default" };
  }

  const [state, dispatch] = useReducer(itemEditorReducer, {
    data: initialData,
    provenance: initialProvenance,
    activeTab: "overview",
    activeGuideStepId: "basic-details",
    dirty: false,
    isSaving: false,
    saveError: null,
    errors: {},
    suggestions: [],
    isLoadingSuggestions: false,
    dismissedSuggestions: new Set<string>(),
    assistantOpen: true,
    draftAvailable: null,
  });
  const saveInFlightRef = useRef(false);
  const savedNewItemRef = useRef(false);
  const initialSnapshotRef = useRef<ItemFormData>(initialData);

  const [justSaved, setJustSaved] = useState(false);
  const justSavedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [autosaveStatus, setAutosaveStatus] = useState<
    "idle" | "saving" | "saved"
  >("idle");
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (justSavedTimerRef.current) clearTimeout(justSavedTimerRef.current);
    };
  }, []);

  const duplicateCheck = useDuplicateCheck({
    entity: "stock_item",
    candidate: {
      name: state.data.name,
      alias: state.data.alias,
      barcode: state.data.barcode,
    },
    excludeId: item?.id ?? null,
  });

  // Check for saved draft on mount
  useEffect(() => {
    try {
      let draftPayload = bundle.draft;
      if (!draftPayload && typeof window !== "undefined") {
        draftPayload = localStorage.getItem(draftKey);
      }
      if (draftPayload) {
        const parsed = JSON.parse(draftPayload) as {
          data: ItemFormData;
          provenance?: Record<string, FieldProvenance>;
          timestamp: number;
        };
        if (parsed.data && parsed.data.name) {
          dispatch({
            type: "SET_DRAFT_AVAILABLE",
            // Draft hydration fallback timestamp inside useEffect (not render).
            draft: {
              data: parsed.data,
              timestamp: parsed.timestamp || Date.now(),
            },
          });
        }
      }
    } catch {
      // Ignore invalid draft
    }
  }, [bundle.draft, draftKey]);

  // Autosave when dirty (debounced 1.5s)
  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  useEffect(() => {
    if (!state.dirty) return;

    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
    }

    saveTimeoutRef.current = setTimeout(async () => {
      setAutosaveStatus("saving");
      try {
        const payload = JSON.stringify({
          data: state.data,
          provenance: state.provenance,
          // Autosave debounced effect timestamp for localStorage/server draft sync.
          timestamp: Date.now(),
        });
        await saveDraftAction(draftKey, payload);
        if (typeof window !== "undefined") {
          localStorage.setItem(draftKey, payload);
        }
        setAutosaveStatus("saved");
        const now = new Date();
        setLastSavedAt(
          now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        );
      } catch {
        setAutosaveStatus("idle");
      }
    }, 1500);

    return () => {
      if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    };
  }, [state.dirty, state.data, state.provenance, draftKey]);

  const resolvedUnitLabel =
    bundle.units.find((u) => u.id === state.data.unitId)?.symbol ??
    bundle.units.find((u) => u.id === state.data.unitId)?.name ??
    undefined;
  const resolvedGroupLabel =
    bundle.groups.find((g) => g.id === state.data.stockGroupId)?.name ??
    undefined;
  const resolvedCategoryLabel =
    bundle.categories.find((c) => c.id === state.data.stockCategoryId)?.name ??
    undefined;
  const resolvedSupplyTypeHint: "goods" | "services" =
    state.data.itemType === "service" || state.data.gstSupplyType === "services"
      ? "services"
      : "goods";

  // Expose structured live Item Detail context synchronously to Indi AI
  const itemAlerts: string[] = [];
  if (
    state.data.taxability === "taxable" &&
    (!state.data.hsnSac?.trim() || !state.data.gstRate?.trim())
  ) {
    itemAlerts.push(
      "Review needed: GST rate or HSN code is not yet specified.",
    );
  }

  useAssistantPageContext({
    pathname: isNew ? "/items/new" : `/items/${item?.id ?? "detail"}`,
    pageTitle: isNew ? "New item" : "Item details",
    module: "items",
    activeEntity: state.data.name?.trim()
      ? {
          kind: "item",
          name: state.data.name.trim(),
          ...(state.data.hsnSac?.trim()
            ? { code: state.data.hsnSac.trim() }
            : {}),
        }
      : undefined,
    visibleSummary: {
      itemType: state.data.itemType,
      taxability: state.data.taxability,
      ...(resolvedUnitLabel ? { unit: resolvedUnitLabel } : {}),
      ...(resolvedGroupLabel ? { stockGroup: resolvedGroupLabel } : {}),
      ...(resolvedCategoryLabel ? { category: resolvedCategoryLabel } : {}),
      ...(state.data.sellingPrice
        ? { sellingPrice: `₹${state.data.sellingPrice}` }
        : {}),
      ...(state.data.buyingPrice
        ? { buyingPrice: `₹${state.data.buyingPrice}` }
        : {}),
      hsnSac: state.data.hsnSac?.trim() || "Empty",
      gstRate: state.data.gstRate?.trim()
        ? `${state.data.gstRate}%`
        : "Not set",
    },
    activeFields: [
      state.data.name?.trim()
        ? { label: "Item title", value: state.data.name.trim() }
        : null,
      state.data.alias?.trim()
        ? { label: "SKU / Alias", value: state.data.alias.trim() }
        : null,
      state.data.description?.trim()
        ? { label: "Description", value: state.data.description.trim() }
        : null,
      resolvedUnitLabel
        ? { label: "Base unit", value: resolvedUnitLabel }
        : null,
      resolvedGroupLabel
        ? { label: "Stock group", value: resolvedGroupLabel }
        : null,
      resolvedCategoryLabel
        ? { label: "Category", value: resolvedCategoryLabel }
        : null,
      state.data.sellingPrice
        ? { label: "Selling price (₹)", value: `₹${state.data.sellingPrice}` }
        : null,
      state.data.buyingPrice
        ? { label: "Buying price (₹)", value: `₹${state.data.buyingPrice}` }
        : null,
      state.data.openingQuantity
        ? { label: "Opening stock quantity", value: state.data.openingQuantity }
        : null,
      { label: "HSN / SAC code", value: state.data.hsnSac?.trim() || "Empty" },
      {
        label: "GST Rate (%)",
        value: state.data.gstRate?.trim() ? `${state.data.gstRate}%` : "Unset",
      },
    ].filter((x): x is { label: string; value: string } => Boolean(x)),
    ...(itemAlerts.length > 0 ? { alerts: itemAlerts } : {}),
    screenHighlights: [
      "GST Rate (%) uses pill buttons (0%, 5%, 12%, 18%, 28%, Custom %), not a dropdown.",
      "HSN / SAC code can be typed directly (press Enter to keep custom code), picked from the search combobox, or applied in one click from the Suggested chips below it.",
      "Packed dimensions unit (e.g. cm, mm, in) is for package shipping size only and is separate from the item's Base unit.",
    ],
  });

  // Track initial title & live hsnSac/provenance refs so suggestions stay instantaneous without stale closures
  const initialTitleRef = useRef<string>(initialData.name?.trim() ?? "");
  const latestHsnSacRef = useRef<string | null | undefined>(state.data.hsnSac);
  latestHsnSacRef.current = state.data.hsnSac;
  const latestHsnProvenanceRef = useRef<string | undefined>(
    state.provenance.hsnSac?.source,
  );
  latestHsnProvenanceRef.current = state.provenance.hsnSac?.source;

  // Instant (<1ms) client HSN/SAC suggestion + fast async company-history refinement
  const hsnTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  useEffect(() => {
    const title = state.data.name?.trim();
    if (!title || title.length < 3) {
      dispatch({ type: "SET_SUGGESTIONS", suggestions: [] });
      return;
    }

    const descriptionText = state.data.description?.trim() || undefined;
    const hints = {
      categoryHint: resolvedCategoryLabel,
      groupHint: resolvedGroupLabel,
      unitHint: resolvedUnitLabel,
      supplyTypeHint: resolvedSupplyTypeHint,
    };

    const instantMatches = suggestHsnMatches({
      title,
      description: descriptionText,
      ...hints,
      limit: 4,
    });

    const normalizeGstRate = (rate: string) => {
      const n = Number(rate);
      return Number.isFinite(n) ? String(n) : rate;
    };

    const instantSuggestions: HsnSuggestion[] = instantMatches.map((m) => {
      const rateNum = Number(m.gstRate) || 18;
      const half = (rateNum / 2).toFixed(2);
      return {
        code: m.code,
        description: m.description,
        unit: m.unit,
        isService: m.isService,
        gstRate: normalizeGstRate(m.gstRate),
        cgstRate: half,
        sgstRate: half,
        igstRate: rateNum.toFixed(2),
        cessRate: "0.00",
        category: m.category,
        reason: m.reason,
        confidence: m.confidence,
        source: "retrieval",
      };
    });

    dispatch({ type: "SET_SUGGESTIONS", suggestions: instantSuggestions });

    const canAutoFill =
      (isNew || title !== initialTitleRef.current) &&
      !latestHsnSacRef.current?.trim() &&
      latestHsnProvenanceRef.current !== "user";

    const topInstant = instantSuggestions[0];
    if (
      canAutoFill &&
      topInstant &&
      topInstant.confidence >= 0.72 &&
      !state.dismissedSuggestions.has(topInstant.code)
    ) {
      dispatch({
        type: "APPLY_SUGGESTION",
        suggestion: topInstant,
        appliedFields: {
          hsnSac: topInstant.code,
          gstRate: normalizeGstRate(topInstant.gstRate),
          gstSupplyType: topInstant.isService ? "services" : "goods",
        },
      });
    }

    if (hsnTimeoutRef.current) clearTimeout(hsnTimeoutRef.current);

    let cancelled = false;
    hsnTimeoutRef.current = setTimeout(async () => {
      dispatch({ type: "SET_LOADING_SUGGESTIONS", isLoading: true });
      try {
        const res = await suggestHsnAction(title, descriptionText, hints);
        if (cancelled) return;
        dispatch({ type: "SET_LOADING_SUGGESTIONS", isLoading: false });

        if (res.ok && res.data.suggestions) {
          const normalizedServer = res.data.suggestions.map((s) => ({
            ...s,
            gstRate: normalizeGstRate(s.gstRate),
          }));
          dispatch({ type: "SET_SUGGESTIONS", suggestions: normalizedServer });

          const top = normalizedServer[0];
          const allowServerAutoFill =
            (isNew || title !== initialTitleRef.current) &&
            latestHsnProvenanceRef.current !== "user" &&
            (!latestHsnSacRef.current?.trim() ||
              latestHsnProvenanceRef.current === "ai");
          if (
            allowServerAutoFill &&
            top &&
            top.confidence >= 0.65 &&
            !state.dismissedSuggestions.has(top.code)
          ) {
            dispatch({
              type: "APPLY_SUGGESTION",
              suggestion: top,
              appliedFields: {
                hsnSac: top.code,
                gstRate: top.gstRate,
                gstSupplyType: top.isService ? "services" : "goods",
              },
            });
          }
        }
      } catch {
        if (!cancelled) {
          dispatch({ type: "SET_LOADING_SUGGESTIONS", isLoading: false });
        }
      }
    }, 150);

    return () => {
      cancelled = true;
      if (hsnTimeoutRef.current) clearTimeout(hsnTimeoutRef.current);
    };
  }, [
    isNew,
    state.data.name,
    state.data.description,
    state.dismissedSuggestions,
    resolvedCategoryLabel,
    resolvedGroupLabel,
    resolvedUnitLabel,
    resolvedSupplyTypeHint,
  ]);

  const [skippedMissingKeys, setSkippedMissingKeys] = useState<Set<string>>(
    () => new Set(),
  );
  const toggleMissingMaster = useCallback((key: string) => {
    setSkippedMissingKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const itemAi = useAiFormAutofill({
    formType: "item",
    triggerKey: `${state.data.name}|${state.data.description ?? ""}`,
    values: state.data as unknown as Record<string, unknown>,
    context: {
      availableUnits: bundle.units.map((u) => ({
        id: u.id,
        name: u.name,
        symbol: u.symbol,
        uqc: u.uqc,
      })),
      availableStockGroups: bundle.groups.map((g) => ({
        id: g.id,
        name: g.name,
        parentId: g.parentId,
      })),
    },
    enabled: isNew && state.data.name.trim().length >= 3,
    onApplyFields: (fields, res) => {
      const patch: Partial<ItemFormData> = {};
      if (typeof fields.unitId === "string" && fields.unitId) {
        patch.unitId = fields.unitId;
      }
      if (typeof fields.stockGroupId === "string" && fields.stockGroupId) {
        patch.stockGroupId = fields.stockGroupId;
      }
      if (typeof fields.hsnSac === "string" && fields.hsnSac) {
        patch.hsnSac = fields.hsnSac;
      }
      if (typeof fields.gstRate === "string" && fields.gstRate) {
        patch.gstRate = fields.gstRate;
      }
      if (
        fields.gstSupplyType === "goods" ||
        fields.gstSupplyType === "services"
      ) {
        patch.gstSupplyType = fields.gstSupplyType;
      }
      if (
        fields.taxability === "taxable" ||
        fields.taxability === "exempt" ||
        fields.taxability === "nil_rated" ||
        fields.taxability === "non_gst"
      ) {
        patch.taxability = fields.taxability;
      }
      if (Object.keys(patch).length > 0) {
        dispatch({
          type: "APPLY_SUGGESTION",
          suggestion: {
            code:
              typeof patch.hsnSac === "string"
                ? patch.hsnSac
                : state.data.hsnSac || "AUTO",
            description: res.reasoning || "Auto-filled from Indi Autopilot",
            unit: null,
            isService: patch.gstSupplyType === "services",
            gstRate:
              typeof patch.gstRate === "string"
                ? patch.gstRate
                : state.data.gstRate || "18",
            cgstRate: "9.00",
            sgstRate: "9.00",
            igstRate: "18.00",
            cessRate: "0.00",
            category: "Autopilot",
            reason: res.reasoning || "Indi Autopilot",
            confidence: res.confidence || 0.8,
            source: res.tierUsed === "tier1_fast" ? "ai" : "retrieval",
          },
          appliedFields: patch,
        });
      }
    },
  });

  const dispatchWithLock = useCallback<React.Dispatch<ItemEditorAction>>(
    (action) => {
      if (action.type === "SET_FIELD") {
        itemAi.markUserEdited(String(action.field));
      }
      dispatch(action);
    },
    [itemAi],
  );

  // Filter out missing masters if the user already chose an existing unit/group or skipped them
  const activeMissingMasters = itemAi.missingMasters.filter((m) => {
    if (m.kind === "unit" && state.data.unitId) return false;
    if (m.kind === "stock_group" && state.data.stockGroupId) return false;
    return !skippedMissingKeys.has(missingMasterKey(m));
  });

  // Discard draft
  const discardDraft = useCallback(async () => {
    try {
      await clearDraftAction(draftKey);
      if (typeof window !== "undefined") {
        localStorage.removeItem(draftKey);
      }
      dispatch({ type: "DISCARD_DRAFT" });
    } catch {
      // Ignore
    }
  }, [draftKey]);

  // Restore draft
  const restoreDraft = useCallback(() => {
    if (state.draftAvailable) {
      dispatch({
        type: "RESTORE_DRAFT",
        data: state.draftAvailable.data,
      });
    }
  }, [state.draftAvailable]);

  const initialProvenanceRef = useRef<Record<string, FieldProvenance>>(initialProvenance);

  const resetForm = useCallback(() => {
    dispatch({
      type: "RESET_FORM",
      data: initialSnapshotRef.current,
      provenance: initialProvenanceRef.current,
    });
  }, []);

  // Primary Save Action
  const saveForm = useCallback(
    async (options?: {
      stayOnPage?: boolean;
      addAnother?: boolean;
    }): Promise<boolean> => {
      if (saveInFlightRef.current || savedNewItemRef.current) return false;
      if (!duplicateCheck.canSubmit) {
        dispatch({
          type: "SET_SAVE_ERROR",
          error:
            duplicateCheck.hard.length > 0
              ? "Resolve the duplicate match before saving."
              : "Tick Keep both to confirm creating a similar item.",
        });
        return false;
      }
      saveInFlightRef.current = true;
      dispatch({ type: "SET_SAVING", isSaving: true });
      dispatch({ type: "SET_SAVE_ERROR", error: null });

      try {
        // 1. Zod Validation
        const result = itemFormSchema.safeParse(state.data);
        if (!result.success) {
          const formatted = formatZodItemErrors(result.error);
          dispatch({ type: "SET_ERRORS", errors: formatted.fieldErrors });
          const firstErrorMessage = formatted.firstInvalidField
            ? formatted.fieldErrors[formatted.firstInvalidField]
            : null;
          dispatch({
            type: "SET_SAVE_ERROR",
            error:
              firstErrorMessage || "Please resolve the highlighted fields.",
          });

          if (formatted.firstInvalidTab) {
            dispatch({
              type: "SET_ACTIVE_TAB",
              tab: formatted.firstInvalidTab as ItemTabId,
            });
          }

          if (typeof document !== "undefined" && formatted.firstInvalidField) {
            setTimeout(() => {
              const el = document.querySelector(
                `[name="${formatted.firstInvalidField}"]`,
              ) as HTMLElement;
              if (el) {
                el.focus();
                el.scrollIntoView({ behavior: "smooth", block: "center" });
              }
            }, 100);
          }

          return false;
        }

        // 2. Prepare Payload
        const validData = result.data;
        const hasPackedDimensions = Boolean(
          validData.packedDimensions.length ||
          validData.packedDimensions.width ||
          validData.packedDimensions.height,
        );
        const persistedCustomFields = [
          ...validData.customFields.filter(
            (field) => field.key !== PACKED_DIMENSIONS_CUSTOM_FIELD_KEY,
          ),
          ...(hasPackedDimensions
            ? [
                {
                  key: PACKED_DIMENSIONS_CUSTOM_FIELD_KEY,
                  value: JSON.stringify(validData.packedDimensions),
                  type: "text" as const,
                },
              ]
            : []),
        ];
        const firstConv = validData.unitConversions[0];
        const firstConvUnit = firstConv
          ? bundle.units.find((u) => u.id === firstConv.altUnitId)
          : undefined;
        const payload = {
          name: validData.name,
          alias: validData.alias || null,
          description: validData.description || null,
          stockGroupId: validData.stockGroupId || null,
          stockCategoryId: validData.stockCategoryId || null,
          unitId: validData.unitId || null,
          altUnit:
            validData.altUnit ||
            firstConvUnit?.symbol ||
            firstConvUnit?.name ||
            null,
          altConversion: validData.altConversion || firstConv?.factor || null,
          unitConversions: validData.unitConversions.map((c, idx) => ({
            altUnitId: c.altUnitId,
            factor: c.factor,
            sortOrder: idx,
          })),
          hsnSac: validData.hsnSac || null,
          sellingPrice: validData.sellingPrice || null,
          buyingPrice: validData.buyingPrice || null,
          mrp: validData.mrp || null,
          reorderLevel: validData.reorderLevel || null,
          minimumOrderQty:
            validData.minimumOrderQty || validData.minOrderQty || null,
          openingQuantity: validData.openingQuantity || "0.0000",
          openingRate: validData.openingRate || "0.00",
          godownId: validData.godownId || null,
          openingPoId: validData.openingPoId || null,
          openingGrnId: validData.openingGrnId || null,
          gstRate: validData.gstRate || null,
          gstSupplyType: validData.gstSupplyType,
          taxInclusive: validData.taxInclusive,
          taxability: validData.taxability,
          isNonGst: validData.taxability === "non_gst",
          isNilRated: validData.taxability === "nil_rated",
          isExempt: validData.taxability === "exempt",
          reverseCharge: validData.reverseCharge,
          itcEligibility: validData.itcEligibility,
          cessRate: validData.cessRate || "0.00",
          status: validData.status,
          itemType: validData.itemType,
          preferredSupplierId: validData.preferredSupplierId || null,
          supplierPartNumber: validData.supplierPartNumber || null,
          salespersonId: validData.salespersonId || null,
          salesGroupId: validData.salesGroupId || null,
          purchasingGroupId: validData.purchasingGroupId || null,
          version: state.data.version,
          attachments: validData.attachments || [],
          invoiceTemplate: validData.invoiceTemplate,
          tags: validData.tags || [],
          media: validData.media || [],
          barcode: validData.barcode || null,
          mpn: validData.mpn || null,
          brand: validData.brand || null,
          countryOfOrigin: validData.countryOfOrigin || null,
          valuationMethod: validData.valuationMethod,
          incomeAccountId: validData.incomeAccountId || null,
          expenseAccountId: validData.expenseAccountId || null,
          assetAccountId: validData.assetAccountId || null,
          allowNegativeStock: validData.allowNegativeStock,
          sellOutOfStock: validData.sellOutOfStock,
          isBatchWise: validData.isBatchWise,
          isSerialWise: validData.isSerialWise,
          minSalesQty: validData.minSalesQty || null,
          maxSalesQty: validData.maxSalesQty || null,
          salesDescription: validData.salesDescription || null,
          purchaseDescription: validData.purchaseDescription || null,
          leadTimeDays: validData.leadTimeDays,
          defaultSalesUnit: validData.defaultSalesUnit || null,
          defaultPurchaseUnit: validData.defaultPurchaseUnit || null,
          customFields:
            persistedCustomFields.length > 0
              ? JSON.stringify(persistedCustomFields)
              : null,
          notes: validData.notes || null,
          variants: validData.variants || [],
          bomComponents: validData.bomComponents || [],
          suppliers: validData.suppliers || [],
          acknowledgeSimilar: duplicateCheck.acknowledged,
          acknowledgedMatchIds: duplicateCheck.acknowledgedMatchIds,
        };

        const stockMissingMasters = activeMissingMasters.filter(
          (
            m,
          ): m is Extract<
            MissingMasterCandidate,
            { kind: "unit" | "stock_group" | "godown" }
          > =>
            m.kind === "unit" ||
            m.kind === "stock_group" ||
            m.kind === "godown",
        );

        let savedId: string | null = null;
        if (isNew && stockMissingMasters.length > 0) {
          const res = await saveItemWithMissingMastersAction({
            item: payload,
            missingMasters: stockMissingMasters,
          });
          if (!res.ok) {
            duplicateCheck.applyServerDuplicateError(
              res.code,
              res.duplicateMatches,
            );
            dispatch({ type: "SET_SAVE_ERROR", error: res.error });
            return false;
          }
          savedId = res.data.item.id;
        } else {
          const res = await saveItemAction(payload, item?.id);
          if (!res.ok) {
            duplicateCheck.applyServerDuplicateError(
              res.code,
              res.duplicateMatches,
            );
            dispatch({ type: "SET_SAVE_ERROR", error: res.error });
            return false;
          }
          savedId = res.data.id;
        }

        // A draft cleanup failure must not make a committed item look unsaved.
        try {
          await clearDraftAction(draftKey);
          if (typeof window !== "undefined") {
            localStorage.removeItem(draftKey);
          }
        } catch (cleanupError) {
          console.error(
            "The item was saved, but its draft could not be cleared.",
            cleanupError,
          );
        }

        initialSnapshotRef.current = validData;
        dispatch({ type: "MARK_CLEAN" });
        setJustSaved(true);
        if (justSavedTimerRef.current) clearTimeout(justSavedTimerRef.current);
        justSavedTimerRef.current = setTimeout(() => setJustSaved(false), 3000);
        if (isNew) savedNewItemRef.current = true;

        if (options?.addAnother) {
          const type = encodeURIComponent(validData.itemType);
          router.push(`/items/new?type=${type}&fresh=${savedId}`);
        } else if (options?.stayOnPage && isNew) {
          router.push(`/items/${savedId}?edit=true`);
        } else if (!options?.stayOnPage) {
          router.push(`/items/${savedId}`);
        }
        if (options?.addAnother || options?.stayOnPage || !isNew) {
          router.refresh();
        }

        return true;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Failed to save item";
        dispatch({ type: "SET_SAVE_ERROR", error: msg });
        return false;
      } finally {
        saveInFlightRef.current = false;
        if (!savedNewItemRef.current) {
          dispatch({ type: "SET_SAVING", isSaving: false });
        }
      }
    },
    [
      state.data,
      bundle.units,
      item,
      isNew,
      draftKey,
      router,
      activeMissingMasters,
      duplicateCheck,
    ],
  );

  return (
    <ItemContext.Provider
      value={{
        state,
        dispatch: dispatchWithLock,
        bundle,
        item,
        isNew,
        missingMasters: itemAi.missingMasters,
        skippedMissingKeys,
        toggleMissingMaster,
        aiAutofillLoading: itemAi.loading,
        saveForm,
        resetForm,
        justSaved,
        discardDraft,
        restoreDraft,
        autosaveStatus,
        lastSavedAt,
        duplicateCheck,
      }}
    >
      {children}
    </ItemContext.Provider>
  );
}

export function useItemEditor() {
  const ctx = useContext(ItemContext);
  if (!ctx) {
    throw new Error("useItemEditor must be used within an ItemContextProvider");
  }
  return ctx;
}
