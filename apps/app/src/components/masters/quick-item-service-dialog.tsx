"use client";

import * as React from "react";
import Decimal from "decimal.js";
import {
  ITEM_GST_APPLICABILITY,
  ITEM_UNIT_ROLES,
  ITEM_UNIT_ROLE_LABELS,
  VALUATION_METHODS,
  normalizeItemUnitRole,
  resolveInheritedGroupDefaults,
  suggestHsnMatches,
  validateDefaultTransactionUnits,
  validateItemUnitConversions,
  type ItemGstApplicability,
  type ItemItcEligibility,
  type ItemTaxSlabInput,
  type ItemUnitRole,
  type TaxCalculationType,
} from "@coridawn/contracts";
import type { StockItemDefaultsSuggestion } from "@coridawn/services/cpc";
import { TDS_TCS_RULES } from "@coridawn/tax";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Alert, AlertDescription } from "@coridawn/ui/components/ui/alert";
import { Button } from "@coridawn/ui/components/ui/button";
import { UnifiedCombobox } from "@coridawn/ui/components/ui/combobox";
import { Divider } from "@coridawn/ui/components/ui/divider";
import {
  ChoiceCard,
  ChoiceCardGroup,
} from "@coridawn/ui/components/ui/progressive-well";
import { FormField } from "@coridawn/ui/components/ui/field";
import {
  FormCard,
  FormCardBody,
  FormCardHeader,
} from "@coridawn/ui/components/ui/form-card";
import { Grid } from "@coridawn/ui/components/ui/grid";
import { QueryContainer } from "@coridawn/ui/components/ui/query-container";
import { DateField } from "@coridawn/ui/components/patterns/date-field";
import {
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@coridawn/ui/components/ui/dialog";
import { Illustration } from "@coridawn/ui/components/ui/illustration";
import {
  ChevronDownIcon,
  ChevronRightIcon,
  FileTextIcon,
  PackageIcon,
  PlusIcon,
  SparklesIcon,
  TrashIcon,
} from "@coridawn/ui/components/ui/icons";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import { Switch } from "@coridawn/ui/components/ui/switch";
import { Textarea } from "@coridawn/ui/components/ui/textarea";
import { DuplicateHint } from "@/components/duplicates/duplicate-hint";
import { useDuplicateCheck } from "@/components/duplicates/use-duplicate-check";
import {
  GodownOpeningStockGrid,
  createEmptyOpeningRow,
  type GodownOpeningRow,
} from "@/components/patterns/godown-opening-stock-grid";
import { HsnSacCombobox } from "@/components/patterns/hsn-sac-combobox";
import {
  CostCentrePicker,
  ProfitCentrePicker,
  type SelectableCentreItem,
} from "@/components/patterns/centre-picker";
import { EntityCombobox } from "@/components/patterns/entity-combobox";
import {
  getCpcBootstrapAction,
  suggestStockItemDefaultsAction,
} from "@/app/(shell)/accounting/cpc-actions";
import {
  patchQuickItemControllingAction,
  saveStockGroupAction,
  saveUnitAction,
} from "@/app/(shell)/items/actions";
import { ITEM_ITC_OPTIONS } from "@/app/(shell)/items/item-editor/components/item-controlling-card";
import type { ExtendedItemItcEligibility } from "@/app/(shell)/items/item-editor/state/types";
import {
  getInventoryMastersAction,
  quickCreateItemAction,
  type QuickLedgerOption,
  type QuickStockCategoryOption,
  type QuickStockGroupOption,
  type StockItemOption,
  type UnitOption,
} from "@/app/(shell)/vouchers/actions";

export interface QuickGodownOption {
  id: string;
  name: string;
  allowDirectStock?: boolean;
  isActive?: boolean;
}

export interface QuickItemServiceDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialName?: string;
  defaultItemType?: "stock" | "service" | "non-stock";
  godowns?: ReadonlyArray<QuickGodownOption>;
  units?: ReadonlyArray<UnitOption>;
  groups?: ReadonlyArray<QuickStockGroupOption>;
  categories?: ReadonlyArray<QuickStockCategoryOption>;
  incomeLedgers?: ReadonlyArray<QuickLedgerOption>;
  expenseLedgers?: ReadonlyArray<QuickLedgerOption>;
  multiGodownEnabled?: boolean;
  enableSaveAndAnother?: boolean;
  onItemCreated: (item: StockItemOption) => void;
}

const FALLBACK_UNITS_GOODS = [
  { value: "Nos", label: "Nos (Numbers)" },
  { value: "Pcs", label: "Pcs (Pieces)" },
  { value: "Kg", label: "Kg (Kilograms)" },
  { value: "Box", label: "Box (Boxes)" },
  { value: "Mtr", label: "Mtr (Metres)" },
  { value: "Ltr", label: "Ltr (Litres)" },
  { value: "Set", label: "Set (Sets)" },
];

const FALLBACK_UNITS_SERVICE = [
  { value: "Hrs", label: "Hrs (Hours)" },
  { value: "Day", label: "Day (Days)" },
  { value: "Month", label: "Month (Months)" },
  { value: "Unit", label: "Unit / Service" },
];

const QUICK_GST_RATES = ["0", "5", "12", "18", "28", "40"] as const;

const APPLICABILITY_LABELS: Record<ItemGstApplicability, string> = {
  applicable: "Taxable (Regular GST)",
  nil_rated: "Nil-rated (0% GST)",
  exempt: "Exempt under GST",
  non_gst: "Non-GST supply",
  not_applicable: "Not applicable",
};

const QUICK_TDS_SECTIONS = TDS_TCS_RULES.filter(
  (r) => r.kind === "tds" && !r.isRepealed,
).map((r) => ({ code: r.code, label: r.label }));

const NONE_VALUE = "__none__";

interface SlabDraftRow {
  key: string;
  minRupees: string;
  maxRupees: string;
  gstRate: string;
  cessRate: string;
}

function getTopHsnSuggestion(name: string, unit: string, isService: boolean) {
  const trimmed = name.trim();
  if (!trimmed || trimmed.length < 3) return null;
  const top = suggestHsnMatches({
    title: trimmed,
    unitHint: unit,
    supplyTypeHint: isService ? "services" : "goods",
    limit: 1,
  })[0];
  return top && top.confidence >= 0.55 ? top : null;
}

function parseRupeesToPaise(val: string): number {
  const cleaned = val.trim();
  if (!cleaned) return 0;
  try {
    return new Decimal(cleaned).times(100).round().toNumber();
  } catch {
    return 0;
  }
}

