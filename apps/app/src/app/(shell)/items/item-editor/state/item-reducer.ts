import {
  summarizeOpeningStockRows,
  type OpeningBalanceFormRow,
} from "@coridawn/contracts";
import type { ItemEditorAction, ItemEditorState } from "./types";

export function itemEditorReducer(
  state: ItemEditorState,
  action: ItemEditorAction,
): ItemEditorState {
  switch (action.type) {
    case "SET_FIELD": {
      const nextErrors = { ...state.errors };
      delete nextErrors[action.field];

      const patched: Partial<typeof state.data> = {
        [action.field]: action.value,
      };
      if (
        action.field === "openingBalances" ||
        action.field === "unitConversions"
      ) {
        const nextConversions =
          action.field === "unitConversions" && Array.isArray(action.value)
            ? (action.value as typeof state.data.unitConversions)
            : state.data.unitConversions;
        const factorMap = new Map(
          nextConversions
            .filter((c) => c.altUnitId && c.factor)
            .map((c) => [c.altUnitId, c.factor]),
        );
        const rows =
          action.field === "openingBalances" && Array.isArray(action.value)
            ? (action.value as OpeningBalanceFormRow[])
            : state.data.openingBalances;
        const summary = summarizeOpeningStockRows(
          rows,
          state.data.openingRate || state.data.buyingPrice || "0.00",
          factorMap,
        );
        patched.openingQuantity = summary.totalQuantity;
        patched.openingRate = summary.weightedAverageRate;
        patched.openingValue = summary.totalValue;
        const firstGodown =
          rows.find((r) => Boolean(r.godownId))?.godownId ?? null;
        if (firstGodown) {
          patched.godownId = firstGodown;
        }
        delete nextErrors["openingQuantity"];
        delete nextErrors["openingRate"];
        delete nextErrors["openingBalances"];
        delete nextErrors["godownId"];
      } else if (action.field === "trackExpiry" && action.value === true) {
        patched.isBatchWise = true;
        patched.hasBatchTracking = true;
        delete nextErrors["isBatchWise"];
      } else if (action.field === "isBatchWise") {
        patched.hasBatchTracking = Boolean(action.value);
        if (!action.value) patched.trackExpiry = false;
      } else if (action.field === "hasBatchTracking") {
        patched.isBatchWise = Boolean(action.value);
        if (!action.value) patched.trackExpiry = false;
      } else if (action.field === "isSerialWise") {
        patched.hasSerialTracking = Boolean(action.value);
      } else if (action.field === "hasSerialTracking") {
        patched.isSerialWise = Boolean(action.value);
      } else if (action.field === "reorderMinOrderQty") {
        patched.minimumOrderQty = (action.value as string | null) ?? null;
        patched.minOrderQty = (action.value as string | null) ?? null;
      } else if (action.field === "minimumOrderQty") {
        patched.reorderMinOrderQty = (action.value as string | null) ?? null;
        patched.minOrderQty = (action.value as string | null) ?? null;
      } else if (action.field === "sku") {
        patched.partNumber = (action.value as string | null) ?? null;
      }

      return {
        ...state,
        dirty: true,
        errors: nextErrors,
        data: {
          ...state.data,
          ...patched,
        },
        provenance: {
          ...state.provenance,
          [action.field]: { source: "user" },
        },
      };
    }

    case "SET_EXTENDED_CONTROLLING": {
      const nextExt = {
        ...state.extendedControlling,
        ...action.patch,
      };
      const nextItcForSchema =
        action.patch.itcEligibility !== undefined
          ? action.patch.itcEligibility === "ineligible_17_5"
            ? ("ineligible" as const)
            : ("eligible" as const)
          : state.data.itcEligibility;
      return {
        ...state,
        dirty: true,
        extendedControlling: nextExt,
        data:
          action.patch.itcEligibility !== undefined
            ? { ...state.data, itcEligibility: nextItcForSchema }
            : state.data,
      };
    }

    case "SET_PROVENANCE": {
      return {
        ...state,
        provenance: {
          ...state.provenance,
          [action.field]: action.provenance,
        },
      };
    }

    case "APPLY_SUGGESTION": {
      const nextData = { ...state.data, ...action.appliedFields };
      const nextProvenance = { ...state.provenance };

      for (const field of Object.keys(action.appliedFields)) {
        nextProvenance[field] = {
          source:
            action.suggestion.source === "ai"
              ? "ai_suggested"
              : "verified_reference",
          confidence: action.suggestion.confidence,
          reason: action.suggestion.reason,
          referenceCode: action.suggestion.code,
        };
      }

      return {
        ...state,
        dirty: true,
        data: nextData,
        provenance: nextProvenance,
      };
    }

    case "DISMISS_SUGGESTION": {
      const nextDismissed = new Set(state.dismissedSuggestions);
      nextDismissed.add(action.code);
      return {
        ...state,
        dismissedSuggestions: nextDismissed,
      };
    }

    case "REVERT_FIELD": {
      return {
        ...state,
        dirty: true,
        data: {
          ...state.data,
          [action.field]: action.previousValue,
        },
        provenance: {
          ...state.provenance,
          [action.field]: { source: "user" },
        },
      };
    }

    case "SET_ACTIVE_TAB": {
      return {
        ...state,
        activeTab: action.tab,
      };
    }

    case "SET_ACTIVE_GUIDE_STEP": {
      return {
        ...state,
        activeGuideStepId: action.stepId,
      };
    }

    case "SET_ITEM_TYPE": {
      const isStock = action.itemType === "stock";
      return {
        ...state,
        dirty: true,
        activeTab:
          !isStock &&
          (state.activeTab === "inventory" || state.activeTab === "variants")
            ? "overview"
            : state.activeTab,
        data: {
          ...state.data,
          itemType: action.itemType,
          gstSupplyType: action.itemType === "service" ? "services" : "goods",
          trackInventory: isStock,
          ...(isStock
            ? {}
            : {
                defaultGodownId: null,
                godownId: null,
                openingQuantity: "0",
                openingBalances: [],
                isBatchWise: false,
                hasBatchTracking: false,
                isSerialWise: false,
                trackExpiry: false,
              }),
        },
        provenance: {
          ...state.provenance,
          itemType: { source: "user" },
        },
      };
    }

    case "SET_ERRORS": {
      return {
        ...state,
        errors: action.errors,
      };
    }

    case "CLEAR_ERROR": {
      const nextErrors = { ...state.errors };
      delete nextErrors[action.field];
      return {
        ...state,
        errors: nextErrors,
      };
    }

    case "SET_SAVING": {
      return {
        ...state,
        isSaving: action.isSaving,
      };
    }

    case "SET_SAVE_ERROR": {
      return {
        ...state,
        saveError: action.error,
        isSaving: false,
      };
    }

    case "SET_SUGGESTIONS": {
      return {
        ...state,
        suggestions: action.suggestions,
        isLoadingSuggestions: false,
      };
    }

    case "SET_LOADING_SUGGESTIONS": {
      return {
        ...state,
        isLoadingSuggestions: action.isLoading,
      };
    }

    case "TOGGLE_ASSISTANT": {
      return {
        ...state,
        assistantOpen: !state.assistantOpen,
      };
    }

    case "SET_ASSISTANT_OPEN": {
      return {
        ...state,
        assistantOpen: action.open,
      };
    }

    case "RESTORE_DRAFT": {
      return {
        ...state,
        dirty: true,
        data: action.data,
        provenance: action.provenance || state.provenance,
        draftAvailable: null,
      };
    }

    case "DISCARD_DRAFT": {
      return {
        ...state,
        draftAvailable: null,
      };
    }

    case "RESET_FORM": {
      return {
        ...state,
        dirty: false,
        isSaving: false,
        saveError: null,
        errors: {},
        data: action.data,
        provenance: action.provenance ?? state.provenance,
      };
    }

    case "SET_DRAFT_AVAILABLE": {
      return {
        ...state,
        draftAvailable: action.draft,
      };
    }

    case "MARK_CLEAN": {
      return {
        ...state,
        dirty: false,
        isSaving: false,
        saveError: null,
        errors: {},
      };
    }

    case "HYDRATE_FROM_SERVER": {
      return {
        ...state,
        dirty: false,
        isSaving: false,
        saveError: null,
        errors: {},
        data: action.data,
        provenance: action.provenance ?? state.provenance,
      };
    }

    case "ADD_VARIANT": {
      return {
        ...state,
        dirty: true,
        data: {
          ...state.data,
          variants: [...state.data.variants, action.variant],
        },
      };
    }

    case "UPDATE_VARIANT": {
      const updated = state.data.variants.map((v, i) =>
        i === action.index ? { ...v, ...action.variant } : v,
      );
      return {
        ...state,
        dirty: true,
        data: {
          ...state.data,
          variants: updated,
        },
      };
    }

    case "REMOVE_VARIANT": {
      return {
        ...state,
        dirty: true,
        data: {
          ...state.data,
          variants: state.data.variants.filter((_, i) => i !== action.index),
        },
      };
    }

    case "SET_VARIANTS": {
      return {
        ...state,
        dirty: true,
        data: {
          ...state.data,
          variants: action.variants,
        },
      };
    }

    case "ADD_BOM_LINE": {
      return {
        ...state,
        dirty: true,
        data: {
          ...state.data,
          bomComponents: [...state.data.bomComponents, action.line],
        },
      };
    }

    case "UPDATE_BOM_LINE": {
      const updated = state.data.bomComponents.map((b, i) =>
        i === action.index ? { ...b, ...action.line } : b,
      );
      return {
        ...state,
        dirty: true,
        data: {
          ...state.data,
          bomComponents: updated,
        },
      };
    }

    case "REMOVE_BOM_LINE": {
      return {
        ...state,
        dirty: true,
        data: {
          ...state.data,
          bomComponents: state.data.bomComponents.filter(
            (_, i) => i !== action.index,
          ),
        },
      };
    }

    case "ADD_SUPPLIER": {
      return {
        ...state,
        dirty: true,
        data: {
          ...state.data,
          suppliers: [...state.data.suppliers, action.supplier],
        },
      };
    }

    case "UPDATE_SUPPLIER": {
      const updated = state.data.suppliers.map((s, i) =>
        i === action.index ? { ...s, ...action.supplier } : s,
      );
      return {
        ...state,
        dirty: true,
        data: {
          ...state.data,
          suppliers: updated,
        },
      };
    }

    case "REMOVE_SUPPLIER": {
      return {
        ...state,
        dirty: true,
        data: {
          ...state.data,
          suppliers: state.data.suppliers.filter((_, i) => i !== action.index),
        },
      };
    }

    default:
      return state;
  }
}
