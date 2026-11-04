"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { TriangleAlertIcon } from "@indisoftpro/ui/components/ui/icons";
import type { MastersBundle } from "./actions";
import type {
  StockItemRow,
  HsnSuggestion,
  HsnCandidate,
} from "@indisoftpro/services/stock";
import {
  saveItemAction,
  suggestHsnAction,
  saveDraftAction,
  clearDraftAction,
  saveViewPreferenceAction,
} from "./actions";
import { cn } from "@indisoftpro/ui/lib/utils";

// Custom modular components
import { MediaUploader } from "./components/media-uploader";
import { RichDescriptionEditor } from "./components/rich-description-editor";
import { HsnSuggestionBanner } from "./components/hsn-suggestion-banner";
import { RightRail, type RailStep } from "./components/right-rail";
import { CategoryPickerPopover } from "./components/category-picker-popover";
import { OPTIONAL_VIEWS } from "./components/view-picker-popover";

// Tab Components
import { BasicTab } from "./components/tabs/basic-tab";
import { UnitsTab } from "./components/tabs/units-tab";
import { TaxTab } from "./components/tabs/tax-tab";
import { HsnTab } from "./components/tabs/hsn-tab";
import { InventoryTab } from "./components/tabs/inventory-tab";
import { SalesTab } from "./components/tabs/sales-tab";
import { PurchasingTab } from "./components/tabs/purchasing-tab";
import { AccountingTab } from "./components/tabs/accounting-tab";
import { StockControlTab } from "./components/tabs/stock-control-tab";
import {
  VariantsTab,
  type ItemVariantRow,
} from "./components/tabs/variants-tab";
import {
  ManufacturingTab,
  type BomComponentRow,
} from "./components/tabs/manufacturing-tab";
import { ComplianceTab } from "./components/tabs/compliance-tab";
import { IdentifiersTab } from "./components/tabs/identifiers-tab";
import {
  AttachmentsTab,
  type ItemAttachment,
} from "./components/tabs/attachments-tab";
import {
  CustomFieldsTab,
  type CustomFieldRow,
} from "./components/tabs/custom-fields-tab";
import { NotesTab } from "./components/tabs/notes-tab";
import { Label } from "@indisoftpro/ui/components/ui/label";

// Height of everything above the form (app shell + page header). Tune this one
// number so the form exactly fills the viewport on desktop with no page scroll.
const FORM_VIEWPORT_HEIGHT = "xl:h-[calc(100dvh-6rem)]";

const STANDARD_STEP_IDS = [
  "details",
  "basic",
  "units",
  "tax",
  "hsn",
  "inventory",
];



interface ItemFormClientProps {
  bundle: MastersBundle;
  item?: StockItemRow;
  initialType?: "stock" | "service" | "non-stock";
  isNew?: boolean;
}