export function QuickItemServiceDialog({
  open,
  onOpenChange,
  initialName = "",
  defaultItemType = "stock",
  godowns: propGodowns,
  units: propUnits,
  groups: propGroups,
  categories: propCategories,
  incomeLedgers: propIncomeLedgers,
  expenseLedgers: propExpenseLedgers,
  multiGodownEnabled: propMultiGodown,
  enableSaveAndAnother = true,
  onItemCreated,
}: QuickItemServiceDialogProps) {
  const [loadedMasters, setLoadedMasters] = React.useState<{
    godowns: QuickGodownOption[];
    units: UnitOption[];
    groups: QuickStockGroupOption[];
    categories: QuickStockCategoryOption[];
    incomeLedgers: QuickLedgerOption[];
    expenseLedgers: QuickLedgerOption[];
    multiGodownEnabled: boolean;
  } | null>(null);
  const [localUnits, setLocalUnits] = React.useState<UnitOption[]>([]);
  const [localGroups, setLocalGroups] = React.useState<QuickStockGroupOption[]>(
    [],
  );
  const [cpcCentres, setCpcCentres] = React.useState<{
    costCentres: SelectableCentreItem[];
    profitCentres: SelectableCentreItem[];
  }>({ costCentres: [], profitCentres: [] });

  React.useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void getCpcBootstrapAction().then((res) => {
      if (cancelled || !res.ok) return;
      setCpcCentres({
        costCentres: res.data.costCentres,
        profitCentres: res.data.profitCentres.filter((p) => !p.isSystem),
      });
    });
    return () => {
      cancelled = true;
    };
  }, [open]);

  React.useEffect(() => {
    if (!open) return;
    if (
      propGroups !== undefined &&
      propUnits !== undefined &&
      propGodowns !== undefined
    ) {
      return;
    }
    let cancelled = false;
    void getInventoryMastersAction().then((res) => {
      if (cancelled || !res.ok) return;
      setLoadedMasters({
        godowns: res.data.godowns,
        units: res.data.units ?? [],
        groups: res.data.stockGroups ?? [],
        categories: res.data.stockCategories ?? [],
        incomeLedgers: res.data.incomeLedgers ?? [],
        expenseLedgers: res.data.expenseLedgers ?? [],
        multiGodownEnabled: Boolean(res.data.multiGodownEnabled),
      });
    });
    return () => {
      cancelled = true;
    };
  }, [open, propGroups, propUnits, propGodowns]);

  const rawGodowns = React.useMemo(
    () => propGodowns ?? loadedMasters?.godowns ?? [],
    [propGodowns, loadedMasters],
  );
  const directGodowns = React.useMemo(
    () =>
      rawGodowns.filter(
        (g) => g.allowDirectStock !== false && g.isActive !== false,
      ),
    [rawGodowns],
  );
  const hiddenContainerCount = rawGodowns.length - directGodowns.length;

  const units = React.useMemo(() => {
    const base = propUnits ?? loadedMasters?.units ?? [];
    const seen = new Set(base.map((u) => u.id));
    return [...base, ...localUnits.filter((u) => !seen.has(u.id))];
  }, [propUnits, loadedMasters, localUnits]);

  const groups = React.useMemo(() => {
    const base = propGroups ?? loadedMasters?.groups ?? [];
    const seen = new Set(base.map((g) => g.id));
    return [...base, ...localGroups.filter((g) => !seen.has(g.id))];
  }, [propGroups, loadedMasters, localGroups]);

  const categories = propCategories ?? loadedMasters?.categories ?? [];
  const incomeLedgers = propIncomeLedgers ?? loadedMasters?.incomeLedgers ?? [];
  const expenseLedgers =
    propExpenseLedgers ?? loadedMasters?.expenseLedgers ?? [];
  const isMultiGodown =
    propMultiGodown ??
    loadedMasters?.multiGodownEnabled ??
    directGodowns.length > 1;

  // Core item state
  const [itemType, setItemType] = React.useState<
    "stock" | "service" | "non-stock"
  >(defaultItemType);
  const [name, setName] = React.useState(initialName);
  const [sku, setSku] = React.useState("");
  const [alias, setAlias] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [stockGroupId, setStockGroupId] = React.useState<string>(NONE_VALUE);
  const [stockCategoryId, setStockCategoryId] =
    React.useState<string>(NONE_VALUE);
  const [unit, setUnit] = React.useState(
    defaultItemType === "service" ? "Hrs" : "Nos",
  );
  const [selectedUnitId, setSelectedUnitId] = React.useState<string | null>(
    null,
  );
  const [sellingPrice, setSellingPrice] = React.useState("");
  const [standardCost, setStandardCost] = React.useState("");
  const [mrp, setMrp] = React.useState("");
  const [barcode, setBarcode] = React.useState("");

  const duplicateCheck = useDuplicateCheck({
    entity: "stock_item",
    candidate: { name, sku, alias, barcode },
    enabled: open,
  });

  // Tax & GST state
  const [hsnSac, setHsnSac] = React.useState("");
  const [hsnDescription, setHsnDescription] = React.useState("");
  const [hasCustomHsn, setHasCustomHsn] = React.useState(false);
  const [hasCustomGst, setHasCustomGst] = React.useState(false);
  const [taxability, setTaxability] =
    React.useState<ItemGstApplicability>("applicable");
  const [gstRate, setGstRate] = React.useState("18");
  const [taxInclusive, setTaxInclusive] = React.useState(false);
  const [isTaxInclusivePurchase, setIsTaxInclusivePurchase] =
    React.useState(false);
  const [showAdvancedTax, setShowAdvancedTax] = React.useState(false);
  const [taxCalculationType, setTaxCalculationType] =
    React.useState<TaxCalculationType>("on_value");
  const [cessRate, setCessRate] = React.useState("");
  const [cessPerUnitRupees, setCessPerUnitRupees] = React.useState("");
  const [reverseCharge, setReverseCharge] = React.useState(false);
  const [itcEligibility, setItcEligibility] =
    React.useState<ExtendedItemItcEligibility>("eligible");
  const [defaultCostCentreId, setDefaultCostCentreId] = React.useState<
    string | null
  >(null);
  const [defaultProfitCentreId, setDefaultProfitCentreId] = React.useState<
    string | null
  >(null);
  const [cogsAccountId, setCogsAccountId] = React.useState<string>(NONE_VALUE);
  const [defaultTdsSection, setDefaultTdsSection] = React.useState<
    string | null
  >(null);
  const [smartDefaultsSuggestion, setSmartDefaultsSuggestion] =
    React.useState<StockItemDefaultsSuggestion | null>(null);
  const [taxEffectiveFrom, setTaxEffectiveFrom] = React.useState("");
  const [slabs, setSlabs] = React.useState<SlabDraftRow[]>([
    {
      key: "slab-1",
      minRupees: "0",
      maxRupees: "1000",
      gstRate: "5",
      cessRate: "0",
    },
    {
      key: "slab-2",
      minRupees: "1000.01",
      maxRupees: "",
      gstRate: "12",
      cessRate: "0",
    },
  ]);

  // More Details (collapsible)
  const [showMoreDetails, setShowMoreDetails] = React.useState(false);
  const [moreTab, setMoreTab] = React.useState<
    "pricing" | "inventory" | "accounting"
  >("pricing");
  const [alternateUnitId, setAlternateUnitId] =
    React.useState<string>(NONE_VALUE);
  const [alternateUnitRole, setAlternateUnitRole] =
    React.useState<ItemUnitRole>("both");
  const [altUnitNumerator, setAltUnitNumerator] = React.useState("");
  const [altUnitDenominator, setAltUnitDenominator] = React.useState("1");
  const [defaultPurchaseUnitId, setDefaultPurchaseUnitId] = React.useState<
    string | null
  >(null);
  const [defaultSalesUnitId, setDefaultSalesUnitId] = React.useState<
    string | null
  >(null);
  const [defaultGodownId, setDefaultGodownId] =
    React.useState<string>(NONE_VALUE);
  const [valuationMethod, setValuationMethod] =
    React.useState<(typeof VALUATION_METHODS)[number]>("weighted_average");
  const [reorderLevel, setReorderLevel] = React.useState("");
  const [reorderQty, setReorderQty] = React.useState("");
  const [reorderMinOrderQty, setReorderMinOrderQty] = React.useState("");
  const [reorderMaxOrderQty, setReorderMaxOrderQty] = React.useState("");
  const [minStockLevel, setMinStockLevel] = React.useState("");
  const [maxStockLevel, setMaxStockLevel] = React.useState("");
  const [isBatchWise, setIsBatchWise] = React.useState(false);
  const [trackExpiry, setTrackExpiry] = React.useState(false);
  const [shelfLifeDays, setShelfLifeDays] = React.useState("");
  const [expiryAlertDays, setExpiryAlertDays] = React.useState("30");
  const [isSerialWise, setIsSerialWise] = React.useState(false);
  const [allowNegativeStock, setAllowNegativeStock] = React.useState(false);
  const [incomeAccountId, setIncomeAccountId] =
    React.useState<string>(NONE_VALUE);
  const [expenseAccountId, setExpenseAccountId] =
    React.useState<string>(NONE_VALUE);
  const [openingRows, setOpeningRows] = React.useState<GodownOpeningRow[]>([]);

  // Inline Quick Add Group / Unit
  const [quickGroupOpen, setQuickGroupOpen] = React.useState(false);
  const [quickGroupName, setQuickGroupName] = React.useState("");
  const [quickUnitOpen, setQuickUnitOpen] = React.useState(false);
  const [quickUnitName, setQuickUnitName] = React.useState("");
  const [quickUnitSymbol, setQuickUnitSymbol] = React.useState("");
  const [inlineSaving, setInlineSaving] = React.useState(false);

  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [statusMessage, setStatusMessage] = React.useState<string | null>(null);
  const nameInputRef = React.useRef<HTMLInputElement>(null);

  const availableUnits = React.useMemo(() => {
    const fallback =
      itemType === "stock" ? FALLBACK_UNITS_GOODS : FALLBACK_UNITS_SERVICE;
    if (units.length === 0) {
      return fallback.map((u) => ({
        value: u.value,
        label: u.label,
        unitId: null as string | null,
        symbol: u.value,
      }));
    }
    return units.map((u) => {
      const sym = (u.symbol ?? u.name).trim();
      return {
        value: sym,
        label: u.uqc ? `${sym} (${u.name} · ${u.uqc})` : `${sym} (${u.name})`,
        unitId: u.id,
        symbol: sym,
      };
    });
  }, [units, itemType]);

  const inheritedGroupTax = React.useMemo(() => {
    if (stockGroupId === NONE_VALUE || groups.length === 0) return null;
    return resolveInheritedGroupDefaults(
      groups.map((g) => ({
        id: g.id,
        name: g.name,
        parentId: g.parentId,
        defaultHsnSac: g.defaultHsnSac,
        defaultGstTaxability: g.defaultGstTaxability,
        defaultGstRate: g.defaultGstRate,
        defaultValuationMethod: g.defaultValuationMethod,
      })),
      stockGroupId,
    );
  }, [stockGroupId, groups]);

  React.useEffect(() => {
    if (!open) return;
    const title = name.trim();
    if (title.length < 3) {
      setSmartDefaultsSuggestion(null);
      return;
    }
    let active = true;
    const timer = setTimeout(() => {
      void suggestStockItemDefaultsAction({
        itemName: title,
        itemType: itemType === "service" ? "service" : "stock",
      })
        .then((res) => {
          if (active && res.ok) setSmartDefaultsSuggestion(res.data);
        })
        .catch(() => {});
    }, 350);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [open, name, itemType]);

  const inheritedGroupProfitCentre = React.useMemo(() => {
    if (stockGroupId === NONE_VALUE || groups.length === 0) return null;
    const byId = new Map(groups.map((g) => [g.id, g]));
    const visited = new Set<string>();
    let curId: string | null = stockGroupId;
    while (curId && !visited.has(curId) && visited.size < 16) {
      visited.add(curId);
      const g = byId.get(curId);
      if (!g) break;
      if (g.defaultProfitCentreId) {
        const pcName =
          cpcCentres.profitCentres.find((p) => p.id === g.defaultProfitCentreId)
            ?.name ?? "Group Profit Centre";
        return {
          id: g.defaultProfitCentreId,
          name: pcName,
          sourceGroupName: g.name,
        };
      }
      curId = g.parentId;
    }
    return null;
  }, [stockGroupId, groups, cpcCentres.profitCentres]);

  const smartPc =
    smartDefaultsSuggestion?.defaultProfitCentre &&
    smartDefaultsSuggestion.defaultProfitCentre.id !== defaultProfitCentreId
      ? smartDefaultsSuggestion.defaultProfitCentre
      : null;

  const resetForm = React.useCallback(
    (keepType: "stock" | "service" | "non-stock", nextInitialName = "") => {
      setItemType(keepType);
      setName(nextInitialName);
      setSku("");
      setAlias("");
      setDescription("");
      setStockGroupId(NONE_VALUE);
      setStockCategoryId(NONE_VALUE);
      setSellingPrice("");
      setStandardCost("");
      setMrp("");
      setBarcode("");
      setHasCustomHsn(false);
      setHasCustomGst(false);
      setTaxability("applicable");
      setGstRate("18");
      setHsnSac("");
      setHsnDescription("");
      setTaxInclusive(false);
      setIsTaxInclusivePurchase(false);
      setTaxCalculationType("on_value");
      setCessRate("");
      setCessPerUnitRupees("");
      setReverseCharge(false);
      setItcEligibility("eligible");
      setDefaultCostCentreId(null);
      setDefaultProfitCentreId(null);
      setCogsAccountId(NONE_VALUE);
      setDefaultTdsSection(null);
      setSmartDefaultsSuggestion(null);
      setTaxEffectiveFrom("");
      setAlternateUnitId(NONE_VALUE);
      setAlternateUnitRole("both");
      setAltUnitNumerator("");
      setAltUnitDenominator("1");
      setDefaultPurchaseUnitId(null);
      setDefaultSalesUnitId(null);
      setDefaultGodownId(NONE_VALUE);
      setReorderLevel("");
      setReorderQty("");
      setReorderMinOrderQty("");
      setReorderMaxOrderQty("");
      setMinStockLevel("");
      setMaxStockLevel("");
      setIsBatchWise(false);
      setTrackExpiry(false);
      setShelfLifeDays("");
      setExpiryAlertDays("30");
      setIsSerialWise(false);
      setAllowNegativeStock(false);
      setIncomeAccountId(NONE_VALUE);
      setExpenseAccountId(NONE_VALUE);
      setOpeningRows([
        createEmptyOpeningRow(
          isMultiGodown ? "" : (directGodowns[0]?.id ?? ""),
          "",
        ),
      ]);
      setErrorMessage(null);
      setTimeout(() => nameInputRef.current?.focus(), 20);
    },
    [isMultiGodown, directGodowns],
  );

  React.useEffect(() => {
    if (open) {
      resetForm(defaultItemType, initialName);
      setStatusMessage(null);
      const preferredSymbol = defaultItemType === "service" ? "Hrs" : "Nos";
      const matched =
        availableUnits.find(
          (u) => u.symbol.toLowerCase() === preferredSymbol.toLowerCase(),
        ) ?? availableUnits[0];
      const nextUnit = matched?.symbol ?? preferredSymbol;
      setUnit(nextUnit);
      setSelectedUnitId(matched?.unitId ?? null);
      const suggested = getTopHsnSuggestion(
        initialName,
        nextUnit,
        defaultItemType === "service",
      );
      if (suggested) {
        setHsnSac(suggested.code);
        setGstRate(String(Number(suggested.gstRate)));
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialName, defaultItemType]);

  // Apply group defaults softly when user selects a stock group
  const handleGroupChange = (nextGroupId: string) => {
    setStockGroupId(nextGroupId);
    if (nextGroupId === NONE_VALUE) return;
    const resolved = resolveInheritedGroupDefaults(
      groups.map((g) => ({
        id: g.id,
        name: g.name,
        parentId: g.parentId,
        defaultHsnSac: g.defaultHsnSac,
        defaultGstTaxability: g.defaultGstTaxability,
        defaultGstRate: g.defaultGstRate,
        defaultValuationMethod: g.defaultValuationMethod,
      })),
      nextGroupId,
    );
    if (!hasCustomHsn && resolved.hsnSac) {
      setHsnSac(resolved.hsnSac);
    }
    if (!hasCustomGst && resolved.gstRate) {
      setGstRate(String(Number(resolved.gstRate)));
    }
    if (
      resolved.valuationMethod &&
      VALUATION_METHODS.includes(
        resolved.valuationMethod as (typeof VALUATION_METHODS)[number],
      )
    ) {
      setValuationMethod(
        resolved.valuationMethod as (typeof VALUATION_METHODS)[number],
      );
    }
  };

  const handleNameChange = (nextName: string) => {
    setName(nextName);
    if (!hasCustomHsn) {
      const suggested = getTopHsnSuggestion(
        nextName,
        unit,
        itemType === "service",
      );
      if (suggested) {
        setHsnSac(suggested.code);
        if (!hasCustomGst) setGstRate(String(Number(suggested.gstRate)));
      }
    }
  };

  const handleTypeChange = (type: "stock" | "service" | "non-stock") => {
    setItemType(type);
    const preferred =
      type === "service" ? "Hrs" : type === "non-stock" ? "Nos" : "Nos";
    const matched =
      availableUnits.find(
        (u) => u.symbol.toLowerCase() === preferred.toLowerCase(),
      ) ?? availableUnits[0];
    const nextUnit = matched?.symbol ?? preferred;
    setUnit(nextUnit);
    setSelectedUnitId(matched?.unitId ?? null);
    if (!hasCustomHsn) {
      const suggested = getTopHsnSuggestion(name, nextUnit, type === "service");
      if (suggested) {
        setHsnSac(suggested.code);
        if (!hasCustomGst) setGstRate(String(Number(suggested.gstRate)));
      } else {
        setHsnSac("");
      }
    }
  };

  const handleInlineCreateGroup = async () => {
    const trimmed = quickGroupName.trim();
    if (!trimmed) return;
    setInlineSaving(true);
    setErrorMessage(null);
    const res = await saveStockGroupAction({ name: trimmed });
    setInlineSaving(false);
    if (!res.ok) {
      setErrorMessage(res.error);
      return;
    }
    const created: QuickStockGroupOption = {
      id: res.data.id,
      name: res.data.name,
      parentId: res.data.parentId,
      defaultHsnSac: res.data.defaultHsnSac,
      defaultGstTaxability: res.data.defaultGstTaxability,
      defaultGstRate: res.data.defaultGstRate,
      defaultValuationMethod: res.data.defaultValuationMethod,
    };
    setLocalGroups((prev) => [...prev, created]);
    setStockGroupId(created.id);
    setQuickGroupName("");
    setQuickGroupOpen(false);
  };

  const handleInlineCreateUnit = async () => {
    const uName = quickUnitName.trim();
    const uSym = (quickUnitSymbol.trim() || uName).toUpperCase();
    if (!uName) return;
    setInlineSaving(true);
    setErrorMessage(null);
    const res = await saveUnitAction({
      name: uName,
      symbol: uSym,
      uqc: "OTH",
      isSimple: true,
      decimalPlaces: 2,
    });
    setInlineSaving(false);
    if (!res.ok) {
      setErrorMessage(res.error);
      return;
    }
    if (res.data) {
      const created: UnitOption = {
        id: res.data.id,
        name: res.data.name,
        symbol: res.data.symbol,
        uqc: res.data.uqc,
      };
      setLocalUnits((prev) => [...prev, created]);
      setUnit(created.symbol ?? created.name);
      setSelectedUnitId(created.id);
    }
    setQuickUnitName("");
    setQuickUnitSymbol("");
    setQuickUnitOpen(false);
  };

  const submitForm = async (createAnother: boolean) => {
    if (!name.trim()) {
      setErrorMessage("Enter an item or service name.");
      return;
    }
    if (!duplicateCheck.canSubmit) {
      setErrorMessage(
        duplicateCheck.hard.length > 0
          ? "Resolve the duplicate match before saving."
          : "Tick Keep both to confirm creating a similar item.",
      );
      return;
    }
    if (itemType === "stock" && hsnSac.trim().startsWith("99")) {
      setErrorMessage(
        "Goods cannot have a Services Accounting Code (SAC 99xxxx). Provide a valid goods HSN (Chapters 01–97).",
      );
      return;
    }
    if (
      itemType === "service" &&
      hsnSac.trim() &&
      !hsnSac.trim().startsWith("99")
    ) {
      setErrorMessage(
        "Services must use a Services Accounting Code starting with 99 (e.g. 9983 or 9987).",
      );
      return;
    }

    const positiveOpeningRows =
      itemType === "stock"
        ? openingRows.filter((r) => Number(r.quantity.trim() || "0") > 0)
        : [];
    if (isMultiGodown && positiveOpeningRows.some((r) => !r.godownId)) {
      setErrorMessage(
        "Select a warehouse/godown for every opening stock row with quantity > 0.",
      );
      return;
    }

    if (
      itemType === "stock" &&
      alternateUnitId !== NONE_VALUE &&
      selectedUnitId
    ) {
      const den = Number(altUnitDenominator || "0");
      const num = Number(altUnitNumerator || "0");
      if (!(den > 0) || !(num > 0)) {
        setErrorMessage(
          "Alternate unit conversion quantities must be greater than zero.",
        );
        return;
      }
      let normalizedConversions: ReturnType<typeof validateItemUnitConversions>;
      try {
        normalizedConversions = validateItemUnitConversions(selectedUnitId, [
          {
            altUnitId: alternateUnitId,
            factor: (num / den).toFixed(6),
            role: alternateUnitRole,
          },
        ]);
      } catch (convErr) {
        setErrorMessage(
          convErr instanceof Error
            ? convErr.message
            : "Alternate unit configuration is invalid.",
        );
        return;
      }
      const defaultUnitCheck = validateDefaultTransactionUnits({
        baseUnitId: selectedUnitId,
        conversions: normalizedConversions,
        defaultPurchaseUnitId,
        defaultSalesUnitId,
      });
      if (!defaultUnitCheck.valid) {
        setErrorMessage(
          defaultUnitCheck.errors.defaultPurchaseUnitId ??
            defaultUnitCheck.errors.defaultSalesUnitId ??
            "Default transaction unit is invalid for this item.",
        );
        return;
      }
    }

    const parsedSlabs: ItemTaxSlabInput[] | undefined =
      taxCalculationType === "on_item_rate_slab"
        ? slabs.map((s) => ({
            minRatePaise: parseRupeesToPaise(s.minRupees),
            maxRatePaise: s.maxRupees.trim()
              ? parseRupeesToPaise(s.maxRupees)
              : null,
            gstRate: s.gstRate || "0",
            cessRate: s.cessRate || "0",
            effectiveFrom: taxEffectiveFrom || null,
          }))
        : undefined;

    setIsSubmitting(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const res = await quickCreateItemAction({
        name: name.trim(),
        sku: sku.trim() || null,
        alias: alias.trim() || null,
        description: description.trim() || null,
        itemType,
        stockGroupId: stockGroupId === NONE_VALUE ? null : stockGroupId,
        stockCategoryId:
          stockCategoryId === NONE_VALUE ? null : stockCategoryId,
        defaultGodownId:
          itemType === "stock" && defaultGodownId !== NONE_VALUE
            ? defaultGodownId
            : null,
        unitId: selectedUnitId,
        baseUnit: unit,
        alternateUnitId:
          itemType === "stock" && alternateUnitId !== NONE_VALUE
            ? alternateUnitId
            : null,
        alternateUnitRole:
          itemType === "stock" && alternateUnitId !== NONE_VALUE
            ? alternateUnitRole
            : "both",
        altUnitNumerator: altUnitNumerator.trim() || null,
        altUnitDenominator: altUnitDenominator.trim() || null,
        defaultPurchaseUnitId:
          itemType === "stock" ? defaultPurchaseUnitId : null,
        defaultSalesUnitId: itemType === "stock" ? defaultSalesUnitId : null,
        sellingPrice: sellingPrice.trim() || undefined,
        standardCost: standardCost.trim() || undefined,
        mrp: mrp.trim() || null,
        barcode: barcode.trim() || null,
        gstRate: taxability === "applicable" ? gstRate : "0",
        hsnSac: hsnSac.trim() || undefined,
        hsnDescription: hsnDescription.trim() || null,
        taxCalculationType,
        taxability,
        taxInclusive,
        isTaxInclusivePurchase,
        cessRate: cessRate.trim() || null,
        cessPerUnitPaise: parseRupeesToPaise(cessPerUnitRupees),
        reverseCharge,
        itcEligibility: (itcEligibility === "ineligible_17_5"
          ? "ineligible_17_5"
          : "eligible") as ItemItcEligibility,
        taxEffectiveFrom: taxEffectiveFrom || null,
        taxSlabs: parsedSlabs,
        valuationMethod,
        incomeAccountId:
          incomeAccountId === NONE_VALUE ? null : incomeAccountId,
        expenseAccountId:
          expenseAccountId === NONE_VALUE ? null : expenseAccountId,
        allowNegativeStock: itemType === "stock" ? allowNegativeStock : false,
        isBatchWise: itemType === "stock" ? isBatchWise : false,
        trackExpiry: itemType === "stock" ? trackExpiry : false,
        isSerialWise: itemType === "stock" ? isSerialWise : false,
        reorderLevel: itemType === "stock" ? reorderLevel.trim() || null : null,
        reorderQty: itemType === "stock" ? reorderQty.trim() || null : null,
        reorderMinOrderQty:
          itemType === "stock" ? reorderMinOrderQty.trim() || null : null,
        reorderMaxOrderQty:
          itemType === "stock" ? reorderMaxOrderQty.trim() || null : null,
        minStockLevel:
          itemType === "stock" ? minStockLevel.trim() || null : null,
        maxStockLevel:
          itemType === "stock" ? maxStockLevel.trim() || null : null,
        shelfLifeDays:
          itemType === "stock" && shelfLifeDays.trim()
            ? Number.parseInt(shelfLifeDays, 10) || null
            : null,
        expiryAlertDays:
          itemType === "stock" && expiryAlertDays.trim()
            ? Number.parseInt(expiryAlertDays, 10)
            : 30,
        openingBalances:
          positiveOpeningRows.length > 0
            ? positiveOpeningRows.map((r) => ({
                godownId: r.godownId || null,
                quantity: r.quantity.trim(),
                rate: r.rate.trim() || standardCost.trim() || "0",
              }))
            : undefined,
        acknowledgeSimilar: duplicateCheck.acknowledged,
        acknowledgedMatchIds: duplicateCheck.acknowledgedMatchIds,
      });

      if (!res.ok) {
        duplicateCheck.applyServerDuplicateError(
          res.code,
          res.duplicateMatches,
        );
        setErrorMessage(res.error);
        return;
      }

      const needsControllingPatch =
        Boolean(defaultCostCentreId) ||
        Boolean(defaultProfitCentreId) ||
        cogsAccountId !== NONE_VALUE ||
        Boolean(defaultTdsSection) ||
        itcEligibility === "capital_goods" ||
        itcEligibility === "input_services";

      if (needsControllingPatch) {
        await patchQuickItemControllingAction(res.data.id, {
          defaultCostCentreId,
          defaultProfitCentreId,
          cogsAccountId: cogsAccountId === NONE_VALUE ? null : cogsAccountId,
          defaultTdsSection,
          itcEligibility,
        });
      }

      onItemCreated({
        ...res.data,
        defaultCostCentreId:
          defaultCostCentreId ?? res.data.defaultCostCentreId ?? null,
        defaultProfitCentreId:
          defaultProfitCentreId ?? res.data.defaultProfitCentreId ?? null,
      });
      if (createAnother) {
        const createdName = res.data.name;
        resetForm(itemType, "");
        setStatusMessage(`Saved "${createdName}". Ready for next entry.`);
      } else {
        onOpenChange(false);
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Failed to save item",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleFormKeyDown = (e: React.KeyboardEvent<HTMLFormElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      if (!isSubmitting && name.trim() && duplicateCheck.canSubmit) {
        void submitForm(e.shiftKey && enableSaveAndAnother);
      }
    }
  };

  const numericGst = taxability === "applicable" ? Number(gstRate || "0") : 0;
  const halfGst = Number.isFinite(numericGst)
    ? (numericGst / 2).toFixed(numericGst % 2 === 0 ? 0 : 2)
    : "0";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {itemType === "stock" ? (
              <PackageIcon
                aria-hidden="true"
                className="size-4 text-success-foreground"
              />
            ) : (
              <FileTextIcon
                aria-hidden="true"
                className="size-4 text-info-foreground"
              />
            )}
            <span>
              {itemType === "stock"
                ? "Quick create stock item"
                : "Quick create service"}
            </span>
          </DialogTitle>
        </DialogHeader>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitForm(false);
          }}
          onKeyDown={handleFormKeyDown}
          className="flex min-h-0 flex-1 flex-col"
        >
          <DialogPanel className="flex flex-col gap-4">
            {statusMessage && (
              <Alert variant="success">
                <AlertDescription>{statusMessage}</AlertDescription>
              </Alert>
            )}
            {errorMessage && (
              <Alert variant="error">
                <AlertDescription>{errorMessage}</AlertDescription>
              </Alert>
            )}

            {/* 1. Stock vs Service vs Non-stock choice cards */}
            <ChoiceCardGroup columns={3} aria-label="Supply classification">
              <ChoiceCard
                selected={itemType === "stock"}
                onSelect={() => handleTypeChange("stock")}
                media={
                  <Illustration
                    name="item-type-stock"
                    size="xs"
                    className="h-11 w-14"
                  />
                }
                title="Stock"
                description="Tracked inventory & HSN"
              />
              <ChoiceCard
                selected={itemType === "service"}
                onSelect={() => handleTypeChange("service")}
                media={
                  <Illustration
                    name="item-type-service"
                    size="xs"
                    className="h-11 w-14"
                  />
                }
                title="Service"
                description="SAC / no stock"
              />
              <ChoiceCard
                selected={itemType === "non-stock"}
                onSelect={() => handleTypeChange("non-stock")}
                media={
                  <Illustration
                    name="item-type-non-stock"
                    size="xs"
                    className="h-11 w-14"
                  />
                }
                title="Non-stock"
                description="Consumables / no stock"
              />
            </ChoiceCardGroup>

            {/* 2. Essentials */}
            <div className="grid gap-3 sm:grid-cols-12">
              <div className="flex flex-col gap-1.5 sm:col-span-8">
                <Label htmlFor="quick-item-name">
                  {itemType === "stock"
                    ? "Item name *"
                    : "Service description / name *"}
                </Label>
                <Input
                  ref={nameInputRef}
                  id="quick-item-name"
                  required
                  value={name}
                  onChange={(e) => handleNameChange(e.target.value)}
                  placeholder={
                    itemType === "stock"
                      ? "e.g. Finolex PVC Conduit Pipe 25mm"
                      : "e.g. Annual Maintenance Contract"
                  }
                />
                <DuplicateHint
                  state={duplicateCheck}
                  compact
                  onFocusRename={() => nameInputRef.current?.focus()}
                />
              </div>

              <div className="flex flex-col gap-1.5 sm:col-span-4">
                <Label htmlFor="quick-item-sku">SKU / Item code</Label>
                <Input
                  id="quick-item-sku"
                  value={sku}
                  onChange={(e) => setSku(e.target.value)}
                  placeholder="Optional SKU"
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              {/* Unit + Inline Quick Add */}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="quick-item-unit">
                    Base unit (stock-keeping)
                  </Label>
                  <Button
                    type="button"
                    size="sm"
                    variant="tertiary"
                    onClick={() => setQuickUnitOpen((v) => !v)}
                  >
                    <PlusIcon aria-hidden="true" className="size-3" />
                    Unit
                  </Button>
                </div>
                <Select
                  items={availableUnits.map((u) => ({
                    value: u.value,
                    label: u.label,
                  }))}
                  value={unit}
                  onValueChange={(val) => {
                    const nextVal = val ?? "Nos";
                    setUnit(nextVal);
                    const found = availableUnits.find(
                      (u) => u.value === nextVal,
                    );
                    const nextUnitId = found?.unitId ?? null;
                    setSelectedUnitId(nextUnitId);
                    if (nextUnitId && alternateUnitId === nextUnitId) {
                      setAlternateUnitId(NONE_VALUE);
                      if (defaultPurchaseUnitId === nextUnitId) {
                        setDefaultPurchaseUnitId(null);
                      }
                      if (defaultSalesUnitId === nextUnitId) {
                        setDefaultSalesUnitId(null);
                      }
                    }
                  }}
                >
                  <SelectTrigger id="quick-item-unit" size="sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectPopup>
                    {availableUnits.map((u) => (
                      <SelectItem key={u.value} value={u.value}>
                        {u.label}
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
                <p className="text-xs text-muted-foreground">
                  Stock quantities and opening balances are stored in this unit.
                </p>
                {quickUnitOpen && (
                  <div className="flex flex-col gap-1.5 rounded-xl bg-surface-secondary p-2.5">
                    <Input
                      aria-label="New unit name"
                      size="sm"
                      placeholder="Name (e.g. Cartons)"
                      value={quickUnitName}
                      onChange={(e) => setQuickUnitName(e.target.value)}
                    />
                    <div className="flex items-center gap-1.5">
                      <Input
                        aria-label="New unit symbol"
                        size="sm"
                        placeholder="Symbol (CTN)"
                        value={quickUnitSymbol}
                        onChange={(e) => setQuickUnitSymbol(e.target.value)}
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={inlineSaving || !quickUnitName.trim()}
                        onClick={handleInlineCreateUnit}
                      >
                        Add
                      </Button>
                    </div>
                  </div>
                )}
              </div>

              {/* Stock Group + Inline Quick Add */}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="quick-item-group">Stock group</Label>
                  <Button
                    type="button"
                    size="sm"
                    variant="tertiary"
                    onClick={() => setQuickGroupOpen((v) => !v)}
                  >
                    <PlusIcon aria-hidden="true" className="size-3" />
                    Group
                  </Button>
                </div>
                <Select
                  value={stockGroupId}
                  onValueChange={(v) => handleGroupChange(v ?? NONE_VALUE)}
                >
                  <SelectTrigger id="quick-item-group" size="sm">
                    <SelectValue>
                      {stockGroupId === NONE_VALUE
                        ? "Primary / None"
                        : (groups.find((g) => g.id === stockGroupId)?.name ??
                          "Primary / None")}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectPopup>
                    <SelectItem value={NONE_VALUE}>Primary / None</SelectItem>
                    {groups.map((g) => (
                      <SelectItem key={g.id} value={g.id}>
                        {g.name}
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
                {quickGroupOpen && (
                  <div className="flex items-center gap-1.5 rounded-xl bg-surface-secondary p-2.5">
                    <Input
                      aria-label="New stock group name"
                      size="sm"
                      placeholder="New group name"
                      value={quickGroupName}
                      onChange={(e) => setQuickGroupName(e.target.value)}
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={inlineSaving || !quickGroupName.trim()}
                      onClick={handleInlineCreateGroup}
                    >
                      Add
                    </Button>
                  </div>
                )}
              </div>

              {/* Category */}
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="quick-item-category">Category / Brand</Label>
                <Select
                  value={stockCategoryId}
                  onValueChange={(v) => setStockCategoryId(v ?? NONE_VALUE)}
                >
                  <SelectTrigger id="quick-item-category" size="sm">
                    <SelectValue>
                      {stockCategoryId === NONE_VALUE
                        ? "None"
                        : (categories.find((c) => c.id === stockCategoryId)
                            ?.name ?? "None")}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectPopup>
                    <SelectItem value={NONE_VALUE}>None</SelectItem>
                    {categories.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
              </div>
            </div>

            {/* Pricing row */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="quick-item-selling-price">
                  Selling rate (₹)
                </Label>
                <Input
                  id="quick-item-selling-price"
                  inputMode="decimal"
                  value={sellingPrice}
                  onChange={(e) => setSellingPrice(e.target.value)}
                  placeholder="0.00"
                  className="text-right tabular-nums"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="quick-item-cost">
                  Purchase / cost rate (₹)
                </Label>
                <Input
                  id="quick-item-cost"
                  inputMode="decimal"
                  value={standardCost}
                  onChange={(e) => setStandardCost(e.target.value)}
                  placeholder="0.00"
                  className="text-right tabular-nums"
                />
              </div>
            </div>

            {/* 3. Dedicated Indian GST & Tax Details */}
            <FormCard>
              <FormCardBody className="gap-3 pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-foreground">
                      Indian GST &amp; tax details
                    </span>
                    <Badge variant="outline">
                      {itemType === "service"
                        ? "SAC (99xxxx)"
                        : itemType === "non-stock"
                          ? "HSN / SAC"
                          : "HSN (Goods)"}
                    </Badge>
                    {inheritedGroupTax?.sourceGroupName &&
                      (inheritedGroupTax.gstRate ||
                        inheritedGroupTax.hsnSac) && (
                        <Badge variant="info-light">
                          From {inheritedGroupTax.sourceGroupName}:{" "}
                          {inheritedGroupTax.gstRate
                            ? `${inheritedGroupTax.gstRate}%`
                            : ""}
                          {inheritedGroupTax.hsnSac
                            ? ` · ${inheritedGroupTax.hsnSac}`
                            : ""}
                        </Badge>
                      )}
                  </div>
                  <div className="flex items-center gap-1.5 tabular-nums">
                    {taxability === "applicable" ? (
                      taxCalculationType === "on_item_rate_slab" ? (
                        <Badge variant="info-light">Rate slab GST</Badge>
                      ) : (
                        <>
                          <Badge variant="success-light">
                            CGST {halfGst}% + SGST {halfGst}%
                          </Badge>
                          <Badge variant="secondary">IGST {numericGst}%</Badge>
                        </>
                      )
                    ) : (
                      <Badge variant="warning-light">
                        {APPLICABILITY_LABELS[taxability]}
                      </Badge>
                    )}
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="quick-item-hsn">
                        {itemType === "service"
                          ? "SAC Code"
                          : itemType === "non-stock"
                            ? "HSN / SAC Code"
                            : "HSN Code"}
                      </Label>
                      {name.trim() && (
                        <span className="flex items-center gap-1 text-xs text-muted-foreground">
                          <SparklesIcon
                            aria-hidden="true"
                            className="size-3 text-ai"
                          />
                          <span>Auto-match</span>
                        </span>
                      )}
                    </div>
                    <HsnSacCombobox
                      id="quick-item-hsn"
                      size="sm"
                      value={hsnSac}
                      contextHint={{
                        title: name,
                        unitHint: unit,
                        supplyTypeHint:
                          itemType === "service" ? "services" : "goods",
                      }}
                      onChange={(val) => {
                        setHasCustomHsn(Boolean(val));
                        setHsnSac(val);
                      }}
                      onSelectEntry={(entry) => {
                        setHasCustomHsn(true);
                        setHasCustomGst(true);
                        setGstRate(String(Number(entry.gstRate)));
                        if (entry.description) {
                          setHsnDescription(entry.description);
                        }
                      }}
                      placeholder={
                        itemType === "stock"
                          ? "e.g. 8413 or 3917"
                          : "e.g. 998313"
                      }
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="quick-item-taxability">
                      GST applicability
                    </Label>
                    <Select
                      value={taxability}
                      onValueChange={(v) => {
                        const next = (v ??
                          "applicable") as ItemGstApplicability;
                        setTaxability(next);
                        if (next !== "applicable") {
                          setGstRate("0");
                        }
                      }}
                    >
                      <SelectTrigger id="quick-item-taxability" size="sm">
                        <SelectValue>
                          {APPLICABILITY_LABELS[taxability]}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectPopup>
                        {ITEM_GST_APPLICABILITY.map((mode) => (
                          <SelectItem key={mode} value={mode}>
                            {APPLICABILITY_LABELS[mode]}
                          </SelectItem>
                        ))}
                      </SelectPopup>
                    </Select>
                  </div>
                </div>

                {taxability === "applicable" && (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs text-muted-foreground">
                        GST Rate:
                      </span>
                      {QUICK_GST_RATES.map((rate) => (
                        <Button
                          key={rate}
                          type="button"
                          size="sm"
                          variant={
                            String(Number(gstRate)) === rate
                              ? "primary"
                              : "secondary"
                          }
                          disabled={taxCalculationType === "on_item_rate_slab"}
                          onClick={() => {
                            setHasCustomGst(true);
                            setGstRate(rate);
                          }}
                          className="tabular-nums"
                        >
                          {rate}%
                        </Button>
                      ))}
                      <Input
                        aria-label="Custom GST rate percentage"
                        size="sm"
                        inputMode="decimal"
                        disabled={taxCalculationType === "on_item_rate_slab"}
                        value={gstRate}
                        onChange={(e) => {
                          setHasCustomGst(true);
                          setGstRate(e.target.value);
                        }}
                        className="w-16 text-right tabular-nums"
                      />
                    </div>

                    <label className="flex cursor-pointer items-center gap-2 text-xs">
                      <Switch
                        aria-label="Selling price inclusive of GST"
                        checked={taxInclusive}
                        onCheckedChange={setTaxInclusive}
                      />
                      <span>Sales rate incl. tax</span>
                    </label>
                  </div>
                )}

                <div className="flex items-center justify-between border-t border-border pt-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="tertiary"
                    onClick={() => setShowAdvancedTax((v) => !v)}
                  >
                    {showAdvancedTax ? (
                      <ChevronDownIcon
                        aria-hidden="true"
                        className="size-3.5"
                      />
                    ) : (
                      <ChevronRightIcon
                        aria-hidden="true"
                        className="size-3.5"
                      />
                    )}
                    Advanced GST (Cess, Rate Slabs, RCM, ITC)
                  </Button>
                </div>

                {showAdvancedTax && (
                  <div className="flex flex-col gap-3 border-t border-border pt-2">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="flex flex-col gap-1.5">
                        <Label htmlFor="quick-item-calc-type">
                          GST calculation method
                        </Label>
                        <Select
                          value={taxCalculationType}
                          onValueChange={(v) =>
                            setTaxCalculationType(
                              (v ?? "on_value") as TaxCalculationType,
                            )
                          }
                        >
                          <SelectTrigger id="quick-item-calc-type" size="sm">
                            <SelectValue>
                              {taxCalculationType === "on_item_rate_slab"
                                ? "On item rate slab (e.g. Apparel / Footwear)"
                                : "On value (Flat GST %)"}
                            </SelectValue>
                          </SelectTrigger>
                          <SelectPopup>
                            <SelectItem value="on_value">
                              On value (Flat GST %)
                            </SelectItem>
                            <SelectItem value="on_item_rate_slab">
                              On item rate slab (Apparel / Hotel)
                            </SelectItem>
                          </SelectPopup>
                        </Select>
                      </div>
                    </div>

                    {taxCalculationType === "on_item_rate_slab" && (
                      <div className="flex flex-col gap-2 rounded-md border border-border bg-muted/20 p-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-foreground">
                            Value-based GST rate slabs (unit price in ₹)
                          </span>
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            onClick={() =>
                              setSlabs((prev) => [
                                ...prev,
                                {
                                  key: `slab-${Date.now()}`,
                                  minRupees: "",
                                  maxRupees: "",
                                  gstRate: "18",
                                  cessRate: "0",
                                },
                              ])
                            }
                          >
                            <PlusIcon aria-hidden="true" className="size-3" />
                            Add slab
                          </Button>
                        </div>
                        {slabs.map((slab, idx) => (
                          <div
                            key={slab.key}
                            className="grid grid-cols-12 items-center gap-1.5"
                          >
                            <Input
                              aria-label={`Slab ${idx + 1} min rate`}
                              size="sm"
                              placeholder="Min ₹"
                              className="col-span-3 text-right tabular-nums"
                              value={slab.minRupees}
                              onChange={(e) =>
                                setSlabs((prev) =>
                                  prev.map((s) =>
                                    s.key === slab.key
                                      ? { ...s, minRupees: e.target.value }
                                      : s,
                                  ),
                                )
                              }
                            />
                            <Input
                              aria-label={`Slab ${idx + 1} max rate`}
                              size="sm"
                              placeholder="Up to ₹ (∞)"
                              className="col-span-3 text-right tabular-nums"
                              value={slab.maxRupees}
                              onChange={(e) =>
                                setSlabs((prev) =>
                                  prev.map((s) =>
                                    s.key === slab.key
                                      ? { ...s, maxRupees: e.target.value }
                                      : s,
                                  ),
                                )
                              }
                            />
                            <Input
                              aria-label={`Slab ${idx + 1} GST percent`}
                              size="sm"
                              placeholder="GST %"
                              className="col-span-2 text-right tabular-nums"
                              value={slab.gstRate}
                              onChange={(e) =>
                                setSlabs((prev) =>
                                  prev.map((s) =>
                                    s.key === slab.key
                                      ? { ...s, gstRate: e.target.value }
                                      : s,
                                  ),
                                )
                              }
                            />
                            <Input
                              aria-label={`Slab ${idx + 1} Cess percent`}
                              size="sm"
                              placeholder="Cess %"
                              className="col-span-2 text-right tabular-nums"
                              value={slab.cessRate}
                              onChange={(e) =>
                                setSlabs((prev) =>
                                  prev.map((s) =>
                                    s.key === slab.key
                                      ? { ...s, cessRate: e.target.value }
                                      : s,
                                  ),
                                )
                              }
                            />
                            <div className="col-span-2 flex justify-end">
                              {slabs.length > 1 && (
                                <Button
                                  type="button"
                                  size="icon"
                                  variant="tertiary"
                                  aria-label={`Remove slab ${idx + 1}`}
                                  onClick={() =>
                                    setSlabs((prev) =>
                                      prev.filter((s) => s.key !== slab.key),
                                    )
                                  }
                                >
                                  <TrashIcon
                                    aria-hidden="true"
                                    className="size-3.5"
                                  />
                                </Button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="grid gap-3 sm:grid-cols-3">
                      <div className="flex flex-col gap-1.5">
                        <Label htmlFor="quick-item-cess-pct">Cess (%)</Label>
                        <Input
                          id="quick-item-cess-pct"
                          inputMode="decimal"
                          placeholder="0.00"
                          className="text-right tabular-nums"
                          value={cessRate}
                          onChange={(e) => setCessRate(e.target.value)}
                        />
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <Label htmlFor="quick-item-cess-unit">
                          Cess per {unit} (₹)
                        </Label>
                        <Input
                          id="quick-item-cess-unit"
                          inputMode="decimal"
                          placeholder="0.00"
                          className="text-right tabular-nums"
                          value={cessPerUnitRupees}
                          onChange={(e) => setCessPerUnitRupees(e.target.value)}
                        />
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <Label htmlFor="quick-item-tax-from">
                          Tax effective from
                        </Label>
                        <DateField
                          id="quick-item-tax-from"
                          value={taxEffectiveFrom}
                          onChange={setTaxEffectiveFrom}
                        />
                      </div>
                    </div>

                    <div className="grid gap-2 sm:grid-cols-2">
                      <label className="flex cursor-pointer items-center justify-between gap-2 rounded-md border border-border px-3 py-2 text-xs">
                        <span>Purchase rate inclusive of tax</span>
                        <Switch
                          aria-label="Purchase rate inclusive of tax"
                          checked={isTaxInclusivePurchase}
                          onCheckedChange={setIsTaxInclusivePurchase}
                        />
                      </label>
                      <label className="flex cursor-pointer items-center justify-between gap-2 rounded-md border border-border px-3 py-2 text-xs">
                        <span>Subject to Reverse Charge (RCM)</span>
                        <Switch
                          aria-label="Subject to reverse charge"
                          checked={reverseCharge}
                          onCheckedChange={setReverseCharge}
                        />
                      </label>
                    </div>
                  </div>
                )}
              </FormCardBody>
            </FormCard>

            {/* 4. Opening stock (Goods only — excludes container/inactive godowns) */}
            {itemType === "stock" && (
              <FormCard>
                <FormCardBody className="gap-2 pt-4">
                  {hiddenContainerCount > 0 && (
                    <p className="text-xs text-muted-foreground">
                      Container-only &amp; inactive godowns (
                      {hiddenContainerCount}) are excluded from direct opening
                      stock selection.
                    </p>
                  )}
                  <GodownOpeningStockGrid
                    godowns={directGodowns}
                    rows={openingRows}
                    onChange={setOpeningRows}
                    defaultRate={standardCost.trim()}
                    unitLabel={unit}
                    compact
                  />
                </FormCardBody>
              </FormCard>
            )}

            {/* 5. Accounting & Controlling */}
            <FormCard>
              <FormCardHeader
                title="Accounting & Controlling"
                info="Set default cost/profit centres, warehouse, nominal ledgers, and GST/TDS defaults for this item."
              />
              <FormCardBody className="gap-4">
                <QueryContainer className="flex flex-col gap-5">
                  <Grid
                    gridTemplateColumns="@container (inline-size > 520px) 1fr 1fr, 1fr"
                    gap="base"
                  >
                    <FormField
                      label="Profit centre"
                      optional
                      info="Drives product-vertical revenue and COGS profitability reports. Leave blank to inherit from the Stock Group."
                      hint={
                        !defaultProfitCentreId && inheritedGroupProfitCentre
                          ? `Inherits ${inheritedGroupProfitCentre.name} from ${inheritedGroupProfitCentre.sourceGroupName}`
                          : undefined
                      }
                    >
                      <ProfitCentrePicker
                        allowClear
                        ariaLabel="Profit centre"
                        onChange={(id) => setDefaultProfitCentreId(id)}
                        placeholder={
                          inheritedGroupProfitCentre
                            ? `Inherit: ${inheritedGroupProfitCentre.name}`
                            : "Inherit from Stock Group"
                        }
                        profitCentres={cpcCentres.profitCentres}
                        suggested={
                          smartPc
                            ? {
                                id: smartPc.id,
                                confidenceLabel: smartPc.confidenceLabel,
                                reason: smartPc.reason,
                              }
                            : null
                        }
                        value={defaultProfitCentreId}
                      />
                      {smartPc && (
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <Badge variant="ai-light">
                            <SparklesIcon className="size-3" />
                            <span>Suggested: {smartPc.name}</span>
                          </Badge>
                          <Button
                            size="sm"
                            type="button"
                            variant="secondary"
                            onClick={() => {
                              setDefaultProfitCentreId(smartPc.id);
                              if (
                                smartDefaultsSuggestion?.stockGroup &&
                                stockGroupId === NONE_VALUE
                              ) {
                                setStockGroupId(
                                  smartDefaultsSuggestion.stockGroup.id,
                                );
                              }
                            }}
                          >
                            Apply
                          </Button>
                        </div>
                      )}
                    </FormField>

                    <FormField
                      label="Cost centre"
                      optional
                      info="Resale goods usually inherit Cost Centre per invoice. Set a default only for services or direct expenses."
                    >
                      <CostCentrePicker
                        allowClear
                        ariaLabel="Cost centre"
                        costCentres={cpcCentres.costCentres}
                        onChange={(id) => setDefaultCostCentreId(id)}
                        placeholder={
                          itemType === "service"
                            ? "Select cost centre"
                            : "Inherit per invoice"
                        }
                        value={defaultCostCentreId}
                      />
                    </FormField>
                  </Grid>

                  <Divider />

                  <Grid
                    gridTemplateColumns={
                      itemType === "stock"
                        ? "@container (inline-size > 400px) 1fr 1fr, @container (inline-size > 640px) repeat(3, minmax(0, 1fr)), 1fr"
                        : "@container (inline-size > 400px) 1fr 1fr, 1fr"
                    }
                    gap="base"
                  >
                    {itemType === "stock" && (
                      <FormField
                        id="quick-item-def-godown"
                        label="Default warehouse"
                        info="Storage godown pre-selected on stock vouchers for this item."
                      >
                        <UnifiedCombobox
                          id="quick-item-def-godown"
                          ariaLabel="Default warehouse"
                          clearable
                          emptyOption={{
                            label: "Company default",
                            value: NONE_VALUE,
                          }}
                          options={directGodowns.map((g) => ({
                            value: g.id,
                            label: g.name,
                          }))}
                          value={defaultGodownId}
                          onValueChange={(v) =>
                            setDefaultGodownId(
                              typeof v === "string" && v ? v : NONE_VALUE,
                            )
                          }
                        />
                      </FormField>
                    )}

                    <FormField
                      id="quick-item-itc"
                      label="GST ITC eligibility"
                      info="Controls whether Input Tax Credit can be claimed on purchases of this item under Section 17(5)."
                    >
                      <UnifiedCombobox
                        id="quick-item-itc"
                        ariaLabel="GST ITC eligibility"
                        searchable={false}
                        options={ITEM_ITC_OPTIONS}
                        value={itcEligibility}
                        onValueChange={(v) => {
                          if (typeof v === "string" && v) {
                            setItcEligibility(v as ExtendedItemItcEligibility);
                          }
                        }}
                      />
                    </FormField>

                    <FormField
                      label="TDS section"
                      optional
                      info="Auto-applies TDS deduction section on purchase bills for this item."
                    >
                      <EntityCombobox
                        allowClear
                        ariaLabel="TDS section"
                        clearLabel="No default TDS"
                        entityNoun="TDS section"
                        entityPlural="TDS sections"
                        options={QUICK_TDS_SECTIONS.map((r) => ({
                          id: r.code,
                          label: r.label,
                          keywords: `${r.code} ${r.label}`,
                        }))}
                        placeholder="No default TDS"
                        searchPlaceholder="Search TDS section…"
                        value={defaultTdsSection ?? ""}
                        onValueChange={(val) =>
                          setDefaultTdsSection(val || null)
                        }
                      />
                    </FormField>
                  </Grid>

                  <Divider />

                  <Grid
                    gridTemplateColumns="@container (inline-size > 400px) 1fr 1fr, @container (inline-size > 640px) repeat(3, minmax(0, 1fr)), 1fr"
                    gap="base"
                  >
                    <FormField
                      id="quick-income-ledger"
                      label="Sales ledger"
                      info="Nominal income ledger credited when this item is billed."
                    >
                      <UnifiedCombobox
                        id="quick-income-ledger"
                        ariaLabel="Sales ledger"
                        clearable
                        emptyOption={{
                          label: "Sales Accounts (default)",
                          value: NONE_VALUE,
                        }}
                        options={incomeLedgers.map((l) => ({
                          value: l.id,
                          label: l.name,
                        }))}
                        value={incomeAccountId}
                        onValueChange={(v) =>
                          setIncomeAccountId(
                            typeof v === "string" && v ? v : NONE_VALUE,
                          )
                        }
                      />
                    </FormField>

                    <FormField
                      id="quick-expense-ledger"
                      label="Purchase ledger"
                      info="Nominal purchase or expense ledger debited on bills."
                    >
                      <UnifiedCombobox
                        id="quick-expense-ledger"
                        ariaLabel="Purchase ledger"
                        clearable
                        emptyOption={{
                          label: "Purchase Accounts (default)",
                          value: NONE_VALUE,
                        }}
                        options={expenseLedgers.map((l) => ({
                          value: l.id,
                          label: l.name,
                        }))}
                        value={expenseAccountId}
                        onValueChange={(v) =>
                          setExpenseAccountId(
                            typeof v === "string" && v ? v : NONE_VALUE,
                          )
                        }
                      />
                    </FormField>

                    <FormField
                      id="quick-cogs-ledger"
                      label="COGS ledger"
                      info="Expense ledger debited when inventory is consumed or sold."
                    >
                      <UnifiedCombobox
                        id="quick-cogs-ledger"
                        ariaLabel="COGS ledger"
                        clearable
                        emptyOption={{
                          label: "Cost of Goods Sold (default)",
                          value: NONE_VALUE,
                        }}
                        options={expenseLedgers.map((l) => ({
                          value: l.id,
                          label: l.name,
                        }))}
                        value={cogsAccountId}
                        onValueChange={(v) =>
                          setCogsAccountId(
                            typeof v === "string" && v ? v : NONE_VALUE,
                          )
                        }
                      />
                    </FormField>
                  </Grid>
                </QueryContainer>
              </FormCardBody>
            </FormCard>

            {/* 6. Collapsible More Details */}
            <div className="flex flex-col gap-2 rounded-lg border border-border px-3 py-2">
              <Button
                type="button"
                size="sm"
                variant="tertiary"
                className="justify-start"
                onClick={() => setShowMoreDetails((v) => !v)}
              >
                {showMoreDetails ? (
                  <ChevronDownIcon aria-hidden="true" className="size-3.5" />
                ) : (
                  <ChevronRightIcon aria-hidden="true" className="size-3.5" />
                )}
                More details (MRP, Alternate Unit, Godown, Reorder &amp;
                Ledgers)
              </Button>

              {showMoreDetails && (
                <div className="flex flex-col gap-3 border-t border-border pt-3">
                  <div className="flex flex-wrap items-center gap-1">
                    <Button
                      type="button"
                      size="sm"
                      variant={moreTab === "pricing" ? "secondary" : "tertiary"}
                      onClick={() => setMoreTab("pricing")}
                    >
                      Pricing &amp; Alt unit
                    </Button>
                    {itemType === "stock" && (
                      <Button
                        type="button"
                        size="sm"
                        variant={
                          moreTab === "inventory" ? "secondary" : "tertiary"
                        }
                        onClick={() => setMoreTab("inventory")}
                      >
                        Inventory &amp; reorder
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant={
                        moreTab === "accounting" ? "secondary" : "tertiary"
                      }
                      onClick={() => setMoreTab("accounting")}
                    >
                      Accounting &amp; notes
                    </Button>
                  </div>

                  {moreTab === "pricing" && (
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div className="flex flex-col gap-1.5">
                        <Label htmlFor="quick-item-mrp">MRP (₹)</Label>
                        <Input
                          id="quick-item-mrp"
                          inputMode="decimal"
                          className="text-right tabular-nums"
                          value={mrp}
                          onChange={(e) => setMrp(e.target.value)}
                          placeholder="0.00"
                        />
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <Label htmlFor="quick-item-barcode">
                          Barcode / EAN
                        </Label>
                        <Input
                          id="quick-item-barcode"
                          value={barcode}
                          onChange={(e) => setBarcode(e.target.value)}
                          placeholder="Optional barcode"
                        />
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <Label htmlFor="quick-item-alias">Alias</Label>
                        <Input
                          id="quick-item-alias"
                          value={alias}
                          onChange={(e) => setAlias(e.target.value)}
                          placeholder="Short search alias"
                        />
                      </div>

                      {itemType === "stock" && units.length > 0 && (
                        <>
                          <div className="flex flex-col gap-1.5">
                            <Label htmlFor="quick-item-alt-unit">
                              Alternate unit
                            </Label>
                            <Select
                              value={alternateUnitId}
                              onValueChange={(v) => {
                                const nextAltId = v ?? NONE_VALUE;
                                setAlternateUnitId(nextAltId);
                                if (nextAltId === NONE_VALUE) {
                                  if (
                                    defaultPurchaseUnitId &&
                                    defaultPurchaseUnitId !== selectedUnitId
                                  ) {
                                    setDefaultPurchaseUnitId(null);
                                  }
                                  if (
                                    defaultSalesUnitId &&
                                    defaultSalesUnitId !== selectedUnitId
                                  ) {
                                    setDefaultSalesUnitId(null);
                                  }
                                }
                              }}
                            >
                              <SelectTrigger id="quick-item-alt-unit" size="sm">
                                <SelectValue>
                                  {alternateUnitId === NONE_VALUE
                                    ? "None"
                                    : (units.find(
                                        (u) => u.id === alternateUnitId,
                                      )?.symbol ??
                                      units.find(
                                        (u) => u.id === alternateUnitId,
                                      )?.name ??
                                      "None")}
                                </SelectValue>
                              </SelectTrigger>
                              <SelectPopup>
                                <SelectItem value={NONE_VALUE}>None</SelectItem>
                                {units
                                  .filter((u) => u.id !== selectedUnitId)
                                  .map((u) => (
                                    <SelectItem key={u.id} value={u.id}>
                                      {u.symbol ?? u.name} ({u.name})
                                    </SelectItem>
                                  ))}
                              </SelectPopup>
                            </Select>
                          </div>
                          {alternateUnitId !== NONE_VALUE && (
                            <>
                              <div className="flex flex-col gap-1.5">
                                <Label htmlFor="quick-alt-role">Used for</Label>
                                <Select
                                  value={alternateUnitRole}
                                  onValueChange={(v) => {
                                    const nextRole = normalizeItemUnitRole(v);
                                    setAlternateUnitRole(nextRole);
                                    if (
                                      defaultPurchaseUnitId ===
                                        alternateUnitId &&
                                      nextRole !== "both" &&
                                      nextRole !== "purchase"
                                    ) {
                                      setDefaultPurchaseUnitId(null);
                                    }
                                    if (
                                      defaultSalesUnitId === alternateUnitId &&
                                      nextRole !== "both" &&
                                      nextRole !== "sales"
                                    ) {
                                      setDefaultSalesUnitId(null);
                                    }
                                  }}
                                >
                                  <SelectTrigger id="quick-alt-role" size="sm">
                                    <SelectValue>
                                      {ITEM_UNIT_ROLE_LABELS[alternateUnitRole]}
                                    </SelectValue>
                                  </SelectTrigger>
                                  <SelectPopup>
                                    {ITEM_UNIT_ROLES.map((roleOpt) => (
                                      <SelectItem key={roleOpt} value={roleOpt}>
                                        {ITEM_UNIT_ROLE_LABELS[roleOpt]}
                                      </SelectItem>
                                    ))}
                                  </SelectPopup>
                                </Select>
                              </div>
                              <div className="flex flex-col gap-1.5">
                                <Label htmlFor="quick-alt-num">
                                  Where{" "}
                                  {units.find((u) => u.id === alternateUnitId)
                                    ?.symbol ?? "Alt"}{" "}
                                  qty
                                </Label>
                                <Input
                                  id="quick-alt-num"
                                  inputMode="decimal"
                                  placeholder="e.g. 1"
                                  value={altUnitDenominator}
                                  onChange={(e) =>
                                    setAltUnitDenominator(e.target.value)
                                  }
                                />
                              </div>
                              <div className="flex flex-col gap-1.5">
                                <Label htmlFor="quick-alt-den">
                                  Equals {unit}
                                </Label>
                                <Input
                                  id="quick-alt-den"
                                  inputMode="decimal"
                                  placeholder="e.g. 12"
                                  value={altUnitNumerator}
                                  onChange={(e) =>
                                    setAltUnitNumerator(e.target.value)
                                  }
                                />
                              </div>
                            </>
                          )}
                          <div className="flex flex-col gap-1.5">
                            <Label htmlFor="quick-default-purchase-unit">
                              Default purchase unit
                            </Label>
                            <Select
                              value={
                                defaultPurchaseUnitId ??
                                selectedUnitId ??
                                "__base__"
                              }
                              onValueChange={(v) => {
                                if (
                                  !v ||
                                  v === selectedUnitId ||
                                  v === "__base__"
                                ) {
                                  setDefaultPurchaseUnitId(null);
                                  return;
                                }
                                setDefaultPurchaseUnitId(v);
                              }}
                            >
                              <SelectTrigger
                                id="quick-default-purchase-unit"
                                size="sm"
                              >
                                <SelectValue>
                                  {defaultPurchaseUnitId &&
                                  defaultPurchaseUnitId === alternateUnitId
                                    ? (units.find(
                                        (u) => u.id === alternateUnitId,
                                      )?.symbol ??
                                      units.find(
                                        (u) => u.id === alternateUnitId,
                                      )?.name ??
                                      unit)
                                    : `${unit} (Base unit)`}
                                </SelectValue>
                              </SelectTrigger>
                              <SelectPopup>
                                <SelectItem
                                  value={selectedUnitId ?? "__base__"}
                                >
                                  {unit} (Base unit)
                                </SelectItem>
                                {alternateUnitId !== NONE_VALUE &&
                                  (alternateUnitRole === "both" ||
                                    alternateUnitRole === "purchase") && (
                                    <SelectItem value={alternateUnitId}>
                                      {units.find(
                                        (u) => u.id === alternateUnitId,
                                      )?.symbol ??
                                        units.find(
                                          (u) => u.id === alternateUnitId,
                                        )?.name ??
                                        "Alternate unit"}
                                    </SelectItem>
                                  )}
                              </SelectPopup>
                            </Select>
                          </div>
                          <div className="flex flex-col gap-1.5">
                            <Label htmlFor="quick-default-sales-unit">
                              Default sales unit
                            </Label>
                            <Select
                              value={
                                defaultSalesUnitId ??
                                selectedUnitId ??
                                "__base__"
                              }
                              onValueChange={(v) => {
                                if (
                                  !v ||
                                  v === selectedUnitId ||
                                  v === "__base__"
                                ) {
                                  setDefaultSalesUnitId(null);
                                  return;
                                }
                                setDefaultSalesUnitId(v);
                              }}
                            >
                              <SelectTrigger
                                id="quick-default-sales-unit"
                                size="sm"
                              >
                                <SelectValue>
                                  {defaultSalesUnitId &&
                                  defaultSalesUnitId === alternateUnitId
                                    ? (units.find(
                                        (u) => u.id === alternateUnitId,
                                      )?.symbol ??
                                      units.find(
                                        (u) => u.id === alternateUnitId,
                                      )?.name ??
                                      unit)
                                    : `${unit} (Base unit)`}
                                </SelectValue>
                              </SelectTrigger>
                              <SelectPopup>
                                <SelectItem
                                  value={selectedUnitId ?? "__base__"}
                                >
                                  {unit} (Base unit)
                                </SelectItem>
                                {alternateUnitId !== NONE_VALUE &&
                                  (alternateUnitRole === "both" ||
                                    alternateUnitRole === "sales") && (
                                    <SelectItem value={alternateUnitId}>
                                      {units.find(
                                        (u) => u.id === alternateUnitId,
                                      )?.symbol ??
                                        units.find(
                                          (u) => u.id === alternateUnitId,
                                        )?.name ??
                                        "Alternate unit"}
                                    </SelectItem>
                                  )}
                              </SelectPopup>
                            </Select>
                          </div>
                        </>
                      )}
                    </div>
                  )}

                  {moreTab === "inventory" && itemType === "stock" && (
                    <div className="flex flex-col gap-3">
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div className="flex flex-col gap-1.5">
                          <Label htmlFor="quick-item-val">
                            Valuation method
                          </Label>
                          <Select
                            value={valuationMethod}
                            onValueChange={(v) =>
                              setValuationMethod(
                                (v ??
                                  "weighted_average") as (typeof VALUATION_METHODS)[number],
                              )
                            }
                          >
                            <SelectTrigger id="quick-item-val" size="sm">
                              <SelectValue>
                                {valuationMethod
                                  .replaceAll("_", " ")
                                  .toUpperCase()}
                              </SelectValue>
                            </SelectTrigger>
                            <SelectPopup>
                              {VALUATION_METHODS.map((m) => (
                                <SelectItem key={m} value={m}>
                                  {m.replaceAll("_", " ").toUpperCase()}
                                </SelectItem>
                              ))}
                            </SelectPopup>
                          </Select>
                        </div>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-4">
                        <div className="flex flex-col gap-1.5">
                          <Label htmlFor="quick-reorder-lvl">
                            Reorder level
                          </Label>
                          <Input
                            id="quick-reorder-lvl"
                            inputMode="decimal"
                            className="text-right tabular-nums"
                            value={reorderLevel}
                            onChange={(e) => setReorderLevel(e.target.value)}
                          />
                        </div>
                        <div className="flex flex-col gap-1.5">
                          <Label htmlFor="quick-reorder-min">
                            Min order qty
                          </Label>
                          <Input
                            id="quick-reorder-min"
                            inputMode="decimal"
                            className="text-right tabular-nums"
                            value={reorderMinOrderQty}
                            onChange={(e) =>
                              setReorderMinOrderQty(e.target.value)
                            }
                          />
                        </div>
                        <div className="flex flex-col gap-1.5">
                          <Label htmlFor="quick-reorder-max">
                            Max order cap
                          </Label>
                          <Input
                            id="quick-reorder-max"
                            inputMode="decimal"
                            className="text-right tabular-nums"
                            value={reorderMaxOrderQty}
                            onChange={(e) =>
                              setReorderMaxOrderQty(e.target.value)
                            }
                          />
                        </div>
                        <div className="flex flex-col gap-1.5">
                          <Label htmlFor="quick-min-stock">Safety stock</Label>
                          <Input
                            id="quick-min-stock"
                            inputMode="decimal"
                            className="text-right tabular-nums"
                            value={minStockLevel}
                            onChange={(e) => setMinStockLevel(e.target.value)}
                          />
                        </div>
                      </div>

                      <div className="grid gap-2 sm:grid-cols-2">
                        <label className="flex cursor-pointer items-center justify-between gap-2 rounded-md border border-border px-3 py-2 text-xs">
                          <span>Track batches</span>
                          <Switch
                            aria-label="Track batches"
                            checked={isBatchWise}
                            onCheckedChange={(checked) => {
                              setIsBatchWise(checked);
                              if (!checked) setTrackExpiry(false);
                            }}
                          />
                        </label>
                        <label className="flex cursor-pointer items-center justify-between gap-2 rounded-md border border-border px-3 py-2 text-xs">
                          <span>Track expiry dates</span>
                          <Switch
                            aria-label="Track expiry dates"
                            checked={trackExpiry}
                            onCheckedChange={(checked) => {
                              setTrackExpiry(checked);
                              if (checked) setIsBatchWise(true);
                            }}
                          />
                        </label>
                        <label className="flex cursor-pointer items-center justify-between gap-2 rounded-md border border-border px-3 py-2 text-xs">
                          <span>Track serial numbers</span>
                          <Switch
                            aria-label="Track serial numbers"
                            checked={isSerialWise}
                            onCheckedChange={setIsSerialWise}
                          />
                        </label>
                        <label className="flex cursor-pointer items-center justify-between gap-2 rounded-md border border-border px-3 py-2 text-xs">
                          <span>Allow negative stock</span>
                          <Switch
                            aria-label="Allow negative stock"
                            checked={allowNegativeStock}
                            onCheckedChange={setAllowNegativeStock}
                          />
                        </label>
                      </div>

                      {(isBatchWise || trackExpiry) && (
                        <div className="grid gap-3 sm:grid-cols-2">
                          <div className="flex flex-col gap-1.5">
                            <Label htmlFor="quick-shelf-life">
                              Shelf life (days)
                            </Label>
                            <Input
                              id="quick-shelf-life"
                              inputMode="numeric"
                              className="text-right tabular-nums"
                              value={shelfLifeDays}
                              onChange={(e) => setShelfLifeDays(e.target.value)}
                            />
                          </div>
                          <div className="flex flex-col gap-1.5">
                            <Label htmlFor="quick-expiry-alert">
                              Expiry alert (days before)
                            </Label>
                            <Input
                              id="quick-expiry-alert"
                              inputMode="numeric"
                              className="text-right tabular-nums"
                              value={expiryAlertDays}
                              onChange={(e) =>
                                setExpiryAlertDays(e.target.value)
                              }
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {moreTab === "accounting" && (
                    <div className="flex flex-col gap-3">
                      <div className="flex flex-col gap-1.5">
                        <Label htmlFor="quick-item-desc">Description</Label>
                        <Textarea
                          id="quick-item-desc"
                          rows={2}
                          value={description}
                          onChange={(e) => setDescription(e.target.value)}
                          placeholder="Invoice print description or internal notes"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </DialogPanel>

          <DialogFooter className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-muted-foreground">
              Ctrl/Cmd+Enter saves · Ctrl/Cmd+Shift+Enter saves &amp; creates
              another
            </span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => onOpenChange(false)}
                disabled={isSubmitting}
              >
                Cancel
              </Button>
              {enableSaveAndAnother && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  loading={isSubmitting}
                  disabled={
                    isSubmitting || !name.trim() || !duplicateCheck.canSubmit
                  }
                  onClick={() => void submitForm(true)}
                >
                  Save &amp; another
                </Button>
              )}
              <Button
                type="submit"
                size="sm"
                variant="primary"
                loading={isSubmitting}
                disabled={
                  isSubmitting || !name.trim() || !duplicateCheck.canSubmit
                }
              >
                Save to catalog
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogPopup>
    </Dialog>
  );
}
