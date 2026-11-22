import type { SqlDiagnostic } from "./sql-tier1-lint";

export type SqlEditorStatus =
  "idle" | "editing" | "checking" | "valid" | "warning" | "error" | "blocked";

export type SqlCostClass = "Light" | "Moderate" | "Heavy";

export interface SqlStatusState {
  status: SqlEditorStatus;
  diagnostics: SqlDiagnostic[];
  latestRequestId: number;
  costClass: SqlCostClass | null;
  effectiveLimit: number | null;
  referencedViews: string[];
  normalizedSql: string | null;
  blockedReason: string | null;
}

export type SqlStatusAction =
  | { type: "INPUT_CHANGED" }
  | {
      type: "TIER1_COMPLETED";
      diagnostics: SqlDiagnostic[];
    }
  | { type: "VALIDATION_STARTED"; requestId: number }
  | {
      type: "VALIDATION_COMPLETED";
      requestId: number;
      status: "valid" | "warning" | "error" | "blocked";
      diagnostics: SqlDiagnostic[];
      costClass: SqlCostClass | null;
      effectiveLimit: number | null;
      referencedViews: string[];
      normalizedSql: string | null;
      blockedReason?: string | null;
    }
  | { type: "RESET" };

export const INITIAL_SQL_STATUS_STATE: SqlStatusState = {
  status: "idle",
  diagnostics: [],
  latestRequestId: 0,
  costClass: null,
  effectiveLimit: null,
  referencedViews: [],
  normalizedSql: null,
  blockedReason: null,
};

export function sqlStatusReducer(
  state: SqlStatusState,
  action: SqlStatusAction,
): SqlStatusState {
  switch (action.type) {
    case "INPUT_CHANGED":
      // Preserve existing diagnostics until fresh Tier 1/2 arrives to avoid squiggle flicker
      return {
        ...state,
        status: "editing",
      };

    case "TIER1_COMPLETED": {
      const hasError = action.diagnostics.some((d) => d.severity === "error");
      const hasBlocked = action.diagnostics.some(
        (d) =>
          d.code === "NOT_ENTITLED" ||
          d.code === "NO_PERMISSION" ||
          d.code === "TOO_LONG",
      );
      return {
        ...state,
        status: hasBlocked ? "blocked" : hasError ? "error" : state.status,
        diagnostics: action.diagnostics,
      };
    }

    case "VALIDATION_STARTED":
      return {
        ...state,
        latestRequestId: Math.max(state.latestRequestId, action.requestId),
        status: "checking",
      };

    case "VALIDATION_COMPLETED":
      if (action.requestId < state.latestRequestId) {
        return state;
      }
      return {
        status: action.status,
        diagnostics: action.diagnostics,
        latestRequestId: action.requestId,
        costClass: action.costClass,
        effectiveLimit: action.effectiveLimit,
        referencedViews: action.referencedViews,
        normalizedSql: action.normalizedSql,
        blockedReason: action.blockedReason ?? null,
      };

    case "RESET":
      return INITIAL_SQL_STATUS_STATE;

    default:
      return state;
  }
}
