"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import {
  TriangleAlertIcon,
  PlusIcon,
} from "@indisoftpro/ui/components/ui/icons";
import type { MastersBundle } from "./actions";
import type { StockItemRow, HsnSuggestion, HsnCandidate } from "@indisoftpro/services/stock";
import {
  saveItemAction,
  suggestHsnAction,
  saveDraftAction,
  clearDraftAction,
  saveViewPreferenceAction,
  duplicateItemAction,
} from "./actions";
import { cn } from "@indisoftpro/ui/lib/utils";

// Custom modular components
import { HeaderDirtyPill } from "./components/header-dirty-pill";
import { MediaUploader } from "./components/media-uploader";
import { RichDescriptionEditor } from "./components/rich-description-editor";
import { HsnSuggestionBanner } from "./components/hsn-suggestion-banner";
import { RightRail } from "./components/right-rail";
import { CategoryPickerPopover } from "./components/category-picker-popover";
import { ViewPickerPopover, OPTIONAL_VIEWS } from "./components/view-picker-popover";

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
import { VariantsTab, type ItemVariantRow } from "./components/tabs/variants-tab";
import { ManufacturingTab, type BomComponentRow } from "./components/tabs/manufacturing-tab";
import { ComplianceTab } from "./components/tabs/compliance-tab";
import { IdentifiersTab } from "./components/tabs/identifiers-tab";
import { AttachmentsTab, type ItemAttachment } from "./components/tabs/attachments-tab";
import { CustomFieldsTab, type CustomFieldRow } from "./components/tabs/custom-fields-tab";
import { NotesTab } from "./components/tabs/notes-tab";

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
  const [validationErrors, setValidationErrors] = React.useState<Record<string, string>>({});

  // Mode: Standard vs Advanced
  const [mode, setMode] = React.useState<"standard" | "advanced">(
    (bundle.viewPreference?.mode as "standard" | "advanced") ?? "standard",
  );
  const [activeViews, setActiveViews] = React.useState<string[]>(
    bundle.viewPreference?.activeViews ?? ["sales", "purchasing"],
  );
  const [activeTab, setActiveTab] = React.useState<string>("basic");
  const [isViewPickerOpen, setIsViewPickerOpen] = React.useState(false);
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
  const [itemType, setItemType] = React.useState<"stock" | "service" | "non-stock">(
    (item?.itemType as "stock" | "service" | "non-stock") ?? initialType,
  );
  const [stockGroupId, setStockGroupId] = React.useState(
    item?.stockGroupId ?? bundle.groups[0]?.id ?? "",
  );
  const [vendor, setVendor] = React.useState(item?.vendor ?? "None");
  const [invoiceTemplate, setInvoiceTemplate] = React.useState(
    item?.invoiceTemplate ?? "Standard Tax Invoice",
  );
  const [tags, setTags] = React.useState<string[]>(item?.tags ?? ["GST Ready", "Standard"]);
  const [collections, setCollections] = React.useState<string[]>([
    bundle.groups.find((g) => g.id === item?.stockGroupId)?.name ?? "Primary Item Group",
  ]);

  // Pricing
  const [sellingPrice, setSellingPrice] = React.useState(item?.sellingPrice ?? "");
  const [buyingPrice, setBuyingPrice] = React.useState(item?.buyingPrice ?? "");
  const [mrp, setMrp] = React.useState(item?.mrp ?? "");
  const [chargeTax, setChargeTax] = React.useState(true);
  const [taxInclusive, setTaxInclusive] = React.useState(item?.taxInclusive ?? false);

  // Tax & HSN
  const [gstRate, setGstRate] = React.useState(item?.gstRate ?? "18");
  const [cessRate, setCessRate] = React.useState(item?.cessRate ?? "0");
  const [hsnSac, setHsnSac] = React.useState(item?.hsnSac ?? "");
  const [matchedCandidate, setMatchedCandidate] = React.useState<HsnCandidate | null>(null);
  const [isNonGst, setIsNonGst] = React.useState(item?.isNonGst ?? false);
  const [isNilRated, setIsNilRated] = React.useState(item?.isNilRated ?? false);
  const [isExempt, setIsExempt] = React.useState(item?.isExempt ?? false);
  const [reverseCharge, setReverseCharge] = React.useState(item?.reverseCharge ?? false);
  const [itcEligibility, setItcEligibility] = React.useState(item?.itcEligibility ?? "eligible");

  // Units
  const [unitId, setUnitId] = React.useState(
    item?.unitId ?? bundle.units[0]?.id ?? "",
  );
  const [hasAltUnit, setHasAltUnit] = React.useState(Boolean(item?.altUnit));
  const [altUnit, setAltUnit] = React.useState(item?.altUnit ?? "Piece");
  const [altConversion, setAltConversion] = React.useState(item?.altConversion ?? "12");
  const [defaultSalesUnit, setDefaultSalesUnit] = React.useState(item?.defaultSalesUnit ?? "");
  const [defaultPurchaseUnit, setDefaultPurchaseUnit] = React.useState(item?.defaultPurchaseUnit ?? "");

  // Inventory
  const [trackInventory, setTrackInventory] = React.useState(
    itemType !== "service",
  );
  const [godownId, setGodownId] = React.useState(bundle.godowns[0]?.id ?? "");
  const [openingQuantity, setOpeningQuantity] = React.useState(item?.openingQuantity ?? "0");
  const [openingRate, setOpeningRate] = React.useState(item?.openingRate ?? "0.00");
  const [openingDate, setOpeningDate] = React.useState("2026-04-01");
  const [reorderLevel, setReorderLevel] = React.useState(item?.reorderLevel ?? "");
  const [sellOutOfStock, setSellOutOfStock] = React.useState(item?.sellOutOfStock ?? false);

  // Advanced Views State
  const [salesDescription, setSalesDescription] = React.useState(item?.salesDescription ?? "");
  const [purchaseDescription, setPurchaseDescription] = React.useState(item?.purchaseDescription ?? "");
  const [minSalesQty, setMinSalesQty] = React.useState(item?.minSalesQty ?? "");
  const [maxSalesQty, setMaxSalesQty] = React.useState(item?.maxSalesQty ?? "");
  const [leadTimeDays, setLeadTimeDays] = React.useState(item?.leadTimeDays ? String(item.leadTimeDays) : "");
  const [preferredVendor, setPreferredVendor] = React.useState(item?.vendor ?? "");
  const [supplierPartNumber, setSupplierPartNumber] = React.useState("");
  const [valuationMethod, setValuationMethod] = React.useState(item?.valuationMethod ?? "fifo");
  const [incomeLedger, setIncomeLedger] = React.useState("Sales Accounts");
  const [expenseLedger, setExpenseLedger] = React.useState("Cost of Goods Sold");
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
  const [bomComponents, setBomComponents] = React.useState<BomComponentRow[]>([]);

  const [eInvoiceApplicable, setEInvoiceApplicable] = React.useState(true);
  const [eWayBillThresholdOverride, setEWayBillThresholdOverride] = React.useState("");
  const [countryOfOrigin, setCountryOfOrigin] = React.useState(item?.countryOfOrigin ?? "IN");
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
  const [draftRestoredNotice, setDraftRestoredNotice] = React.useState<string | null>(() => {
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
  }, [isDirty, name, alias, description, sellingPrice, buyingPrice, hsnSac, gstRate, unitId, stockGroupId, status, itemType, draftKey]);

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
      unitId: s.unit ? "suggested" : prev.unitId ?? "default",
    }));

    setHasAppliedSuggestion(true);
    markDirty();
  };

  // Undo suggestion
  const handleUndoSuggestion = () => {
    if (!previousValuesBeforeSuggestion) return;
    setHsnSac((previousValuesBeforeSuggestion.hsnSac as string) ?? "");
    setGstRate((previousValuesBeforeSuggestion.gstRate as string) ?? "18");
    setUnitId((previousValuesBeforeSuggestion.unitId as string) ?? (bundle.units[0]?.id ?? ""));
    setStockGroupId((previousValuesBeforeSuggestion.stockGroupId as string) ?? (bundle.groups[0]?.id ?? ""));
    setItemType((previousValuesBeforeSuggestion.itemType as "stock" | "service" | "non-stock") ?? "stock");
    setHasAppliedSuggestion(false);
    setPreviousValuesBeforeSuggestion(null);
    setFieldProvenance((prev) => ({
      ...prev,
      hsnSac: "user",
      gstRate: "user",
      unitId: "user",
    }));
  };

  // Handle Mode Change
  const handleModeChange = (newMode: "standard" | "advanced") => {
    setMode(newMode);
    startTransition(async () => {
      await saveViewPreferenceAction(newMode, activeViews);
    });
  };

  // Handle Toggle View in Advanced Mode
  const handleToggleView = (viewId: string) => {
    const isCurrentlyActive = activeViews.includes(viewId);
    if (isCurrentlyActive) {
      const updated = activeViews.filter((v) => v !== viewId);
      setActiveViews(updated);
      if (activeTab === viewId) setActiveTab("basic");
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
      setActiveTab("basic");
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
          customFields: customFields.length > 0 ? JSON.stringify(customFields) : null,
          notes: notes.trim() || null,
          sellingPrice: sellingPrice.trim() || null,
          buyingPrice: buyingPrice.trim() || null,
          mrp: mrp.trim() || null,
          reorderLevel: reorderLevel.trim() || null,
          openingQuantity: isStock ? openingQuantity.trim() : "0",
          openingRate: isStock ? openingRate.trim() : "0.00",
          openingDate: isStock && openingDate ? (openingDate as unknown as undefined) : undefined,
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
        setIsViewPickerOpen(false);
        setIsCategoryPickerOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // Tab definitions
  const standardTabs = [
    { id: "basic", label: "Basic", hasAi: false, hasError: Boolean(validationErrors.name) },
    { id: "units", label: "Units", hasAi: fieldProvenance.unitId === "suggested", hasError: false },
    { id: "tax", label: "Tax", hasAi: fieldProvenance.gstRate === "suggested", hasError: false },
    { id: "hsn", label: itemType === "service" ? "SAC" : "HSN / SAC", hasAi: fieldProvenance.hsnSac === "suggested", hasError: false },
    ...(itemType !== "service"
      ? [{ id: "inventory", label: "Inventory", hasAi: false, hasError: false }]
      : []),
  ];

  const advancedExtraTabs = activeViews.map((viewId) => {
    const def = OPTIONAL_VIEWS.find((v) => v.id === viewId);
    return {
      id: viewId,
      label: def?.label ?? viewId,
      hasAi: false,
      hasError: false,
    };
  });

  const visibleTabs = mode === "advanced" ? [...standardTabs, ...advancedExtraTabs] : standardTabs;

  return (
    <div className="flex flex-col min-h-screen bg-background">
      {/* Sticky Header with Unsaved Pill & Mode Toggle */}
      <HeaderDirtyPill
        title={name.trim() || (isNew ? "Add item" : "Edit item")}
        isNew={isNew}
        isDirty={isDirty}
        isPending={isPending}
        mode={mode}
        onModeChange={handleModeChange}
        onSave={() => handleSave(false)}
        onSaveAndAddAnother={() => handleSave(true)}
        onDuplicate={
          item?.id
            ? () => {
                startTransition(async () => {
                  const dup = await duplicateItemAction(item.id);
                  if (dup.ok) router.push(`/items/${dup.data.id}`);
                });
              }
            : undefined
        }
        onDiscard={() => {
          router.push("/items");
        }}
      />

      {/* Error alert */}
      {error && (
        <div className="max-w-6xl mx-auto w-full px-4 sm:px-6 pt-4">
          <div className="rounded-xl bg-destructive/10 border border-destructive/20 p-3.5 text-xs text-destructive flex items-center gap-2.5">
            <TriangleAlertIcon className="size-4 shrink-0" />
            <span className="font-medium">{error}</span>
          </div>
        </div>
      )}

      {/* Draft Restored Banner */}
      {draftRestoredNotice && (
        <div className="max-w-6xl mx-auto w-full px-4 sm:px-6 pt-3">
          <div className="rounded-xl bg-primary/5 border border-primary/20 px-3.5 py-2 text-xs flex items-center justify-between text-foreground">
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
        </div>
      )}

      {/* Main 2-Column Shopify-like Layout (≥1100px: 2 columns, <1100px: single column stack) */}
      <div className="max-w-6xl mx-auto w-full px-4 sm:px-6 pt-6 pb-20 grid grid-cols-1 xl:grid-cols-3 gap-8 items-start">
        {/* Left Column (Main Form - 2/3 width) */}
        <div className="xl:col-span-2 space-y-6">
          {/* Borderless Shopify Title Input directly on page background */}
          <div className="space-y-1">
            <Input
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                markDirty();
                if (validationErrors.name) setValidationErrors({});
              }}
              placeholder="Add item title"
              aria-label="Item title"
              className={cn(
                "w-full bg-transparent border-0 px-0 h-auto text-2xl sm:text-3xl font-bold tracking-tight text-foreground placeholder:text-muted-foreground/40 focus-visible:ring-0 shadow-none",
                validationErrors.name && "placeholder:text-destructive/50",
              )}
            />
            {validationErrors.name && (
              <p className="text-xs text-destructive font-medium">{validationErrors.name}</p>
            )}
          </div>

          {/* Smart HSN/SAC Suggestion Banner */}
          <HsnSuggestionBanner
            suggestions={suggestions}
            isLoading={isSuggesting}
            onApply={handleApplySuggestion}
            onDismiss={() => setSuggestions([])}
            hasApplied={hasAppliedSuggestion}
            onUndo={handleUndoSuggestion}
          />

          {/* Media Card */}
          <MediaUploader
            media={media}
            onChange={(m) => {
              setMedia(m);
              markDirty();
            }}
          />

          {/* Description Card with Rich Toolbar */}
          <RichDescriptionEditor
            value={description}
            onChange={(d) => {
              setDescription(d);
              markDirty();
            }}
          />

          {/* Horizontal Tabs Navigation Strip */}
          <div className="space-y-4">
            <div
              role="tablist"
              aria-label="Item form sections"
              className="flex items-center gap-1 border-b border-border overflow-x-auto scrollbar-none pb-px"
            >
              {visibleTabs.map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <Button
                    key={tab.id}
                    variant="ghost"
                    size="sm"
                    role="tab"
                    id={`tab-${tab.id}`}
                    aria-selected={isActive}
                    aria-controls={`panel-${tab.id}`}
                    onClick={() => setActiveTab(tab.id)}
                    className={cn(
                      "relative flex items-center gap-1.5 px-3.5 py-2.5 h-9 text-xs font-semibold whitespace-nowrap transition-colors rounded-none border-b-2 -mb-px hover:bg-transparent",
                      isActive
                        ? "border-primary text-foreground"
                        : "border-transparent text-muted-foreground hover:text-foreground hover:border-muted-foreground/30",
                    )}
                  >
                    <span>{tab.label}</span>
                    {/* Sparkle indicator for AI-suggested fields */}
                    {tab.hasAi && (
                      <span className="flex size-1.5 rounded-full bg-primary" title="Contains AI autofilled values" />
                    )}
                    {/* Error badge */}
                    {tab.hasError && (
                      <span className="flex size-1.5 rounded-full bg-destructive" title="Contains required fields" />
                    )}
                  </Button>
                );
              })}

              {/* Advanced Mode: "+ Add view" button at the end */}
              {mode === "advanced" && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setIsViewPickerOpen(true)}
                  className="flex items-center gap-1 px-3 h-8 text-xs font-medium text-primary hover:text-primary/80 transition-colors ml-1 hover:bg-transparent"
                >
                  <PlusIcon className="size-3.5" />
                  <span>Add view</span>
                </Button>
              )}
            </div>

            {/* Tab Panels */}
            <div className="pt-2">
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
                <div role="tabpanel" id="panel-inventory" aria-labelledby="tab-inventory">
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
                <div role="tabpanel" id="panel-purchasing" aria-labelledby="tab-purchasing">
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
                <div role="tabpanel" id="panel-accounting" aria-labelledby="tab-accounting">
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
                <div role="tabpanel" id="panel-stock-control" aria-labelledby="tab-stock-control">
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
                <div role="tabpanel" id="panel-variants" aria-labelledby="tab-variants">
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
                <div role="tabpanel" id="panel-manufacturing" aria-labelledby="tab-manufacturing">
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
                <div role="tabpanel" id="panel-compliance" aria-labelledby="tab-compliance">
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
                <div role="tabpanel" id="panel-identifiers" aria-labelledby="tab-identifiers">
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
                <div role="tabpanel" id="panel-attachments" aria-labelledby="tab-attachments">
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
                <div role="tabpanel" id="panel-custom-fields" aria-labelledby="tab-custom-fields">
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
        </div>

        {/* Right Rail Column (Organization & Meta - 1/3 width) */}
        <div className="xl:col-span-1">
          <RightRail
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
                if (activeTab === "inventory") setActiveTab("basic");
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
            vendorOptions={["None", "Havells India", "Polycab", "Schneider", "Finolex", "Siemens"]}
          />
        </div>
      </div>

      {/* Popovers */}
      <ViewPickerPopover
        activeViews={activeViews}
        onToggleView={handleToggleView}
        isOpen={isViewPickerOpen}
        onClose={() => setIsViewPickerOpen(false)}
      />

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