export function ItemFormClient({
  bundle,
  item,
  initialType = "stock",
  isNew = false,
}: ItemFormClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();
  const [error, setError] = React.useState<string | null>(null);
  const [isDirty, setIsDirty] = React.useState(false);
  const [validationErrors, setValidationErrors] = React.useState<
    Record<string, string>
  >({});

  // Mode: Standard vs Advanced
  const [mode] = React.useState<"standard" | "advanced">(
    (bundle.viewPreference?.mode as "standard" | "advanced") ?? "standard",
  );
  const [activeViews, setActiveViews] = React.useState<string[]>(
    bundle.viewPreference?.activeViews ?? ["sales", "purchasing"],
  );
  const [activeTab, setActiveTab] = React.useState<string>("details");
  const [isCategoryPickerOpen, setIsCategoryPickerOpen] = React.useState(false);

  // Form Fields
  const [name, setName] = React.useState(item?.name ?? "");
  const [alias, setAlias] = React.useState(item?.alias ?? "");
  const [description, setDescription] = React.useState(item?.description ?? "");
  const [media, setMedia] = React.useState<string[]>(item?.media ?? []);

  // Status & Organization
  const [status, setStatus] = React.useState<"active" | "draft" | "unlisted">(
    (item?.status as "active" | "draft" | "unlisted") ?? "active",
  );
  const [itemType, setItemType] = React.useState<
    "stock" | "service" | "non-stock"
  >((item?.itemType as "stock" | "service" | "non-stock") ?? initialType);
  const [stockGroupId, setStockGroupId] = React.useState(
    item?.stockGroupId ?? bundle.groups[0]?.id ?? "",
  );
  const [vendor, setVendor] = React.useState(item?.vendor ?? "None");
  const [invoiceTemplate, setInvoiceTemplate] = React.useState(
    item?.invoiceTemplate ?? "Standard Tax Invoice",
  );
  const [tags, setTags] = React.useState<string[]>(
    item?.tags ?? ["GST Ready", "Standard"],
  );
  const [collections, setCollections] = React.useState<string[]>([
    bundle.groups.find((g) => g.id === item?.stockGroupId)?.name ??
      "Primary Item Group",
  ]);

  // Pricing
  const [sellingPrice, setSellingPrice] = React.useState(
    item?.sellingPrice ?? "",
  );
  const [buyingPrice, setBuyingPrice] = React.useState(item?.buyingPrice ?? "");
  const [mrp, setMrp] = React.useState(item?.mrp ?? "");
  const [chargeTax, setChargeTax] = React.useState(true);
  const [taxInclusive, setTaxInclusive] = React.useState(
    item?.taxInclusive ?? false,
  );

  // Tax & HSN
  const [gstRate, setGstRate] = React.useState(item?.gstRate ?? "18");
  const [cessRate, setCessRate] = React.useState(item?.cessRate ?? "0");
  const [hsnSac, setHsnSac] = React.useState(item?.hsnSac ?? "");
  const [matchedCandidate, setMatchedCandidate] =
    React.useState<HsnCandidate | null>(null);
  const [isNonGst, setIsNonGst] = React.useState(item?.isNonGst ?? false);
  const [isNilRated, setIsNilRated] = React.useState(item?.isNilRated ?? false);
  const [isExempt, setIsExempt] = React.useState(item?.isExempt ?? false);
  const [reverseCharge, setReverseCharge] = React.useState(
    item?.reverseCharge ?? false,
  );
  const [itcEligibility, setItcEligibility] = React.useState(
    item?.itcEligibility ?? "eligible",
  );

  // Units
  const [unitId, setUnitId] = React.useState(
    item?.unitId ?? bundle.units[0]?.id ?? "",
  );
  const [hasAltUnit, setHasAltUnit] = React.useState(Boolean(item?.altUnit));
  const [altUnit, setAltUnit] = React.useState(item?.altUnit ?? "Piece");
  const [altConversion, setAltConversion] = React.useState(
    item?.altConversion ?? "12",
  );
  const [defaultSalesUnit, setDefaultSalesUnit] = React.useState(
    item?.defaultSalesUnit ?? "",
  );
  const [defaultPurchaseUnit, setDefaultPurchaseUnit] = React.useState(
    item?.defaultPurchaseUnit ?? "",
  );

  // Inventory
  const [trackInventory, setTrackInventory] = React.useState(
    itemType !== "service",
  );
  const [godownId, setGodownId] = React.useState(bundle.godowns[0]?.id ?? "");
  const [openingQuantity, setOpeningQuantity] = React.useState(
    item?.openingQuantity ?? "0",
  );
  const [openingRate, setOpeningRate] = React.useState(
    item?.openingRate ?? "0.00",
  );
  const [openingDate, setOpeningDate] = React.useState("2026-04-01");
  const [reorderLevel, setReorderLevel] = React.useState(
    item?.reorderLevel ?? "",
  );
  const [sellOutOfStock, setSellOutOfStock] = React.useState(
    item?.sellOutOfStock ?? false,
  );

  // Advanced Views State
  const [salesDescription, setSalesDescription] = React.useState(
    item?.salesDescription ?? "",
  );
  const [purchaseDescription, setPurchaseDescription] = React.useState(
    item?.purchaseDescription ?? "",
  );
  const [minSalesQty, setMinSalesQty] = React.useState(item?.minSalesQty ?? "");
  const [maxSalesQty, setMaxSalesQty] = React.useState(item?.maxSalesQty ?? "");
  const [leadTimeDays, setLeadTimeDays] = React.useState(
    item?.leadTimeDays ? String(item.leadTimeDays) : "",
  );
  const [preferredVendor, setPreferredVendor] = React.useState(
    item?.vendor ?? "",
  );
  const [supplierPartNumber, setSupplierPartNumber] = React.useState("");
  const [valuationMethod, setValuationMethod] = React.useState(
    item?.valuationMethod ?? "fifo",
  );
  const [incomeLedger, setIncomeLedger] = React.useState("Sales Accounts");
  const [expenseLedger, setExpenseLedger] =
    React.useState("Cost of Goods Sold");
  const [inventoryLedger, setInventoryLedger] = React.useState("Stock-in-Hand");
  const [standardCost, setStandardCost] = React.useState("");

  const [hasBatchTracking, setHasBatchTracking] = React.useState(false);
  const [hasSerialTracking, setHasSerialTracking] = React.useState(false);
  const [trackExpiry, setTrackExpiry] = React.useState(false);
  const [shelfLifeDays, setShelfLifeDays] = React.useState("365");
  const [safetyStock, setSafetyStock] = React.useState("");
  const [reorderQuantity, setReorderQuantity] = React.useState("");

  const [variants, setVariants] = React.useState<ItemVariantRow[]>([]);
  const [isBomActive, setIsBomActive] = React.useState(false);
  const [productionUnit, setProductionUnit] = React.useState("1 Unit");
  const [byProducts, setByProducts] = React.useState("");
  const [bomComponents, setBomComponents] = React.useState<BomComponentRow[]>(
    [],
  );

  const [eInvoiceApplicable, setEInvoiceApplicable] = React.useState(true);
  const [eWayBillThresholdOverride, setEWayBillThresholdOverride] =
    React.useState("");
  const [countryOfOrigin, setCountryOfOrigin] = React.useState(
    item?.countryOfOrigin ?? "IN",
  );
  const [customsTariffDuty, setCustomsTariffDuty] = React.useState("");
  const [mrpBasedTax, setMrpBasedTax] = React.useState(false);
  const [abatementRate, setAbatementRate] = React.useState("0");

  const [barcode, setBarcode] = React.useState(item?.barcode ?? "");
  const [eanUpc, setEanUpc] = React.useState("");
  const [mpn, setMpn] = React.useState(item?.mpn ?? "");
  const [brand, setBrand] = React.useState(item?.brand ?? "");
  const [asin, setAsin] = React.useState("");

  const [attachments, setAttachments] = React.useState<ItemAttachment[]>([]);
  const [customFields, setCustomFields] = React.useState<CustomFieldRow[]>([]);
  const [notes, setNotes] = React.useState(item?.notes ?? "");

  // Provenance tracking & Undo
  const [fieldProvenance, setFieldProvenance] = React.useState<
    Record<string, "user" | "suggested" | "default">
  >({});
  const [previousValuesBeforeSuggestion, setPreviousValuesBeforeSuggestion] =
    React.useState<Record<string, unknown> | null>(null);

  // Suggestions state
  const [suggestions, setSuggestions] = React.useState<HsnSuggestion[]>([]);
  const [isSuggesting, setIsSuggesting] = React.useState(false);
  const [hasAppliedSuggestion, setHasAppliedSuggestion] = React.useState(false);

  // Draft restored notice (lazy initialization to avoid effect setState)
  const [draftRestoredNotice, setDraftRestoredNotice] = React.useState<
    string | null
  >(() => {
    if (bundle.draft) {
      try {
        const parsed = JSON.parse(bundle.draft);
        if (parsed && parsed.name && parsed.name !== item?.name) {
          return `Restored draft from ${parsed.savedAt ? new Date(parsed.savedAt).toLocaleTimeString() : "previous session"}.`;
        }
      } catch {
        /* ignore */
      }
    }
    return null;
  });

  const draftKey = `item-form-draft-${item?.id ?? "new"}`;

  const markDirty = React.useCallback(() => {
    setIsDirty(true);
  }, []);

  // Compute selected unit symbol
  const selectedUnit = bundle.units.find((u) => u.id === unitId);
  const baseUnitSymbol = selectedUnit?.symbol || selectedUnit?.name || "PCS";
  const selectedGodown = bundle.godowns.find((g) => g.id === godownId);
  const locationName = selectedGodown?.name ?? "Primary Godown";
  const selectedGroup = bundle.groups.find((g) => g.id === stockGroupId);
  const categoryName = selectedGroup?.name ?? "General / Uncategorized";

  // Debounced Autosave (every 3 seconds when dirty)
  React.useEffect(() => {
    if (!isDirty) return;
    const timer = setTimeout(async () => {
      const payload = JSON.stringify({
        name,
        alias,
        description,
        sellingPrice,
        buyingPrice,
        hsnSac,
        gstRate,
        unitId,
        stockGroupId,
        status,
        itemType,
        savedAt: new Date().toISOString(),
      });
      await saveDraftAction(draftKey, payload);
    }, 3000);
    return () => clearTimeout(timer);
  }, [
    isDirty,
    name,
    alias,
    description,
    sellingPrice,
    buyingPrice,
    hsnSac,
    gstRate,
    unitId,
    stockGroupId,
    status,
    itemType,
    draftKey,
  ]);

  // Smart suggestions triggered by title / description pause
  React.useEffect(() => {
    if (!name || name.trim().length < 3 || hasAppliedSuggestion) return;
    const timer = setTimeout(async () => {
      setIsSuggesting(true);
      try {
        const res = await suggestHsnAction(name, description);
        if (res.ok && res.data.suggestions.length > 0) {
          setSuggestions(res.data.suggestions);
        }
      } catch {
        // Fallback gracefully
      } finally {
        setIsSuggesting(false);
      }
    }, 600);
    return () => clearTimeout(timer);
  }, [name, description, hasAppliedSuggestion]);

  // Apply suggestion
  const handleApplySuggestion = (s: HsnSuggestion) => {
    setPreviousValuesBeforeSuggestion({
      hsnSac,
      gstRate,
      unitId,
      stockGroupId,
      itemType,
    });

    setHsnSac(s.code);
    setGstRate(String(s.gstRate));
    setMatchedCandidate({
      code: s.code,
      description: s.description,
      unit: s.unit ?? null,
      isService: s.isService,
      cgstRate: s.cgstRate,
      sgstRate: s.sgstRate,
      igstRate: s.igstRate,
      cessRate: s.cessRate,
      effectiveFrom: "2026-04-01",
      notificationRef: null,
      category: s.category,
      score: 1.0,
    });

    if (s.isService) {
      setItemType("service");
      setTrackInventory(false);
    }

    if (s.unit) {
      const matchedUnit = bundle.units.find(
        (u) =>
          u.symbol?.toUpperCase() === s.unit?.toUpperCase() ||
          u.name.toUpperCase() === s.unit?.toUpperCase(),
      );
      if (matchedUnit) {
        setUnitId(matchedUnit.id);
      }
    }

    if (s.category) {
      const matchedCat = bundle.groups.find(
        (g) => g.name.toLowerCase() === s.category?.toLowerCase(),
      );
      if (matchedCat) {
        setStockGroupId(matchedCat.id);
        setCollections([matchedCat.name]);
      }
    }

    setFieldProvenance((prev) => ({
      ...prev,
      hsnSac: "suggested",
      gstRate: "suggested",
      unitId: s.unit ? "suggested" : (prev.unitId ?? "default"),
    }));

    setHasAppliedSuggestion(true);
    markDirty();
  };

  // Undo suggestion
  const handleUndoSuggestion = () => {
    if (!previousValuesBeforeSuggestion) return;
    setHsnSac((previousValuesBeforeSuggestion.hsnSac as string) ?? "");
    setGstRate((previousValuesBeforeSuggestion.gstRate as string) ?? "18");
    setUnitId(
      (previousValuesBeforeSuggestion.unitId as string) ??
        bundle.units[0]?.id ??
        "",
    );
    setStockGroupId(
      (previousValuesBeforeSuggestion.stockGroupId as string) ??
        bundle.groups[0]?.id ??
        "",
    );
    setItemType(
      (previousValuesBeforeSuggestion.itemType as
        "stock" | "service" | "non-stock") ?? "stock",
    );
    setHasAppliedSuggestion(false);
    setPreviousValuesBeforeSuggestion(null);
    setFieldProvenance((prev) => ({
      ...prev,
      hsnSac: "user",
      gstRate: "user",
      unitId: "user",
    }));
  };

  // Handle Toggle View in Advanced Mode
  const handleToggleView = (viewId: string) => {
    const isCurrentlyActive = activeViews.includes(viewId);
    if (isCurrentlyActive) {
      const updated = activeViews.filter((v) => v !== viewId);
      setActiveViews(updated);
      if (activeTab === viewId) setActiveTab("details");
      startTransition(async () => {
        await saveViewPreferenceAction(mode, updated);
      });
    } else {
      const updated = [...activeViews, viewId];
      setActiveViews(updated);
      setActiveTab(viewId);
      startTransition(async () => {
        await saveViewPreferenceAction(mode, updated);
      });
    }
  };

  // Save Item Handler
  const handleSave = (addAnother = false) => {
    if (!name.trim()) {
      setError("Please enter an item title / name.");
      setValidationErrors({ name: "Title is required" });
      setActiveTab("details");
      return;
    }
    setError(null);
    setValidationErrors({});

    startTransition(async () => {
      const isStock = itemType !== "service" && trackInventory;
      const validGroupId = bundle.groups.some((g) => g.id === stockGroupId)
        ? stockGroupId
        : (bundle.groups[0]?.id ?? null);

      const res = await saveItemAction(
        {
          name: name.trim(),
          alias: alias.trim() || null,
          description: description.trim() || null,
          stockGroupId: validGroupId,
          unitId: unitId || null,
          altUnit: hasAltUnit ? altUnit.trim() : null,
          altConversion: hasAltUnit ? altConversion.trim() : null,
          hsnSac: hsnSac.trim() || null,
          gstRate: gstRate || "18",
          taxInclusive,
          isNonGst,
          isNilRated,
          isExempt,
          reverseCharge,
          itcEligibility,
          cessRate: cessRate || "0",
          status,
          itemType,
          vendor: vendor !== "None" ? vendor : null,
          invoiceTemplate,
          tags,
          media,
          barcode: barcode.trim() || null,
          mpn: mpn.trim() || null,
          brand: brand.trim() || null,
          countryOfOrigin,
          valuationMethod,
          allowNegativeStock: sellOutOfStock,
          sellOutOfStock,
          minSalesQty: minSalesQty.trim() || null,
          maxSalesQty: maxSalesQty.trim() || null,
          salesDescription: salesDescription.trim() || null,
          purchaseDescription: purchaseDescription.trim() || null,
          leadTimeDays: leadTimeDays ? Number(leadTimeDays) : null,
          defaultSalesUnit: defaultSalesUnit || null,
          defaultPurchaseUnit: defaultPurchaseUnit || null,
          customFields:
            customFields.length > 0 ? JSON.stringify(customFields) : null,
          notes: notes.trim() || null,
          sellingPrice: sellingPrice.trim() || null,
          buyingPrice: buyingPrice.trim() || null,
          mrp: mrp.trim() || null,
          reorderLevel: reorderLevel.trim() || null,
          openingQuantity: isStock ? openingQuantity.trim() : "0",
          openingRate: isStock ? openingRate.trim() : "0.00",
          openingDate:
            isStock && openingDate
              ? (openingDate as unknown as undefined)
              : undefined,
          godownId: isStock && godownId ? godownId : null,
        },
        item?.id,
      );

      if (!res.ok) {
        setError(res.error);
        return;
      }

      // Clear draft on successful save
      await clearDraftAction(draftKey);
      setIsDirty(false);

      if (addAnother) {
        setName("");
        setSellingPrice("");
        setBuyingPrice("");
        setHsnSac("");
        setDescription("");
        setMedia([]);
        router.refresh();
      } else {
        router.push("/items");
        router.refresh();
      }
    });
  };

  const handleSaveRef = React.useRef(handleSave);
  React.useEffect(() => {
    handleSaveRef.current = handleSave;
  });

  // Keyboard Shortcuts (Ctrl+S, Ctrl+K, Esc)
  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        handleSaveRef.current();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setIsCategoryPickerOpen(true);
      } else if (e.key === "Escape") {
        setIsCategoryPickerOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // ── Step model ────────────────────────────────────────────────────────────
  // "Done" = the step's data is valid. Steps that ship with sensible defaults
  // (units, tax, inventory) must also have been opened once, so a fresh form
  // doesn't start half-checked.
  const [visitedSteps, setVisitedSteps] = React.useState<Set<string>>(
    () => new Set(isNew ? ["details"] : STANDARD_STEP_IDS),
  );

  const goToStep = (id: string) => {
    setActiveTab(id);
    setVisitedSteps((prev) => (prev.has(id) ? prev : new Set(prev).add(id)));
  };

  const visited = (id: string) => visitedSteps.has(id);

  const stepDone: Record<string, boolean> = {
    // Core steps
    details: name.trim().length > 0,
    basic: sellingPrice.trim().length > 0,
    units: visited("units") && Boolean(unitId),
    tax: visited("tax") && gstRate !== "",
    hsn: hsnSac.trim().length > 0,
    inventory: visited("inventory") && (!trackInventory || Boolean(godownId)),
    // Advanced steps
    sales: Boolean(salesDescription || minSalesQty || maxSalesQty),
    purchasing: Boolean(
      purchaseDescription || supplierPartNumber || leadTimeDays,
    ),
    accounting: standardCost.trim().length > 0,
    "stock-control": Boolean(
      hasBatchTracking ||
      hasSerialTracking ||
      trackExpiry ||
      safetyStock ||
      reorderQuantity,
    ),
    variants: variants.length > 0,
    manufacturing: isBomActive && bomComponents.length > 0,
    compliance: Boolean(
      eWayBillThresholdOverride ||
      customsTariffDuty ||
      mrpBasedTax ||
      abatementRate !== "0",
    ),
    identifiers: Boolean(barcode || eanUpc || mpn || brand || asin),
    attachments: attachments.length > 0,
    "custom-fields": customFields.length > 0,
    notes: notes.trim().length > 0,
  };

  const standardTabs = [
    {
      id: "details",
      label: "Basic details",
      hasAi: false,
      hasError: Boolean(validationErrors.name),
    },
    {
      id: "basic",
      label: "Pricing & identifiers",
      hasAi: false,
      hasError: false,
    },
    {
      id: "units",
      label: "Unit of measure",
      hasAi: fieldProvenance.unitId === "suggested",
      hasError: false,
    },
    {
      id: "tax",
      label: "GST & tax",
      hasAi: fieldProvenance.gstRate === "suggested",
      hasError: false,
    },
    {
      id: "hsn",
      label: itemType === "service" ? "SAC" : "HSN / SAC",
      hasAi: fieldProvenance.hsnSac === "suggested",
      hasError: false,
    },
    ...(itemType !== "service"
      ? [{ id: "inventory", label: "Inventory", hasAi: false, hasError: false }]
      : []),
  ].map((t) => ({ ...t, advanced: false }));

  const advancedExtraTabs = activeViews.map((viewId) => ({
    id: viewId,
    label: OPTIONAL_VIEWS.find((v) => v.id === viewId)?.label ?? viewId,
    hasAi: false,
    hasError: false,
    advanced: true,
  }));

  const visibleTabs = [...standardTabs, ...advancedExtraTabs];

  const activeIndex = Math.max(
    0,
    visibleTabs.findIndex((t) => t.id === activeTab),
  );
  const activeStep = visibleTabs[activeIndex]!;

  const railSteps: RailStep[] = visibleTabs.map((t) => ({
    ...t,
    done: Boolean(stepDone[t.id]),
  }));

  const advancedViewOptions = OPTIONAL_VIEWS.map((v) => ({
    id: v.id,
    label: v.label,
    enabled: activeViews.includes(v.id),
  }));

  return (
    <div
      className={cn(
        "mx-auto grid w-full max-w-full grid-cols-1 gap-4 px-8 pb-4 pt-2",
        "xl:grid-cols-[minmax(0,1fr)_23.5rem]",
        FORM_VIEWPORT_HEIGHT,
      )}
    >
      {/* Main column */}
      <section className="flex min-h-0 flex-col gap-3">
        {error && (
          <div className="flex shrink-0 items-center gap-2.5 rounded-xl border border-destructive/20 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive">
            <TriangleAlertIcon className="size-4 shrink-0" />
            <span className="font-medium">{error}</span>
          </div>
        )}

        {draftRestoredNotice && (
          <div className="flex shrink-0 items-center justify-between rounded-xl border border-primary/20 bg-primary/5 py-1.5 pl-3.5 pr-2 text-xs text-foreground">
            <span>{draftRestoredNotice}</span>
            <Button
              variant="ghost"
              size="sm"
              onClick={async () => {
                await clearDraftAction(draftKey);
                setDraftRestoredNotice(null);
              }}
              className="h-6 text-2xs font-semibold text-muted-foreground hover:text-foreground"
            >
              Discard draft
            </Button>
          </div>
        )}

        <div className="flex min-h-0 flex-1 flex-col gap-y-4">
          {/* Step body: each step is sized to fit; scrolls only on very short screens */}
          <div className="min-h-0 flex-1 scrollbar-none">
            {activeTab === "details" && (
              <div
                role="tabpanel"
                id="panel-details"
                aria-labelledby="tab-details"
                className="grid grid-cols-[minmax(0,1fr)_11rem] gap-6"
              >
                <div className="min-w-0 space-y-4">
                  <div className="space-y-1">
                    <Label className="text-muted-foreground">Item title</Label>
                    <Input
                      type="text"
                      size="xl"
                      value={name}
                      onChange={(e) => {
                        setName(e.target.value);
                        markDirty();
                        if (validationErrors.name) setValidationErrors({});
                      }}
                      placeholder="Add item title"
                      aria-label="Item title"
                      className={cn(
                        // borderless at rest (transparent keeps the 1px so nothing shifts on focus)
                        "-mx-3 h-auto w-full rounded-xl border-transparent bg-transparent px-0 py-1.5 font-medium before:shadow-none!",
                        // hover / focus surfaces
                        "hover:bg-gray-200/50 has-focus-visible:bg-card has-focus-visible:hover:bg-card",
                        validationErrors.name &&
                          "placeholder:text-destructive/50",
                      )}
                    />
                    {validationErrors.name && (
                      <p className="text-xs font-medium text-destructive">
                        {validationErrors.name}
                      </p>
                    )}
                  </div>

                  <HsnSuggestionBanner
                    suggestions={suggestions}
                    isLoading={isSuggesting}
                    onApply={handleApplySuggestion}
                    onDismiss={() => setSuggestions([])}
                    hasApplied={hasAppliedSuggestion}
                    onUndo={handleUndoSuggestion}
                  />

                  <RichDescriptionEditor
                    value={description}
                    onChange={(d) => {
                      setDescription(d);
                      markDirty();
                    }}
                  />
                </div>

                <MediaUploader
                  media={media}
                  onChange={(m) => {
                    setMedia(m);
                    markDirty();
                  }}
                  className="w-full"
                />
              </div>
            )}

            {activeTab === "basic" && (
              <div role="tabpanel" id="panel-basic" aria-labelledby="tab-basic">
                <BasicTab
                  sellingPrice={sellingPrice}
                  onSellingPriceChange={(val) => {
                    setSellingPrice(val);
                    markDirty();
                  }}
                  buyingPrice={buyingPrice}
                  onBuyingPriceChange={(val) => {
                    setBuyingPrice(val);
                    markDirty();
                  }}
                  mrp={mrp}
                  onMrpChange={(val) => {
                    setMrp(val);
                    markDirty();
                  }}
                  chargeTax={chargeTax}
                  onChargeTaxChange={(val) => {
                    setChargeTax(val);
                    markDirty();
                  }}
                  openingQuantity={openingQuantity}
                  onOpeningQuantityChange={(val) => {
                    setOpeningQuantity(val);
                    markDirty();
                  }}
                  openingRate={openingRate}
                  onOpeningRateChange={(val) => {
                    setOpeningRate(val);
                    markDirty();
                  }}
                  sku={alias}
                  onSkuChange={(val) => {
                    setAlias(val);
                    markDirty();
                  }}
                  barcode={barcode}
                  onBarcodeChange={(val) => {
                    setBarcode(val);
                    markDirty();
                  }}
                  trackInventory={trackInventory}
                  onTrackInventoryChange={(val) => {
                    setTrackInventory(val);
                    markDirty();
                  }}
                  sellWhenOutOfStock={sellOutOfStock}
                  onSellWhenOutOfStockChange={(val) => {
                    setSellOutOfStock(val);
                    markDirty();
                  }}
                  hasAltUnit={hasAltUnit}
                  onToggleAltUnit={() => {
                    setHasAltUnit(!hasAltUnit);
                    markDirty();
                  }}
                  altUnit={altUnit}
                  altConversion={altConversion}
                  baseUnitSymbol={baseUnitSymbol}
                  locationName={locationName}
                  fieldProvenance={fieldProvenance}
                />
              </div>
            )}

            {activeTab === "units" && (
              <div role="tabpanel" id="panel-units" aria-labelledby="tab-units">
                <UnitsTab
                  unitId={unitId}
                  onUnitIdChange={(val: string) => {
                    setUnitId(val);
                    markDirty();
                  }}
                  units={bundle.units}
                  hasAltUnit={hasAltUnit}
                  onHasAltUnitChange={(val) => {
                    setHasAltUnit(val);
                    markDirty();
                  }}
                  altUnit={altUnit}
                  onAltUnitChange={(val) => {
                    setAltUnit(val);
                    markDirty();
                  }}
                  altConversion={altConversion}
                  onAltConversionChange={(val) => {
                    setAltConversion(val);
                    markDirty();
                  }}
                  defaultSalesUnit={defaultSalesUnit}
                  onDefaultSalesUnitChange={(val) => {
                    setDefaultSalesUnit(val);
                    markDirty();
                  }}
                  defaultPurchaseUnit={defaultPurchaseUnit}
                  onDefaultPurchaseUnitChange={(val) => {
                    setDefaultPurchaseUnit(val);
                    markDirty();
                  }}
                  sellingPrice={sellingPrice}
                  fieldProvenance={fieldProvenance}
                />
              </div>
            )}

            {activeTab === "tax" && (
              <div role="tabpanel" id="panel-tax" aria-labelledby="tab-tax">
                <TaxTab
                  gstRate={gstRate}
                  onGstRateChange={(val) => {
                    setGstRate(val);
                    markDirty();
                  }}
                  cessRate={cessRate}
                  onCessRateChange={(val) => {
                    setCessRate(val);
                    markDirty();
                  }}
                  taxInclusive={taxInclusive}
                  onTaxInclusiveChange={(val) => {
                    setTaxInclusive(val);
                    markDirty();
                  }}
                  isNonGst={isNonGst}
                  onIsNonGstChange={(val) => {
                    setIsNonGst(val);
                    markDirty();
                  }}
                  isNilRated={isNilRated}
                  onIsNilRatedChange={(val) => {
                    setIsNilRated(val);
                    markDirty();
                  }}
                  isExempt={isExempt}
                  onIsExemptChange={(val) => {
                    setIsExempt(val);
                    markDirty();
                  }}
                  reverseCharge={reverseCharge}
                  onReverseChargeChange={(val) => {
                    setReverseCharge(val);
                    markDirty();
                  }}
                  itcEligibility={itcEligibility}
                  onItcEligibilityChange={(val) => {
                    setItcEligibility(val);
                    markDirty();
                  }}
                  sellingPrice={sellingPrice}
                  fieldProvenance={fieldProvenance}
                />
              </div>
            )}

            {activeTab === "hsn" && (
              <div role="tabpanel" id="panel-hsn" aria-labelledby="tab-hsn">
                <HsnTab
                  hsnSac={hsnSac}
                  onHsnSacChange={(val) => {
                    setHsnSac(val);
                    markDirty();
                  }}
                  matchedCandidate={matchedCandidate}
                  onSelectCandidate={(c) => {
                    setHsnSac(c.code);
                    setGstRate(String(c.igstRate));
                    setMatchedCandidate(c);
                    markDirty();
                  }}
                  itemType={itemType}
                  fieldProvenance={fieldProvenance}
                />
              </div>
            )}

            {activeTab === "inventory" && itemType !== "service" && (
              <div
                role="tabpanel"
                id="panel-inventory"
                aria-labelledby="tab-inventory"
              >
                <InventoryTab
                  trackInventory={trackInventory}
                  onTrackInventoryChange={(val) => {
                    setTrackInventory(val);
                    markDirty();
                  }}
                  godownId={godownId}
                  onGodownChange={(val) => {
                    setGodownId(val);
                    markDirty();
                  }}
                  godowns={bundle.godowns}
                  openingQuantity={openingQuantity}
                  onOpeningQuantityChange={(val) => {
                    setOpeningQuantity(val);
                    markDirty();
                  }}
                  openingRate={openingRate}
                  onOpeningRateChange={(val) => {
                    setOpeningRate(val);
                    markDirty();
                  }}
                  openingDate={openingDate}
                  onOpeningDateChange={(val) => {
                    setOpeningDate(val);
                    markDirty();
                  }}
                  reorderLevel={reorderLevel}
                  onReorderLevelChange={(val) => {
                    setReorderLevel(val);
                    markDirty();
                  }}
                  sellWhenOutOfStock={sellOutOfStock}
                  onSellWhenOutOfStockChange={(val) => {
                    setSellOutOfStock(val);
                    markDirty();
                  }}
                  barcode={barcode}
                  onBarcodeChange={(val) => {
                    setBarcode(val);
                    markDirty();
                  }}
                  baseUnitSymbol={baseUnitSymbol}
                />
              </div>
            )}

            {/* Optional Advanced Views */}
            {activeTab === "sales" && (
              <div role="tabpanel" id="panel-sales" aria-labelledby="tab-sales">
                <SalesTab
                  salesDescription={salesDescription}
                  onSalesDescriptionChange={(val) => {
                    setSalesDescription(val);
                    markDirty();
                  }}
                  minSaleQty={minSalesQty}
                  onMinSaleQtyChange={(val) => {
                    setMinSalesQty(val);
                    markDirty();
                  }}
                  maxSaleQty={maxSalesQty}
                  onMaxSaleQtyChange={(val) => {
                    setMaxSalesQty(val);
                    markDirty();
                  }}
                  baseUnitSymbol={baseUnitSymbol}
                  sellingPrice={sellingPrice}
                />
              </div>
            )}

            {activeTab === "purchasing" && (
              <div
                role="tabpanel"
                id="panel-purchasing"
                aria-labelledby="tab-purchasing"
              >
                <PurchasingTab
                  buyingPrice={buyingPrice}
                  onBuyingPriceChange={(val) => {
                    setBuyingPrice(val);
                    markDirty();
                  }}
                  preferredVendor={preferredVendor}
                  onPreferredVendorChange={(val) => {
                    setPreferredVendor(val);
                    markDirty();
                  }}
                  vendorLeadTimeDays={leadTimeDays}
                  onVendorLeadTimeDaysChange={(val) => {
                    setLeadTimeDays(val);
                    markDirty();
                  }}
                  minOrderQty="1"
                  onMinOrderQtyChange={() => {}}
                  purchaseDescription={purchaseDescription}
                  onPurchaseDescriptionChange={(val) => {
                    setPurchaseDescription(val);
                    markDirty();
                  }}
                  supplierPartNumber={supplierPartNumber}
                  onSupplierPartNumberChange={(val) => {
                    setSupplierPartNumber(val);
                    markDirty();
                  }}
                  baseUnitSymbol={baseUnitSymbol}
                />
              </div>
            )}

            {activeTab === "accounting" && (
              <div
                role="tabpanel"
                id="panel-accounting"
                aria-labelledby="tab-accounting"
              >
                <AccountingTab
                  valuationMethod={valuationMethod}
                  onValuationMethodChange={(val) => {
                    setValuationMethod(val);
                    markDirty();
                  }}
                  incomeLedger={incomeLedger}
                  onIncomeLedgerChange={(val) => {
                    setIncomeLedger(val);
                    markDirty();
                  }}
                  expenseLedger={expenseLedger}
                  onExpenseLedgerChange={(val) => {
                    setExpenseLedger(val);
                    markDirty();
                  }}
                  inventoryLedger={inventoryLedger}
                  onInventoryLedgerChange={(val) => {
                    setInventoryLedger(val);
                    markDirty();
                  }}
                  standardCost={standardCost}
                  onStandardCostChange={(val) => {
                    setStandardCost(val);
                    markDirty();
                  }}
                />
              </div>
            )}

            {activeTab === "stock-control" && (
              <div
                role="tabpanel"
                id="panel-stock-control"
                aria-labelledby="tab-stock-control"
              >
                <StockControlTab
                  hasBatchTracking={hasBatchTracking}
                  onHasBatchTrackingChange={(val) => {
                    setHasBatchTracking(val);
                    markDirty();
                  }}
                  hasSerialTracking={hasSerialTracking}
                  onHasSerialTrackingChange={(val) => {
                    setHasSerialTracking(val);
                    markDirty();
                  }}
                  trackExpiry={trackExpiry}
                  onTrackExpiryChange={(val) => {
                    setTrackExpiry(val);
                    markDirty();
                  }}
                  shelfLifeDays={shelfLifeDays}
                  onShelfLifeDaysChange={(val) => {
                    setShelfLifeDays(val);
                    markDirty();
                  }}
                  safetyStock={safetyStock}
                  onSafetyStockChange={(val) => {
                    setSafetyStock(val);
                    markDirty();
                  }}
                  reorderQuantity={reorderQuantity}
                  onReorderQuantityChange={(val) => {
                    setReorderQuantity(val);
                    markDirty();
                  }}
                  baseUnitSymbol={baseUnitSymbol}
                />
              </div>
            )}

            {activeTab === "variants" && (
              <div
                role="tabpanel"
                id="panel-variants"
                aria-labelledby="tab-variants"
              >
                <VariantsTab
                  basePrice={sellingPrice}
                  baseSku={alias}
                  baseUnitSymbol={baseUnitSymbol}
                  variants={variants}
                  onVariantsChange={(v) => {
                    setVariants(v);
                    markDirty();
                  }}
                />
              </div>
            )}

            {activeTab === "manufacturing" && (
              <div
                role="tabpanel"
                id="panel-manufacturing"
                aria-labelledby="tab-manufacturing"
              >
                <ManufacturingTab
                  isBomActive={isBomActive}
                  onIsBomActiveChange={(val) => {
                    setIsBomActive(val);
                    markDirty();
                  }}
                  productionUnit={productionUnit}
                  onProductionUnitChange={(val) => {
                    setProductionUnit(val);
                    markDirty();
                  }}
                  byProducts={byProducts}
                  onByProductsChange={(val) => {
                    setByProducts(val);
                    markDirty();
                  }}
                  bomComponents={bomComponents}
                  onBomComponentsChange={(c) => {
                    setBomComponents(c);
                    markDirty();
                  }}
                />
              </div>
            )}

            {activeTab === "compliance" && (
              <div
                role="tabpanel"
                id="panel-compliance"
                aria-labelledby="tab-compliance"
              >
                <ComplianceTab
                  eInvoiceApplicable={eInvoiceApplicable}
                  onEInvoiceApplicableChange={(val) => {
                    setEInvoiceApplicable(val);
                    markDirty();
                  }}
                  eWayBillThresholdOverride={eWayBillThresholdOverride}
                  onEWayBillThresholdOverrideChange={(val) => {
                    setEWayBillThresholdOverride(val);
                    markDirty();
                  }}
                  countryOfOrigin={countryOfOrigin}
                  onCountryOfOriginChange={(val) => {
                    setCountryOfOrigin(val);
                    markDirty();
                  }}
                  customsTariffDuty={customsTariffDuty}
                  onCustomsTariffDutyChange={(val) => {
                    setCustomsTariffDuty(val);
                    markDirty();
                  }}
                  mrpBasedTax={mrpBasedTax}
                  onMrpBasedTaxChange={(val) => {
                    setMrpBasedTax(val);
                    markDirty();
                  }}
                  abatementRate={abatementRate}
                  onAbatementRateChange={(val) => {
                    setAbatementRate(val);
                    markDirty();
                  }}
                />
              </div>
            )}

            {activeTab === "identifiers" && (
              <div
                role="tabpanel"
                id="panel-identifiers"
                aria-labelledby="tab-identifiers"
              >
                <IdentifiersTab
                  barcode={barcode}
                  onBarcodeChange={(val) => {
                    setBarcode(val);
                    markDirty();
                  }}
                  eanUpc={eanUpc}
                  onEanUpcChange={(val) => {
                    setEanUpc(val);
                    markDirty();
                  }}
                  mpn={mpn}
                  onMpnChange={(val) => {
                    setMpn(val);
                    markDirty();
                  }}
                  brand={brand}
                  onBrandChange={(val) => {
                    setBrand(val);
                    markDirty();
                  }}
                  asin={asin}
                  onAsinChange={(val) => {
                    setAsin(val);
                    markDirty();
                  }}
                />
              </div>
            )}

            {activeTab === "attachments" && (
              <div
                role="tabpanel"
                id="panel-attachments"
                aria-labelledby="tab-attachments"
              >
                <AttachmentsTab
                  attachments={attachments}
                  onAttachmentsChange={(a) => {
                    setAttachments(a);
                    markDirty();
                  }}
                />
              </div>
            )}

            {activeTab === "custom-fields" && (
              <div
                role="tabpanel"
                id="panel-custom-fields"
                aria-labelledby="tab-custom-fields"
              >
                <CustomFieldsTab
                  customFields={customFields}
                  onCustomFieldsChange={(cf) => {
                    setCustomFields(cf);
                    markDirty();
                  }}
                />
              </div>
            )}

            {activeTab === "notes" && (
              <div role="tabpanel" id="panel-notes" aria-labelledby="tab-notes">
                <NotesTab
                  notes={notes}
                  onNotesChange={(val) => {
                    setNotes(val);
                    markDirty();
                  }}
                  createdAt={item ? "Active in Books" : undefined}
                  updatedAt={item ? "Recently synced" : undefined}
                />
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Right rail */}
      <aside className="min-h-0 xl:h-full">
        <RightRail
          steps={railSteps}
          activeStepId={activeStep.id}
          onSelectStep={goToStep}
          advancedViews={advancedViewOptions}
          onToggleAdvancedView={handleToggleView}
          onSave={() => handleSave(false)}
          onSaveAndAddAnother={() => handleSave(true)}
          isPending={isPending}
          isDirty={isDirty}
          status={status}
          onStatusChange={(s) => {
            setStatus(s);
            markDirty();
          }}
          category={categoryName}
          onOpenCategoryPicker={() => setIsCategoryPickerOpen(true)}
          itemType={itemType}
          onItemTypeChange={(t) => {
            setItemType(t);
            if (t === "service") {
              setTrackInventory(false);
              if (activeTab === "inventory") setActiveTab("details");
            }
            markDirty();
          }}
          vendor={vendor}
          onVendorChange={(v) => {
            setVendor(v);
            markDirty();
          }}
          invoiceTemplate={invoiceTemplate}
          onInvoiceTemplateChange={(tmpl) => {
            setInvoiceTemplate(tmpl);
            markDirty();
          }}
          collections={collections}
          onAddCollection={(col) => {
            if (!collections.includes(col)) {
              setCollections([...collections, col]);
              markDirty();
            }
          }}
          onRemoveCollection={(col) => {
            setCollections(collections.filter((c) => c !== col));
            markDirty();
          }}
          tags={tags}
          onAddTag={(tag) => {
            if (!tags.includes(tag)) {
              setTags([...tags, tag]);
              markDirty();
            }
          }}
          onRemoveTag={(tag) => {
            setTags(tags.filter((t) => t !== tag));
            markDirty();
          }}
          vendorOptions={[
            "None",
            "Havells India",
            "Polycab",
            "Schneider",
            "Finolex",
            "Siemens",
          ]}
        />
      </aside>

      <CategoryPickerPopover
        isOpen={isCategoryPickerOpen}
        onClose={() => setIsCategoryPickerOpen(false)}
        selectedCategory={categoryName}
        onSelect={(catName: string) => {
          // Find or create group
          const matched = bundle.groups.find(
            (g) => g.name.toLowerCase() === catName.toLowerCase(),
          );
          if (matched) {
            setStockGroupId(matched.id);
          }
          if (!collections.includes(catName)) {
            setCollections([catName, ...collections.slice(1)]);
          }
          markDirty();
        }}
      />
    </div>
  );
}
