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
import {
  getScoutDraft,
  subscribeScoutCommands,
} from "@/lib/ai/scout-live-bridge";
import { useRouter } from "next/navigation";
import { useCompanyHref } from "@/lib/company-urls";
import {
  createDefaultItemFormData,
  findDuplicateOpeningAllocations,
  findHsnEntry,
  formatZodItemErrors,
  itemFormSchema,
  mapFormDataToItemSavePayload,
  mapStockItemRecordToFormData,
  suggestHsnMatches,
  validateDefaultTransactionUnits,
  validateItemUnitConversions,
  type FieldProvenance,
  type ItemFormData,
  type ItemTabId,
} from "@coridawn/contracts";
import type {
  GodownOpeningBalanceRow,
  HsnSuggestion,
  StockItemRow,
} from "@coridawn/services/stock";
import type { StockItemDefaultsSuggestion } from "@coridawn/services/cpc";
import { suggestStockItemDefaultsAction } from "@/app/(shell)/accounting/cpc-actions";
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
import type { BarcodeLookupResult } from "@/features/capture/barcode-lookup";
import { itemEditorReducer } from "../state/item-reducer";
import type {
  ExtendedItemItcEligibility,
  ItemEditorAction,
  ItemEditorBundle,
  ItemEditorState,
} from "../state/types";

function normalizeExtendedItc(
  raw: string | null | undefined,
): ExtendedItemItcEligibility {
  if (raw === "ineligible_17_5" || raw === "ineligible" || raw === "blocked") {
    return "ineligible_17_5";
  }
  if (raw === "capital_goods") return "capital_goods";
  if (raw === "input_services") return "input_services";
  return "eligible";
}

