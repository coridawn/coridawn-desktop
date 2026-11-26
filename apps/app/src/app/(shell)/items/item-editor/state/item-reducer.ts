import type { ItemEditorAction, ItemEditorState } from "./types";

export function itemEditorReducer(
  state: ItemEditorState,
  action: ItemEditorAction,
): ItemEditorState {
  switch (action.type) {
    case "SET_FIELD": {
      const nextErrors = { ...state.errors };
      delete nextErrors[action.field];

      return {
        ...state,
        dirty: true,
        errors: nextErrors,
        data: {
          ...state.data,
          [action.field]: action.value,
        },
        provenance: {
          ...state.provenance,
          [action.field]: { source: "user" },
        },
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
      return {
        ...state,
        dirty: true,
        data: {
          ...state.data,
          itemType: action.itemType,
          gstSupplyType: action.itemType === "service" ? "services" : "goods",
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
