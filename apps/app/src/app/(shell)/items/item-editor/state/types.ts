import type {
  FieldProvenance,
  ItemBomLineRow,
  ItemFormData,
  ItemSupplierRow,
  ItemTabId,
  ItemType,
  ItemVariantRow,
} from "@indisoftpro/contracts";
import type {
  GodownRow,
  HsnSuggestion,
  StockCategoryRow,
  StockGroupRow,
  StockItemRow,
  UnitRow,
} from "@indisoftpro/services/stock";

export interface ItemEditorBundle {
  items: StockItemRow[];
  units: UnitRow[];
  godowns: GodownRow[];
  branches?: Array<{
    id: string;
    name: string;
    kind: "container_godown" | "branch_gstin";
    branchGstin: string | null;
    stateCode: string | null;
  }>;
  groups: StockGroupRow[];
  categories: StockCategoryRow[];
  suppliers: Array<{ id: string; name: string }>;
  ledgers: {
    income: Array<{ id: string; name: string; code: string | null }>;
    expense: Array<{ id: string; name: string; code: string | null }>;
    asset: Array<{ id: string; name: string; code: string | null }>;
  };
  salespersons: Array<{ id: string; name: string }>;
  purchaseOrders?: Array<{ id: string; name: string }>;
  grns?: Array<{ id: string; name: string }>;
  booksBeginDate?: string;
  viewPreference?: { mode: string; activeViews: string[] } | null;
  draft?: string | null;
}

export interface ItemEditorState {
  data: ItemFormData;
  provenance: Record<string, FieldProvenance>;
  activeTab: ItemTabId;
  activeGuideStepId: string;
  dirty: boolean;
  isSaving: boolean;
  saveError: string | null;
  errors: Record<string, string>;
  suggestions: HsnSuggestion[];
  isLoadingSuggestions: boolean;
  dismissedSuggestions: Set<string>;
  assistantOpen: boolean;
  draftAvailable: {
    data: ItemFormData;
    timestamp: number;
  } | null;
}

export type ItemEditorAction =
  | { type: "SET_FIELD"; field: keyof ItemFormData; value: unknown }
  | { type: "SET_PROVENANCE"; field: string; provenance: FieldProvenance }
  | {
      type: "APPLY_SUGGESTION";
      suggestion: HsnSuggestion;
      appliedFields: Partial<ItemFormData>;
    }
  | { type: "DISMISS_SUGGESTION"; code: string }
  | { type: "REVERT_FIELD"; field: keyof ItemFormData; previousValue: unknown }
  | { type: "SET_ACTIVE_TAB"; tab: ItemTabId }
  | { type: "SET_ACTIVE_GUIDE_STEP"; stepId: string }
  | { type: "SET_ITEM_TYPE"; itemType: ItemType }
  | { type: "SET_ERRORS"; errors: Record<string, string> }
  | { type: "CLEAR_ERROR"; field: string }
  | { type: "SET_SAVING"; isSaving: boolean }
  | { type: "SET_SAVE_ERROR"; error: string | null }
  | { type: "SET_SUGGESTIONS"; suggestions: HsnSuggestion[] }
  | { type: "SET_LOADING_SUGGESTIONS"; isLoading: boolean }
  | { type: "TOGGLE_ASSISTANT" }
  | { type: "SET_ASSISTANT_OPEN"; open: boolean }
  | {
      type: "RESTORE_DRAFT";
      data: ItemFormData;
      provenance?: Record<string, FieldProvenance>;
    }
  | { type: "DISCARD_DRAFT" }
  | {
      type: "RESET_FORM";
      data: ItemFormData;
      provenance?: Record<string, FieldProvenance>;
    }
  | {
      type: "SET_DRAFT_AVAILABLE";
      draft: { data: ItemFormData; timestamp: number } | null;
    }
  | { type: "MARK_CLEAN" }
  | {
      type: "HYDRATE_FROM_SERVER";
      data: ItemFormData;
      provenance?: Record<string, FieldProvenance>;
    }
  | {
      type: "ADD_VARIANT";
      variant: ItemVariantRow;
    }
  | {
      type: "UPDATE_VARIANT";
      index: number;
      variant: Partial<ItemVariantRow>;
    }
  | {
      type: "REMOVE_VARIANT";
      index: number;
    }
  | {
      type: "SET_VARIANTS";
      variants: ItemVariantRow[];
    }
  | {
      type: "ADD_BOM_LINE";
      line: ItemBomLineRow;
    }
  | {
      type: "UPDATE_BOM_LINE";
      index: number;
      line: Partial<ItemBomLineRow>;
    }
  | {
      type: "REMOVE_BOM_LINE";
      index: number;
    }
  | {
      type: "ADD_SUPPLIER";
      supplier: ItemSupplierRow;
    }
  | {
      type: "UPDATE_SUPPLIER";
      index: number;
      supplier: Partial<ItemSupplierRow>;
    }
  | {
      type: "REMOVE_SUPPLIER";
      index: number;
    };
