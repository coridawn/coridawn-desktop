export type ValidationSeverity = "blocking" | "warning" | "info";

export interface AutoFixAction {
  label: string;
  actionType:
    | "set_field"
    | "adjust_round_off"
    | "apply_tds"
    | "sync_pos"
    | "cap_msme_days"
    | "normalize_number";
  patch: Record<string, unknown>;
}

export interface ValidationIssue {
  id: string;
  code: string;
  severity: ValidationSeverity;
  field: string;
  targetId?: string;
  title: string;
  messageEn: string;
  messageHi: string;
  fix?: AutoFixAction;
}

export interface ValidationSummary {
  valid: boolean;
  blockingCount: number;
  warningCount: number;
  infoCount: number;
  issues: ValidationIssue[];
}

export function summarizeIssues(issues: ValidationIssue[]): ValidationSummary {
  const blockingCount = issues.filter((i) => i.severity === "blocking").length;
  const warningCount = issues.filter((i) => i.severity === "warning").length;
  const infoCount = issues.filter((i) => i.severity === "info").length;
  return {
    valid: blockingCount === 0,
    blockingCount,
    warningCount,
    infoCount,
    issues,
  };
}