interface ItemContextValue {
  state: ItemEditorState;
  dispatch: React.Dispatch<ItemEditorAction>;
  bundle: ItemEditorBundle;
  item: StockItemRow | null;
  openingBalances: GodownOpeningBalanceRow[];
  openingLocked: boolean;
  isNew: boolean;
  missingMasters: MissingMasterCandidate[];
  skippedMissingKeys: Set<string>;
  toggleMissingMaster: (key: string) => void;
  aiAutofillLoading: boolean;
  barcodeLookupLoading: boolean;
  barcodeAutofillBanner: {
    show: boolean;
    source: string | null;
    title: string | null;
    gs1Country: string | null;
  };
  dismissBarcodeAutofillBanner: () => void;
  smartDefaultsSuggestion: StockItemDefaultsSuggestion | null;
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

export function ItemContextProvider({
  children,
  bundle,
  item = null,
  openingBalances = [],
  isNew,
  initialType = "stock",
  initialHsn,
  initialName,
  initialBarcode,
  initialSuggestedCategory,
  initialSuggestedGst,
  initialSuggestedUnit,
}: {
  children: React.ReactNode;
  bundle: ItemEditorBundle;
  item?: StockItemRow | null;
  openingBalances?: GodownOpeningBalanceRow[];
  isNew: boolean;
  initialType?: string;
  initialHsn?: string;
  initialName?: string;
  initialBarcode?: string;
  initialSuggestedCategory?: string;
  initialSuggestedGst?: string;
  initialSuggestedUnit?: string;
}) {
  const router = useRouter();
  const hrefFor = useCompanyHref();
  const [liveItem, setLiveItem] = useState<StockItemRow | null>(item);
  const [liveOpeningBalances, setLiveOpeningBalances] =
    useState<GodownOpeningBalanceRow[]>(openingBalances);
  const draftKey = `item-form-draft-${liveItem?.id || "new"}`;
  const openingLocked = !isNew && Number(liveItem?.usageCount ?? 0) > 0;

  const cleanInitialHsn = initialHsn?.trim() || "";
  const curatedHsn = cleanInitialHsn ? findHsnEntry(cleanInitialHsn) : null;
  const effectiveInitialType =
    curatedHsn?.isService || cleanInitialHsn.startsWith("99")
      ? "service"
      : initialType;

  const matchedUnit = initialSuggestedUnit?.trim()
    ? bundle.units.find((u) => {
        const needle = initialSuggestedUnit.trim().toLowerCase();
        return (
          u.symbol?.toLowerCase() === needle || u.name.toLowerCase() === needle
        );
      })
    : undefined;

  const matchedCategory = initialSuggestedCategory?.trim()
    ? bundle.categories.find(
        (c) =>
          c.name.toLowerCase() ===
          initialSuggestedCategory.trim().toLowerCase(),
      )
    : undefined;

  const cleanSuggestedGst = initialSuggestedGst?.trim() || "";

  const initialData: ItemFormData = liveItem
    ? mapStockItemRecordToFormData(liveItem, {
        openingBalances: liveOpeningBalances,
        booksBeginDate: bundle.booksBeginDate ?? "2026-04-01",
      })
    : {
        ...createDefaultItemFormData({
          initialType:
            (effectiveInitialType as "stock" | "service" | "non-stock") ||
            "stock",
          booksBeginDate: bundle.booksBeginDate ?? "2026-04-01",
          defaultUnitId: matchedUnit?.id ?? null,
        }),
        ...(initialName?.trim() ? { name: initialName.trim() } : {}),
        ...(initialBarcode?.trim() ? { barcode: initialBarcode.trim() } : {}),
        ...(matchedCategory ? { stockCategoryId: matchedCategory.id } : {}),
        ...(matchedUnit
          ? {
              unitId: matchedUnit.id,
              defaultSalesUnitId: matchedUnit.id,
              defaultPurchaseUnitId: matchedUnit.id,
              defaultSalesUnit: matchedUnit.symbol ?? matchedUnit.name,
              defaultPurchaseUnit: matchedUnit.symbol ?? matchedUnit.name,
            }
          : {}),
        ...(cleanInitialHsn
          ? {
              hsnSac: cleanInitialHsn,
              gstRate: cleanSuggestedGst || curatedHsn?.gstRate || "18",
              gstSupplyType:
                curatedHsn?.isService || cleanInitialHsn.startsWith("99")
                  ? ("services" as const)
                  : ("goods" as const),
            }
          : cleanSuggestedGst
            ? { gstRate: cleanSuggestedGst }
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
    extendedControlling: {
      itcEligibility: normalizeExtendedItc(liveItem?.itcEligibility),
      defaultTdsSection: liveItem?.defaultTdsSection ?? null,
    },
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
  const [smartDefaultsSuggestion, setSmartDefaultsSuggestion] =
    useState<StockItemDefaultsSuggestion | null>(null);
  const [barcodeLookupLoading, setBarcodeLookupLoading] = useState(false);
  const [barcodeAutofillBanner, setBarcodeAutofillBanner] = useState<{
    show: boolean;
    source: string | null;
    title: string | null;
    gs1Country: string | null;
  }>({ show: false, source: null, title: null, gs1Country: null });
  const barcodeLookedUpRef = useRef<string | null>(null);

  const dismissBarcodeAutofillBanner = useCallback(() => {
    setBarcodeAutofillBanner((prev) => ({ ...prev, show: false }));
  }, []);

  // Hydrate /items/new?scoutDraft=<id> and live-apply Scout patch_form_fields commands without reload
  useEffect(() => {
    const applyPatch = (patch: Record<string, unknown>) => {
      const allowedKeys = new Set<keyof ItemFormData>([
        "name",
        "description",
        "sku",
        "barcode",
        "hsnSac",
        "gstRate",
        "sellingPrice",
        "buyingPrice",
        "mrp",
        "openingQuantity",
        "openingRate",
        "brand",
        "alias",
      ]);
      for (const [rawKey, rawVal] of Object.entries(patch)) {
        const key = (
          rawKey === "title" ? "name" : rawKey
        ) as keyof ItemFormData;
        if (!allowedKeys.has(key) || rawVal === undefined || rawVal === null) {
          continue;
        }
        dispatch({
          type: "SET_FIELD",
          field: key,
          value: String(rawVal) as never,
        });
        dispatch({
          type: "SET_PROVENANCE",
          field: key,
          provenance: { source: "ai_suggested", confidence: 0.9 },
        });
      }
      if (typeof patch.baseUnit === "string" && patch.baseUnit.trim()) {
        const needle = patch.baseUnit.trim().toLowerCase();
        const foundUnit = bundle.units.find(
          (u) =>
            u.symbol?.toLowerCase() === needle ||
            u.name.toLowerCase() === needle,
        );
        if (foundUnit) {
          dispatch({
            type: "SET_FIELD",
            field: "unitId",
            value: foundUnit.id,
          });
          dispatch({
            type: "SET_PROVENANCE",
            field: "unitId",
            provenance: { source: "ai_suggested", confidence: 0.9 },
          });
        }
      }
      if (
        typeof patch.stockGroupName === "string" &&
        patch.stockGroupName.trim()
      ) {
        const needle = patch.stockGroupName.trim().toLowerCase();
        const foundGrp = bundle.groups.find(
          (g) => g.name.toLowerCase() === needle,
        );
        if (foundGrp) {
          dispatch({
            type: "SET_FIELD",
            field: "stockGroupId",
            value: foundGrp.id,
          });
          dispatch({
            type: "SET_PROVENANCE",
            field: "stockGroupId",
            provenance: { source: "ai_suggested", confidence: 0.9 },
          });
        }
      }
    };

    if (typeof window !== "undefined") {
      const draftId = new URLSearchParams(window.location.search).get(
        "scoutDraft",
      );
      if (draftId) {
        const draft = getScoutDraft(draftId);
        if (draft && draft.entityType === "stock_item") {
          applyPatch(draft.fields);
        }
      }
    }

    return subscribeScoutCommands((cmd) => {
      if (cmd.type === "patch_form_fields" && cmd.entityType === "stock_item") {
        applyPatch(cmd.patch);
      }
    });
  }, [bundle.groups, bundle.units]);

  // Automatically enrich /items/new?barcode=... with product metadata, UOM & HSN
  useEffect(() => {
    const code = initialBarcode?.trim();
    if (!isNew || !code) return;
    if (barcodeLookedUpRef.current === code) return;
    barcodeLookedUpRef.current = code;

    const controller = new AbortController();
    setBarcodeLookupLoading(true);

    fetch("/api/capture/barcode-lookup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code }),
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { ok?: boolean; data?: BarcodeLookupResult } | null) => {
        if (!json?.ok || !json.data) return;
        const info = json.data;
        const patch: Partial<ItemFormData> = {};

        if (info.barcode && !state.data.barcode?.trim()) {
          patch.barcode = info.barcode;
        }
        if (info.title && !state.data.name?.trim()) {
          patch.name = info.title;
        }
        if (info.description && !state.data.description?.trim()) {
          patch.description = info.description;
        }
        if (info.brand && !state.data.brand?.trim()) {
          patch.brand = info.brand;
        }
        if (info.barcode && !state.data.sku?.trim()) {
          patch.sku = info.barcode;
        }
        if (info.suggestedHsn && !state.data.hsnSac?.trim()) {
          patch.hsnSac = info.suggestedHsn;
          if (info.suggestedGstRate) {
            patch.gstRate = info.suggestedGstRate;
          }
        }
        if (info.suggestedUom && !state.data.unitId) {
          const needle = info.suggestedUom.toLowerCase();
          const u = bundle.units.find(
            (unit) =>
              unit.name.toLowerCase() === needle ||
              unit.symbol?.toLowerCase() === needle ||
              unit.name.toLowerCase().startsWith(needle.slice(0, 3)),
          );
          if (u) {
            patch.unitId = u.id;
            patch.defaultSalesUnitId = u.id;
            patch.defaultPurchaseUnitId = u.id;
            patch.defaultSalesUnit = u.symbol ?? u.name;
            patch.defaultPurchaseUnit = u.symbol ?? u.name;
          }
        }
        if (info.suggestedCategory && !state.data.stockCategoryId) {
          const catNeedle = info.suggestedCategory.toLowerCase();
          const cat = bundle.categories.find((c) =>
            c.name.toLowerCase().includes(catNeedle),
          );
          if (cat) patch.stockCategoryId = cat.id;
        }

        if (Object.keys(patch).length > 0) {
          for (const [k, v] of Object.entries(patch)) {
            dispatch({
              type: "SET_FIELD",
              field: k as keyof ItemFormData,
              value: v as never,
            });
          }
        }

        if (info.title || info.suggestedHsn) {
          setBarcodeAutofillBanner({
            show: true,
            source: info.source,
            title: info.title,
            gs1Country: info.gs1Country,
          });
        }
      })
      .catch(() => {
        // Silent fallback — manual entry remains unaffected
      })
      .finally(() => {
        if (!controller.signal.aborted) setBarcodeLookupLoading(false);
      });

    return () => controller.abort();
  }, [initialBarcode, isNew, bundle.units, bundle.categories, state.data]);

  useEffect(() => {
    const title = state.data.name?.trim();
    if (!isNew || !title || title.length < 3) {
      setSmartDefaultsSuggestion(null);
      return;
    }
    let active = true;
    const timer = setTimeout(() => {
      void suggestStockItemDefaultsAction({
        itemName: title,
        itemType: state.data.itemType === "service" ? "service" : "stock",
      })
        .then((res) => {
          if (active && res.ok) {
            setSmartDefaultsSuggestion(res.data);
          }
        })
        .catch(() => {});
    }, 350);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [isNew, state.data.itemType, state.data.name]);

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

  // Expose structured live Item Detail context synchronously to Scout AI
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
      availableStockCategories: bundle.categories.map((c) => ({
        id: c.id,
        name: c.name,
        parentId: c.parentId,
      })),
      availableGodowns: bundle.godowns.map((g) => ({
        id: g.id,
        name: g.name,
        allowDirectStock: g.allowDirectStock,
        isDefault: g.isDefault,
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
      if (
        typeof fields.stockCategoryId === "string" &&
        fields.stockCategoryId
      ) {
        patch.stockCategoryId = fields.stockCategoryId;
      }
      if (
        typeof fields.defaultGodownId === "string" &&
        fields.defaultGodownId
      ) {
        patch.defaultGodownId = fields.defaultGodownId;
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
            description: res.reasoning || "Auto-filled from Scout Autopilot",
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
            reason: res.reasoning || "Scout Autopilot",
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

  // Filter out missing masters if the user already chose an existing unit/group/category or skipped them
  const activeMissingMasters = itemAi.missingMasters.filter((m) => {
    if (m.kind === "unit" && state.data.unitId) return false;
    if (m.kind === "stock_group" && state.data.stockGroupId) return false;
    if (m.kind === "stock_category" && state.data.stockCategoryId) return false;
    if (m.kind === "stock_group" && state.data.itemType !== "stock")
      return false;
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

  const initialProvenanceRef =
    useRef<Record<string, FieldProvenance>>(initialProvenance);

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
        const stockMissingMasters = isNew
          ? activeMissingMasters.filter(
              (
                m,
              ): m is Extract<
                MissingMasterCandidate,
                { kind: "unit" | "stock_group" | "stock_category" | "godown" }
              > =>
                m.kind === "unit" ||
                m.kind === "stock_group" ||
                m.kind === "stock_category" ||
                m.kind === "godown",
            )
          : [];
        const hasQueuedStockGroup =
          !state.data.stockGroupId &&
          stockMissingMasters.some((m) => m.kind === "stock_group");
        const hasQueuedUnit =
          !state.data.unitId &&
          stockMissingMasters.some((m) => m.kind === "unit");

        // 1. Zod Validation (satisfy stockGroupId/unitId checks when queued for atomic creation on save)
        const validationInput: ItemFormData =
          hasQueuedStockGroup || hasQueuedUnit
            ? {
                ...state.data,
                stockGroupId: hasQueuedStockGroup
                  ? "00000000-0000-0000-0000-000000000000"
                  : state.data.stockGroupId,
                unitId: hasQueuedUnit
                  ? "00000000-0000-0000-0000-000000000000"
                  : state.data.unitId,
              }
            : state.data;
        const result = itemFormSchema.safeParse(validationInput);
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

        // 2. Domain rules: alternate unit conversions, default unit roles, & opening allocations
        const validData: ItemFormData = {
          ...result.data,
          stockGroupId: hasQueuedStockGroup ? null : result.data.stockGroupId,
          unitId: hasQueuedUnit ? null : result.data.unitId,
        };
        const domainErrors: Record<string, string> = {};
        if (validData.unitConversions.length > 0) {
          try {
            validateItemUnitConversions(
              validData.unitId,
              validData.unitConversions,
            );
          } catch (err) {
            domainErrors.unitConversions =
              err instanceof Error
                ? err.message
                : "Invalid alternate unit conversion.";
          }
        }
        const defaultUnitCheck = validateDefaultTransactionUnits({
          baseUnitId: validData.unitId,
          conversions: validData.unitConversions,
          defaultPurchaseUnitId: validData.defaultPurchaseUnitId,
          defaultSalesUnitId: validData.defaultSalesUnitId,
        });
        if (!defaultUnitCheck.valid) {
          Object.assign(domainErrors, defaultUnitCheck.errors);
        }

        if (!openingLocked && validData.itemType !== "service") {
          const positiveOpening = validData.openingBalances.filter(
            (r) => Number(r.quantity || "0") > 0,
          );
          const dupGroups = findDuplicateOpeningAllocations(positiveOpening);
          if (dupGroups.length > 0) {
            domainErrors.openingBalances =
              "Duplicate opening stock rows found for the same godown and batch. Merge duplicate rows before saving.";
          }
          for (const row of positiveOpening) {
            if (bundle.godowns.length > 1 && !row.godownId) {
              domainErrors.openingBalances =
                "Select a godown for every opening stock row with quantity > 0.";
              break;
            }
            if (
              (validData.isBatchWise || validData.trackExpiry) &&
              !row.batchName?.trim()
            ) {
              domainErrors.openingBalances =
                "Enter a batch number for every opening stock row when batch tracking is enabled.";
              break;
            }
            if (validData.trackExpiry && !row.expiryDate?.trim()) {
              domainErrors.openingBalances =
                "Enter an expiry date for every opening stock row when expiry tracking is enabled.";
              break;
            }
            if (
              row.manufacturingDate &&
              row.expiryDate &&
              row.expiryDate < row.manufacturingDate
            ) {
              domainErrors.openingBalances =
                "Expiry date cannot be earlier than manufacturing date.";
              break;
            }
          }
        }

        if (Object.keys(domainErrors).length > 0) {
          dispatch({ type: "SET_ERRORS", errors: domainErrors });
          dispatch({
            type: "SET_SAVE_ERROR",
            error:
              Object.values(domainErrors)[0] ??
              "Please resolve the highlighted validation errors.",
          });
          dispatch({ type: "SET_ACTIVE_TAB", tab: "overview" });
          return false;
        }

        // 3. Prepare Canonical Save Payload via bidirectional mapper
        const basePayload = mapFormDataToItemSavePayload(validData, {
          units: bundle.units,
          openingLocked,
          acknowledgeSimilar: duplicateCheck.acknowledged,
          acknowledgedMatchIds: duplicateCheck.acknowledgedMatchIds,
        });
        const payload = {
          ...basePayload,
          overrideReason: duplicateCheck.overrideReason.trim() || null,
          itcEligibility: state.extendedControlling.itcEligibility,
          defaultTdsSection: state.extendedControlling.defaultTdsSection,
        };

        let savedId: string | null = null;
        let savedRecord: StockItemRow | null = null;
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
          savedRecord = res.data.item;
          savedId = res.data.item.id;
        } else {
          const res = await saveItemAction(payload, liveItem?.id ?? item?.id);
          if (!res.ok) {
            duplicateCheck.applyServerDuplicateError(
              res.code,
              res.duplicateMatches,
            );
            dispatch({ type: "SET_SAVE_ERROR", error: res.error });
            return false;
          }
          savedRecord = res.data;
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

        if (savedRecord) {
          setLiveItem(savedRecord);
          if (!openingLocked && payload.openingBalances !== undefined) {
            setLiveOpeningBalances(
              payload.openingBalances.map((r) => ({
                branchGstinId: r.branchGstinId ?? null,
                branchLabel: r.branchLabel ?? null,
                godownId: r.godownId ?? null,
                godownName:
                  bundle.godowns.find((g) => g.id === r.godownId)?.name ?? null,
                batchName: r.batchName ?? null,
                manufacturingDate: r.manufacturingDate ?? null,
                expiryDate: r.expiryDate ?? null,
                quantity: r.quantity,
                rate: r.rate ?? "0.00",
                value: r.quantity,
                occurredOn:
                  payload.openingDate ?? validData.openingDate ?? "2026-04-01",
              })),
            );
          }
          const hydratedNext = mapStockItemRecordToFormData(savedRecord, {
            openingBalances:
              !openingLocked && payload.openingBalances !== undefined
                ? payload.openingBalances.map((r) => ({
                    branchGstinId: r.branchGstinId ?? null,
                    branchLabel: r.branchLabel ?? null,
                    godownId: r.godownId ?? null,
                    batchName: r.batchName ?? null,
                    manufacturingDate: r.manufacturingDate ?? null,
                    expiryDate: r.expiryDate ?? null,
                    quantity: r.quantity,
                    rate: r.rate ?? "0.00",
                    occurredOn:
                      payload.openingDate ??
                      validData.openingDate ??
                      "2026-04-01",
                  }))
                : liveOpeningBalances,
            booksBeginDate: bundle.booksBeginDate ?? "2026-04-01",
          });
          initialSnapshotRef.current = hydratedNext;
          dispatch({ type: "HYDRATE_FROM_SERVER", data: hydratedNext });
        } else {
          initialSnapshotRef.current = validData;
          dispatch({ type: "MARK_CLEAN" });
        }
        setJustSaved(true);
        if (justSavedTimerRef.current) clearTimeout(justSavedTimerRef.current);
        justSavedTimerRef.current = setTimeout(() => setJustSaved(false), 3000);
        if (isNew) savedNewItemRef.current = true;

        if (options?.addAnother) {
          const type = encodeURIComponent(validData.itemType);
          router.push(hrefFor(`/items/new?type=${type}&fresh=${savedId}`));
        } else if (options?.stayOnPage && isNew) {
          router.push(hrefFor(`/items/${savedId}?edit=true`));
        } else if (!options?.stayOnPage) {
          router.push(hrefFor(`/items/${savedId}`));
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
      state.extendedControlling,
      bundle.units,
      bundle.godowns,
      bundle.booksBeginDate,
      openingLocked,
      liveOpeningBalances,
      liveItem,
      item,
      isNew,
      draftKey,
      router,
      hrefFor,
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
        item: liveItem,
        openingBalances: liveOpeningBalances,
        openingLocked,
        isNew,
        missingMasters: itemAi.missingMasters,
        skippedMissingKeys,
        toggleMissingMaster,
        aiAutofillLoading: itemAi.loading,
        barcodeLookupLoading,
        barcodeAutofillBanner,
        dismissBarcodeAutofillBanner,
        smartDefaultsSuggestion,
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
